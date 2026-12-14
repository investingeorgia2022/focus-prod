import assert from 'node:assert/strict';
import test from 'node:test';
import {
  authenticateWithRelationalDatabase,
  RelationalLoginError,
} from '../pgRelationalLogin.ts';
import { createRelationalLoginCryptoDependencies } from '../pgRelationalLogin.ts';
import {
  encryptOpaqueSecret,
  generateTotpCode,
  hashOpaqueSecret,
  hashPassword,
  verifyAuthToken,
} from '../authCrypto.ts';

const SECRET = '0123456789abcdef0123456789abcdef';
const NONCE = '0123456789abcdef0123456789abcdef';
const EMAIL = 'owner@example.com';

function challengeRow(overrides: Record<string, unknown> = {}) {
  return {
    challenge_nonce: NONCE,
    user_id: 'user-1',
    organization_id: 'org-1',
    role: 'work:owner',
    domain: 'work',
    status: 'active',
    must_set_password: false,
    is_root_super_admin: false,
    email_verified: true,
    password_hash: 'password-hash',
    mfa_enabled: false,
    mfa_secret_encrypted: null,
    mfa_backup_code_hashes: [],
    mfa_last_used_step: null,
    org_subscription_status: 'active',
    org_access_blocked: false,
    require_email_verification: false,
    ...overrides,
  };
}

function makePool(row: Record<string, unknown> | null = challengeRow()) {
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  return {
    calls,
    async query<T>(sql: string, values: unknown[] = []) {
      calls.push({ sql, values });
      if (sql.includes('auth_begin_login_verification')) {
        return { rows: row ? [row] : [] } as never;
      }
      if (sql.includes('auth_create_login_session')) {
        return { rows: [{
          session_row_id: 'session-row-1',
          user_id: String(row?.user_id ?? 'user-1'),
          organization_id: String(row?.organization_id ?? 'org-1'),
          role: String(row?.role ?? 'work:owner'),
        }] } as never;
      }
      throw new Error('Unexpected SQL in test: ' + sql);
    },
  };
}

const baseInput = {
  email: ' Owner@Example.com ',
  password: 'correct-password',
  rememberMe: true,
  mintSecret: SECRET,
};

test('relational login creates a DB-authoritative business session with 14/30-day policy', async () => {
  const pool = makePool();
  const cleared: string[] = [];
  const result = await authenticateWithRelationalDatabase(pool, baseInput, {
    verifyPassword: (password, hash) => password === 'correct-password' && hash === 'password-hash',
    verifyMfa: () => ({ valid: true }),
    clearFailures: (email) => { cleared.push(email); },
    now: () => new Date('2026-01-01T00:00:00.000Z'),
  });
  assert.equal(result.userId, 'user-1');
  assert.equal(result.organizationId, 'org-1');
  assert.equal(result.role, 'work:owner');
  assert.equal(result.rememberMe, true);
  assert.equal(result.expiresAt, '2026-01-15T00:00:00.000Z');
  assert.equal(result.absoluteExpiresAt, '2026-01-31T00:00:00.000Z');
  assert.equal(result.rawSessionId.length >= 32, true);
  assert.equal(typeof result.token, 'string');
  const signed = verifyAuthToken(result.token);
  assert.equal(signed?.sid, result.rawSessionId);
  assert.equal(signed?.userId, result.userId);
  assert.equal(signed?.organizationId, result.organizationId);
  assert.equal(signed?.role, result.role);
  assert.equal(signed?.domain, 'work');
  assert.deepEqual(cleared, [EMAIL]);
  assert.equal(pool.calls.length, 2);
  assert.equal(pool.calls[1]?.values.includes(result.rawSessionId), false);
});

test('ROOT relational login receives stricter 7/14-day Remember Me policy', async () => {
  const pool = makePool(challengeRow({
    role: 'platform:platform_admin',
    domain: 'platform',
    is_root_super_admin: true,
  }));
  const result = await authenticateWithRelationalDatabase(pool, baseInput, {
    verifyPassword: () => true,
    verifyMfa: () => ({ valid: true }),
    now: () => new Date('2026-01-01T00:00:00.000Z'),
  });
  assert.equal(result.expiresAt, '2026-01-08T00:00:00.000Z');
  assert.equal(result.absoluteExpiresAt, '2026-01-15T00:00:00.000Z');
});

test('invalid password records failure and never creates a session', async () => {
  const pool = makePool();
  const failures: string[] = [];
  await assert.rejects(
    () => authenticateWithRelationalDatabase(pool, baseInput, {
      verifyPassword: () => false,
      verifyMfa: () => ({ valid: true }),
      recordFailure: (email) => { failures.push(email); },
    }),
    (error: unknown) => error instanceof RelationalLoginError && error.code === 'INVALID_CREDENTIALS',
  );
  assert.deepEqual(failures, [EMAIL]);
  assert.equal(pool.calls.length, 1);
});

test('MFA is required and invalid MFA cannot mint a session', async () => {
  const pool = makePool(challengeRow({ mfa_enabled: true }));
  const failures: string[] = [];
  await assert.rejects(
    () => authenticateWithRelationalDatabase(pool, baseInput, {
      verifyPassword: () => true,
      verifyMfa: () => ({ valid: false }),
      recordFailure: (email) => { failures.push(email); },
    }),
    (error: unknown) => error instanceof RelationalLoginError && error.code === 'MFA_REQUIRED',
  );
  assert.equal(pool.calls.length, 1);

  await assert.rejects(
    () => authenticateWithRelationalDatabase(pool, { ...baseInput, totpCode: '000000' }, {
      verifyPassword: () => true,
      verifyMfa: () => ({ valid: false }),
      recordFailure: (email) => { failures.push(email); },
    }),
    (error: unknown) => error instanceof RelationalLoginError && error.code === 'INVALID_MFA_CODE',
  );
  assert.deepEqual(failures, [EMAIL]);
  assert.equal(pool.calls.length, 2);
});

test('invited, suspended, blocked and unverified users fail closed before session creation', async () => {
  const cases = [
    { row: challengeRow({ status: 'invited' }), code: 'PASSWORD_SETUP_REQUIRED' },
    { row: challengeRow({ status: 'suspended' }), code: 'ACCOUNT_SUSPENDED' },
    { row: challengeRow({ org_access_blocked: true }), code: 'ORGANIZATION_ACCESS_BLOCKED' },
    { row: challengeRow({ email_verified: false, require_email_verification: true }), code: 'EMAIL_VERIFICATION_REQUIRED' },
  ] as const;
  for (const item of cases) {
    const pool = makePool(item.row);
    await assert.rejects(
      () => authenticateWithRelationalDatabase(pool, baseInput, {
        verifyPassword: () => true,
        verifyMfa: () => ({ valid: true }),
      }),
      (error: unknown) => error instanceof RelationalLoginError && error.code === item.code,
    );
    assert.equal(pool.calls.length, 1, item.code + ' must not create a session');
  }
});


test('relational crypto adapter reuses production password verification', async () => {
  const crypto = createRelationalLoginCryptoDependencies();
  const passwordHash = hashPassword('StrongPassword123');
  assert.equal(await crypto.verifyPassword('StrongPassword123', passwordHash), true);
  assert.equal(await crypto.verifyPassword('WrongPassword123', passwordHash), false);
});

test('relational crypto adapter validates TOTP and returns the replay step for DB consumption', async () => {
  const crypto = createRelationalLoginCryptoDependencies();
  const secret = 'JBSWY3DPEHPK3PXP';
  const now = Date.now();
  const step = Math.floor(now / 1000 / 30);
  const code = generateTotpCode(secret, now);
  const result = await crypto.verifyMfa(
    {
      ...challengeRow(),
      challengeNonce: NONCE,
      userId: 'user-1',
      organizationId: 'org-1',
      role: 'work:owner',
      domain: 'work',
      status: 'active',
      mustSetPassword: false,
      isRootSuperAdmin: false,
      emailVerified: true,
      passwordHash: 'hash',
      mfaEnabled: true,
      mfaSecretEncrypted: encryptOpaqueSecret(secret),
      mfaBackupCodeHashes: [],
      mfaLastUsedStep: null,
      organizationSubscriptionStatus: 'active',
      organizationAccessBlocked: false,
      requireEmailVerification: false,
    }, { totpCode: code },
  );
  assert.equal(result.valid, true);
  assert.equal(result.matchedTotpStep, step);
});

test('relational crypto adapter validates recovery codes without consuming them locally', async () => {
  const crypto = createRelationalLoginCryptoDependencies();
  const code = 'ABCD-2345';
  const result = await crypto.verifyMfa(
    {
      challengeNonce: NONCE,
      userId: 'user-1',
      organizationId: 'org-1',
      role: 'work:owner',
      domain: 'work',
      status: 'active',
      mustSetPassword: false,
      isRootSuperAdmin: false,
      emailVerified: true,
      passwordHash: 'hash',
      mfaEnabled: true,
      mfaSecretEncrypted: null,
      mfaBackupCodeHashes: [hashOpaqueSecret('ABCD-2345')],
      mfaLastUsedStep: null,
      organizationSubscriptionStatus: 'active',
      organizationAccessBlocked: false,
      requireEmailVerification: false,
    }, { recoveryCode: 'abcd-2345' },
  );
  assert.equal(result.valid, true);
  assert.equal(result.consumedBackupHash, hashOpaqueSecret('ABCD-2345'));
});
