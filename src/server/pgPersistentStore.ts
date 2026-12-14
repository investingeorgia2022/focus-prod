import { AsyncLocalStorage } from 'node:async_hooks';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import type {
  BackupSnapshotResult,
  BackupVerificationResult,
  PersistentStateStore,
  RestoreBackupResult,
} from './persistentStore.ts';

const DEFAULT_STATE_KEY = 'primary';

export function redactPostgresUri(input: string | undefined): string {
  if (!input || typeof input !== 'string') return '';
  let sanitized = input.replace(
    /((?:postgres(?:ql)?):\/\/)([^:/\s@]+)(?::([^/\s@]*))?@/gi,
    '$1$2:***@'
  );
  sanitized = sanitized.replace(
    /([?&](?:password|token|secret|apikey|api_key|sslpassword)=)([^&\s]+)/gi,
    '$1***'
  );
  return sanitized;
}

export function parsePostgresConnectionUri(rawUri: string): {
  protocol: string;
  hostname: string;
  pathname: string;
  searchParams: URLSearchParams;
} {
  try {
    const parsed = new URL(rawUri);
    return {
      protocol: parsed.protocol,
      hostname: parsed.hostname,
      pathname: parsed.pathname,
      searchParams: parsed.searchParams,
    };
  } catch (err) {
    // Support libpq/pg Unix-socket URIs with userinfo and empty authority:
    // e.g. postgresql://user:pass@/dbname?host=/cloudsql/project:region:instance
    const emptyAuthMatch = rawUri.match(/^(postgres(?:ql)?:\/\/[^/@#?]+@)(\/.*)$/i);
    if (!emptyAuthMatch) {
      throw err;
    }
    const parsed = new URL(`${emptyAuthMatch[1]}localhost${emptyAuthMatch[2]}`);
    return {
      protocol: parsed.protocol,
      hostname: '',
      pathname: parsed.pathname,
      searchParams: parsed.searchParams,
    };
  }
}

export function isLoopbackOrSocketPgHost(hostname: string): boolean {
  if (!hostname) return true;
  const norm = hostname.trim().toLowerCase();
  return (
    norm === 'localhost' ||
    norm === '127.0.0.1' ||
    norm === '::1' ||
    norm === '[::1]' ||
    norm.startsWith('/')
  );
}

export function resolvePostgresSslConfig(
  connectionString: string,
  env: NodeJS.ProcessEnv = process.env
): false | { rejectUnauthorized: boolean; ca?: string } {
  const parsed = parsePostgresConnectionUri(connectionString);
  const host = parsed.searchParams.get('host') || parsed.hostname || '';
  const isLocal = isLoopbackOrSocketPgHost(host);
  const sslMode = (parsed.searchParams.get('sslmode') || env?.PGSSLMODE || '').trim().toLowerCase();
  const envSsl = String(env?.DATABASE_SSL || '').trim().toLowerCase();
  const ca = env?.DATABASE_SSL_CA ? String(env.DATABASE_SSL_CA).replace(/\\n/g, '\n') : undefined;

  if (!isLocal) {
    if (sslMode === 'disable' || sslMode === 'allow' || envSsl === 'false') {
      throw new Error(
        `Security error: TLS/SSL cannot be disabled for non-local PostgreSQL host "${host}" (${redactPostgresUri(connectionString)}).`
      );
    }
    if (
      envSsl === 'no-verify' ||
      String(env?.DATABASE_SSL_REJECT_UNAUTHORIZED || '').trim().toLowerCase() === 'false' ||
      sslMode === 'no-verify'
    ) {
      return ca ? { rejectUnauthorized: false, ca } : { rejectUnauthorized: false };
    }
    return ca ? { rejectUnauthorized: true, ca } : { rejectUnauthorized: true };
  }

  if (sslMode === 'require' || sslMode === 'verify-ca' || sslMode === 'verify-full' || envSsl === 'true') {
    return ca ? { rejectUnauthorized: true, ca } : { rejectUnauthorized: true };
  }

  return false;
}

export interface PostgresDatabaseHealth {
  readonly ok: boolean;
  readonly engine: 'postgresql';
  readonly mode: 'rpc' | 'table';
  readonly latencyMs: number;
  readonly migrationVersion: number | null;
  readonly revision: number;
  readonly error?: string;
}

export interface PostgresJsonDatabase<TState> extends PersistentStateStore<TState> {
  readonly engine: 'postgresql';
  restoreBackup(backupFilename: string, expectedSha256?: string): Promise<RestoreBackupResult>;
  flush(): Promise<void>;
  hasPendingWrites(): boolean;
  runWithRequestContext?<T>(fn: () => T): T;
  hasRequestPendingWrites?(): boolean;
  flushRequestWrites?(): Promise<void>;
  ping(): Promise<PostgresDatabaseHealth>;
  queryLoginRateLimit<T extends pg.QueryResultRow = pg.QueryResultRow>(
    text: string,
    values?: unknown[]
  ): Promise<pg.QueryResult<T>>;
  close(): Promise<void>;
}

export type PostgresPoolLike = {
  connect(): Promise<{
    query<T extends pg.QueryResultRow = pg.QueryResultRow>(
      text: string,
      values?: unknown[]
    ): Promise<pg.QueryResult<T>>;
    release(err?: Error | boolean): void;
  }>;
  query<T extends pg.QueryResultRow = pg.QueryResultRow>(
    text: string,
    values?: unknown[]
  ): Promise<pg.QueryResult<T>>;
  end(): Promise<void>;
  on?(event: string, listener: (...args: unknown[]) => void): unknown;
};

function sha256Hex(content: string | Buffer): string {
  return crypto.createHash('sha256').update(content).digest('hex');
}

function resolveConfinedPath(baseDir: string, filename: string): string {
  const cleanName = path.basename(filename);
  if (cleanName !== filename || !cleanName || cleanName === '.' || cleanName === '..') {
    throw new Error('Invalid backup filename: path traversal is not permitted.');
  }
  const normalizedBase = path.resolve(baseDir);
  const resolved = path.resolve(normalizedBase, cleanName);
  if (!resolved.startsWith(normalizedBase + path.sep)) {
    throw new Error('Backup path escapes the configured backup directory.');
  }
  return resolved;
}

function atomicWriteFile(targetPath: string, payload: string): void {
  const uniqueSuffix = `${process.pid}.${crypto.randomBytes(6).toString('hex')}`;
  const tmpPath = `${targetPath}.${uniqueSuffix}.tmp`;
  let fd: number | null = null;
  try {
    fd = fs.openSync(tmpPath, 'w', 0o600);
    fs.writeSync(fd, payload, 0, 'utf8');
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    fs.renameSync(tmpPath, targetPath);
  } catch (err) {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // Ignore close error
      }
    }
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // Ignore cleanup error
    }
    throw err;
  }
}

export async function createPostgresFocusDatabase<TState>(params: {
  connectionString: string;
  createInitialState: () => TState;
  stateKey?: string;
  backupDir?: string;
  env?: NodeJS.ProcessEnv;
  poolFactory?: (config: pg.PoolConfig) => PostgresPoolLike;
}): Promise<PostgresJsonDatabase<TState>> {
  const env = params.env ?? process.env;
  const trimmedUri = params.connectionString.trim();
  const parsed = parsePostgresConnectionUri(trimmedUri);
  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
    throw new Error(
      `Invalid DATABASE_URL protocol "${parsed.protocol}" (${redactPostgresUri(trimmedUri)}). Expected postgresql://.`
    );
  }

  const stateKey = (params.stateKey || DEFAULT_STATE_KEY).trim() || DEFAULT_STATE_KEY;
  const backupsDir = path.resolve(
    params.backupDir ?? path.resolve(process.cwd(), 'data', 'backups')
  );
  const ssl = resolvePostgresSslConfig(trimmedUri, env);

  const poolConfig: pg.PoolConfig = {
    connectionString: trimmedUri,
    max: Math.max(2, Math.min(20, Number(env.DATABASE_POOL_MAX) || 10)),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: Math.max(3_000, Number(env.DATABASE_CONNECT_TIMEOUT_MS) || 10_000),
    ssl,
  };
  const pool: PostgresPoolLike = params.poolFactory
    ? params.poolFactory(poolConfig)
    : new pg.Pool(poolConfig);
  pool.on?.('error', () => undefined);

  let mode: 'rpc' | 'table' = 'table';
  let committedState: TState;
  let committedRevision = 0;
  let persistedRevision = 0;
  let stagedState: TState;
  let stagedRevision = 0;
  let pendingWriteCount = 0;
  let closed = false;

  interface RequestWriteContext {
    persistPromises: Promise<void>[];
    firstError: Error | null;
  }
  const requestWriteAls = new AsyncLocalStorage<RequestWriteContext>();

  const trackRequestWrite = (reqCtx: RequestWriteContext | undefined, promise: Promise<void>) => {
    if (!reqCtx) return;
    reqCtx.persistPromises.push(promise);
    void promise.catch((err) => {
      if (!reqCtx.firstError) {
        reqCtx.firstError = err instanceof Error ? err : new Error('PostgreSQL write failed.');
      }
    });
  };

  interface SyncWriteJob {
    id: number;
    parentId: number | null;
    snapshot: TState;
    inRequestContext: boolean;
    resolve: () => void;
    reject: (err: Error) => void;
  }

  interface TxWriteJob<TResult> {
    id: number;
    prepare: (
      committed: TState
    ) =>
      | Promise<{ snapshot: TState; buildResult: (nextRev: number) => TResult }>
      | { snapshot: TState; buildResult: (nextRev: number) => TResult };
    resolve: (val: TResult) => void;
    reject: (err: unknown) => void;
    resolvePersist: () => void;
    rejectPersist: (err: Error) => void;
  }

  let nextOpId = 1;
  let currentStagedTailId: number | null = null;
  const failedChainIds = new Map<number, Error>();
  const syncJobs: SyncWriteJob[] = [];
  const txJobs: TxWriteJob<unknown>[] = [];
  const unobservedSyncFailures: Error[] = [];
  let draining = false;
  let drainPromise: Promise<void> | null = null;

  const detectModeAndHydrate = async (): Promise<void> => {
    const client = await pool.connect();
    try {
      const fnCheck = await client.query<{ load_fn: string | null; save_fn: string | null }>(
        `SELECT
           to_regprocedure('public.runtime_app_state_load(text)')::text AS load_fn,
           to_regprocedure('public.runtime_app_state_save(text, bigint, jsonb)')::text AS save_fn`
      );
      const hasRpc = Boolean(fnCheck.rows[0]?.load_fn && fnCheck.rows[0]?.save_fn);
      let canExecRpc = false;
      if (hasRpc) {
        const privCheck = await client.query<{ can_load: boolean; can_save: boolean }>(
          `SELECT
             has_function_privilege(current_user, 'public.runtime_app_state_load(text)', 'EXECUTE') AS can_load,
             has_function_privilege(current_user, 'public.runtime_app_state_save(text, bigint, jsonb)', 'EXECUTE') AS can_save`
        );
        canExecRpc = Boolean(privCheck.rows[0]?.can_load && privCheck.rows[0]?.can_save);
      }

      if (canExecRpc) {
        mode = 'rpc';
        const res = await client.query<{
          state_revision: string | number;
          state_payload: TState;
        }>('SELECT state_revision, state_payload FROM public.runtime_app_state_load($1)', [
          stateKey,
        ]);

        if (res.rows.length > 0 && res.rows[0]?.state_payload) {
          committedState = res.rows[0].state_payload;
          committedRevision = Number(res.rows[0].state_revision) || 1;
          persistedRevision = committedRevision;
        } else {
          committedState = params.createInitialState();
          const saved = await client.query<{ next_revision: string | number }>(
            'SELECT next_revision FROM public.runtime_app_state_save($1, $2, $3::jsonb)',
            [stateKey, 0, JSON.stringify(committedState)]
          );
          committedRevision = Number(saved.rows[0]?.next_revision) || 1;
          persistedRevision = committedRevision;
        }
        stagedState = committedState;
        stagedRevision = committedRevision;
        return;
      }

      // Check if hardened RBAC schema exists without Migration 015
      const tableCheck = await client.query<{ tbl: string | null }>(
        `SELECT to_regclass('public.focus_runtime_state')::text AS tbl`
      );
      if (tableCheck.rows[0]?.tbl) {
        const tablePriv = await client.query<{ can_sel: boolean; can_ins: boolean; can_upd: boolean }>(
          `SELECT
             has_table_privilege(current_user, 'public.focus_runtime_state', 'SELECT') AS can_sel,
             has_table_privilege(current_user, 'public.focus_runtime_state', 'INSERT') AS can_ins,
             has_table_privilege(current_user, 'public.focus_runtime_state', 'UPDATE') AS can_upd`
        );
        if (!tablePriv.rows[0]?.can_sel || !tablePriv.rows[0]?.can_ins || !tablePriv.rows[0]?.can_upd) {
          throw new Error(
            'PostgreSQL schema requires Migration 015 (`runtime_app_state_load` / `runtime_app_state_save`). Run `node scripts/db/migrate.mjs` before starting in production.'
          );
        }
      } else {
        // Standard hosted PostgreSQL DATABASE_URL (owner role without bootstrap_roles.sql):
        // Create public.focus_runtime_state cleanly on first startup.
        await client.query(`
          CREATE TABLE IF NOT EXISTS public.focus_runtime_state (
            state_key TEXT PRIMARY KEY,
            revision BIGINT NOT NULL DEFAULT 1,
            payload JSONB NOT NULL,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );
        `);
      }

      mode = 'table';
      const existing = await client.query<{ revision: string | number; payload: TState }>(
        'SELECT revision, payload FROM public.focus_runtime_state WHERE state_key = $1',
        [stateKey]
      );
      if (existing.rows.length > 0 && existing.rows[0]?.payload) {
        committedState = existing.rows[0].payload;
        committedRevision = Number(existing.rows[0].revision) || 1;
        persistedRevision = committedRevision;
      } else {
        committedState = params.createInitialState();
        await client.query('BEGIN');
        try {
          await client.query(
            `SELECT pg_advisory_xact_lock(hashtext('runtime_app_state:' || $1)::BIGINT)`,
            [stateKey]
          );
          const checkAgain = await client.query<{ revision: string | number; payload: TState }>(
            'SELECT revision, payload FROM public.focus_runtime_state WHERE state_key = $1 FOR UPDATE',
            [stateKey]
          );
          if (checkAgain.rows.length > 0 && checkAgain.rows[0]?.payload) {
            committedState = checkAgain.rows[0].payload;
            committedRevision = Number(checkAgain.rows[0].revision) || 1;
            persistedRevision = committedRevision;
          } else {
            await client.query(
              `INSERT INTO public.focus_runtime_state (state_key, revision, payload, updated_at)
               VALUES ($1, 1, $2::jsonb, NOW())`,
              [stateKey, JSON.stringify(committedState)]
            );
            committedRevision = 1;
            persistedRevision = 1;
          }
          await client.query('COMMIT');
        } catch (err) {
          await client.query('ROLLBACK').catch(() => undefined);
          throw err;
        }
      }
      stagedState = committedState;
      stagedRevision = committedRevision;
    } finally {
      client.release();
    }
  };

  try {
    await detectModeAndHydrate();
  } catch (err) {
    await pool.end().catch(() => undefined);
    const msg = err instanceof Error ? redactPostgresUri(err.message) : 'Failed to initialize PostgreSQL store.';
    throw new Error(`PostgreSQL initialization error: ${msg}`);
  }

  const persistSnapshotToPg = async (snapshot: TState): Promise<number> => {
    if (closed) {
      throw new Error('Cannot write to PostgreSQL store after shutdown.');
    }
    const serialized = JSON.stringify(snapshot);
    const client = await pool.connect();
    try {
      if (mode === 'rpc') {
        const res = await client.query<{ next_revision: string | number }>(
          'SELECT next_revision FROM public.runtime_app_state_save($1, $2, $3::jsonb)',
          [stateKey, persistedRevision, serialized]
        );
        persistedRevision = Number(res.rows[0]?.next_revision) || persistedRevision + 1;
      } else {
        await client.query('BEGIN');
        try {
          await client.query(
            `SELECT pg_advisory_xact_lock(hashtext('runtime_app_state:' || $1)::BIGINT)`,
            [stateKey]
          );
          const curRes = await client.query<{ revision: string | number }>(
            'SELECT revision FROM public.focus_runtime_state WHERE state_key = $1 FOR UPDATE',
            [stateKey]
          );
          if (curRes.rows.length === 0) {
            const nextRev = Math.max(persistedRevision + 1, 1);
            await client.query(
              `INSERT INTO public.focus_runtime_state (state_key, revision, payload, updated_at)
               VALUES ($1, $2, $3::jsonb, NOW())`,
              [stateKey, nextRev, serialized]
            );
            persistedRevision = nextRev;
          } else {
            const currentRev = Number(curRes.rows[0].revision);
            if (persistedRevision > 0 && currentRev !== persistedRevision) {
              throw new Error(
                `PostgreSQL state revision conflict: expected ${persistedRevision}, found ${currentRev}.`
              );
            }
            const nextRev = currentRev + 1;
            await client.query(
              `UPDATE public.focus_runtime_state
               SET revision = $2, payload = $3::jsonb, updated_at = NOW()
               WHERE state_key = $1`,
              [stateKey, nextRev, serialized]
            );
            persistedRevision = nextRev;
          }
          await client.query('COMMIT');
        } catch (err) {
          await client.query('ROLLBACK').catch(() => undefined);
          throw err;
        }
      }
      return persistedRevision;
    } catch (err) {
      const safeErr = new Error(
        err instanceof Error ? redactPostgresUri(err.message) : 'PostgreSQL write failed.'
      );
      throw safeErr;
    } finally {
      client.release();
    }
  };

  const resetStagedToCommittedIfIdle = () => {
    if (syncJobs.length === 0) {
      stagedState = committedState;
      stagedRevision = committedRevision;
      currentStagedTailId = null;
      failedChainIds.clear();
    }
  };

  const drainLoop = async (): Promise<void> => {
    try {
      while (syncJobs.length > 0 || txJobs.length > 0) {
        while (syncJobs.length > 0) {
          const job = syncJobs[0]!;
          const upstreamErr =
            job.parentId !== null ? failedChainIds.get(job.parentId) : undefined;

          if (upstreamErr) {
            failedChainIds.set(job.id, upstreamErr);
            syncJobs.shift();
            pendingWriteCount = Math.max(0, pendingWriteCount - 1);
            resetStagedToCommittedIfIdle();
            if (!job.inRequestContext) {
              unobservedSyncFailures.push(upstreamErr);
            }
            job.reject(upstreamErr);
            continue;
          }

          try {
            const nextRev = await persistSnapshotToPg(job.snapshot);
            committedState = job.snapshot;
            committedRevision = nextRev;
            syncJobs.shift();
            pendingWriteCount = Math.max(0, pendingWriteCount - 1);
            resetStagedToCommittedIfIdle();
            job.resolve();
          } catch (err) {
            const safeErr =
              err instanceof Error ? err : new Error('PostgreSQL write failed.');
            failedChainIds.set(job.id, safeErr);
            syncJobs.shift();
            pendingWriteCount = Math.max(0, pendingWriteCount - 1);
            resetStagedToCommittedIfIdle();
            if (!job.inRequestContext) {
              unobservedSyncFailures.push(safeErr);
            }
            job.reject(safeErr);
          }
        }

        if (syncJobs.length === 0 && txJobs.length > 0) {
          const tx = txJobs.shift()!;
          let prepared: {
            snapshot: TState;
            buildResult: (nextRev: number) => unknown;
          };
          const opSeqBeforePrepare = nextOpId;
          try {
            const prepareResult = tx.prepare(committedState);
            // Do not yield between capturing opSeqBeforePrepare and checking
            // nextOpId when preparation is synchronous. A bare await on a
            // non-Promise still yields to the event loop and lets unrelated
            // updateSync() calls trigger a false concurrent-mutation error.
            if (
              prepareResult !== null &&
              typeof prepareResult === 'object' &&
              typeof (prepareResult as Promise<unknown>).then === 'function'
            ) {
              prepared = await prepareResult;
            } else {
              prepared = prepareResult as {
                snapshot: TState;
                buildResult: (nextRev: number) => unknown;
              };
            }
          } catch (mutatorErr) {
            pendingWriteCount = Math.max(0, pendingWriteCount - 1);
            resetStagedToCommittedIfIdle();
            // Business/validation error inside mutator did not fail PG persistence
            tx.resolvePersist();
            tx.reject(mutatorErr);
            continue;
          }

          if (nextOpId !== opSeqBeforePrepare) {
            const conflictErr = new Error(
              'Concurrent synchronous state mutation occurred during async transaction.'
            );
            failedChainIds.set(tx.id, conflictErr);
            pendingWriteCount = Math.max(0, pendingWriteCount - 1);
            tx.rejectPersist(conflictErr);
            tx.reject(conflictErr);
            continue;
          }

          const snapshot = structuredClone(prepared.snapshot);
          stagedState = snapshot;
          stagedRevision = committedRevision + 1;
          currentStagedTailId = tx.id;

          try {
            const nextRev = await persistSnapshotToPg(snapshot);
            committedState = snapshot;
            committedRevision = nextRev;
            pendingWriteCount = Math.max(0, pendingWriteCount - 1);
            resetStagedToCommittedIfIdle();
            tx.resolvePersist();
            tx.resolve(prepared.buildResult(nextRev));
          } catch (err) {
            const safeErr =
              err instanceof Error ? err : new Error('PostgreSQL write failed.');
            failedChainIds.set(tx.id, safeErr);
            pendingWriteCount = Math.max(0, pendingWriteCount - 1);
            resetStagedToCommittedIfIdle();
            tx.rejectPersist(safeErr);
            tx.reject(safeErr);
          }
        }
      }
    } finally {
      draining = false;
      drainPromise = null;
    }
  };

  const ensureDrain = (): Promise<void> => {
    if (!draining) {
      draining = true;
      drainPromise = drainLoop();
    }
    return drainPromise!;
  };

  const updateSync = <TResult>(mutator: (draft: TState) => TResult): TResult => {
    if (closed) {
      throw new Error('Cannot write to PostgreSQL store after shutdown.');
    }
    const draft = structuredClone(stagedState);
    const result = mutator(draft);
    const snapshot = structuredClone(draft);
    stagedState = snapshot;
    stagedRevision += 1;

    const opId = nextOpId++;
    const parentId = currentStagedTailId;
    currentStagedTailId = opId;

    const reqCtx = requestWriteAls.getStore();
    let resolveJob!: () => void;
    let rejectJob!: (err: Error) => void;
    const promise = new Promise<void>((resolve, reject) => {
      resolveJob = resolve;
      rejectJob = reject;
    });
    promise.catch(() => undefined);

    trackRequestWrite(reqCtx, promise);

    syncJobs.push({
      id: opId,
      parentId,
      snapshot,
      inRequestContext: Boolean(reqCtx),
      resolve: resolveJob,
      reject: rejectJob,
    });
    pendingWriteCount += 1;
    void ensureDrain();
    return result;
  };

  const enqueueTx = <TResult>(
    prepare: (
      committed: TState
    ) =>
      | Promise<{ snapshot: TState; buildResult: (nextRev: number) => TResult }>
      | { snapshot: TState; buildResult: (nextRev: number) => TResult }
  ): Promise<TResult> => {
    if (closed) {
      return Promise.reject(new Error('Cannot write to PostgreSQL store after shutdown.'));
    }

    const txId = nextOpId++;
    const reqCtx = requestWriteAls.getStore();
    let resolvePersist!: () => void;
    let rejectPersist!: (err: Error) => void;
    const persistPromise = new Promise<void>((resolve, reject) => {
      resolvePersist = resolve;
      rejectPersist = reject;
    });
    persistPromise.catch(() => undefined);
    trackRequestWrite(reqCtx, persistPromise);

    return new Promise<TResult>((resolve, reject) => {
      txJobs.push({
        id: txId,
        prepare: prepare as TxWriteJob<unknown>['prepare'],
        resolve: resolve as (val: unknown) => void,
        reject,
        resolvePersist,
        rejectPersist,
      });
      pendingWriteCount += 1;
      void ensureDrain();
    });
  };

  const transact = <TResult>(
    mutator: (draft: TState) => TResult | Promise<TResult>
  ): Promise<TResult> => {
    return enqueueTx((committed) => {
      const draft = structuredClone(committed);
      const result = mutator(draft);

      // Keep synchronous transactions synchronous. An unconditional await
      // yields to the event loop even when the mutator returns a plain value,
      // allowing unrelated updateSync() calls to interleave and falsely trip
      // the concurrent-mutation guard.
      if (
        result !== null &&
        (typeof result === 'object' || typeof result === 'function') &&
        typeof (result as Promise<TResult>).then === 'function'
      ) {
        return Promise.resolve(result as Promise<TResult>).then((resolved) => ({
          snapshot: draft,
          buildResult: () => resolved,
        }));
      }

      return {
        snapshot: draft,
        buildResult: () => result as TResult,
      };
    });
  };

  const flush = async (): Promise<void> => {
    while (drainPromise || syncJobs.length > 0 || txJobs.length > 0) {
      await ensureDrain();
    }
    if (unobservedSyncFailures.length > 0) {
      const firstError = unobservedSyncFailures[0]!;
      unobservedSyncFailures.length = 0;
      throw firstError;
    }
  };

  const runWithRequestContext = <T>(fn: () => T): T => {
    return requestWriteAls.run({ persistPromises: [], firstError: null }, fn);
  };

  const hasRequestPendingWrites = (): boolean => {
    const reqCtx = requestWriteAls.getStore();
    if (!reqCtx) return pendingWriteCount > 0;
    return reqCtx.firstError !== null || reqCtx.persistPromises.length > 0;
  };

  const flushRequestWrites = async (): Promise<void> => {
    const reqCtx = requestWriteAls.getStore();
    if (!reqCtx) {
      await flush();
      return;
    }
    while (reqCtx.persistPromises.length > 0) {
      const batch = reqCtx.persistPromises.splice(0, reqCtx.persistPromises.length);
      await Promise.all(batch);
    }
    if (reqCtx.firstError) {
      throw reqCtx.firstError;
    }
  };

  const ping = async (): Promise<PostgresDatabaseHealth> => {
    const started = Date.now();
    try {
      await pool.query('SELECT 1 AS ok');
      let migrationVersion: number | null = null;
      try {
        const verRes = await pool.query<{ max_ver: number | null }>(
          `SELECT CASE
             WHEN to_regclass('public.schema_migrations') IS NOT NULL
             THEN (SELECT MAX(version)::int FROM public.schema_migrations)
             ELSE NULL
           END AS max_ver`
        );
        migrationVersion = verRes.rows[0]?.max_ver ?? null;
      } catch (migErr) {
        // Runtime roles (e.g. focus_app_service) intentionally lack schema_migrations SELECT privilege (SQLSTATE 42501).
        // Only on 42501, probe PostgreSQL system catalogs using the same runtime pool to verify Migration 018 artifacts.
        const sqlState =
          migErr && typeof migErr === 'object' && 'code' in migErr
            ? String((migErr as { code?: unknown }).code ?? '')
            : '';
        if (sqlState === '42501') {
          try {
            const catRes = await pool.query<{
              has_state_table: boolean | null;
              has_load_fn: boolean | null;
              has_save_fn: boolean | null;
              can_load: boolean | null;
              can_save: boolean | null;
              has_session_renewal_fn: boolean | null;
              can_session_renew: boolean | null;
              has_relational_mfa_fn: boolean | null;
              can_relational_mfa: boolean | null;
              has_login_rate_status_fn: boolean | null;
              can_login_rate_status: boolean | null;
              has_login_rate_failure_fn: boolean | null;
              can_login_rate_failure: boolean | null;
              has_login_rate_clear_fn: boolean | null;
              can_login_rate_clear: boolean | null;
            }>(
              `SELECT
                 (to_regclass('public.focus_runtime_state') IS NOT NULL) AS has_state_table,
                 (to_regprocedure('public.runtime_app_state_load(text)') IS NOT NULL) AS has_load_fn,
                 (to_regprocedure('public.runtime_app_state_save(text, bigint, jsonb)') IS NOT NULL) AS has_save_fn,
                 (to_regprocedure('public.auth_renew_own_session()') IS NOT NULL) AS has_session_renewal_fn,
                 (to_regprocedure('public.auth_create_login_session(text, text, text, text, boolean, timestamp with time zone, timestamp with time zone, bigint, text)') IS NOT NULL) AS has_relational_mfa_fn,
                 (to_regprocedure('public.auth_login_rate_limit_status(text, text)') IS NOT NULL) AS has_login_rate_status_fn,
                 (to_regprocedure('public.auth_login_rate_limit_failure(text, text)') IS NOT NULL) AS has_login_rate_failure_fn,
                 (to_regprocedure('public.auth_login_rate_limit_clear_email(text)') IS NOT NULL) AS has_login_rate_clear_fn,
                 CASE
                   WHEN to_regprocedure('public.runtime_app_state_load(text)') IS NOT NULL
                   THEN has_function_privilege(current_user, 'public.runtime_app_state_load(text)', 'EXECUTE')
                   ELSE FALSE
                 END AS can_load,
                 CASE
                   WHEN to_regprocedure('public.runtime_app_state_save(text, bigint, jsonb)') IS NOT NULL
                   THEN has_function_privilege(current_user, 'public.runtime_app_state_save(text, bigint, jsonb)', 'EXECUTE')
                   ELSE FALSE
                 END AS can_save,
                  CASE
                    WHEN to_regprocedure('public.auth_renew_own_session()') IS NOT NULL
                    THEN has_function_privilege(current_user, 'public.auth_renew_own_session()', 'EXECUTE')
                    ELSE FALSE
                  END AS can_session_renew,
                   CASE
                     WHEN to_regprocedure('public.auth_create_login_session(text, text, text, text, boolean, timestamp with time zone, timestamp with time zone, bigint, text)') IS NOT NULL
                     THEN has_function_privilege(current_user, 'public.auth_create_login_session(text, text, text, text, boolean, timestamp with time zone, timestamp with time zone, bigint, text)', 'EXECUTE')
                     ELSE FALSE
                   END AS can_relational_mfa,
                   CASE WHEN to_regprocedure('public.auth_login_rate_limit_status(text, text)') IS NOT NULL
                     THEN has_function_privilege(current_user, 'public.auth_login_rate_limit_status(text, text)', 'EXECUTE') ELSE FALSE END AS can_login_rate_status,
                   CASE WHEN to_regprocedure('public.auth_login_rate_limit_failure(text, text)') IS NOT NULL
                     THEN has_function_privilege(current_user, 'public.auth_login_rate_limit_failure(text, text)', 'EXECUTE') ELSE FALSE END AS can_login_rate_failure,
                   CASE WHEN to_regprocedure('public.auth_login_rate_limit_clear_email(text)') IS NOT NULL
                     THEN has_function_privilege(current_user, 'public.auth_login_rate_limit_clear_email(text)', 'EXECUTE') ELSE FALSE END AS can_login_rate_clear`
            );
            const row = catRes.rows[0];
            migrationVersion =
              row &&
              row.has_state_table === true &&
              row.has_load_fn === true &&
              row.has_save_fn === true &&
              row.can_load === true &&
              row.can_save === true &&
               row.has_session_renewal_fn === true &&
               row.can_session_renew === true &&
               row.has_relational_mfa_fn === true &&
               row.can_relational_mfa === true &&
               row.has_login_rate_status_fn === true &&
               row.can_login_rate_status === true &&
               row.has_login_rate_failure_fn === true &&
               row.can_login_rate_failure === true &&
               row.has_login_rate_clear_fn === true &&
               row.can_login_rate_clear === true
                 ? 18
                : null;
          } catch {
            migrationVersion = null;
          }
        } else {
          // Do not interpret unrelated database errors as proof that Migration 018 exists.
          migrationVersion = null;
        }
      }
      return {
        ok: true,
        engine: 'postgresql',
        mode,
        latencyMs: Date.now() - started,
        migrationVersion,
        revision: committedRevision,
      };
    } catch (err) {
      return {
        ok: false,
        engine: 'postgresql',
        mode,
        latencyMs: Date.now() - started,
        migrationVersion: null,
        revision: committedRevision,
        error: err instanceof Error ? redactPostgresUri(err.message) : 'PostgreSQL health check failed.',
      };
    }
  };

  const createBackupFromSnapshot = (
    label: string | undefined,
    snapshotState: TState,
    snapshotRevision: number
  ): BackupSnapshotResult => {
    fs.mkdirSync(backupsDir, { recursive: true });
    const createdAt = new Date().toISOString();
    const safeLabel = (label ?? 'pg-snapshot').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'snapshot';
    const backupId = `bkp-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const filename = `${backupId}-${safeLabel}.json`;
    const absolutePath = resolveConfinedPath(backupsDir, filename);
    const payload = JSON.stringify(snapshotState, null, 2);
    atomicWriteFile(absolutePath, payload);
    const sha256 = sha256Hex(payload);
    atomicWriteFile(
      resolveConfinedPath(backupsDir, `${filename}.sha256`),
      JSON.stringify({ backupId, filename, createdAt, revision: snapshotRevision, sha256 }, null, 2)
    );
    return {
      backupId,
      filename,
      absolutePath,
      createdAt,
      sizeBytes: Buffer.byteLength(payload, 'utf8'),
      sha256,
      revision: snapshotRevision,
    };
  };

  const createBackup = (label?: string): BackupSnapshotResult => {
    return createBackupFromSnapshot(label, stagedState, stagedRevision);
  };

  const verifyBackup = (
    backupFilename: string,
    expectedSha256?: string
  ): BackupVerificationResult => {
    try {
      const targetPath = resolveConfinedPath(backupsDir, backupFilename);
      if (!fs.existsSync(targetPath)) {
        return { valid: false, error: 'Backup file does not exist.' };
      }
      const raw = fs.readFileSync(targetPath, 'utf8');
      const actualHash = sha256Hex(raw);
      const sidecarPath = resolveConfinedPath(backupsDir, `${backupFilename}.sha256`);

      if (expectedSha256) {
        const a = Buffer.from(actualHash, 'utf8');
        const b = Buffer.from(expectedSha256.trim().toLowerCase(), 'utf8');
        if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
          return { valid: false, sha256: actualHash, error: 'Backup SHA-256 checksum mismatch.' };
        }
      } else if (fs.existsSync(sidecarPath)) {
        const meta = JSON.parse(fs.readFileSync(sidecarPath, 'utf8')) as { sha256?: string };
        if (meta.sha256) {
          const a = Buffer.from(actualHash, 'utf8');
          const b = Buffer.from(meta.sha256, 'utf8');
          if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
            return {
              valid: false,
              sha256: actualHash,
              error: 'Backup file failed sidecar SHA-256 integrity verification.',
            };
          }
        }
      }

      JSON.parse(raw);
      return {
        valid: true,
        sha256: actualHash,
        sizeBytes: Buffer.byteLength(raw, 'utf8'),
      };
    } catch (err) {
      return {
        valid: false,
        error: err instanceof Error ? err.message : 'Failed to verify backup.',
      };
    }
  };

  const restoreBackup = async (
    backupFilename: string,
    expectedSha256?: string
  ): Promise<RestoreBackupResult> => {
    const check = verifyBackup(backupFilename, expectedSha256);
    if (!check.valid || !check.sha256) {
      throw new Error(check.error ?? 'Backup verification failed.');
    }
    const verifiedSha256 = check.sha256;
    const targetPath = resolveConfinedPath(backupsDir, backupFilename);
    const raw = fs.readFileSync(targetPath, 'utf8');
    const parsedState = JSON.parse(raw) as TState;

    return enqueueTx((committed) => {
      createBackupFromSnapshot('pre-restore', committed, committedRevision);
      return {
        snapshot: structuredClone(parsedState),
        buildResult: (nextRev) => ({
          restoredRevision: nextRev,
          sha256: verifiedSha256,
        }),
      };
    });
  };

  const listBackups = () => {
    if (!fs.existsSync(backupsDir)) return [];
    return fs
      .readdirSync(backupsDir)
      .filter((name) => name.endsWith('.json') && !name.endsWith('.sha256'))
      .map((filename) => {
        const st = fs.statSync(resolveConfinedPath(backupsDir, filename));
        return {
          filename,
          sizeBytes: st.size,
          modifiedAt: st.mtime.toISOString(),
        };
      })
      .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
  };

  const queryLoginRateLimit = <T extends pg.QueryResultRow = pg.QueryResultRow>(
    text: string,
    values: unknown[] = []
  ): Promise<pg.QueryResult<T>> => {
    const normalized = text.replace(/\\s+/g, ' ').trim();
    const statusOrFailure =
      /^SELECT allowed, retry_after_seconds FROM public\\.auth_login_rate_limit_(?:status|failure)\\(\\$1, \\$2\\)$/;
    const clearEmail =
      /^SELECT public\\.auth_login_rate_limit_clear_email\\(\\$1\\) AS cleared$/;
    if (
      (statusOrFailure.test(normalized) && values.length === 2) ||
      (clearEmail.test(normalized) && values.length === 1)
    ) {
      return pool.query<T>(text, values);
    }
    throw new Error('PostgreSQL store rejected an unsupported login rate-limit query.');
  };

  const close = async (): Promise<void> => {
    try {
      while (drainPromise || syncJobs.length > 0 || txJobs.length > 0) {
        await ensureDrain();
      }
    } finally {
      closed = true;
      await pool.end();
    }
  };

  return {
    engine: 'postgresql',
    read: () => stagedState,
    update: updateSync,
    transact,
    getRevision: () => stagedRevision,
    getFilePath: () => `postgresql://${mode}:${stateKey}`,
    createBackup,
    verifyBackup,
    restoreBackup,
    listBackups,
    flush,
    hasPendingWrites: () => pendingWriteCount > 0,
    runWithRequestContext,
    hasRequestPendingWrites,
    flushRequestWrites,
    ping,
    queryLoginRateLimit,
    close,
  };
}
