/**
 * @fileoverview Runtime backend security guard implementing Steps 1–5 of
 * `MANDATORY_BACKEND_SECURITY_CHECKS` (`src/platform/database/securityRulesSpec.ts`).
 *
 * Because Firebase Admin SDK bypasses all Firestore Security Rules, every trusted
 * runtime service MUST pass caller context through this guard to enforce:
 * 1. Verified caller UID & active `UserDoc`
 * 2. Active `OrganizationDoc` matching domain/type & tenant isolation
 * 3. Active `OrganizationMembershipDoc` at `organizations/{orgId}/memberships/{uid}`
 * 4. Runtime RBAC (`hasAllPermissions` + `validateRoleAssignments` + `multiRoleAuthorized`)
 * 5. Platform `partnerId` scoping when evaluating partner-bound platform callers
 */

import {
  ACCESS_DOMAINS,
  AccessDomain,
  PlatformScopeContext,
  SchoolScopeContext,
  WorkScopeContext,
} from '../access/domains';
import { RoleAssignment } from '../access/assignments';
import { hasAllPermissions } from '../access/evaluator';
import { FocusPermission } from '../access/permissions';
import { PlatformRole, SchoolRole, WorkRole } from '../access/roles';
import {
  AuthenticatedCallerContext,
  PlatformCallerContext,
  SchoolCallerContext,
  WorkCallerContext,
} from '../organizations/contracts';
import {
  assertOrganizationAccess,
  assertSameOrganizationScope,
} from '../organizations/isolation';
import { ORGANIZATION_STATUSES, ORGANIZATION_TYPES } from '../organizations/types';
import { getOrganizationAccessDomain } from '../organizations/validation';
import {
  FIRESTORE_COLLECTIONS,
  assertSafeIdSegment,
  buildOrganizationMembershipPath,
} from '../database/collections';
import {
  OrganizationDoc,
  OrganizationMembershipDoc,
  UserDoc,
} from '../database/schemas/identity';
import {
  validateMembershipDoc,
  validateOrganizationDoc,
  validateUserDoc,
} from '../database/validation';
import {
  DocumentStorePort,
  RuntimeServiceError,
  TransactionContextPort,
} from './ports';

export interface AuthorizedUserResult {
  readonly callerUserId: string;
  readonly user: UserDoc;
}

export interface AuthorizedOrganizationResult {
  readonly callerUserId: string;
  readonly user: UserDoc;
  readonly organization: OrganizationDoc;
  readonly membership: OrganizationMembershipDoc;
  readonly scope: SchoolScopeContext | WorkScopeContext;
}

export interface AuthorizedPlatformResult {
  readonly callerUserId: string;
  readonly user: UserDoc;
  readonly platformOrganization: OrganizationDoc;
  readonly membership: OrganizationMembershipDoc;
  readonly scope: PlatformScopeContext;
}

type ReadableStore = Pick<DocumentStorePort | TransactionContextPort, 'get'>;

export class TrustedSecurityGuard {
  readonly platformOrganizationId: string;

  constructor(platformOrganizationId: string) {
    this.platformOrganizationId = assertSafeIdSegment(
      platformOrganizationId,
      'platformOrganizationId'
    );
  }

  /**
   * Step 1: Validates non-empty safe `callerUserId`, reads `users/{callerUserId}`,
   * verifies `validateUserDoc()`, and requires `status === 'active'`.
   */
  async requireActiveUser(
    store: ReadableStore,
    callerUserId: string
  ): Promise<AuthorizedUserResult> {
    if (typeof callerUserId !== 'string' || callerUserId.trim().length === 0) {
      throw new RuntimeServiceError(
        'UNAUTHENTICATED',
        'Verified authenticated callerUserId is required.'
      );
    }

    let safeUid: string;
    try {
      safeUid = assertSafeIdSegment(callerUserId, 'callerUserId');
    } catch (err) {
      throw new RuntimeServiceError(
        'UNAUTHENTICATED',
        err instanceof Error ? err.message : 'Invalid callerUserId.'
      );
    }

    const userPath = `${FIRESTORE_COLLECTIONS.USERS}/${safeUid}`;
    const userDoc = await store.get<UserDoc>(userPath);
    if (!userDoc) {
      throw new RuntimeServiceError(
        'UNAUTHENTICATED',
        `User profile "${safeUid}" does not exist.`
      );
    }

    const userCheck = validateUserDoc(userDoc);
    if (!userCheck.valid) {
      throw new RuntimeServiceError(
        'VALIDATION_FAILED',
        `Persisted UserDoc "${safeUid}" failed validation: ${userCheck.errors[0]}`
      );
    }

    if (userDoc.status !== 'active') {
      throw new RuntimeServiceError(
        'ACCOUNT_INACTIVE',
        `User account "${safeUid}" has status "${userDoc.status}" and cannot access resources.`
      );
    }

    return { callerUserId: safeUid, user: userDoc };
  }

  /**
   * Steps 1–5 for SCHOOL / WORK tenant-scoped operations.
   * Verifies active user, active target organization matching domain/type,
   * active organization membership, tenant isolation, and RBAC permissions.
   */
  async authorizeOrganizationScope(
    store: ReadableStore,
    caller: SchoolCallerContext | WorkCallerContext,
    requiredPermissions: readonly FocusPermission[]
  ): Promise<AuthorizedOrganizationResult> {
    if (
      !caller ||
      !caller.scope ||
      (caller.scope.domain !== ACCESS_DOMAINS.SCHOOL &&
        caller.scope.domain !== ACCESS_DOMAINS.WORK)
    ) {
      throw new RuntimeServiceError(
        'CROSS_DOMAIN_DENIED',
        'Organization workspace operation requires a valid school or work caller scope.'
      );
    }

    const { user, callerUserId } = await this.requireActiveUser(
      store,
      caller.callerUserId
    );

    const orgId = this.safeIdOrThrow(caller.scope.organizationId, 'organizationId');
    const orgPath = `${FIRESTORE_COLLECTIONS.ORGANIZATIONS}/${orgId}`;
    const orgDoc = await store.get<OrganizationDoc>(orgPath);

    if (!orgDoc) {
      throw new RuntimeServiceError(
        'NOT_FOUND',
        `Organization "${orgId}" was not found.`
      );
    }

    const orgCheck = validateOrganizationDoc(orgDoc);
    if (!orgCheck.valid) {
      throw new RuntimeServiceError(
        'VALIDATION_FAILED',
        `Organization "${orgId}" failed validation: ${orgCheck.errors[0]}`
      );
    }

    const expectedDomain = getOrganizationAccessDomain(orgDoc.type);
    if (
      orgDoc.type === ORGANIZATION_TYPES.PLATFORM ||
      expectedDomain !== caller.scope.domain
    ) {
      throw new RuntimeServiceError(
        'CROSS_DOMAIN_DENIED',
        `Caller domain "${caller.scope.domain}" cannot access "${orgDoc.type}" (${expectedDomain}) organization "${orgId}".`
      );
    }

    if (orgDoc.status !== ORGANIZATION_STATUSES.ACTIVE) {
      throw new RuntimeServiceError(
        'TENANT_INACTIVE',
        `Organization "${orgId}" is "${orgDoc.status}" and cannot be accessed.`
      );
    }

    assertOrganizationAccess(orgDoc, {
      organizationId: orgDoc.id,
      organizationType: orgDoc.type,
      domain: expectedDomain,
    });

    const membership = await this.loadActiveMembership(
      store,
      orgDoc.id,
      callerUserId,
      expectedDomain
    );

    assertSameOrganizationScope(orgDoc.id, orgDoc.type, {
      organizationId: membership.organizationId,
      organizationType: membership.organizationType,
      domain: membership.domain,
    });

    const assignments = this.toRoleAssignments(membership);
    const allowed = hasAllPermissions(
      assignments,
      requiredPermissions,
      caller.scope,
      {
        allowMultipleRoles:
          membership.multiRoleAuthorized === true &&
          caller.allowMultipleRoles !== false,
      }
    );

    if (!allowed) {
      throw new RuntimeServiceError(
        'FORBIDDEN',
        `Caller "${callerUserId}" lacks required permission(s) [${requiredPermissions.join(', ')}] in ${expectedDomain} organization "${orgDoc.id}".`
      );
    }

    return {
      callerUserId,
      user,
      organization: orgDoc,
      membership,
      scope: caller.scope,
    };
  }

  /**
   * Steps 1–5 for global/partner-scoped `PLATFORM` operations.
   * Never bypasses membership or RBAC evaluation against the configured platform
   * governance organization.
   */
  async authorizePlatformScope(
    store: ReadableStore,
    caller: PlatformCallerContext,
    requiredPermissions: readonly FocusPermission[],
    targetPartnerId?: string
  ): Promise<AuthorizedPlatformResult> {
    if (!caller || !caller.scope || caller.scope.domain !== ACCESS_DOMAINS.PLATFORM) {
      throw new RuntimeServiceError(
        'CROSS_DOMAIN_DENIED',
        'Platform operation requires a verified PlatformCallerContext.'
      );
    }

    const { user, callerUserId } = await this.requireActiveUser(
      store,
      caller.callerUserId
    );

    const platformOrgPath = `${FIRESTORE_COLLECTIONS.ORGANIZATIONS}/${this.platformOrganizationId}`;
    const platformOrg = await store.get<OrganizationDoc>(platformOrgPath);
    if (!platformOrg) {
      throw new RuntimeServiceError(
        'NOT_FOUND',
        `Platform root organization "${this.platformOrganizationId}" was not found.`
      );
    }

    const orgCheck = validateOrganizationDoc(platformOrg);
    if (!orgCheck.valid) {
      throw new RuntimeServiceError(
        'VALIDATION_FAILED',
        `Platform organization "${this.platformOrganizationId}" failed validation: ${orgCheck.errors[0]}`
      );
    }

    if (
      platformOrg.type !== ORGANIZATION_TYPES.PLATFORM ||
      platformOrg.domain !== ACCESS_DOMAINS.PLATFORM
    ) {
      throw new RuntimeServiceError(
        'CROSS_DOMAIN_DENIED',
        `Organization "${platformOrg.id}" is not a valid platform governance organization.`
      );
    }

    if (platformOrg.status !== ORGANIZATION_STATUSES.ACTIVE) {
      throw new RuntimeServiceError(
        'TENANT_INACTIVE',
        `Platform organization "${platformOrg.id}" is "${platformOrg.status}".`
      );
    }

    const membership = await this.loadActiveMembership(
      store,
      platformOrg.id,
      callerUserId,
      ACCESS_DOMAINS.PLATFORM
    );

    if (membership.partnerId && caller.scope.partnerId !== membership.partnerId) {
      throw new RuntimeServiceError(
        'FORBIDDEN',
        `Partner-scoped caller must match membership partnerId "${membership.partnerId}".`
      );
    }

    if (
      caller.scope.partnerId &&
      targetPartnerId !== undefined &&
      caller.scope.partnerId !== targetPartnerId
    ) {
      throw new RuntimeServiceError(
        'FORBIDDEN',
        `Partner caller "${caller.scope.partnerId}" cannot access resource owned by partner "${targetPartnerId}".`
      );
    }

    if (
      caller.scope.partnerId &&
      targetPartnerId === undefined &&
      membership.partnerId !== undefined
    ) {
      // Allowed for list/overview queries, which must filter results by caller.scope.partnerId.
    }

    const assignments = this.toRoleAssignments(membership);
    const effectiveScope: PlatformScopeContext = {
      domain: ACCESS_DOMAINS.PLATFORM,
      partnerId: membership.partnerId ?? caller.scope.partnerId,
    };

    const allowed = hasAllPermissions(
      assignments,
      requiredPermissions,
      effectiveScope,
      {
        allowMultipleRoles:
          membership.multiRoleAuthorized === true &&
          caller.allowMultipleRoles !== false,
      }
    );

    if (!allowed) {
      throw new RuntimeServiceError(
        'FORBIDDEN',
        `Platform caller "${callerUserId}" lacks required permission(s) [${requiredPermissions.join(', ')}].`
      );
    }

    return {
      callerUserId,
      user,
      platformOrganization: platformOrg,
      membership,
      scope: effectiveScope,
    };
  }

  /**
   * Type narrowing helper validating an `AuthenticatedCallerContext` belongs
   * strictly to `school` or `work` (rejecting `platform`).
   */
  requireWorkspaceCaller(
    caller: AuthenticatedCallerContext
  ): SchoolCallerContext | WorkCallerContext {
    if (
      caller.scope.domain !== ACCESS_DOMAINS.SCHOOL &&
      caller.scope.domain !== ACCESS_DOMAINS.WORK
    ) {
      throw new RuntimeServiceError(
        'CROSS_DOMAIN_DENIED',
        'Platform caller cannot invoke tenant-isolated workspace operations directly.'
      );
    }
    return caller as SchoolCallerContext | WorkCallerContext;
  }

  private async loadActiveMembership(
    store: ReadableStore,
    organizationId: string,
    userId: string,
    expectedDomain: AccessDomain
  ): Promise<OrganizationMembershipDoc> {
    const membershipPath = buildOrganizationMembershipPath(organizationId, userId);
    const membership = await store.get<OrganizationMembershipDoc>(membershipPath);

    if (!membership) {
      throw new RuntimeServiceError(
        'FORBIDDEN',
        `Caller "${userId}" does not hold a membership in organization "${organizationId}".`
      );
    }

    const check = validateMembershipDoc(membership);
    if (!check.valid) {
      throw new RuntimeServiceError(
        'VALIDATION_FAILED',
        `Membership at "${membershipPath}" failed validation: ${check.errors[0]}`
      );
    }

    if (membership.status !== 'active') {
      throw new RuntimeServiceError(
        'FORBIDDEN',
        `Membership for "${userId}" in organization "${organizationId}" has status "${membership.status}".`
      );
    }

    if (membership.domain !== expectedDomain) {
      throw new RuntimeServiceError(
        'CROSS_DOMAIN_DENIED',
        `Membership domain "${membership.domain}" does not match organization domain "${expectedDomain}".`
      );
    }

    return membership;
  }

  private toRoleAssignments(membership: OrganizationMembershipDoc): RoleAssignment[] {
    return membership.roles.map((role) => {
      if (membership.domain === ACCESS_DOMAINS.PLATFORM) {
        return {
          domain: ACCESS_DOMAINS.PLATFORM,
          partnerId: membership.partnerId,
          role: role as PlatformRole,
        };
      }
      if (membership.domain === ACCESS_DOMAINS.SCHOOL) {
        return {
          domain: ACCESS_DOMAINS.SCHOOL,
          organizationId: membership.organizationId,
          role: role as SchoolRole,
        };
      }
      return {
        domain: ACCESS_DOMAINS.WORK,
        organizationId: membership.organizationId,
        role: role as WorkRole,
      };
    });
  }

  private safeIdOrThrow(value: string, label: string): string {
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
