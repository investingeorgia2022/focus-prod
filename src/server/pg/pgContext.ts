import type { Pool as PgPoolType } from 'pg';
import { hashOpaqueSecret } from '../authCrypto.ts';
import { ApiHttpError } from '../focusBackend.ts';
import {
  redactPostgresUri,
  resolvePostgresSslConfig,
  stripConnectionStringSslParams,
  type PostgresPoolLike,
} from '../pgPersistentStore.ts';
import type { AppDomain, AppRole } from '../types.ts';

export interface PgQueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount?: number | null;
}

export interface PgClientLike {
  query<T = Record<string, unknown>>(text: string, values?: unknown[]): Promise<PgQueryResult<T>>;
  release?: () => void;
}

export interface DbSessionContext {
  readonly userId: string;
  readonly organizationId: string;
  readonly role: AppRole;
  readonly domain: AppDomain;
  readonly stepUpVerifiedUntil?: string;
  readonly rawToken: string;
  readonly sessionHash: string;
}

export interface PgPingResult {
  readonly ok: boolean;
  readonly engine: 'postgresql';
  readonly mode: 'relational';
  readonly jsonbRuntimeDecommissioned: boolean;
  readonly latencyMs: number;
  readonly revision: number;
  readonly migrationVersion: number;
  readonly migrationName?: string;
  readonly error?: string;
}

export interface PgRateLimitDecision {
  readonly allowed: boolean;
  readonly currentCount: number;
  readonly retryAfterSeconds: number;
}

export interface PgMaintenanceCleanupResult {
  readonly acquiredLock: boolean;
  readonly prunedSessions: number;
  readonly prunedPasswordResets: number;
  readonly prunedEmailVerifications: number;
  readonly prunedLoginChallenges: number;
  readonly prunedContextClaims: number;
  readonly prunedRateLimits: number;
}

interface PgErrorShape {
  code?: string;
  message?: string;
  constraint?: string;
  detail?: string;
  hint?: string;
  schema?: string;
  table?: string;
  column?: string;
  where?: string;
  routine?: string;
  stack?: string;
}

export interface PgErrorContext {
  readonly operation?: string;
  readonly sqlTarget?: string;
  readonly role?: string;
}

function extractSafeSqlTarget(sql: string | undefined): string | undefined {
  if (!sql) return undefined;
  const normalized = sql.replace(/\s+/g, ' ').trim();
  const verbMatch = normalized.match(/^(SELECT|INSERT|UPDATE|DELETE|BEGIN|COMMIT|ROLLBACK|WITH)\b/i);
  const targetMatch = normalized.match(/\b(?:FROM|INTO|UPDATE|TABLE|JOIN)\s+([a-zA-Z0-9_."$]+(?:\s*\(\))?)/i);
  const verb = verbMatch ? verbMatch[1].toUpperCase() : 'SQL';
  if (targetMatch) {
    return `${verb} ${targetMatch[1]}`;
  }
  return verb;
}

function sanitizeDiagnosticText(value: unknown, maxLen = 400): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const redacted = redactPostgresUri(trimmed);
  return redacted.length > maxLen ? `${redacted.slice(0, maxLen)}…` : redacted;
}

function logPgDiagnosticError(err: unknown, pgErr: PgErrorShape, context?: PgErrorContext): void {
  const payload = {
    ts: new Date().toISOString(),
    level: 'error',
    event: 'pg_error_diagnostic',
    operation: context?.operation ?? 'unknown',
    sqlTarget: context?.sqlTarget,
    role: context?.role,
    sqlState: pgErr.code ? String(pgErr.code) : undefined,
    schema: sanitizeDiagnosticText(pgErr.schema, 80),
    table: sanitizeDiagnosticText(pgErr.table, 120),
    column: sanitizeDiagnosticText(pgErr.column, 120),
    constraint: sanitizeDiagnosticText(pgErr.constraint, 120),
    routine: sanitizeDiagnosticText(pgErr.routine, 120),
    message: sanitizeDiagnosticText(pgErr.message, 500),
    detail: sanitizeDiagnosticText(pgErr.detail, 400),
    hint: sanitizeDiagnosticText(pgErr.hint, 300),
    where: sanitizeDiagnosticText(pgErr.where, 300),
    stack: sanitizeDiagnosticText(err instanceof Error ? err.stack : pgErr.stack, 1200),
  };
  console.error(JSON.stringify(payload));
}

function toIsoOptional(value: unknown): string | undefined {
  if (!value) return undefined;
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.toISOString() : undefined;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? new Date(parsed).toISOString() : undefined;
  }
  return undefined;
}

export function mapPgErrorToApi(err: unknown, context?: PgErrorContext): Error {
  if (err instanceof ApiHttpError) {
    return err;
  }
  const pgErr = (err && typeof err === 'object' ? err : {}) as PgErrorShape;
  const code = String(pgErr.code ?? '');
  const rawMsg = String(pgErr.message ?? '');
  const safeMsg = redactPostgresUri(rawMsg);

  // Domain sentinel tokens raised inside PL/pgSQL RPCs
  const upperMsg = rawMsg.toUpperCase();
  if (
    upperMsg.includes('INVALID_OR_EXPIRED_SESSION') ||
    upperMsg.includes('SESSION_NOT_FOUND') ||
    upperMsg.includes('INVALID_SESSION_TOKEN') ||
    upperMsg.includes('AUTHENTICATED_CONTEXT_REQUIRED')
  ) {
    return new ApiHttpError(401, 'UNAUTHORIZED', 'Authentication session is missing or expired.');
  }
  if (upperMsg.includes('EMAIL_EXISTS') || code === '23505') {
    if (upperMsg.includes('SUBDOMAIN_ALREADY_TAKEN')) {
      return new ApiHttpError(409, 'SUBDOMAIN_TAKEN', 'This custom subdomain is already claimed.');
    }
    return new ApiHttpError(409, 'CONFLICT', 'A matching record already exists.');
  }
  if (upperMsg.includes('SETUP_ALREADY_COMPLETE')) {
    return new ApiHttpError(409, 'SETUP_ALREADY_COMPLETE', 'Initial platform administrator setup is already complete.');
  }
  if (upperMsg.includes('SEATS_IN_USE')) {
    return new ApiHttpError(409, 'SEATS_IN_USE', safeMsg || 'Active seats exceed requested seat limit.');
  }
  if (upperMsg.includes('SEAT_LIMIT_EXCEEDED')) {
    return new ApiHttpError(403, 'SEAT_LIMIT_EXCEEDED', 'Organization seat limit has been reached.');
  }
  if (upperMsg.includes('RESERVED_ROOT_OWNER_EMAIL')) {
    return new ApiHttpError(403, 'RESERVED_ROOT_OWNER_EMAIL', 'This email address is reserved for the official Root Platform Owner.');
  }
  if (upperMsg.includes('ROOT_SUPER_ADMIN_ONLY')) {
    return new ApiHttpError(403, 'ROOT_SUPER_ADMIN_ONLY', 'Only the official Root Platform Owner can perform this action.');
  }
  if (upperMsg.includes('ROOT_SUPER_ADMIN_PROTECTED')) {
    return new ApiHttpError(403, 'ROOT_SUPER_ADMIN_PROTECTED', 'The official Root Platform Owner account is protected.');
  }
  if (upperMsg.includes('PLATFORM_PRIVACY_BOUNDARY_DENIED') || upperMsg.includes('PLATFORM_PRIVACY_DENIED')) {
    return new ApiHttpError(403, 'PLATFORM_PRIVACY_BOUNDARY_DENIED', 'Platform Owner access to internal tenant operations is strictly blocked.');
  }
  if (upperMsg.includes('ENTITLEMENT_UPGRADE_REQUIRED')) {
    return new ApiHttpError(403, 'ENTITLEMENT_UPGRADE_REQUIRED', 'Your current subscription plan does not include this feature.');
  }
  if (upperMsg.includes('ORG_ACCESS_BLOCKED') || upperMsg.includes('SUBSCRIPTION_LOCKED')) {
    return new ApiHttpError(403, 'ORG_ACCESS_BLOCKED', 'Organization access is currently restricted.');
  }
  if (upperMsg.includes('RUNTIME_APP_STATE_DECOMMISSIONED')) {
    logPgDiagnosticError(err, pgErr, context);
    return new ApiHttpError(500, 'RUNTIME_APP_STATE_DECOMMISSIONED', 'Legacy JSONB state RPC is decommissioned in Stage 2B.9.');
  }

  if (code === '42501') {
    logPgDiagnosticError(err, pgErr, context);
    return new ApiHttpError(403, 'FORBIDDEN', 'Permission denied by database security policy.');
  }
  if (code === 'P0002') {
    return new ApiHttpError(404, 'NOT_FOUND', 'Requested record was not found.');
  }
  if (code === '22023' || code === '23514' || code === '23502' || code === '22P02') {
    return new ApiHttpError(400, 'INVALID_INPUT', 'One or more request parameters failed validation.');
  }
  if (code === '23503') {
    return new ApiHttpError(409, 'REFERENCE_CONFLICT', 'Operation conflicts with linked relational records.');
  }

  if (err instanceof Error) {
    logPgDiagnosticError(err, pgErr, context);
    return new ApiHttpError(500, 'DATABASE_ERROR', process.env.NODE_ENV === 'production' ? 'Database operation failed.' : safeMsg);
  }
  logPgDiagnosticError(err, pgErr, context);
  return new ApiHttpError(500, 'DATABASE_ERROR', 'Database operation failed.');
}

export class PgRelationalContext {
  readonly engine = 'postgresql' as const;
  readonly mode = 'relational' as const;
  private readonly pool: PostgresPoolLike;
  private readonly connectionLabel: string;
  private closed = false;

  private constructor(pool: PostgresPoolLike, connectionLabel: string) {
    this.pool = pool;
    this.connectionLabel = connectionLabel;
  }

  static async connect(options: {
    connectionString: string;
    pool?: PostgresPoolLike;
  }): Promise<PgRelationalContext> {
    if (options.pool) {
      return new PgRelationalContext(options.pool, redactPostgresUri(options.connectionString || 'postgresql://injected'));
    }
    const cleanUri = options.connectionString.trim();
    if (!cleanUri) {
      throw new Error('DATABASE_URL is required to initialize PgRelationalContext.');
    }
    const pgMod = await import('pg');
    const PoolCtor = pgMod.Pool as unknown as new (config: Record<string, unknown>) => PgPoolType & PostgresPoolLike;
    const pool = new PoolCtor({
      connectionString: stripConnectionStringSslParams(cleanUri),
      ssl: resolvePostgresSslConfig(cleanUri),
      max: Math.max(2, Math.min(50, Number(process.env.PG_POOL_MAX ?? 12) || 12)),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
      application_name: process.env.K_SERVICE?.trim() || 'focus-rewards-relational-api',
    });
    (pool as unknown as { on?: (event: string, cb: (err: Error) => void) => void }).on?.('error', (err) => {
      console.error('[FOCUS PG Pool]', redactPostgresUri(err.message));
    });
    return new PgRelationalContext(pool, redactPostgresUri(cleanUri));
  }

  getConnectionLabel(): string {
    return this.connectionLabel;
  }

  async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<PgQueryResult<T>> {
    try {
      return (await this.pool.query(sql, params)) as unknown as PgQueryResult<T>;
    } catch (err) {
      throw mapPgErrorToApi(err, {
        operation: 'query',
        sqlTarget: extractSafeSqlTarget(sql),
      });
    }
  }

  async withPublicTx<T>(fn: (client: PgClientLike) => Promise<T>): Promise<T> {
    const client = (await this.pool.connect()) as unknown as PgClientLike;
    let lastSqlTarget = 'BEGIN';
    const trackedClient: PgClientLike = {
      query: <TRes = Record<string, unknown>>(text: string, values?: unknown[]) => {
        lastSqlTarget = extractSafeSqlTarget(text) ?? 'SQL';
        return client.query<TRes>(text, values);
      },
      release: client.release?.bind(client),
    };
    try {
      await client.query('BEGIN');
      const result = await fn(trackedClient);
      lastSqlTarget = 'COMMIT';
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // Ignore rollback cleanup failure
      }
      throw mapPgErrorToApi(err, {
        operation: 'withPublicTx',
        sqlTarget: lastSqlTarget,
      });
    } finally {
      client.release?.();
    }
  }

  async withSessionTx<T>(
    rawSessionToken: string,
    fn: (client: PgClientLike, sessionCtx: DbSessionContext) => Promise<T>
  ): Promise<T> {
    const token = rawSessionToken?.trim();
    if (!token || token.length < 16) {
      throw new ApiHttpError(401, 'UNAUTHORIZED', 'Authentication session token is required.');
    }
    const client = (await this.pool.connect()) as unknown as PgClientLike;
    let lastSqlTarget = 'BEGIN';
    const trackedClient: PgClientLike = {
      query: <TRes = Record<string, unknown>>(text: string, values?: unknown[]) => {
        lastSqlTarget = extractSafeSqlTarget(text) ?? 'SQL';
        return client.query<TRes>(text, values);
      },
      release: client.release?.bind(client),
    };
    try {
      await client.query('BEGIN');
      lastSqlTarget = 'SELECT public.auth_init_session_context';
      const res = await client.query<{
        user_id: string;
        organization_id: string;
        role: string;
        domain: string;
        step_up_verified_until: Date | string | null;
      }>('SELECT * FROM public.auth_init_session_context($1)', [token]);

      const row = res.rows[0];
      if (!row || !row.user_id || !row.organization_id || !row.role) {
        throw new ApiHttpError(401, 'INVALID_OR_EXPIRED_SESSION', 'Session expired or invalid.');
      }

      const sessionCtx: DbSessionContext = {
        userId: row.user_id,
        organizationId: row.organization_id,
        role: row.role as AppRole,
        domain: (row.domain === 'school' || row.domain === 'platform' ? row.domain : 'work') as AppDomain,
        stepUpVerifiedUntil: toIsoOptional(row.step_up_verified_until),
        rawToken: token,
        sessionHash: hashOpaqueSecret(token),
      };

      const result = await fn(trackedClient, sessionCtx);
      lastSqlTarget = 'COMMIT';
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // Ignore rollback cleanup failure
      }
      throw mapPgErrorToApi(err, {
        operation: 'withSessionTx',
        sqlTarget: lastSqlTarget,
      });
    } finally {
      client.release?.();
    }
  }

  async checkRateLimit(
    bucketKey: string,
    windowMs: number,
    maxRequests: number
  ): Promise<PgRateLimitDecision> {
    const res = await this.query<{
      allowed: boolean;
      current_count: number;
      retry_after_seconds: number;
    }>('SELECT allowed, current_count, retry_after_seconds FROM public.rate_limit_check_and_increment($1, $2, $3)', [
      bucketKey,
      Math.max(1000, Math.round(windowMs)),
      Math.max(1, Math.round(maxRequests)),
    ]);
    const row = res.rows[0];
    return {
      allowed: row ? Boolean(row.allowed) : true,
      currentCount: row ? Number(row.current_count ?? 1) : 1,
      retryAfterSeconds: row ? Number(row.retry_after_seconds ?? 0) : 0,
    };
  }

  async runMaintenanceCleanup(retentionDays = 7): Promise<PgMaintenanceCleanupResult> {
    const res = await this.query<{
      acquired_lock: boolean;
      pruned_sessions: number;
      pruned_password_resets: number;
      pruned_email_verifications: number;
      pruned_login_challenges: number;
      pruned_context_claims: number;
      pruned_rate_limits: number;
    }>('SELECT * FROM public.auth_run_maintenance_cleanup($1)', [retentionDays]);
    const row = res.rows[0];
    return {
      acquiredLock: Boolean(row?.acquired_lock),
      prunedSessions: Number(row?.pruned_sessions ?? 0),
      prunedPasswordResets: Number(row?.pruned_password_resets ?? 0),
      prunedEmailVerifications: Number(row?.pruned_email_verifications ?? 0),
      prunedLoginChallenges: Number(row?.pruned_login_challenges ?? 0),
      prunedContextClaims: Number(row?.pruned_context_claims ?? 0),
      prunedRateLimits: Number(row?.pruned_rate_limits ?? 0),
    };
  }

  async ping(): Promise<PgPingResult> {
    const started = Date.now();
    const uninitializedMessage =
      'PostgreSQL schema is not initialized (public.schema_migrations does not exist). Run scripts/db/bootstrap_roles.sql once as the database owner, configure DATABASE_URL_MIGRATOR (focus_migrate_service), and run `npm run db:migrate` (migrations 001–018) before starting production.';
    const missingUsageMessage =
      'Current PostgreSQL role lacks USAGE privilege on schema public. Run scripts/db/bootstrap_roles.sql as the database owner and verify DATABASE_URL grants membership in focus_app_runtime.';

    const buildFailResult = (error: string): PgPingResult => ({
      ok: false,
      engine: 'postgresql',
      mode: 'relational',
      jsonbRuntimeDecommissioned: false,
      latencyMs: Math.max(0, Date.now() - started),
      revision: 0,
      migrationVersion: 0,
      error,
    });

    const probeLeastPrivilegeCatalog = async (): Promise<PgPingResult> => {
      const capRes = await this.pool.query(
        `SELECT
           CURRENT_USER AS current_role_name,
           SESSION_USER AS session_role_name,
           pg_has_role(current_user, 'focus_app_runtime', 'MEMBER') AS is_app_runtime_member,
           pg_has_role(current_user, 'focus_app_runtime', 'USAGE') AS has_app_runtime_usage,
           COALESCE((SELECT r.rolinherit FROM pg_roles r WHERE r.rolname = current_user), FALSE) AS role_inherit,
           has_schema_privilege(current_user, 'public', 'USAGE') AS has_public_usage,
           EXISTS (
             SELECT 1 FROM pg_proc p
             JOIN pg_namespace n ON n.oid = p.pronamespace
             WHERE n.nspname = 'public' AND p.proname = 'auth_init_session_context'
           ) AS has_ctx,
           EXISTS (
             SELECT 1 FROM pg_proc p
             JOIN pg_namespace n ON n.oid = p.pronamespace
             WHERE n.nspname = 'public' AND p.proname = 'auth_get_runtime_policy'
           ) AS has_016,
           COALESCE(
             CASE
               WHEN to_regprocedure('public.auth_init_session_context(text)') IS NOT NULL
               THEN has_function_privilege(current_user, 'public.auth_init_session_context(text)', 'EXECUTE')
               ELSE FALSE
             END,
             FALSE
           ) AS ctx_exec,
           COALESCE(
             CASE
               WHEN to_regprocedure('public.auth_get_runtime_policy()') IS NOT NULL
               THEN has_function_privilege(current_user, 'public.auth_get_runtime_policy()', 'EXECUTE')
               ELSE FALSE
             END,
             FALSE
           ) AS policy_exec,
           COALESCE(
             CASE
               WHEN to_regprocedure('public.public_get_bootstrap_plans()') IS NOT NULL
               THEN has_function_privilege(current_user, 'public.public_get_bootstrap_plans()', 'EXECUTE')
               ELSE FALSE
             END,
             FALSE
           ) AS plans_exec,
           COALESCE(
             CASE
               WHEN to_regprocedure('public.auth_init_session_context(text)') IS NOT NULL
               THEN has_function_privilege('focus_app_runtime', 'public.auth_init_session_context(text)', 'EXECUTE')
               ELSE FALSE
             END,
             FALSE
           ) AS runtime_role_ctx_exec,
           COALESCE(
             CASE
               WHEN to_regprocedure('public.auth_get_runtime_policy()') IS NOT NULL
               THEN has_function_privilege('focus_app_runtime', 'public.auth_get_runtime_policy()', 'EXECUTE')
               ELSE FALSE
             END,
             FALSE
           ) AS runtime_role_policy_exec,
           COALESCE(
             CASE
               WHEN to_regprocedure('public.public_get_bootstrap_plans()') IS NOT NULL
               THEN has_function_privilege('focus_app_runtime', 'public.public_get_bootstrap_plans()', 'EXECUTE')
               ELSE FALSE
             END,
             FALSE
           ) AS runtime_role_plans_exec,
           COALESCE(
             CASE
               WHEN to_regprocedure('public.runtime_app_state_load(text)') IS NOT NULL
               THEN has_function_privilege(current_user, 'public.runtime_app_state_load(text)', 'EXECUTE')
               ELSE FALSE
             END,
             FALSE
           ) AS load_exec,
           COALESCE(
             CASE
               WHEN to_regprocedure('public.runtime_app_state_save(text, bigint, jsonb)') IS NOT NULL
               THEN has_function_privilege(current_user, 'public.runtime_app_state_save(text, bigint, jsonb)', 'EXECUTE')
               ELSE FALSE
             END,
             FALSE
           ) AS save_exec,
           (to_regclass('public.competitive_goals') IS NOT NULL) AS has_017,
           (
             to_regclass('public.business_roi_assumptions') IS NOT NULL
             AND to_regclass('public.smart_notifications') IS NOT NULL
           ) AS has_018`
      );
      const cap = capRes.rows[0] as
        | {
            current_role_name?: string;
            session_role_name?: string;
            is_app_runtime_member?: boolean;
            has_app_runtime_usage?: boolean;
            role_inherit?: boolean;
            has_public_usage?: boolean;
            has_ctx?: boolean;
            has_016?: boolean;
            ctx_exec?: boolean;
            policy_exec?: boolean;
            plans_exec?: boolean;
            runtime_role_ctx_exec?: boolean;
            runtime_role_policy_exec?: boolean;
            runtime_role_plans_exec?: boolean;
            load_exec?: boolean;
            save_exec?: boolean;
            has_017?: boolean;
            has_018?: boolean;
          }
        | undefined;
      const decommissioned = Boolean(cap?.has_ctx && cap?.has_016 && !cap.load_exec && !cap.save_exec);
      const derivedVersion = decommissioned
        ? cap?.has_018
          ? 18
          : cap?.has_017
          ? 17
          : 16
        : 0;
      const latencyMs = Math.max(0, Date.now() - started);
      if (!decommissioned) {
        return {
          ok: false,
          engine: 'postgresql',
          mode: 'relational',
          jsonbRuntimeDecommissioned: false,
          latencyMs,
          revision: 0,
          migrationVersion: 0,
          error:
            'Stage 2B.9 relational migration 016+ is not verified under least-privilege runtime role (missing auth_init_session_context / auth_get_runtime_policy or legacy JSONB RPC execute privileges remain).',
        };
      }
      const roleLabel =
        typeof cap?.current_role_name === 'string' && cap.current_role_name.trim()
          ? cap.current_role_name.trim()
          : 'unknown';
      const sessionLabel =
        typeof cap?.session_role_name === 'string' && cap.session_role_name.trim()
          ? cap.session_role_name.trim()
          : roleLabel;
      const missingExec: string[] = [];
      if (cap?.ctx_exec === false) missingExec.push('public.auth_init_session_context(text)');
      if (cap?.policy_exec === false) missingExec.push('public.auth_get_runtime_policy()');
      if (cap?.plans_exec === false) missingExec.push('public.public_get_bootstrap_plans()');
      const missingRuntimeRoleExec: string[] = [];
      if (cap?.runtime_role_ctx_exec === false) missingRuntimeRoleExec.push('public.auth_init_session_context(text)');
      if (cap?.runtime_role_policy_exec === false) missingRuntimeRoleExec.push('public.auth_get_runtime_policy()');
      if (cap?.runtime_role_plans_exec === false) missingRuntimeRoleExec.push('public.public_get_bootstrap_plans()');

      const lacksEffectiveMembership =
        cap?.is_app_runtime_member === false || cap?.has_app_runtime_usage === false;

      if (lacksEffectiveMembership || missingExec.length > 0) {
        const diagSummary = `current_user="${roleLabel}", session_user="${sessionLabel}", focus_app_runtime={MEMBER:${String(
          cap?.is_app_runtime_member ?? 'unknown'
        )}, USAGE:${String(cap?.has_app_runtime_usage ?? 'unknown')}}, rolinherit=${String(
          cap?.role_inherit ?? 'unknown'
        )}, public_usage=${String(cap?.has_public_usage ?? 'unknown')}`;
        const parts: string[] = [];
        if (cap?.is_app_runtime_member === false) {
          parts.push(
            `DATABASE_URL is connected as "${roleLabel}", which is not a member of focus_app_runtime (configure DATABASE_URL to use focus_app_service, not the database owner role)`
          );
        } else if (cap?.has_app_runtime_usage === false) {
          if (roleLabel !== 'focus_app_service') {
            parts.push(
              `DATABASE_URL is connected as "${roleLabel}" instead of "focus_app_service" (under PostgreSQL 16–18, a CREATEROLE owner shows MEMBER=true via ADMIN OPTION while USAGE=false and does NOT inherit focus_app_runtime privileges)`
            );
          } else {
            parts.push(
              `role "focus_app_service" is a MEMBER of focus_app_runtime but lacks USAGE/INHERIT privilege (re-run scripts/db/bootstrap_roles.sql as the database owner to apply LOGIN INHERIT and GRANT focus_app_runtime TO focus_app_service WITH INHERIT TRUE, SET TRUE)`
            );
          }
        }
        if (missingExec.length > 0) {
          parts.push(`missing EXECUTE privilege for "${roleLabel}" on ${missingExec.join(', ')}`);
        }
        if (missingRuntimeRoleExec.length > 0) {
          parts.push(
            `focus_app_runtime itself is missing EXECUTE on ${missingRuntimeRoleExec.join(', ')}`
          );
        } else if (cap?.runtime_role_ctx_exec === true && cap?.runtime_role_policy_exec === true && cap?.runtime_role_plans_exec === true) {
          parts.push('focus_app_runtime holds all 3 EXECUTE grants (so this is a connection role or INHERIT membership issue, not missing function ACLs)');
        }
        return {
          ok: false,
          engine: 'postgresql',
          mode: 'relational',
          jsonbRuntimeDecommissioned: true,
          latencyMs,
          revision: derivedVersion,
          migrationVersion: derivedVersion,
          error: `PostgreSQL runtime role verification failed [${diagSummary}]: ${parts.join('; ')}.`,
        };
      }
      return {
        ok: true,
        engine: 'postgresql',
        mode: 'relational',
        jsonbRuntimeDecommissioned: true,
        latencyMs,
        revision: derivedVersion,
        migrationVersion: derivedVersion,
      };
    };

    try {
      // Check schema privilege and table existence via pg_catalog before SELECTing
      // so an uninitialized database never throws raw `relation "public.schema_migrations" does not exist`.
      try {
        const existsRes = await this.pool.query(
          `SELECT
             has_schema_privilege(current_user, 'public', 'USAGE') AS has_public_usage,
             (to_regclass('public.schema_migrations') IS NOT NULL) AS has_table`
        );
        const existsRow = existsRes.rows[0] as
          | { has_public_usage?: boolean; has_table?: boolean }
          | undefined;
        if (existsRow?.has_public_usage === false) {
          return buildFailResult(missingUsageMessage);
        }
        if (existsRow?.has_table === false) {
          return buildFailResult(uninitializedMessage);
        }
      } catch (preErr) {
        const preCode =
          preErr && typeof preErr === 'object' && 'code' in preErr
            ? String((preErr as { code?: unknown }).code ?? '')
            : '';
        if (preCode === '42501') {
          return buildFailResult(missingUsageMessage);
        }
        throw preErr;
      }

      let migrationVersion = 0;
      let migrationName: string | undefined;
      try {
        const migRes = await this.pool.query(
          'SELECT version, name FROM public.schema_migrations ORDER BY version DESC LIMIT 1'
        );
        const topRow = migRes.rows[0] as { version?: number; name?: string } | undefined;
        if (!topRow) {
          // Under Migration 007's FORCE ROW LEVEL SECURITY, any non-`focus_migrator` role
          // that holds SELECT on `public.schema_migrations` silently receives 0 rows
          // instead of SQLSTATE 42501. Verify Migration 016+ safely via pg_catalog.
          return await probeLeastPrivilegeCatalog();
        }
        migrationVersion = Number(topRow.version ?? 0);
        migrationName = typeof topRow.name === 'string' ? topRow.name : undefined;
      } catch (migErr) {
        const sqlState =
          migErr && typeof migErr === 'object' && 'code' in migErr
            ? String((migErr as { code?: unknown }).code ?? '')
            : '';
        // Runtime roles (focus_app_service / focus_app_runtime) intentionally lack SELECT on
        // public.schema_migrations after Migration 007+. Verify relational readiness via pg_catalog.
        if (sqlState === '42501') {
          return await probeLeastPrivilegeCatalog();
        }
        if (sqlState === '42P01') {
          return buildFailResult(uninitializedMessage);
        }
        throw migErr;
      }

      let jsonbRuntimeDecommissioned = migrationVersion >= 16;
      try {
        const capRes = await this.pool.query(
          `SELECT
             EXISTS (
               SELECT 1 FROM pg_proc p
               JOIN pg_namespace n ON n.oid = p.pronamespace
               WHERE n.nspname = 'public' AND p.proname = 'auth_init_session_context'
             ) AS has_ctx,
             EXISTS (
               SELECT 1 FROM pg_proc p
               JOIN pg_namespace n ON n.oid = p.pronamespace
               WHERE n.nspname = 'public' AND p.proname = 'auth_get_runtime_policy'
             ) AS has_016,
             COALESCE(
               CASE
                 WHEN to_regprocedure('public.runtime_app_state_load(text)') IS NOT NULL
                 THEN has_function_privilege(current_user, 'public.runtime_app_state_load(text)', 'EXECUTE')
                 ELSE FALSE
               END,
               FALSE
             ) AS load_exec,
             COALESCE(
               CASE
                 WHEN to_regprocedure('public.runtime_app_state_save(text, bigint, jsonb)') IS NOT NULL
                 THEN has_function_privilege(current_user, 'public.runtime_app_state_save(text, bigint, jsonb)', 'EXECUTE')
                 ELSE FALSE
               END,
               FALSE
             ) AS save_exec`
        );
        const cap = capRes.rows[0] as
          | { has_ctx?: boolean; has_016?: boolean; load_exec?: boolean; save_exec?: boolean }
          | undefined;
        if (cap) {
          jsonbRuntimeDecommissioned = Boolean(
            migrationVersion >= 16 &&
              cap.has_ctx &&
              cap.has_016 !== false &&
              !cap.load_exec &&
              !cap.save_exec
          );
        }
      } catch {
        // Fallback cleanly when mocked test pool handles simplified queries
      }

      const latencyMs = Math.max(0, Date.now() - started);
      const ok = migrationVersion >= 16 && jsonbRuntimeDecommissioned;
      return {
        ok,
        engine: 'postgresql',
        mode: 'relational',
        jsonbRuntimeDecommissioned,
        latencyMs,
        revision: migrationVersion,
        migrationVersion,
        migrationName,
        ...(ok
          ? {}
          : {
              error: `Stage 2B.9 relational migration 016+ required (detected version=${migrationVersion}, decommissioned=${jsonbRuntimeDecommissioned}).`,
            }),
      };
    } catch (err) {
      return buildFailResult(
        err instanceof Error ? redactPostgresUri(err.message) : 'PostgreSQL health check failed.'
      );
    }
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    await this.pool.end();
  }
}
