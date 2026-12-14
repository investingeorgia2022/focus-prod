import assert from 'node:assert/strict';
import test from 'node:test';
import { createPostgresLoginRateLimitDependencies } from '../pgLoginRateLimit.ts';
import { RelationalLoginError } from '../pgRelationalLogin.ts';

const SECRET = '0123456789abcdef0123456789abcdef';

function makePool(status: { allowed: boolean; retry_after_seconds: number } = { allowed: true, retry_after_seconds: 0 }) {
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  return {
    calls,
    async query<T>(sql: string, values: unknown[] = []) {
      calls.push({ sql, values });
      return { rows: [status] } as never;
    },
  };
}

test('PostgreSQL login throttling uses keyed email and network fingerprints only', async () => {
  const pool = makePool();
  const limits = createPostgresLoginRateLimitDependencies(pool, SECRET);
  await limits.assertLoginAllowed(' Owner@Example.com ', '203.0.113.10');
  await limits.recordFailure('Owner@Example.com', '203.0.113.10');
  await limits.clearFailures('Owner@Example.com');

  assert.equal(pool.calls.length, 3);
  assert.match(pool.calls[0]!.sql, /auth_login_rate_limit_status/);
  assert.match(pool.calls[1]!.sql, /auth_login_rate_limit_failure/);
  assert.match(pool.calls[2]!.sql, /auth_login_rate_limit_clear_email/);
  for (const call of pool.calls) {
    for (const value of call.values) {
      assert.equal(typeof value, 'string');
      assert.match(value as string, /^[0-9a-f]{64}$/);
      assert.notEqual(value, 'Owner@Example.com');
      assert.notEqual(value, 'owner@example.com');
      assert.notEqual(value, '203.0.113.10');
    }
  }
  assert.notEqual(pool.calls[0]!.values[0], pool.calls[0]!.values[1]);
});

test('blocked database status fails closed with HTTP 429', async () => {
  const pool = makePool({ allowed: false, retry_after_seconds: 900 });
  const limits = createPostgresLoginRateLimitDependencies(pool, SECRET);
  await assert.rejects(
    () => limits.assertLoginAllowed('owner@example.com', '203.0.113.10'),
    (error: unknown) =>
      error instanceof RelationalLoginError &&
      error.code === 'AUTH_RATE_LIMITED' &&
      error.status === 429,
  );
});

test('rate-limit adapter rejects missing network identity and weak secrets', async () => {
  const pool = makePool();
  const limits = createPostgresLoginRateLimitDependencies(pool, SECRET);
  await assert.rejects(() => limits.assertLoginAllowed('owner@example.com'));
  assert.equal(pool.calls.length, 0);
  assert.throws(() => createPostgresLoginRateLimitDependencies(pool, 'short'), /32 bytes/);
});

test('failure threshold crossing can reject the current attempt', async () => {
  const pool = makePool({ allowed: false, retry_after_seconds: 900 });
  const limits = createPostgresLoginRateLimitDependencies(pool, SECRET);
  await assert.rejects(
    () => limits.recordFailure('owner@example.com', '203.0.113.10'),
    (error: unknown) => error instanceof RelationalLoginError && error.code === 'AUTH_RATE_LIMITED',
  );
});
