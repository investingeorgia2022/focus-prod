import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { createFocusAppWithStore } from '../../../server.ts';
import { createPostgresFocusDatabase, type PostgresPoolLike } from '../pgPersistentStore.ts';
import { createInitialFocusDatabase } from '../seedData.ts';

interface CatalogProbeRow {
  has_state_table: boolean | null;
  has_load_fn: boolean | null;
  has_save_fn: boolean | null;
  can_load: boolean | null;
  can_save: boolean | null;
  has_session_renewal_fn: boolean | null;
  can_session_renew: boolean | null;
  has_relational_mfa_fn: boolean | null;
  can_relational_mfa: boolean | null;
  has_login_rate_status_fn: boolean | null;
  can_login_rate_status: boolean | null;
  has_login_rate_failure_fn: boolean | null;
  can_login_rate_failure: boolean | null;
  has_login_rate_clear_fn: boolean | null;
  can_login_rate_clear: boolean | null;
}

interface ReadinessMockOptions {
  pingSelect1Error?: Error;
  schemaMigrationsMaxVer?: number | null;
  schemaMigrationsError?: Error & { code?: string };
  catalogRow?: CatalogProbeRow | null;
  catalogEmptyRows?: boolean;
  catalogError?: Error & { code?: string };
}

function makePgError(message: string, code?: string): Error & { code?: string } {
  const err = new Error(message) as Error & { code?: string };
  if (code !== undefined) {
    err.code = code;
  }
  return err;
}

function createReadinessMockPool(opts: ReadinessMockOptions) {
  const queriesExecuted: string[] = [];
  let payloadJson = JSON.stringify(createInitialFocusDatabase());
  let revision = 1;

  const executeQuery = async (text: string, values?: unknown[]) => {
    queriesExecuted.push(text);

    // 1. ping() liveness probe
    if (text.trim() === 'SELECT 1 AS ok') {
      if (opts.pingSelect1Error) {
        throw opts.pingSelect1Error;
      }
      return { rows: [{ ok: 1 }], rowCount: 1 } as never;
    }

    // 2. ping() primary schema_migrations query
    if (text.includes('public.schema_migrations')) {
      if (opts.schemaMigrationsError) {
        throw opts.schemaMigrationsError;
      }
      return {
        rows: [{ max_ver: opts.schemaMigrationsMaxVer ?? null }],
        rowCount: 1,
      } as never;
    }

    // 3. ping() least-privilege pg_catalog fallback query
    if (text.includes('public.focus_runtime_state') && text.includes('has_state_table')) {
      if (opts.catalogError) {
        throw opts.catalogError;
      }
      if (opts.catalogEmptyRows) {
        return { rows: [], rowCount: 0 } as never;
      }
      return {
        rows: [
          opts.catalogRow ?? {
            has_state_table: true,
            has_load_fn: true,
            has_save_fn: true,
            can_load: true,
            can_save: true,
            has_session_renewal_fn: true,
            can_session_renew: true,
            has_relational_mfa_fn: true,
            can_relational_mfa: true,
          },
        ],
        rowCount: 1,
      } as never;
    }

    // 4. detectModeAndHydrate() startup queries
    if (text.includes('AS load_fn') && text.includes('AS save_fn')) {
      return {
        rows: [
          {
            load_fn: 'runtime_app_state_load(text)',
            save_fn: 'runtime_app_state_save(text,bigint,jsonb)',
          },
        ],
        rowCount: 1,
      } as never;
    }

    if (text.includes('AS can_load') && text.includes('AS can_save')) {
      return { rows: [{ can_load: true, can_save: true }], rowCount: 1 } as never;
    }

    if (text.includes('public.runtime_app_state_load')) {
      return {
        rows: [
          {
            state_revision: revision,
            state_payload: JSON.parse(payloadJson),
          },
        ],
        rowCount: 1,
      } as never;
    }

    if (text.includes('public.runtime_app_state_save')) {
      payloadJson = String(values?.[2] ?? payloadJson);
      revision += 1;
      return { rows: [{ next_revision: revision }], rowCount: 1 } as never;
    }

    throw new Error(`Unexpected SQL in readiness mock pool: ${text}`);
  };

  const poolFactory = (): PostgresPoolLike => ({
    connect: async () => ({
      query: executeQuery as never,
      release: () => undefined,
    }),
    query: executeQuery as never,
    end: async () => undefined,
    on: () => undefined,
  });

  return { poolFactory, queriesExecuted };
}

describe('Stage 2B.8.3.2 — Least-Privilege PostgreSQL Readiness Probe Correction', () => {
  const tempDirs: string[] = [];
  const origEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...origEnv };
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  async function openDbWithMock(opts: ReadinessMockOptions) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'focus-readiness-probe-'));
    tempDirs.push(tmpDir);
    const { poolFactory, queriesExecuted } = createReadinessMockPool(opts);
    const pgDb = await createPostgresFocusDatabase({
      connectionString: 'postgresql://focus_app_service:testpw@127.0.0.1:5432/focus_test',
      createInitialState: createInitialFocusDatabase,
      backupDir: tmpDir,
      poolFactory,
    });
    return { pgDb, queriesExecuted };
  }

  it('A1. Positive: SQLSTATE 42501 triggers catalog fallback on runtime pool and returns migrationVersion: 18 when all 15 checks pass', async () => {
    const { pgDb, queriesExecuted } = await openDbWithMock({
      schemaMigrationsError: makePgError('permission denied for table schema_migrations', '42501'),
      catalogRow: {
        has_state_table: true,
        has_load_fn: true,
        has_save_fn: true,
        can_load: true,
        can_save: true,
        has_session_renewal_fn: true,
        can_session_renew: true,
        has_relational_mfa_fn: true,
        can_relational_mfa: true,
        has_login_rate_status_fn: true,
        can_login_rate_status: true,
        has_login_rate_failure_fn: true,
        can_login_rate_failure: true,
        has_login_rate_clear_fn: true,
        can_login_rate_clear: true,
      },
    });

    try {
      const health = await pgDb.ping();
      assert.equal(health.ok, true);
      assert.equal(health.engine, 'postgresql');
      assert.equal(health.mode, 'rpc');
      assert.equal(health.migrationVersion, 18);
      assert.equal(health.error, undefined);

      const fallbackQueries = queriesExecuted.filter(
        (q) => q.includes('public.focus_runtime_state') && q.includes('has_function_privilege')
      );
      assert.equal(fallbackQueries.length, 1);
      assert.match(fallbackQueries[0]!, /to_regclass\('public\.focus_runtime_state'\)/);
      assert.match(fallbackQueries[0]!, /to_regprocedure\('public\.runtime_app_state_load\(text\)'\)/);
      assert.match(
        fallbackQueries[0]!,
        /to_regprocedure\('public\.runtime_app_state_save\(text, bigint, jsonb\)'\)/
      );
      assert.match(
        fallbackQueries[0]!,
        /has_function_privilege\(current_user, 'public\.runtime_app_state_load\(text\)', 'EXECUTE'\)/
      );
      assert.match(
        fallbackQueries[0]!,
        /has_function_privilege\(current_user, 'public\.runtime_app_state_save\(text, bigint, jsonb\)', 'EXECUTE'\)/
      );
      assert.match(
        fallbackQueries[0]!,
        /has_function_privilege\(current_user, 'public\.auth_renew_own_session\(\)', 'EXECUTE'\)/
      );
      assert.match(fallbackQueries[0]!, /to_regprocedure\('public\.auth_create_login_session\(/);
      assert.match(fallbackQueries[0]!, /has_function_privilege\(current_user, 'public\.auth_create_login_session\(/);
    } finally {
      await pgDb.close();
    }
  });

  it('A2. Positive HTTP: GET /api/health/ready returns 200 with migrationVersion: 18 and hides DB details under focus_app_service 42501', async () => {
    process.env.NODE_ENV = 'production';
    process.env.AUTH_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

    const { pgDb } = await openDbWithMock({
      schemaMigrationsError: makePgError('permission denied for table schema_migrations', '42501'),
      catalogRow: {
        has_state_table: true,
        has_load_fn: true,
        has_save_fn: true,
        can_load: true,
        can_save: true,
      has_session_renewal_fn: true,
      can_session_renew: true,
      has_relational_mfa_fn: true,
      can_relational_mfa: true,
      has_login_rate_status_fn: true,
      can_login_rate_status: true,
      has_login_rate_failure_fn: true,
      can_login_rate_failure: true,
      has_login_rate_clear_fn: true,
      can_login_rate_clear: true,
      },
    });

    const app = createFocusAppWithStore(pgDb);
    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve, reject) => {
      server.once('listening', () => resolve());
      server.once('error', reject);
    });

    try {
      const addr = server.address();
      assert.ok(addr && typeof addr === 'object');
      const res = await fetch(`http://127.0.0.1:${addr.port}/api/health/ready`);
      assert.equal(res.status, 200);
      const rawText = await res.text();
      assert.ok(!rawText.includes('42501'));
      assert.ok(!rawText.includes('permission denied'));

      const body = JSON.parse(rawText) as {
        ok: boolean;
        storage: { engine: string; mode: string; migrationVersion: number | null };
      };
      assert.equal(body.ok, true);
      assert.equal(body.storage.engine, 'postgresql');
      assert.equal(body.storage.mode, 'rpc');
      assert.equal(body.storage.migrationVersion, 18);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await pgDb.close();
    }
  });

  it('B1. Negative: returns migrationVersion: null when any of the 15 catalog/privilege checks is false or null', async () => {
    const baseTrue: CatalogProbeRow = {
      has_state_table: true,
      has_load_fn: true,
      has_save_fn: true,
      can_load: true,
      can_save: true,
      has_session_renewal_fn: true,
      can_session_renew: true,
      has_relational_mfa_fn: true,
      can_relational_mfa: true,
      has_login_rate_status_fn: true,
      can_login_rate_status: true,
      has_login_rate_failure_fn: true,
      can_login_rate_failure: true,
      has_login_rate_clear_fn: true,
      can_login_rate_clear: true,
    };

    const failingCases: Array<{ label: string; row: CatalogProbeRow }> = [
      { label: 'runtime state table missing', row: { ...baseTrue, has_state_table: false } },
      { label: 'load function missing', row: { ...baseTrue, has_load_fn: false } },
      { label: 'save function missing', row: { ...baseTrue, has_save_fn: false } },
      { label: 'load EXECUTE privilege missing', row: { ...baseTrue, can_load: false } },
      { label: 'save EXECUTE privilege missing', row: { ...baseTrue, can_save: false } },
      { label: 'session renewal function missing', row: { ...baseTrue, has_session_renewal_fn: false } },
      { label: 'session renewal EXECUTE privilege missing', row: { ...baseTrue, can_session_renew: false } },
      { label: 'relational MFA function missing', row: { ...baseTrue, has_relational_mfa_fn: false } },
      { label: 'relational MFA EXECUTE privilege missing', row: { ...baseTrue, can_relational_mfa: false } },
      { label: 'login rate status function missing', row: { ...baseTrue, has_login_rate_status_fn: false } },
      { label: 'login rate status EXECUTE privilege missing', row: { ...baseTrue, can_login_rate_status: false } },
      { label: 'login rate failure function missing', row: { ...baseTrue, has_login_rate_failure_fn: false } },
      { label: 'login rate failure EXECUTE privilege missing', row: { ...baseTrue, can_login_rate_failure: false } },
      { label: 'login rate clear function missing', row: { ...baseTrue, has_login_rate_clear_fn: false } },
      { label: 'login rate clear EXECUTE privilege missing', row: { ...baseTrue, can_login_rate_clear: false } },
      { label: 'null catalog column', row: { ...baseTrue, can_save: null } },
    ];

    for (const tc of failingCases) {
      const { pgDb } = await openDbWithMock({
        schemaMigrationsError: makePgError('permission denied for table schema_migrations', '42501'),
        catalogRow: tc.row,
      });
      try {
        const health = await pgDb.ping();
        assert.equal(health.ok, true, `Expected ping ok=true for "${tc.label}"`);
        assert.equal(health.mode, 'rpc');
        assert.equal(
          health.migrationVersion,
          null,
          `Expected migrationVersion=null when "${tc.label}"`
        );
        assert.equal(health.error, undefined);
      } finally {
        await pgDb.close();
      }
    }
  });

  it('B2. Negative: returns migrationVersion: null when catalog fallback returns empty rows or throws', async () => {
    const emptyResDb = await openDbWithMock({
      schemaMigrationsError: makePgError('permission denied for table schema_migrations', '42501'),
      catalogEmptyRows: true,
    });
    try {
      const health = await emptyResDb.pgDb.ping();
      assert.equal(health.ok, true);
      assert.equal(health.migrationVersion, null);
      assert.equal(health.error, undefined);
    } finally {
      await emptyResDb.pgDb.close();
    }

    const failingCatalogDb = await openDbWithMock({
      schemaMigrationsError: makePgError('permission denied for table schema_migrations', '42501'),
      catalogError: makePgError('pg_catalog query failed unexpectedly', 'XX000'),
    });
    try {
      const health = await failingCatalogDb.pgDb.ping();
      assert.equal(health.ok, true);
      assert.equal(health.migrationVersion, null);
      assert.equal(health.error, undefined);
    } finally {
      await failingCatalogDb.pgDb.close();
    }
  });

  it('B3. Negative: unrelated (non-42501) schema_migrations errors never trigger fallback and return migrationVersion: null', async () => {
    const unrelatedErrors = [
      makePgError('internal database fault', 'XX000'),
      makePgError('connection reset', '08006'),
      makePgError('error without sqlstate'),
    ];

    for (const err of unrelatedErrors) {
      const { pgDb, queriesExecuted } = await openDbWithMock({
        schemaMigrationsError: err,
        catalogRow: {
          has_state_table: true,
          has_load_fn: true,
          has_save_fn: true,
          can_load: true,
          can_save: true,
        has_session_renewal_fn: true,
        can_session_renew: true,
        has_relational_mfa_fn: true,
        can_relational_mfa: true,
        has_login_rate_status_fn: true,
        can_login_rate_status: true,
        has_login_rate_failure_fn: true,
        can_login_rate_failure: true,
        has_login_rate_clear_fn: true,
        can_login_rate_clear: true,
        },
      });
      try {
        const health = await pgDb.ping();
        assert.equal(health.ok, true);
        assert.equal(health.migrationVersion, null);
        assert.equal(health.error, undefined);

        const fallbackQueries = queriesExecuted.filter((q) =>
          q.includes('public.focus_runtime_state')
        );
        assert.equal(
          fallbackQueries.length,
          0,
          `Unrelated error (${err.code ?? 'no-code'}) must not trigger catalog fallback`
        );
      } finally {
        await pgDb.close();
      }
    }
  });

  it('C1. Regression: owner-role direct schema_migrations query succeeds without invoking catalog fallback', async () => {
    const { pgDb, queriesExecuted } = await openDbWithMock({
      schemaMigrationsMaxVer: 18,
    });

    try {
      const health = await pgDb.ping();
      assert.equal(health.ok, true);
      assert.equal(health.migrationVersion, 18);
      const fallbackQueries = queriesExecuted.filter((q) =>
        q.includes('public.focus_runtime_state')
      );
      assert.equal(fallbackQueries.length, 0);
    } finally {
      await pgDb.close();
    }
  });

  it('C2. Regression: PostgreSQL connection outage returns 503 DATABASE_UNAVAILABLE without leaking raw DB errors', async () => {
    process.env.NODE_ENV = 'production';
    process.env.AUTH_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

    const { pgDb } = await openDbWithMock({
      pingSelect1Error: makePgError(
        'connect ECONNREFUSED postgresql://focus_app_service:SuperSecret123@127.0.0.1:5432/focus_test',
        'ECONNREFUSED'
      ),
    });

    const app = createFocusAppWithStore(pgDb);
    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve, reject) => {
      server.once('listening', () => resolve());
      server.once('error', reject);
    });

    try {
      const addr = server.address();
      assert.ok(addr && typeof addr === 'object');
      const res = await fetch(`http://127.0.0.1:${addr.port}/api/health/ready`);
      assert.equal(res.status, 503);
      const rawText = await res.text();
      assert.ok(!rawText.includes('SuperSecret123'));
      assert.ok(!rawText.includes('ECONNREFUSED'));
      const body = JSON.parse(rawText) as { ok: boolean; error: string };
      assert.equal(body.ok, false);
      assert.equal(body.error, 'DATABASE_UNAVAILABLE');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await pgDb.close();
    }
  });
});
