import type { QueryResult, QueryResultRow } from 'pg';

export interface VerifiedSessionIdentity {
  userId: string;
  organizationId: string;
  role: string;
  domain: string;
  stepUpVerifiedUntil: Date | string | null;
}

export interface VerifiedContextClient {
  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: unknown[],
  ): Promise<QueryResult<T>>;
  release(err?: Error | boolean): void;
}

export interface VerifiedContextPool {
  connect(): Promise<VerifiedContextClient>;
}

type SessionContextRow = QueryResultRow & {
  user_id: string;
  organization_id: string;
  role: string;
  domain: string;
  step_up_verified_until: Date | string | null;
};

/**
 * Executes authenticated tenant SQL inside the same PostgreSQL transaction
 * and pooled connection that establishes the database-verified session claim.
 *
 * The opaque session ID (the signed HTTP token's `sid` claim) is passed only to
 * auth_init_session_context and is never interpolated into SQL, returned, or logged.
 */
export async function withVerifiedSessionTransaction<TResult>(
  pool: VerifiedContextPool,
  sessionId: string,
  work: (client: VerifiedContextClient, identity: VerifiedSessionIdentity) => Promise<TResult>,
): Promise<TResult> {
  if (typeof sessionId !== 'string' || sessionId.trim().length < 16) {
    throw new Error('A valid session ID is required.');
  }

  const client = await pool.connect();
  let transactionStarted = false;
  let discardClient = false;

  try {
    await client.query('BEGIN');
    transactionStarted = true;

    const result = await client.query<SessionContextRow>(
      'SELECT user_id, organization_id, role, domain, step_up_verified_until FROM public.auth_init_session_context($1)',
      [sessionId],
    );

    if (result.rows.length !== 1) {
      throw new Error('Database did not establish exactly one verified session identity.');
    }

    const row = result.rows[0];
    if (
      typeof row.user_id !== 'string' ||
      row.user_id.length === 0 ||
      typeof row.organization_id !== 'string' ||
      row.organization_id.length === 0 ||
      typeof row.role !== 'string' ||
      row.role.length === 0 ||
      typeof row.domain !== 'string' ||
      row.domain.length === 0
    ) {
      throw new Error('Database returned an incomplete verified session identity.');
    }

    const identity: VerifiedSessionIdentity = {
      userId: row.user_id,
      organizationId: row.organization_id,
      role: row.role,
      domain: row.domain,
      stepUpVerifiedUntil: row.step_up_verified_until,
    };

    const value = await work(client, identity);
    await client.query('COMMIT');
    transactionStarted = false;
    return value;
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK');
        transactionStarted = false;
      } catch {
        discardClient = true;
      }
    }
    throw error;
  } finally {
    client.release(discardClient);
  }
}
