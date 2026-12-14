import type { QueryResult, QueryResultRow } from 'pg';
import {
  withVerifiedSessionTransaction,
  type VerifiedContextPool,
} from './pgVerifiedSessionContext.ts';

type RevocationCountRow = QueryResultRow & { revoked_count: number | string };

/**
 * Revoke every active database session belonging to the verified caller.
 * The verified claim and the SECURITY DEFINER revocation function execute
 * inside the same checked-out client and transaction.
 */
export async function revokeDatabaseOwnSessions(
  pool: VerifiedContextPool,
  sessionId: string,
  reason = 'user_logout_all',
): Promise<{ userId: string; revokedCount: number }> {
  if (typeof reason !== 'string' || reason.trim().length === 0 || reason.length > 80) {
    throw new Error('A valid session revocation reason is required.');
  }

  return withVerifiedSessionTransaction(pool, sessionId, async (client, identity) => {
    const result: QueryResult<RevocationCountRow> = await client.query<RevocationCountRow>(
      'SELECT public.auth_revoke_own_sessions($1) AS revoked_count',
      [reason.trim()],
    );
    if (result.rows.length !== 1) {
      throw new Error('Database did not return exactly one session revocation result.');
    }
    const revokedCount = Number(result.rows[0]?.revoked_count);
    if (!Number.isSafeInteger(revokedCount) || revokedCount < 0) {
      throw new Error('Database returned an invalid session revocation count.');
    }
    return { userId: identity.userId, revokedCount };
  });
}

type SessionRenewalRow = QueryResultRow & {
  remember_me: boolean;
  expires_at: Date | string;
  renewed: boolean;
  cookie_max_age_seconds: number | string | null;
};

/**
 * Touch and, when policy permits, renew the caller's own relational session.
 * PostgreSQL derives the session/user identity exclusively from the verified
 * transaction claim; the caller cannot select another session or user.
 */
export async function renewDatabaseOwnSession(
  pool: VerifiedContextPool,
  sessionId: string,
): Promise<{
  userId: string;
  rememberMe: boolean;
  expiresAt: string;
  renewed: boolean;
  cookieMaxAgeSeconds?: number;
}> {
  return withVerifiedSessionTransaction(pool, sessionId, async (client, identity) => {
    const result: QueryResult<SessionRenewalRow> = await client.query<SessionRenewalRow>(
      'SELECT remember_me, expires_at, renewed, cookie_max_age_seconds FROM public.auth_renew_own_session()',
    );
    if (result.rows.length !== 1) {
      throw new Error('Database did not return exactly one session renewal result.');
    }
    const row = result.rows[0];
    if (!row || typeof row.remember_me !== 'boolean' || typeof row.renewed !== 'boolean') {
      throw new Error('Database returned an invalid session renewal result.');
    }
    const expiresAt = row.expires_at instanceof Date
      ? row.expires_at.toISOString()
      : new Date(row.expires_at).toISOString();
    if (!Number.isFinite(Date.parse(expiresAt)) || (row.renewed && !row.remember_me)) {
      throw new Error('Database returned inconsistent session renewal metadata.');
    }
    let cookieMaxAgeSeconds: number | undefined;
    if (row.cookie_max_age_seconds !== null) {
      cookieMaxAgeSeconds = Number(row.cookie_max_age_seconds);
      if (!Number.isSafeInteger(cookieMaxAgeSeconds) || cookieMaxAgeSeconds < 0 || !row.remember_me) {
        throw new Error('Database returned an invalid session cookie lifetime.');
      }
    } else if (row.remember_me) {
      throw new Error('Database omitted the Remember Me cookie lifetime.');
    }
    return {
      userId: identity.userId,
      rememberMe: row.remember_me,
      expiresAt,
      renewed: row.renewed,
      cookieMaxAgeSeconds,
    };
  });
}
