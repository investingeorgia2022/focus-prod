import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { createFocusApp, createFocusAppWithStore, resolveTrustProxyHops } from '../../../server.ts';
import { createJsonFileDatabase } from '../persistentStore.ts';
import {
  createPostgresFocusDatabase,
  type PostgresPoolLike,
} from '../pgPersistentStore.ts';
import { createInitialFocusDatabase } from '../seedData.ts';

interface InMemoryPgRow {
  stateKey: string;
  revision: number;
  payloadJson: string;
}

interface TestState {
  label: string;
  support: string;
  count: number;
  events: string[];
}

function createInitialTestState(): TestState {
  return {
    label: 'initial',
    support: 'initial@example.com',
    count: 10,
    events: [],
  };
}

class FaultInjectablePgBacking {
  rows = new Map<string, InMemoryPgRow>();
  writeAttempts = 0;
  loginRateLimitStatusAllowed = true;
  loginRateLimitFailureAllowed = true;
  loginRateLimitStatusChecks = 0;
  loginRateLimitFailureChecks = 0;
  loginRateLimitClearChecks = 0;
  loginRateLimitQueryError: Error | null = null;
  private queuedWriteRules: Array<{
    failError?: Error;
    gate?: Promise<void>;
    onStart?: () => void;
  }> = [];

  queueNextWriteRule(rule: {
    failError?: Error;
    gate?: Promise<void>;
    onStart?: () => void;
  }) {
    this.queuedWriteRules.push(rule);
  }

  pendingRuleCount(): number {
    return this.queuedWriteRules.length;
  }

  clearWriteRules() {
    this.queuedWriteRules.length = 0;
  }

  createPoolFactory(): () => PostgresPoolLike {
    return () => {
      const executeQuery = async (text: string, values?: unknown[]) => {
        if (text.includes('auth_login_rate_limit_status')) {
          this.loginRateLimitStatusChecks += 1;
          if (this.loginRateLimitQueryError) throw this.loginRateLimitQueryError;
          return {
            rows: [{ allowed: this.loginRateLimitStatusAllowed, retry_after_seconds: 60 }],
            rowCount: 1,
          } as never;
        }
        if (text.includes('auth_login_rate_limit_failure')) {
          this.loginRateLimitFailureChecks += 1;
          if (this.loginRateLimitQueryError) throw this.loginRateLimitQueryError;
          return {
            rows: [{ allowed: this.loginRateLimitFailureAllowed, retry_after_seconds: 60 }],
            rowCount: 1,
          } as never;
        }
        if (text.includes('auth_login_rate_limit_clear_email')) {
          this.loginRateLimitClearChecks += 1;
          return { rows: [{ cleared: true }], rowCount: 1 } as never;
        }
        if (text.includes('SELECT 1 AS ok')) {
          return { rows: [{ ok: 1 }], rowCount: 1 } as never;
        }
        if (text.includes('to_regprocedure')) {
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
        if (text.includes('has_function_privilege')) {
          return { rows: [{ can_load: true, can_save: true }], rowCount: 1 } as never;
        }
        if (text.includes('public.runtime_app_state_load')) {
          const stateKey = String(values?.[0] ?? 'primary');
          const row = this.rows.get(stateKey);
          if (!row) return { rows: [], rowCount: 0 } as never;
          return {
            rows: [
              {
                state_revision: row.revision,
                state_payload: JSON.parse(row.payloadJson),
              },
            ],
            rowCount: 1,
          } as never;
        }
        if (text.includes('public.runtime_app_state_save')) {
          const stateKey = String(values?.[0] ?? 'primary');
          const expectedRev = Number(values?.[1] ?? 0);
          const payloadJson = String(values?.[2] ?? '{}');

          this.writeAttempts += 1;
          const rule = this.queuedWriteRules.shift();
          rule?.onStart?.();
          if (rule?.gate) {
            await rule.gate;
          }
          if (rule?.failError) {
            throw rule.failError;
          }

          const existing = this.rows.get(stateKey);
          if (!existing) {
            if (expectedRev !== 0) {
              throw new Error(`Revision conflict: expected ${expectedRev}, row missing.`);
            }
            this.rows.set(stateKey, { stateKey, revision: 1, payloadJson });
            return { rows: [{ next_revision: 1 }], rowCount: 1 } as never;
          }
          if (existing.revision !== expectedRev) {
            throw new Error(
              `Revision conflict: expected ${expectedRev}, found ${existing.revision}.`
            );
          }
          const nextRev = existing.revision + 1;
          this.rows.set(stateKey, { stateKey, revision: nextRev, payloadJson });
          return { rows: [{ next_revision: nextRev }], rowCount: 1 } as never;
        }
        if (text.includes('schema_migrations')) {
          return { rows: [{ max_ver: 15 }], rowCount: 1 } as never;
        }
        return { rows: [], rowCount: 0 } as never;
      };

      return {
        connect: async () => ({
          query: executeQuery as never,
          release: () => undefined,
        }),
        query: executeQuery as never,
        end: async () => undefined,
        on: () => undefined,
      };
    };
  }
}

function deferred() {
  let resolve!: () => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('Stage 2B.8.2 — Pilot Hardening Regression Suite', () => {
  const originalEnv = { ...process.env };
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const key of Object.keys(process.env)) {
      if (!(key in originalEnv)) {
        delete process.env[key];
      }
    }
    Object.assign(process.env, originalEnv);

    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('01. PG write failure does not leave live in-memory state silently diverged from committed PG state', async () => {
    const pgBacking = new FaultInjectablePgBacking();
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'focus-pg-fail-'));
    tempDirs.push(tmpDir);

    const db = await createPostgresFocusDatabase<TestState>({
      connectionString: 'postgresql://app:pw@127.0.0.1:5432/focus',
      createInitialState: createInitialTestState,
      backupDir: tmpDir,
      poolFactory: pgBacking.createPoolFactory(),
    });

    try {
      const baselineRev = db.getRevision();
      assert.equal(baselineRev, 1);
      assert.equal(db.read().label, 'initial');

      // Fail synchronous-API updateSync write
      pgBacking.queueNextWriteRule({ failError: new Error('Simulated PG disk full on sync write') });
      db.update((draft) => {
        draft.label = 'DIVERGED_SYNC_NAME';
        draft.events.push('should-revert');
      });

      await assert.rejects(() => db.flush(), /Simulated PG disk full on sync write/);

      // Live memory & committed PG state must match and NOT contain the failed write
      assert.equal(db.read().label, 'initial');
      assert.deepEqual(db.read().events, []);
      assert.equal(db.getRevision(), baselineRev);
      const committedRow = pgBacking.rows.get('primary');
      assert.ok(committedRow);
      assert.equal(committedRow.revision, baselineRev);
      assert.equal((JSON.parse(committedRow.payloadJson) as TestState).label, 'initial');

      // Fail transact write
      pgBacking.queueNextWriteRule({ failError: new Error('Simulated PG timeout on transact') });
      await assert.rejects(
        () =>
          db.transact((draft) => {
            draft.label = 'DIVERGED_TX_NAME';
            draft.count = 999;
          }),
        /Simulated PG timeout on transact/
      );

      assert.equal(db.read().label, 'initial');
      assert.equal(db.read().count, 10);
      assert.equal(db.getRevision(), baselineRev);
      assert.equal(pgBacking.rows.get('primary')?.revision, baselineRev);
    } finally {
      await db.close();
    }
  });

  it('02. Successful later write cannot silently clear an earlier unresolved persistence failure, and recovery succeeds after flush observes it', async () => {
    const pgBacking = new FaultInjectablePgBacking();
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'focus-pg-recover-'));
    tempDirs.push(tmpDir);

    const db = await createPostgresFocusDatabase<TestState>({
      connectionString: 'postgresql://app:pw@127.0.0.1:5432/focus',
      createInitialState: createInitialTestState,
      backupDir: tmpDir,
      poolFactory: pgBacking.createPoolFactory(),
    });

    try {
      const gate1 = deferred();
      pgBacking.queueNextWriteRule({
        gate: gate1.promise,
        failError: new Error('First write failure must remain visible'),
      });
      // Write #1: fails
      db.update((draft) => {
        draft.label = 'FAILED_WRITE_1';
      });

      // Let Write #1 fail in the worker BEFORE flush() is called
      gate1.resolve();
      await new Promise((r) => setTimeout(r, 20));

      // Write #2 (transact) succeeds cleanly while Write #1's failure is still unobserved by flush()
      await db.transact((draft) => {
        draft.support = 'recovered-support@example.com';
      });

      // flush() MUST still reject with Write #1's unresolved error!
      await assert.rejects(() => db.flush(), /First write failure must remain visible/);

      // Committed state has Write #2 only (never Write #1)
      assert.equal(db.read().label, 'initial');
      assert.equal(db.read().support, 'recovered-support@example.com');

      // Recovery write after flush() observed the failure must succeed cleanly
      db.update((draft) => {
        draft.label = 'RECOVERED_NAME';
      });
      await db.flush();

      assert.equal(db.read().label, 'RECOVERED_NAME');
      const pgState = JSON.parse(pgBacking.rows.get('primary')!.payloadJson) as TestState;
      assert.equal(pgState.label, 'RECOVERED_NAME');
      assert.equal(pgState.support, 'recovered-support@example.com');
    } finally {
      await db.close();
    }
  });

  it('03. Concurrent mutations prevent lost updates, preserve newer/prior commits on partial failure, and never leak failed parent mutations', async () => {
    const pgBacking = new FaultInjectablePgBacking();
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'focus-pg-concurrent-'));
    tempDirs.push(tmpDir);

    const db = await createPostgresFocusDatabase<TestState>({
      connectionString: 'postgresql://app:pw@127.0.0.1:5432/focus',
      createInitialState: createInitialTestState,
      backupDir: tmpDir,
      poolFactory: pgBacking.createPoolFactory(),
    });

    try {
      // Case A: Concurrent updateSync + transact both succeed without lost updates
      const g1 = deferred();
      pgBacking.queueNextWriteRule({ gate: g1.promise });
      db.update((d) => {
        d.label = 'CONCURRENT_A';
        d.events.push('e1');
      });
      const txConcurrent = db.transact((d) => {
        d.support = 'concurrent-tx@example.com';
        d.events.push('e2-tx');
      });
      db.update((d) => {
        d.count = 45;
        d.events.push('e3');
      });
      g1.resolve();
      await txConcurrent;
      await db.flush();

      assert.equal(db.read().label, 'CONCURRENT_A');
      assert.equal(db.read().count, 45);
      assert.equal(db.read().support, 'concurrent-tx@example.com');
      assert.deepEqual(db.read().events, ['e1', 'e3', 'e2-tx']);
      assert.equal(pgBacking.rows.get('primary')?.revision, 4);

      // Case B: Mutation 1 succeeds while concurrent Mutation 2 fails -> rollback MUST preserve Mutation 1!
      const gSuccess = deferred();
      pgBacking.queueNextWriteRule({ gate: gSuccess.promise }); // M1 succeeds
      pgBacking.queueNextWriteRule({ failError: new Error('M2 concurrent PG failure') }); // M2 fails

      db.update((d) => {
        d.label = 'M1_MUST_SURVIVE';
      });
      db.update((d) => {
        d.support = 'm2-must-rollback@example.com';
      });
      gSuccess.resolve();

      await assert.rejects(() => db.flush(), /M2 concurrent PG failure/);
      assert.equal(
        db.read().label,
        'M1_MUST_SURVIVE',
        'Rollback of failed M2 must not clobber committed M1'
      );
      assert.equal(
        db.read().support,
        'concurrent-tx@example.com',
        'Failed M2 change must roll back to M1 committed state'
      );
      assert.equal(pgBacking.rows.get('primary')?.revision, 5);

      // Case C: Mutation 1 fails while concurrent sync Mutation 2 is queued -> M1 must NEVER leak into PG
      const gFailParent = deferred();
      pgBacking.queueNextWriteRule({
        gate: gFailParent.promise,
        failError: new Error('M1 parent write rejected'),
      });
      pgBacking.queueNextWriteRule({}); // If M2 tried writing to PG, PG would succeed — store must abort it!
      const attemptsBefore = pgBacking.writeAttempts;

      db.update((d) => {
        d.label = 'LEAKED_PARENT_FORBIDDEN';
      });
      db.update((d) => {
        d.count = 999;
      });
      gFailParent.resolve();

      await assert.rejects(() => db.flush(), /M1 parent write rejected/);
      assert.equal(
        pgBacking.writeAttempts - attemptsBefore,
        1,
        'Dependent stacked sync mutation must abort without leaking failed parent snapshot to PG'
      );
      assert.equal(db.read().label, 'M1_MUST_SURVIVE');
      assert.equal(db.read().count, 45);
      const pgAfterC = JSON.parse(pgBacking.rows.get('primary')!.payloadJson) as TestState;
      assert.equal(pgAfterC.label, 'M1_MUST_SURVIVE');
      assert.equal(pgAfterC.count, 45);
      assert.equal(pgBacking.pendingRuleCount(), 1, 'Unused rule for aborted M2 must remain unconsumed');
      pgBacking.clearWriteRules();

      // Case D: Concurrent updateSync M1 fails while transact M2 is queued -> M2 runs cleanly on committed state and M1 failure still surfaces on flush()
      const gFailSync = deferred();
      pgBacking.queueNextWriteRule({
        gate: gFailSync.promise,
        failError: new Error('M1 sync failed before concurrent tx'),
      });
      pgBacking.queueNextWriteRule({}); // M2 tx succeeds cleanly on committed state

      db.update((d) => {
        d.label = 'FAILED_SYNC_BEFORE_TX';
      });
      const txAfterFailedSync = db.transact((d) => {
        d.count = 88;
      });
      gFailSync.resolve();

      await txAfterFailedSync;
      assert.equal(db.read().label, 'M1_MUST_SURVIVE');
      assert.equal(db.read().count, 88);
      await assert.rejects(() => db.flush(), /M1 sync failed before concurrent tx/);
    } finally {
      await db.close();
    }
  });

  it('04. Restart durability preserves committed state & revision across re-instantiation', async () => {
    const pgBacking = new FaultInjectablePgBacking();
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'focus-pg-restart-'));
    tempDirs.push(tmpDir);

    const db1 = await createPostgresFocusDatabase<TestState>({
      connectionString: 'postgresql://app:pw@127.0.0.1:5432/focus',
      createInitialState: createInitialTestState,
      backupDir: tmpDir,
      poolFactory: pgBacking.createPoolFactory(),
    });

    db1.update((d) => {
      d.label = 'Durable Restart Org';
    });
    await db1.transact((d) => {
      d.count = 60;
    });
    await db1.flush();
    const expectedRev = db1.getRevision();
    await db1.close();

    const db2 = await createPostgresFocusDatabase<TestState>({
      connectionString: 'postgresql://app:pw@127.0.0.1:5432/focus',
      createInitialState: createInitialTestState,
      backupDir: tmpDir,
      poolFactory: pgBacking.createPoolFactory(),
    });
    try {
      assert.equal(db2.getRevision(), expectedRev);
      assert.equal(db2.read().label, 'Durable Restart Org');
      assert.equal(db2.read().count, 60);
    } finally {
      await db2.close();
    }
  });

  it('05. HTTP responses never report 200/201 after PG persistence failure and rollback state safely', async () => {
    process.env.NODE_ENV = 'production';
    process.env.AUTH_SESSION_SECRET = crypto.randomBytes(32).toString('hex');
    process.env.AUTH_RATE_LIMIT_SECRET = crypto.randomBytes(32).toString('hex');
    process.env.ALLOW_CUSTOM_ROOT_BOOTSTRAP_EMAIL = 'true';

    const pgBacking = new FaultInjectablePgBacking();
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'focus-pg-http-'));
    tempDirs.push(tmpDir);

    const pgDb = await createPostgresFocusDatabase({
      connectionString: 'postgresql://app:pw@127.0.0.1:5432/focus',
      createInitialState: createInitialFocusDatabase,
      backupDir: tmpDir,
      poolFactory: pgBacking.createPoolFactory(),
    });

    const app = createFocusAppWithStore(pgDb);
    await pgDb.flush();

    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve, reject) => {
      server.once('listening', () => resolve());
      server.once('error', reject);
    });

    try {
      const addr = server.address();
      assert.ok(addr && typeof addr === 'object');
      const baseUrl = `http://127.0.0.1:${addr.port}`;

      // 1) Bootstrap initial admin succeeds (201)
      const bootRes = await fetch(`${baseUrl}/api/auth/bootstrap-admin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: baseUrl },
        body: JSON.stringify({
          organizationName: 'HTTP Persistence Corp',
          displayName: 'Admin One',
          email: 'admin@http-persist.example',
          password: 'ValidStrong#Password2026!',
        }),
      });
      assert.equal(bootRes.status, 201);
      const revAfterBoot = pgDb.getRevision();

      // 2) Next login fails in PostgreSQL -> MUST return 503 PERSISTENCE_UNAVAILABLE (never 200!)
      pgBacking.queueNextWriteRule({ failError: new Error('Simulated PG write failure during login') });
      const failedLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: baseUrl },
        body: JSON.stringify({
          email: 'admin@http-persist.example',
          password: 'ValidStrong#Password2026!',
        }),
      });
      assert.equal(failedLoginRes.status, 503);
      const errBody = (await failedLoginRes.json()) as { error: string };
      assert.equal(errBody.error, 'PERSISTENCE_UNAVAILABLE');
      // Failed login session must NOT remain in live memory or PG
      assert.equal(pgDb.getRevision(), revAfterBoot);
      assert.equal(pgDb.read().sessions?.length, 1);

      // 3) Recovery login succeeds cleanly after failure (returns 200 and commits session)
      const recoveredLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: baseUrl },
        body: JSON.stringify({
          email: 'admin@http-persist.example',
          password: 'ValidStrong#Password2026!',
        }),
      });
      assert.equal(recoveredLoginRes.status, 200);
      assert.equal(pgDb.read().sessions?.length, 2);
      assert.equal(pgBacking.rows.get('primary')?.revision, pgDb.getRevision());
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await pgDb.close();
    }
  });

  it('06. Existing synchronous JsonFileDatabase behavior remains compatible across update, transact, rollback, and reload', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'focus-json-compat-'));
    tempDirs.push(tmpDir);
    const dbFile = path.join(tmpDir, 'state.json');

    const db1 = createJsonFileDatabase<TestState>(dbFile, createInitialTestState);
    const rev1 = db1.getRevision();
    db1.update((d) => {
      d.label = 'Sync JSON Org';
    });
    assert.equal(db1.getRevision(), rev1 + 1);

    assert.throws(() => {
      db1.update((d) => {
        d.label = 'SHOULD_NOT_STICK';
        throw new Error('sync mutator boom');
      });
    }, /sync mutator boom/);
    assert.equal(db1.read().label, 'Sync JSON Org');

    await db1.transact((d) => {
      d.count = 33;
    });
    assert.equal(db1.read().count, 33);

    const db2 = createJsonFileDatabase<TestState>(dbFile, createInitialTestState);
    assert.equal(db2.read().label, 'Sync JSON Org');
    assert.equal(db2.read().count, 33);
  });

  it('07. TRUST_PROXY_HOPS validation preserves default 1, accepts 0..10, rejects unsafe/invalid values, and controls client IP rate limiting', async () => {
    // Validation matrix
    assert.equal(resolveTrustProxyHops(undefined), 1);
    assert.equal(resolveTrustProxyHops(''), 1);
    assert.equal(resolveTrustProxyHops('   '), 1);
    assert.equal(resolveTrustProxyHops('0'), 0);
    assert.equal(resolveTrustProxyHops('1'), 1);
    assert.equal(resolveTrustProxyHops('2'), 2);
    assert.equal(resolveTrustProxyHops('10'), 10);

    for (const invalid of ['true', 'false', 'loopback', 'all', '-1', '1.5', '01', 'abc', '11', '999']) {
      assert.throws(
        () => resolveTrustProxyHops(invalid),
        /Invalid TRUST_PROXY_HOPS/i,
        `Expected TRUST_PROXY_HOPS="${invalid}" to be rejected`
      );
    }

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'focus-proxy-test-'));
    tempDirs.push(tmpDir);

    process.env.NODE_ENV = 'production';
    process.env.AUTH_SESSION_SECRET = crypto.randomBytes(32).toString('hex');
    process.env.TRUST_PROXY_HOPS = 'true';
    assert.throws(
      () => createFocusApp(path.join(tmpDir, 'bad-proxy.json')),
      /Invalid TRUST_PROXY_HOPS/i
    );

    // Test multi-hop client IP resolution & per-client rate limiting with TRUST_PROXY_HOPS=2
    process.env.TRUST_PROXY_HOPS = '2';
    const appMultiHop = createFocusApp(path.join(tmpDir, 'multihop.json'));
    assert.equal(appMultiHop.locals.trustProxyHops, 2);

    const server = appMultiHop.listen(0, '127.0.0.1');
    await new Promise<void>((resolve, reject) => {
      server.once('listening', () => resolve());
      server.once('error', reject);
    });

    try {
      const addr = server.address();
      assert.ok(addr && typeof addr === 'object');
      const baseUrl = `http://127.0.0.1:${addr.port}`;

      // 40 failed login attempts with distinct emails from client 198.51.100.10 behind proxy 10.0.0.1
      for (let i = 0; i < 40; i += 1) {
        const res = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: baseUrl,
            'X-Forwarded-For': '198.51.100.10, 10.0.0.1',
          },
          body: JSON.stringify({ email: `nobody-${i}@example.com`, password: 'wrong' }),
        });
        assert.equal(res.status, 401);
      }

      // 41st request from same real client IP (even via different proxy IP 10.0.0.2) hits 429 AUTH_RATE_LIMITED
      const limitedRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: baseUrl,
          'X-Forwarded-For': '198.51.100.10, 10.0.0.2',
        },
        body: JSON.stringify({ email: 'nobody-41@example.com', password: 'wrong' }),
      });
      assert.equal(limitedRes.status, 429);
      const limitedJson = (await limitedRes.json()) as { error: string };
      assert.equal(limitedJson.error, 'AUTH_RATE_LIMITED');

      // Different client IP 198.51.100.20 behind same proxy 10.0.0.1 must NOT be blocked
      const otherClientRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: baseUrl,
          'X-Forwarded-For': '198.51.100.20, 10.0.0.1',
        },
        body: JSON.stringify({ email: 'other-client@example.com', password: 'wrong' }),
      });
      assert.equal(otherClientRes.status, 401);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }

    // With TRUST_PROXY_HOPS=1, proxy IP (rightmost XFF hop 10.0.0.99) is resolved instead of spoofed leftmost IP
    process.env.TRUST_PROXY_HOPS = '1';
    const appSingleHop = createFocusApp(path.join(tmpDir, 'singlehop.json'));
    const server1 = appSingleHop.listen(0, '127.0.0.1');
    await new Promise<void>((resolve, reject) => {
      server1.once('listening', () => resolve());
      server1.once('error', reject);
    });

    try {
      const addr1 = server1.address();
      assert.ok(addr1 && typeof addr1 === 'object');
      const baseUrl1 = `http://127.0.0.1:${addr1.port}`;

      for (let i = 0; i < 40; i += 1) {
        const res = await fetch(`${baseUrl1}/api/auth/login`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: baseUrl1,
            'X-Forwarded-For': `203.0.113.${i + 1}, 10.0.0.99`,
          },
          body: JSON.stringify({ email: `single-${i}@example.com`, password: 'wrong' }),
        });
        assert.equal(res.status, 401);
      }

      const spoofBypassBlocked = await fetch(`${baseUrl1}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: baseUrl1,
          'X-Forwarded-For': '203.0.113.250, 10.0.0.99',
        },
        body: JSON.stringify({ email: 'single-41@example.com', password: 'wrong' }),
      });
      assert.equal(spoofBypassBlocked.status, 429);
      const spoofJson = (await spoofBypassBlocked.json()) as { error: string };
      assert.equal(spoofJson.error, 'AUTH_RATE_LIMITED');
    } finally {
      await new Promise<void>((resolve) => server1.close(() => resolve()));
    }
  });

  it('08. HTTP request returns 503 when an updateSync write fails before res.json (even after a different request succeeds)', async () => {
    process.env.NODE_ENV = 'production';
    process.env.AUTH_SESSION_SECRET = crypto.randomBytes(32).toString('hex');
    process.env.AUTH_RATE_LIMIT_SECRET = crypto.randomBytes(32).toString('hex');
    process.env.ALLOW_CUSTOM_ROOT_BOOTSTRAP_EMAIL = 'true';

    const pgBacking = new FaultInjectablePgBacking();
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'focus-pg-http-iso-'));
    tempDirs.push(tmpDir);

    const pgDb = await createPostgresFocusDatabase({
      connectionString: 'postgresql://app:pw@127.0.0.1:5432/focus',
      createInitialState: createInitialFocusDatabase,
      backupDir: tmpDir,
      poolFactory: pgBacking.createPoolFactory(),
    });

    const emailSlowGate = deferred();
    let emailSendTriggered = false;
    const app = createFocusAppWithStore(pgDb, {
      emailDispatcher: async () => {
        emailSendTriggered = true;
        await emailSlowGate.promise;
        return {
          delivered: true,
          status: 'sent',
          provider: 'resend',
          messageId: 'msg-test-iso',
        };
      },
    });
    await pgDb.flush();

    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve, reject) => {
      server.once('listening', () => resolve());
      server.once('error', reject);
    });

    try {
      const addr = server.address();
      assert.ok(addr && typeof addr === 'object');
      const baseUrl = `http://127.0.0.1:${addr.port}`;

      const bootRes = await fetch(`${baseUrl}/api/auth/bootstrap-admin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: baseUrl },
        body: JSON.stringify({
          organizationName: 'Isolation Corp',
          displayName: 'Admin One',
          email: 'admin@iso-test.example',
          password: 'ValidStrong#Password2026!',
        }),
      });
      assert.equal(bootRes.status, 201);
      const bootJson = (await bootRes.json()) as { token: string };

      await pgDb.transact((draft) => {
        const u = draft.users.find((x) => x.email === 'admin@iso-test.example');
        assert.ok(u);
        u.emailVerified = false;
      });

      // Fail PG write triggered by Req A (/api/auth/email-verification/request) before emailDispatcher finishes
      pgBacking.queueNextWriteRule({
        failError: new Error('Pre-response PG sync write failure in Req A'),
      });
      const reqAPromise = fetch(`${baseUrl}/api/auth/email-verification/request`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: baseUrl,
          Authorization: `Bearer ${bootJson.token}`,
        },
        body: JSON.stringify({}),
      });

      while (!emailSendTriggered) {
        await new Promise((r) => setTimeout(r, 10));
      }
      await new Promise((r) => setTimeout(r, 25));
      assert.equal(pgDb.hasPendingWrites(), false, 'Req A write already settled before res.json');

      // While Req A is still suspended, Req B performs a successful login (PG write succeeds)
      const reqBRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: baseUrl },
        body: JSON.stringify({
          email: 'admin@iso-test.example',
          password: 'ValidStrong#Password2026!',
        }),
      });
      assert.equal(reqBRes.status, 200);

      // Unblock Req A so it reaches res.json() AFTER its write already failed AND Req B succeeded
      emailSlowGate.resolve();
      const reqARes = await reqAPromise;
      assert.equal(
        reqARes.status,
        503,
        'Req A must still return 503 PERSISTENCE_UNAVAILABLE even after hasPendingWrites() hit false and Req B succeeded'
      );
      const reqABody = (await reqARes.json()) as { error: string };
      assert.equal(reqABody.error, 'PERSISTENCE_UNAVAILABLE');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await pgDb.close();
    }
  });

  it('09. Active PostgreSQL login route fails closed, blocks throttled attempts, and records failed credentials', async () => {
    process.env.NODE_ENV = 'production';
    process.env.AUTH_SESSION_SECRET = crypto.randomBytes(32).toString('hex');
    process.env.AUTH_RATE_LIMIT_SECRET = crypto.randomBytes(32).toString('hex');

    const pgBacking = new FaultInjectablePgBacking();
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'focus-pg-login-limit-'));
    tempDirs.push(tmpDir);
    const pgDb = await createPostgresFocusDatabase({
      connectionString: 'postgresql://app:pw@127.0.0.1:5432/focus',
      createInitialState: createInitialFocusDatabase,
      backupDir: tmpDir,
      poolFactory: pgBacking.createPoolFactory(),
    });
    const app = createFocusAppWithStore(pgDb);
    await pgDb.flush();
    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });

    try {
      const addr = server.address();
      assert.ok(addr && typeof addr === 'object');
      const baseUrl = `http://127.0.0.1:${addr.port}`;
      const attempt = (email: string) => fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: baseUrl },
        body: JSON.stringify({ email, password: 'DefinitelyWrong#2026!' }),
      });

      // A rejected credential attempt is counted in PostgreSQL and remains a 401
      const invalid = await attempt('missing-user@rate-limit.example');
      assert.equal(invalid.status, 401);
      assert.equal(pgBacking.loginRateLimitStatusChecks, 1);
      assert.equal(pgBacking.loginRateLimitFailureChecks, 1);

      // A PostgreSQL decision that the identity is already throttled blocks before auth
      pgBacking.loginRateLimitStatusAllowed = false;
      const blocked = await attempt('blocked-user@rate-limit.example');
      assert.equal(blocked.status, 429);
      assert.equal(((await blocked.json()) as { error: string }).error, 'AUTH_RATE_LIMITED');
      assert.equal(pgBacking.loginRateLimitFailureChecks, 1, 'Blocked attempts must not be re-counted as credential failures');

      // A database outage must fail closed rather than falling back to unprotected login
      pgBacking.loginRateLimitStatusAllowed = true;
      pgBacking.loginRateLimitQueryError = new Error('Simulated rate-limit database outage');
      const unavailable = await attempt('db-error-user@rate-limit.example');
      assert.equal(unavailable.status, 503);
      assert.equal(((await unavailable.json()) as { error: string }).error, 'AUTH_RATE_LIMIT_UNAVAILABLE');

      // Reaching the threshold while recording a failed attempt is also returned as 429
      pgBacking.loginRateLimitQueryError = null;
      pgBacking.loginRateLimitFailureAllowed = false;
      const threshold = await attempt('threshold-user@rate-limit.example');
      assert.equal(threshold.status, 429);
      assert.equal(((await threshold.json()) as { error: string }).error, 'AUTH_RATE_LIMITED');
      assert.equal(pgBacking.loginRateLimitFailureChecks, 2);
      assert.equal(pgBacking.loginRateLimitClearChecks, 0, 'Failed sign-ins must never clear throttling state');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await pgDb.close();
    }
  });

});
