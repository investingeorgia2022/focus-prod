import assert from 'node:assert/strict';
import test from 'node:test';
import { revokeDatabaseOwnSessions } from '../pgRelationalSessionLifecycle.ts';

function fakePool(handler: (sql: string, values: unknown[]) => unknown) {
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  let releases = 0;
  const client = {
    async query<T>(sql: string, values: unknown[] = []) {
      calls.push({ sql, values });
      return handler(sql, values) as never;
    },
    release() { releases += 1; },
  };
  return {
    calls,
    get releases() { return releases; },
    async connect() { return client; },
  };
}

const identity = {
  user_id: 'user-1',
  organization_id: 'org-1',
  role: 'work:owner',
  domain: 'work',
  step_up_verified_until: null,
};

test('logout-all initializes verified identity and revokes own sessions on the same transaction client', async () => {
  const pool = fakePool((sql, values) => {
    if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] };
    if (sql.includes('auth_init_session_context')) return { rows: [identity] };
    if (sql.includes('auth_revoke_own_sessions')) {
      assert.deepEqual(values, ['user_logout_all']);
      return { rows: [{ revoked_count: 3 }] };
    }
    throw new Error('Unexpected SQL: ' + sql);
  });

  const result = await revokeDatabaseOwnSessions(
    pool,
    'opaque-session-id-12345678901234567890',
  );
  assert.deepEqual(result, { userId: 'user-1', revokedCount: 3 });
  assert.match(pool.calls[1]?.sql ?? '', /auth_init_session_context/);
  assert.match(pool.calls[2]?.sql ?? '', /auth_revoke_own_sessions/);
  assert.equal(pool.calls[0]?.sql, 'BEGIN');
  assert.equal(pool.calls.at(-1)?.sql, 'COMMIT');
  assert.equal(pool.releases, 1);
});

test('logout-all rejects a missing verified identity before revocation SQL', async () => {
  const pool = fakePool((sql) => {
    if (sql === 'BEGIN' || sql === 'ROLLBACK') return { rows: [] };
    if (sql.includes('auth_init_session_context')) return { rows: [] };
    throw new Error('Revocation must not execute for an unverified session.');
  });
  await assert.rejects(
    () => revokeDatabaseOwnSessions(pool, 'opaque-session-id-12345678901234567890'),
    /exactly one verified session identity/,
  );
  assert.equal(pool.calls.some((call) => call.sql.includes('auth_revoke_own_sessions')), false);
  assert.equal(pool.calls.at(-1)?.sql, 'ROLLBACK');
  assert.equal(pool.releases, 1);
});

test('logout-all rolls back when the database revocation function fails', async () => {
  const pool = fakePool((sql) => {
    if (sql === 'BEGIN' || sql === 'ROLLBACK') return { rows: [] };
    if (sql.includes('auth_init_session_context')) return { rows: [identity] };
    if (sql.includes('auth_revoke_own_sessions')) throw new Error('DB policy denied');
    throw new Error('Unexpected SQL: ' + sql);
  });
  await assert.rejects(
    () => revokeDatabaseOwnSessions(pool, 'opaque-session-id-12345678901234567890'),
    /DB policy denied/,
  );
  assert.equal(pool.calls.at(-1)?.sql, 'ROLLBACK');
  assert.equal(pool.releases, 1);
});

test('logout-all rejects invalid reason before checking out a connection', async () => {
  let connects = 0;
  const pool = {
    async connect() {
      connects += 1;
      throw new Error('Should not connect');
    },
  };
  await assert.rejects(
    () => revokeDatabaseOwnSessions(pool, 'opaque-session-id-12345678901234567890', '  '),
    /valid session revocation reason/,
  );
  assert.equal(connects, 0);
});

test('logout-all rejects invalid database row counts and rolls back', async () => {
  const pool = fakePool((sql) => {
    if (sql === 'BEGIN' || sql === 'ROLLBACK') return { rows: [] };
    if (sql.includes('auth_init_session_context')) return { rows: [identity] };
    if (sql.includes('auth_revoke_own_sessions')) return { rows: [{ revoked_count: -1 }] };
    throw new Error('Unexpected SQL: ' + sql);
  });
  await assert.rejects(
    () => revokeDatabaseOwnSessions(pool, 'opaque-session-id-12345678901234567890'),
    /invalid session revocation count/,
  );
  assert.equal(pool.calls.at(-1)?.sql, 'ROLLBACK');
});
