import 'dotenv/config';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {
  assertAuthConfiguration,
  isDevPreviewAuthEnabled,
  verifyAuthToken,
} from './src/server/authCrypto.ts';
import { getEmailServiceStatus, type EmailDeliveryResult, type TransactionalEmailType } from './src/server/emailService.ts';
import { BonusBackendService } from './src/server/bonusBackend.ts';
import { BusinessForecastService } from './src/server/businessForecastService.ts';
import { BusinessRoiService } from './src/server/businessRoiService.ts';
import { CompetitiveGoalBackendService } from './src/server/competitiveGoalBackend.ts';
import { ApiHttpError, FocusBackendService } from './src/server/focusBackend.ts';
import { SmartNotificationsService } from './src/server/smartNotificationsService.ts';
import {
  resolveTrustProxyHops,
  startMaintenanceJobs,
  structuredLog,
} from './src/server/opsInfrastructure.ts';
import {
  getPaymentGatewayStatus,
  normalizeVerifiedWebhookEvent,
  verifyPaymentWebhookSignature,
  type PaymentProviderId,
} from './src/server/paymentGateway.ts';
import { runStartupMigrationsIfConfigured } from './src/server/pg/pgMigrationBootstrap.ts';
import {
  createRelationalPostgresFocusDatabase,
  type RelationalPostgresFocusDatabase,
} from './src/server/pg/pgRelationalFocusStore.ts';
import {
  redactPostgresUri,
  type PostgresJsonDatabase,
} from './src/server/pgPersistentStore.ts';
import { createJsonFileDatabase, type JsonFileDatabase } from './src/server/persistentStore.ts';
import { createInitialFocusDatabase } from './src/server/seedData.ts';
import type { AppRole, FocusDatabaseSchema } from './src/server/types.ts';

interface AuthedRequest extends Request {
  rawBody?: Buffer;
  auth?: {
    sid: string;
    userId: string;
    orgId: string;
    role: AppRole;
  };
}

export { resolveTrustProxyHops };

function getClientIp(req: Request): string {
  // Rely on Express req.ip (which honors validated TRUST_PROXY_HOPS, default 1) rather than
  // raw client-spoofable X-Forwarded-For[0] to prevent rate-limit bypasses.
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  errorCode: string;
  message: string;
}) {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    if (buckets.size > 2000) {
      for (const [k, v] of buckets.entries()) {
        if (v.resetAt <= now) buckets.delete(k);
      }
    }
    const key = getClientIp(req);
    const cur = buckets.get(key);
    if (!cur || cur.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }
    cur.count += 1;
    if (cur.count > options.maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((cur.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: options.errorCode,
        message: options.message,
      });
      return;
    }
    next();
  };
}

function extractHostFromHeaderUrl(rawUrl: string | undefined): string | null {
  if (!rawUrl) return null;
  try {
    return new URL(rawUrl).host.toLowerCase();
  } catch {
    return null;
  }
}

export interface FocusAppOptions {
  emailDispatcher?: (params: {
    to: string;
    type: TransactionalEmailType;
    variables: Record<string, string>;
  }) => Promise<EmailDeliveryResult>;
}

type AnyPostgresStore =
  | RelationalPostgresFocusDatabase
  | PostgresJsonDatabase<FocusDatabaseSchema>;

function isPostgresStore(
  db: JsonFileDatabase<FocusDatabaseSchema> | AnyPostgresStore
): db is AnyPostgresStore {
  return 'engine' in db && db.engine === 'postgresql';
}

function isRelationalPostgresStore(
  db: JsonFileDatabase<FocusDatabaseSchema> | AnyPostgresStore
): db is RelationalPostgresFocusDatabase {
  return isPostgresStore(db) && 'mode' in db && db.mode === 'relational';
}

export function createFocusApp(
  customDbPath?: string,
  options?: FocusAppOptions
) {
  assertAuthConfiguration();

  const dbPath =
    customDbPath ?? path.resolve(process.cwd(), 'data', 'focus-rewards-db.json');
  const db = createJsonFileDatabase(dbPath, createInitialFocusDatabase);
  return createFocusAppWithStore(db, options);
}

export function createFocusAppWithStore(
  db: JsonFileDatabase<FocusDatabaseSchema> | AnyPostgresStore,
  options?: FocusAppOptions
) {
  assertAuthConfiguration();

  const trustProxyHops = resolveTrustProxyHops();
  const pgDb = isPostgresStore(db) ? db : null;
  const pgRelDb = isRelationalPostgresStore(db) ? db : null;
  const pgAuthRepo = pgRelDb ? pgRelDb.getAuthRepository() : null;
  const service = new FocusBackendService(db, {
    emailDispatcher: options?.emailDispatcher,
    ephemeralRelationalMode: Boolean(pgRelDb),
  });
  const bonusService = new BonusBackendService(db);
  const competitiveGoalService = new CompetitiveGoalBackendService(db);
  const businessRoiService = new BusinessRoiService(db);
  const smartNotificationsService = new SmartNotificationsService(db);
  const businessForecastService = new BusinessForecastService(db);

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', trustProxyHops);
  app.use(
    express.json({
      limit: '6mb',
      verify: (req, _res, buf) => {
        (req as AuthedRequest).rawBody = Buffer.from(buf);
      },
    })
  );
  app.locals.focusService = service;
  app.locals.bonusService = bonusService;
  app.locals.competitiveGoalService = competitiveGoalService;
  app.locals.businessRoiService = businessRoiService;
  app.locals.smartNotificationsService = smartNotificationsService;
  app.locals.businessForecastService = businessForecastService;
  app.locals.focusDb = db;
  app.locals.pgDb = pgDb;
  app.locals.trustProxyHops = trustProxyHops;

  // Ensure PostgreSQL-backed writes created by this request commit durably before responses
  // (JSON or export/text) flush, while isolating failures per request.
  if (pgDb) {
    app.use((req: Request, res: Response, next: NextFunction) => {
      const origJson = res.json.bind(res);
      const origSend = res.send.bind(res);
      let flushing = false;

      const shouldFlushForRequest = (): boolean => {
        if (pgDb.hasRequestPendingWrites) {
          return pgDb.hasRequestPendingWrites();
        }
        return pgDb.hasPendingWrites();
      };

      const executeFlush = (): Promise<void> => {
        if (pgDb.flushRequestWrites) {
          return pgDb.flushRequestWrites();
        }
        return pgDb.flush();
      };

      const flushThen = (sendFn: () => Response): Response => {
        if (flushing || !shouldFlushForRequest()) {
          return sendFn();
        }
        flushing = true;
        void executeFlush()
          .then(() => {
            if (!res.headersSent) sendFn();
          })
          .catch((err) => {
            if (!res.headersSent) {
              structuredLog('error', 'pg_flush_failed', {
                path: req.path,
                error: err instanceof Error ? redactPostgresUri(err.message) : 'PostgreSQL commit failed.',
              });
              res.removeHeader('Content-Disposition');
              res.status(503);
              origJson({
                error: 'PERSISTENCE_UNAVAILABLE',
                message: 'Failed to persist changes to database.',
              });
            }
          });
        return res;
      };
      res.json = ((body?: unknown) => flushThen(() => origJson(body))) as Response['json'];
      res.send = ((body?: unknown) => flushThen(() => origSend(body))) as Response['send'];
      if (pgDb.runWithRequestContext) {
        pgDb.runWithRequestContext(() => next());
      } else {
        next();
      }
    });
  }

  const isHttpsRequest = (req: Request): boolean => {
    const proto = req.headers['x-forwarded-proto'];
    if (typeof proto === 'string' && proto.split(',')[0]?.trim() === 'https') return true;
    return Boolean(req.secure);
  };

  // Security response headers (compatible with AI Studio preview iframe)
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    if (process.env.NODE_ENV === 'production') {
      res.setHeader(
        'Content-Security-Policy',
        [
          "default-src 'self'",
          "script-src 'self' 'unsafe-inline'",
          "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
          "font-src 'self' data: https://fonts.gstatic.com",
          "img-src 'self' data: blob: https:",
          "connect-src 'self' https:",
          "object-src 'none'",
          "base-uri 'self'",
          "frame-ancestors 'self' https://aistudio.google.com https://*.google.com https://*.googleusercontent.com",
        ].join('; ')
      );
    }
    if (isHttpsRequest(req)) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  const SESSION_COOKIE_NAME = 'focus_session';

  const readCookieValue = (req: Request, name: string): string | null => {
    const raw = req.headers.cookie;
    if (!raw) return null;
    for (const part of raw.split(';')) {
      const idx = part.indexOf('=');
      if (idx === -1) continue;
      const key = part.slice(0, idx).trim();
      if (key === name) {
        try {
          return decodeURIComponent(part.slice(idx + 1).trim());
        } catch {
          return part.slice(idx + 1).trim();
        }
      }
    }
    return null;
  };

  // Strict CSRF / Origin validation on state-changing /api/* requests
  // (Server-to-server signed billing webhooks are verified via raw-body HMAC signatures instead)
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const method = req.method.toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
      next();
      return;
    }
    if (req.path.startsWith('/billing/webhooks/')) {
      next();
      return;
    }

    const expectedHosts = new Set<string>();
    const reqHost = req.headers['x-forwarded-host'] || req.headers.host;
    if (typeof reqHost === 'string' && reqHost.trim()) {
      expectedHosts.add(reqHost.split(',')[0]!.trim().toLowerCase());
    }
    const appUrlHost = extractHostFromHeaderUrl(process.env.APP_URL);
    if (appUrlHost) expectedHosts.add(appUrlHost);

    const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    const refererHeader = typeof req.headers.referer === 'string' ? req.headers.referer : undefined;
    const sourceHost =
      extractHostFromHeaderUrl(originHeader) ?? extractHostFromHeaderUrl(refererHeader);

    if ((originHeader || refererHeader) && (!sourceHost || (expectedHosts.size > 0 && !expectedHosts.has(sourceHost)))) {
      res.status(403).json({
        error: 'CSRF_ORIGIN_DENIED',
        message: 'Cross-origin state-changing request rejected.',
      });
      return;
    }

    const hasCookieSession = Boolean(readCookieValue(req, SESSION_COOKIE_NAME));
    const hasBearerHeader = Boolean(
      req.headers.authorization && req.headers.authorization.startsWith('Bearer ')
    );
    const hasCustomHeader = Boolean(req.headers['x-requested-with']);

    // Cookie-authenticated mutations require either verified same-origin Origin/Referer or explicit X-Requested-With header
    if (hasCookieSession && !hasBearerHeader && !sourceHost && !hasCustomHeader) {
      res.status(403).json({
        error: 'CSRF_HEADER_REQUIRED',
        message: 'Missing same-origin verification for cookie-authenticated mutation.',
      });
      return;
    }

    next();
  });

  const authRateLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 40,
    errorCode: 'AUTH_RATE_LIMITED',
    message: 'Too many authentication attempts. Please wait a few minutes and try again.',
  });

  const recoveryRateLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 12,
    errorCode: 'RECOVERY_RATE_LIMITED',
    message: 'Too many password recovery attempts. Please try again later.',
  });

  const inviteRateLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 30,
    errorCode: 'INVITE_RATE_LIMITED',
    message: 'Too many invitation requests. Please try again later.',
  });

  const setSessionCookie = (
    req: Request,
    res: Response,
    token: string,
    options?: { rememberMe?: boolean; maxAgeSeconds?: number }
  ) => {
    const secureAttrs = isHttpsRequest(req)
      ? 'SameSite=None; Secure; Partitioned'
      : 'SameSite=Lax';
    const parts = [
      `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
      'HttpOnly',
      'Path=/',
    ];
    if (options?.rememberMe === true) {
      const maxAge = Math.max(60, Math.round(options.maxAgeSeconds ?? 14 * 86400));
      parts.push(`Max-Age=${maxAge}`);
    } else if (options?.rememberMe === false) {
      // Non-persistent browser session cookie (expires on browser close and bounded server-side to 8h)
    } else if (typeof options?.maxAgeSeconds === 'number' && options.maxAgeSeconds > 0) {
      parts.push(`Max-Age=${Math.round(options.maxAgeSeconds)}`);
    } else {
      parts.push(`Max-Age=${8 * 3600}`);
    }
    parts.push(secureAttrs);
    res.setHeader('Set-Cookie', parts.join('; '));
  };

  const clearSessionCookie = (req: Request, res: Response) => {
    const secureAttrs = isHttpsRequest(req)
      ? 'SameSite=None; Secure; Partitioned'
      : 'SameSite=Lax';
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=; HttpOnly; Path=/; Max-Age=0; ${secureAttrs}`
    );
  };

  const extractRequestToken = (req: Request): string | null => {
    const header = req.headers.authorization;
    if (header && header.startsWith('Bearer ')) {
      const bearer = header.slice('Bearer '.length).trim();
      if (bearer) return bearer;
    }
    return readCookieValue(req, SESSION_COOKIE_NAME);
  };

  const requireAuth = async (req: AuthedRequest, res: Response, next: NextFunction) => {
    const token = extractRequestToken(req);
    if (!token) {
      res.status(401).json({ error: 'AUTH_REQUIRED', message: 'Authorization Bearer token required.' });
      return;
    }

    if (pgRelDb) {
      try {
        const sessionCtx = await pgRelDb.hydrateRequestSession(token);
        req.auth = {
          sid: sessionCtx.sessionHash,
          userId: sessionCtx.userId,
          orgId: sessionCtx.organizationId,
          role: sessionCtx.role,
        };
        const allowBillingRecovery =
          req.path.startsWith('/api/business/subscription') || req.path === '/api/workspace';
        service.assertSessionPermitted(sessionCtx.userId, sessionCtx.sessionHash, {
          allowBillingRecovery,
        });
        next();
      } catch (err) {
        next(err);
      }
      return;
    }

    const payload = verifyAuthToken(token);
    if (!payload) {
      res.status(401).json({ error: 'INVALID_TOKEN', message: 'Session expired or invalid token.' });
      return;
    }
    req.auth = {
      sid: payload.sid,
      userId: payload.userId,
      orgId: payload.organizationId,
      role: payload.role as AppRole,
    };
    try {
      const allowBillingRecovery =
        req.path.startsWith('/api/business/subscription') || req.path === '/api/workspace';
      service.assertSessionPermitted(payload.userId, payload.sid, { allowBillingRecovery });
      next();
    } catch (err) {
      next(err);
    }
  };

  // Health, Readiness & Public Bootstrap
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'focus-rewards-api', timestamp: new Date().toISOString() });
  });

  app.get('/api/health/ready', async (_req: Request, res: Response) => {
    try {
      const state = db.read();
      const paymentStatus = getPaymentGatewayStatus();
      const emailStatus = getEmailServiceStatus();
      const setupRequired = !state.users.some((u) => u.role === 'platform:platform_admin');

      if (pgDb) {
        const pgHealth = await pgDb.ping();
        if (!pgHealth.ok) {
          res.status(503).json({
            ok: false,
            error: 'DATABASE_UNAVAILABLE',
            message: 'PostgreSQL persistence layer is unavailable.',
            storage: {
              engine: 'postgresql',
              mode: pgHealth.mode,
              jsonbRuntimeDecommissioned: pgRelDb?.jsonbRuntimeDecommissioned ?? false,
              migrationVersion: pgHealth.migrationVersion,
              latencyMs: pgHealth.latencyMs,
            },
          });
          return;
        }
        res.json({
          ok: true,
          service: 'focus-rewards-api',
          timestamp: new Date().toISOString(),
          uptimeSeconds: Math.round(process.uptime()),
          setupRequired,
          storage: {
            engine: 'postgresql',
            mode: pgHealth.mode,
            jsonbRuntimeDecommissioned: pgRelDb?.jsonbRuntimeDecommissioned ?? false,
            latencyMs: pgHealth.latencyMs,
            migrationVersion: pgHealth.migrationVersion,
            revision: db.getRevision(),
            organizationsCount: state.organizations.length,
          },
          integrations: {
            paymentGatewayConfigured: paymentStatus.configured,
            paymentProvider: paymentStatus.activeProvider,
            paymentStrictMode: paymentStatus.strictMode,
            emailProviderConfigured: emailStatus.configured,
            emailProvider: emailStatus.provider,
            appPublicUrlConfigured: emailStatus.appPublicUrlConfigured,
          },
        });
        return;
      }

      res.json({
        ok: true,
        service: 'focus-rewards-api',
        timestamp: new Date().toISOString(),
        uptimeSeconds: Math.round(process.uptime()),
        setupRequired,
        storage: {
          engine: process.env.DATABASE_URL?.trim() ? 'json_with_pg_migration_ready' : 'json_file_store',
          revision: db.getRevision(),
          organizationsCount: state.organizations.length,
        },
        integrations: {
          paymentGatewayConfigured: paymentStatus.configured,
          paymentProvider: paymentStatus.activeProvider,
          paymentStrictMode: paymentStatus.strictMode,
          emailProviderConfigured: emailStatus.configured,
          emailProvider: emailStatus.provider,
          appPublicUrlConfigured: emailStatus.appPublicUrlConfigured,
        },
      });
    } catch {
      res.status(503).json({
        ok: false,
        error: 'SERVICE_UNAVAILABLE',
        message: 'Persistence layer is not ready.',
      });
    }
  });

  app.get('/api/bootstrap/public', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const subdomainOrOrgSlug =
        typeof req.query.subdomain === 'string'
          ? req.query.subdomain
          : typeof req.query.org === 'string'
          ? req.query.org
          : undefined;
      if (pgAuthRepo) {
        res.json(await pgAuthRepo.getPublicBootstrap(subdomainOrOrgSlug));
        return;
      }
      res.json(service.getPublicBootstrap(subdomainOrOrgSlug));
    } catch (err) {
      next(err);
    }
  });

  // Authentication Routes
  app.get('/api/auth/session', async (req: Request, res: Response) => {
    const token = extractRequestToken(req);
    if (!token) {
      res.json({ session: null });
      return;
    }
    if (pgRelDb && pgAuthRepo) {
      try {
        const sessionCtx = await pgRelDb.hydrateRequestSession(token);
        const restored = await pgAuthRepo.restoreAndRenewSession(
          sessionCtx.userId,
          sessionCtx.sessionHash,
          token
        );
        if (restored.renewed) {
          setSessionCookie(req, res, restored.token, {
            rememberMe: restored.rememberMe,
            maxAgeSeconds: restored.cookieMaxAgeSeconds,
          });
        }
        res.json({
          session: {
            token: restored.token,
            workspace: restored.workspace,
            rememberMe: restored.rememberMe,
            expiresAt: restored.expiresAt,
          },
        });
      } catch (err) {
        clearSessionCookie(req, res);
        const expiredReason = err instanceof ApiHttpError ? err.code : 'SESSION_EXPIRED';
        res.json({ session: null, expiredReason });
      }
      return;
    }
    const payload = verifyAuthToken(token);
    if (!payload) {
      clearSessionCookie(req, res);
      res.json({ session: null, expiredReason: 'SESSION_EXPIRED' });
      return;
    }
    try {
      const restored = await service.restoreAndRenewSession(payload.userId, payload.sid, token);
      if (restored.renewed) {
        setSessionCookie(req, res, restored.token, {
          rememberMe: restored.rememberMe,
          maxAgeSeconds: restored.cookieMaxAgeSeconds,
        });
      }
      res.json({
        session: {
          token: restored.token,
          workspace: restored.workspace,
          rememberMe: restored.rememberMe,
          expiresAt: restored.expiresAt,
        },
      });
    } catch (err) {
      clearSessionCookie(req, res);
      const expiredReason = err instanceof ApiHttpError ? err.code : 'SESSION_EXPIRED';
      res.json({ session: null, expiredReason });
    }
  });

  app.post('/api/auth/logout', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const token = extractRequestToken(req);
      if (token) {
        if (pgAuthRepo) {
          await pgAuthRepo.logoutSession(token);
        } else {
          const payload = verifyAuthToken(token);
          if (payload) {
            await service.logoutSession(payload.sid, payload.userId);
          }
        }
      }
      clearSessionCookie(req, res);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/logout-all', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const token = extractRequestToken(req);
      const result = pgAuthRepo && token
        ? await pgAuthRepo.logoutAllSessions(token)
        : await service.logoutAllSessions(req.auth!.userId);
      clearSessionCookie(req, res);
      res.json({ ok: true, ...result });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/bootstrap-admin', authRateLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = {
        organizationName: String(req.body?.organizationName ?? ''),
        displayName: String(req.body?.displayName ?? ''),
        email: String(req.body?.email ?? ''),
        password: String(req.body?.password ?? ''),
      };
      const result = pgAuthRepo
        ? await pgAuthRepo.bootstrapInitialAdmin(input)
        : await service.bootstrapInitialAdmin(input);
      setSessionCookie(req, res, result.token);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/login', authRateLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const email = String(req.body?.email ?? '');
      const password = String(req.body?.password ?? '');
      const opts = {
        totpCode: typeof req.body?.totpCode === 'string' ? req.body.totpCode : undefined,
        recoveryCode:
          typeof req.body?.recoveryCode === 'string' ? req.body.recoveryCode : undefined,
        rememberMe: Boolean(req.body?.rememberMe),
      };
      const result = pgAuthRepo
        ? await pgAuthRepo.login(email, password, opts)
        : await service.login(email, password, opts);
      setSessionCookie(req, res, result.token, {
        rememberMe: result.rememberMe,
        maxAgeSeconds: result.cookieMaxAgeSeconds,
      });
      res.json({
        token: result.token,
        workspace: result.workspace,
        rememberMe: result.rememberMe,
        expiresAt: result.expiresAt,
      });
    } catch (err) {
      next(err);
    }
  });

  // RFC 6238 TOTP MFA Enrollment & Management
  app.post('/api/auth/mfa/setup', requireAuth, authRateLimiter, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const token = extractRequestToken(req);
      const result = pgAuthRepo && token
        ? await pgAuthRepo.beginMfaSetup(token)
        : await service.beginMfaSetup(req.auth!.userId);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/mfa/confirm', requireAuth, authRateLimiter, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const token = extractRequestToken(req);
      const totpCode = String(req.body?.totpCode ?? '');
      const result = pgAuthRepo && token
        ? await pgAuthRepo.confirmMfaSetup(token, totpCode)
        : await service.confirmMfaSetup(req.auth!.userId, req.auth!.sid, totpCode);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/mfa/disable', requireAuth, authRateLimiter, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const token = extractRequestToken(req);
      const password = String(req.body?.password ?? '');
      const code = String(req.body?.code ?? req.body?.totpCode ?? '');
      const result = pgAuthRepo && token
        ? await pgAuthRepo.disableMfa(token, password, code)
        : await service.disableMfa(req.auth!.userId, password, code);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // Email Verification Lifecycle
  app.post('/api/auth/email-verification/request', requireAuth, recoveryRateLimiter, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const token = extractRequestToken(req);
      const result = pgAuthRepo && token
        ? await pgAuthRepo.requestEmailVerification(token)
        : await service.requestEmailVerification(req.auth!.userId);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/email-verification/verify', recoveryRateLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const verifyToken = String(req.body?.token ?? '');
      const result = pgAuthRepo
        ? await pgAuthRepo.verifyEmailToken(verifyToken)
        : await service.verifyEmailToken(verifyToken);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // Verified Payment Gateway Webhooks (Stripe, Paddle, Tranzila)
  const webhookRateLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 120,
    errorCode: 'WEBHOOK_RATE_LIMITED',
    message: 'Too many webhook requests.',
  });

  app.post('/api/billing/webhooks/:provider', webhookRateLimiter, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const rawProvider = String(req.params.provider ?? '').toLowerCase();
      if (rawProvider !== 'stripe' && rawProvider !== 'paddle' && rawProvider !== 'tranzila') {
        throw new ApiHttpError(400, 'UNSUPPORTED_PAYMENT_PROVIDER', 'Unsupported payment webhook provider.');
      }
      const provider: PaymentProviderId = rawProvider;
      const rawBody = req.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}), 'utf8');
      const sigCheck = verifyPaymentWebhookSignature({
        provider,
        rawBody,
        headers: req.headers,
      });
      if (!sigCheck.valid) {
        structuredLog('warn', 'billing_webhook_signature_rejected', {
          provider,
          reason: sigCheck.reason,
        });
        throw new ApiHttpError(
          401,
          'INVALID_WEBHOOK_SIGNATURE',
          sigCheck.reason ?? 'Webhook signature verification failed.'
        );
      }

      const parsedBody =
        req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      let event;
      try {
        event = normalizeVerifiedWebhookEvent(provider, rawBody, parsedBody);
      } catch (parseErr) {
        throw new ApiHttpError(
          400,
          'INVALID_WEBHOOK_PAYLOAD',
          parseErr instanceof Error ? parseErr.message : 'Invalid webhook payload.'
        );
      }

      const result = await service.processVerifiedPaymentWebhook(event);
      res.status(result.duplicate ? 200 : 201).json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/register', authRateLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = {
        displayName: String(req.body?.displayName ?? ''),
        email: String(req.body?.email ?? ''),
        password: String(req.body?.password ?? ''),
        domain: (req.body?.domain === 'school' ? 'school' : 'work') as 'school' | 'work',
        role: req.body?.role ?? 'work:employee',
        organizationId:
          typeof req.body?.organizationId === 'string' ? req.body.organizationId : undefined,
      };
      const result = pgAuthRepo
        ? await pgAuthRepo.register(input)
        : await service.register(input);
      setSessionCookie(req, res, result.token);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/auth/invitations/preview', inviteRateLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const token = String(req.query.token ?? '');
      res.json(pgAuthRepo ? await pgAuthRepo.previewInvitation(token) : service.previewInvitation(token));
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/invitations/accept', inviteRateLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const token = String(req.body?.token ?? '');
      const password = String(req.body?.password ?? '');
      const result = pgAuthRepo
        ? await pgAuthRepo.acceptInvitation(token, password)
        : await service.acceptInvitation(token, password);
      setSessionCookie(req, res, result.token);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/forgot-password', recoveryRateLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const email = String(req.body?.email ?? '');
      const result = pgAuthRepo
        ? await pgAuthRepo.requestPasswordReset(email)
        : await service.requestPasswordReset(email);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/reset-password', recoveryRateLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const email = String(req.body?.email ?? '');
      const recoveryCode = String(req.body?.recoveryCode ?? '');
      const newPassword = String(req.body?.newPassword ?? '');
      const result = pgAuthRepo
        ? await pgAuthRepo.resetPassword(email, recoveryCode, newPassword)
        : await service.resetPassword(email, recoveryCode, newPassword);
      clearSessionCookie(req, res);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/register-business', authRateLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = pgAuthRepo
        ? await pgAuthRepo.registerBusinessOwner(req.body ?? {})
        : await service.registerBusinessOwner(req.body ?? {});
      setSessionCookie(req, res, result.token);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/start-trial', authRateLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = pgAuthRepo
        ? await pgAuthRepo.startFreeTrial(req.body ?? {})
        : await service.startFreeTrial(req.body ?? {});
      setSessionCookie(req, res, result.token);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/auth/business-invitations/preview', inviteRateLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const codeOrToken = String(req.query.code ?? req.query.token ?? '');
      res.json(
        pgAuthRepo
          ? await pgAuthRepo.previewBusinessOnboardingInvite(codeOrToken)
          : service.previewBusinessOnboardingInvite(codeOrToken)
      );
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/register-with-business-invite', inviteRateLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = pgAuthRepo
        ? await pgAuthRepo.registerWithBusinessInvite(req.body ?? {})
        : await service.registerWithBusinessInvite(req.body ?? {});
      setSessionCookie(req, res, result.token);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/auth/access-codes/preview', inviteRateLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const code = String(req.query.code ?? '');
      res.json(
        pgAuthRepo ? await pgAuthRepo.previewOrgAccessCode(code) : service.previewOrgAccessCode(code)
      );
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/register-with-access-code', inviteRateLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = pgAuthRepo
        ? await pgAuthRepo.registerWithOrgAccessCode(req.body ?? {})
        : await service.registerWithOrgAccessCode(req.body ?? {});
      setSessionCookie(req, res, result.token);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/switch-preview', authRateLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isDevPreviewAuthEnabled()) {
        throw new ApiHttpError(
          403,
          'DEMO_AUTH_DISABLED',
          'Preview role switching is disabled outside explicit development preview mode.'
        );
      }
      const role = req.body?.role as AppRole;
      const result = await service.switchPreviewRole(role);
      setSessionCookie(req, res, result.token);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // Authenticated Workspace
  app.get('/api/workspace', requireAuth, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = typeof req.query.orgId === 'string' ? req.query.orgId : undefined;
      res.json(service.getWorkspaceForUser(req.auth!.userId, orgId, { allowBillingRecovery: true }));
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/profile/preferences', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const workspace = await service.updateProfilePreferences(req.auth!.userId, req.body ?? {});
      res.json(workspace);
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/notifications/:id/read', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const workspace = await service.markNotificationRead(req.auth!.userId, String(req.params.id));
      res.json(workspace);
    } catch (err) {
      next(err);
    }
  });

  // Focus Sessions (D-3.08 self-only + D-3.11 active session lock)
  app.post('/api/focus/start', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const workspace = await service.startFocusSession(
        req.auth!.userId,
        Number(req.body?.targetDurationSeconds ?? 1500),
        typeof req.body?.structureId === 'string' ? req.body.structureId : undefined,
        req.body?.sessionMode,
        typeof req.body?.taskId === 'string' ? req.body.taskId : undefined,
        typeof req.body?.goalId === 'string' ? req.body.goalId : undefined,
        req.body?.gps && typeof req.body.gps === 'object' ? req.body.gps : undefined
      );
      res.status(201).json(workspace);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/focus/:id/pause', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const workspace = await service.pauseFocusSession(req.auth!.userId, String(req.params.id));
      res.json(workspace);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/focus/:id/resume', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const workspace = await service.resumeFocusSession(req.auth!.userId, String(req.params.id));
      res.json(workspace);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/focus/:id/break', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const workspace = await service.logBreakTaken(
        req.auth!.userId,
        String(req.params.id),
        typeof req.body?.breakNote === 'string' ? req.body.breakNote : undefined
      );
      res.json(workspace);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/focus/:id/sync', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const workspace = await service.syncFocusSession(req.auth!.userId, String(req.params.id));
      res.json(workspace);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/focus/:id/complete', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await service.completeFocusSession(req.auth!.userId, String(req.params.id));
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/focus/:id/interrupt', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await service.recordFocusInterruption(
        req.auth!.userId,
        String(req.params.id),
        {
          reason: req.body?.reason,
          clientLeftAtMs:
            typeof req.body?.clientLeftAtMs === 'number' ? req.body.clientLeftAtMs : undefined,
        }
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/focus/:id/interruption-return', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await service.reconcileFocusInterruptionReturn(
        req.auth!.userId,
        String(req.params.id),
        {
          reason: req.body?.reason,
          clientLeftAtMs:
            typeof req.body?.clientLeftAtMs === 'number' ? req.body.clientLeftAtMs : undefined,
          clientReturnedAtMs:
            typeof req.body?.clientReturnedAtMs === 'number'
              ? req.body.clientReturnedAtMs
              : undefined,
        }
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/focus/:id/abandon', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await service.abandonFocusSession(req.auth!.userId, String(req.params.id));
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/focus/:id/gps-heartbeat', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await service.heartbeatSessionGps(
        req.auth!.userId,
        String(req.params.id),
        req.body ?? {}
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // Rewards Store & Loyalty
  app.post('/api/store/redeem', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await service.redeemReward(
        req.auth!.userId,
        String(req.body?.rewardId ?? ''),
        typeof req.body?.orgId === 'string' ? req.body.orgId : undefined,
        typeof req.body?.idempotencyKey === 'string' ? req.body.idempotencyKey : undefined
      );
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/loyalty/checkin', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const workspace = await service.customerLoyaltyCheckin(req.auth!.userId);
      res.json(workspace);
    } catch (err) {
      next(err);
    }
  });

  // Teacher & Classroom Operations
  app.post('/api/teacher/points', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const mode = req.body?.mode === 'deduct' ? 'deduct' : 'award';
      const workspace = await service.adjustMemberPoints(req.auth!.userId, {
        targetUserId: String(req.body?.targetUserId ?? ''),
        mode,
        amount: Number(req.body?.amount ?? 0),
        reason: String(req.body?.reason ?? ''),
      });
      res.json(workspace);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/teacher/structures', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const workspace = await service.createStructure(req.auth!.userId, {
        name: String(req.body?.name ?? ''),
        structureType: req.body?.structureType ?? 'team',
        leadUserId: typeof req.body?.leadUserId === 'string' ? req.body.leadUserId : undefined,
        parentBranchId:
          typeof req.body?.parentBranchId === 'string' ? req.body.parentBranchId : undefined,
        targetOrgId: typeof req.body?.targetOrgId === 'string' ? req.body.targetOrgId : undefined,
      });
      res.status(201).json(workspace);
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/structures/:id', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const workspace = await service.updateStructure(
        req.auth!.userId,
        String(req.params.id),
        req.body ?? {}
      );
      res.json(workspace);
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/structures/:id', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = typeof req.query.orgId === 'string' ? req.query.orgId : undefined;
      const workspace = await service.deleteStructure(
        req.auth!.userId,
        String(req.params.id),
        orgId
      );
      res.json(workspace);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/teacher/challenges', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const workspace = await service.createChallenge(req.auth!.userId, {
        title: String(req.body?.title ?? ''),
        description: String(req.body?.description ?? ''),
        cadence: req.body?.cadence ?? 'daily',
        targetMinutesOrCount: Number(req.body?.targetMinutesOrCount ?? 30),
        unit: req.body?.unit ?? 'minutes',
        coinReward: Number(req.body?.coinReward ?? 25),
        targetOrgId: typeof req.body?.targetOrgId === 'string' ? req.body.targetOrgId : undefined,
      });
      res.status(201).json(workspace);
    } catch (err) {
      next(err);
    }
  });

  // Tasks & Goals CRUD + Approval
  app.get('/api/tasks', requireAuth, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = typeof req.query.orgId === 'string' ? req.query.orgId : undefined;
      res.json(service.listTasks(req.auth!.userId, orgId));
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/tasks', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const workspace = await service.createTask(req.auth!.userId, req.body ?? {});
      res.status(201).json(workspace);
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/tasks/:id', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const workspace = await service.updateTask(
        req.auth!.userId,
        String(req.params.id),
        req.body ?? {}
      );
      res.json(workspace);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/tasks/:id/approve', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const decision = req.body?.decision === 'reject' ? 'reject' : 'approve';
      const orgId = typeof req.body?.targetOrgId === 'string' ? req.body.targetOrgId : undefined;
      const workspace = await service.approveTask(
        req.auth!.userId,
        String(req.params.id),
        decision,
        orgId
      );
      res.json(workspace);
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/tasks/:id', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = typeof req.query.orgId === 'string' ? req.query.orgId : undefined;
      const workspace = await service.deleteTask(req.auth!.userId, String(req.params.id), orgId);
      res.json(workspace);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/goals', requireAuth, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = typeof req.query.orgId === 'string' ? req.query.orgId : undefined;
      const data = service.listTasks(req.auth!.userId, orgId);
      res.json({ goals: data.goals });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/goals', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const workspace = await service.createGoal(req.auth!.userId, req.body ?? {});
      res.status(201).json(workspace);
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/goals/:id', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const workspace = await service.updateGoal(
        req.auth!.userId,
        String(req.params.id),
        req.body ?? {}
      );
      res.json(workspace);
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/goals/:id', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = typeof req.query.orgId === 'string' ? req.query.orgId : undefined;
      const workspace = await service.deleteGoal(req.auth!.userId, String(req.params.id), orgId);
      res.json(workspace);
    } catch (err) {
      next(err);
    }
  });

  // Advanced Real-Data Analytics (Scoped Leads & Org Admins only)
  app.get('/api/analytics', requireAuth, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const payload = service.getAdvancedAnalytics(req.auth!.userId, {
        orgId: typeof req.query.orgId === 'string' ? req.query.orgId : undefined,
        preset: typeof req.query.preset === 'string' ? (req.query.preset as any) : undefined,
        startDate: typeof req.query.startDate === 'string' ? req.query.startDate : undefined,
        endDate: typeof req.query.endDate === 'string' ? req.query.endDate : undefined,
        structureId: typeof req.query.structureId === 'string' ? req.query.structureId : undefined,
        memberUserId:
          typeof req.query.memberUserId === 'string' ? req.query.memberUserId : undefined,
      });
      res.json(payload);
    } catch (err) {
      next(err);
    }
  });

  // Admin & Store CRUD
  app.post('/api/admin/store/items', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const workspace = await service.createStoreItem(req.auth!.userId, req.body ?? {});
      res.status(201).json(workspace);
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/admin/store/items/:id', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = typeof req.body?.orgId === 'string' ? req.body.orgId : undefined;
      const workspace = await service.updateStoreItem(
        req.auth!.userId,
        String(req.params.id),
        req.body ?? {},
        orgId
      );
      res.json(workspace);
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/admin/store/items/:id', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = typeof req.query.orgId === 'string' ? req.query.orgId : undefined;
      const workspace = await service.deleteStoreItem(
        req.auth!.userId,
        String(req.params.id),
        orgId
      );
      res.json(workspace);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/admin/store/items/:id/replace', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const workspace = await service.replaceStoreItem(
        req.auth!.userId,
        String(req.params.id),
        req.body ?? {}
      );
      res.status(201).json(workspace);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/admin/store/bulk', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const action = req.body?.action;
      if (action !== 'activate' && action !== 'deactivate' && action !== 'delete') {
        throw new ApiHttpError(400, 'INVALID_ACTION', 'Invalid bulk catalog action.');
      }
      const workspace = await service.bulkUpdateStoreItems(req.auth!.userId, {
        itemIds: Array.isArray(req.body?.itemIds) ? req.body.itemIds : [],
        action,
        targetOrgId: typeof req.body?.targetOrgId === 'string' ? req.body.targetOrgId : undefined,
      });
      res.json(workspace);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/admin/store/items/:id/owner-approval', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = typeof req.body?.orgId === 'string' ? req.body.orgId : undefined;
      const workspace = await service.setBenefitOwnerApproval(
        req.auth!.userId,
        String(req.params.id),
        Boolean(req.body?.approved),
        orgId
      );
      res.json(workspace);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/admin/reward-categories', requireAuth, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = typeof req.query.orgId === 'string' ? req.query.orgId : undefined;
      res.json({ categories: service.listRewardCategories(req.auth!.userId, orgId) });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/admin/reward-categories', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const workspace = await service.createRewardCategory(req.auth!.userId, req.body ?? {});
      res.status(201).json(workspace);
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/admin/reward-categories/:id', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const workspace = await service.updateRewardCategory(
        req.auth!.userId,
        String(req.params.id),
        req.body ?? {}
      );
      res.json(workspace);
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/admin/reward-categories/:id', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = typeof req.query.orgId === 'string' ? req.query.orgId : undefined;
      const workspace = await service.deleteRewardCategory(
        req.auth!.userId,
        String(req.params.id),
        orgId
      );
      res.json(workspace);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/admin/benefits-analytics', requireAuth, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = typeof req.query.orgId === 'string' ? req.query.orgId : undefined;
      res.json(service.getBenefitsAnalytics(req.auth!.userId, orgId));
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/admin/redemptions/:id', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const action = req.body?.status;
      if (
        action !== 'approved' &&
        action !== 'ready' &&
        action !== 'fulfilled' &&
        action !== 'rejected' &&
        action !== 'cancelled'
      ) {
        throw new ApiHttpError(400, 'INVALID_ACTION', 'Invalid redemption resolution status.');
      }
      const orgId = typeof req.body?.orgId === 'string' ? req.body.orgId : undefined;
      const workspace = await service.resolveRedemption(
        req.auth!.userId,
        String(req.params.id),
        action,
        orgId
      );
      res.json(workspace);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/admin/users', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await service.adminCreateUser(req.auth!.userId, req.body ?? {});
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/admin/users/:id/reinvite', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId =
        typeof req.body?.targetOrgId === 'string'
          ? req.body.targetOrgId
          : typeof req.body?.orgId === 'string'
          ? req.body.orgId
          : undefined;
      const result = await service.adminReinviteUser(req.auth!.userId, String(req.params.id), orgId);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/admin/invitations', requireAuth, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = typeof req.query.orgId === 'string' ? req.query.orgId : undefined;
      res.json({ invitations: service.listOrgInvitations(req.auth!.userId, orgId) });
    } catch (err) {
      next(err);
    }
  });

  app.post(
    '/api/admin/invitations/:id/revoke',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const orgId =
          typeof req.body?.targetOrgId === 'string'
            ? req.body.targetOrgId
            : typeof req.body?.orgId === 'string'
            ? req.body.orgId
            : undefined;
        const result = await service.revokeInvitation(
          req.auth!.userId,
          String(req.params.id),
          orgId
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.patch('/api/admin/users/:id', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = typeof req.body?.orgId === 'string' ? req.body.orgId : undefined;
      const workspace = await service.adminUpdateUser(
        req.auth!.userId,
        String(req.params.id),
        req.body ?? {},
        orgId
      );
      res.json(workspace);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/admin/users/:id/role-transition', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const workspace = await service.updateUserRoleTransition(
        req.auth!.userId,
        String(req.params.id),
        req.body ?? {}
      );
      res.json(workspace);
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/admin/users/:id/permissions', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const workspace = await service.updateUserCustomPermissions(
        req.auth!.userId,
        String(req.params.id),
        req.body ?? {}
      );
      res.json(workspace);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/admin/access-codes', requireAuth, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = typeof req.query.orgId === 'string' ? req.query.orgId : undefined;
      res.json({ accessCodes: service.listOrgAccessCodes(req.auth!.userId, orgId) });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/admin/access-codes', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await service.createOrgAccessCode(req.auth!.userId, req.body ?? {});
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/admin/access-codes/:id/revoke', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId =
        typeof req.body?.targetOrgId === 'string'
          ? req.body.targetOrgId
          : typeof req.body?.orgId === 'string'
          ? req.body.orgId
          : undefined;
      const result = await service.revokeOrgAccessCode(
        req.auth!.userId,
        String(req.params.id),
        orgId
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/admin/access-codes/:id/regenerate', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId =
        typeof req.body?.targetOrgId === 'string'
          ? req.body.targetOrgId
          : typeof req.body?.orgId === 'string'
          ? req.body.orgId
          : undefined;
      const result = await service.regenerateOrgAccessCode(
        req.auth!.userId,
        String(req.params.id),
        orgId
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/admin/users/:id', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = typeof req.query.orgId === 'string' ? req.query.orgId : undefined;
      const workspace = await service.adminDeleteUser(
        req.auth!.userId,
        String(req.params.id),
        orgId
      );
      res.json(workspace);
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/admin/organization', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const workspace = await service.adminUpdateOrganization(req.auth!.userId, req.body ?? {});
      res.json(workspace);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/admin/export', requireAuth, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const format = req.query.format === 'json' ? 'json' : 'csv';
      const orgId = typeof req.query.orgId === 'string' ? req.query.orgId : undefined;
      const exported = service.exportOrganizationReport(req.auth!.userId, format, orgId, {
        preset: typeof req.query.preset === 'string' ? (req.query.preset as any) : undefined,
        startDate: typeof req.query.startDate === 'string' ? req.query.startDate : undefined,
        endDate: typeof req.query.endDate === 'string' ? req.query.endDate : undefined,
        structureId: typeof req.query.structureId === 'string' ? req.query.structureId : undefined,
        memberUserId:
          typeof req.query.memberUserId === 'string' ? req.query.memberUserId : undefined,
      });
      const safeHeaderFilename = exported.filename.replace(/[^a-zA-Z0-9._-]/g, '_');
      res.setHeader('Content-Type', exported.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${safeHeaderFilename}"`);
      res.send(exported.body);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/admin/audit-logs', requireAuth, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : undefined;
      const offset = typeof req.query.offset === 'string' ? Number(req.query.offset) : undefined;
      const targetOrgId =
        typeof req.query.targetOrgId === 'string'
          ? req.query.targetOrgId
          : typeof req.query.orgId === 'string'
          ? req.query.orgId
          : undefined;
      res.json(service.getAdminAuditLogs(req.auth!.userId, { limit, offset, targetOrgId }));
    } catch (err) {
      next(err);
    }
  });

  // Enterprise Governance & Controls (SLA, Department Budgets, Approval Workflows)
  app.get('/api/enterprise/governance', requireAuth, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const targetOrgId =
        typeof req.query.targetOrgId === 'string'
          ? req.query.targetOrgId
          : typeof req.query.orgId === 'string'
          ? req.query.orgId
          : undefined;
      res.json(service.getEnterpriseGovernance(req.auth!.userId, targetOrgId));
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/enterprise/sla', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await service.upsertEnterpriseSla(req.auth!.userId, req.body ?? {});
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/enterprise/department-budgets', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await service.upsertDepartmentBudget(req.auth!.userId, req.body ?? {});
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/enterprise/approval-workflows', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await service.upsertApprovalWorkflow(req.auth!.userId, req.body ?? {});
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // Main Company Owner (platform:platform_admin) Subscription Management APIs
  app.get('/api/owner/subscriptions', requireAuth, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const periodRaw = typeof req.query.period === 'string' ? req.query.period : undefined;
      const period =
        periodRaw === 'quarterly' || periodRaw === 'yearly' ? periodRaw : 'monthly';
      res.json(
        service.getSubscriptionDashboard(req.auth!.userId, { status, search, period })
      );
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/owner/subscriptions', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await service.createBusinessSubscription(req.auth!.userId, req.body ?? {});
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post(
    '/api/owner/subscriptions/check-expirations',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const asOfIso = typeof req.body?.asOfIso === 'string' ? req.body.asOfIso : undefined;
        const result = await service.runScheduledSubscriptionChecks(req.auth!.userId, asOfIso);
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/owner/subscriptions/:orgId/action',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await service.performSubscriptionAction(
          req.auth!.userId,
          String(req.params.orgId),
          req.body ?? {},
          req.auth!.sid
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/owner/subscriptions/:orgId/renew',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await service.renewBusinessSubscription(
          req.auth!.userId,
          String(req.params.orgId),
          req.body ?? {}
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.delete(
    '/api/owner/subscriptions/:orgId',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const confirmOrgName = String(req.body?.confirmOrgName ?? req.query.confirmOrgName ?? '');
        const reason = String(req.body?.reason ?? req.query.reason ?? '');
        const stepUpPassword =
          typeof req.body?.stepUpPassword === 'string' ? req.body.stepUpPassword : undefined;
        const result = await service.permanentlyDeleteBusiness(
          req.auth!.userId,
          String(req.params.orgId),
          confirmOrgName,
          reason,
          req.auth!.sid,
          stepUpPassword
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  // Platform Control Center & Root Super Admin Governance APIs
  app.post(
    '/api/platform/verify-step-up',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const password = typeof req.body?.password === 'string' ? req.body.password : '';
        const result = await service.verifySuperAdminStepUp(
          req.auth!.userId,
          req.auth!.sid,
          password
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.get('/api/platform/overview', requireAuth, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      res.json(service.getPlatformControlOverview(req.auth!.userId));
    } catch (err) {
      next(err);
    }
  });

  app.post(
    '/api/platform/super-admins',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await service.createSuperAdminInvite(
          req.auth!.userId,
          req.body ?? {},
          req.auth!.sid
        );
        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.patch(
    '/api/platform/super-admins/:userId',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await service.updateSuperAdminAccount(
          req.auth!.userId,
          String(req.params.userId),
          req.body ?? {},
          req.auth!.sid
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/platform/organizations/:orgId/admins/:userId/revoke',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await service.revokeOrgAdminAccess(
          req.auth!.userId,
          String(req.params.orgId),
          String(req.params.userId),
          req.body ?? {},
          req.auth!.sid
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.patch(
    '/api/platform/settings',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await service.updatePlatformSettings(
          req.auth!.userId,
          req.body ?? {},
          req.auth!.sid
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.put(
    '/api/platform/plans',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await service.upsertPlatformPlan(
          req.auth!.userId,
          req.body ?? {},
          req.auth!.sid
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.get('/api/platform/business-invitations', requireAuth, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      res.json({ businessOnboardingInvites: service.listBusinessOnboardingInvites(req.auth!.userId) });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/platform/business-invitations', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await service.createBusinessOnboardingInvite(
        req.auth!.userId,
        req.body ?? {},
        req.auth!.sid
      );
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/platform/business-invitations/:id/revoke', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const stepUpPassword = typeof req.body?.stepUpPassword === 'string' ? req.body.stepUpPassword : undefined;
      const result = await service.revokeBusinessOnboardingInvite(
        req.auth!.userId,
        String(req.params.id),
        stepUpPassword,
        req.auth!.sid
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/platform/business-invitations/:id/regenerate', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const stepUpPassword = typeof req.body?.stepUpPassword === 'string' ? req.body.stepUpPassword : undefined;
      const result = await service.regenerateBusinessOnboardingInvite(
        req.auth!.userId,
        String(req.params.id),
        stepUpPassword,
        req.auth!.sid
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/platform/financials', requireAuth, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      res.json(service.getGlobalFinancialDashboard(req.auth!.userId));
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/platform/organizations', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await service.createPlatformOrganization(
        req.auth!.userId,
        req.body ?? {},
        req.auth!.sid
      );
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/platform/organizations/:orgId', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await service.updatePlatformOrganizationCommercial(
        req.auth!.userId,
        String(req.params.orgId),
        req.body ?? {},
        req.auth!.sid
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/platform/business-owners', requireAuth, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      res.json({ businessOwners: service.listPlatformBusinessOwners(req.auth!.userId) });
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/platform/business-owners/:userId', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await service.updatePlatformBusinessOwner(
        req.auth!.userId,
        String(req.params.userId),
        req.body ?? {},
        req.auth!.sid
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/platform/system-readiness', requireAuth, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      res.json(service.getSystemReadinessReport(req.auth!.userId));
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/platform/backups', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const label = typeof req.body?.label === 'string' ? req.body.label : undefined;
      const stepUpPassword =
        typeof req.body?.stepUpPassword === 'string' ? req.body.stepUpPassword : undefined;
      const result = await service.createVerifiedBackup(
        req.auth!.userId,
        req.auth!.sid,
        label,
        stepUpPassword
      );
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/platform/maintenance/sweep', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      // Verify Root Platform Owner before triggering manual maintenance sweep
      service.getSystemReadinessReport(req.auth!.userId);
      const asOfIso = typeof req.body?.asOfIso === 'string' ? req.body.asOfIso : undefined;
      const result = await service.runMaintenanceSweep(asOfIso);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/platform/entitlements/audit', requireAuth, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      res.json(service.getPlatformEntitlementAudit(req.auth!.userId));
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/platform/entitlement-grants', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await service.grantTemporaryEntitlement(
        req.auth!.userId,
        req.body ?? {},
        req.auth!.sid
      );
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post(
    '/api/platform/entitlement-grants/:grantId/revoke',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await service.revokeTemporaryEntitlement(
          req.auth!.userId,
          String(req.params.grantId),
          req.body ?? {},
          req.auth!.sid
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  // Business Admin Self-Service Subscription Management (scoped to organization)
  app.get(
    '/api/business/subscription',
    requireAuth,
    (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const orgId = typeof req.query.orgId === 'string' ? req.query.orgId : undefined;
        res.json(service.getBusinessSubscription(req.auth!.userId, orgId));
      } catch (err) {
        next(err);
      }
    }
  );

  app.patch(
    '/api/business/subscription',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await service.updateBusinessSubscription(
          req.auth!.userId,
          req.body ?? {}
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/business/subscription/action',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await service.performBusinessSubscriptionAction(
          req.auth!.userId,
          req.body ?? {}
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/business/subscription/renew',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await service.renewBusinessSubscriptionSelfService(
          req.auth!.userId,
          req.body ?? {}
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/business/subscription/seats',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await service.purchaseAdditionalSeats(
          req.auth!.userId,
          req.body ?? {}
        );
        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/business/subscription/scheduled-change/cancel',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const targetOrgId =
          typeof req.body?.targetOrgId === 'string' ? req.body.targetOrgId : undefined;
        const result = await service.cancelScheduledPlanChange(req.auth!.userId, targetOrgId);
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  // School Timetable, Class Management, GPS Geofencing & Teacher Live Lesson Control
  app.get('/api/school/timetables', requireAuth, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = typeof req.query.orgId === 'string' ? req.query.orgId : undefined;
      res.json(service.getSchoolTimetables(req.auth!.userId, orgId));
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/school/timetables', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const workspace = await service.upsertSchoolClassTimetable(req.auth!.userId, req.body ?? {});
      res.status(201).json(workspace);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/school/timetables/copy', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const workspace = await service.copySchoolTimetable(req.auth!.userId, req.body ?? {});
      res.status(201).json(workspace);
    } catch (err) {
      next(err);
    }
  });

  app.post(
    '/api/school/students/:studentId/assign-class',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const workspace = await service.assignStudentToClass(
          req.auth!.userId,
          String(req.params.studentId),
          String(req.body?.classStructureId ?? ''),
          typeof req.body?.targetOrgId === 'string' ? req.body.targetOrgId : undefined
        );
        res.json(workspace);
      } catch (err) {
        next(err);
      }
    }
  );

  app.patch('/api/school/geofence', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = typeof req.body?.targetOrgId === 'string' ? req.body.targetOrgId : undefined;
      const workspace = await service.updateSchoolGeofence(req.auth!.userId, req.body ?? {}, orgId);
      res.json(workspace);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/school/gps/verify', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await service.verifyStudentGps(req.auth!.userId, req.body ?? {});
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post(
    '/api/school/teacher/lessons/start',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await service.teacherStartLesson(req.auth!.userId, req.body ?? {});
        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/school/teacher/lessons/:lessonId/attendance',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const updates = Array.isArray(req.body?.updates) ? req.body.updates : [];
        const targetOrgId =
          typeof req.body?.targetOrgId === 'string' ? req.body.targetOrgId : undefined;
        const workspace = await service.teacherVerifyAttendance(
          req.auth!.userId,
          String(req.params.lessonId),
          updates,
          targetOrgId
        );
        res.json(workspace);
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/school/teacher/lessons/:lessonId/stop',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const status = req.body?.status === 'cancelled' ? 'cancelled' : 'ended';
        const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
        const targetOrgId =
          typeof req.body?.targetOrgId === 'string' ? req.body.targetOrgId : undefined;
        const workspace = await service.teacherStopLesson(
          req.auth!.userId,
          String(req.params.lessonId),
          status,
          reason,
          targetOrgId
        );
        res.json(workspace);
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/school/teacher/suspicious-report',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const workspace = await service.teacherReportSuspiciousActivity(
          req.auth!.userId,
          req.body ?? {}
        );
        res.status(201).json(workspace);
      } catch (err) {
        next(err);
      }
    }
  );

  app.get('/api/school/monitoring', requireAuth, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const period = req.query.period === 'weekly' ? 'weekly' : 'daily';
      const classId = typeof req.query.classId === 'string' ? req.query.classId : undefined;
      const orgId = typeof req.query.orgId === 'string' ? req.query.orgId : undefined;
      res.json(service.getSchoolMonitoringDashboard(req.auth!.userId, { period, classId }, orgId));
    } catch (err) {
      next(err);
    }
  });

  // ==================== BONUS MANAGEMENT MODULE APIs ====================

  app.get('/api/bonus/dashboard', requireAuth, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const periodMonth = typeof req.query.periodMonth === 'string' ? req.query.periodMonth : undefined;
      const structureId = typeof req.query.structureId === 'string' ? req.query.structureId : undefined;
      res.json(bonusService.getDashboard(req.auth!.userId, { periodMonth, structureId }));
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/bonus/settings', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const settings = await bonusService.updateSettings(req.auth!.userId, req.body ?? {});
      res.json(settings);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/bonus/budgets', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const snapshot = await bonusService.upsertBudget(req.auth!.userId, req.body ?? {});
      res.status(201).json(snapshot);
    } catch (err) {
      next(err);
    }
  });

  app.post(
    '/api/bonus/budgets/:budgetId/allocations',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const snapshot = await bonusService.upsertBudgetAllocation(
          req.auth!.userId,
          String(req.params.budgetId),
          req.body ?? {}
        );
        res.status(201).json(snapshot);
      } catch (err) {
        next(err);
      }
    }
  );

  app.post('/api/bonus/goals', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const goal = await bonusService.createGoal(req.auth!.userId, req.body ?? {});
      res.status(201).json(goal);
    } catch (err) {
      next(err);
    }
  });

  app.patch(
    '/api/bonus/goals/:goalId',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await bonusService.updateGoal(
          req.auth!.userId,
          String(req.params.goalId),
          req.body ?? {}
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/bonus/goals/:goalId/measurements',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const measurement = await bonusService.recordMeasurement(
          req.auth!.userId,
          String(req.params.goalId),
          req.body ?? {}
        );
        res.status(201).json(measurement);
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/bonus/measurements/:measurementId/verify',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const measurement = await bonusService.verifyMeasurement(
          req.auth!.userId,
          String(req.params.measurementId),
          req.body ?? {}
        );
        res.json(measurement);
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/bonus/recommendations/generate',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await bonusService.generateRecommendations(
          req.auth!.userId,
          req.body ?? {}
        );
        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/bonus/recommendations/:recommendationId/review',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await bonusService.reviewRecommendation(
          req.auth!.userId,
          String(req.params.recommendationId),
          req.body ?? {}
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/bonus/recommendations/:recommendationId/distribute',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const dist = await bonusService.distributeRecommendation(
          req.auth!.userId,
          String(req.params.recommendationId),
          req.body ?? {}
        );
        res.status(201).json(dist);
      } catch (err) {
        next(err);
      }
    }
  );

  app.patch(
    '/api/bonus/distributions/:distributionId/status',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const dist = await bonusService.updateDistributionStatus(
          req.auth!.userId,
          String(req.params.distributionId),
          req.body ?? {}
        );
        res.json(dist);
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/bonus/payroll/export',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const periodMonth =
          typeof req.body?.periodMonth === 'string' ? req.body.periodMonth : undefined;
        const format = req.body?.format === 'json' ? 'json' : 'csv';
        const markExported = req.body?.markExported !== false;
        const exported = await bonusService.exportPayroll(req.auth!.userId, {
          periodMonth,
          format,
          markExported,
        });
        if (pgDb) {
          if (pgDb.flushRequestWrites) {
            await pgDb.flushRequestWrites();
          } else {
            await pgDb.flush();
          }
        }
        res.setHeader('Content-Type', exported.contentType);
        res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
        res.setHeader('X-Payroll-Batch-Id', exported.batchId);
        res.setHeader('X-Payroll-Row-Count', String(exported.count));
        res.send(exported.content);
      } catch (err) {
        next(err);
      }
    }
  );

  app.get('/api/bonus/reports', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const startMonth = typeof req.query.startMonth === 'string' ? req.query.startMonth : undefined;
      const endMonth = typeof req.query.endMonth === 'string' ? req.query.endMonth : undefined;
      const structureId = typeof req.query.structureId === 'string' ? req.query.structureId : undefined;
      const rewardType =
        typeof req.query.rewardType === 'string'
          ? (req.query.rewardType as 'cash' | 'gift_card' | 'physical_reward' | 'focus_coins' | 'all')
          : 'all';
      res.json(
        await bonusService.getReports(req.auth!.userId, {
          startMonth,
          endMonth,
          structureId,
          rewardType,
        })
      );
    } catch (err) {
      next(err);
    }
  });

  app.get(
    '/api/bonus/reports/export',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const format = req.query.format === 'json' ? 'json' : 'csv';
        const startMonth = typeof req.query.startMonth === 'string' ? req.query.startMonth : undefined;
        const endMonth = typeof req.query.endMonth === 'string' ? req.query.endMonth : undefined;
        const structureId = typeof req.query.structureId === 'string' ? req.query.structureId : undefined;
        const rewardType =
          typeof req.query.rewardType === 'string'
            ? (req.query.rewardType as 'cash' | 'gift_card' | 'physical_reward' | 'focus_coins' | 'all')
            : 'all';
        const exported = await bonusService.exportReports(req.auth!.userId, {
          format,
          startMonth,
          endMonth,
          structureId,
          rewardType,
        });
        res.setHeader('Content-Type', exported.contentType);
        res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
        res.send(exported.content);
      } catch (err) {
        next(err);
      }
    }
  );

  app.get('/api/bonus/my-summary', requireAuth, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const periodMonth = typeof req.query.periodMonth === 'string' ? req.query.periodMonth : undefined;
      res.json(bonusService.getEmployeeBonusSummary(req.auth!.userId, periodMonth));
    } catch (err) {
      next(err);
    }
  });

  // =========================================================================
  // COMPETITIVE GOALS, PERFORMANCE-BASED FOCUSCOINS & COMPLETION-TIME TRACKING
  // =========================================================================

  app.get('/api/competitive-goals', requireAuth, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      res.json(competitiveGoalService.getDashboard(req.auth!.userId));
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/competitive-goals', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const created = await competitiveGoalService.createGoal(req.auth!.userId, req.body ?? {});
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  app.post(
    '/api/competitive-goals/assignments/:assignmentId/start',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await competitiveGoalService.startGoal(
          req.auth!.userId,
          String(req.params.assignmentId)
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/competitive-goals/assignments/:assignmentId/pause',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
        const result = await competitiveGoalService.pauseGoal(
          req.auth!.userId,
          String(req.params.assignmentId),
          reason
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/competitive-goals/assignments/:assignmentId/resume',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await competitiveGoalService.resumeGoal(
          req.auth!.userId,
          String(req.params.assignmentId)
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/competitive-goals/assignments/:assignmentId/submit',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await competitiveGoalService.submitGoalCompletion(
          req.auth!.userId,
          String(req.params.assignmentId),
          {
            note: typeof req.body?.note === 'string' ? req.body.note : undefined,
            evidenceUrl: typeof req.body?.evidenceUrl === 'string' ? req.body.evidenceUrl : undefined,
          }
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/competitive-goals/assignments/:assignmentId/review',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await competitiveGoalService.reviewGoalSubmission(
          req.auth!.userId,
          String(req.params.assignmentId),
          req.body ?? {}
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.delete(
    '/api/competitive-goals/:id',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await competitiveGoalService.deleteGoal(
          req.auth!.userId,
          String(req.params.id)
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  // =========================================================================
  // MODULE 1: BUSINESS ROI DASHBOARD
  // =========================================================================

  app.get('/api/roi', requireAuth, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const rawPeriod = typeof req.query.period === 'string' ? req.query.period : 'monthly';
      const period = rawPeriod === 'quarterly' || rawPeriod === 'yearly' ? rawPeriod : 'monthly';
      res.json(businessRoiService.getDashboard(req.auth!.userId, period));
    } catch (err) {
      next(err);
    }
  });

  app.put(
    '/api/roi/assumptions',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const updated = await businessRoiService.updateAssumptions(req.auth!.userId, req.body ?? {});
        res.json(updated);
      } catch (err) {
        next(err);
      }
    }
  );

  app.get('/api/roi/export', requireAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const rawPeriod = typeof req.query.period === 'string' ? req.query.period : 'monthly';
      const period = rawPeriod === 'quarterly' || rawPeriod === 'yearly' ? rawPeriod : 'monthly';
      const format = req.query.format === 'excel' ? 'excel' : 'csv';
      const exported = await businessRoiService.exportReport(req.auth!.userId, period, format);
      res.setHeader('Content-Type', exported.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
      res.send(exported.content);
    } catch (err) {
      next(err);
    }
  });

  // =========================================================================
  // MODULE 2: SMART NOTIFICATIONS
  // =========================================================================

  app.get(
    '/api/smart-notifications',
    requireAuth,
    (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        res.json(smartNotificationsService.getNotifications(req.auth!.userId));
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/smart-notifications/sync',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        res.json(await smartNotificationsService.syncForActor(req.auth!.userId));
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/smart-notifications/read-all',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        res.json(await smartNotificationsService.markAllRead(req.auth!.userId));
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/smart-notifications/:id/read',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        res.json(
          await smartNotificationsService.markRead(req.auth!.userId, String(req.params.id))
        );
      } catch (err) {
        next(err);
      }
    }
  );

  app.put(
    '/api/smart-notifications/preferences',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        res.json(
          await smartNotificationsService.updatePreferences(req.auth!.userId, req.body ?? {})
        );
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/smart-notifications/send',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        res.status(201).json(
          await smartNotificationsService.sendManagerNotice(req.auth!.userId, req.body ?? {})
        );
      } catch (err) {
        next(err);
      }
    }
  );

  // =========================================================================
  // MODULE 3: BUSINESS PERFORMANCE FORECAST
  // =========================================================================

  app.get('/api/forecast', requireAuth, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const periodType = req.query.periodType === 'quarterly' ? 'quarterly' : 'monthly';
      res.json(businessForecastService.getForecast(req.auth!.userId, periodType));
    } catch (err) {
      next(err);
    }
  });

  app.put(
    '/api/forecast/targets',
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        res.json(await businessForecastService.upsertTarget(req.auth!.userId, req.body ?? {}));
      } catch (err) {
        next(err);
      }
    }
  );

  // Error Handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ApiHttpError) {
      res.status(err.status).json({ error: err.code, message: err.message });
      return;
    }
    const message =
      process.env.NODE_ENV === 'production'
        ? 'An unexpected server error occurred.'
        : err instanceof Error
        ? err.message
        : 'Internal server error';
    res.status(500).json({ error: 'INTERNAL_ERROR', message });
  });

  return app;
}

async function startServer() {
  assertAuthConfiguration();
  resolveTrustProxyHops();

  const PORT = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';
  const databaseUrl = process.env.DATABASE_URL?.trim();
  const allowJsonInProd = process.env.ALLOW_JSON_FILE_STORAGE === 'true';

  if (isProd && !databaseUrl && !allowJsonInProd) {
    throw new Error(
      'Fatal production configuration error: DATABASE_URL is required when NODE_ENV=production (set ALLOW_JSON_FILE_STORAGE=true only for ephemeral smoke tests).'
    );
  }

  let db: JsonFileDatabase<FocusDatabaseSchema> | RelationalPostgresFocusDatabase;
  let pgDb: RelationalPostgresFocusDatabase | null = null;

  if (databaseUrl && process.env.FORCE_JSON_FILE_STORAGE !== 'true') {
    try {
      const migrationResult = await runStartupMigrationsIfConfigured({
        env: process.env,
        log: (msg) => {
          const line = msg.trim();
          if (line) {
            structuredLog('info', 'pg_migration_runner', { message: line });
          }
        },
      });
      if (migrationResult.executed) {
        structuredLog('info', 'pg_migrations_completed', {
          applied: migrationResult.applied,
          skippedCount: migrationResult.skipped.length,
          totalCount: migrationResult.applied.length + migrationResult.skipped.length,
        });
      } else {
        structuredLog('warn', 'pg_migrations_skipped', {
          reason: migrationResult.reason ?? 'unknown',
          ...(migrationResult.reason === 'disabled_by_env'
            ? {
                detail:
                  'AUTO_RUN_MIGRATIONS=false; migrations must already be applied by a dedicated pre-deploy or CI step before startup.',
              }
            : migrationResult.reason === 'migrator_url_not_configured' && isProd
            ? {
                remediation:
                  'Run scripts/db/bootstrap_roles.sql once as the database owner, set a password for focus_migrate_service, and configure DATABASE_URL_MIGRATOR in Render Environment Variables so migrations 001–018 run automatically on startup.',
              }
            : {}),
        });
      }

      pgDb = await createRelationalPostgresFocusDatabase({
        connectionString: databaseUrl,
        requireDecommissionedJsonb: isProd,
      });
      await pgDb.getAuthRepository().syncRootPlatformOwner().catch((syncErr) => {
        structuredLog('warn', 'root_owner_sync_skipped', {
          error: syncErr instanceof Error ? redactPostgresUri(syncErr.message) : 'Root sync skipped.',
        });
      });
      await pgDb.refreshPublicBaseline();
      db = pgDb;
    } catch (err) {
      if (isProd) {
        throw err;
      }
      console.warn(
        '[AI Studio] PostgreSQL relational store unavailable — falling back to local dev JSON file storage:',
        err instanceof Error ? redactPostgresUri(err.message) : err
      );
      const dbPath = path.resolve(process.cwd(), 'data', 'focus-rewards-db.json');
      db = createJsonFileDatabase(dbPath, createInitialFocusDatabase);
    }
  } else {
    if (isProd && !allowJsonInProd) {
      throw new Error(
        'Fatal production configuration error: relational PostgreSQL DATABASE_URL is required when NODE_ENV=production.'
      );
    }
    const dbPath = path.resolve(process.cwd(), 'data', 'focus-rewards-db.json');
    db = createJsonFileDatabase(dbPath, createInitialFocusDatabase);
  }

  const app = createFocusAppWithStore(db);

  const server = http.createServer(app);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      plugins: hmrDisabled
        ? [
            {
              name: 'disable-vite-client-ws-when-hmr-disabled',
              enforce: 'post',
              transform(code, id) {
                if (id.includes('vite/dist/client/client.mjs') || id === '/@vite/client') {
                  return code.replace(
                    'transport.connect(createHMRHandler(handleMessage));',
                    '/* HMR disabled via DISABLE_HMR=true */'
                  );
                }
              },
            },
          ]
        : [],
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : true,
        ws: hmrDisabled ? false : { server },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    const indexHtml = path.join(distPath, 'index.html');
    if (!fs.existsSync(indexHtml)) {
      throw new Error(
        'Fatal production startup error: dist/index.html is missing. Run `npm run build` before starting in production.'
      );
    }
    const setNoCacheHeaders = (res: Response) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    };
    const noCacheNames = new Set([
      'index.html',
      'sw.js',
      'registerSW.js',
      'manifest.webmanifest',
      'version.json',
    ]);
    app.use(
      express.static(distPath, {
        setHeaders(res, filePath) {
          const base = path.basename(filePath);
          if (noCacheNames.has(base)) {
            setNoCacheHeaders(res);
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get(/^\/(?!api(?:\/|$)).*/, (_req: Request, res: Response) => {
      setNoCacheHeaders(res);
      res.sendFile(indexHtml);
    });
  }

  const paymentStatus = getPaymentGatewayStatus();
  const emailStatus = getEmailServiceStatus();

  server.listen(PORT, '0.0.0.0', () => {
    structuredLog('info', 'server_started', {
      port: PORT,
      nodeEnv: process.env.NODE_ENV ?? 'development',
      storageEngine: pgDb ? 'postgresql' : 'json_file_store',
      demoAuthEnabled: isDevPreviewAuthEnabled(),
      emailConfigured: emailStatus.configured,
      emailProvider: emailStatus.provider ?? 'none',
      paymentConfigured: paymentStatus.configured,
      paymentProvider: paymentStatus.activeProvider ?? 'none',
    });
  });

  const service = app.locals.focusService as FocusBackendService;
  const maintenanceJob = startMaintenanceJobs({
    intervalMs: 15 * 60 * 1000,
    onTick: async () => {
      if (pgDb) {
        const cleanup = await pgDb.getContext().runMaintenanceCleanup(7);
        structuredLog('info', 'pg_maintenance_cleanup_completed', cleanup as unknown as Record<string, unknown>);
        return;
      }
      const summary = await service.runMaintenanceSweep();
      structuredLog('info', 'maintenance_sweep_completed', summary);
    },
  });

  const shutdown = (signal: string) => {
    structuredLog('info', 'server_shutdown_initiated', { signal });
    maintenanceJob.stop();
    server.close(() => {
      void (pgDb ? pgDb.close() : Promise.resolve())
        .catch((err) => {
          structuredLog('error', 'server_shutdown_db_close_failed', {
            error: err instanceof Error ? redactPostgresUri(err.message) : 'Failed to close PostgreSQL pool.',
          });
        })
        .finally(() => {
          structuredLog('info', 'server_shutdown_complete', { signal });
          process.exit(0);
        });
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

// Start HTTP server only when executed directly (allows test imports of createFocusApp cleanly)
const entryHref = process.argv[1] ? new URL(`file://${path.resolve(process.argv[1])}`).href : '';
if (import.meta.url === entryHref) {
  startServer().catch((err) => {
    const safeMessage =
      err instanceof Error ? redactPostgresUri(err.message) : 'Fatal server startup error.';
    const safeCode =
      err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: unknown }).code ?? '')
        : undefined;
    const safeStack =
      err instanceof Error && typeof err.stack === 'string'
        ? redactPostgresUri(err.stack).slice(0, 1500)
        : undefined;
    structuredLog('error', 'server_startup_failed', {
      error: safeMessage,
      ...(safeCode ? { code: safeCode } : {}),
      ...(safeStack ? { stack: safeStack } : {}),
    });
    console.error(safeMessage);
    process.exit(1);
  });
}
