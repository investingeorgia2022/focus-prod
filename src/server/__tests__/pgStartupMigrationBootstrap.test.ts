import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import { PgRelationalContext } from '../pg/pgContext.ts';
import { runStartupMigrationsIfConfigured } from '../pg/pgMigrationBootstrap.ts';
import type { PostgresPoolLike } from '../pgPersistentStore.ts';

function makePgError(message: string, code: string): Error & { code: string } {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}

describe('Startup PostgreSQL migration bootstrap & relational ping() guards', () => {
  it('01. ping() reports clear uninitialized-schema error when public.schema_migrations does not exist', async () => {
    const queries: string[] = [];
    const pool: PostgresPoolLike = {
      connect: async () => {
        throw new Error('not used');
      },
      query: async (sql: string) => {
        queries.push(sql);
        if (sql.includes("to_regclass('public.schema_migrations')")) {
          return { rows: [{ has_public_usage: true, has_table: false }], rowCount: 1 } as never;
        }
        throw new Error(`Unexpected SQL: ${sql}`);
      },
      end: async () => undefined,
    };

    const ctx = await PgRelationalContext.connect({
      connectionString: 'postgresql://focus_app_service:pw@127.0.0.1:5432/vanta_test',
      pool,
    });
    const health = await ctx.ping();
    assert.equal(health.ok, false);
    assert.equal(health.migrationVersion, 0);
    assert.equal(health.jsonbRuntimeDecommissioned, false);
    assert.match(health.error ?? '', /public\.schema_migrations does not exist/);
    assert.match(health.error ?? '', /bootstrap_roles\.sql/);
    assert.match(health.error ?? '', /DATABASE_URL_MIGRATOR/);
    assert.equal(queries.length, 1, 'Must never SELECT from public.schema_migrations when to_regclass is false');
  });

  it('02. ping() reports missing public USAGE privilege clearly', async () => {
    const pool: PostgresPoolLike = {
      connect: async () => {
        throw new Error('not used');
      },
      query: async (sql: string) => {
        if (sql.includes("has_schema_privilege(current_user, 'public', 'USAGE')")) {
          return { rows: [{ has_public_usage: false, has_table: false }], rowCount: 1 } as never;
        }
        throw new Error(`Unexpected SQL: ${sql}`);
      },
      end: async () => undefined,
    };

    const ctx = await PgRelationalContext.connect({
      connectionString: 'postgresql://focus_app_service:pw@127.0.0.1:5432/vanta_test',
      pool,
    });
    const health = await ctx.ping();
    assert.equal(health.ok, false);
    assert.match(health.error ?? '', /USAGE privilege on schema public/);
  });

  it('03. ping() gracefully handles SQLSTATE 42P01 if schema_migrations vanishes between checks', async () => {
    const pool: PostgresPoolLike = {
      connect: async () => {
        throw new Error('not used');
      },
      query: async (sql: string) => {
        if (sql.includes("to_regclass('public.schema_migrations')")) {
          return { rows: [{ has_public_usage: true, has_table: true }], rowCount: 1 } as never;
        }
        if (sql.includes('FROM public.schema_migrations')) {
          throw makePgError('relation "public.schema_migrations" does not exist', '42P01');
        }
        throw new Error(`Unexpected SQL: ${sql}`);
      },
      end: async () => undefined,
    };

    const ctx = await PgRelationalContext.connect({
      connectionString: 'postgresql://focus_app_service:pw@127.0.0.1:5432/vanta_test',
      pool,
    });
    const health = await ctx.ping();
    assert.equal(health.ok, false);
    assert.equal(health.migrationVersion, 0);
    assert.match(health.error ?? '', /public\.schema_migrations does not exist/);
  });

  it('04. ping() verifies migrations 016–018 via pg_catalog under least-privilege 42501', async () => {
    const pool: PostgresPoolLike = {
      connect: async () => {
        throw new Error('not used');
      },
      query: async (sql: string) => {
        if (sql.includes("to_regclass('public.schema_migrations')")) {
          return { rows: [{ has_public_usage: true, has_table: true }], rowCount: 1 } as never;
        }
        if (sql.includes('FROM public.schema_migrations')) {
          throw makePgError('permission denied for table schema_migrations', '42501');
        }
        if (sql.includes('auth_get_runtime_policy') && sql.includes('has_018')) {
          return {
            rows: [
              {
                current_role_name: 'focus_app_service',
                session_role_name: 'focus_app_service',
                is_app_runtime_member: true,
                has_app_runtime_usage: true,
                role_inherit: true,
                has_public_usage: true,
                has_ctx: true,
                has_016: true,
                ctx_exec: true,
                policy_exec: true,
                plans_exec: true,
                runtime_role_ctx_exec: true,
                runtime_role_policy_exec: true,
                runtime_role_plans_exec: true,
                load_exec: false,
                save_exec: false,
                has_017: true,
                has_018: true,
              },
            ],
            rowCount: 1,
          } as never;
        }
        throw new Error(`Unexpected SQL: ${sql}`);
      },
      end: async () => undefined,
    };

    const ctx = await PgRelationalContext.connect({
      connectionString: 'postgresql://focus_app_service:pw@127.0.0.1:5432/vanta_test',
      pool,
    });
    const health = await ctx.ping();
    assert.equal(health.ok, true);
    assert.equal(health.migrationVersion, 18);
    assert.equal(health.jsonbRuntimeDecommissioned, true);
  });

  it('05. ping() fails closed on non-42501 errors and when legacy JSONB RPC remains executable', async () => {
    const failPool: PostgresPoolLike = {
      connect: async () => {
        throw new Error('not used');
      },
      query: async (sql: string) => {
        if (sql.includes("to_regclass('public.schema_migrations')")) {
          return { rows: [{ has_public_usage: true, has_table: true }], rowCount: 1 } as never;
        }
        throw makePgError('connection reset by peer', '08006');
      },
      end: async () => undefined,
    };

    const failCtx = await PgRelationalContext.connect({
      connectionString: 'postgresql://focus_app_service:pw@127.0.0.1:5432/vanta_test',
      pool: failPool,
    });
    const failHealth = await failCtx.ping();
    assert.equal(failHealth.ok, false);
    assert.equal(failHealth.migrationVersion, 0);

    const legacyPool: PostgresPoolLike = {
      connect: async () => {
        throw new Error('not used');
      },
      query: async (sql: string) => {
        if (sql.includes("to_regclass('public.schema_migrations')")) {
          return { rows: [{ has_public_usage: true, has_table: true }], rowCount: 1 } as never;
        }
        if (sql.includes('FROM public.schema_migrations')) {
          throw makePgError('permission denied for table schema_migrations', '42501');
        }
        return {
          rows: [{ has_ctx: true, load_exec: true, save_exec: false, has_017: false, has_018: false }],
          rowCount: 1,
        } as never;
      },
      end: async () => undefined,
    };
    const legacyCtx = await PgRelationalContext.connect({
      connectionString: 'postgresql://focus_app_service:pw@127.0.0.1:5432/vanta_test',
      pool: legacyPool,
    });
    const legacyHealth = await legacyCtx.ping();
    assert.equal(legacyHealth.ok, false);
    assert.equal(legacyHealth.jsonbRuntimeDecommissioned, false);
  });

  it('06. runStartupMigrationsIfConfigured skips safely when migrator URL is unset or disabled (no DATABASE_URL fallback)', async () => {
    const noUrl = await runStartupMigrationsIfConfigured({
      env: { DATABASE_URL: 'postgresql://focus_app_service:pw@127.0.0.1:5432/vanta_test' },
    });
    assert.deepEqual(noUrl, {
      executed: false,
      reason: 'migrator_url_not_configured',
      applied: [],
      skipped: [],
    });

    const disabled = await runStartupMigrationsIfConfigured({
      env: {
        AUTO_RUN_MIGRATIONS: 'false',
        DATABASE_URL_MIGRATOR: 'postgresql://focus_migrate_service:pw@127.0.0.1:5432/vanta_test',
      },
    });
    assert.deepEqual(disabled, {
      executed: false,
      reason: 'disabled_by_env',
      applied: [],
      skipped: [],
    });
  });

  it('07. runStartupMigrationsIfConfigured applies 001–018 via scripts/db/migrate.mjs and releases pool cleanly', async () => {
    const committed = new Set<number>();
    let ended = false;
    let released = false;

    const result = await runStartupMigrationsIfConfigured({
      env: {
        DATABASE_URL_MIGRATOR: 'postgresql://focus_migrate_service:SecretPass!@127.0.0.1:5432/vanta_test',
      },
      migrationsDir: path.resolve(process.cwd(), 'migrations'),
      log: () => {},
      createPool: () => ({
        connect: async () => ({
          release: () => {
            released = true;
          },
          query: async (sql: string) => {
            const t = sql.trim();
            if (t.startsWith('SET statement_timeout') || t.startsWith('SET lock_timeout')) return { rows: [] };
            if (t.includes('AS session_unsafe_attrs')) {
              return {
                rows: [
                  {
                    session_user: 'focus_migrate_service',
                    current_user: 'focus_migrate_service',
                    session_unsafe_attrs: false,
                    migrator_unsafe_attrs: false,
                  },
                ],
              };
            }
            if (t.startsWith('SELECT pg_advisory_lock(')) return { rows: [{ pg_advisory_lock: '' }] };
            if (t.startsWith('SELECT pg_advisory_unlock(')) return { rows: [{ pg_advisory_unlock: true }] };
            if (t === 'SET ROLE focus_migrator;') return { rows: [] };
            if (t.includes('AS unsafe_attrs')) {
              return {
                rows: [
                  {
                    session_user: 'focus_migrate_service',
                    current_user: 'focus_migrator',
                    unsafe_attrs: false,
                  },
                ],
              };
            }
            if (t.includes("to_regclass('public.schema_migrations')")) {
              return { rows: [{ exists: committed.size > 0 }] };
            }
            if (t.startsWith('SELECT version FROM public.schema_migrations')) {
              return {
                rows: Array.from(committed)
                  .sort((a, b) => a - b)
                  .map((version) => ({ version })),
              };
            }
            const m = t.match(/-- Atomic PostgreSQL 16 Wrapper for (?:Unmodified Migration (\d{3})|(\d{3})_)/);
            if (m) {
              committed.add(Number.parseInt(m[1] ?? m[2]!, 10));
              return { rows: [] };
            }
            if (t.includes('FROM pg_policies')) return { rows: [] };
            throw new Error(`Unexpected SQL in bootstrap test: ${t.slice(0, 120)}`);
          },
        }),
        end: async () => {
          ended = true;
        },
      }),
    });

    assert.equal(result.executed, true);
    assert.deepEqual(
      result.applied,
      Array.from({ length: 18 }, (_, idx) => idx + 1)
    );
    assert.deepEqual(result.skipped, []);
    assert.equal(released, true);
    assert.equal(ended, true);
  });

  it('08. runStartupMigrationsIfConfigured redacts credentials in error messages', async () => {
    await assert.rejects(
      () =>
        runStartupMigrationsIfConfigured({
          env: {
            DATABASE_URL_MIGRATOR: 'postgresql://focus_migrate_service:TopSecret99@127.0.0.1:5432/vanta_test',
          },
          createPool: () => ({
            connect: async () => ({
              release: () => {},
              query: async () => {
                throw new Error(
                  'connection failed for postgresql://focus_migrate_service:TopSecret99@127.0.0.1:5432/vanta_test'
                );
              },
            }),
            end: async () => {},
          }),
        }),
      (err: Error) => {
        assert.ok(!err.message.includes('TopSecret99'), 'Password must be redacted');
        assert.ok(err.message.includes('***@'));
        return true;
      }
    );
  });

  it('09. runStartupMigrationsIfConfigured redacts credentials and closes pool when connect() fails', async () => {
    let ended = false;
    await assert.rejects(
      () =>
        runStartupMigrationsIfConfigured({
          env: {
            DATABASE_URL_MIGRATOR: 'postgresql://focus_migrate_service:ConnectSecret88@127.0.0.1:5432/vanta_test',
          },
          createPool: () => ({
            connect: async () => {
              throw new Error(
                'self-signed cert for postgresql://focus_migrate_service:ConnectSecret88@127.0.0.1:5432/vanta_test'
              );
            },
            end: async () => {
              ended = true;
            },
          }),
        }),
      (err: Error) => {
        assert.ok(!err.message.includes('ConnectSecret88'), 'Password must be redacted on connect failure');
        assert.ok(err.message.includes('***@'));
        return true;
      }
    );
    assert.equal(ended, true, 'Pool must close cleanly when connect() throws');
  });

  it('10. runStartupMigrationsIfConfigured fails closed in production when DATABASE_URL_MIGRATOR is missing', async () => {
    await assert.rejects(
      () =>
        runStartupMigrationsIfConfigured({
          env: {
            NODE_ENV: 'production',
            DATABASE_URL: 'postgresql://focus_app_service:pw@127.0.0.1:5432/vanta_prod',
          },
        }),
      /DATABASE_URL_MIGRATOR is required when NODE_ENV=production/
    );

    const explicitDisable = await runStartupMigrationsIfConfigured({
      env: {
        NODE_ENV: 'production',
        AUTO_RUN_MIGRATIONS: 'false',
        DATABASE_URL: 'postgresql://focus_app_service:pw@127.0.0.1:5432/vanta_prod',
      },
    });
    assert.deepEqual(explicitDisable, {
      executed: false,
      reason: 'disabled_by_env',
      applied: [],
      skipped: [],
    });
  });

  it('11. Migration 007 atomic wrapper hardens pre-existing focus_runtime_state with ENABLE/FORCE RLS and preserves data', async () => {
    const migrateMod = await import('../../../scripts/db/migrate.mjs');
    const plan = migrateMod.buildMigrationExecutionPlan(path.resolve(process.cwd(), 'migrations'));
    assert.equal(plan.length, 18, 'Expected all 18 contiguous migrations (001–018)');

    const m007 = plan.find((m: { version: number }) => m.version === 7);
    assert.ok(m007, 'Migration 007 must be present');
    assert.equal(m007.requires007LegacyStateRlsGuard, true);

    const sql: string = m007.executableSql;
    const guardIdx = sql.indexOf("IF to_regclass('public.focus_runtime_state') IS NOT NULL THEN");
    const postCheckIdx = sql.indexOf("tables missing ENABLE/FORCE ROW LEVEL SECURITY");
    assert.ok(guardIdx > 0, 'Pre-check guard for legacy focus_runtime_state must be present');
    assert.ok(postCheckIdx > guardIdx, 'Guard must execute BEFORE Migration 007 post-migration RLS assertion');

    const guardBlock = sql.slice(guardIdx, sql.indexOf('END $$;', guardIdx));
    assert.match(guardBlock, /ALTER TABLE public\.focus_runtime_state ENABLE ROW LEVEL SECURITY;/);
    assert.match(guardBlock, /ALTER TABLE public\.focus_runtime_state FORCE ROW LEVEL SECURITY;/);
    assert.match(
      guardBlock,
      /REVOKE ALL ON TABLE public\.focus_runtime_state FROM PUBLIC, focus_app_runtime, focus_webhook_runtime, focus_definer;/
    );
    assert.doesNotMatch(guardBlock, /\b(DROP|TRUNCATE|DELETE|UPDATE|INSERT)\b/i);
    assert.match(sql, /SET LOCAL ROLE focus_migrator;/);
    assert.match(sql, /pg_advisory_xact_lock/);
  });

  it('12. ping() verifies Migration 016–018 via pg_catalog when FORCE RLS filters schema_migrations to 0 rows, and fails closed if auth_get_runtime_policy is missing', async () => {
    const rlsFilteredPool: PostgresPoolLike = {
      connect: async () => {
        throw new Error('not used');
      },
      query: async (sql: string) => {
        if (sql.includes("to_regclass('public.schema_migrations')")) {
          return { rows: [{ has_public_usage: true, has_table: true }], rowCount: 1 } as never;
        }
        if (sql.includes('FROM public.schema_migrations')) {
          // Simulates non-focus_migrator role with SELECT privilege hitting FORCE RLS: 0 rows, no 42501
          return { rows: [], rowCount: 0 } as never;
        }
        if (sql.includes('auth_get_runtime_policy') && sql.includes('has_018')) {
          return {
            rows: [
              {
                current_role_name: 'focus_app_service',
                session_role_name: 'focus_app_service',
                is_app_runtime_member: true,
                has_app_runtime_usage: true,
                role_inherit: true,
                has_public_usage: true,
                has_ctx: true,
                has_016: true,
                ctx_exec: true,
                policy_exec: true,
                plans_exec: true,
                runtime_role_ctx_exec: true,
                runtime_role_policy_exec: true,
                runtime_role_plans_exec: true,
                load_exec: false,
                save_exec: false,
                has_017: true,
                has_018: true,
              },
            ],
            rowCount: 1,
          } as never;
        }
        throw new Error(`Unexpected SQL: ${sql}`);
      },
      end: async () => undefined,
    };

    const ctx = await PgRelationalContext.connect({
      connectionString: 'postgresql://render_owner:pw@127.0.0.1:5432/vanta_prod',
      pool: rlsFilteredPool,
    });
    const health = await ctx.ping();
    assert.equal(health.ok, true);
    assert.equal(health.migrationVersion, 18);
    assert.equal(health.jsonbRuntimeDecommissioned, true);

    const pre016Pool: PostgresPoolLike = {
      connect: async () => {
        throw new Error('not used');
      },
      query: async (sql: string) => {
        if (sql.includes("to_regclass('public.schema_migrations')")) {
          return { rows: [{ has_public_usage: true, has_table: true }], rowCount: 1 } as never;
        }
        if (sql.includes('FROM public.schema_migrations')) {
          return { rows: [], rowCount: 0 } as never;
        }
        if (sql.includes('auth_get_runtime_policy') && sql.includes('has_018')) {
          // Migration 007 auth_init_session_context exists, but Migration 016 auth_get_runtime_policy does NOT
          return {
            rows: [
              {
                has_ctx: true,
                has_016: false,
                load_exec: false,
                save_exec: false,
                has_017: false,
                has_018: false,
              },
            ],
            rowCount: 1,
          } as never;
        }
        throw new Error(`Unexpected SQL: ${sql}`);
      },
      end: async () => undefined,
    };

    const pre016Ctx = await PgRelationalContext.connect({
      connectionString: 'postgresql://render_owner:pw@127.0.0.1:5432/vanta_prod',
      pool: pre016Pool,
    });
    const pre016Health = await pre016Ctx.ping();
    assert.equal(pre016Health.ok, false);
    assert.equal(pre016Health.migrationVersion, 0);
    assert.equal(pre016Health.jsonbRuntimeDecommissioned, false);
  });

  it('13. Legacy createPostgresFocusDatabase refuses DML on focus_runtime_state once Migration 016+ is installed', async () => {
    const { createPostgresFocusDatabase } = await import('../pgPersistentStore.ts');
    const executed: string[] = [];
    const pool: PostgresPoolLike = {
      connect: async () => ({
        release: () => {},
        query: async (sql: string) => {
          executed.push(sql);
          if (sql.includes('has_016_relational')) {
            return {
              rows: [
                {
                  load_fn: 'public.runtime_app_state_load(text)',
                  save_fn: 'public.runtime_app_state_save(text,bigint,jsonb)',
                  has_016_relational: true,
                },
              ],
              rowCount: 1,
            } as never;
          }
          if (sql.includes('has_function_privilege')) {
            return { rows: [{ can_load: false, can_save: false }], rowCount: 1 } as never;
          }
          throw new Error(`Unexpected legacy focus_runtime_state SQL: ${sql}`);
        },
      }),
      query: async () => ({ rows: [], rowCount: 0 } as never),
      end: async () => undefined,
    };

    await assert.rejects(
      () =>
        createPostgresFocusDatabase({
          connectionString: 'postgresql://render_owner:pw@127.0.0.1:5432/vanta_prod',
          poolFactory: () => pool,
          createInitialState: () => ({ ok: true }),
        }),
      /decommissioned by Migration 016\+/
    );
    assert.equal(
      executed.some((q) => /\b(CREATE TABLE|INSERT INTO|UPDATE)\b[\s\S]*focus_runtime_state/i.test(q)),
      false,
      'Must never attempt CREATE/INSERT/UPDATE on deprecated focus_runtime_state after Migration 016'
    );
  });

  it('14. mapPgErrorToApi logs sanitized internal PG diagnostics (sqlState, target, stack) on 42501 without leaking credentials', async () => {
    const { mapPgErrorToApi } = await import('../pg/pgContext.ts');
    const captured: string[] = [];
    const origError = console.error;
    console.error = (...args: unknown[]) => {
      captured.push(args.map((a) => String(a)).join(' '));
    };
    try {
      const pgErr = Object.assign(
        new Error('permission denied for function auth_get_runtime_policy via postgresql://focus_app_service:SuperSecret123@db.internal:5432/vanta'),
        {
          code: '42501',
          schema: 'public',
          table: 'platform_plans',
          constraint: 'platform_plans_read_all',
          routine: 'aclcheck_error',
        }
      );
      const mapped = mapPgErrorToApi(pgErr, {
        operation: 'withPublicTx',
        sqlTarget: 'SELECT public.auth_get_runtime_policy()',
      });
      assert.equal(mapped.message, 'Permission denied by database security policy.');
      assert.equal(captured.length, 1);
      const parsed = JSON.parse(captured[0]) as Record<string, unknown>;
      assert.equal(parsed.event, 'pg_error_diagnostic');
      assert.equal(parsed.sqlState, '42501');
      assert.equal(parsed.operation, 'withPublicTx');
      assert.equal(parsed.sqlTarget, 'SELECT public.auth_get_runtime_policy()');
      assert.equal(parsed.routine, 'aclcheck_error');
      assert.equal(parsed.schema, 'public');
      assert.ok(typeof parsed.stack === 'string' && parsed.stack.length > 0);
      assert.equal(captured[0].includes('SuperSecret123'), false, 'Credentials must be redacted from logs');
    } finally {
      console.error = origError;
    }
  });

  it('15. ping() fails closed with explicit role error when DATABASE_URL is not a member of focus_app_runtime or lacks RPC EXECUTE', async () => {
    const wrongRolePool: PostgresPoolLike = {
      connect: async () => {
        throw new Error('not used');
      },
      query: async (sql: string) => {
        if (sql.includes("to_regclass('public.schema_migrations')")) {
          return { rows: [{ has_public_usage: true, has_table: true }], rowCount: 1 } as never;
        }
        if (sql.includes('FROM public.schema_migrations')) {
          return { rows: [], rowCount: 0 } as never;
        }
        if (sql.includes('auth_get_runtime_policy') && sql.includes('has_018')) {
          return {
            rows: [
              {
                current_role_name: 'vanta_db_owner',
                session_role_name: 'vanta_db_owner',
                is_app_runtime_member: false,
                has_app_runtime_usage: false,
                role_inherit: true,
                has_public_usage: true,
                has_ctx: true,
                has_016: true,
                ctx_exec: false,
                policy_exec: false,
                plans_exec: false,
                runtime_role_ctx_exec: true,
                runtime_role_policy_exec: true,
                runtime_role_plans_exec: true,
                load_exec: false,
                save_exec: false,
                has_017: true,
                has_018: true,
              },
            ],
            rowCount: 1,
          } as never;
        }
        throw new Error(`Unexpected SQL: ${sql}`);
      },
      end: async () => undefined,
    };

    const ctx = await PgRelationalContext.connect({
      connectionString: 'postgresql://vanta_db_owner:pw@127.0.0.1:5432/vanta_prod',
      pool: wrongRolePool,
    });
    const health = await ctx.ping();
    assert.equal(health.ok, false);
    assert.match(health.error ?? '', /vanta_db_owner/);
    assert.match(health.error ?? '', /focus_app_service/);
    assert.match(health.error ?? '', /auth_get_runtime_policy/);
    assert.match(health.error ?? '', /public_get_bootstrap_plans/);
  });

  it('16. createRelationalPostgresFocusDatabase loads public baseline sequentially via audited RPCs and never touches focus_runtime_state or platform_plans directly', async () => {
    const { createRelationalPostgresFocusDatabase } = await import('../pg/pgRelationalFocusStore.ts');
    const queries: string[] = [];
    let activeQueries = 0;
    let maxConcurrentQueries = 0;

    const pool: PostgresPoolLike = {
      connect: async () => ({
        release: () => {},
        query: async (sql: string) => {
          queries.push(sql);
          activeQueries += 1;
          maxConcurrentQueries = Math.max(maxConcurrentQueries, activeQueries);
          try {
            await new Promise((r) => setTimeout(r, 2));
            if (sql.includes('auth_get_runtime_policy')) {
              return { rows: [{ setup_required: false, trial_enabled: true }], rowCount: 1 } as never;
            }
            if (sql.includes('public_get_bootstrap_plans')) {
              return {
                rows: [
                  {
                    tier: 'starter',
                    name: 'Starter',
                    monthly_price_usd: 199,
                    annual_price_usd: 2149,
                    included_seats: 25,
                    max_teams: 3,
                    allows_additional_seats: false,
                    per_extra_seat_usd: 0,
                    features: [],
                    highlights: [],
                    active: true,
                  },
                ],
                rowCount: 1,
              } as never;
            }
            if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
              return { rows: [], rowCount: 0 } as never;
            }
            throw new Error(`Unexpected baseline query: ${sql}`);
          } finally {
            activeQueries -= 1;
          }
        },
      }),
      query: async (sql: string) => {
        if (sql.includes("to_regclass('public.schema_migrations')")) {
          return { rows: [{ has_public_usage: true, has_table: true }], rowCount: 1 } as never;
        }
        if (sql.includes('FROM public.schema_migrations')) {
          throw makePgError('permission denied for table schema_migrations', '42501');
        }
        if (sql.includes('auth_get_runtime_policy') && sql.includes('has_018')) {
          return {
            rows: [
              {
                current_role_name: 'focus_app_service',
                session_role_name: 'focus_app_service',
                is_app_runtime_member: true,
                has_app_runtime_usage: true,
                role_inherit: true,
                has_public_usage: true,
                has_ctx: true,
                has_016: true,
                ctx_exec: true,
                policy_exec: true,
                plans_exec: true,
                runtime_role_ctx_exec: true,
                runtime_role_policy_exec: true,
                runtime_role_plans_exec: true,
                load_exec: false,
                save_exec: false,
                has_017: true,
                has_018: true,
              },
            ],
            rowCount: 1,
          } as never;
        }
        throw new Error(`Unexpected pool query: ${sql}`);
      },
      end: async () => undefined,
    };

    const store = await createRelationalPostgresFocusDatabase({
      connectionString: 'postgresql://focus_app_service:pw@127.0.0.1:5432/vanta_prod',
      pool,
      requireDecommissionedJsonb: true,
    });
    assert.equal(store.mode, 'relational');
    assert.equal(maxConcurrentQueries, 1, 'Transaction queries must execute sequentially on a single pg client');
    assert.equal(
      queries.some((q) => /FROM\s+public\.platform_plans/i.test(q)),
      false,
      'Public baseline should use public_get_bootstrap_plans() instead of direct platform_plans SELECT'
    );
    assert.equal(
      queries.some((q) => /focus_runtime_state/i.test(q)),
      false,
      'Relational store must never touch legacy focus_runtime_state'
    );
    await store.close();
  });

  it('17. Legacy createPostgresFocusDatabase fails closed on Migration 016+ even if canExecRpc were true', async () => {
    const { createPostgresFocusDatabase } = await import('../pgPersistentStore.ts');
    const executed: string[] = [];
    const pool: PostgresPoolLike = {
      connect: async () => ({
        release: () => {},
        query: async (sql: string) => {
          executed.push(sql);
          if (sql.includes('has_016_relational')) {
            return {
              rows: [
                {
                  load_fn: 'public.runtime_app_state_load(text)',
                  save_fn: 'public.runtime_app_state_save(text,bigint,jsonb)',
                  has_016_relational: true,
                },
              ],
              rowCount: 1,
            } as never;
          }
          throw new Error(`Should never call legacy RPC or focus_runtime_state SQL: ${sql}`);
        },
      }),
      query: async () => ({ rows: [], rowCount: 0 } as never),
      end: async () => undefined,
    };

    await assert.rejects(
      () =>
        createPostgresFocusDatabase({
          connectionString: 'postgresql://focus_app_service:pw@127.0.0.1:5432/vanta_prod',
          poolFactory: () => pool,
          createInitialState: () => ({ ok: true }),
        }),
      /decommissioned by Migration 016\+/
    );
    assert.equal(executed.length, 1, 'Must stop immediately after detecting Migration 016+');
  });

  it('18. ping() distinguishes PG 16–18 ADMIN-only MEMBER=true/USAGE=false owner role, NOINHERIT focus_app_service, and missing focus_app_runtime ACLs', async () => {
    const makePool = (row: Record<string, unknown>): PostgresPoolLike => ({
      connect: async () => {
        throw new Error('not used');
      },
      query: async (sql: string) => {
        if (sql.includes("to_regclass('public.schema_migrations')")) {
          return { rows: [{ has_public_usage: true, has_table: true }], rowCount: 1 } as never;
        }
        if (sql.includes('FROM public.schema_migrations')) {
          return { rows: [], rowCount: 0 } as never;
        }
        if (sql.includes('has_app_runtime_usage') && sql.includes('runtime_role_plans_exec')) {
          return { rows: [row], rowCount: 1 } as never;
        }
        throw new Error(`Unexpected SQL: ${sql}`);
      },
      end: async () => undefined,
    });

    // 18a: Render PG 18 CREATEROLE owner (MEMBER=true via ADMIN OPTION, USAGE=false)
    const ownerCtx = await PgRelationalContext.connect({
      connectionString: 'postgresql://vanta_db_owner:pw@127.0.0.1:5432/vanta_prod',
      pool: makePool({
        current_role_name: 'vanta_db_owner',
        session_role_name: 'vanta_db_owner',
        is_app_runtime_member: true,
        has_app_runtime_usage: false,
        role_inherit: true,
        has_public_usage: true,
        has_ctx: true,
        has_016: true,
        ctx_exec: false,
        policy_exec: false,
        plans_exec: false,
        runtime_role_ctx_exec: true,
        runtime_role_policy_exec: true,
        runtime_role_plans_exec: true,
        load_exec: false,
        save_exec: false,
        has_017: true,
        has_018: true,
      }),
    });
    const ownerHealth = await ownerCtx.ping();
    assert.equal(ownerHealth.ok, false);
    assert.match(ownerHealth.error ?? '', /current_user="vanta_db_owner"/);
    assert.match(ownerHealth.error ?? '', /MEMBER:true, USAGE:false/);
    assert.match(ownerHealth.error ?? '', /instead of "focus_app_service"/);
    assert.match(ownerHealth.error ?? '', /focus_app_runtime holds all 3 EXECUTE grants/);

    // 18b: focus_app_service missing INHERIT/USAGE membership
    const noInheritCtx = await PgRelationalContext.connect({
      connectionString: 'postgresql://focus_app_service:pw@127.0.0.1:5432/vanta_prod',
      pool: makePool({
        current_role_name: 'focus_app_service',
        session_role_name: 'focus_app_service',
        is_app_runtime_member: true,
        has_app_runtime_usage: false,
        role_inherit: false,
        has_public_usage: true,
        has_ctx: true,
        has_016: true,
        ctx_exec: false,
        policy_exec: false,
        plans_exec: false,
        runtime_role_ctx_exec: true,
        runtime_role_policy_exec: true,
        runtime_role_plans_exec: true,
        load_exec: false,
        save_exec: false,
        has_017: true,
        has_018: true,
      }),
    });
    const noInheritHealth = await noInheritCtx.ping();
    assert.equal(noInheritHealth.ok, false);
    assert.match(noInheritHealth.error ?? '', /current_user="focus_app_service"/);
    assert.match(noInheritHealth.error ?? '', /rolinherit=false/);
    assert.match(noInheritHealth.error ?? '', /bootstrap_roles\.sql/);

    // 18c: focus_app_runtime itself missing EXECUTE grants
    const missingAclCtx = await PgRelationalContext.connect({
      connectionString: 'postgresql://focus_app_service:pw@127.0.0.1:5432/vanta_prod',
      pool: makePool({
        current_role_name: 'focus_app_service',
        session_role_name: 'focus_app_service',
        is_app_runtime_member: true,
        has_app_runtime_usage: true,
        role_inherit: true,
        has_public_usage: true,
        has_ctx: true,
        has_016: true,
        ctx_exec: false,
        policy_exec: false,
        plans_exec: false,
        runtime_role_ctx_exec: false,
        runtime_role_policy_exec: false,
        runtime_role_plans_exec: false,
        load_exec: false,
        save_exec: false,
        has_017: true,
        has_018: true,
      }),
    });
    const missingAclHealth = await missingAclCtx.ping();
    assert.equal(missingAclHealth.ok, false);
    assert.match(missingAclHealth.error ?? '', /focus_app_runtime itself is missing EXECUTE/);
  });

  it('19. createFocusAppWithStore initializes cleanly with a relational PostgreSQL store even when ROOT_PLATFORM_OWNER_PASSWORD is set and public baseline has zero tenant rows', async () => {
    const cryptoMod = await import('node:crypto');
    const { createRelationalPostgresFocusDatabase } = await import('../pg/pgRelationalFocusStore.ts');
    const { createFocusAppWithStore } = await import('../../../server.ts');

    const prevNodeEnv = process.env.NODE_ENV;
    const prevSecret = process.env.AUTH_SESSION_SECRET;
    const prevRootPw = process.env.ROOT_PLATFORM_OWNER_PASSWORD;
    process.env.NODE_ENV = 'production';
    process.env.AUTH_SESSION_SECRET = cryptoMod.randomBytes(32).toString('hex');
    process.env.ROOT_PLATFORM_OWNER_PASSWORD = 'StrongTestPassword!9876';

    const pool: PostgresPoolLike = {
      connect: async () => ({
        release: () => {},
        query: async (sql: string) => {
          if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
            return { rows: [], rowCount: 0 } as never;
          }
          if (sql.includes('auth_get_runtime_policy')) {
            return { rows: [{ setup_required: false, trial_enabled: true }], rowCount: 1 } as never;
          }
          if (sql.includes('public_get_bootstrap_plans')) {
            return { rows: [], rowCount: 0 } as never;
          }
          throw new Error(`Unexpected baseline query: ${sql}`);
        },
      }),
      query: async (sql: string) => {
        if (sql.includes("to_regclass('public.schema_migrations')")) {
          return { rows: [{ has_public_usage: true, has_table: true }], rowCount: 1 } as never;
        }
        if (sql.includes('FROM public.schema_migrations')) {
          throw makePgError('permission denied for table schema_migrations', '42501');
        }
        if (sql.includes('has_app_runtime_usage') && sql.includes('runtime_role_plans_exec')) {
          return {
            rows: [
              {
                current_role_name: 'focus_app_service',
                session_role_name: 'focus_app_service',
                is_app_runtime_member: true,
                has_app_runtime_usage: true,
                role_inherit: true,
                has_public_usage: true,
                has_ctx: true,
                has_016: true,
                ctx_exec: true,
                policy_exec: true,
                plans_exec: true,
                runtime_role_ctx_exec: true,
                runtime_role_policy_exec: true,
                runtime_role_plans_exec: true,
                load_exec: false,
                save_exec: false,
                has_017: true,
                has_018: true,
              },
            ],
            rowCount: 1,
          } as never;
        }
        throw new Error(`Unexpected pool query: ${sql}`);
      },
      end: async () => undefined,
    };

    const store = await createRelationalPostgresFocusDatabase({
      connectionString: 'postgresql://focus_app_service:pw@127.0.0.1:5432/vanta_prod',
      pool,
      requireDecommissionedJsonb: true,
    });

    try {
      const app = createFocusAppWithStore(store);
      const server = app.listen(0, '127.0.0.1');
      await new Promise<void>((resolve, reject) => {
        server.once('listening', () => resolve());
        server.once('error', reject);
      });
      try {
        const addr = server.address();
        assert.ok(addr && typeof addr === 'object');
        const readyRes = await fetch(`http://127.0.0.1:${addr.port}/api/health/ready`);
        assert.equal(readyRes.status, 200);
        const healthRes = await fetch(`http://127.0.0.1:${addr.port}/api/health`);
        assert.equal(healthRes.status, 200);
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    } finally {
      await store.close();
      if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevNodeEnv;
      if (prevSecret === undefined) delete process.env.AUTH_SESSION_SECRET;
      else process.env.AUTH_SESSION_SECRET = prevSecret;
      if (prevRootPw === undefined) delete process.env.ROOT_PLATFORM_OWNER_PASSWORD;
      else process.env.ROOT_PLATFORM_OWNER_PASSWORD = prevRootPw;
    }
  });

  it('20. Direct FocusBackendService(relationalStore) skips startup migrations, while unauthenticated store.update()/transact() still fail closed with RELATIONAL_SESSION_CONTEXT_REQUIRED', async () => {
    const { createRelationalPostgresFocusDatabase } = await import('../pg/pgRelationalFocusStore.ts');
    const { FocusBackendService } = await import('../focusBackend.ts');

    const prevRootPw = process.env.ROOT_PLATFORM_OWNER_PASSWORD;
    process.env.ROOT_PLATFORM_OWNER_PASSWORD = 'StrongTestPassword!9876';

    const pool: PostgresPoolLike = {
      connect: async () => ({
        release: () => {},
        query: async (sql: string) => {
          if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
            return { rows: [], rowCount: 0 } as never;
          }
          if (sql.includes('auth_get_runtime_policy')) {
            return { rows: [{ setup_required: false, trial_enabled: true }], rowCount: 1 } as never;
          }
          if (sql.includes('public_get_bootstrap_plans')) {
            return { rows: [], rowCount: 0 } as never;
          }
          throw new Error(`Unexpected baseline query: ${sql}`);
        },
      }),
      query: async (sql: string) => {
        if (sql.includes("to_regclass('public.schema_migrations')")) {
          return { rows: [{ has_public_usage: true, has_table: true }], rowCount: 1 } as never;
        }
        if (sql.includes('FROM public.schema_migrations')) {
          throw makePgError('permission denied for table schema_migrations', '42501');
        }
        if (sql.includes('has_app_runtime_usage') && sql.includes('runtime_role_plans_exec')) {
          return {
            rows: [
              {
                current_role_name: 'focus_app_service',
                session_role_name: 'focus_app_service',
                is_app_runtime_member: true,
                has_app_runtime_usage: true,
                role_inherit: true,
                has_public_usage: true,
                has_ctx: true,
                has_016: true,
                ctx_exec: true,
                policy_exec: true,
                plans_exec: true,
                runtime_role_ctx_exec: true,
                runtime_role_policy_exec: true,
                runtime_role_plans_exec: true,
                load_exec: false,
                save_exec: false,
                has_017: true,
                has_018: true,
              },
            ],
            rowCount: 1,
          } as never;
        }
        throw new Error(`Unexpected pool query: ${sql}`);
      },
      end: async () => undefined,
    };

    const store = await createRelationalPostgresFocusDatabase({
      connectionString: 'postgresql://focus_app_service:pw@127.0.0.1:5432/vanta_prod',
      pool,
      requireDecommissionedJsonb: true,
    });

    try {
      // Constructing without passing ephemeralRelationalMode must NOT run legacy JSON mutations
      const service = new FocusBackendService(store);
      assert.ok(service);

      // Unauthenticated mutations MUST still fail closed outside a session context
      assert.throws(
        () => store.update((draft) => draft.organizations.length),
        (err: unknown) =>
          err instanceof Error &&
          (err as { code?: string }).code === 'RELATIONAL_SESSION_CONTEXT_REQUIRED'
      );
      await assert.rejects(
        () => store.transact(async (draft) => draft.organizations.length),
        (err: unknown) =>
          err instanceof Error &&
          (err as { code?: string }).code === 'RELATIONAL_SESSION_CONTEXT_REQUIRED'
      );
      // Even inside runWithRequestContext, without hydrateRequestSession mutations must fail closed
      assert.throws(
        () =>
          store.runWithRequestContext(() =>
            store.update((draft) => draft.organizations.length)
          ),
        (err: unknown) =>
          err instanceof Error &&
          (err as { code?: string }).code === 'RELATIONAL_SESSION_CONTEXT_REQUIRED'
      );
    } finally {
      await store.close();
      if (prevRootPw === undefined) delete process.env.ROOT_PLATFORM_OWNER_PASSWORD;
      else process.env.ROOT_PLATFORM_OWNER_PASSWORD = prevRootPw;
    }
  });

  it('21. Relational store permits update() only after hydrateRequestSession establishes auth_init_session_context, and isolates state from outside reads', async () => {
    const { createRelationalPostgresFocusDatabase } = await import('../pg/pgRelationalFocusStore.ts');
    const seenSessionCalls: string[] = [];
    const rawToken = 'tok_rls_session_test_1234567890abcdef';

    const pool: PostgresPoolLike = {
      connect: async () => ({
        release: () => {},
        query: async (sql: string) => {
          if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
            return { rows: [], rowCount: 0 } as never;
          }
          if (sql.includes('auth_init_session_context')) {
            seenSessionCalls.push(sql);
            return {
              rows: [
                {
                  user_id: 'usr-platform-root-test',
                  organization_id: 'org-platform-root',
                  role: 'platform:platform_admin',
                  domain: 'platform',
                  step_up_verified_until: null,
                },
              ],
              rowCount: 1,
            } as never;
          }
          if (sql.includes('auth_get_runtime_policy')) {
            return { rows: [{ setup_required: false, trial_enabled: true }], rowCount: 1 } as never;
          }
          if (sql.includes('public_get_bootstrap_plans')) {
            return { rows: [], rowCount: 0 } as never;
          }
          // Return empty rows for remaining read-only hydration queries in platform owner scope
          return { rows: [], rowCount: 0 } as never;
        },
      }),
      query: async (sql: string) => {
        if (sql.includes("to_regclass('public.schema_migrations')")) {
          return { rows: [{ has_public_usage: true, has_table: true }], rowCount: 1 } as never;
        }
        if (sql.includes('FROM public.schema_migrations')) {
          throw makePgError('permission denied for table schema_migrations', '42501');
        }
        if (sql.includes('has_app_runtime_usage') && sql.includes('runtime_role_plans_exec')) {
          return {
            rows: [
              {
                current_role_name: 'focus_app_service',
                session_role_name: 'focus_app_service',
                is_app_runtime_member: true,
                has_app_runtime_usage: true,
                role_inherit: true,
                has_public_usage: true,
                has_ctx: true,
                has_016: true,
                ctx_exec: true,
                policy_exec: true,
                plans_exec: true,
                runtime_role_ctx_exec: true,
                runtime_role_policy_exec: true,
                runtime_role_plans_exec: true,
                load_exec: false,
                save_exec: false,
                has_017: true,
                has_018: true,
              },
            ],
            rowCount: 1,
          } as never;
        }
        return { rows: [], rowCount: 0 } as never;
      },
      end: async () => undefined,
    };

    const store = await createRelationalPostgresFocusDatabase({
      connectionString: 'postgresql://focus_app_service:pw@127.0.0.1:5432/vanta_prod',
      pool,
      requireDecommissionedJsonb: true,
    });

    try {
      await store.runWithRequestContext(async () => {
        const sCtx = await store.hydrateRequestSession(rawToken);
        assert.equal(sCtx.userId, 'usr-platform-root-test');
        assert.equal(sCtx.role, 'platform:platform_admin');
        store.update((draft) => {
          draft.notifications.push({
            id: 'notif-rls-isolated',
            organizationId: 'org-platform-root',
            userId: 'usr-platform-root-test',
            title: 'Isolated',
            message: 'Scoped to request context',
            type: 'system',
            read: false,
            createdAt: new Date().toISOString(),
          } as never);
        });
        assert.equal(store.read().notifications.length, 1);
      });
      assert.ok(seenSessionCalls.length >= 1, 'hydrateRequestSession must invoke auth_init_session_context');
      assert.equal(
        store.read().notifications.length,
        0,
        'Public baseline outside the request context must remain isolated'
      );
    } finally {
      await store.close();
    }
  });
});
