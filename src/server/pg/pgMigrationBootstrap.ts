import path from 'node:path';
import type { Pool as PgPoolType } from 'pg';

export interface MigrationPlanExecutionResult {
  readonly applied: number[];
  readonly skipped: number[];
}

export interface StartupMigrationBootstrapResult {
  readonly executed: boolean;
  readonly reason?: 'migrator_url_not_configured' | 'disabled_by_env';
  readonly applied: number[];
  readonly skipped: number[];
}

interface MigrateClientLike {
  query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
  release?: () => void;
}

interface MigratePoolLike {
  connect(): Promise<MigrateClientLike>;
  end(): Promise<void>;
}

interface MigrateModuleShape {
  getMigrationConnectionString(env?: NodeJS.ProcessEnv): string;
  buildMigrationPoolConfig(
    connectionString: string,
    env?: NodeJS.ProcessEnv
  ): {
    connectionString: string;
    max: number;
    ssl: false | { rejectUnauthorized: boolean; ca?: string };
    statement_timeout: number;
    lock_timeout: number;
  };
  executeMigrationPlan(params: {
    client: MigrateClientLike;
    migrationsDir?: string;
    maxVersion?: number;
    statementTimeoutMs?: number;
    lockTimeoutMs?: number;
    log?: (msg: string) => void;
  }): Promise<MigrationPlanExecutionResult>;
  redactConnectionString(input: string): string;
}

export interface StartupMigrationBootstrapOptions {
  env?: NodeJS.ProcessEnv;
  migrationsDir?: string;
  log?: (msg: string) => void;
  /**
   * Optional override used in unit tests to inject a simulated PostgreSQL pool
   * without opening a live TCP connection.
   */
  createPool?: (config: ReturnType<MigrateModuleShape['buildMigrationPoolConfig']>) => MigratePoolLike;
}

async function loadMigrateModule(): Promise<MigrateModuleShape> {
  // Reuse the repository's canonical, audited migration runner verbatim.
  // Never duplicate SQL wrappers or invent a separate migration tracking table.
  return (await import('../../../scripts/db/migrate.mjs')) as unknown as MigrateModuleShape;
}

/**
 * Runs pending PostgreSQL migrations (`001`–`018`) strictly via the project's
 * canonical `scripts/db/migrate.mjs` runner when `DATABASE_URL_MIGRATOR` is configured.
 *
 * Security invariants:
 * - Never falls back silently to `DATABASE_URL`.
 * - Enforces `SESSION_USER = 'focus_migrate_service'`, `SET ROLE focus_migrator`,
 *   advisory locking, atomic transactions, and bounded timeouts inside `migrate.mjs`.
 * - Can be skipped explicitly via `AUTO_RUN_MIGRATIONS=false` when migrations run
 *   in a dedicated Render pre-deploy command or CI release job.
 */
export async function runStartupMigrationsIfConfigured(
  options: StartupMigrationBootstrapOptions = {}
): Promise<StartupMigrationBootstrapResult> {
  const env = options.env ?? process.env;

  if (String(env.AUTO_RUN_MIGRATIONS ?? '').trim().toLowerCase() === 'false') {
    return {
      executed: false,
      reason: 'disabled_by_env',
      applied: [],
      skipped: [],
    };
  }

  const rawMigratorUrl = env.DATABASE_URL_MIGRATOR?.trim();
  if (!rawMigratorUrl) {
    if (env.NODE_ENV === 'production') {
      throw new Error(
        'Fatal production startup error: DATABASE_URL_MIGRATOR is required when NODE_ENV=production so migrations run automatically before the server starts (refusing silent skip or fallback to DATABASE_URL). Run scripts/db/bootstrap_roles.sql once as the database owner and configure DATABASE_URL_MIGRATOR in Render, or set AUTO_RUN_MIGRATIONS=false only when migrations run in a dedicated pre-deploy/CI job.'
      );
    }
    return {
      executed: false,
      reason: 'migrator_url_not_configured',
      applied: [],
      skipped: [],
    };
  }

  const migrateMod = await loadMigrateModule();
  const connectionString = migrateMod.getMigrationConnectionString(env);
  const poolConfig = migrateMod.buildMigrationPoolConfig(connectionString, env);
  const migrationsDir = options.migrationsDir ?? path.resolve(process.cwd(), 'migrations');

  let pool: MigratePoolLike;
  if (options.createPool) {
    pool = options.createPool(poolConfig);
  } else {
    const pgMod = await import('pg');
    const PoolCtor = pgMod.Pool as unknown as new (
      config: Record<string, unknown>
    ) => PgPoolType & MigratePoolLike;
    pool = new PoolCtor(poolConfig);
  }

  let client: MigrateClientLike | null = null;
  try {
    client = await pool.connect();
    const result = await migrateMod.executeMigrationPlan({
      client,
      migrationsDir,
      statementTimeoutMs: poolConfig.statement_timeout,
      lockTimeoutMs: poolConfig.lock_timeout,
      log: options.log,
    });
    return {
      executed: true,
      applied: result.applied,
      skipped: result.skipped,
    };
  } catch (err) {
    const safeMsg = migrateMod.redactConnectionString(
      err instanceof Error ? err.message : String(err)
    );
    throw new Error(`Startup PostgreSQL migration failed: ${safeMsg}`);
  } finally {
    client?.release?.();
    await pool.end().catch(() => {});
  }
}
