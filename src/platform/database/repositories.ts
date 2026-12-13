/**
 * @fileoverview Pure TypeScript repository and trusted-backend service contracts
 * for future Firebase Firestore integration.
 *
 * SPECIFICATION / CONTRACT ONLY:
 * No runtime Firestore adapter or Admin SDK implementation exists yet.
 * Firebase Admin SDK bypasses ALL Firestore Security Rules, so every future
 * server-side implementation of these contracts MUST explicitly enforce:
 * 1. Verified Firebase ID token (`caller.callerUserId`) and `UserDoc.status === 'active'`
 * 2. Active `OrganizationDoc` matching target `type` and `domain`
 * 3. Active `OrganizationMembershipDoc` at `organizations/{orgId}/memberships/{callerUserId}`
 * 4. RBAC `hasPermission()` evaluation within `caller.scope` (with explicit `allowMultipleRoles`)
 * 5. Tenant & domain isolation (`assertOrganizationAccess` / `assertSameOrganizationScope`)
 * 6. Full schema & cross-document validation (`src/platform/database/validation.ts`)
 * 7. Atomic Firestore `runTransaction()` + `idempotencyLocks` for state changes & coins
 * 8. Strictly create-only writes (`.create()`, never `.set()` overwrite or `.update()`)
 *    for `coinLedger`, `focusEvents`, `idempotencyLocks`, and `auditLogs`
 * 9. Guaranteed `AuditLogDoc` emission for privileged/sensitive operations
 */

import { PlatformScopeContext } from '../access/domains';
import {
  AuthenticatedCallerContext,
  BackendDataResult,
  PlatformCallerContext,
  SchoolCallerContext,
  WorkCallerContext,
} from '../organizations/contracts';
import {
  FocusCoinAccountDoc,
  FocusCoinLedgerEntryDoc,
  FocusEventDoc,
  RewardCatalogItemDoc,
  RewardRedemptionDoc,
  SchoolFocusSessionDoc,
  WorkFocusSessionDoc,
} from './schemas/focusAndRewards';
import {
  ActiveOrganizationSubscriptionDoc,
  AuditLogDoc,
  SubscriptionDoc,
  SubscriptionPlanDoc,
} from './schemas/governance';
import {
  OrganizationDoc,
  OrganizationMembershipDoc,
  PermissionDefinitionDoc,
  RoleDefinitionDoc,
  UserDoc,
} from './schemas/identity';
import {
  CompanyStructureUnitDoc,
  CompanyTeamLinkDoc,
  ParentStudentLinkDoc,
  SchoolRosterLinkDoc,
  SchoolStructureUnitDoc,
} from './schemas/structures';

export type {
  AuthenticatedCallerContext,
  SchoolCallerContext,
  WorkCallerContext,
  PlatformCallerContext,
};

/**
 * Self-service caller context when a user accesses only their own global user
 * identity or their own membership list (`callerUserId === targetUserId`),
 * unless operating with a `PlatformScopeContext`.
 */
export interface IdentitySelfOrPlatformCaller {
  readonly callerUserId: string;
  readonly platformScope?: PlatformScopeContext;
}

/**
 * 1. Organizations & 2. Users & 3. Organization-Scoped Memberships & 4. RBAC Catalogs
 */
export interface IdentityRepositoryContracts {
  getOrganizationById(
    caller: AuthenticatedCallerContext,
    organizationId: string
  ): Promise<BackendDataResult<OrganizationDoc | null>>;

  getUserById(
    caller: AuthenticatedCallerContext | IdentitySelfOrPlatformCaller,
    userId: string
  ): Promise<BackendDataResult<UserDoc | null>>;

  getMembership(
    caller: AuthenticatedCallerContext,
    organizationId: string,
    userId: string
  ): Promise<BackendDataResult<OrganizationMembershipDoc | null>>;

  /**
   * Lists memberships for `userId` (e.g., via `collectionGroup('memberships')`).
   * Server MUST verify `caller.callerUserId === userId` OR authorized Platform Admin.
   */
  listUserMemberships(
    caller: IdentitySelfOrPlatformCaller,
    userId: string
  ): Promise<BackendDataResult<readonly OrganizationMembershipDoc[]>>;

  /**
   * Provisions a new organization atomically alongside its initial admin membership,
   * a `platformIdempotencyLocks/organization_provisioning:{orgId}:{idempotencyKey}`
   * lock, and an immutable audit log inside a future Firestore `runTransaction()`.
   */
  provisionOrganizationWithInitialAdmin(
    caller: PlatformCallerContext,
    request: {
      readonly organization: Omit<OrganizationDoc, 'createdAt' | 'updatedAt'>;
      readonly initialAdminMembership: Omit<
        OrganizationMembershipDoc,
        'createdAt' | 'updatedAt'
      >;
      readonly idempotencyKey: string;
    }
  ): Promise<
    BackendDataResult<{
      readonly organization: OrganizationDoc;
      readonly membership: OrganizationMembershipDoc;
      readonly deduplicated: boolean;
    }>
  >;

  /**
   * Creates or updates an organization-scoped membership at
   * `organizations/{organizationId}/memberships/{userId}` inside a transaction
   * with `platformIdempotencyLocks/membership_provisioning:{orgId}:{idempotencyKey}`,
   * validating domain/caller scope, `validateRoleAssignments()`, and `AuditLogDoc`.
   */
  upsertOrganizationMembership(
    caller: SchoolCallerContext | WorkCallerContext | PlatformCallerContext,
    request: {
      readonly membership: Omit<OrganizationMembershipDoc, 'createdAt' | 'updatedAt'>;
      readonly idempotencyKey: string;
    }
  ): Promise<BackendDataResult<OrganizationMembershipDoc>>;

  listRoleDefinitions(
    caller: Pick<AuthenticatedCallerContext, 'callerUserId'>
  ): Promise<BackendDataResult<readonly RoleDefinitionDoc[]>>;

  listPermissionDefinitions(
    caller: Pick<AuthenticatedCallerContext, 'callerUserId'>
  ): Promise<BackendDataResult<readonly PermissionDefinitionDoc[]>>;
}

/**
 * 5. School Structures Repository Contract (strictly SCHOOL-scoped)
 */
export interface SchoolStructureRepository {
  listStructures(
    caller: SchoolCallerContext
  ): Promise<BackendDataResult<readonly SchoolStructureUnitDoc[]>>;

  listRosterLinks(
    caller: SchoolCallerContext,
    structureId: string
  ): Promise<BackendDataResult<readonly SchoolRosterLinkDoc[]>>;

  listParentStudentLinks(
    caller: SchoolCallerContext,
    parentUserId: string
  ): Promise<BackendDataResult<readonly ParentStudentLinkDoc[]>>;
}

/**
 * 6. Company Structures Repository Contract (strictly WORK-scoped)
 */
export interface CompanyStructureRepository {
  listStructures(
    caller: WorkCallerContext
  ): Promise<BackendDataResult<readonly CompanyStructureUnitDoc[]>>;

  listTeamLinks(
    caller: WorkCallerContext,
    structureId: string
  ): Promise<BackendDataResult<readonly CompanyTeamLinkDoc[]>>;
}

/**
 * 7. Focus Sessions & 8. Focus Events Repository Contracts
 * Separated by School vs Work scope; validated historical records are strictly immutable.
 */
export interface SchoolFocusRepository {
  listUserSessions(
    caller: SchoolCallerContext,
    userId: string
  ): Promise<BackendDataResult<readonly SchoolFocusSessionDoc[]>>;

  listSessionEvents(
    caller: SchoolCallerContext,
    sessionId: string
  ): Promise<BackendDataResult<readonly FocusEventDoc[]>>;

  /**
   * Create-only event append. MUST verify parent session exists in the same school
   * and is NOT finalized (`completed`/`cancelled`/`validatedAt != null`).
   */
  appendSessionEventCreateOnly(
    caller: SchoolCallerContext,
    event: Omit<FocusEventDoc, 'createdAt' | 'updatedAt'>
  ): Promise<BackendDataResult<FocusEventDoc>>;

  /**
   * Idempotent trusted server-side finalization validating via
   * `validateFocusSessionFinalization()`, stamping server-authoritative `validatedAt`
   * alongside `idempotencyLocks/focus_session_finalization:{idempotencyKey}` inside
   * a transaction, and preventing duplicate finalization or coin awards.
   */
  validateAndFinalizeSession(
    caller: SchoolCallerContext,
    request: {
      readonly sessionId: string;
      readonly idempotencyKey: string;
    }
  ): Promise<BackendDataResult<SchoolFocusSessionDoc>>;
}

export interface WorkFocusRepository {
  listUserSessions(
    caller: WorkCallerContext,
    userId: string
  ): Promise<BackendDataResult<readonly WorkFocusSessionDoc[]>>;

  listSessionEvents(
    caller: WorkCallerContext,
    sessionId: string
  ): Promise<BackendDataResult<readonly FocusEventDoc[]>>;

  /**
   * Create-only event append. MUST verify parent session exists in the same company
   * and is NOT finalized (`completed`/`cancelled`/`validatedAt != null`).
   */
  appendSessionEventCreateOnly(
    caller: WorkCallerContext,
    event: Omit<FocusEventDoc, 'createdAt' | 'updatedAt'>
  ): Promise<BackendDataResult<FocusEventDoc>>;

  /**
   * Idempotent trusted server-side finalization validating via
   * `validateFocusSessionFinalization()`, stamping server-authoritative `validatedAt`
   * alongside `idempotencyLocks/focus_session_finalization:{idempotencyKey}` inside
   * a transaction, and preventing duplicate finalization or coin awards.
   */
  validateAndFinalizeSession(
    caller: WorkCallerContext,
    request: {
      readonly sessionId: string;
      readonly idempotencyKey: string;
    }
  ): Promise<BackendDataResult<WorkFocusSessionDoc>>;
}

/**
 * Explicit request wrapper for `TrustedFocusCoinLedgerService.applyLedgerTransaction`,
 * aligning caller scope, tenant scope, and `idempotencyKey` with all other
 * trusted backend service contracts without inventing balance arithmetic rules.
 */
export interface ApplyLedgerTransactionRequest {
  readonly idempotencyKey: string;
  readonly organizationId: string;
  readonly organizationType: 'school' | 'company';
  readonly domain: 'school' | 'work';
  readonly entry: Omit<
    FocusCoinLedgerEntryDoc,
    'createdAt' | 'updatedAt' | 'balanceAfter' | 'idempotencyKey'
  >;
}

/**
 * 9. FocusCoins Read Repository + Trusted Backend Ledger Service
 * Clients may read scoped accounts/ledger history; ONLY trusted backend
 * atomic transactions may update `coinAccounts/{userId}` alongside a create-only
 * `coinLedger/{entryId}` entry and `idempotencyLocks` guard.
 */
export interface FocusCoinReadRepository {
  getAccount(
    caller: SchoolCallerContext | WorkCallerContext,
    userId: string
  ): Promise<BackendDataResult<FocusCoinAccountDoc | null>>;

  listLedgerEntries(
    caller: SchoolCallerContext | WorkCallerContext,
    userId: string
  ): Promise<BackendDataResult<readonly FocusCoinLedgerEntryDoc[]>>;
}

export interface TrustedFocusCoinLedgerService {
  /**
   * Contract-only specification (no runtime Firestore transaction exists yet).
   * Future implementation MUST execute inside a Firestore `runTransaction()`:
   * - Verify `request.organizationId === caller.scope.organizationId` and matching domain
   * - Enforce create-only `idempotencyLocks/coin_ledger:{request.idempotencyKey}`
   * - Validate cross-document account/ledger identity via `validateCoinLedgerEntryAgainstAccount()`
   * - Create immutable `coinLedger/{entryId}` (`.create()`) and update `coinAccounts/{userId}`
   * - Reversals MUST be new compensating records referencing `relatedLedgerEntryId`
   */
  applyLedgerTransaction(
    caller: SchoolCallerContext | WorkCallerContext,
    request: ApplyLedgerTransactionRequest
  ): Promise<
    BackendDataResult<{
      readonly account: FocusCoinAccountDoc;
      readonly ledgerEntry: FocusCoinLedgerEntryDoc;
      readonly deduplicated: boolean;
    }>
  >;
}

/**
 * 10. Rewards & Idempotent Redemptions Contracts
 */
export interface RewardsRepository {
  listCatalogItems(
    caller: SchoolCallerContext | WorkCallerContext
  ): Promise<BackendDataResult<readonly RewardCatalogItemDoc[]>>;

  listUserRedemptions(
    caller: SchoolCallerContext | WorkCallerContext,
    userId: string
  ): Promise<BackendDataResult<readonly RewardRedemptionDoc[]>>;
}

export interface TrustedRedemptionService {
  /**
   * Idempotently creates a redemption request using `idempotencyLocks/{reward_redemption:idempotencyKey}`
   * inside an atomic transaction alongside any required balance check/debit and audit log.
   */
  requestRedemption(
    caller: SchoolCallerContext | WorkCallerContext,
    request: {
      readonly rewardId: string;
      readonly userId: string;
      readonly idempotencyKey: string;
    }
  ): Promise<
    BackendDataResult<{
      readonly redemption: RewardRedemptionDoc;
      readonly deduplicated: boolean;
    }>
  >;

  /**
   * Human-in-the-loop approval/rejection/fulfillment transition (`resolvedBy === caller.callerUserId`)
   * validated via `validateRewardRedemptionTransition()`, protected by create-only
   * `idempotencyLocks/redemption_resolution:{idempotencyKey}`, with atomic reversal
   * ledger entry (if previously debited) and mandatory audit log.
   */
  resolveRedemption(
    caller: SchoolCallerContext | WorkCallerContext,
    resolution: {
      readonly redemptionId: string;
      readonly nextStatus: 'approved' | 'fulfilled' | 'rejected' | 'cancelled';
      readonly idempotencyKey: string;
    }
  ): Promise<BackendDataResult<RewardRedemptionDoc>>;
}

/**
 * 11. Subscription Plans & Organization Subscriptions Contracts (Trusted Backend Writes)
 */
export interface SubscriptionReadRepository {
  listPlansForDomain(
    caller: AuthenticatedCallerContext,
    targetDomain: 'school' | 'work'
  ): Promise<BackendDataResult<readonly SubscriptionPlanDoc[]>>;

  getActiveOrganizationSubscription(
    caller: SchoolCallerContext | WorkCallerContext | PlatformCallerContext,
    organizationId: string
  ): Promise<
    BackendDataResult<{
      readonly organization: OrganizationDoc;
      readonly activePointer: ActiveOrganizationSubscriptionDoc;
      readonly subscription: SubscriptionDoc;
    } | null>
  >;
}

export interface TrustedSubscriptionService {
  /**
   * Contract-only specification (no runtime Firestore transaction exists yet).
   * Future implementation MUST execute inside a Firestore `runTransaction()`:
   * - Deduplicate using create-only `platformIdempotencyLocks/subscription_sync:{organizationId}:{idempotencyKey}` (and/or `externalEventId`)
   * - Verify `plan.targetDomain === subscription.domain` (reject `'platform'`)
   * - Preserve historical `subscriptions/{id}` records (never overwrite/delete old history;
   *   transition `previousActiveSubscriptionId` to terminal state if superseded)
   * - Atomically synchronize `subscriptions/{subscription.id}`,
   *   `activeSubscriptions/{organizationId}`, and `organizations/{organizationId}.activeSubscriptionId`
   * - Emit an immutable `AuditLogDoc`
   */
  syncOrganizationSubscription(
    caller: PlatformCallerContext,
    request: {
      readonly idempotencyKey: string;
      readonly externalEventId?: string;
      readonly plan: SubscriptionPlanDoc;
      readonly subscription: Omit<SubscriptionDoc, 'createdAt' | 'updatedAt'>;
      readonly previousActiveSubscriptionId?: string;
    }
  ): Promise<
    BackendDataResult<{
      readonly organization: OrganizationDoc;
      readonly subscription: SubscriptionDoc;
      readonly activePointer: ActiveOrganizationSubscriptionDoc;
      readonly deduplicated: boolean;
    }>
  >;
}

/**
 * 12. Audit Logs Read & Trusted Create-Only Writer Contracts
 */
export interface AuditLogRepository {
  listScopedAuditLogs(
    caller: SchoolCallerContext | WorkCallerContext | PlatformCallerContext
  ): Promise<BackendDataResult<readonly AuditLogDoc[]>>;
}

export interface TrustedAuditLogWriter {
  /**
   * Strictly CREATE-ONLY append (Firestore `.create()`, NEVER `.set()` overwrite or `.update()`).
   */
  createImmutableAuditLog(
    entry: Omit<AuditLogDoc, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<BackendDataResult<AuditLogDoc>>;
}
