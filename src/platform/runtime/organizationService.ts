/**
 * @fileoverview Runtime `OrganizationRepository` foundation enforcing strict
 * tenant, domain, partner, RBAC, validation, and immutable audit guarantees.
 *
 * Scope boundaries (Phase 1):
 * - Implements `findById`, `listByFilter`, and `update` (for tenant Org Admins
 *   and non-partner Platform Admins) with full validation and audit emission.
 * - Intentionally gates `create` and partner-scoped post-onboarding `update`
 *   calls with `GATE_APPROVAL_REQUIRED` pending explicit Gate 1 & Gate 2 sign-off.
 */

import { ACCESS_DOMAINS, AccessDomain } from '../access/domains';
import {
  PLATFORM_PERMISSIONS,
  SCHOOL_PERMISSIONS,
  WORK_PERMISSIONS,
} from '../access/permissions';
import { FocusRole } from '../access/roles';
import {
  FIRESTORE_COLLECTIONS,
  assertSafeIdSegment,
} from '../database/collections';
import { OrganizationDoc } from '../database/schemas/identity';
import { validateOrganizationDoc } from '../database/validation';
import {
  AuthenticatedCallerContext,
  BackendDataResult,
  OrganizationCreateInput,
  OrganizationQueryFilter,
  OrganizationRepository,
  OrganizationUpdateInput,
  PlatformCallerContext,
  SchoolCallerContext,
  WorkCallerContext,
} from '../organizations/contracts';
import { ORGANIZATION_STATUSES, OrganizationType } from '../organizations/types';
import { validateOrganization } from '../organizations/validation';
import { RuntimeAuditService } from './auditService';
import {
  ClockPort,
  DocumentStorePort,
  RuntimeServiceError,
  okResult,
  toBackendErrorResult,
} from './ports';
import { TrustedSecurityGuard } from './securityGuard';

export class RuntimeOrganizationService implements OrganizationRepository {
  private readonly store: DocumentStorePort;
  private readonly clock: ClockPort;
  private readonly guard: TrustedSecurityGuard;
  private readonly audit: RuntimeAuditService;

  constructor(deps: {
    readonly store: DocumentStorePort;
    readonly clock: ClockPort;
    readonly guard: TrustedSecurityGuard;
    readonly audit: RuntimeAuditService;
  }) {
    this.store = deps.store;
    this.clock = deps.clock;
    this.guard = deps.guard;
    this.audit = deps.audit;
  }

  async findById(
    caller: AuthenticatedCallerContext,
    organizationId: string
  ): Promise<BackendDataResult<OrganizationDoc | null>> {
    try {
      const safeOrgId = this.safeId(organizationId, 'organizationId');

      if (caller.scope.domain === ACCESS_DOMAINS.PLATFORM) {
        const auth = await this.guard.authorizePlatformScope(
          this.store,
          caller as PlatformCallerContext,
          [PLATFORM_PERMISSIONS.ORGANIZATIONS_VIEW]
        );

        const org = await this.store.get<OrganizationDoc>(
          `${FIRESTORE_COLLECTIONS.ORGANIZATIONS}/${safeOrgId}`
        );
        if (!org) {
          return okResult<OrganizationDoc | null>(null);
        }

        const check = validateOrganizationDoc(org);
        if (!check.valid) {
          throw new RuntimeServiceError(
            'VALIDATION_FAILED',
            `Organization "${safeOrgId}" failed validation: ${check.errors[0]}`
          );
        }

        if (auth.scope.partnerId && org.partnerId !== auth.scope.partnerId) {
          throw new RuntimeServiceError(
            'FORBIDDEN',
            `Partner caller "${auth.scope.partnerId}" cannot access organization "${safeOrgId}".`
          );
        }

        return okResult(org);
      }

      if (caller.scope.organizationId !== safeOrgId) {
        throw new RuntimeServiceError(
          'FORBIDDEN',
          `Cross-tenant access denied: caller scoped to "${caller.scope.organizationId}" cannot inspect organization "${safeOrgId}".`
        );
      }

      const workspaceCaller = this.guard.requireWorkspaceCaller(caller);
      const viewPermission =
        workspaceCaller.scope.domain === ACCESS_DOMAINS.SCHOOL
          ? SCHOOL_PERMISSIONS.DASHBOARD_VIEW
          : WORK_PERMISSIONS.DASHBOARD_VIEW;

      const auth = await this.guard.authorizeOrganizationScope(
        this.store,
        workspaceCaller as SchoolCallerContext | WorkCallerContext,
        [viewPermission]
      );

      return okResult(auth.organization);
    } catch (err) {
      return toBackendErrorResult<OrganizationDoc | null>(err);
    }
  }

  async listByFilter(
    caller: PlatformCallerContext,
    filter: OrganizationQueryFilter
  ): Promise<BackendDataResult<readonly OrganizationDoc[]>> {
    try {
      const auth = await this.guard.authorizePlatformScope(
        this.store,
        caller,
        [PLATFORM_PERMISSIONS.ORGANIZATIONS_VIEW],
        filter.partnerId
      );

      const allOrgs = await this.store.list<OrganizationDoc>(
        FIRESTORE_COLLECTIONS.ORGANIZATIONS
      );

      const filtered = allOrgs.filter((org) => {
        const check = validateOrganizationDoc(org);
        if (!check.valid) return false;

        if (auth.scope.partnerId && org.partnerId !== auth.scope.partnerId) {
          return false;
        }
        if (filter.type && org.type !== filter.type) return false;
        if (filter.status && org.status !== filter.status) return false;
        if (filter.countryCode && org.countryCode !== filter.countryCode) {
          return false;
        }
        if (filter.partnerId && org.partnerId !== filter.partnerId) return false;

        return true;
      });

      return okResult(filtered);
    } catch (err) {
      return toBackendErrorResult<readonly OrganizationDoc[]>(err);
    }
  }

  /**
   * Organization provisioning creates both `OrganizationDoc` and an initial admin
   * membership, so live creation remains explicitly gated behind Gate 1 & Gate 2.
   */
  async create<TType extends OrganizationType>(
    caller: PlatformCallerContext,
    input: OrganizationCreateInput<TType>
  ): Promise<BackendDataResult<OrganizationDoc>> {
    try {
      await this.guard.authorizePlatformScope(
        this.store,
        caller,
        [PLATFORM_PERMISSIONS.ORGANIZATIONS_MANAGE],
        input.partnerId
      );

      // Validate structural shape early without fabricating IDs/timestamps or bypassing Gate 1/2.
      const shapeCheck = validateOrganization({
        id: 'pending-validation-check',
        type: input.type,
        name: input.name,
        countryCode: input.countryCode,
        status: ORGANIZATION_STATUSES.PENDING,
        settings: input.settings,
        createdAt: this.clock.nowIso(),
      });
      if (!shapeCheck.valid) {
        throw new RuntimeServiceError(
          'VALIDATION_FAILED',
          `Invalid OrganizationCreateInput: ${shapeCheck.errors[0]}`
        );
      }

      throw new RuntimeServiceError(
        'GATE_APPROVAL_REQUIRED',
        'Organization provisioning is deferred until Gate 1 (admin onboarding/invite policy) and Gate 2 (partner delegation) are explicitly approved.'
      );
    } catch (err) {
      return toBackendErrorResult<OrganizationDoc>(err);
    }
  }

  async update(
    caller: AuthenticatedCallerContext,
    organizationId: string,
    input: OrganizationUpdateInput
  ): Promise<BackendDataResult<OrganizationDoc>> {
    try {
      const safeOrgId = this.safeId(organizationId, 'organizationId');

      if (
        !input ||
        (input.name === undefined &&
          input.countryCode === undefined &&
          input.status === undefined &&
          input.settings === undefined)
      ) {
        throw new RuntimeServiceError(
          'VALIDATION_FAILED',
          'Organization update requires at least one mutable field.'
        );
      }

      if (caller.scope.domain === ACCESS_DOMAINS.PLATFORM) {
        const auth = await this.guard.authorizePlatformScope(
          this.store,
          caller as PlatformCallerContext,
          [PLATFORM_PERMISSIONS.ORGANIZATIONS_MANAGE]
        );

        if (auth.scope.partnerId || auth.membership.partnerId) {
          throw new RuntimeServiceError(
            'GATE_APPROVAL_REQUIRED',
            'Partner post-onboarding organization updates are deferred pending Gate 2 approval ([OPEN] partner settings modification policy).'
          );
        }

        const updated = await this.commitOrganizationUpdate({
          organizationId: safeOrgId,
          actorUserId: auth.callerUserId,
          actorRoles: auth.membership.roles,
          auditDomain: ACCESS_DOMAINS.PLATFORM,
          input,
        });
        return okResult(updated);
      }

      if (caller.scope.organizationId !== safeOrgId) {
        throw new RuntimeServiceError(
          'FORBIDDEN',
          `Cross-tenant update denied: caller scoped to "${caller.scope.organizationId}" cannot modify "${safeOrgId}".`
        );
      }

      const workspaceCaller = this.guard.requireWorkspaceCaller(caller);
      const managePermission =
        workspaceCaller.scope.domain === ACCESS_DOMAINS.SCHOOL
          ? SCHOOL_PERMISSIONS.ORGANIZATION_MANAGE
          : WORK_PERMISSIONS.ORGANIZATION_MANAGE;

      const auth = await this.guard.authorizeOrganizationScope(
        this.store,
        workspaceCaller as SchoolCallerContext | WorkCallerContext,
        [managePermission]
      );

      const updated = await this.commitOrganizationUpdate({
        organizationId: auth.organization.id,
        actorUserId: auth.callerUserId,
        actorRoles: auth.membership.roles,
        auditDomain: auth.scope.domain,
        input,
      });

      return okResult(updated);
    } catch (err) {
      return toBackendErrorResult<OrganizationDoc>(err);
    }
  }

  private async commitOrganizationUpdate(params: {
    readonly organizationId: string;
    readonly actorUserId: string;
    readonly actorRoles: readonly FocusRole[];
    readonly auditDomain: AccessDomain;
    readonly input: OrganizationUpdateInput;
  }): Promise<OrganizationDoc> {
    const orgPath = `${FIRESTORE_COLLECTIONS.ORGANIZATIONS}/${params.organizationId}`;
    const nowIso = this.clock.nowIso();

    return this.store.runTransaction(async (tx) => {
      const existing = await tx.get<OrganizationDoc>(orgPath);
      if (!existing) {
        throw new RuntimeServiceError(
          'NOT_FOUND',
          `Organization "${params.organizationId}" was not found.`
        );
      }

      const updated: OrganizationDoc = {
        ...existing,
        name: params.input.name ?? existing.name,
        countryCode: params.input.countryCode ?? existing.countryCode,
        status: params.input.status ?? existing.status,
        settings: params.input.settings
          ? {
              ...existing.settings,
              ...params.input.settings,
            }
          : existing.settings,
        // Explicitly preserve immutable identity & server-managed pointers
        id: existing.id,
        type: existing.type,
        domain: existing.domain,
        createdAt: existing.createdAt,
        partnerId: existing.partnerId,
        activeSubscriptionId: existing.activeSubscriptionId,
        updatedAt: nowIso,
      };

      const check = validateOrganizationDoc(updated);
      if (!check.valid) {
        throw new RuntimeServiceError(
          'VALIDATION_FAILED',
          `Updated OrganizationDoc failed validation: ${check.errors[0]}`
        );
      }

      await tx.set(orgPath, updated);

      await this.audit.appendWithinTransaction(tx, {
        organizationId: updated.id,
        domain: params.auditDomain,
        actorUserId: params.actorUserId,
        actorType: 'human',
        actorRoles: params.actorRoles,
        action: 'organization.updated',
        targetCollection: FIRESTORE_COLLECTIONS.ORGANIZATIONS,
        targetDocumentId: updated.id,
        occurredAt: nowIso,
        schemaVersion: 1,
      });

      return updated;
    });
  }

  private safeId(value: string, label: string): string {
    try {
      return assertSafeIdSegment(value, label);
    } catch (err) {
      throw new RuntimeServiceError(
        'VALIDATION_FAILED',
        err instanceof Error ? err.message : `Invalid ${label}.`
      );
    }
  }
}
