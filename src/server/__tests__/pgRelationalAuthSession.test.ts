import assert from 'node:assert/strict';
import test from 'node:test';
import crypto from 'node:crypto';
import {
  beginDatabaseLoginVerification,
  createDatabaseLoginSession,
  createDatabaseSessionMint,
  revokeDatabaseLoginSession,
} from '../pgRelationalAuthSession.ts';

const SECRET = '0123456789abcdef0123456789abcdef';
const NONCE = '0123456789abcdef0123456789abcdef';

function fakePool(handler: (sql: string, values: unknown[]) => unknown) {
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  return {
    calls,
    async query<T>(sql: string, values: unknown[] = []) {
      calls.push({ sql, values });
      return handler(sql, values) as never;
    },
  };
}

test('database session mint matches Migration 007 SHA-256 and HMAC payload', () => {
  const mint = createDatabaseSessionMint({
    challengeNonce: NONCE,
    userId: 'user-1',
    organizationId: 'org-1',
    role: 'work:owner',
    secret: SECRET,
    rawSessionId: 'opaque-session-id-12345678901234567890',
  });
  const expectedHash = crypto.createHash('sha256').update('opaque-session-id-12345678901234567890').digest('hex');
  const payload = [NONCE, 'user-1', 'org-1', 'work:owner', expectedHash].join('|');
  const expectedMac = crypto.createHmac('sha256', SECRET).update(payload).digest('hex');
  assert.equal(mint.sessionHash, expectedHash);
  assert.equal(mint.mintMac, expectedMac);
});

test('database session mint rejects weak secret and malformed challenge', () => {
  assert.throws(() => createDatabaseSessionMint({
    challengeNonce: NONCE,
    userId: 'user-1',
    organizationId: 'org-1',
    role: 'work:owner',
    secret: 'too-short',
  }), /at least 32 bytes/);
  assert.throws(() => createDatabaseSessionMint({
    challengeNonce: 'not-a-nonce',
    userId: 'user-1',
    organizationId: 'org-1',
    role: 'work:owner',
    secret: SECRET,
  }), /invalid format/);
});

test('login challenge is requested with normalized email and mapped from DB identity', async () => {
  const pool = fakePool(() => ({
    rows: [{
      challenge_nonce: NONCE,
      user_id: 'user-1',
      organization_id: 'org-1',
      role: 'work:owner',
      domain: 'work',
      status: 'active',
      must_set_password: false,
      is_root_super_admin: false,
      email_verified: true,
      password_hash: 'stored-password-hash',
      mfa_enabled: false,
      mfa_secret_encrypted: null,
      mfa_backup_code_hashes: [],
      mfa_last_used_step: null,
      org_subscription_status: 'active',
      org_access_blocked: false,
      require_email_verification: false,
    }],
  }));
  const challenge = await beginDatabaseLoginVerification(pool, ' Owner@Example.com ');
  assert.equal(pool.calls[0]?.values[0], 'owner@example.com');
  assert.equal(challenge?.userId, 'user-1');
  assert.equal(challenge?.organizationId, 'org-1');
  assert.equal(challenge?.role, 'work:owner');
  assert.equal(challenge?.passwordHash, 'stored-password-hash');
});

test('login challenge returns null when DB has no matching user', async () => {
  const pool = fakePool(() => ({ rows: [] }));
  assert.equal(await beginDatabaseLoginVerification(pool, 'missing@example.com'), null);
});

test('session creation sends only parameterized mint values and validates returned identity', async () => {
  const pool = fakePool((sql, values) => {
    assert.match(sql, /auth_create_login_session/);
    assert.equal(values.length, 9);
    assert.equal(values[0], NONCE);
    assert.equal(values[1], 'user-1');
    assert.match(String(values[2]), /^[0-9a-f]{64}$/);
    assert.match(String(values[3]), /^[0-9a-f]{64}$/);
    assert.equal(values[4], true);
    return { rows: [{
      session_row_id: 'db-session-row-1',
      user_id: 'user-1',
      organization_id: 'org-1',
      role: 'work:owner',
    }] };
  });
  const result = await createDatabaseLoginSession(pool, {
    challengeNonce: NONCE,
    userId: 'user-1',
    organizationId: 'org-1',
    role: 'work:owner',
    secret: SECRET,
    rememberMe: true,
    expiresAt: new Date('2027-01-01T00:00:00.000Z'),
    absoluteExpiresAt: new Date('2027-02-01T00:00:00.000Z'),
  });
  assert.equal(result.sessionRowId, 'db-session-row-1');
  assert.equal(result.rawSessionId.length >= 32, true);
  const rawId = result.rawSessionId;
  assert.equal(pool.calls[0]?.values.includes(rawId), false);
});

test('session creation fails closed when DB returns a different tenant identity', async () => {
  const pool = fakePool(() => ({ rows: [{
    session_row_id: 'db-session-row-1',
    user_id: 'user-1',
    organization_id: 'other-org',
    role: 'work:owner',
  }] }));
  await assert.rejects(() => createDatabaseLoginSession(pool, {
    challengeNonce: NONCE,
    userId: 'user-1',
    organizationId: 'org-1',
    role: 'work:owner',
    secret: SECRET,
    rememberMe: false,
    expiresAt: new Date('2027-01-01T00:00:00.000Z'),
    absoluteExpiresAt: new Date('2027-01-01T00:00:00.000Z'),
  }), /does not match/);
});

test('session revocation passes opaque session ID as a parameter', async () => {
  const pool = fakePool((sql, values) => {
    assert.match(sql, /auth_revoke_session/);
    assert.deepEqual(values, ['opaque-session-id-12345678901234567890', 'user_logout']);
    return { rows: [{ revoked: true }] };
  });
  assert.equal(await revokeDatabaseLoginSession(pool, 'opaque-session-id-12345678901234567890'), true);
});
