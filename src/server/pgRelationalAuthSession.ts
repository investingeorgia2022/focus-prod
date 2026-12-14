import crypto from 'node:crypto';
import type { QueryResult, QueryResultRow } from 'pg';

export interface RelationalAuthPool {
  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: unknown[],
  ): Promise<QueryResult<T>>;
}

export interface DatabaseLoginChallenge {
  challengeNonce: string;
  userId: string;
  organizationId: string;
  role: string;
  domain: string;
  status: string;
  mustSetPassword: boolean;
  isRootSuperAdmin: boolean;
  emailVerified: boolean;
  passwordHash: string;
  mfaEnabled: boolean;
  mfaSecretEncrypted: string | null;
  mfaBackupCodeHashes: unknown;
  mfaLastUsedStep: string | number | null;
  organizationSubscriptionStatus: string | null;
  organizationAccessBlocked: boolean;
  requireEmailVerification: boolean;
}

type LoginChallengeRow = QueryResultRow & {
  challenge_nonce: string;
  user_id: string;
  organization_id: string;
  role: string;
  domain: string;
  status: string;
  must_set_password: boolean;
  is_root_super_admin: boolean;
  email_verified: boolean;
  password_hash: string;
  mfa_enabled: boolean;
  mfa_secret_encrypted: string | null;
  mfa_backup_code_hashes: unknown;
  mfa_last_used_step: string | number | null;
  org_subscription_status: string | null;
  org_access_blocked: boolean;
  require_email_verification: boolean;
};

export interface DatabaseSessionMint {
  readonly rawSessionId: string;
  readonly sessionHash: string;
  readonly mintMac: string;
}

export interface CreateDatabaseSessionParams {
  readonly challengeNonce: string;
  readonly userId: string;
  readonly organizationId: string;
  readonly role: string;
  readonly secret: string | Buffer;
  readonly rememberMe: boolean;
  readonly expiresAt: Date;
  readonly absoluteExpiresAt: Date;
  readonly matchedTotpStep?: number;
  readonly consumedBackupHash?: string;
}

type CreatedSessionRow = QueryResultRow & {
  session_row_id: string;
  user_id: string;
  organization_id: string;
  role: string;
};

function requiredText(value: string, field: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error('A valid ' + field + ' is required.');
  }
  return value.trim();
}

/**
 * Build the one-time login mint proof expected by Migration 007.
 * The raw session ID is an opaque bearer secret; only its SHA-256 hash is
 * persisted in user_sessions. Never log or expose the mint MAC.
 */
export function createDatabaseSessionMint(params: {
  challengeNonce: string;
  userId: string;
  organizationId: string;
  role: string;
  secret: string | Buffer;
  rawSessionId?: string;
}): DatabaseSessionMint {
  const challengeNonce = requiredText(params.challengeNonce, 'login challenge nonce').toLowerCase();
  if (!/^[0-9a-f]{32}$/.test(challengeNonce)) {
    throw new Error('The login challenge nonce has an invalid format.');
  }

  const userId = requiredText(params.userId, 'user ID');
  const organizationId = requiredText(params.organizationId, 'organization ID');
  const role = requiredText(params.role, 'role');
  const secret = Buffer.isBuffer(params.secret) ? params.secret : Buffer.from(params.secret, 'utf8');
  if (secret.byteLength < 32) {
    throw new Error('AUTH_DB_MINT_SECRET must contain at least 32 bytes.');
  }

  const rawSessionId = params.rawSessionId ?? crypto.randomBytes(32).toString('base64url');
  if (typeof rawSessionId !== 'string' || rawSessionId.length < 32 || /[\s|]/.test(rawSessionId)) {
    throw new Error('The raw session ID must be at least 32 characters and contain no spaces or separators.');
  }

  const sessionHash = crypto.createHash('sha256').update(rawSessionId, 'utf8').digest('hex');
  const payload = [challengeNonce, userId, organizationId, role, sessionHash].join('|');
  const mintMac = crypto.createHmac('sha256', secret).update(payload, 'utf8').digest('hex');
  return { rawSessionId, sessionHash, mintMac };
}

export async function beginDatabaseLoginVerification(
  pool: RelationalAuthPool,
  email: string,
): Promise<DatabaseLoginChallenge | null> {
  const normalizedEmail = requiredText(email, 'email').toLowerCase();
  const result = await pool.query<LoginChallengeRow>(
    'SELECT * FROM public.auth_begin_login_verification($1)',
    [normalizedEmail],
  );
  if (result.rows.length === 0) return null;
  if (result.rows.length !== 1) {
    throw new Error('Database returned an unexpected number of login challenges.');
  }
  const row = result.rows[0];
  if (
    typeof row.challenge_nonce !== 'string' ||
    typeof row.user_id !== 'string' ||
    typeof row.organization_id !== 'string' ||
    typeof row.role !== 'string' ||
    typeof row.domain !== 'string'
  ) {
    throw new Error('Database returned an incomplete login challenge.');
  }
  return {
    challengeNonce: row.challenge_nonce,
    userId: row.user_id,
    organizationId: row.organization_id,
    role: row.role,
    domain: row.domain,
    status: row.status,
    mustSetPassword: row.must_set_password,
    isRootSuperAdmin: row.is_root_super_admin,
    emailVerified: row.email_verified,
    passwordHash: row.password_hash,
    mfaEnabled: row.mfa_enabled,
    mfaSecretEncrypted: row.mfa_secret_encrypted,
    mfaBackupCodeHashes: row.mfa_backup_code_hashes,
    mfaLastUsedStep: row.mfa_last_used_step,
    organizationSubscriptionStatus: row.org_subscription_status,
    organizationAccessBlocked: row.org_access_blocked,
    requireEmailVerification: row.require_email_verification,
  };
}

export async function createDatabaseLoginSession(
  pool: RelationalAuthPool,
  params: CreateDatabaseSessionParams,
): Promise<{ sessionRowId: string; userId: string; organizationId: string; role: string; rawSessionId: string }> {
  const challengeNonce = requiredText(params.challengeNonce, 'login challenge nonce');
  const userId = requiredText(params.userId, 'user ID');
  const mint = createDatabaseSessionMint({
    challengeNonce,
    userId,
    organizationId: params.organizationId,
    role: params.role,
    secret: params.secret,
  });

  const result = await pool.query<CreatedSessionRow>(
    'SELECT session_row_id, user_id, organization_id, role FROM public.auth_create_login_session($1, $2, $3, $4, $5, $6, $7, $8, $9)',
    [
      challengeNonce,
      userId,
      mint.sessionHash,
      mint.mintMac,
      params.rememberMe,
      params.expiresAt,
      params.absoluteExpiresAt,
      params.matchedTotpStep ?? null,
      params.consumedBackupHash ?? null,
    ],
  );
  if (result.rows.length !== 1) {
    throw new Error('Database did not create exactly one authenticated session.');
  }
  const row = result.rows[0];
  if (
    typeof row.session_row_id !== 'string' ||
    row.user_id !== userId ||
    row.organization_id !== params.organizationId ||
    row.role !== params.role
  ) {
    throw new Error('Database returned a session identity that does not match the verified login.');
  }
  return {
    sessionRowId: row.session_row_id,
    userId: row.user_id,
    organizationId: row.organization_id,
    role: row.role,
    rawSessionId: mint.rawSessionId,
  };
}

export async function revokeDatabaseLoginSession(
  pool: RelationalAuthPool,
  rawSessionId: string,
  reason = 'user_logout',
): Promise<boolean> {
  const sessionId = requiredText(rawSessionId, 'session ID');
  const safeReason = requiredText(reason, 'revocation reason');
  const result = await pool.query<{ revoked: boolean } & QueryResultRow>(
    'SELECT public.auth_revoke_session($1, $2) AS revoked',
    [sessionId, safeReason],
  );
  return result.rows[0]?.revoked === true;
}
