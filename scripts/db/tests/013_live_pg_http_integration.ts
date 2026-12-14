#!/usr/bin/env node
/**
 * Stage 2B.7.1 — Live PostgreSQL 16 HTTP Integration & Persistence Correctness Suite
 *
 * Exercises the real Express HTTP server (`createFocusAppWithStore`) backed by
 * the real PostgreSQL store (`createPostgresFocusDatabase`) against an isolated,
 * disposable PostgreSQL 16 database initialized with `scripts/db/bootstrap_roles.sql`
 * and migrations `001`–`018`.
 *
 * Architectural boundary:
 *   - The Express runtime currently persists state via `public.focus_runtime_state`
 *     through Migration 015 state SECURITY DEFINER RPCs (`runtime_app_state_load` /
 *     `runtime_app_state_save`) using `focus_app_service` (`mode: 'rpc'`).
 *   - Direct PostgreSQL state inspection assertions in this suite use a separate
 *     admin/inspector pool (`DATABASE_URL_ADMIN`) to read `public.focus_runtime_state`
 *     and `public.schema_migrations` directly, proving committed DB durability.
 *
 * Fail-closed disposable DB guardrails:
 *   - External `NODE_ENV` must NOT be `'production'`.
 *   - `FOCUS_DISPOSABLE_TEST_DB=true` is required.
 *   - `FOCUS_TEST_DB_NAME` must include an explicit test/disposable marker and
 *     must match both `DATABASE_URL_APP` and `DATABASE_URL_ADMIN`.
 *   - Both connection URIs must target a loopback host (`127.0.0.1`, `localhost`, `::1`).
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import type http from 'node:http';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import pg from 'pg';
import { createFocusAppWithStore } from '../../../server.ts';
import {
  createPostgresFocusDatabase,
  parsePostgresConnectionUri,
  redactPostgresUri,
  type PostgresJsonDatabase,
} from '../../../src/server/pgPersistentStore.ts';
import { createInitialFocusDatabase } from '../../../src/server/seedData.ts';
import type { FocusDatabaseSchema } from '../../../src/server/types.ts';

const DISALLOWED_PROD_DB_OR_HOST_PATTERN = /(?:^|[._-])(prod|production|live|main|primary)(?:$|[._-])/i;
const REQUIRED_TEST_DB_NAME_PATTERN = /(?:test|ci|scratch|disposable|ephemeral|stage2b71)/i;

function assertDisposableTestDatabase(connectionStrings: string[], env: NodeJS.ProcessEnv): string {
  const externalNodeEnv = String(env.NODE_ENV || '').trim().toLowerCase();
  if (externalNodeEnv === 'production') {
    throw new Error(
      'REFUSING LIVE PG HTTP TEST: External NODE_ENV=production is forbidden; use an isolated disposable test database.'
    );
  }
  if (String(env.FOCUS_DISPOSABLE_TEST_DB || '').trim() !== 'true') {
    throw new Error(
      'REFUSING LIVE PG HTTP TEST: FOCUS_DISPOSABLE_TEST_DB=true must be explicitly set.'
    );
  }
  const expectedDbName = String(env.FOCUS_TEST_DB_NAME || '').trim();
  if (!expectedDbName) {
    throw new Error('REFUSING LIVE PG HTTP TEST: FOCUS_TEST_DB_NAME is required.');
  }
  if (DISALLOWED_PROD_DB_OR_HOST_PATTERN.test(expectedDbName)) {
    throw new Error(
      `REFUSING LIVE PG HTTP TEST: FOCUS_TEST_DB_NAME "${expectedDbName}" matches forbidden production naming.`
    );
  }
  if (!REQUIRED_TEST_DB_NAME_PATTERN.test(expectedDbName)) {
    throw new Error(
      `REFUSING LIVE PG HTTP TEST: FOCUS_TEST_DB_NAME "${expectedDbName}" must contain a test/disposable marker.`
    );
  }

  for (const rawUri of connectionStrings) {
    const trimmed = String(rawUri || '').trim();
    if (!trimmed) {
      throw new Error('REFUSING LIVE PG HTTP TEST: empty database URI supplied.');
    }
    const parsed = parsePostgresConnectionUri(trimmed);
    if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
      throw new Error(`REFUSING LIVE PG HTTP TEST: invalid protocol (${redactPostgresUri(trimmed)}).`);
    }
    const host = (parsed.searchParams.get('host') || parsed.hostname || '').trim().toLowerCase();
    if (host !== '127.0.0.1' && host !== 'localhost' && host !== '::1' && host !== '[::1]') {
      throw new Error(
        `REFUSING LIVE PG HTTP TEST: non-loopback host "${host}" is disallowed (${redactPostgresUri(trimmed)}).`
      );
    }
    const dbFromPath = decodeURIComponent(parsed.pathname.replace(/^\/+/, '').split('/')[0] || '');
    if (dbFromPath !== expectedDbName) {
      throw new Error(
        `REFUSING LIVE PG HTTP TEST: URI database "${dbFromPath}" does not match FOCUS_TEST_DB_NAME "${expectedDbName}".`
      );
    }
  }

  return expectedDbName;
}

const appConnectionUri = String(process.env.DATABASE_URL_APP || '').trim();
const adminConnectionUri = String(process.env.DATABASE_URL_ADMIN || '').trim();
const validatedDbName = assertDisposableTestDatabase(
  [appConnectionUri, adminConnectionUri],
  process.env
);

const PG_CTL_BIN = '/usr/lib/postgresql/16/bin/pg_ctl';
const PG_DATA_DIR = String(process.env.PG_STAGE2B71_DATA_DIR || '').trim();
const PG_LOG_FILE = String(process.env.PG_STAGE2B71_LOG_FILE || '').trim();
const PG_PORT = String(process.env.PG_STAGE2B71_PORT || '55437').trim();
const PG_RUN_DIR = String(process.env.PG_STAGE2B71_RUN_DIR || '').trim();

function controlDisposablePgCluster(action: 'stop' | 'start'): void {
  if (!PG_DATA_DIR.startsWith('/tmp/')) {
    throw new Error(`Refusing pg_ctl ${action}: PG_STAGE2B71_DATA_DIR must reside under /tmp/.`);
  }
  const args =
    action === 'stop'
      ? `${PG_CTL_BIN} -D '${PG_DATA_DIR}' stop -m fast`
      : `${PG_CTL_BIN} -D '${PG_DATA_DIR}' -l '${PG_LOG_FILE}' -o "-p ${PG_PORT} -h 127.0.0.1 -k '${PG_RUN_DIR}'" start`;
  execFileSync('su', ['-s', '/bin/bash', 'appuser', '-c', args], {
    stdio: 'pipe',
  });
}

async function listenHttp(
  app: ReturnType<typeof createFocusAppWithStore>
): Promise<{ server: http.Server; baseUrl: string }> {
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve, reject) => {
    server.once('listening', () => resolve());
    server.once('error', reject);
  });
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  return { server, baseUrl: `http://127.0.0.1:${addr.port}` };
}

async function closeHttp(server: http.Server | null): Promise<void> {
  if (!server) return;
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

async function apiJson<T = Record<string, unknown>>(
  baseUrl: string,
  routePath: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
  } = {}
): Promise<{ status: number; data: T; headers: Headers }> {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = {
    Origin: baseUrl,
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${baseUrl}${routePath}`, {
    method,
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  let data: T;
  try {
    data = JSON.parse(text) as T;
  } catch {
    data = text as unknown as T;
  }
  return { status: res.status, data, headers: res.headers };
}

interface PgRuntimeRow {
  state_key: string;
  revision: number;
  updated_at: string;
  payload: FocusDatabaseSchema;
}

async function queryDirectPgState(adminPool: pg.Pool, stateKey = 'primary'): Promise<PgRuntimeRow> {
  const res = await adminPool.query<{
    state_key: string;
    revision: string | number;
    updated_at: Date | string;
    payload: FocusDatabaseSchema;
  }>(
    `SELECT state_key, revision, updated_at, payload
     FROM public.focus_runtime_state
     WHERE state_key = $1`,
    [stateKey]
  );
  assert.equal(res.rows.length, 1, `Expected 1 row in public.focus_runtime_state for "${stateKey}"`);
  const row = res.rows[0]!;
  return {
    state_key: row.state_key,
    revision: Number(row.revision),
    updated_at: String(row.updated_at),
    payload: row.payload,
  };
}

describe(`Stage 2B.7.1 Live PostgreSQL 16 HTTP Integration (${validatedDbName})`, () => {
  const origEnv = { ...process.env };
  const tempRoot = fs.mkdtempSync('/tmp/stage2b71-http-backups-');
  const prodSecret = crypto.randomBytes(48).toString('hex');
  let adminPool: pg.Pool;

  let activePgDb: PostgresJsonDatabase<FocusDatabaseSchema> | null = null;
  let activeHttpServer: http.Server | null = null;

  before(async () => {
    process.env.NODE_ENV = 'production';
    process.env.AUTH_SESSION_SECRET = prodSecret;
    process.env.ENABLE_DEV_PREVIEW_AUTH = 'false';
    process.env.ALLOW_JSON_FILE_STORAGE = 'false';
    process.env.FORCE_JSON_FILE_STORAGE = 'false';
    process.env.APP_PUBLIC_URL = 'https://stage2b71.focus-verify.local';
    process.env.ROOT_PLATFORM_OWNER_EMAIL = 'root-stage2b71@focus.local';

    adminPool = new pg.Pool({
      connectionString: adminConnectionUri,
      max: 4,
      ssl: false,
    });
    adminPool.on('error', () => undefined);
    // Ensure a clean primary state row at suite start
    await adminPool.query(`DELETE FROM public.focus_runtime_state WHERE state_key = 'primary'`);
  });

  after(async () => {
    await closeHttp(activeHttpServer);
    activeHttpServer = null;
    if (activePgDb) {
      await activePgDb.close().catch(() => undefined);
      activePgDb = null;
    }
    if (adminPool) {
      await adminPool.end().catch(() => undefined);
    }
    fs.rmSync(tempRoot, { recursive: true, force: true });
    process.env = origEnv;
  });

  let rootToken = '';
  let ownerToken = '';
  let empToken = '';
  let trialOrgId = '';
  let empId = '';
  let baselineBackup: { filename: string; sha256: string; revision: number } | null = null;

  it('Scenario A: Fail-closed unreachable PG startup, production-like Express + PG RPC readiness, and live PG outage 503 handling', async () => {
    // A1: Unreachable PostgreSQL fails closed and redacts credentials
    await assert.rejects(
      () =>
        createPostgresFocusDatabase({
          connectionString: `postgresql://focus_app_service:SuperSecretRawPw@127.0.0.1:59999/${validatedDbName}`,
          createInitialState: createInitialFocusDatabase,
          backupDir: tempRoot,
        }),
      (err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        assert.match(msg, /PostgreSQL initialization error/i);
        assert.ok(!msg.includes('SuperSecretRawPw'), 'Error message must redact PG password');
        return true;
      }
    );

    // A2: Real production-like Express + PG store connected as least-privilege focus_app_service
    activePgDb = await createPostgresFocusDatabase({
      connectionString: appConnectionUri,
      createInitialState: createInitialFocusDatabase,
      backupDir: tempRoot,
    });
    await activePgDb.flush();
    const app = createFocusAppWithStore(activePgDb);
    const listened = await listenHttp(app);
    activeHttpServer = listened.server;
    const baseUrl = listened.baseUrl;

    const healthRes = await apiJson<{ ok: boolean; service: string }>(baseUrl, '/api/health');
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.data.ok, true);
    assert.equal(healthRes.data.service, 'focus-rewards-api');

    const readyRes = await apiJson<{
      ok: boolean;
      setupRequired: boolean;
      storage: {
        engine: string;
        mode: string;
        migrationVersion: number | null;
        revision: number;
      };
    }>(baseUrl, '/api/health/ready');
    assert.equal(readyRes.status, 200);
    assert.equal(readyRes.data.ok, true);
    assert.equal(readyRes.data.setupRequired, true);
    assert.equal(readyRes.data.storage.engine, 'postgresql');
    assert.equal(readyRes.data.storage.mode, 'rpc');
    assert.ok(readyRes.data.storage.revision >= 1);

    // Verify migrations 001..018 applied directly in schema_migrations
    const migRes = await adminPool.query<{ max_ver: number; count: string }>(
      'SELECT MAX(version)::int AS max_ver, COUNT(*)::text AS count FROM public.schema_migrations'
    );
    assert.equal(migRes.rows[0]?.max_ver, 18);
    assert.equal(Number(migRes.rows[0]?.count), 18);

    // A3: Simulate genuine PostgreSQL unavailability via pg_ctl stop -> 503 -> pg_ctl start recovery
    if (PG_DATA_DIR) {
      controlDisposablePgCluster('stop');
      try {
        const downReady = await apiJson<{ ok: boolean; error: string }>(
          baseUrl,
          '/api/health/ready'
        );
        assert.equal(downReady.status, 503);
        assert.equal(downReady.data.ok, false);
        assert.equal(downReady.data.error, 'DATABASE_UNAVAILABLE');
      } finally {
        controlDisposablePgCluster('start');
      }
      const recoveredReady = await apiJson<{ ok: boolean; storage: { engine: string; mode: string } }>(
        baseUrl,
        '/api/health/ready'
      );
      assert.equal(recoveredReady.status, 200);
      assert.equal(recoveredReady.data.ok, true);
      assert.equal(recoveredReady.data.storage.engine, 'postgresql');
      assert.equal(recoveredReady.data.storage.mode, 'rpc');
    }
  });

  it('Scenario B: Authenticated HTTP mutations commit to PostgreSQL and survive full Express + pool restart', async () => {
    assert.ok(activePgDb && activeHttpServer);
    const addr = activeHttpServer.address();
    assert.ok(addr && typeof addr === 'object');
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    // 1. Bootstrap Root Platform Owner
    const bootstrapRes = await apiJson<{ token: string }>(baseUrl, '/api/auth/bootstrap-admin', {
      method: 'POST',
      body: {
        organizationName: 'FOCUS Stage2B71 Root Platform',
        displayName: 'Stage2B71 Root Owner',
        email: 'root-stage2b71@focus.local',
        password: 'RootStrong#Password2026!',
      },
    });
    assert.equal(bootstrapRes.status, 201);
    rootToken = bootstrapRes.data.token;
    assert.ok(rootToken.length > 20);

    // 2. Start Business Free Trial (provisions isolated Growth org + work:owner + session)
    const trialRes = await apiJson<{
      token: string;
      workspace: { organization: { id: string; name: string } };
    }>(baseUrl, '/api/auth/start-trial', {
      method: 'POST',
      body: {
        businessName: 'Helios Live PG Corp',
        ownerName: 'Dana Owner',
        email: 'dana@helios-pg.local',
        password: 'DanaStrong#Password2026!',
        currency: 'USD',
      },
    });
    assert.equal(trialRes.status, 201);
    ownerToken = trialRes.data.token;
    trialOrgId = trialRes.data.workspace.organization.id;
    assert.ok(trialOrgId);

    // 3. Create structure + employee invite + employee signup + start focus session
    const structRes = await apiJson(baseUrl, '/api/teacher/structures', {
      method: 'POST',
      token: ownerToken,
      body: { name: 'Engineering Persistence', structureType: 'team' },
    });
    assert.equal(structRes.status, 201);

    const codeRes = await apiJson<{ code: string }>(baseUrl, '/api/admin/access-codes', {
      method: 'POST',
      token: ownerToken,
      body: { codeType: 'employee', label: 'PG Verify', maxUses: 2, expiresInDays: 7 },
    });
    assert.equal(codeRes.status, 201);

    const empReg = await apiJson<{
      token: string;
      workspace: { currentUser: { id: string } };
    }>(baseUrl, '/api/auth/register-with-access-code', {
      method: 'POST',
      body: {
        code: codeRes.data.code,
        displayName: 'Evan Employee',
        email: 'evan@helios-pg.local',
        password: 'EvanStrong#Password2026!',
      },
    });
    assert.equal(empReg.status, 201);
    empToken = empReg.data.token;
    empId = empReg.data.workspace.currentUser.id;

    const focusStart = await apiJson<{ activeSession: { id: string } }>(baseUrl, '/api/focus/start', {
      method: 'POST',
      token: empToken,
      body: { durationMinutes: 25, category: 'Deep Work' },
    });
    assert.equal(focusStart.status, 201);

    // 4. Verify directly against PostgreSQL public.focus_runtime_state BEFORE shutdown
    const revBeforeRestart = activePgDb.getRevision();
    const pgRow = await queryDirectPgState(adminPool);
    assert.equal(pgRow.revision, revBeforeRestart);
    assert.ok(
      pgRow.payload.organizations.some((o) => o.id === trialOrgId && o.name === 'Helios Live PG Corp')
    );
    assert.ok(
      pgRow.payload.structures.some(
        (s) => s.organizationId === trialOrgId && s.name === 'Engineering Persistence'
      )
    );
    assert.ok(pgRow.payload.users.some((u) => u.id === empId && u.email === 'evan@helios-pg.local'));
    assert.ok(
      pgRow.payload.focusSessions.some((fs) => fs.userId === empId && fs.status === 'active')
    );

    // 5. Full Express server + PostgreSQL store restart
    await closeHttp(activeHttpServer);
    activeHttpServer = null;
    await activePgDb.close();
    activePgDb = null;

    activePgDb = await createPostgresFocusDatabase({
      connectionString: appConnectionUri,
      createInitialState: createInitialFocusDatabase,
      backupDir: tempRoot,
    });
    assert.equal(
      activePgDb.getRevision(),
      revBeforeRestart,
      'Fresh PostgresJsonDatabase instance must hydrate exact committed revision'
    );
    const appRestarted = createFocusAppWithStore(activePgDb);
    await activePgDb.flush();
    const expectedRevAfterRestart = activePgDb.getRevision();
    const restarted = await listenHttp(appRestarted);
    activeHttpServer = restarted.server;
    const baseUrl2 = restarted.baseUrl;

    // 6. Verify HTTP requests against restarted server recover all state & active sessions
    const readyAfter = await apiJson<{
      setupRequired: boolean;
      storage: { revision: number; organizationsCount: number };
    }>(baseUrl2, '/api/health/ready');
    assert.equal(readyAfter.status, 200);
    assert.equal(readyAfter.data.setupRequired, false);
    assert.equal(readyAfter.data.storage.revision, expectedRevAfterRestart);
    assert.ok(readyAfter.data.storage.organizationsCount >= 2);

    const ownerWorkspace = await apiJson<{
      organization: { name: string };
      structures: Array<{ name: string }>;
    }>(baseUrl2, '/api/workspace', { token: ownerToken });
    assert.equal(ownerWorkspace.status, 200);
    assert.equal(ownerWorkspace.data.organization.name, 'Helios Live PG Corp');
    assert.ok(
      ownerWorkspace.data.structures.some((s) => s.name === 'Engineering Persistence')
    );

    const empWorkspace = await apiJson<{
      activeSession: { status: string } | null;
    }>(baseUrl2, '/api/workspace', { token: empToken });
    assert.equal(empWorkspace.status, 200);
    assert.equal(empWorkspace.data.activeSession?.status, 'active');
  });

  it('Scenario C: Concurrent HTTP mutations persist sequentially without lost updates or revision corruption', async () => {
    assert.ok(activePgDb && activeHttpServer);
    const addr = activeHttpServer.address();
    assert.ok(addr && typeof addr === 'object');
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    const beforeRow = await queryDirectPgState(adminPool);
    const revBefore = beforeRow.revision;

    // C1: Two concurrent Express/store.update HTTP mutations
    const [s1, s2] = await Promise.all([
      apiJson(baseUrl, '/api/teacher/structures', {
        method: 'POST',
        token: ownerToken,
        body: { name: 'Concurrent Alpha Team', structureType: 'team' },
      }),
      apiJson(baseUrl, '/api/teacher/structures', {
        method: 'POST',
        token: ownerToken,
        body: { name: 'Concurrent Beta Team', structureType: 'team' },
      }),
    ]);
    assert.equal(s1.status, 201);
    assert.equal(s2.status, 201);
    assert.equal(activePgDb.hasPendingWrites(), false);

    const afterUpdateRow = await queryDirectPgState(adminPool);
    assert.equal(
      afterUpdateRow.revision,
      revBefore + 2,
      'Both concurrent HTTP update mutations must advance PG revision sequentially (+2)'
    );
    assert.ok(
      afterUpdateRow.payload.structures.some(
        (s) => s.organizationId === trialOrgId && s.name === 'Concurrent Alpha Team'
      )
    );
    assert.ok(
      afterUpdateRow.payload.structures.some(
        (s) => s.organizationId === trialOrgId && s.name === 'Concurrent Beta Team'
      )
    );

    // C2: Two concurrent transact() HTTP mutations (bonus goals)
    const [b1, b2] = await Promise.all([
      apiJson(baseUrl, '/api/bonus/goals', {
        method: 'POST',
        token: ownerToken,
        body: {
          name: 'Concurrent Bonus Goal 1',
          category: 'productivity_output',
          mode: 'quantitative',
          scope: 'organization',
          measurementType: 'focus_minutes',
          targetValue: 100,
          deadline: '2026-12-31',
          weight: 25,
          dataSource: 'manual',
        },
      }),
      apiJson(baseUrl, '/api/bonus/goals', {
        method: 'POST',
        token: ownerToken,
        body: {
          name: 'Concurrent Bonus Goal 2',
          category: 'productivity_output',
          mode: 'quantitative',
          scope: 'organization',
          measurementType: 'focus_minutes',
          targetValue: 200,
          deadline: '2026-12-31',
          weight: 30,
          dataSource: 'manual',
        },
      }),
    ]);
    assert.equal(b1.status, 201);
    assert.equal(b2.status, 201);

    const afterTransactRow = await queryDirectPgState(adminPool);
    assert.equal(afterTransactRow.revision, revBefore + 4);
    const goals = (afterTransactRow.payload.bonusGoals ?? []).filter(
      (g) => g.organizationId === trialOrgId
    );
    assert.ok(goals.some((g) => g.name === 'Concurrent Bonus Goal 1'));
    assert.ok(goals.some((g) => g.name === 'Concurrent Bonus Goal 2'));
  });

  it('Scenario D: Export routes and /api/admin/export security denial audit log flush to PG before HTTP response finishes', async () => {
    assert.ok(activePgDb && activeHttpServer);
    const addr = activeHttpServer.address();
    assert.ok(addr && typeof addr === 'object');
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    const beforeDenied = await queryDirectPgState(adminPool);
    const revBeforeDenied = beforeDenied.revision;
    const auditCountBefore = beforeDenied.payload.auditLogs.length;

    // D1: Denied GET /api/admin/export triggers failAuthz -> recordSecurityDenial -> 403 JSON
    // Verify PostgreSQL audit row is already committed the instant HTTP response resolves (no extra flush!)
    const deniedExport = await apiJson<{ error: string }>(
      baseUrl,
      '/api/admin/export?format=csv',
      { token: empToken }
    );
    assert.equal(deniedExport.status, 403);
    assert.equal(deniedExport.data.error, 'FORBIDDEN');
    assert.equal(
      activePgDb.hasPendingWrites(),
      false,
      'Pending PG writes must be flushed before returning denied /api/admin/export HTTP 403'
    );

    const afterDenied = await queryDirectPgState(adminPool);
    assert.equal(afterDenied.revision, revBeforeDenied + 1);
    assert.equal(afterDenied.payload.auditLogs.length, auditCountBefore + 1);
    assert.equal(afterDenied.payload.auditLogs[0]?.action, 'SECURITY_FORBIDDEN');
    assert.equal(afterDenied.payload.auditLogs[0]?.actorId, empId);

    // D2: Allowed GET /api/admin/export (res.send CSV & JSON)
    const allowedCsvRes = await fetch(`${baseUrl}/api/admin/export?format=csv`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    assert.equal(allowedCsvRes.status, 200);
    assert.match(allowedCsvRes.headers.get('content-type') || '', /text\/csv/i);
    const csvBody = await allowedCsvRes.text();
    assert.match(csvBody, /Concurrent Alpha Team/);
    assert.match(csvBody, /Concurrent Beta Team/);
    assert.equal(activePgDb.hasPendingWrites(), false);

    // D3: GET /api/bonus/reports/export & POST /api/bonus/payroll/export (res.send routes)
    const bonusReportsRes = await fetch(`${baseUrl}/api/bonus/reports/export?format=csv`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    assert.equal(bonusReportsRes.status, 200);
    assert.match(bonusReportsRes.headers.get('content-type') || '', /text\/csv/i);
    assert.equal(activePgDb.hasPendingWrites(), false);

    const beforePayroll = await queryDirectPgState(adminPool);
    const payrollRes = await fetch(`${baseUrl}/api/bonus/payroll/export`, {
      method: 'POST',
      headers: {
        Origin: baseUrl,
        Authorization: `Bearer ${ownerToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ format: 'json', markExported: true }),
    });
    assert.equal(payrollRes.status, 200);
    assert.ok(payrollRes.headers.get('x-payroll-batch-id'));
    assert.equal(activePgDb.hasPendingWrites(), false);

    const afterPayroll = await queryDirectPgState(adminPool);
    assert.equal(afterPayroll.revision, beforePayroll.revision + 1);
    assert.equal(afterPayroll.payload.bonusAuditEvents?.[0]?.action, 'payroll_exported');
  });

  it('Scenario E: restoreBackup awaits PostgreSQL commit, rejects tampered checksums, and survives restart immediately', async () => {
    assert.ok(activePgDb && activeHttpServer);
    const addr = activeHttpServer.address();
    assert.ok(addr && typeof addr === 'object');
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    // 1. Create baseline backup via API as Root Platform Owner
    const bkpRes = await apiJson<{ filename: string; sha256: string; revision: number }>(
      baseUrl,
      '/api/platform/backups',
      {
        method: 'POST',
        token: rootToken,
        body: { label: 'stage2b71-restore-base', stepUpPassword: 'RootStrong#Password2026!' },
      }
    );
    assert.equal(bkpRes.status, 201);
    baselineBackup = bkpRes.data;
    assert.equal(baselineBackup.sha256.length, 64);

    // 2. Mutate state AFTER backup so PG diverges
    const postBackupMut = await apiJson(baseUrl, '/api/teacher/structures', {
      method: 'POST',
      token: ownerToken,
      body: { name: 'Ephemeral Post-Backup Team', structureType: 'team' },
    });
    assert.equal(postBackupMut.status, 201);

    const divergedPg = await queryDirectPgState(adminPool);
    assert.ok(
      divergedPg.payload.structures.some((s) => s.name === 'Ephemeral Post-Backup Team'),
      'Post-backup mutation must be present in PostgreSQL before restore'
    );

    // 3. Tampered checksum / wrong expectedSha256 MUST reject and leave PG untouched
    const revBeforeBadRestore = divergedPg.revision;
    await assert.rejects(
      () => activePgDb!.restoreBackup(baselineBackup!.filename, '0'.repeat(64)),
      /checksum mismatch/i
    );
    const pgAfterBadRestore = await queryDirectPgState(adminPool);
    assert.equal(pgAfterBadRestore.revision, revBeforeBadRestore);
    assert.ok(
      pgAfterBadRestore.payload.structures.some((s) => s.name === 'Ephemeral Post-Backup Team')
    );

    // 4. Real restoreBackup MUST await PG persistence with ZERO extra flush() or delay
    const restoreResult = await activePgDb.restoreBackup(
      baselineBackup.filename,
      baselineBackup.sha256
    );
    assert.equal(restoreResult.sha256, baselineBackup.sha256);
    assert.equal(restoreResult.restoredRevision, revBeforeBadRestore + 1);
    assert.equal(
      activePgDb.hasPendingWrites(),
      false,
      'PostgreSQL restoreBackup must complete persistence before returning'
    );

    // Immediate direct PostgreSQL inspection without flush() or delay
    const restoredPg = await queryDirectPgState(adminPool);
    assert.equal(restoredPg.revision, restoreResult.restoredRevision);
    assert.equal(
      restoredPg.payload.structures.some((s) => s.name === 'Ephemeral Post-Backup Team'),
      false,
      'Direct PG query immediately after await restoreBackup must reflect reverted state'
    );
    assert.ok(
      restoredPg.payload.structures.some((s) => s.name === 'Concurrent Alpha Team'),
      'Baseline structures before backup must be preserved in PG after restore'
    );
    assert.ok(
      activePgDb.listBackups().some((b) => b.filename.includes('pre-restore')),
      'Restore must retain pre-restore safety snapshot'
    );

    // 5. Restart fresh store & Express server and verify HTTP reads match restored PG state
    await closeHttp(activeHttpServer);
    activeHttpServer = null;
    await activePgDb.close();
    activePgDb = null;

    activePgDb = await createPostgresFocusDatabase({
      connectionString: appConnectionUri,
      createInitialState: createInitialFocusDatabase,
      backupDir: tempRoot,
    });
    const appAfterRestore = createFocusAppWithStore(activePgDb);
    const srvAfterRestore = await listenHttp(appAfterRestore);
    activeHttpServer = srvAfterRestore.server;

    const wsAfterRestore = await apiJson<{ structures: Array<{ name: string }> }>(
      srvAfterRestore.baseUrl,
      '/api/workspace',
      { token: ownerToken }
    );
    assert.equal(wsAfterRestore.status, 200);
    assert.equal(
      wsAfterRestore.data.structures.some((s) => s.name === 'Ephemeral Post-Backup Team'),
      false
    );
    assert.ok(
      wsAfterRestore.data.structures.some((s) => s.name === 'Concurrent Alpha Team')
    );
  });
});
