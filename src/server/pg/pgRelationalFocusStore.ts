import { AsyncLocalStorage } from 'node:async_hooks';
import { ApiHttpError } from '../focusBackend.ts';
import type { PersistentStateStore } from '../persistentStore.ts';
import type { FocusDatabaseSchema } from '../types.ts';
import { PgAuthRepository } from './pgAuthRepository.ts';
import type { EmailDispatcherFn } from './pgRelationalStoreSync.ts';
import type { PostgresPoolLike } from '../pgPersistentStore.ts';
import {
  PgRelationalContext,
  type DbSessionContext,
  type PgPingResult,
} from './pgContext.ts';
import { rowToPlatformPlan } from './pgMappers.ts';
import {
  emptyFocusDb,
  flushTenantDelta,
  hydratePlatformOwnerDb,
  hydrateTenantDb,
  policyRowToPlatformSettings,
} from './pgRelationalStoreSync.ts';
import { PgWorkspaceRepository } from './pgWorkspaceRepository.ts';

interface RelationalRequestScope {
  rawToken?: string;
  sessionCtx?: DbSessionContext;
  state?: FocusDatabaseSchema;
  beforeSnapshot?: FocusDatabaseSchema;
  dirty: boolean;
  isPlatformOwner?: boolean;
}

export interface RelationalPostgresFocusDatabase
  extends PersistentStateStore<FocusDatabaseSchema> {
  readonly engine: 'postgresql';
  readonly mode: 'relational';
  readonly jsonbRuntimeDecommissioned: boolean;
  getContext(): PgRelationalContext;
  getAuthRepository(): PgAuthRepository;
  getWorkspaceRepository(): PgWorkspaceRepository;
  ping(): Promise<PgPingResult>;
  flush(): Promise<void>;
  hasPendingWrites(): boolean;
  hasRequestPendingWrites(): boolean;
  flushRequestWrites(): Promise<void>;
  runWithRequestContext<T>(fn: () => T): T;
  hydrateRequestSession(rawToken: string): Promise<DbSessionContext>;
  getRequestSession(): DbSessionContext | undefined;
  refreshPublicBaseline(): Promise<void>;
  close(): Promise<void>;
}

export interface RelationalPostgresFocusDatabaseOptions {
  connectionString?: string;
  pool?: PostgresPoolLike;
  emailDispatcher?: EmailDispatcherFn;
  /**
   * Optional explicit override when an existing PgRelationalContext is already open
   * (used by tests or custom hosting wrappers).
   */
  context?: PgRelationalContext;
  /**
   * Require Migration >= 016 and decommissioned JSONB runtime during startup.
   * Defaults to true in production.
   */
  requireDecommissionedJsonb?: boolean;
}

export async function createRelationalPostgresFocusDatabase(
  options: RelationalPostgresFocusDatabaseOptions
): Promise<RelationalPostgresFocusDatabase> {
  if (!options.context && !options.connectionString) {
    throw new Error('PostgreSQL relational store requires either `context` or `connectionString`.');
  }
  const ctx =
    options.context ??
    (await PgRelationalContext.connect({
      connectionString: options.connectionString!,
      pool: options.pool,
    }));

  const health = await ctx.ping();
  const requireDecommissioned =
    options.requireDecommissionedJsonb ?? process.env.NODE_ENV === 'production';

  if (!health.ok && requireDecommissioned) {
    if (!options.context) {
      await ctx.close().catch(() => {});
    }
    throw new Error(
      health.error ??
        `PostgreSQL relational migration 016+ required (detected version=${health.migrationVersion}, jsonbRuntimeDecommissioned=${health.jsonbRuntimeDecommissioned}).`
    );
  }

  const authRepo = new PgAuthRepository(ctx, {
    emailDispatcher: options.emailDispatcher,
  });
  const workspaceRepo = new PgWorkspaceRepository(ctx, {
    emailDispatcher: options.emailDispatcher,
  });
  const requestAls = new AsyncLocalStorage<RelationalRequestScope>();

  let revision = Math.max(1, health.migrationVersion || 1);
  let jsonbRuntimeDecommissioned = health.jsonbRuntimeDecommissioned;

  // Safe public-only baseline (runtime policy + plan catalog — ZERO tenant rows)
  let publicBaseline: FocusDatabaseSchema = emptyFocusDb(policyRowToPlatformSettings());

  const refreshPublicBaseline = async (): Promise<void> => {
    await ctx.withPublicTx(async (client) => {
      const [policyRes, plansRes] = await Promise.all([
        client.query('SELECT * FROM public.auth_get_runtime_policy()'),
        client.query('SELECT * FROM public.platform_plans ORDER BY monthly_price_usd ASC'),
      ]);
      const next = emptyFocusDb(policyRowToPlatformSettings(policyRes.rows[0]));
      next.platformPlans = plansRes.rows.map(rowToPlatformPlan);
      publicBaseline = next;
    });
  };

  await refreshPublicBaseline().catch((err) => {
    if (requireDecommissioned) {
      throw err;
    }
  });

  const getActiveScope = (): RelationalRequestScope | undefined => requestAls.getStore();

  const read = (): FocusDatabaseSchema => {
    const scope = getActiveScope();
    if (scope?.state) {
      return scope.state;
    }
    return publicBaseline;
  };

  const update = <TResult>(mutator: (draft: FocusDatabaseSchema) => TResult): TResult => {
    const scope = getActiveScope();
    if (!scope?.state) {
      throw new ApiHttpError(
        503,
        'RELATIONAL_SESSION_CONTEXT_REQUIRED',
        'Relational PostgreSQL mutation requires an active RLS-scoped session context.'
      );
    }
    const result = mutator(scope.state);
    scope.dirty = true;
    revision += 1;
    return result;
  };

  const transact = async <TResult>(
    mutator: (draft: FocusDatabaseSchema) => TResult | Promise<TResult>
  ): Promise<TResult> => {
    const scope = getActiveScope();
    if (!scope?.state) {
      throw new ApiHttpError(
        503,
        'RELATIONAL_SESSION_CONTEXT_REQUIRED',
        'Relational PostgreSQL transaction requires an active RLS-scoped session context.'
      );
    }
    const result = await mutator(scope.state);
    scope.dirty = true;
    revision += 1;
    return result;
  };

  const hydrateRequestSession = async (rawToken: string): Promise<DbSessionContext> => {
    const scope = getActiveScope();
    const { sessionCtx, state } = await ctx.withSessionTx(rawToken, async (client, sCtx) => {
      const isPlatformOwner = sCtx.role === 'platform:platform_admin';
      const hydrated = isPlatformOwner
        ? await hydratePlatformOwnerDb(client, sCtx, {
            includeAuditLogs: true,
            includeViolations: true,
          })
        : await hydrateTenantDb(client, sCtx.organizationId, {
            sessionCtx: sCtx,
            includeAuditLogs: true,
            includeBonus: true,
          });
      return { sessionCtx: sCtx, state: hydrated };
    });

    if (scope) {
      scope.rawToken = rawToken;
      scope.sessionCtx = sessionCtx;
      scope.state = state;
      scope.beforeSnapshot = structuredClone(state);
      scope.dirty = false;
      scope.isPlatformOwner = sessionCtx.role === 'platform:platform_admin';
    }
    return sessionCtx;
  };

  const flushRequestWrites = async (): Promise<void> => {
    const scope = getActiveScope();
    if (!scope || !scope.dirty || !scope.rawToken || !scope.state || !scope.beforeSnapshot) {
      return;
    }

    if (scope.isPlatformOwner) {
      // Platform Owner writes use dedicated SECURITY DEFINER RPCs (platform_update_settings,
      // platform_create_organization_atomic, platform_manage_business_invite, etc.) rather
      // than direct tenant table writes, preserving the strict RLS privacy boundary.
      scope.dirty = false;
      return;
    }

    const beforeSnap = scope.beforeSnapshot;
    const afterSnap = scope.state;
    const token = scope.rawToken;

    await ctx.withSessionTx(token, async (client) => {
      await flushTenantDelta(client, beforeSnap, afterSnap);
    });

    scope.beforeSnapshot = structuredClone(afterSnap);
    scope.dirty = false;
  };

  const store: RelationalPostgresFocusDatabase = {
    engine: 'postgresql',
    mode: 'relational',
    get jsonbRuntimeDecommissioned() {
      return jsonbRuntimeDecommissioned;
    },
    read,
    update,
    transact,
    getRevision: () => revision,
    getFilePath: () => 'postgresql://relational',
    createBackup: () => {
      throw new ApiHttpError(
        400,
        'RELATIONAL_LOCAL_BACKUP_UNSUPPORTED',
        'Local JSON snapshot backups are disabled in relational PostgreSQL mode; use managed PostgreSQL backups.'
      );
    },
    verifyBackup: () => ({
      valid: false,
      error: 'Local JSON snapshot verification is disabled in relational PostgreSQL mode.',
    }),
    listBackups: () => [],
    getContext: () => ctx,
    getAuthRepository: () => authRepo,
    getWorkspaceRepository: () => workspaceRepo,
    ping: async () => {
      const result = await ctx.ping();
      jsonbRuntimeDecommissioned = result.jsonbRuntimeDecommissioned;
      return result;
    },
    flush: async () => {
      await flushRequestWrites();
    },
    hasPendingWrites: () => Boolean(getActiveScope()?.dirty),
    hasRequestPendingWrites: () => Boolean(getActiveScope()?.dirty),
    flushRequestWrites,
    runWithRequestContext: <T>(fn: () => T): T =>
      requestAls.run({ dirty: false }, fn),
    hydrateRequestSession,
    getRequestSession: () => getActiveScope()?.sessionCtx,
    refreshPublicBaseline,
    close: async () => {
      await ctx.close();
    },
  };

  return store;
}
