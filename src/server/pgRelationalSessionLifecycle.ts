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
