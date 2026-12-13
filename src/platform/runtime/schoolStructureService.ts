/**
 * @fileoverview Runtime `SchoolStructureRepository` and structure lifecycle service
 * for FOCUS SCHOOL (`schoolWorkspaces/{schoolId}/structures`, `rosterLinks`,
 * `parentStudentLinks`).
 *
 * Enforces:
 * - Strict SCHOOL domain & tenant isolation via `TrustedSecurityGuard` +
 *   `resolveCanonicalWorkspaceRoot` + `assertSameOrganizationScope`
 * - Acyclic, same-school `parentStructureId` validation
 * - Tenant-scoped student/teacher roster assignments verifying active org
 *   membership and role eligibility before writing deterministic `{structureId}:{userId}` links
 * - Immutable audit log emission on every structure and roster mutation
 * - Fail-closed `GATE_APPROVAL_REQUIRED` blocks for unresolved Gate 1 (parent
 *   verification / minor consent) and Gate 3 (wellbeing visibility) policies
 */

import { ACCESS_DOMAINS } from '../access/domains';
import { SCHOOL_PERMISSIONS } from '../access/permissions';
import { SCHOOL_ROLES } from '../access/roles';
import {
  FIRESTORE_COLLECTIONS,
  SCHOOL_SUBCOLLECTIONS,
  assertSafeIdSegment,
  buildOrganizationMembershipPath,
  buildRosterLinkId,
  buildSchoolCollectionPath,
  buildSchoolDocumentPath,
  resolveCanonicalWorkspaceRoot,
} from '../database/collections';
import { SchoolStructureRepository } from '../database/repositories';
import { OrganizationMembershipDoc, UserDoc } from '../database/schemas/identity';
import {
  ParentStudentLinkDoc,
  SchoolRosterLinkDoc,
  SchoolStructureType,
  SchoolStructureUnitDoc,
} from '../database/schemas/structures';
import {
  validateMembershipDoc,
  validateParentStudentLinkDoc,
  validateSchoolRosterLinkDoc,
  validateSchoolStructureUnitDoc,
  validateUserDoc,
} from '../database/validation';
import { BackendDataResult, SchoolCallerContext } from '../organizations/contracts';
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

export interface CreateSchoolStructureUnitInput {
  readonly id: string;
  readonly structureType: SchoolStructureType;
  readonly name: string;
  readonly parentStructureId?: string;
  readonly academicPeriod?: string;
  readonly active: boolean;
}

export interface UpdateSchoolStructureUnitInput {
  readonly structureType?: SchoolStructureType;
  readonly name?: string;
  readonly parentStructureId?: string | null;
  readonly academicPeriod?: string | null;
  readonly active?: boolean;
}

export interface AssignSchoolRosterMemberInput {
  readonly structureId: string;
  readonly userId: string;
  readonly memberRole: 'school:student' | 'school:teacher';
  readonly active: boolean;
}

export class RuntimeSchoolStructureService implements SchoolStructureRepository {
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
    caller: SchoolCallerContext
  ): Promise<BackendDataResult<readonly SchoolStructureUnitDoc[]>> {
    try {
      const auth = await this.guard.authorizeOrganizationScope(
        this.store,
        caller,
        [SCHOOL_PERMISSIONS.CLASSROOMS_VIEW]
      );
      resolveCanonicalWorkspaceRoot(auth.organization);

      const collectionPath = buildSchoolCollectionPath(
        auth.organization.id,
        SCHOOL_SUBCOLLECTIONS.STRUCTURES
      );
      const rawDocs = await this.store.list<SchoolStructureUnitDoc>(collectionPath);
      const verified = rawDocs.map((doc) =>
        this.verifyStructureRecord(doc, auth.organization.id)
      );

      return okResult(verified);
    } catch (err) {
      return toBackendErrorResult<readonly SchoolStructureUnitDoc[]>(err);
    }
  }

  async getStructureById(
    caller: SchoolCallerContext,
    structureId: string
  ): Promise<BackendDataResult<SchoolStructureUnitDoc | null>> {
    try {
      const auth = await this.guard.authorizeOrganizationScope(
        this.store,
        caller,
        [SCHOOL_PERMISSIONS.CLASSROOMS_VIEW]
      );
      resolveCanonicalWorkspaceRoot(auth.organization);

      const safeStructureId = this.safeId(structureId, 'structureId');
      const docPath = buildSchoolDocumentPath(
        auth.organization.id,
        SCHOOL_SUBCOLLECTIONS.STRUCTURES,
        safeStructureId
      );
      const doc = await this.store.get<SchoolStructureUnitDoc>(docPath);
      if (!doc) {
        return okResult<SchoolStructureUnitDoc | null>(null);
      }

      return okResult(this.verifyStructureRecord(doc, auth.organization.id));
    } catch (err) {
      return toBackendErrorResult<SchoolStructureUnitDoc | null>(err);
    }
  }

  async createStructureUnit(
    caller: SchoolCallerContext,
    input: CreateSchoolStructureUnitInput
  ): Promise<BackendDataResult<SchoolStructureUnitDoc>> {
    try {
      const auth = await this.guard.authorizeOrganizationScope(
        this.store,
        caller,
        [SCHOOL_PERMISSIONS.CLASSROOMS_MANAGE]
      );
      resolveCanonicalWorkspaceRoot(auth.organization);

      const safeUnitId = this.safeId(input.id, 'SchoolStructureUnitDoc.id');
      if (input.parentStructureId !== undefined) {
        this.safeId(input.parentStructureId, 'parentStructureId');
      }

      const nowIso = this.clock.nowIso();
      const created = await this.store.runTransaction(async (tx) => {
        const unitPath = buildSchoolDocumentPath(
          auth.organization.id,
          SCHOOL_SUBCOLLECTIONS.STRUCTURES,
          safeUnitId
        );

        const doc: SchoolStructureUnitDoc = {
          id: safeUnitId,
          organizationId: auth.organization.id,
          organizationType: 'school',
          domain: ACCESS_DOMAINS.SCHOOL,
          createdBy: auth.callerUserId,
          structureType: input.structureType,
          name: input.name,
          ...(input.parentStructureId !== undefined
            ? { parentStructureId: input.parentStructureId }
            : {}),
          ...(input.academicPeriod !== undefined
            ? { academicPeriod: input.academicPeriod }
            : {}),
          active: input.active,
          createdAt: nowIso,
          updatedAt: nowIso,
          schemaVersion: 1,
        };

        const validation = validateSchoolStructureUnitDoc(doc);
        if (!validation.valid) {
          throw new RuntimeServiceError(
            'VALIDATION_FAILED',
            `SchoolStructureUnitDoc failed validation: ${validation.errors[0]}`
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

        await tx.create(unitPath, doc);

        await this.audit.appendWithinTransaction(tx, {
          organizationId: auth.organization.id,
          domain: ACCESS_DOMAINS.SCHOOL,
          actorUserId: auth.callerUserId,
          actorType: 'human',
          actorRoles: auth.membership.roles,
          action: 'school.structure.created',
          targetCollection: buildSchoolCollectionPath(
            auth.organization.id,
            SCHOOL_SUBCOLLECTIONS.STRUCTURES
          ),
          targetDocumentId: doc.id,
          occurredAt: nowIso,
          schemaVersion: 1,
        });

        return doc;
      });

      return okResult(created);
    } catch (err) {
      return toBackendErrorResult<SchoolStructureUnitDoc>(err);
    }
  }

  async updateStructureUnit(
    caller: SchoolCallerContext,
    structureId: string,
    patch: UpdateSchoolStructureUnitInput
  ): Promise<BackendDataResult<SchoolStructureUnitDoc>> {
    try {
      const auth = await this.guard.authorizeOrganizationScope(
        this.store,
        caller,
        [SCHOOL_PERMISSIONS.CLASSROOMS_MANAGE]
      );
      resolveCanonicalWorkspaceRoot(auth.organization);

      const safeStructureId = this.safeId(structureId, 'structureId');
      if (
        !patch ||
        (patch.structureType === undefined &&
          patch.name === undefined &&
          patch.parentStructureId === undefined &&
          patch.academicPeriod === undefined &&
          patch.active === undefined)
      ) {
        throw new RuntimeServiceError(
          'VALIDATION_FAILED',
          'SchoolStructureUnitDoc update requires at least one mutable field.'
        );
      }

      if (
        typeof patch.parentStructureId === 'string'
      ) {
        this.safeId(patch.parentStructureId, 'parentStructureId');
      }

      const nowIso = this.clock.nowIso();
      const updated = await this.store.runTransaction(async (tx) => {
        const unitPath = buildSchoolDocumentPath(
          auth.organization.id,
          SCHOOL_SUBCOLLECTIONS.STRUCTURES,
          safeStructureId
        );
        const existing = await tx.get<SchoolStructureUnitDoc>(unitPath);
        if (!existing) {
          throw new RuntimeServiceError(
            'NOT_FOUND',
            `School structure unit "${safeStructureId}" was not found.`
          );
        }
        this.verifyStructureRecord(existing, auth.organization.id);

        const nextParentId =
          patch.parentStructureId === null
            ? undefined
            : patch.parentStructureId !== undefined
              ? patch.parentStructureId
              : existing.parentStructureId;

        const nextAcademicPeriod =
          patch.academicPeriod === null
            ? undefined
            : patch.academicPeriod !== undefined
              ? patch.academicPeriod
              : existing.academicPeriod;

        const merged: SchoolStructureUnitDoc = {
          id: existing.id,
          organizationId: existing.organizationId,
          organizationType: 'school',
          domain: ACCESS_DOMAINS.SCHOOL,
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
          ...(nextAcademicPeriod !== undefined
            ? { academicPeriod: nextAcademicPeriod }
            : {}),
        };

        const validation = validateSchoolStructureUnitDoc(merged);
        if (!validation.valid) {
          throw new RuntimeServiceError(
            'VALIDATION_FAILED',
            `Updated SchoolStructureUnitDoc failed validation: ${validation.errors[0]}`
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

        await tx.set(unitPath, merged);

        await this.audit.appendWithinTransaction(tx, {
          organizationId: auth.organization.id,
          domain: ACCESS_DOMAINS.SCHOOL,
          actorUserId: auth.callerUserId,
          actorType: 'human',
          actorRoles: auth.membership.roles,
          action: 'school.structure.updated',
          targetCollection: buildSchoolCollectionPath(
            auth.organization.id,
            SCHOOL_SUBCOLLECTIONS.STRUCTURES
          ),
          targetDocumentId: merged.id,
          occurredAt: nowIso,
          schemaVersion: 1,
        });

        return merged;
      });

      return okResult(updated);
    } catch (err) {
      return toBackendErrorResult<SchoolStructureUnitDoc>(err);
    }
  }

  async listRosterLinks(
    caller: SchoolCallerContext,
    structureId: string
  ): Promise<BackendDataResult<readonly SchoolRosterLinkDoc[]>> {
    try {
      const auth = await this.guard.authorizeOrganizationScope(
        this.store,
        caller,
        [SCHOOL_PERMISSIONS.CLASSROOMS_VIEW]
      );
      resolveCanonicalWorkspaceRoot(auth.organization);

      const safeStructureId = this.safeId(structureId, 'structureId');
      const unitPath = buildSchoolDocumentPath(
        auth.organization.id,
        SCHOOL_SUBCOLLECTIONS.STRUCTURES,
        safeStructureId
      );
      const unit = await this.store.get<SchoolStructureUnitDoc>(unitPath);
      if (!unit) {
        throw new RuntimeServiceError(
          'NOT_FOUND',
          `School structure unit "${safeStructureId}" was not found.`
        );
      }
      this.verifyStructureRecord(unit, auth.organization.id);

      const rosterCollection = buildSchoolCollectionPath(
        auth.organization.id,
        SCHOOL_SUBCOLLECTIONS.ROSTER_LINKS
      );
      const rawLinks = await this.store.list<SchoolRosterLinkDoc>(rosterCollection);
      const verified = rawLinks
        .filter((link) => link.structureId === safeStructureId)
        .map((link) => this.verifyRosterRecord(link, auth.organization.id));

      return okResult(verified);
    } catch (err) {
      return toBackendErrorResult<readonly SchoolRosterLinkDoc[]>(err);
    }
  }

  async assignRosterMember(
    caller: SchoolCallerContext,
    input: AssignSchoolRosterMemberInput
  ): Promise<BackendDataResult<SchoolRosterLinkDoc>> {
    try {
      const auth = await this.guard.authorizeOrganizationScope(
        this.store,
        caller,
        [SCHOOL_PERMISSIONS.CLASSROOMS_MANAGE]
      );
      resolveCanonicalWorkspaceRoot(auth.organization);

      const safeStructureId = this.safeId(input.structureId, 'structureId');
      const safeTargetUserId = this.safeId(input.userId, 'userId');
      const deterministicId = buildRosterLinkId(safeStructureId, safeTargetUserId);
      const nowIso = this.clock.nowIso();

      const created = await this.store.runTransaction(async (tx) => {
        const unitPath = buildSchoolDocumentPath(
          auth.organization.id,
          SCHOOL_SUBCOLLECTIONS.STRUCTURES,
          safeStructureId
        );
        const unit = await tx.get<SchoolStructureUnitDoc>(unitPath);
        if (!unit) {
          throw new RuntimeServiceError(
            'NOT_FOUND',
            `School structure unit "${safeStructureId}" was not found in school "${auth.organization.id}".`
          );
        }
        const verifiedUnit = this.verifyStructureRecord(unit, auth.organization.id);
        if (!verifiedUnit.active) {
          throw new RuntimeServiceError(
            'VALIDATION_FAILED',
            `Cannot assign members to inactive school structure unit "${safeStructureId}".`
          );
        }

        await this.verifyTargetSchoolMemberRole(
          tx,
          auth.organization.id,
          safeTargetUserId,
          input.memberRole
        );

        const linkDoc: SchoolRosterLinkDoc = {
          id: deterministicId,
          organizationId: auth.organization.id,
          organizationType: 'school',
          domain: ACCESS_DOMAINS.SCHOOL,
          createdBy: auth.callerUserId,
          structureId: safeStructureId,
          userId: safeTargetUserId,
          memberRole: input.memberRole,
          active: input.active,
          createdAt: nowIso,
          updatedAt: nowIso,
          schemaVersion: 1,
        };

        const check = validateSchoolRosterLinkDoc(linkDoc);
        if (!check.valid) {
          throw new RuntimeServiceError(
            'VALIDATION_FAILED',
            `SchoolRosterLinkDoc failed validation: ${check.errors[0]}`
          );
        }

        const linkPath = buildSchoolDocumentPath(
          auth.organization.id,
          SCHOOL_SUBCOLLECTIONS.ROSTER_LINKS,
          deterministicId
        );
        await tx.create(linkPath, linkDoc);

        await this.audit.appendWithinTransaction(tx, {
          organizationId: auth.organization.id,
          domain: ACCESS_DOMAINS.SCHOOL,
          actorUserId: auth.callerUserId,
          actorType: 'human',
          actorRoles: auth.membership.roles,
          action: 'school.roster.assigned',
          targetCollection: buildSchoolCollectionPath(
            auth.organization.id,
            SCHOOL_SUBCOLLECTIONS.ROSTER_LINKS
          ),
          targetDocumentId: linkDoc.id,
          occurredAt: nowIso,
          schemaVersion: 1,
        });

        return linkDoc;
      });

      return okResult(created);
    } catch (err) {
      return toBackendErrorResult<SchoolRosterLinkDoc>(err);
    }
  }

  async updateRosterLinkStatus(
    caller: SchoolCallerContext,
    structureId: string,
    userId: string,
    active: boolean
  ): Promise<BackendDataResult<SchoolRosterLinkDoc>> {
    try {
      const auth = await this.guard.authorizeOrganizationScope(
        this.store,
        caller,
        [SCHOOL_PERMISSIONS.CLASSROOMS_MANAGE]
      );
      resolveCanonicalWorkspaceRoot(auth.organization);

      const safeStructureId = this.safeId(structureId, 'structureId');
      const safeTargetUserId = this.safeId(userId, 'userId');
      const deterministicId = buildRosterLinkId(safeStructureId, safeTargetUserId);
      const nowIso = this.clock.nowIso();

      const updated = await this.store.runTransaction(async (tx) => {
        const linkPath = buildSchoolDocumentPath(
          auth.organization.id,
          SCHOOL_SUBCOLLECTIONS.ROSTER_LINKS,
          deterministicId
        );
        const existing = await tx.get<SchoolRosterLinkDoc>(linkPath);
        if (!existing) {
          throw new RuntimeServiceError(
            'NOT_FOUND',
            `Roster link "${deterministicId}" was not found.`
          );
        }
        this.verifyRosterRecord(existing, auth.organization.id);

        if (active) {
          await this.verifyTargetSchoolMemberRole(
            tx,
            auth.organization.id,
            safeTargetUserId,
            existing.memberRole
          );
        }

        const merged: SchoolRosterLinkDoc = {
          ...existing,
          active,
          updatedAt: nowIso,
        };
        const check = validateSchoolRosterLinkDoc(merged);
        if (!check.valid) {
          throw new RuntimeServiceError(
            'VALIDATION_FAILED',
            `Updated SchoolRosterLinkDoc failed validation: ${check.errors[0]}`
          );
        }

        await tx.set(linkPath, merged);

        await this.audit.appendWithinTransaction(tx, {
          organizationId: auth.organization.id,
          domain: ACCESS_DOMAINS.SCHOOL,
          actorUserId: auth.callerUserId,
          actorType: 'human',
          actorRoles: auth.membership.roles,
          action: 'school.roster.updated',
          targetCollection: buildSchoolCollectionPath(
            auth.organization.id,
            SCHOOL_SUBCOLLECTIONS.ROSTER_LINKS
          ),
          targetDocumentId: merged.id,
          occurredAt: nowIso,
          schemaVersion: 1,
        });

        return merged;
      });

      return okResult(updated);
    } catch (err) {
      return toBackendErrorResult<SchoolRosterLinkDoc>(err);
    }
  }

  /**
   * Lists structural `ParentStudentLinkDoc` records for `parentUserId` strictly
   * for authorized school administrators (`school:organization:manage`).
   * Presence of a link NEVER grants automatic access or roles.
   */
  async listParentStudentLinks(
    caller: SchoolCallerContext,
    parentUserId: string
  ): Promise<BackendDataResult<readonly ParentStudentLinkDoc[]>> {
    try {
      const auth = await this.guard.authorizeOrganizationScope(
        this.store,
        caller,
        [SCHOOL_PERMISSIONS.ORGANIZATION_MANAGE]
      );
      resolveCanonicalWorkspaceRoot(auth.organization);

      const safeParentId = this.safeId(parentUserId, 'parentUserId');
      const collectionPath = buildSchoolCollectionPath(
        auth.organization.id,
        SCHOOL_SUBCOLLECTIONS.PARENT_STUDENT_LINKS
      );
      const rawLinks = await this.store.list<ParentStudentLinkDoc>(collectionPath);

      const verified = rawLinks
        .filter((link) => link.parentUserId === safeParentId)
        .map((link) => {
          try {
            assertSameOrganizationScope(auth.organization.id, 'school', link);
          } catch (err) {
            throw new RuntimeServiceError(
              'CROSS_DOMAIN_DENIED',
              err instanceof Error ? err.message : 'Tenant boundary mismatch.'
            );
          }
          const check = validateParentStudentLinkDoc(link);
          if (!check.valid) {
            throw new RuntimeServiceError(
              'VALIDATION_FAILED',
              `ParentStudentLinkDoc failed validation: ${check.errors[0]}`
            );
          }
          return link;
        });

      return okResult(verified);
    } catch (err) {
      return toBackendErrorResult<readonly ParentStudentLinkDoc[]>(err);
    }
  }

  /**
   * Guardian onboarding, verification (`pending -> verified`), and minor consent
   * workflows remain [OPEN] under Gate 1 and fail closed until approved.
   */
  async provisionOrVerifyParentStudentLink(
    caller: SchoolCallerContext,
    parentUserId: string,
    studentUserId: string
  ): Promise<BackendDataResult<ParentStudentLinkDoc>> {
    try {
      await this.guard.authorizeOrganizationScope(this.store, caller, [
        SCHOOL_PERMISSIONS.ORGANIZATION_MANAGE,
      ]);
      this.safeId(parentUserId, 'parentUserId');
      this.safeId(studentUserId, 'studentUserId');

      throw new RuntimeServiceError(
        'GATE_APPROVAL_REQUIRED',
        'Parent-student link verification and minor consent workflows are deferred pending Gate 1 approval ([OPEN] guardian verification & consent policy).'
      );
    } catch (err) {
      return toBackendErrorResult<ParentStudentLinkDoc>(err);
    }
  }

  /**
   * Student wellbeing visibility across Psychologist, Social Worker, Parent, and
   * School Admin remains [OPEN] under Gate 3 and fails closed until approved.
   */
  async accessStudentWellbeingScope(
    caller: SchoolCallerContext
  ): Promise<BackendDataResult<never>> {
    try {
      await this.guard.authorizeOrganizationScope(this.store, caller, [
        SCHOOL_PERMISSIONS.DASHBOARD_VIEW,
      ]);
      throw new RuntimeServiceError(
        'GATE_APPROVAL_REQUIRED',
        'Student wellbeing visibility boundaries across Psychologist, Social Worker, Parent, and School Admin are deferred pending Gate 3 approval ([OPEN] wellbeing access & read-audit policy).'
      );
    } catch (err) {
      return toBackendErrorResult<never>(err);
    }
  }

  private async validateParentChain(
    tx: TransactionContextPort,
    schoolId: string,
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
          `School structure hierarchy depth exceeds limit (${MAX_HIERARCHY_DEPTH}).`
        );
      }
      visited.add(cursor);

      const parentPath = buildSchoolDocumentPath(
        schoolId,
        SCHOOL_SUBCOLLECTIONS.STRUCTURES,
        cursor
      );
      const parentDoc = await tx.get<SchoolStructureUnitDoc>(parentPath);
      if (!parentDoc) {
        throw new RuntimeServiceError(
          isImmediateParent ? 'NOT_FOUND' : 'VALIDATION_FAILED',
          `Parent school structure unit "${cursor}" does not exist inside school "${schoolId}".`
        );
      }

      const verifiedParent = this.verifyStructureRecord(parentDoc, schoolId);
      if (isImmediateParent && childIsActive && !verifiedParent.active) {
        throw new RuntimeServiceError(
          'VALIDATION_FAILED',
          `Active school structure unit "${childId}" cannot reference inactive parent "${cursor}".`
        );
      }

      isImmediateParent = false;
      cursor = verifiedParent.parentStructureId;
    }
  }

  private async verifyTargetSchoolMemberRole(
    tx: TransactionContextPort,
    schoolId: string,
    targetUserId: string,
    requiredRole: typeof SCHOOL_ROLES.STUDENT | typeof SCHOOL_ROLES.TEACHER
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

    const membershipPath = buildOrganizationMembershipPath(schoolId, targetUserId);
    const membership = await tx.get<OrganizationMembershipDoc>(membershipPath);
    if (!membership) {
      throw new RuntimeServiceError(
        'FORBIDDEN',
        `Target user "${targetUserId}" is not a member of school "${schoolId}".`
      );
    }

    const memCheck = validateMembershipDoc(membership);
    if (!memCheck.valid) {
      throw new RuntimeServiceError(
        'VALIDATION_FAILED',
        `Target user membership failed validation: ${memCheck.errors[0]}`
      );
    }

    if (membership.status !== 'active' || membership.domain !== ACCESS_DOMAINS.SCHOOL) {
      throw new RuntimeServiceError(
        'FORBIDDEN',
        `Target user "${targetUserId}" does not hold an active SCHOOL membership in "${schoolId}".`
      );
    }

    if (!membership.roles.includes(requiredRole)) {
      throw new RuntimeServiceError(
        'FORBIDDEN',
        `Target user "${targetUserId}" does not hold required role "${requiredRole}" in school "${schoolId}".`
      );
    }
  }

  private verifyStructureRecord(
    doc: SchoolStructureUnitDoc,
    schoolId: string
  ): SchoolStructureUnitDoc {
    try {
      assertSameOrganizationScope(schoolId, 'school', doc);
    } catch (err) {
      throw new RuntimeServiceError(
        'CROSS_DOMAIN_DENIED',
        err instanceof Error ? err.message : 'Tenant boundary violation.'
      );
    }
    const check = validateSchoolStructureUnitDoc(doc);
    if (!check.valid) {
      throw new RuntimeServiceError(
        'VALIDATION_FAILED',
        `SchoolStructureUnitDoc failed validation: ${check.errors[0]}`
      );
    }
    return doc;
  }

  private verifyRosterRecord(
    doc: SchoolRosterLinkDoc,
    schoolId: string
  ): SchoolRosterLinkDoc {
    try {
      assertSameOrganizationScope(schoolId, 'school', doc);
    } catch (err) {
      throw new RuntimeServiceError(
        'CROSS_DOMAIN_DENIED',
        err instanceof Error ? err.message : 'Tenant boundary violation.'
      );
    }
    const check = validateSchoolRosterLinkDoc(doc);
    if (!check.valid) {
      throw new RuntimeServiceError(
        'VALIDATION_FAILED',
        `SchoolRosterLinkDoc failed validation: ${check.errors[0]}`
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
