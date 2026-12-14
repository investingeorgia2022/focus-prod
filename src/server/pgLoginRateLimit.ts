import crypto from 'node:crypto';
import type { RelationalAuthPool } from './pgRelationalAuthSession.ts';
import { RelationalLoginError } from './pgRelationalLogin.ts';

type RateLimitRow = { allowed: boolean; retry_after_seconds: number };

function requiredSecret(secret: string | Buffer): Buffer {
  const value = Buffer.isBuffer(secret) ? secret : Buffer.from(secret, 'utf8');
  if (value.byteLength < 32) {
    throw new Error('AUTH_RATE_LIMIT_SECRET must contain at least 32 bytes.');
  }
  return value;
}

function fingerprint(secret: Buffer, scope: 'email' | 'network', value: string): string {
  const normalized = scope === 'email' ? value.trim().toLowerCase() : value.trim();
  if (!normalized) throw new Error('A non-empty login rate-limit identity is required.');
  return crypto.createHmac('sha256', secret).update(scope + '|' + normalized, 'utf8').digest('hex');
}

function readStatus(rows: RateLimitRow[]): RateLimitRow {
  if (rows.length !== 1 || typeof rows[0]?.allowed !== 'boolean') {
    throw new Error('PostgreSQL returned an invalid login rate-limit result.');
  }
  return rows[0];
}

/**
 * PostgreSQL-backed throttling for relational login. Only keyed fingerprints
 * are sent to PostgreSQL; raw email and client IP values are never persisted.
 */
export function createPostgresLoginRateLimitDependencies(
  pool: RelationalAuthPool,
  secretInput: string | Buffer,
) {
  const secret = requiredSecret(secretInput);
  const keys = (email: string, clientIp?: string) => {
    if (!clientIp?.trim()) {
      throw new Error('A trusted client IP is required for database-backed login throttling.');
    }
    return [
      fingerprint(secret, 'email', email),
      fingerprint(secret, 'network', clientIp),
    ] as const;
  };

  return {
    async assertLoginAllowed(email: string, clientIp?: string): Promise<void> {
      const [emailKey, networkKey] = keys(email, clientIp);
      const result = await pool.query<RateLimitRow>(
        'SELECT allowed, retry_after_seconds FROM public.auth_login_rate_limit_status($1, $2)',
        [emailKey, networkKey],
      );
      const status = readStatus(result.rows);
      if (!status.allowed) {
        throw new RelationalLoginError(
          'AUTH_RATE_LIMITED',
          'Too many sign-in attempts. Please wait before trying again.',
          429,
        );
      }
    },

    async recordFailure(email: string, clientIp?: string): Promise<void> {
      const [emailKey, networkKey] = keys(email, clientIp);
      const result = await pool.query<RateLimitRow>(
        'SELECT allowed, retry_after_seconds FROM public.auth_login_rate_limit_failure($1, $2)',
        [emailKey, networkKey],
      );
      const status = readStatus(result.rows);
      if (!status.allowed) {
        throw new RelationalLoginError(
          'AUTH_RATE_LIMITED',
          'Too many sign-in attempts. Please wait before trying again.',
          429,
        );
      }
    },

    async clearFailures(email: string): Promise<void> {
      const emailKey = fingerprint(secret, 'email', email);
      await pool.query(
        'SELECT public.auth_login_rate_limit_clear_email($1) AS cleared',
        [emailKey],
      );
    },
  };
}
