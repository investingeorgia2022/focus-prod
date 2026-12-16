import type { DbSessionContext, PgRelationalContext } from './pgContext.ts';
import {
  executeWithTenantDomain,
  hydratePlatformOwnerDb,
  createEphemeralRelationalStore,
  type EmailDispatcherFn,
} from './pgRelationalStoreSync.ts';
import { FocusBackendService } from '../focusBackend.ts';

export class PgWorkspaceRepository {
  private readonly ctx: PgRelationalContext;
  private readonly emailDispatcher?: EmailDispatcherFn;

  constructor(ctx: PgRelationalContext, options?: { emailDispatcher?: EmailDispatcherFn }) {
    this.ctx = ctx;
    this.emailDispatcher = options?.emailDispatcher;
  }

  async getWorkspaceForUser(
    rawToken: string,
    actorId: string,
    requestedOrgId?: string,
    options?: { allowBillingRecovery?: boolean }
  ) {
    return this.ctx.withSessionTx(rawToken, async (client, sessionCtx) => {
      if (sessionCtx.role === 'platform:platform_admin') {
        const db = await hydratePlatformOwnerDb(client, sessionCtx);
        const service = new FocusBackendService(createEphemeralRelationalStore(db), {
          emailDispatcher: this.emailDispatcher,
          ephemeralRelationalMode: true,
        });
        return service.getWorkspaceForUser(actorId, requestedOrgId, options);
      }

      return executeWithTenantDomain(
        client,
        sessionCtx,
        {
          targetOrgId: requestedOrgId,
          readonly: true,
          emailDispatcher: this.emailDispatcher,
        },
        (service) => service.getWorkspaceForUser(actorId, requestedOrgId, options)
      );
    });
  }

  async updateProfilePreferences(
    rawToken: string,
    userId: string,
    patch: Parameters<FocusBackendService['updateProfilePreferences']>[1]
  ) {
    return this.ctx.withSessionTx(rawToken, (client, sessionCtx) => {
      if (sessionCtx.role === 'platform:platform_admin') {
        return (async () => {
          const db = await hydratePlatformOwnerDb(client, sessionCtx);
          const service = new FocusBackendService(createEphemeralRelationalStore(db), {
            emailDispatcher: this.emailDispatcher,
            ephemeralRelationalMode: true,
          });
          const res = await service.updateProfilePreferences(userId, patch);
          const updated = service.getUserById(userId);
          if (updated) {
            await client.query(
              `UPDATE public.users
               SET display_name = $2, preferences = $3::jsonb, updated_at = NOW()
               WHERE id = $1`,
              [userId, updated.displayName, JSON.stringify(updated.preferences ?? {})]
            );
          }
          return res;
        })();
      }
      return executeWithTenantDomain(
        client,
        sessionCtx,
        { emailDispatcher: this.emailDispatcher },
        (service) => service.updateProfilePreferences(userId, patch)
      );
    });
  }

  async markNotificationRead(rawToken: string, userId: string, notificationId: string) {
    return this.ctx.withSessionTx(rawToken, (client, sessionCtx) =>
      executeWithTenantDomain(
        client,
        sessionCtx,
        { emailDispatcher: this.emailDispatcher },
        (service) => service.markNotificationRead(userId, notificationId)
      )
    );
  }

  async startFocusSession(
    rawToken: string,
    userId: string,
    targetDurationSeconds: number,
    structureId?: string,
    sessionMode?: Parameters<FocusBackendService['startFocusSession']>[3],
    taskId?: string,
    goalId?: string,
    gps?: Parameters<FocusBackendService['startFocusSession']>[6]
  ) {
    return this.ctx.withSessionTx(rawToken, (client, sessionCtx) =>
      executeWithTenantDomain(
        client,
        sessionCtx,
        { emailDispatcher: this.emailDispatcher },
        (service) =>
          service.startFocusSession(
            userId,
            targetDurationSeconds,
            structureId,
            sessionMode,
            taskId,
            goalId,
            gps
          )
      )
    );
  }

  async pauseFocusSession(rawToken: string, userId: string, sessionId: string) {
    return this.ctx.withSessionTx(rawToken, (client, sessionCtx) =>
      executeWithTenantDomain(
        client,
        sessionCtx,
        { emailDispatcher: this.emailDispatcher },
        (service) => service.pauseFocusSession(userId, sessionId)
      )
    );
  }

  async resumeFocusSession(rawToken: string, userId: string, sessionId: string) {
    return this.ctx.withSessionTx(rawToken, (client, sessionCtx) =>
      executeWithTenantDomain(
        client,
        sessionCtx,
        { emailDispatcher: this.emailDispatcher },
        (service) => service.resumeFocusSession(userId, sessionId)
      )
    );
  }

  async recordFocusInterruption(
    rawToken: string,
    userId: string,
    sessionId: string,
    input?: Parameters<FocusBackendService['recordFocusInterruption']>[2]
  ) {
    return this.ctx.withSessionTx(rawToken, (client, sessionCtx) =>
      executeWithTenantDomain(
        client,
        sessionCtx,
        { emailDispatcher: this.emailDispatcher },
        (service) => service.recordFocusInterruption(userId, sessionId, input)
      )
    );
  }

  async reconcileFocusInterruptionReturn(
    rawToken: string,
    userId: string,
    sessionId: string,
    input?: Parameters<FocusBackendService['reconcileFocusInterruptionReturn']>[2]
  ) {
    return this.ctx.withSessionTx(rawToken, (client, sessionCtx) =>
      executeWithTenantDomain(
        client,
        sessionCtx,
        { emailDispatcher: this.emailDispatcher },
        (service) => service.reconcileFocusInterruptionReturn(userId, sessionId, input)
      )
    );
  }

  async logBreakTaken(rawToken: string, userId: string, sessionId: string, breakNote?: string) {
    return this.ctx.withSessionTx(rawToken, (client, sessionCtx) =>
      executeWithTenantDomain(
        client,
        sessionCtx,
        { emailDispatcher: this.emailDispatcher },
        (service) => service.logBreakTaken(userId, sessionId, breakNote)
      )
    );
  }

  async syncFocusSession(rawToken: string, userId: string, sessionId: string) {
    return this.ctx.withSessionTx(rawToken, (client, sessionCtx) =>
      executeWithTenantDomain(
        client,
        sessionCtx,
        { emailDispatcher: this.emailDispatcher },
        (service) => service.syncFocusSession(userId, sessionId)
      )
    );
  }

  async completeFocusSession(rawToken: string, userId: string, sessionId: string) {
    return this.ctx.withSessionTx(rawToken, (client, sessionCtx) =>
      executeWithTenantDomain(
        client,
        sessionCtx,
        { emailDispatcher: this.emailDispatcher },
        (service) => service.completeFocusSession(userId, sessionId)
      )
    );
  }

  async abandonFocusSession(rawToken: string, userId: string, sessionId: string) {
    return this.ctx.withSessionTx(rawToken, (client, sessionCtx) =>
      executeWithTenantDomain(
        client,
        sessionCtx,
        { emailDispatcher: this.emailDispatcher },
        (service) => service.abandonFocusSession(userId, sessionId)
      )
    );
  }

  async redeemReward(
    rawToken: string,
    userId: string,
    rewardId: string,
    orgId?: string,
    idempotencyKey?: string
  ) {
    return this.ctx.withSessionTx(rawToken, (client, sessionCtx) =>
      executeWithTenantDomain(
        client,
        sessionCtx,
        { targetOrgId: orgId, emailDispatcher: this.emailDispatcher },
        (service) => service.redeemReward(userId, rewardId, orgId, idempotencyKey)
      )
    );
  }

  async customerLoyaltyCheckin(rawToken: string, userId: string) {
    return this.ctx.withSessionTx(rawToken, (client, sessionCtx) =>
      executeWithTenantDomain(
        client,
        sessionCtx,
        { emailDispatcher: this.emailDispatcher },
        (service) => service.customerLoyaltyCheckin(userId)
      )
    );
  }

  async adjustMemberPoints(
    rawToken: string,
    actorId: string,
    input: Parameters<FocusBackendService['adjustMemberPoints']>[1]
  ) {
    return this.ctx.withSessionTx(rawToken, (client, sessionCtx) =>
      executeWithTenantDomain(
        client,
        sessionCtx,
        { emailDispatcher: this.emailDispatcher },
        (service) => service.adjustMemberPoints(actorId, input)
      )
    );
  }
}
