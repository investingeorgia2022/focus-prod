/**
 * @fileoverview Canonical Firestore collection hierarchy and collision-safe path builders for FOCUS.
 *
 * Key architectural separation:
 * - `organizations/{organizationId}` is the single canonical tenant identity root.
 * - Tenant memberships live strictly inside `organizations/{organizationId}/memberships/{userId}`,
 *   eliminating composite delimiter collisions while preserving O(1) Firestore Security Rules lookups.
 * - SCHOOL operational data lives strictly under `schoolWorkspaces/{schoolId}/...` where
 *   `schoolId === organizationId` and `organization.type === 'school'`.
 * - WORK operational data lives strictly under `workWorkspaces/{companyId}/...` where
 *   `companyId === organizationId` and `organization.type === 'company'`.
 * - Deterministic composite relationship IDs (`parentStudentLinks`, `rosterLinks`, `teamLinks`,
 *   and `idempotencyLocks`) use `:` as a strictly forbidden character inside individual ID segments
 *   so collisions are mathematically impossible.
 */

import { ORGANIZATION_STATUSES, ORGANIZATION_TYPES } from '../organizations/types';
import {
  IdempotencyOperationType,
  PLATFORM_IDEMPOTENCY_OPERATIONS,
  PlatformIdempotencyOperationType,
  WORKSPACE_IDEMPOTENCY_OPERATIONS,
  WorkspaceIdempotencyOperationType,
} from './schemas/focusAndRewards';
import { OrganizationDoc } from './schemas/identity';

/**
 * Top-level Firestore collections.
 * Note: `memberships` is intentionally NOT top-level; it lives under
 * `organizations/{organizationId}/memberships/{userId}`.
 */
export const FIRESTORE_COLLECTIONS = {
  ORGANIZATIONS: 'organizations',
  USERS: 'users',
  ROLE_DEFINITIONS: 'roleDefinitions',
  PERMISSION_DEFINITIONS: 'permissionDefinitions',
  SCHOOL_WORKSPACES: 'schoolWorkspaces',
  WORK_WORKSPACES: 'workWorkspaces',
  SUBSCRIPTION_PLANS: 'subscriptionPlans',
  SUBSCRIPTIONS: 'subscriptions',
  ACTIVE_SUBSCRIPTIONS: 'activeSubscriptions',
  PLATFORM_IDEMPOTENCY_LOCKS: 'platformIdempotencyLocks',
  AUDIT_LOGS: 'auditLogs',
} as const;

/**
 * Subcollections nested strictly inside `organizations/{organizationId}`.
 */
export const ORGANIZATION_SUBCOLLECTIONS = {
  MEMBERSHIPS: 'memberships',
} as const;

/**
 * Subcollections nested strictly inside `schoolWorkspaces/{schoolId}`.
 */
export const SCHOOL_SUBCOLLECTIONS = {
  STRUCTURES: 'structures',
  ROSTER_LINKS: 'rosterLinks',
  PARENT_STUDENT_LINKS: 'parentStudentLinks',
  FOCUS_SESSIONS: 'focusSessions',
  FOCUS_EVENTS: 'focusEvents',
  COIN_ACCOUNTS: 'coinAccounts',
  COIN_LEDGER: 'coinLedger',
  REWARDS: 'rewards',
  REDEMPTIONS: 'redemptions',
  IDEMPOTENCY_LOCKS: 'idempotencyLocks',
} as const;

/**
 * Subcollections nested strictly inside `workWorkspaces/{companyId}`.
 */
export const WORK_SUBCOLLECTIONS = {
  STRUCTURES: 'structures',
  TEAM_LINKS: 'teamLinks',
  FOCUS_SESSIONS: 'focusSessions',
  FOCUS_EVENTS: 'focusEvents',
  COIN_ACCOUNTS: 'coinAccounts',
  COIN_LEDGER: 'coinLedger',
  REWARDS: 'rewards',
  REDEMPTIONS: 'redemptions',
  IDEMPOTENCY_LOCKS: 'idempotencyLocks',
} as const;

export type OrganizationSubcollection =
  (typeof ORGANIZATION_SUBCOLLECTIONS)[keyof typeof ORGANIZATION_SUBCOLLECTIONS];

export type SchoolSubcollection =
  (typeof SCHOOL_SUBCOLLECTIONS)[keyof typeof SCHOOL_SUBCOLLECTIONS];

export type WorkSubcollection =
  (typeof WORK_SUBCOLLECTIONS)[keyof typeof WORK_SUBCOLLECTIONS];

/**
 * Strict segment validation ensuring path safety and preventing delimiter collisions
 * in deterministic composite document IDs:
 * - Non-empty after trim, no leading/trailing whitespace differences
 * - Cannot contain `/`, `:`, or whitespace characters
 * - Cannot equal `.` or `..`
 */
const SAFE_SEGMENT_PATTERN = /^[A-Za-z0-9._-]+$/;

export function assertSafeIdSegment(value: string, label: string): string {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value !== value.trim() ||
    value === '.' ||
    value === '..' ||
    !SAFE_SEGMENT_PATTERN.test(value)
  ) {
    throw new Error(
      `Invalid Firestore ID segment for ${label}: "${String(value)}". Must match ${SAFE_SEGMENT_PATTERN.source} and exclude "/", ":", and whitespace.`
    );
  }
  return value;
}

/**
 * Collision-safe composite ID builder using `:` (forbidden in individual segments).
 */
function buildCollisionSafeCompositeId(
  leftLabel: string,
  leftValue: string,
  rightLabel: string,
  rightValue: string
): string {
  const safeLeft = assertSafeIdSegment(leftValue, leftLabel);
  const safeRight = assertSafeIdSegment(rightValue, rightLabel);
  return `${safeLeft}:${safeRight}`;
}

/**
 * Builds the collection path for tenant memberships:
 * `organizations/{organizationId}/memberships`
 */
export function buildOrganizationMembershipCollectionPath(
  organizationId: string
): string {
  const safeOrgId = assertSafeIdSegment(organizationId, 'organizationId');
  return `${FIRESTORE_COLLECTIONS.ORGANIZATIONS}/${safeOrgId}/${ORGANIZATION_SUBCOLLECTIONS.MEMBERSHIPS}`;
}

/**
 * Builds the canonical, collision-free document path for a user's membership
 * inside one organization:
 * `organizations/{organizationId}/memberships/{userId}`
 */
export function buildOrganizationMembershipPath(
  organizationId: string,
  userId: string
): string {
  const safeUserId = assertSafeIdSegment(userId, 'userId');
  return `${buildOrganizationMembershipCollectionPath(organizationId)}/${safeUserId}`;
}

/**
 * Builds the deterministic document ID `${parentUserId}:${studentUserId}` for
 * `schoolWorkspaces/{schoolId}/parentStudentLinks/{linkId}`.
 */
export function buildParentStudentLinkId(
  parentUserId: string,
  studentUserId: string
): string {
  if (parentUserId === studentUserId) {
    throw new Error('parentUserId and studentUserId must reference distinct users.');
  }
  return buildCollisionSafeCompositeId(
    'parentUserId',
    parentUserId,
    'studentUserId',
    studentUserId
  );
}

/**
 * Builds the deterministic document ID `${structureId}:${userId}` for
 * `schoolWorkspaces/{schoolId}/rosterLinks/{linkId}`.
 */
export function buildRosterLinkId(structureId: string, userId: string): string {
  return buildCollisionSafeCompositeId('structureId', structureId, 'userId', userId);
}

/**
 * Builds the deterministic document ID `${structureId}:${userId}` for
 * `workWorkspaces/{companyId}/teamLinks/{linkId}`.
 */
export function buildTeamLinkId(structureId: string, userId: string): string {
  return buildCollisionSafeCompositeId('structureId', structureId, 'userId', userId);
}

const WORKSPACE_OPERATION_SET = new Set<string>(
  Object.values(WORKSPACE_IDEMPOTENCY_OPERATIONS)
);
const PLATFORM_OPERATION_SET = new Set<string>(
  Object.values(PLATFORM_IDEMPOTENCY_OPERATIONS)
);

/**
 * Builds a deterministic, collision-safe idempotency lock ID:
 * - Workspace operations (`coin_ledger`, `focus_session_finalization`,
 *   `reward_redemption`, `redemption_resolution`) are already tenant-isolated
 *   under `{workspace}/{orgId}/idempotencyLocks` and use `${operation}:${idempotencyKey}`.
 * - Platform/governance operations (`subscription_sync`, `organization_provisioning`,
 *   `membership_provisioning`) reside in `platformIdempotencyLocks` and REQUIRE
 *   `organizationId` in the composite key `${operation}:${organizationId}:${idempotencyKey}`
 *   to prevent cross-tenant and cross-operation collisions.
 */
export function buildIdempotencyLockId(
  operation: WorkspaceIdempotencyOperationType,
  idempotencyKey: string
): string;
export function buildIdempotencyLockId(
  operation: PlatformIdempotencyOperationType,
  idempotencyKey: string,
  organizationId: string
): string;
export function buildIdempotencyLockId(
  operation: IdempotencyOperationType,
  idempotencyKey: string,
  organizationId?: string
): string {
  if (WORKSPACE_OPERATION_SET.has(operation)) {
    return buildCollisionSafeCompositeId(
      'operation',
      operation,
      'idempotencyKey',
      idempotencyKey
    );
  }

  if (PLATFORM_OPERATION_SET.has(operation)) {
    const safeOp = assertSafeIdSegment(operation, 'operation');
    if (typeof organizationId !== 'string' || organizationId.length === 0) {
      throw new Error(
        `Platform idempotency operation "${operation}" requires a non-empty organizationId to prevent cross-tenant collisions.`
      );
    }
    const safeOrgId = assertSafeIdSegment(organizationId, 'organizationId');
    const safeKey = assertSafeIdSegment(idempotencyKey, 'idempotencyKey');
    return `${safeOp}:${safeOrgId}:${safeKey}`;
  }

  throw new Error(`Unsupported idempotency operation "${String(operation)}".`);
}

/**
 * Builds the canonical path for platform/governance idempotency locks:
 * `platformIdempotencyLocks/{operation}:{organizationId}:{idempotencyKey}`
 */
export function buildPlatformIdempotencyLockPath(
  operation: PlatformIdempotencyOperationType,
  organizationId: string,
  idempotencyKey: string
): string {
  const lockId = buildIdempotencyLockId(operation, idempotencyKey, organizationId);
  return `${FIRESTORE_COLLECTIONS.PLATFORM_IDEMPOTENCY_LOCKS}/${lockId}`;
}

/**
 * Builds a Firestore collection path inside an isolated SCHOOL workspace.
 */
export function buildSchoolCollectionPath(
  schoolId: string,
  subcollection: SchoolSubcollection
): string {
  const safeSchoolId = assertSafeIdSegment(schoolId, 'schoolId');
  return `${FIRESTORE_COLLECTIONS.SCHOOL_WORKSPACES}/${safeSchoolId}/${subcollection}`;
}

/**
 * Builds a Firestore document path inside an isolated SCHOOL workspace.
 */
export function buildSchoolDocumentPath(
  schoolId: string,
  subcollection: SchoolSubcollection,
  documentId: string
): string {
  const safeDocId =
    subcollection === SCHOOL_SUBCOLLECTIONS.PARENT_STUDENT_LINKS ||
    subcollection === SCHOOL_SUBCOLLECTIONS.ROSTER_LINKS ||
    subcollection === SCHOOL_SUBCOLLECTIONS.IDEMPOTENCY_LOCKS
      ? validateCompositeDocIdSegment(documentId, subcollection)
      : assertSafeIdSegment(documentId, 'documentId');
  return `${buildSchoolCollectionPath(schoolId, subcollection)}/${safeDocId}`;
}

/**
 * Builds the single canonical FocusCoins account path inside a SCHOOL workspace:
 * `schoolWorkspaces/{schoolId}/coinAccounts/{userId}`
 */
export function buildSchoolCoinAccountPath(schoolId: string, userId: string): string {
  const safeUserId = assertSafeIdSegment(userId, 'userId');
  return `${buildSchoolCollectionPath(schoolId, SCHOOL_SUBCOLLECTIONS.COIN_ACCOUNTS)}/${safeUserId}`;
}

/**
 * Builds a Firestore collection path inside an isolated WORK workspace.
 */
export function buildWorkCollectionPath(
  companyId: string,
  subcollection: WorkSubcollection
): string {
  const safeCompanyId = assertSafeIdSegment(companyId, 'companyId');
  return `${FIRESTORE_COLLECTIONS.WORK_WORKSPACES}/${safeCompanyId}/${subcollection}`;
}

/**
 * Builds a Firestore document path inside an isolated WORK workspace.
 */
export function buildWorkDocumentPath(
  companyId: string,
  subcollection: WorkSubcollection,
  documentId: string
): string {
  const safeDocId =
    subcollection === WORK_SUBCOLLECTIONS.TEAM_LINKS ||
    subcollection === WORK_SUBCOLLECTIONS.IDEMPOTENCY_LOCKS
      ? validateCompositeDocIdSegment(documentId, subcollection)
      : assertSafeIdSegment(documentId, 'documentId');
  return `${buildWorkCollectionPath(companyId, subcollection)}/${safeDocId}`;
}

/**
 * Builds the single canonical FocusCoins account path inside a WORK workspace:
 * `workWorkspaces/{companyId}/coinAccounts/{userId}`
 */
export function buildWorkCoinAccountPath(companyId: string, userId: string): string {
  const safeUserId = assertSafeIdSegment(userId, 'userId');
  return `${buildWorkCollectionPath(companyId, WORK_SUBCOLLECTIONS.COIN_ACCOUNTS)}/${safeUserId}`;
}

/**
 * Builds the single-active-subscription pointer path for an organization:
 * `activeSubscriptions/{organizationId}`
 */
export function buildActiveSubscriptionPath(organizationId: string): string {
  const safeOrgId = assertSafeIdSegment(organizationId, 'organizationId');
  return `${FIRESTORE_COLLECTIONS.ACTIVE_SUBSCRIPTIONS}/${safeOrgId}`;
}

/**
 * Resolves the canonical workspace root path from an `OrganizationDoc`, enforcing:
 * - `organization.status === 'active'`
 * - `organization.type === 'school'` -> `schoolWorkspaces/{organization.id}`
 * - `organization.type === 'company'` -> `workWorkspaces/{organization.id}`
 * - Rejects `platform` organizations (which have no operational school/work workspace).
 */
export function resolveCanonicalWorkspaceRoot(
  organization: Pick<OrganizationDoc, 'id' | 'type' | 'domain' | 'status'>
): string {
  const safeOrgId = assertSafeIdSegment(organization.id, 'organization.id');

  if (organization.status !== ORGANIZATION_STATUSES.ACTIVE) {
    throw new Error(
      `Organization "${safeOrgId}" has status "${organization.status}" and cannot access workspace paths.`
    );
  }

  if (
    organization.type === ORGANIZATION_TYPES.SCHOOL &&
    organization.domain === 'school'
  ) {
    return `${FIRESTORE_COLLECTIONS.SCHOOL_WORKSPACES}/${safeOrgId}`;
  }

  if (
    organization.type === ORGANIZATION_TYPES.COMPANY &&
    organization.domain === 'work'
  ) {
    return `${FIRESTORE_COLLECTIONS.WORK_WORKSPACES}/${safeOrgId}`;
  }

  throw new Error(
    `Organization "${safeOrgId}" (${organization.type}/${organization.domain}) does not map to a SCHOOL or WORK workspace.`
  );
}

function validateCompositeDocIdSegment(docId: string, label: string): string {
  const parts = docId.split(':');
  if (parts.length !== 2) {
    throw new Error(
      `Composite document ID for ${label} must have exactly two ":"-separated segments, received "${docId}".`
    );
  }
  const left = assertSafeIdSegment(parts[0], `${label}.left`);
  const right = assertSafeIdSegment(parts[1], `${label}.right`);
  return `${left}:${right}`;
}
