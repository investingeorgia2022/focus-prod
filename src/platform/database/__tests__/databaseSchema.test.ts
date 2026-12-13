/**
 * @fileoverview Behavioral unit tests for FOCUS Firestore collection paths,
 * persisted-document validators, historical integrity, redemption transitions,
 * subscription consistency, and caller-scoped repository contracts.
 *
 * Run via: `npx tsx src/platform/database/__tests__/databaseSchema.test.ts`
 * Note: Uses purely in-memory synthetic inputs inside test assertions only;
 * no live database or fake seed records exist in the application.
 */

import { ACCESS_DOMAINS } from '../../access/domains';
import { SCHOOL_PERMISSIONS } from '../../access/permissions';
import { ROLE_PERMISSION_MATRIX } from '../../access/rolePermissions';
import { PLATFORM_ROLES, SCHOOL_ROLES, WORK_ROLES } from '../../access/roles';
import {
  AuthenticatedCallerContext,
  OrganizationRepository,
  PlatformCallerContext,
  SchoolCallerContext,
  WorkCallerContext,
  canOrganizationAccessResource,
} from '../../organizations';
import { ORGANIZATION_STATUSES, ORGANIZATION_TYPES } from '../../organizations/types';
import {
  ActiveOrganizationSubscriptionDoc,
  FIRESTORE_COLLECTIONS,
  FocusCoinAccountDoc,
  FocusSessionDoc,
  IdentityRepositoryContracts,
  ORGANIZATION_SUBCOLLECTIONS,
  OrganizationDoc,
  PLATFORM_IDEMPOTENCY_OPERATIONS,
  PlatformIdempotencyLockDoc,
  RewardRedemptionDoc,
  SCHOOL_SUBCOLLECTIONS,
  SchoolFocusRepository,
  SubscriptionDoc,
  SubscriptionPlanDoc,
  TRUSTED_BACKEND_OPERATIONS,
  TrustedFocusCoinLedgerService,
  TrustedRedemptionService,
  TrustedSubscriptionService,
  WORKSPACE_IDEMPOTENCY_OPERATIONS,
  WORK_SUBCOLLECTIONS,
  WorkFocusRepository,
  assertSafeIdSegment,
  buildActiveSubscriptionPath,
  buildIdempotencyLockId,
  buildOrganizationMembershipCollectionPath,
  buildOrganizationMembershipPath,
  buildParentStudentLinkId,
  buildPlatformIdempotencyLockPath,
  buildRosterLinkId,
  buildSchoolCoinAccountPath,
  buildSchoolCollectionPath,
  buildSchoolDocumentPath,
  buildTeamLinkId,
  buildWorkCoinAccountPath,
  buildWorkCollectionPath,
  buildWorkDocumentPath,
  resolveCanonicalWorkspaceRoot,
  validateActiveOrganizationSubscriptionDoc,
  validateAuditLogDoc,
  validateCoinAccountDoc,
  validateCoinLedgerEntryAgainstAccount,
  validateCoinLedgerEntryDoc,
  validateCompanyStructureUnitDoc,
  validateCompanyTeamLinkDoc,
  validateFocusEventDoc,
  validateFocusSessionDeletion,
  validateFocusSessionDoc,
  validateFocusSessionFinalization,
  validateFocusSessionMutation,
  validateIdempotencyLockDoc,
  validateMembershipDoc,
  validateOrganizationDoc,
  validateOrganizationSubscriptionConsistency,
  validateParentStudentLinkDoc,
  validatePermissionDefinitionDoc,
  validatePlatformIdempotencyLockDoc,
  validateRewardCatalogItemDoc,
  validateRewardRedemptionDoc,
  validateRewardRedemptionTransition,
  validateRoleDefinitionDoc,
  validateSchoolRosterLinkDoc,
  validateSchoolStructureUnitDoc,
  validateSubscriptionDoc,
  validateSubscriptionPlanDoc,
  validateTenantOwnership,
  validateUserDoc,
  validateWorkspaceOwnership,
} from '../index';

interface TestResult {
  name: string;
  passed: boolean;
  error?: string;
}

const results: TestResult[] = [];
const BASE_META = {
  createdAt: '2026-11-24T12:00:00Z',
  updatedAt: '2026-11-24T12:00:00Z',
  schemaVersion: 1,
} as const;

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(
      `${message} (expected: ${String(expected)}, actual: ${String(actual)})`
    );
  }
}

function assertThrows(fn: () => void, message: string): void {
  let threw = false;
  try {
    fn();
  } catch {
    threw = true;
  }
  assert(threw, message);
}

function runTest(name: string, fn: () => void): void {
  try {
    fn();
    results.push({ name, passed: true });
    console.log(`PASS: ${name}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    results.push({ name, passed: false, error: message });
    console.error(`FAIL: ${name} -> ${message}`);
  }
}

// 1. Persisted metadata enforcement
runTest('rejects missing createdAt, updatedAt, schemaVersion, and inverted timestamps on persisted docs', () => {
  const missingMetaUser = validateUserDoc({
    id: 'user-1',
    displayName: 'Test User',
    preferredLocale: 'en',
    status: 'active',
  });
  assert(
    !missingMetaUser.valid && missingMetaUser.errors.length >= 3,
    'UserDoc without createdAt, updatedAt, schemaVersion must fail'
  );

  const invertedDatesUser = validateUserDoc({
    id: 'user-1',
    displayName: 'Test User',
    preferredLocale: 'en',
    status: 'active',
    createdAt: '2026-11-24T13:00:00Z',
    updatedAt: '2026-11-24T12:00:00Z',
    schemaVersion: 1,
  });
  assert(!invertedDatesUser.valid, 'updatedAt < createdAt must fail');

  const missingMetaReward = validateRewardCatalogItemDoc({
    id: 'rew-1',
    organizationId: 'school-1',
    organizationType: ORGANIZATION_TYPES.SCHOOL,
    domain: ACCESS_DOMAINS.SCHOOL,
    createdBy: 'admin-1',
    title: 'Reward',
    coinCost: 50,
    active: true,
  });
  assert(
    !missingMetaReward.valid,
    'RewardCatalogItemDoc without persisted metadata must fail'
  );
});

// 2. Memberships, deterministic relationship IDs, and partnerId domain restrictions
runTest('enforces membership status, multiRoleAuthorized boolean, partnerId domain rules, and collision-free relationship IDs', () => {
  assert(
    !('MEMBERSHIPS' in FIRESTORE_COLLECTIONS),
    'memberships must not be top-level'
  );
  assertEqual(
    ORGANIZATION_SUBCOLLECTIONS.MEMBERSHIPS,
    'memberships',
    'memberships lives under organizations subcollections'
  );
  assertEqual(
    buildOrganizationMembershipPath('school-1', 'user-1'),
    'organizations/school-1/memberships/user-1',
    'Canonical organization-scoped membership path'
  );
  assert(
    buildOrganizationMembershipPath('org_a', '1') !==
      buildOrganizationMembershipPath('org', 'a_1'),
    'Underscored org/user pairs cannot collide'
  );

  const missingStatusAndFlag = validateMembershipDoc({
    id: 'user-1',
    organizationId: 'school-1',
    organizationType: ORGANIZATION_TYPES.SCHOOL,
    domain: ACCESS_DOMAINS.SCHOOL,
    userId: 'user-1',
    roles: [SCHOOL_ROLES.TEACHER],
    assignedBy: 'admin-1',
    ...BASE_META,
  });
  assert(
    !missingStatusAndFlag.valid,
    'Membership missing status and multiRoleAuthorized must fail'
  );

  const nonBooleanFlag = validateMembershipDoc({
    id: 'user-1',
    organizationId: 'school-1',
    organizationType: ORGANIZATION_TYPES.SCHOOL,
    domain: ACCESS_DOMAINS.SCHOOL,
    userId: 'user-1',
    roles: [SCHOOL_ROLES.TEACHER],
    multiRoleAuthorized: 'yes' as unknown as boolean,
    status: 'active',
    assignedBy: 'admin-1',
    ...BASE_META,
  });
  assert(
    !nonBooleanFlag.valid,
    'Membership with non-boolean multiRoleAuthorized must fail'
  );

  const partnerIdOnSchool = validateMembershipDoc({
    id: 'user-1',
    organizationId: 'school-1',
    organizationType: ORGANIZATION_TYPES.SCHOOL,
    domain: ACCESS_DOMAINS.SCHOOL,
    userId: 'user-1',
    roles: [SCHOOL_ROLES.SCHOOL_ADMIN],
    multiRoleAuthorized: false,
    status: 'active',
    assignedBy: 'platform-admin',
    partnerId: 'partner-il',
    ...BASE_META,
  });
  assert(
    !partnerIdOnSchool.valid,
    'partnerId must be rejected on SCHOOL memberships'
  );

  const partnerIdOnWork = validateMembershipDoc({
    id: 'user-2',
    organizationId: 'company-1',
    organizationType: ORGANIZATION_TYPES.COMPANY,
    domain: ACCESS_DOMAINS.WORK,
    userId: 'user-2',
    roles: [WORK_ROLES.COMPANY_ADMIN],
    multiRoleAuthorized: false,
    status: 'active',
    assignedBy: 'platform-admin',
    partnerId: 'partner-il',
    ...BASE_META,
  });
  assert(
    !partnerIdOnWork.valid,
    'partnerId must be rejected on WORK memberships'
  );

  const validPlatformPartnerMembership = validateMembershipDoc({
    id: 'partner-user-1',
    organizationId: 'platform-root',
    organizationType: ORGANIZATION_TYPES.PLATFORM,
    domain: ACCESS_DOMAINS.PLATFORM,
    userId: 'partner-user-1',
    roles: [PLATFORM_ROLES.PARTNER_ADMIN],
    multiRoleAuthorized: false,
    status: 'active',
    assignedBy: 'system',
    partnerId: 'partner-il',
    ...BASE_META,
  });
  assert(
    validPlatformPartnerMembership.valid,
    'Platform membership with partnerId passes'
  );

  // Deterministic relationship IDs reject mismatches and ":" or "/" injection
  assertThrows(() => assertSafeIdSegment('bad:id', 'test'), '":" forbidden in segments');
  assertThrows(() => assertSafeIdSegment('bad/id', 'test'), '"/" forbidden in segments');
  assertThrows(
    () => buildParentStudentLinkId('same-user', 'same-user'),
    'Self-linked parent/student rejected'
  );

  assert(
    !validateParentStudentLinkDoc({
      id: 'arbitrary-link-id',
      organizationId: 'school-1',
      organizationType: ORGANIZATION_TYPES.SCHOOL,
      domain: ACCESS_DOMAINS.SCHOOL,
      createdBy: 'admin-1',
      parentUserId: 'parent-1',
      studentUserId: 'student-1',
      verificationStatus: 'verified',
      ...BASE_META,
    }).valid,
    'ParentStudentLinkDoc with non-deterministic ID must fail'
  );

  assert(
    !validateSchoolRosterLinkDoc({
      id: 'wrong-id',
      organizationId: 'school-1',
      organizationType: ORGANIZATION_TYPES.SCHOOL,
      domain: ACCESS_DOMAINS.SCHOOL,
      createdBy: 'admin-1',
      structureId: 'class-1',
      userId: 'student-1',
      memberRole: 'school:student',
      active: true,
      ...BASE_META,
    }).valid,
    'SchoolRosterLinkDoc with non-deterministic ID must fail'
  );

  assert(
    !validateCompanyTeamLinkDoc({
      id: 'wrong-id',
      organizationId: 'company-1',
      organizationType: ORGANIZATION_TYPES.COMPANY,
      domain: ACCESS_DOMAINS.WORK,
      createdBy: 'admin-1',
      structureId: 'team-1',
      userId: 'emp-1',
      memberRole: 'work:employee',
      active: true,
      ...BASE_META,
    }).valid,
    'CompanyTeamLinkDoc with non-deterministic ID must fail'
  );

  assert(
    !validateIdempotencyLockDoc({
      id: 'wrong-lock-id',
      organizationId: 'school-1',
      organizationType: ORGANIZATION_TYPES.SCHOOL,
      domain: ACCESS_DOMAINS.SCHOOL,
      createdBy: 'system',
      operation: 'coin_ledger',
      idempotencyKey: 'idem-1',
      userId: 'student-1',
      callerUserId: 'system',
      callerDomain: 'school',
      targetDocumentId: 'entry-1',
      ...BASE_META,
    }).valid,
    'IdempotencyLockDoc with non-deterministic ID must fail'
  );
});

// 3. Inactive organization access rejection & workspace isolation
runTest('rejects inactive or platform organizations from workspace resolution and scoped access', () => {
  const inactiveSchoolOrg: OrganizationDoc = {
    id: 'school-1',
    type: ORGANIZATION_TYPES.SCHOOL,
    domain: ACCESS_DOMAINS.SCHOOL,
    name: 'Inactive School',
    countryCode: 'IL',
    status: ORGANIZATION_STATUSES.INACTIVE,
    settings: {
      defaultLocale: 'he',
      supportedLocales: ['he', 'en'],
      timezone: 'Asia/Jerusalem',
      rtlEnabled: true,
    },
    ...BASE_META,
  };

  assertThrows(
    () => resolveCanonicalWorkspaceRoot(inactiveSchoolOrg),
    'Inactive organization cannot resolve workspace root'
  );

  const accessDecision = canOrganizationAccessResource(inactiveSchoolOrg, {
    organizationId: 'school-1',
    organizationType: ORGANIZATION_TYPES.SCHOOL,
    domain: ACCESS_DOMAINS.SCHOOL,
  });
  assert(
    !accessDecision.allowed,
    'Inactive organization must be denied even for its own scoped resource'
  );

  assertThrows(
    () =>
      resolveCanonicalWorkspaceRoot({
        id: 'platform-1',
        type: ORGANIZATION_TYPES.PLATFORM,
        domain: ACCESS_DOMAINS.PLATFORM,
        status: ORGANIZATION_STATUSES.ACTIVE,
      }),
    'Platform org must never resolve to SCHOOL or WORK workspace'
  );

  assertEqual(
    resolveCanonicalWorkspaceRoot({
      id: 'school-1',
      type: ORGANIZATION_TYPES.SCHOOL,
      domain: ACCESS_DOMAINS.SCHOOL,
      status: ORGANIZATION_STATUSES.ACTIVE,
    }),
    'schoolWorkspaces/school-1',
    'Active school resolves to canonical schoolWorkspaces root'
  );
  assertEqual(
    buildSchoolCollectionPath('school-1', SCHOOL_SUBCOLLECTIONS.STRUCTURES),
    'schoolWorkspaces/school-1/structures',
    'School structures path'
  );
  assertEqual(
    buildWorkCollectionPath('company-1', WORK_SUBCOLLECTIONS.STRUCTURES),
    'workWorkspaces/company-1/structures',
    'Work structures path'
  );
});

// 4. FocusSession mutation/finalization/deletion & FocusEvent parent validation
runTest('enforces FocusSession immutability, state monotonicity, deletion protection, and full FocusEvent parent validation', () => {
  const invalidEndedBeforeStarted = validateFocusSessionDoc({
    id: 'sess-bad-1',
    organizationId: 'school-1',
    organizationType: ORGANIZATION_TYPES.SCHOOL,
    domain: ACCESS_DOMAINS.SCHOOL,
    createdBy: 'student-1',
    userId: 'student-1',
    status: 'completed',
    targetDurationSeconds: 1500,
    elapsedFocusedSeconds: 1500,
    startedAt: '2026-11-24T12:30:00Z',
    endedAt: '2026-11-24T12:00:00Z',
    ...BASE_META,
  });
  assert(
    !invalidEndedBeforeStarted.valid,
    'FocusSession with endedAt < startedAt must fail'
  );

  const invalidValidatedBeforeEnded = validateFocusSessionDoc({
    id: 'sess-bad-2',
    organizationId: 'school-1',
    organizationType: ORGANIZATION_TYPES.SCHOOL,
    domain: ACCESS_DOMAINS.SCHOOL,
    createdBy: 'student-1',
    userId: 'student-1',
    status: 'completed',
    targetDurationSeconds: 1500,
    elapsedFocusedSeconds: 1500,
    startedAt: '2026-11-24T12:00:00Z',
    endedAt: '2026-11-24T12:25:00Z',
    validatedAt: '2026-11-24T12:20:00Z',
    ...BASE_META,
  });
  assert(
    !invalidValidatedBeforeEnded.valid,
    'FocusSession with validatedAt < endedAt must fail'
  );

  const activeSession: FocusSessionDoc = {
    id: 'sess-active',
    organizationId: 'school-1',
    organizationType: ORGANIZATION_TYPES.SCHOOL,
    domain: ACCESS_DOMAINS.SCHOOL,
    createdBy: 'student-1',
    userId: 'student-1',
    status: 'active',
    targetDurationSeconds: 1500,
    elapsedFocusedSeconds: 300,
    startedAt: '2026-11-24T12:00:00Z',
    ...BASE_META,
  };

  // All immutable fields rejected (including startedAt, id, createdBy, organizationType)
  for (const [label, patch] of [
    ['id', { id: 'sess-renamed' }],
    ['organizationId', { organizationId: 'school-2' }],
    ['organizationType', { organizationType: ORGANIZATION_TYPES.COMPANY as never }],
    ['domain', { domain: ACCESS_DOMAINS.WORK as never }],
    ['userId', { userId: 'student-2' }],
    ['createdBy', { createdBy: 'other-user' }],
    ['createdAt', { createdAt: '2026-11-24T11:00:00Z' }],
    ['startedAt', { startedAt: '2026-11-24T11:30:00Z' }],
  ] as const) {
    assert(
      !validateFocusSessionMutation(activeSession, patch).valid,
      `FocusSession immutable field "${label}" mutation must be rejected`
    );
  }

  // Clearing immutable fields with undefined must fail
  for (const field of [
    'id',
    'organizationId',
    'organizationType',
    'domain',
    'userId',
    'createdBy',
    'createdAt',
    'startedAt',
  ] as const) {
    assert(
      !validateFocusSessionMutation(activeSession, { [field]: undefined }).valid,
      `Clearing immutable FocusSession field "${field}" with undefined must be rejected`
    );
  }

  // Arbitrary validatedAt assignment through ordinary mutation must fail
  assert(
    !validateFocusSessionMutation(activeSession, {
      status: 'completed',
      endedAt: '2026-11-24T12:25:00Z',
      validatedAt: '2026-11-24T12:25:05Z',
    }).valid,
    'Arbitrary validatedAt assignment via validateFocusSessionMutation must be rejected'
  );

  // Decreasing elapsedFocusedSeconds must fail
  assert(
    !validateFocusSessionMutation(activeSession, {
      elapsedFocusedSeconds: 120,
    }).valid,
    'Decreasing elapsedFocusedSeconds must be rejected'
  );

  // Completed/cancelled status regression must fail (even before validatedAt)
  const completedUnvalidated: FocusSessionDoc = {
    ...activeSession,
    id: 'sess-completed-unval',
    status: 'completed',
    elapsedFocusedSeconds: 1500,
    endedAt: '2026-11-24T12:25:00Z',
  };
  assert(
    !validateFocusSessionMutation(completedUnvalidated, {
      status: 'active',
      endedAt: undefined,
    }).valid,
    'Completed session returning to active must be rejected'
  );
  assert(
    !validateFocusSessionMutation(
      { ...completedUnvalidated, status: 'cancelled' },
      { status: 'paused', endedAt: undefined }
    ).valid,
    'Cancelled session returning to paused must be rejected'
  );

  // Trusted finalization succeeds, and subsequent mutation or re-finalization fails
  assert(
    validateFocusSessionFinalization(activeSession, {
      status: 'completed',
      elapsedFocusedSeconds: 1500,
      endedAt: '2026-11-24T12:25:00Z',
      validatedAt: '2026-11-24T12:25:05Z',
      updatedAt: '2026-11-24T12:25:05Z',
    }).valid,
    'Trusted finalization with valid bounds and server validatedAt passes'
  );

  const validatedSession: FocusSessionDoc = {
    ...activeSession,
    id: 'sess-validated',
    status: 'completed',
    elapsedFocusedSeconds: 1500,
    endedAt: '2026-11-24T12:25:00Z',
    validatedAt: '2026-11-24T12:25:05Z',
  };
  assert(
    !validateFocusSessionMutation(validatedSession, { elapsedFocusedSeconds: 999 }).valid,
    'Validated session cannot be mutated'
  );
  assert(
    !validateFocusSessionFinalization(validatedSession, {
      status: 'completed',
      endedAt: '2026-11-24T12:25:00Z',
      validatedAt: '2026-11-24T12:26:00Z',
      updatedAt: '2026-11-24T12:26:00Z',
    }).valid,
    'Validated session cannot be re-finalized'
  );

  // Deletion protection rejects validated, finalized, and active/historical sessions
  assert(
    !validateFocusSessionDeletion(validatedSession).valid,
    'Deletion of validated session must fail'
  );
  assert(
    !validateFocusSessionDeletion(completedUnvalidated).valid,
    'Deletion of finalized session must fail'
  );
  assert(
    !validateFocusSessionDeletion(activeSession).valid,
    'Deletion of historically active session must fail'
  );

  // FocusEvent validation: missing parent, malformed parent, missing parent metadata, pre-start, mismatches, finalized
  const baseEvent = {
    id: 'evt-1',
    organizationId: 'school-1',
    organizationType: ORGANIZATION_TYPES.SCHOOL,
    domain: ACCESS_DOMAINS.SCHOOL,
    createdBy: 'student-1',
    sessionId: 'sess-active',
    userId: 'student-1',
    eventType: 'session_paused' as const,
    occurredAt: '2026-11-24T12:05:00Z',
    ...BASE_META,
  };

  assert(
    !validateFocusEventDoc(baseEvent, undefined as unknown as FocusSessionDoc).valid,
    'FocusEvent without parent session context must fail'
  );

  const malformedParent = {
    ...activeSession,
    targetDurationSeconds: -50,
  };
  assert(
    !validateFocusEventDoc(baseEvent, malformedParent).valid,
    'FocusEvent with malformed parent session must fail'
  );

  const missingMetaParent = {
    id: 'sess-active',
    organizationId: 'school-1',
    organizationType: ORGANIZATION_TYPES.SCHOOL,
    domain: ACCESS_DOMAINS.SCHOOL,
    createdBy: 'student-1',
    userId: 'student-1',
    status: 'active',
    targetDurationSeconds: 1500,
    elapsedFocusedSeconds: 300,
    startedAt: '2026-11-24T12:00:00Z',
  } as unknown as FocusSessionDoc;
  assert(
    !validateFocusEventDoc(baseEvent, missingMetaParent).valid,
    'FocusEvent with parent session missing metadata must fail'
  );

  assert(
    !validateFocusEventDoc(
      { ...baseEvent, occurredAt: '2026-11-24T11:59:00Z' },
      activeSession
    ).valid,
    'FocusEvent occurring before parent startedAt must fail'
  );

  assert(
    !validateFocusEventDoc(
      { ...baseEvent, organizationId: 'school-2' },
      activeSession
    ).valid,
    'FocusEvent from different organizationId than parent session must fail'
  );

  assert(
    !validateFocusEventDoc(
      {
        ...baseEvent,
        organizationType: ORGANIZATION_TYPES.COMPANY as never,
        domain: ACCESS_DOMAINS.WORK as never,
      },
      activeSession
    ).valid,
    'FocusEvent with wrong organizationType/domain vs parent session must fail'
  );

  assert(
    !validateFocusEventDoc(
      { ...baseEvent, userId: 'student-2', createdBy: 'student-2' },
      activeSession
    ).valid,
    'FocusEvent with different userId than parent session must fail'
  );

  assert(
    !validateFocusEventDoc(
      { ...baseEvent, sessionId: 'sess-other' },
      activeSession
    ).valid,
    'FocusEvent with wrong sessionId vs parent session must fail'
  );

  assert(
    !validateFocusEventDoc(
      { ...baseEvent, sessionId: 'sess-validated', occurredAt: '2026-11-24T12:26:00Z' },
      validatedSession
    ).valid,
    'Cannot append FocusEvent to finalized/validated session'
  );

  assert(
    !validateFocusEventDoc(
      { ...baseEvent, sessionId: 'sess-completed-unval', occurredAt: '2026-11-24T12:25:00Z' },
      completedUnvalidated
    ).valid,
    'Cannot append FocusEvent to finalized (completed) parent session'
  );

  assert(
    validateFocusEventDoc(baseEvent, activeSession).valid,
    'Valid FocusEvent on active session passes'
  );
});

// 5. FocusCoins validation: non-integer amounts, self-referencing reversals, safe IDs, cross-doc account consistency
runTest('validates FocusCoins integer amounts, self-referencing reversals, safe relatedLedgerEntryId, and cross-doc account matching', () => {
  assertEqual(
    buildSchoolCoinAccountPath('school-1', 'student-1'),
    'schoolWorkspaces/school-1/coinAccounts/student-1',
    'Canonical SCHOOL coinAccount path'
  );
  assertEqual(
    buildWorkCoinAccountPath('company-1', 'emp-1'),
    'workWorkspaces/company-1/coinAccounts/emp-1',
    'Canonical WORK coinAccount path'
  );
  assertEqual(
    buildWorkDocumentPath('company-1', WORK_SUBCOLLECTIONS.COIN_LEDGER, 'entry-1'),
    'workWorkspaces/company-1/coinLedger/entry-1',
    'Canonical WORK coinLedger path'
  );

  const workAccount: FocusCoinAccountDoc = {
    id: 'emp-1',
    organizationId: 'company-1',
    organizationType: ORGANIZATION_TYPES.COMPANY,
    domain: ACCESS_DOMAINS.WORK,
    createdBy: 'system',
    userId: 'emp-1',
    pointUnit: 'internal_points',
    currentBalance: 100,
    lifetimeEarned: 150,
    lifetimeRedeemed: 50,
    ...BASE_META,
  };
  assert(validateCoinAccountDoc(workAccount).valid, 'Valid WORK coinAccount passes');

  // Non-integer ledger amount
  assert(
    !validateCoinLedgerEntryDoc({
      id: 'entry-frac',
      organizationId: 'company-1',
      organizationType: ORGANIZATION_TYPES.COMPANY,
      domain: ACCESS_DOMAINS.WORK,
      createdBy: 'system',
      accountId: 'emp-1',
      userId: 'emp-1',
      entryType: 'credit',
      amount: 12.5,
      balanceAfter: 112,
      sourceType: 'focus_session',
      idempotencyKey: 'idem-frac',
      ...BASE_META,
    }).valid,
    'Non-integer ledger amount must fail'
  );

  // Self-referencing reversal
  assert(
    !validateCoinLedgerEntryDoc({
      id: 'entry-self-rev',
      organizationId: 'company-1',
      organizationType: ORGANIZATION_TYPES.COMPANY,
      domain: ACCESS_DOMAINS.WORK,
      createdBy: 'system',
      accountId: 'emp-1',
      userId: 'emp-1',
      entryType: 'reversal',
      amount: 10,
      balanceAfter: 90,
      sourceType: 'reversal',
      relatedLedgerEntryId: 'entry-self-rev',
      idempotencyKey: 'idem-self-rev',
      ...BASE_META,
    }).valid,
    'Self-referencing reversal must fail'
  );

  // Unsafe relatedLedgerEntryId containing ":"
  assert(
    !validateCoinLedgerEntryDoc({
      id: 'entry-unsafe-rev',
      organizationId: 'company-1',
      organizationType: ORGANIZATION_TYPES.COMPANY,
      domain: ACCESS_DOMAINS.WORK,
      createdBy: 'system',
      accountId: 'emp-1',
      userId: 'emp-1',
      entryType: 'reversal',
      amount: 10,
      balanceAfter: 90,
      sourceType: 'reversal',
      relatedLedgerEntryId: 'bad:ref',
      idempotencyKey: 'idem-unsafe-rev',
      ...BASE_META,
    }).valid,
    'Reversal with unsafe relatedLedgerEntryId must fail'
  );

  // Cross-document ledger-to-account check
  const crossOrgLedger = {
    id: 'entry-other-org',
    organizationId: 'company-2',
    organizationType: ORGANIZATION_TYPES.COMPANY,
    domain: ACCESS_DOMAINS.WORK,
    createdBy: 'system',
    accountId: 'emp-1',
    userId: 'emp-1',
    entryType: 'credit' as const,
    amount: 25,
    balanceAfter: 125,
    sourceType: 'focus_session',
    idempotencyKey: 'idem-other-org',
    ...BASE_META,
  };
  assert(
    !validateCoinLedgerEntryAgainstAccount(crossOrgLedger, workAccount).valid,
    'Ledger entry from another organization must fail cross-document account check'
  );

  const validLedger = {
    id: 'entry-ok',
    organizationId: 'company-1',
    organizationType: ORGANIZATION_TYPES.COMPANY,
    domain: ACCESS_DOMAINS.WORK,
    createdBy: 'system',
    accountId: 'emp-1',
    userId: 'emp-1',
    entryType: 'credit' as const,
    amount: 25,
    balanceAfter: 125,
    sourceType: 'focus_session',
    sourceEntityId: 'sess-work-1',
    idempotencyKey: 'idem-ok',
    ...BASE_META,
  };
  assert(
    validateCoinLedgerEntryAgainstAccount(validLedger, workAccount).valid,
    'Matched ledger entry and account passes cross-document validation'
  );

  // Optional sourceEntityId rejects unsafe segments
  assert(
    !validateCoinLedgerEntryDoc({
      ...validLedger,
      sourceEntityId: 'bad:entity/id',
    }).valid,
    'Ledger entry with unsafe optional sourceEntityId must fail'
  );
  assert(
    !validateCoinLedgerEntryDoc({
      ...validLedger,
      sourceEntityId: '   ',
    }).valid,
    'Ledger entry with whitespace optional sourceEntityId must fail'
  );
});

// 6. RewardRedemption validation & state transitions
runTest('enforces RewardRedemption account/user consistency, idempotencyKey, human resolution, and terminal state immutability', () => {
  assert(
    !validateRewardRedemptionDoc({
      id: 'red-bad-acc',
      organizationId: 'school-1',
      organizationType: ORGANIZATION_TYPES.SCHOOL,
      domain: ACCESS_DOMAINS.SCHOOL,
      createdBy: 'student-1',
      rewardId: 'rew-1',
      accountId: 'other-account',
      userId: 'student-1',
      coinCostSnapshot: 50,
      idempotencyKey: 'idem-red-1',
      status: 'requested',
      requestedAt: '2026-11-24T12:00:00Z',
      ...BASE_META,
    }).valid,
    'RewardRedemption with accountId !== userId must fail'
  );

  assert(
    !validateRewardRedemptionDoc({
      id: 'red-no-idem',
      organizationId: 'school-1',
      organizationType: ORGANIZATION_TYPES.SCHOOL,
      domain: ACCESS_DOMAINS.SCHOOL,
      createdBy: 'student-1',
      rewardId: 'rew-1',
      accountId: 'student-1',
      userId: 'student-1',
      coinCostSnapshot: 50,
      idempotencyKey: '   ',
      status: 'requested',
      requestedAt: '2026-11-24T12:00:00Z',
      ...BASE_META,
    }).valid,
    'RewardRedemption without valid idempotencyKey must fail'
  );

  const requestedRedemption: RewardRedemptionDoc = {
    id: 'red-1',
    organizationId: 'school-1',
    organizationType: ORGANIZATION_TYPES.SCHOOL,
    domain: ACCESS_DOMAINS.SCHOOL,
    createdBy: 'student-1',
    rewardId: 'rew-1',
    accountId: 'student-1',
    userId: 'student-1',
    coinCostSnapshot: 50,
    idempotencyKey: 'idem-red-ok',
    ledgerEntryId: 'entry-debit-1',
    status: 'requested',
    requestedAt: '2026-11-24T12:00:00Z',
    ...BASE_META,
  };
  assert(validateRewardRedemptionDoc(requestedRedemption).valid, 'Valid requested redemption passes');

  // Cannot resolve without human resolvedBy
  assert(
    !validateRewardRedemptionTransition(requestedRedemption, {
      status: 'approved',
      resolvedAt: '2026-11-24T12:05:00Z',
    }).valid,
    'Approval without human resolvedBy must fail'
  );

  // Cannot skip approved -> fulfilled directly without approval or tamper coinCostSnapshot
  assert(
    !validateRewardRedemptionTransition(requestedRedemption, {
      status: 'fulfilled',
      resolvedBy: 'admin-1',
      resolvedAt: '2026-11-24T12:05:00Z',
    }).valid,
    'Direct requested -> fulfilled transition must fail'
  );

  assert(
    !validateRewardRedemptionTransition(requestedRedemption, {
      coinCostSnapshot: 1,
    }).valid,
    'Mutating coinCostSnapshot on redemption must fail'
  );

  assert(
    !validateRewardRedemptionTransition(requestedRedemption, {
      ledgerEntryId: 'tampered-entry',
    }).valid,
    'Mutating recorded ledgerEntryId must fail'
  );

  // Valid transition requested -> approved -> fulfilled
  const approvedCheck = validateRewardRedemptionTransition(requestedRedemption, {
    status: 'approved',
    resolvedBy: 'admin-1',
    resolvedAt: '2026-11-24T12:05:00Z',
    updatedAt: '2026-11-24T12:05:00Z',
  });
  assert(approvedCheck.valid, 'Valid requested -> approved transition passes');

  const approvedRedemption: RewardRedemptionDoc = {
    ...requestedRedemption,
    status: 'approved',
    resolvedBy: 'admin-1',
    resolvedAt: '2026-11-24T12:05:00Z',
    updatedAt: '2026-11-24T12:05:00Z',
  };

  // Terminal states (fulfilled, rejected, cancelled) cannot be re-resolved
  for (const terminalStatus of ['fulfilled', 'rejected', 'cancelled'] as const) {
    const terminalDoc: RewardRedemptionDoc = {
      ...approvedRedemption,
      status: terminalStatus,
    };
    assert(
      !validateRewardRedemptionTransition(terminalDoc, {
        status: 'approved',
        updatedAt: '2026-11-24T12:10:00Z',
      }).valid,
      `Terminal redemption status "${terminalStatus}" cannot be re-resolved`
    );
  }
});

// 7. Subscriptions: required plan, platform rejection, date ordering, and 4-doc cross-consistency
runTest('enforces SubscriptionPlan presence, rejects platform subscriptions and invalid dates, and validates cross-doc subscription consistency', () => {
  const schoolPlan: SubscriptionPlanDoc = {
    id: 'plan-school-1',
    planCode: 'school_base',
    targetDomain: 'school',
    name: 'School Plan',
    active: true,
    ...BASE_META,
  };

  const validSchoolSub: SubscriptionDoc = {
    id: 'sub-1',
    organizationId: 'school-1',
    organizationType: 'school',
    domain: 'school',
    planId: 'plan-school-1',
    planCode: 'school_base',
    status: 'active',
    currentPeriodStart: '2026-11-01T00:00:00Z',
    currentPeriodEnd: '2026-12-01T00:00:00Z',
    ...BASE_META,
  };

  // Missing plan fails
  assert(
    !validateSubscriptionDoc(
      validSchoolSub,
      undefined as unknown as SubscriptionPlanDoc
    ).valid,
    'SubscriptionDoc validation without plan must fail'
  );

  // Platform subscription rejected
  assert(
    !validateSubscriptionDoc(
      {
        ...validSchoolSub,
        organizationType: ORGANIZATION_TYPES.PLATFORM as never,
        domain: ACCESS_DOMAINS.PLATFORM as never,
      },
      schoolPlan
    ).valid,
    'Platform SubscriptionDoc must be rejected'
  );

  assert(
    !validateActiveOrganizationSubscriptionDoc({
      id: 'platform-1',
      organizationId: 'platform-1',
      organizationType: ORGANIZATION_TYPES.PLATFORM as never,
      domain: ACCESS_DOMAINS.PLATFORM as never,
      activeSubscriptionId: 'sub-p',
      planId: 'plan-school-1',
      status: 'active',
      ...BASE_META,
    }).valid,
    'Platform ActiveOrganizationSubscriptionDoc must be rejected'
  );

  // Invalid date ordering
  assert(
    !validateSubscriptionDoc(
      {
        ...validSchoolSub,
        currentPeriodStart: '2026-12-01T00:00:00Z',
        currentPeriodEnd: '2026-11-01T00:00:00Z',
      },
      schoolPlan
    ).valid,
    'Subscription with currentPeriodEnd < currentPeriodStart must fail'
  );

  // Cross-domain plan targetDomain mismatch and planCode mismatch must fail
  const workPlan: SubscriptionPlanDoc = {
    ...schoolPlan,
    id: 'plan-work-1',
    planCode: 'work_base',
    targetDomain: 'work',
  };
  assert(
    !validateSubscriptionDoc(
      { ...validSchoolSub, planId: 'plan-work-1', planCode: 'work_base' },
      workPlan
    ).valid,
    'SubscriptionDoc with mismatched plan targetDomain must fail'
  );
  assert(
    !validateSubscriptionDoc(
      { ...validSchoolSub, planCode: 'wrong_code' },
      schoolPlan
    ).valid,
    'SubscriptionDoc with mismatched planCode vs plan must fail'
  );

  // Cross-document consistency
  const schoolOrg: OrganizationDoc = {
    id: 'school-1',
    type: ORGANIZATION_TYPES.SCHOOL,
    domain: ACCESS_DOMAINS.SCHOOL,
    name: 'Test School',
    countryCode: 'IL',
    status: ORGANIZATION_STATUSES.ACTIVE,
    activeSubscriptionId: 'sub-1',
    settings: {
      defaultLocale: 'he',
      supportedLocales: ['he', 'en'],
      timezone: 'Asia/Jerusalem',
      rtlEnabled: true,
    },
    ...BASE_META,
  };

  const activePointer: ActiveOrganizationSubscriptionDoc = {
    id: 'school-1',
    organizationId: 'school-1',
    organizationType: 'school',
    domain: 'school',
    activeSubscriptionId: 'sub-1',
    planId: 'plan-school-1',
    status: 'active',
    ...BASE_META,
  };

  assertEqual(
    buildActiveSubscriptionPath('school-1'),
    'activeSubscriptions/school-1',
    'Deterministic active subscription path'
  );

  assert(
    validateOrganizationSubscriptionConsistency(
      schoolOrg,
      activePointer,
      validSchoolSub,
      schoolPlan
    ).valid,
    'Consistent org, activePointer, subscription, and plan pass'
  );

  assert(
    !validateOrganizationSubscriptionConsistency(
      { ...schoolOrg, activeSubscriptionId: 'sub-other' },
      activePointer,
      validSchoolSub,
      schoolPlan
    ).valid,
    'Mismatched OrganizationDoc.activeSubscriptionId must fail cross-document check'
  );

  assert(
    !validateOrganizationSubscriptionConsistency(
      schoolOrg,
      { ...activePointer, status: 'past_due' },
      validSchoolSub,
      schoolPlan
    ).valid,
    'Mismatched ActiveOrganizationSubscriptionDoc status vs SubscriptionDoc must fail'
  );

  assert(
    !validateOrganizationSubscriptionConsistency(
      schoolOrg,
      { ...activePointer, planId: 'plan-other' },
      validSchoolSub,
      schoolPlan
    ).valid,
    'Mismatched ActiveOrganizationSubscriptionDoc planId vs SubscriptionDoc must fail'
  );
});

// 8. Complete workspace + platform idempotency locks
runTest('enforces complete 7-operation idempotency model, tenant/operation collision prevention, and caller scope isolation', () => {
  // All 7 operations exist in TRUSTED_BACKEND_OPERATIONS
  const declaredOps = new Set(
    TRUSTED_BACKEND_OPERATIONS.map((op) => op.idempotencyOperation).filter(Boolean)
  );
  for (const op of [
    ...Object.values(WORKSPACE_IDEMPOTENCY_OPERATIONS),
    ...Object.values(PLATFORM_IDEMPOTENCY_OPERATIONS),
  ]) {
    assert(
      declaredOps.has(op),
      `TRUSTED_BACKEND_OPERATIONS must cover idempotency operation "${op}"`
    );
  }

  // Every workspace operation validates cleanly with matching callerDomain
  for (const op of Object.values(WORKSPACE_IDEMPOTENCY_OPERATIONS)) {
    const lockId = buildIdempotencyLockId(op, 'idem-key-1');
    assert(
      validateIdempotencyLockDoc({
        id: lockId,
        organizationId: 'school-1',
        organizationType: ORGANIZATION_TYPES.SCHOOL,
        domain: ACCESS_DOMAINS.SCHOOL,
        createdBy: 'system',
        operation: op,
        idempotencyKey: 'idem-key-1',
        userId: 'student-1',
        callerUserId: 'teacher-1',
        callerDomain: 'school',
        targetDocumentId: 'doc-1',
        ...BASE_META,
      }).valid,
      `Workspace idempotency lock for "${op}" should pass`
    );
  }

  // Cross-operation collision prevention inside workspace
  assert(
    buildIdempotencyLockId('coin_ledger', 'same-key') !==
      buildIdempotencyLockId('focus_session_finalization', 'same-key'),
    'Different workspace operations with same idempotencyKey produce distinct lock IDs'
  );

  // Cross-tenant collision prevention in workspace paths and platform lock IDs
  assert(
    buildSchoolDocumentPath(
      'school-1',
      SCHOOL_SUBCOLLECTIONS.IDEMPOTENCY_LOCKS,
      buildIdempotencyLockId('coin_ledger', 'same-key')
    ) !==
      buildSchoolDocumentPath(
        'school-2',
        SCHOOL_SUBCOLLECTIONS.IDEMPOTENCY_LOCKS,
        buildIdempotencyLockId('coin_ledger', 'same-key')
      ),
    'Workspace lock paths isolate tenants'
  );
  assert(
    buildPlatformIdempotencyLockPath('subscription_sync', 'school-1', 'webhook-1') !==
      buildPlatformIdempotencyLockPath('subscription_sync', 'school-2', 'webhook-1'),
    'Platform lock paths include organizationId to prevent cross-tenant collisions'
  );
  assert(
    buildPlatformIdempotencyLockPath('organization_provisioning', 'school-1', 'req-1') !==
      buildPlatformIdempotencyLockPath('membership_provisioning', 'school-1', 'req-1'),
    'Platform lock paths prevent cross-operation collisions'
  );

  // Unsupported operation & invalid keys/IDs rejected
  assertThrows(
    () => buildIdempotencyLockId('unknown_op' as never, 'idem-1'),
    'Unsupported operation in buildIdempotencyLockId must throw'
  );
  assertThrows(
    () => buildIdempotencyLockId('subscription_sync', 'idem-1', '' as string),
    'Platform operation without organizationId in buildIdempotencyLockId must throw'
  );
  assertThrows(
    () => buildIdempotencyLockId('coin_ledger', 'bad:key'),
    'Invalid key with ":" must throw'
  );
  assertThrows(
    () => buildIdempotencyLockId('coin_ledger', 'bad/key'),
    'Invalid key with "/" must throw'
  );

  // Platform operations cannot enter workspace idempotencyLocks
  for (const platformOp of Object.values(PLATFORM_IDEMPOTENCY_OPERATIONS)) {
    assert(
      !validateIdempotencyLockDoc({
        id: `${platformOp}:school-1:idem-1`,
        organizationId: 'school-1',
        organizationType: ORGANIZATION_TYPES.SCHOOL,
        domain: ACCESS_DOMAINS.SCHOOL,
        createdBy: 'system',
        operation: platformOp as never,
        idempotencyKey: 'idem-1',
        userId: 'student-1',
        callerUserId: 'platform-admin-1',
        callerDomain: 'school',
        targetDocumentId: 'school-1',
        ...BASE_META,
      }).valid,
      `Platform operation "${platformOp}" must be rejected from workspace idempotencyLocks`
    );
  }

  // Mismatched callerDomain rejected in workspace
  assert(
    !validateIdempotencyLockDoc({
      id: buildIdempotencyLockId('coin_ledger', 'idem-2'),
      organizationId: 'school-1',
      organizationType: ORGANIZATION_TYPES.SCHOOL,
      domain: ACCESS_DOMAINS.SCHOOL,
      createdBy: 'system',
      operation: 'coin_ledger',
      idempotencyKey: 'idem-2',
      userId: 'student-1',
      callerUserId: 'emp-1',
      callerDomain: 'work' as never,
      targetDocumentId: 'entry-1',
      ...BASE_META,
    }).valid,
    'Workspace lock with mismatched callerDomain must fail'
  );

  // Valid platform locks for all 3 platform operations
  const orgProvLock: PlatformIdempotencyLockDoc = {
    id: buildIdempotencyLockId('organization_provisioning', 'idem-org-1', 'school-9'),
    operation: 'organization_provisioning',
    idempotencyKey: 'idem-org-1',
    organizationId: 'school-9',
    organizationType: 'school',
    domain: 'school',
    callerDomain: 'platform',
    callerUserId: 'platform-admin-1',
    targetDocumentId: 'school-9',
    ...BASE_META,
  };
  assert(
    validatePlatformIdempotencyLockDoc(orgProvLock).valid,
    'Valid organization_provisioning platform lock passes'
  );

  const subSyncLock: PlatformIdempotencyLockDoc = {
    id: buildIdempotencyLockId('subscription_sync', 'idem-sub-1', 'company-1'),
    operation: 'subscription_sync',
    idempotencyKey: 'idem-sub-1',
    organizationId: 'company-1',
    organizationType: 'company',
    domain: 'work',
    callerDomain: 'platform',
    callerUserId: 'system',
    targetDocumentId: 'sub-1',
    ...BASE_META,
  };
  assert(
    validatePlatformIdempotencyLockDoc(subSyncLock).valid,
    'Valid subscription_sync platform lock passes'
  );

  const memberProvLock: PlatformIdempotencyLockDoc = {
    id: buildIdempotencyLockId('membership_provisioning', 'idem-mem-1', 'school-1'),
    operation: 'membership_provisioning',
    idempotencyKey: 'idem-mem-1',
    organizationId: 'school-1',
    organizationType: 'school',
    domain: 'school',
    callerDomain: 'school',
    callerUserId: 'school-admin-1',
    targetDocumentId: 'teacher-1',
    ...BASE_META,
  };
  assert(
    validatePlatformIdempotencyLockDoc(memberProvLock).valid,
    'Valid school-scoped membership_provisioning lock passes'
  );

  // Negative platform lock checks: wrong callerDomain, platform target for subscription_sync, cross-domain membership, workspace op
  assert(
    !validatePlatformIdempotencyLockDoc({
      ...orgProvLock,
      callerDomain: 'school',
    }).valid,
    'organization_provisioning with non-platform callerDomain must fail'
  );
  assert(
    !validatePlatformIdempotencyLockDoc({
      ...orgProvLock,
      targetDocumentId: 'different-org',
    }).valid,
    'organization_provisioning with targetDocumentId !== organizationId must fail'
  );
  assert(
    !validatePlatformIdempotencyLockDoc({
      ...subSyncLock,
      id: buildIdempotencyLockId('subscription_sync', 'idem-sub-1', 'platform-root'),
      organizationId: 'platform-root',
      organizationType: 'platform',
      domain: 'platform',
    }).valid,
    'subscription_sync targeting platform org must fail'
  );
  assert(
    !validatePlatformIdempotencyLockDoc({
      ...memberProvLock,
      callerDomain: 'work',
    }).valid,
    'membership_provisioning with cross-domain work caller for school org must fail'
  );
  assert(
    !validatePlatformIdempotencyLockDoc({
      ...subSyncLock,
      operation: 'coin_ledger' as never,
    }).valid,
    'Workspace operation in PlatformIdempotencyLockDoc must fail'
  );
});

// 9. Remaining schema coverage, RBAC registry mismatches, and audit logs
runTest('validates structures, RBAC catalog registry parity, and audit log constraints', () => {
  assert(
    validateRoleDefinitionDoc({
      id: SCHOOL_ROLES.TEACHER,
      roleId: SCHOOL_ROLES.TEACHER,
      domain: ACCESS_DOMAINS.SCHOOL,
      label: 'Teacher',
      description: 'Educator role',
      requiresOrganizationScope: true,
      permissionIds: ROLE_PERMISSION_MATRIX[SCHOOL_ROLES.TEACHER],
      ...BASE_META,
    }).valid,
    'RoleDefinitionDoc matching ROLE_PERMISSION_MATRIX passes'
  );

  // Negative RoleDefinitionDoc checks: unauthorized extra permission, missing permission, wrong scope flag
  assert(
    !validateRoleDefinitionDoc({
      id: SCHOOL_ROLES.STUDENT,
      roleId: SCHOOL_ROLES.STUDENT,
      domain: ACCESS_DOMAINS.SCHOOL,
      label: 'Student',
      description: 'Escalated student role',
      requiresOrganizationScope: true,
      permissionIds: [
        ...ROLE_PERMISSION_MATRIX[SCHOOL_ROLES.STUDENT],
        SCHOOL_PERMISSIONS.ORGANIZATION_MANAGE,
      ],
      ...BASE_META,
    }).valid,
    'RoleDefinitionDoc with permission outside ROLE_PERMISSION_MATRIX must fail'
  );
  assert(
    !validateRoleDefinitionDoc({
      id: SCHOOL_ROLES.TEACHER,
      roleId: SCHOOL_ROLES.TEACHER,
      domain: ACCESS_DOMAINS.SCHOOL,
      label: 'Teacher',
      description: 'Incomplete teacher role',
      requiresOrganizationScope: true,
      permissionIds: [SCHOOL_PERMISSIONS.CLASSROOMS_MANAGE],
      ...BASE_META,
    }).valid,
    'RoleDefinitionDoc missing authoritative permissions must fail'
  );
  assert(
    !validateRoleDefinitionDoc({
      id: SCHOOL_ROLES.TEACHER,
      roleId: SCHOOL_ROLES.TEACHER,
      domain: ACCESS_DOMAINS.SCHOOL,
      label: 'Teacher',
      description: 'Scope mismatch role',
      requiresOrganizationScope: false,
      permissionIds: ROLE_PERMISSION_MATRIX[SCHOOL_ROLES.TEACHER],
      ...BASE_META,
    }).valid,
    'RoleDefinitionDoc with wrong requiresOrganizationScope must fail'
  );

  assert(
    validatePermissionDefinitionDoc({
      id: SCHOOL_PERMISSIONS.CLASSROOMS_MANAGE,
      permissionId: SCHOOL_PERMISSIONS.CLASSROOMS_MANAGE,
      domain: ACCESS_DOMAINS.SCHOOL,
      resource: 'classrooms',
      action: 'manage',
      description: 'Manage classrooms',
      ...BASE_META,
    }).valid,
    'PermissionDefinitionDoc passes'
  );

  // Negative PermissionDefinitionDoc checks: mismatched resource or action vs PERMISSION_REGISTRY
  assert(
    !validatePermissionDefinitionDoc({
      id: SCHOOL_PERMISSIONS.REWARDS_VIEW,
      permissionId: SCHOOL_PERMISSIONS.REWARDS_VIEW,
      domain: ACCESS_DOMAINS.SCHOOL,
      resource: 'rewards',
      action: 'manage',
      description: 'Tampered action',
      ...BASE_META,
    }).valid,
    'PermissionDefinitionDoc with action mismatch vs PERMISSION_REGISTRY must fail'
  );
  assert(
    !validatePermissionDefinitionDoc({
      id: SCHOOL_PERMISSIONS.REWARDS_VIEW,
      permissionId: SCHOOL_PERMISSIONS.REWARDS_VIEW,
      domain: ACCESS_DOMAINS.SCHOOL,
      resource: 'organization',
      action: 'view',
      description: 'Tampered resource',
      ...BASE_META,
    }).valid,
    'PermissionDefinitionDoc with resource mismatch vs PERMISSION_REGISTRY must fail'
  );

  assert(
    validateSchoolStructureUnitDoc({
      id: 'class-1',
      organizationId: 'school-1',
      organizationType: ORGANIZATION_TYPES.SCHOOL,
      domain: ACCESS_DOMAINS.SCHOOL,
      createdBy: 'admin-1',
      structureType: 'classroom',
      name: 'Class A',
      active: true,
      ...BASE_META,
    }).valid,
    'SchoolStructureUnitDoc passes'
  );

  assert(
    validateCompanyStructureUnitDoc({
      id: 'team-1',
      organizationId: 'company-1',
      organizationType: ORGANIZATION_TYPES.COMPANY,
      domain: ACCESS_DOMAINS.WORK,
      createdBy: 'admin-1',
      structureType: 'team',
      name: 'Engineering',
      active: true,
      ...BASE_META,
    }).valid,
    'CompanyStructureUnitDoc passes'
  );

  assert(
    buildSchoolDocumentPath('school-1', SCHOOL_SUBCOLLECTIONS.ROSTER_LINKS, buildRosterLinkId('class-1', 'student-1')) ===
      'schoolWorkspaces/school-1/rosterLinks/class-1:student-1',
    'Deterministic school roster path passes'
  );
  assertEqual(
    buildParentStudentLinkId('parent-1', 'student-1'),
    'parent-1:student-1',
    'Deterministic parentStudentLink ID'
  );
  assertEqual(
    buildTeamLinkId('team-1', 'emp-1'),
    'team-1:emp-1',
    'Deterministic teamLink ID'
  );
  assertEqual(
    buildIdempotencyLockId('coin_ledger', 'idem-1'),
    'coin_ledger:idem-1',
    'Deterministic idempotency lock ID'
  );

  assert(
    validateTenantOwnership({
      organizationId: 'school-1',
      organizationType: ORGANIZATION_TYPES.SCHOOL,
      domain: ACCESS_DOMAINS.SCHOOL,
      createdBy: 'uid-1',
    }).valid,
    'TenantOwnership passes for matching domain'
  );
  assert(
    !validateWorkspaceOwnership({
      organizationId: 'platform-root',
      organizationType: ORGANIZATION_TYPES.PLATFORM,
      domain: ACCESS_DOMAINS.PLATFORM,
      createdBy: 'uid-1',
    }).valid,
    'WorkspaceOwnership rejects platform'
  );

  // Audit log rejects null organizationId outside platform and unknown actorRoles
  assert(
    !validateAuditLogDoc({
      id: 'audit-bad-org',
      organizationId: null,
      domain: ACCESS_DOMAINS.SCHOOL,
      actorUserId: 'admin-1',
      actorType: 'human',
      actorRoles: [SCHOOL_ROLES.SCHOOL_ADMIN],
      action: 'membership.role_assigned',
      targetCollection: buildOrganizationMembershipCollectionPath('school-1'),
      targetDocumentId: 'user-1',
      occurredAt: '2026-11-24T12:00:00Z',
      ...BASE_META,
    }).valid,
    'School AuditLogDoc with organizationId === null must fail'
  );

  assert(
    !validateAuditLogDoc({
      id: 'audit-bad-role',
      organizationId: 'school-1',
      domain: ACCESS_DOMAINS.SCHOOL,
      actorUserId: 'admin-1',
      actorType: 'human',
      actorRoles: ['fake:role' as never],
      action: 'membership.role_assigned',
      targetCollection: buildOrganizationMembershipCollectionPath('school-1'),
      targetDocumentId: 'user-1',
      occurredAt: '2026-11-24T12:00:00Z',
      ...BASE_META,
    }).valid,
    'AuditLogDoc with unknown actorRole must fail'
  );
});

/**
 * Compile-time-only TypeScript contract signature verification (verified by `tsc --noEmit`).
 * Kept explicitly separate from runtime behavioral tests above because repository/service
 * contracts have no Firebase runtime implementation yet.
 */
export function _compileTimeRepositoryContractCheck(
  orgRepo: OrganizationRepository,
  identityRepo: IdentityRepositoryContracts,
  schoolFocusRepo: SchoolFocusRepository,
  workFocusRepo: WorkFocusRepository,
  coinLedgerService: TrustedFocusCoinLedgerService,
  redemptionService: TrustedRedemptionService,
  subService: TrustedSubscriptionService,
  caller: AuthenticatedCallerContext,
  schoolCaller: SchoolCallerContext,
  workCaller: WorkCallerContext,
  platformCaller: PlatformCallerContext
): void {
  void orgRepo.findById(caller, 'school-1');
  void orgRepo.listByFilter(platformCaller, { type: 'school' });
  void identityRepo.getOrganizationById(caller, 'school-1');
  void schoolFocusRepo.validateAndFinalizeSession(schoolCaller, {
    sessionId: 'sess-1',
    idempotencyKey: 'idem-finalize-1',
  });
  void workFocusRepo.validateAndFinalizeSession(workCaller, {
    sessionId: 'sess-w-1',
    idempotencyKey: 'idem-finalize-w-1',
  });
  void coinLedgerService.applyLedgerTransaction(schoolCaller, {
    idempotencyKey: 'idem-coin-1',
    organizationId: 'school-1',
    organizationType: 'school',
    domain: 'school',
    entry: {
      id: 'entry-1',
      organizationId: 'school-1',
      organizationType: 'school',
      domain: 'school',
      createdBy: 'system',
      accountId: 'student-1',
      userId: 'student-1',
      entryType: 'credit',
      amount: 10,
      sourceType: 'focus_session',
      schemaVersion: 1,
    },
  });
  void redemptionService.resolveRedemption(schoolCaller, {
    redemptionId: 'red-1',
    nextStatus: 'approved',
    idempotencyKey: 'idem-res-1',
  });
  const planPlaceholder = {} as SubscriptionPlanDoc;
  const subPlaceholder = {} as Omit<SubscriptionDoc, 'createdAt' | 'updatedAt'>;
  void subService.syncOrganizationSubscription(platformCaller, {
    idempotencyKey: 'idem-sub-1',
    externalEventId: 'evt-bill-1',
    plan: planPlaceholder,
    subscription: subPlaceholder,
  });
}

const failed = results.filter((r) => !r.passed);
console.log(
  `\nCompleted ${results.length} tests: ${results.length - failed.length} passed, ${failed.length} failed.`
);

if (failed.length > 0) {
  throw new Error(
    `Database schema unit tests failed (${failed.length}): ${failed
      .map((f) => f.name)
      .join(', ')}`
  );
}
