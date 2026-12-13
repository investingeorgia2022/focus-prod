/**
 * @fileoverview Runtime `CompanyStructureRepository` and organizational hierarchy
 * service for FOCUS WORK (`workWorkspaces/{companyId}/structures` & `teamLinks`).
 *
 * Enforces:
 * - Strict WORK domain & company isolation via `TrustedSecurityGuard` +
 *   `resolveCanonicalWorkspaceRoot` + `assertSameOrganizationScope`
 * - Acyclic, same-company `parentStructureId` validation
 * - Tenant-scoped employee/manager assignments and `managerUserId` validation
 * - Zero employee wellbeing surveillance (no individual session/message/activity
 *   telemetry) and explicit `GATE_APPROVAL_REQUIRED` block for [OPEN] Gate 3
 *   manager visibility policies
 */

import { ACCESS_DOMAINS } from '../access/domains';
import { WORK_PERMISSIONS } from '../access/permissions';
import { WORK_ROLES } from '../access/roles';
import {
  FIRESTORE_COLLECTIONS,
  WORK_SUBCOLLECTIONS,
  assertSafeIdSegment,
  buildOrganizationMembershipPath,
  buildTeamLinkId,
  buildWorkCollectionPath,
  buildWorkDocumentPath,
  resolveCanonicalWorkspaceRoot,
} from '../database/collections';
import { CompanyStructureRepository } from '../database/repositories';
import { OrganizationMembershipDoc, UserDoc } from '../database/schemas/identity';
import {
  CompanyStructureType,
  CompanyStructureUnitDoc,
  CompanyTeamLinkDoc,
} from '../database/schemas/structures';
import {
  validateCompanyStructureUnitDoc,
  validateCompanyTeamLinkDoc,
  validateMembershipDoc,
  validateUserDoc,
} from '../database/validation';
import { BackendDataResult, WorkCallerContext } from '../organizations/contracts';
import { assertSameOrganizationScope } from '../organizations/isolation';
import { RuntimeAuditService } from './auditService';
import {
  ClockPort,
  DocumentStorePort,
  RuntimeServiceError,
  TransactionContextPort,
  okResult,
  toBackendErrorResult,
} from './ports';
import { TrustedSecurityGuard } from './securityGuard';

const MAX_HIERARCHY_DEPTH = 32;

export interface CreateCompanyStructureUnitInput {
  readonly id: string;
  readonly structureType: CompanyStructureType;
  readonly name: string;
  readonly parentStructureId?: string;
  readonly managerUserId?: string;
  readonly active: boolean;
}

export interface UpdateCompanyStructureUnitInput {
  readonly structureType?: CompanyStructureType;
  readonly name?: string;
  readonly parentStructureId?: string | null;
  readonly managerUserId?: string | null;
  readonly active?: boolean;
}

export interface AssignCompanyTeamMemberInput {
  readonly structureId: string;
  readonly userId: string;
  readonly memberRole: 'work:employee' | 'work:manager';
  readonly active: boolean;
}

export class RuntimeCompanyStructureService
  implements CompanyStructureRepository
{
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

  async listStructures(
    caller: WorkCallerContext
  ): Promise<BackendDataResult<readonly CompanyStructureUnitDoc[]>> {
    try {
      const auth = await this.guard.authorizeOrganizationScope(
        this.store,
        caller,
        [WORK_PERMISSIONS.TEAMS_VIEW]
      );
      resolveCanonicalWorkspaceRoot(auth.organization);

      const collectionPath = buildWorkCollectionPath(
        auth.organization.id,
        WORK_SUBCOLLECTIONS.STRUCTURES
      );
      const rawDocs = await this.store.list<CompanyStructureUnitDoc>(collectionPath);
      const verified = rawDocs.map((doc) =>
        this.verifyStructureRecord(doc, auth.organization.id)
      );

      return okResult(verified);
    } catch (err) {
      return toBackendErrorResult<readonly CompanyStructureUnitDoc[]>(err);
    }
  }

  async getStructureById(
    caller: WorkCallerContext,
    structureId: string
  ): Promise<BackendDataResult<CompanyStructureUnitDoc | null>> {
    try {
      const auth = await this.guard.authorizeOrganizationScope(
        this.store,
        caller,
        [WORK_PERMISSIONS.TEAMS_VIEW]
      );
      resolveCanonicalWorkspaceRoot(auth.organization);

      const safeStructureId = this.safeId(structureId, 'structureId');
      const docPath = buildWorkDocumentPath(
        auth.organization.id,
        WORK_SUBCOLLECTIONS.STRUCTURES,
        safeStructureId
      );
      const doc = await this.store.get<CompanyStructureUnitDoc>(docPath);
      if (!doc) {
        return okResult<CompanyStructureUnitDoc | null>(null);
      }

      return okResult(this.verifyStructureRecord(doc, auth.organization.id));
    } catch (err) {
      return toBackendErrorResult<CompanyStructureUnitDoc | null>(err);
    }
  }

  async createStructureUnit(
    caller: WorkCallerContext,
    input: CreateCompanyStructureUnitInput
  ): Promise<BackendDataResult<CompanyStructureUnitDoc>> {
    try {
      const auth = await this.guard.authorizeOrganizationScope(
        this.store,
        caller,
        [WORK_PERMISSIONS.TEAMS_MANAGE]
      );
      resolveCanonicalWorkspaceRoot(auth.organization);

      const safeUnitId = this.safeId(input.id, 'CompanyStructureUnitDoc.id');
      if (input.parentStructureId !== undefined) {
        this.safeId(input.parentStructureId, 'parentStructureId');
      }
      if (input.managerUserId !== undefined) {
        this.safeId(input.managerUserId, 'managerUserId');
      }

      const nowIso = this.clock.nowIso();
      const created = await this.store.runTransaction(async (tx) => {
        const unitPath = buildWorkDocumentPath(
          auth.organization.id,
          WORK_SUBCOLLECTIONS.STRUCTURES,
          safeUnitId
        );

        const doc: CompanyStructureUnitDoc = {
          id: safeUnitId,
          organizationId: auth.organization.id,
          organizationType: 'company',
          domain: ACCESS_DOMAINS.WORK,
          createdBy: auth.callerUserId,
          structureType: input.structureType,
          name: input.name,
          ...(input.parentStructureId !== undefined
            ? { parentStructureId: input.parentStructureId }
            : {}),
          ...(input.managerUserId !== undefined
            ? { managerUserId: input.managerUserId }
            : {}),
          active: input.active,
          createdAt: nowIso,
          updatedAt: nowIso,
          schemaVersion: 1,
        };

        const validation = validateCompanyStructureUnitDoc(doc);
        if (!validation.valid) {
          throw new RuntimeServiceError(
            'VALIDATION_FAILED',
            `CompanyStructureUnitDoc failed validation: ${validation.errors[0]}`
          );
        }

        if (doc.parentStructureId !== undefined) {
          await this.validateParentChain(
            tx,
            auth.organization.id,
            doc.id,
            doc.parentStructureId,
            doc.active
          );
        }

        if (doc.managerUserId !== undefined) {
          await this.verifyCompanyManagerCandidate(
            tx,
            auth.organization.id,
            doc.managerUserId
          );
        }

        await tx.create(unitPath, doc);

        await this.audit.appendWithinTransaction(tx, {
          organizationId: auth.organization.id,
          domain: ACCESS_DOMAINS.WORK,
          actorUserId: auth.callerUserId,
          actorType: 'human',
          actorRoles: auth.membership.roles,
          action: 'work.structure.created',
          targetCollection: buildWorkCollectionPath(
            auth.organization.id,
            WORK_SUBCOLLECTIONS.STRUCTURES
          ),
          targetDocumentId: doc.id,
          occurredAt: nowIso,
          schemaVersion: 1,
        });

        return doc;
      });

      return okResult(created);
    } catch (err) {
      return toBackendErrorResult<CompanyStructureUnitDoc>(err);
    }
  }

  async updateStructureUnit(
    caller: WorkCallerContext,
    structureId: string,
    patch: UpdateCompanyStructureUnitInput
  ): Promise<BackendDataResult<CompanyStructureUnitDoc>> {
    try {
      const auth = await this.guard.authorizeOrganizationScope(
        this.store,
        caller,
        [WORK_PERMISSIONS.TEAMS_MANAGE]
      );
      resolveCanonicalWorkspaceRoot(auth.organization);

      const safeStructureId = this.safeId(structureId, 'structureId');
      if (
        !patch ||
        (patch.structureType === undefined &&
          patch.name === undefined &&
          patch.parentStructureId === undefined &&
          patch.managerUserId === undefined &&
          patch.active === undefined)
      ) {
        throw new RuntimeServiceError(
          'VALIDATION_FAILED',
          'CompanyStructureUnitDoc update requires at least one mutable field.'
        );
      }

      if (typeof patch.parentStructureId === 'string') {
        this.safeId(patch.parentStructureId, 'parentStructureId');
      }
      if (typeof patch.managerUserId === 'string') {
        this.safeId(patch.managerUserId, 'managerUserId');
      }

      const nowIso = this.clock.nowIso();
      const updated = await this.store.runTransaction(async (tx) => {
        const unitPath = buildWorkDocumentPath(
          auth.organization.id,
          WORK_SUBCOLLECTIONS.STRUCTURES,
          safeStructureId
        );
        const existing = await tx.get<CompanyStructureUnitDoc>(unitPath);
        if (!existing) {
          throw new RuntimeServiceError(
            'NOT_FOUND',
            `Company structure unit "${safeStructureId}" was not found.`
          );
        }
        this.verifyStructureRecord(existing, auth.organization.id);

        const nextParentId =
          patch.parentStructureId === null
            ? undefined
            : patch.parentStructureId !== undefined
              ? patch.parentStructureId
              : existing.parentStructureId;

        const nextManagerId =
          patch.managerUserId === null
            ? undefined
            : patch.managerUserId !== undefined
              ? patch.managerUserId
              : existing.managerUserId;

        const merged: CompanyStructureUnitDoc = {
          id: existing.id,
          organizationId: existing.organizationId,
          organizationType: 'company',
          domain: ACCESS_DOMAINS.WORK,
          createdBy: existing.createdBy,
          createdAt: existing.createdAt,
          updatedAt: nowIso,
          schemaVersion: existing.schemaVersion,
          structureType: patch.structureType ?? existing.structureType,
          name: patch.name ?? existing.name,
          active: patch.active ?? existing.active,
          ...(nextParentId !== undefined
            ? { parentStructureId: nextParentId }
            : {}),
          ...(nextManagerId !== undefined ? { managerUserId: nextManagerId } : {}),
        };

        const validation = validateCompanyStructureUnitDoc(merged);
        if (!validation.valid) {
          throw new RuntimeServiceError(
            'VALIDATION_FAILED',
            `Updated CompanyStructureUnitDoc failed validation: ${validation.errors[0]}`
          );
        }

        if (merged.parentStructureId !== undefined) {
          await this.validateParentChain(
            tx,
            auth.organization.id,
            merged.id,
            merged.parentStructureId,
            merged.active
          );
        }

        if (merged.managerUserId !== undefined) {
          await this.verifyCompanyManagerCandidate(
            tx,
            auth.organization.id,
            merged.managerUserId
          );
        }

        await tx.set(unitPath, merged);

        await this.audit.appendWithinTransaction(tx, {
          organizationId: auth.organization.id,
          domain: ACCESS_DOMAINS.WORK,
          actorUserId: auth.callerUserId,
          actorType: 'human',
          actorRoles: auth.membership.roles,
          action: 'work.structure.updated',
          targetCollection: buildWorkCollectionPath(
            auth.organization.id,
            WORK_SUBCOLLECTIONS.STRUCTURES
          ),
          targetDocumentId: merged.id,
          occurredAt: nowIso,
          schemaVersion: 1,
        });

        return merged;
      });

      return okResult(updated);
    } catch (err) {
      return toBackendErrorResult<CompanyStructureUnitDoc>(err);
    }
  }

  async listTeamLinks(
    caller: WorkCallerContext,
    structureId: string
  ): Promise<BackendDataResult<readonly CompanyTeamLinkDoc[]>> {
    try {
      const auth = await this.guard.authorizeOrganizationScope(
        this.store,
        caller,
        [WORK_PERMISSIONS.TEAMS_VIEW]
      );
      resolveCanonicalWorkspaceRoot(auth.organization);

      const safeStructureId = this.safeId(structureId, 'structureId');
      const unitPath = buildWorkDocumentPath(
        auth.organization.id,
        WORK_SUBCOLLECTIONS.STRUCTURES,
        safeStructureId
      );
      const unit = await this.store.get<CompanyStructureUnitDoc>(unitPath);
      if (!unit) {
        throw new RuntimeServiceError(
          'NOT_FOUND',
          `Company structure unit "${safeStructureId}" was not found.`
        );
      }
      this.verifyStructureRecord(unit, auth.organization.id);

      const teamCollection = buildWorkCollectionPath(
        auth.organization.id,
        WORK_SUBCOLLECTIONS.TEAM_LINKS
      );
      const rawLinks = await this.store.list<CompanyTeamLinkDoc>(teamCollection);
      const verified = rawLinks
        .filter((link) => link.structureId === safeStructureId)
        .map((link) => this.verifyTeamLinkRecord(link, auth.organization.id));

      return okResult(verified);
    } catch (err) {
      return toBackendErrorResult<readonly CompanyTeamLinkDoc[]>(err);
    }
  }

  async assignTeamMember(
    caller: WorkCallerContext,
    input: AssignCompanyTeamMemberInput
  ): Promise<BackendDataResult<CompanyTeamLinkDoc>> {
    try {
      const auth = await this.guard.authorizeOrganizationScope(
        this.store,
        caller,
        [WORK_PERMISSIONS.TEAMS_MANAGE]
      );
      resolveCanonicalWorkspaceRoot(auth.organization);

      const safeStructureId = this.safeId(input.structureId, 'structureId');
      const safeTargetUserId = this.safeId(input.userId, 'userId');
      const deterministicId = buildTeamLinkId(safeStructureId, safeTargetUserId);
      const nowIso = this.clock.nowIso();

      const created = await this.store.runTransaction(async (tx) => {
        const unitPath = buildWorkDocumentPath(
          auth.organization.id,
          WORK_SUBCOLLECTIONS.STRUCTURES,
          safeStructureId
        );
        const unit = await tx.get<CompanyStructureUnitDoc>(unitPath);
        if (!unit) {
          throw new RuntimeServiceError(
            'NOT_FOUND',
            `Company structure unit "${safeStructureId}" was not found in company "${auth.organization.id}".`
          );
        }
        const verifiedUnit = this.verifyStructureRecord(unit, auth.organization.id);
        if (!verifiedUnit.active) {
          throw new RuntimeServiceError(
            'VALIDATION_FAILED',
            `Cannot assign members to inactive company structure unit "${safeStructureId}".`
          );
        }

        await this.verifyTargetWorkMemberRole(
          tx,
          auth.organization.id,
          safeTargetUserId,
          [input.memberRole]
        );

        const linkDoc: CompanyTeamLinkDoc = {
          id: deterministicId,
          organizationId: auth.organization.id,
          organizationType: 'company',
          domain: ACCESS_DOMAINS.WORK,
          createdBy: auth.callerUserId,
          structureId: safeStructureId,
          userId: safeTargetUserId,
          memberRole: input.memberRole,
          active: input.active,
          createdAt: nowIso,
          updatedAt: nowIso,
          schemaVersion: 1,
        };

        const check = validateCompanyTeamLinkDoc(linkDoc);
        if (!check.valid) {
          throw new RuntimeServiceError(
            'VALIDATION_FAILED',
            `CompanyTeamLinkDoc failed validation: ${check.errors[0]}`
          );
        }

        const linkPath = buildWorkDocumentPath(
          auth.organization.id,
          WORK_SUBCOLLECTIONS.TEAM_LINKS,
          deterministicId
        );
        await tx.create(linkPath, linkDoc);

        await this.audit.appendWithinTransaction(tx, {
          organizationId: auth.organization.id,
          domain: ACCESS_DOMAINS.WORK,
          actorUserId: auth.callerUserId,
          actorType: 'human',
          actorRoles: auth.membership.roles,
          action: 'work.team_link.assigned',
          targetCollection: buildWorkCollectionPath(
            auth.organization.id,
            WORK_SUBCOLLECTIONS.TEAM_LINKS
          ),
          targetDocumentId: linkDoc.id,
          occurredAt: nowIso,
          schemaVersion: 1,
        });

        return linkDoc;
      });

      return okResult(created);
    } catch (err) {
      return toBackendErrorResult<CompanyTeamLinkDoc>(err);
    }
  }

  async updateTeamLinkStatus(
    caller: WorkCallerContext,
    structureId: string,
    userId: string,
    active: boolean
  ): Promise<BackendDataResult<CompanyTeamLinkDoc>> {
    try {
      const auth = await this.guard.authorizeOrganizationScope(
        this.store,
        caller,
        [WORK_PERMISSIONS.TEAMS_MANAGE]
      );
      resolveCanonicalWorkspaceRoot(auth.organization);

      const safeStructureId = this.safeId(structureId, 'structureId');
      const safeTargetUserId = this.safeId(userId, 'userId');
      const deterministicId = buildTeamLinkId(safeStructureId, safeTargetUserId);
      const nowIso = this.clock.nowIso();

      const updated = await this.store.runTransaction(async (tx) => {
        const linkPath = buildWorkDocumentPath(
          auth.organization.id,
          WORK_SUBCOLLECTIONS.TEAM_LINKS,
          deterministicId
        );
        const existing = await tx.get<CompanyTeamLinkDoc>(linkPath);
        if (!existing) {
          throw new RuntimeServiceError(
            'NOT_FOUND',
            `Team link "${deterministicId}" was not found.`
          );
        }
        this.verifyTeamLinkRecord(existing, auth.organization.id);

        if (active) {
          await this.verifyTargetWorkMemberRole(
            tx,
            auth.organization.id,
            safeTargetUserId,
            [existing.memberRole]
          );
        }

        const merged: CompanyTeamLinkDoc = {
          ...existing,
          active,
          updatedAt: nowIso,
        };
        const check = validateCompanyTeamLinkDoc(merged);
        if (!check.valid) {
          throw new RuntimeServiceError(
            'VALIDATION_FAILED',
            `Updated CompanyTeamLinkDoc failed validation: ${check.errors[0]}`
          );
        }

        await tx.set(linkPath, merged);

        await this.audit.appendWithinTransaction(tx, {
          organizationId: auth.organization.id,
          domain: ACCESS_DOMAINS.WORK,
          actorUserId: auth.callerUserId,
          actorType: 'human',
          actorRoles: auth.membership.roles,
          action: 'work.team_link.updated',
          targetCollection: buildWorkCollectionPath(
            auth.organization.id,
            WORK_SUBCOLLECTIONS.TEAM_LINKS
          ),
          targetDocumentId: merged.id,
          occurredAt: nowIso,
          schemaVersion: 1,
        });

        return merged;
      });

      return okResult(updated);
    } catch (err) {
      return toBackendErrorResult<CompanyTeamLinkDoc>(err);
    }
  }

  /**
   * Individual employee focus/wellbeing visibility for managers remains [OPEN]
   * under Gate 3 (and zero surveillance monitoring is strictly prohibited).
   */
  async accessEmployeeWellbeingOrActivityScope(
    caller: WorkCallerContext
  ): Promise<BackendDataResult<never>> {
    try {
      await this.guard.authorizeOrganizationScope(this.store, caller, [
        WORK_PERMISSIONS.DASHBOARD_VIEW,
      ]);
      throw new RuntimeServiceError(
        'GATE_APPROVAL_REQUIRED',
        'Individual employee focus/wellbeing visibility for managers is deferred pending Gate 3 approval ([OPEN] aggregated team summaries vs individual privacy policy); employee surveillance is permanently prohibited.'
      );
    } catch (err) {
      return toBackendErrorResult<never>(err);
    }
  }

  private async validateParentChain(
    tx: TransactionContextPort,
    companyId: string,
    childId: string,
    parentId: string,
    childIsActive: boolean
  ): Promise<void> {
    const visited = new Set<string>([childId]);
    let cursor: string | undefined = parentId;
    let isImmediateParent = true;

    while (cursor !== undefined) {
      if (visited.has(cursor)) {
        throw new RuntimeServiceError(
          'VALIDATION_FAILED',
          `Circular parentStructureId hierarchy detected involving "${cursor}".`
        );
      }
      if (visited.size >= MAX_HIERARCHY_DEPTH) {
        throw new RuntimeServiceError(
          'VALIDATION_FAILED',
          `Company structure hierarchy depth exceeds limit (${MAX_HIERARCHY_DEPTH}).`
        );
      }
      visited.add(cursor);

      const parentPath = buildWorkDocumentPath(
        companyId,
        WORK_SUBCOLLECTIONS.STRUCTURES,
        cursor
      );
      const parentDoc = await tx.get<CompanyStructureUnitDoc>(parentPath);
      if (!parentDoc) {
        throw new RuntimeServiceError(
          isImmediateParent ? 'NOT_FOUND' : 'VALIDATION_FAILED',
          `Parent company structure unit "${cursor}" does not exist inside company "${companyId}".`
        );
      }

      const verifiedParent = this.verifyStructureRecord(parentDoc, companyId);
      if (isImmediateParent && childIsActive && !verifiedParent.active) {
        throw new RuntimeServiceError(
          'VALIDATION_FAILED',
          `Active company structure unit "${childId}" cannot reference inactive parent "${cursor}".`
        );
      }

      isImmediateParent = false;
      cursor = verifiedParent.parentStructureId;
    }
  }

  private async verifyCompanyManagerCandidate(
    tx: TransactionContextPort,
    companyId: string,
    managerUserId: string
  ): Promise<void> {
    await this.verifyTargetWorkMemberRole(tx, companyId, managerUserId, [
      WORK_ROLES.MANAGER,
      WORK_ROLES.COMPANY_ADMIN,
    ]);
  }

  private async verifyTargetWorkMemberRole(
    tx: TransactionContextPort,
    companyId: string,
    targetUserId: string,
    allowedRoles: ReadonlyArray<
      typeof WORK_ROLES.EMPLOYEE | typeof WORK_ROLES.MANAGER | typeof WORK_ROLES.COMPANY_ADMIN
    >
  ): Promise<void> {
    const user = await tx.get<UserDoc>(
      `${FIRESTORE_COLLECTIONS.USERS}/${targetUserId}`
    );
    if (!user) {
      throw new RuntimeServiceError(
        'NOT_FOUND',
        `Target user "${targetUserId}" does not exist.`
      );
    }
    const userCheck = validateUserDoc(user);
    if (!userCheck.valid || user.status !== 'active') {
      throw new RuntimeServiceError(
        'ACCOUNT_INACTIVE',
        `Target user "${targetUserId}" is not active.`
      );
    }

    const membershipPath = buildOrganizationMembershipPath(
      companyId,
      targetUserId
    );
    const membership = await tx.get<OrganizationMembershipDoc>(membershipPath);
    if (!membership) {
      throw new RuntimeServiceError(
        'FORBIDDEN',
        `Target user "${targetUserId}" is not a member of company "${companyId}".`
      );
    }

    const memCheck = validateMembershipDoc(membership);
    if (!memCheck.valid) {
      throw new RuntimeServiceError(
        'VALIDATION_FAILED',
        `Target user membership failed validation: ${memCheck.errors[0]}`
      );
    }

    if (
      membership.status !== 'active' ||
      membership.domain !== ACCESS_DOMAINS.WORK
    ) {
      throw new RuntimeServiceError(
        'FORBIDDEN',
        `Target user "${targetUserId}" does not hold an active WORK membership in "${companyId}".`
      );
    }

    const hasAllowedRole = allowedRoles.some((role) =>
      membership.roles.includes(role)
    );
    if (!hasAllowedRole) {
      throw new RuntimeServiceError(
        'FORBIDDEN',
        `Target user "${targetUserId}" lacks required role [${allowedRoles.join(', ')}] in company "${companyId}".`
      );
    }
  }

  private verifyStructureRecord(
    doc: CompanyStructureUnitDoc,
    companyId: string
  ): CompanyStructureUnitDoc {
    try {
      assertSameOrganizationScope(companyId, 'company', doc);
    } catch (err) {
      throw new RuntimeServiceError(
        'CROSS_DOMAIN_DENIED',
        err instanceof Error ? err.message : 'Tenant boundary violation.'
      );
    }
    const check = validateCompanyStructureUnitDoc(doc);
    if (!check.valid) {
      throw new RuntimeServiceError(
        'VALIDATION_FAILED',
        `CompanyStructureUnitDoc failed validation: ${check.errors[0]}`
      );
    }
    return doc;
  }

  private verifyTeamLinkRecord(
    doc: CompanyTeamLinkDoc,
    companyId: string
  ): CompanyTeamLinkDoc {
    try {
      assertSameOrganizationScope(companyId, 'company', doc);
    } catch (err) {
      throw new RuntimeServiceError(
        'CROSS_DOMAIN_DENIED',
        err instanceof Error ? err.message : 'Tenant boundary violation.'
      );
    }
    const check = validateCompanyTeamLinkDoc(doc);
    if (!check.valid) {
      throw new RuntimeServiceError(
        'VALIDATION_FAILED',
        `CompanyTeamLinkDoc failed validation: ${check.errors[0]}`
      );
    }
    return doc;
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
