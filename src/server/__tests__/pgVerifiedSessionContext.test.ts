import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { QueryResult, QueryResultRow } from 'pg';
import {
  withVerifiedSessionTransaction,
  type VerifiedContextClient,
  type VerifiedContextPool,
} from '../pgVerifiedSessionContext.ts';

type Call = { sql: string; values?: unknown[] };

function createPool(rows: QueryResultRow[]) {
  const calls: Call[] = [];
  let releases = 0;
  let releasedWith: Error | boolean | undefined;
  const client: VerifiedContextClient = {
    async query<T extends QueryResultRow = QueryResultRow>(sql: string, values?: unknown[]) {
      calls.push({ sql, values });
      return { rows, rowCount: rows.length } as unknown as QueryResult<T>;
    },
    release(err?: Error | boolean) {
      releases += 1;
      releasedWith = err;
    },
  };
  const pool: VerifiedContextPool = {
    async connect() {
      return client;
    },
  };
  return { pool, calls, get releases() { return releases; }, get releasedWith() { return releasedWith; } };
}

const validIdentity = {
  user_id: 'user-1',
  organization_id: 'org-1',
  role: 'employee',
  domain: 'business',
  step_up_verified_until: null,
};

describe('Stage 2B.9.4 — verified PostgreSQL session transaction helper', () => {
  it('initializes the verified claim and executes tenant work on one client before COMMIT', async () => {
    const fixture = createPool([validIdentity]);
    const token = 'opaque-session-token-value';
    const result = await withVerifiedSessionTransaction(fixture.pool, token, async (client, identity) => {
      assert.equal(identity.userId, 'user-1');
      assert.equal(identity.organizationId, 'org-1');
      assert.equal(identity.role, 'employee');
      await client.query('SELECT 1');
      return 'ok';
    });

    assert.equal(result, 'ok');
    assert.deepEqual(fixture.calls.map((call) => call.sql), [
      'BEGIN',
      'SELECT user_id, organization_id, role, domain, step_up_verified_until FROM public.auth_init_session_context($1)',
      'SELECT 1',
      'COMMIT',
    ]);
    assert.deepEqual(fixture.calls[1]?.values, [token]);
    assert.equal(fixture.releases, 1);
    assert.equal(fixture.releasedWith, undefined);
  });

  it('rolls back and releases when the database returns no verified identity', async () => {
    const fixture = createPool([]);
    await assert.rejects(
      withVerifiedSessionTransaction(fixture.pool, 'opaque-session-token-value', async () => 'must-not-run'),
      /exactly one verified session identity/,
    );
    assert.deepEqual(fixture.calls.map((call) => call.sql), [
      'BEGIN',
      'SELECT user_id, organization_id, role, domain, step_up_verified_until FROM public.auth_init_session_context($1)',
      'ROLLBACK',
    ]);
    assert.equal(fixture.releases, 1);
  });

  it('rolls back when tenant work fails and never commits', async () => {
    const fixture = createPool([validIdentity]);
    await assert.rejects(
      withVerifiedSessionTransaction(fixture.pool, 'opaque-session-token-value', async () => {
        throw new Error('expected failure');
      }),
      /expected failure/,
    );
    assert.equal(fixture.calls.at(-1)?.sql, 'ROLLBACK');
    assert.equal(fixture.calls.some((call) => call.sql === 'COMMIT'), false);
    assert.equal(fixture.releases, 1);
  });

  it('rejects malformed tokens before checking out a pooled connection', async () => {
    const fixture = createPool([validIdentity]);
    await assert.rejects(
      withVerifiedSessionTransaction(fixture.pool, 'short', async () => 'must-not-run'),
      /valid session token/,
    );
    assert.equal(fixture.calls.length, 0);
    assert.equal(fixture.releases, 0);
  });

  it('discards a connection if rollback itself fails', async () => {
    let releases = 0;
    let releasedWith: Error | boolean | undefined;
    const client: VerifiedContextClient = {
      async query<T extends QueryResultRow = QueryResultRow>(sql: string) {
        if (sql === 'ROLLBACK') throw new Error('rollback failed');
        return { rows: [], rowCount: 0 } as unknown as QueryResult<T>;
      },
      release(err?: Error | boolean) {
        releases += 1;
        releasedWith = err;
      },
    };
    const pool: VerifiedContextPool = { async connect() { return client; } };

    await assert.rejects(
      withVerifiedSessionTransaction(pool, 'opaque-session-token-value', async () => 'must-not-run'),
      /exactly one verified session identity/,
    );
    assert.equal(releases, 1);
    assert.equal(releasedWith, true);
  });
});
