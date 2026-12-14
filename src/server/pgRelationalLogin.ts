import { signAuthToken } from './authCrypto.ts';
import {
  decryptOpaqueSecret,
  normalizeAccessCode,
  verifyOpaqueSecret,
  verifyPassword,
  verifyTotpCode,
} from './authCrypto.ts';
import {
  beginDatabaseLoginVerification,
  createDatabaseLoginSession,
  type DatabaseLoginChallenge,
  type RelationalAuthPool,
} from './pgRelationalAuthSession.ts';

const STANDARD_TTL_SECONDS = 8 * 60 * 60;
const BUSINESS_REMEMBER_SLIDING_SECONDS = 14 * 24 * 60 * 60;
const BUSINESS_REMEMBER_ABSOLUTE_SECONDS = 30 * 24 * 60 * 60;
const ROOT_REMEMBER_SLIDING_SECONDS = 7 * 24 * 60 * 60;
const ROOT_REMEMBER_ABSOLUTE_SECONDS = 14 * 24 * 60 * 60;

export type RelationalLoginErrorCode =
  | 'INVALID_INPUT'
  | 'INVALID_CREDENTIALS'
  | 'PASSWORD_SETUP_REQUIRED'
  | 'ACCOUNT_SUSPENDED'
  | 'ORGANIZATION_ACCESS_BLOCKED'
  | 'EMAIL_VERIFICATION_REQUIRED'
  | 'MFA_REQUIRED'
  | 'INVALID_MFA_CODE'
  | 'AUTH_RATE_LIMITED';

export class RelationalLoginError extends Error {
  readonly code: RelationalLoginErrorCode;
  readonly status: number;

  constructor(code: RelationalLoginErrorCode, message: string, status: number) {
    super(message);
    this.name = 'RelationalLoginError';
    this.code = code;
    this.status = status;
  }
}

export interface RelationalMfaVerification {
  valid: boolean;
  matchedTotpStep?: number;
  consumedBackupHash?: string;
}

export interface RelationalLoginDependencies {
  verifyPassword(password: string, passwordHash: string): boolean | Promise<boolean>;
  verifyMfa(
    challenge: DatabaseLoginChallenge,
    input: { totpCode?: string; recoveryCode?: string },
  ): RelationalMfaVerification | Promise<RelationalMfaVerification>;
  assertLoginAllowed?(normalizedEmail: string, clientIp?: string): void | Promise<void>;
  recordFailure?(normalizedEmail: string, clientIp?: string): void | Promise<void>;
  clearFailures?(normalizedEmail: string): void | Promise<void>;
  now?: () => Date;
}

/**
 * Orchestrates the relational login primitives without changing the active
 * Express route. Credential/MFA verification remains injected so the caller
 * can reuse the application's existing password and TOTP cryptography.
 */
export async function authenticateWithRelationalDatabase(
  pool: RelationalAuthPool,
  input: {
    email: string;
    password: string;
    rememberMe?: boolean;
    totpCode?: string;
    recoveryCode?: string;
    mintSecret: string | Buffer;
    clientIp?: string;
  },
  dependencies: RelationalLoginDependencies,
): Promise<{
  userId: string;
  organizationId: string;
  role: string;
  domain: string;
  isRootSuperAdmin: boolean;
  rememberMe: boolean;
  expiresAt: string;
  absoluteExpiresAt: string;
  rawSessionId: string;
  sessionRowId: string;
  token: string;
}> {
  const email = input.email.trim().toLowerCase();
  if (!email || !input.password || !input.mintSecret) {
    throw new RelationalLoginError('INVALID_INPUT', 'Email and password are required.', 400);
  }
  await dependencies.assertLoginAllowed?.(email, input.clientIp);

  const challenge = await beginDatabaseLoginVerification(pool, email);
  if (!challenge) {
    await dependencies.recordFailure?.(email, input.clientIp);
    throw new RelationalLoginError('INVALID_CREDENTIALS', 'Invalid email or password.', 401);
  }
  if (!['school', 'work', 'platform'].includes(challenge.domain)) {
    throw new Error('Database returned an unsupported authentication domain.');
  }

  if (challenge.status === 'invited' || challenge.mustSetPassword) {
    throw new RelationalLoginError(
      'PASSWORD_SETUP_REQUIRED',
      'This account has not completed invitation password setup yet.',
      403,
    );
  }

  const passwordMatches = await dependencies.verifyPassword(input.password, challenge.passwordHash);
  if (!passwordMatches) {
    await dependencies.recordFailure?.(email, input.clientIp);
    throw new RelationalLoginError('INVALID_CREDENTIALS', 'Invalid email or password.', 401);
  }
  if (challenge.status === 'suspended') {
    throw new RelationalLoginError('ACCOUNT_SUSPENDED', 'This account has been suspended.', 403);
  }
  if (challenge.organizationAccessBlocked) {
    throw new RelationalLoginError(
      'ORGANIZATION_ACCESS_BLOCKED',
      'Organization access is currently blocked.',
      403,
    );
  }
  if (challenge.requireEmailVerification && !challenge.emailVerified && !challenge.isRootSuperAdmin) {
    throw new RelationalLoginError(
      'EMAIL_VERIFICATION_REQUIRED',
      'Email verification is required before signing in.',
      403,
    );
  }

  let mfa: RelationalMfaVerification = { valid: true };
  if (challenge.mfaEnabled) {
    const totpCode = input.totpCode?.trim() || undefined;
    const recoveryCode = input.recoveryCode?.trim() || undefined;
    if (!totpCode && !recoveryCode) {
      throw new RelationalLoginError(
        'MFA_REQUIRED',
        'Multi-factor authentication code is required to complete sign-in.',
        403,
      );
    }
    mfa = await dependencies.verifyMfa(challenge, { totpCode, recoveryCode });
    if (!mfa.valid) {
      await dependencies.recordFailure?.(email, input.clientIp);
      throw new RelationalLoginError(
        'INVALID_MFA_CODE',
        'Invalid or already-used multi-factor authentication code.',
        401,
      );
    }
  }

  const now = dependencies.now?.() ?? new Date();
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) {
    throw new Error('Relational login clock returned an invalid date.');
  }
  const rememberMe = Boolean(input.rememberMe);
  const isRoot = challenge.role === 'platform:platform_admin';
  const slidingSeconds = rememberMe
    ? isRoot ? ROOT_REMEMBER_SLIDING_SECONDS : BUSINESS_REMEMBER_SLIDING_SECONDS
    : STANDARD_TTL_SECONDS;
  const absoluteSeconds = rememberMe
    ? isRoot ? ROOT_REMEMBER_ABSOLUTE_SECONDS : BUSINESS_REMEMBER_ABSOLUTE_SECONDS
    : STANDARD_TTL_SECONDS;
  const expiresAt = new Date(now.getTime() + slidingSeconds * 1000);
  const absoluteExpiresAt = new Date(now.getTime() + absoluteSeconds * 1000);

  const created = await createDatabaseLoginSession(pool, {
    challengeNonce: challenge.challengeNonce,
    userId: challenge.userId,
    organizationId: challenge.organizationId,
    role: challenge.role,
    secret: input.mintSecret,
    rememberMe,
    expiresAt,
    absoluteExpiresAt,
    matchedTotpStep: mfa.matchedTotpStep,
    consumedBackupHash: mfa.consumedBackupHash,
  });
  await dependencies.clearFailures?.(email);

  return {
    userId: challenge.userId,
    organizationId: challenge.organizationId,
    role: challenge.role,
    domain: challenge.domain,
    isRootSuperAdmin: challenge.isRootSuperAdmin,
    rememberMe,
    expiresAt: expiresAt.toISOString(),
    absoluteExpiresAt: absoluteExpiresAt.toISOString(),
    rawSessionId: created.rawSessionId,
    sessionRowId: created.sessionRowId,
    token: signAuthToken({
      sid: created.rawSessionId,
      userId: challenge.userId,
      organizationId: challenge.organizationId,
      role: challenge.role,
      domain: challenge.domain as 'school' | 'work' | 'platform',
    }, slidingSeconds),
  };
}

/**
 * Production cryptographic verifier shared with the legacy login implementation.
 * MFA replay/backup-code consumption is committed by auth_create_login_session,
 * not by this verifier, so failed or concurrent attempts cannot consume codes.
 */
export function createRelationalLoginCryptoDependencies(): Pick<
  RelationalLoginDependencies,
  'verifyPassword' | 'verifyMfa'
> {
  return {
    verifyPassword: (password, passwordHash) => verifyPassword(password, passwordHash),
    verifyMfa: (challenge, input) => {
      if (input.totpCode) {
        const secret = decryptOpaqueSecret(challenge.mfaSecretEncrypted);
        if (!secret) return { valid: false };
        const lastUsedStep =
          challenge.mfaLastUsedStep === null ? undefined : Number(challenge.mfaLastUsedStep);
        if (lastUsedStep !== undefined && !Number.isSafeInteger(lastUsedStep)) {
          return { valid: false };
        }
        const result = verifyTotpCode(secret, input.totpCode, { lastUsedStep });
        return result.valid && typeof result.matchedStep === 'number'
          ? { valid: true, matchedTotpStep: result.matchedStep }
          : { valid: false };
      }

      if (input.recoveryCode) {
        const normalized = normalizeAccessCode(input.recoveryCode);
        const hashes = Array.isArray(challenge.mfaBackupCodeHashes)
          ? challenge.mfaBackupCodeHashes
          : [];
        const match = hashes.find(
          (hash): hash is string =>
            typeof hash === 'string' && verifyOpaqueSecret(normalized, hash),
        );
        return match ? { valid: true, consumedBackupHash: match } : { valid: false };
      }
      return { valid: false };
    },
  };
}
