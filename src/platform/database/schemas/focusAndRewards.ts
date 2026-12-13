/**
 * @fileoverview Firestore document schemas for:
 * 7. Focus sessions (`schoolWorkspaces/{schoolId}/focusSessions`, `workWorkspaces/{companyId}/focusSessions`)
 * 8. Focus events (`schoolWorkspaces/{schoolId}/focusEvents`, `workWorkspaces/{companyId}/focusEvents`)
 * 9. FocusCoins accounts & immutable transaction ledger (`coinAccounts`, `coinLedger`)
 * 10. Rewards, redemptions & deterministic idempotency locks (`rewards`, `redemptions`, `idempotencyLocks`)
 *
 * All workspace document types are strictly discriminated between `SchoolScopedDocument`
 * (`organizationType: 'school'`, `domain: 'school'`) and `WorkScopedDocument`
 * (`organizationType: 'company'`, `domain: 'work'`), ensuring `'platform'` entities
 * and cross-domain payloads are rejected at both compile time and runtime.
 *
 * CRITICAL PRODUCT RULES:
 * - FocusCoins are internal points, NOT money (zero monetary value/convertibility).
 * - Every FocusCoins balance change MUST have a corresponding immutable ledger transaction.
 * - Validated historical records (`validatedAt != null` sessions, `focusEvents`, `coinLedger`) are never silently modified.
 * - No employee surveillance telemetry (no keystroke, webcam, screenshot, or invasive tracking).
 * - AI assists only; humans make decisions (e.g., reward approvals, interventions).
 * - Business rules for timers, coin formulas, caps, and approvals remain [OPEN].
 */

import {
  IsoTimestampString,
  SchoolScopedDocument,
  WorkScopedDocument,
} from '../types';

/**
 * Structural lifecycle states of a focus session.
 * [OPEN]: Exact pause/abandonment thresholds and validation rules.
 */
export type FocusSessionStatus =
  | 'scheduled'
  | 'active'
  | 'paused'
  | 'completed'
  | 'cancelled';

interface BaseFocusSessionFields {
  /** Member user ID owning this focus session. */
  readonly userId: string;
  /** Current session lifecycle status. */
  readonly status: FocusSessionStatus;
  /** Planned target duration in seconds (`> 0`). [OPEN]: min/max duration bounds. */
  readonly targetDurationSeconds: number;
  /** Recorded elapsed focused seconds (`>= 0`). */
  readonly elapsedFocusedSeconds: number;
  /** Timestamp when session started. */
  readonly startedAt: IsoTimestampString;
  /** Timestamp when session ended (required once `completed` or `cancelled`). */
  readonly endedAt?: IsoTimestampString;
  /**
   * Server-stamped validation timestamp (`>= endedAt`).
   * Once set, historical session records are strictly immutable; corrections
   * require explicit follow-up ledger/audit records.
   */
  readonly validatedAt?: IsoTimestampString;
  /**
   * Optional foreign key referencing a structural unit inside the same workspace
   * (`{workspace}/{orgId}/structures/{structureId}`, e.g. classroom/cohort in SCHOOL
   * or team/work_unit in WORK).
   */
  readonly structureId?: string;
}

/**
 * 7A. SCHOOL FOCUS SESSION (`schoolWorkspaces/{schoolId}/focusSessions/{sessionId}`)
 * Ownership: Student-initiated within school context; readable by authorized educators/support roles.
 */
export interface SchoolFocusSessionDoc
  extends SchoolScopedDocument,
    BaseFocusSessionFields {}

/**
 * 7B. WORK FOCUS SESSION (`workWorkspaces/{companyId}/focusSessions/{sessionId}`)
 * Ownership: Employee-owned focus session; strictly non-surveillance (no activity spying).
 * [OPEN]: Aggregation/privacy rules for team-level summaries.
 */
export interface WorkFocusSessionDoc
  extends WorkScopedDocument,
    BaseFocusSessionFields {}

export type FocusSessionDoc = SchoolFocusSessionDoc | WorkFocusSessionDoc;

/**
 * Telemetry/lifecycle event types emitted during a focus session.
 * Strictly session-lifecycle oriented — excludes surveillance telemetry.
 * [OPEN]: Full taxonomy of allowed break/wellbeing prompts.
 */
export type FocusEventType =
  | 'session_started'
  | 'session_paused'
  | 'session_resumed'
  | 'session_completed'
  | 'session_cancelled'
  | 'break_taken';

interface BaseFocusEventFields {
  /** Parent focus session document ID in the same workspace. */
  readonly sessionId: string;
  /** User ID that generated the event (must match parent session `userId`). */
  readonly userId: string;
  /** Event classification. */
  readonly eventType: FocusEventType;
  /** Timestamp when the event occurred. */
  readonly occurredAt: IsoTimestampString;
  /** Optional non-surveillance metadata (must never contain keystrokes/screen/PII). */
  readonly metadata?: Readonly<Record<string, string | number | boolean>>;
}

/**
 * 8A. SCHOOL FOCUS EVENTS (`schoolWorkspaces/{schoolId}/focusEvents/{eventId}`)
 */
export interface SchoolFocusEventDoc
  extends SchoolScopedDocument,
    BaseFocusEventFields {}

/**
 * 8B. WORK FOCUS EVENTS (`workWorkspaces/{companyId}/focusEvents/{eventId}`)
 */
export interface WorkFocusEventDoc
  extends WorkScopedDocument,
    BaseFocusEventFields {}

/**
 * 8. FOCUS EVENTS (`{workspace}/{orgId}/focusEvents/{eventId}`)
 *
 * Append-only event stream linked to a `sessionId` inside the same workspace.
 * Events cannot be appended after the parent session is finalized (`completed` /
 * `cancelled` / `validatedAt != null`), and existing events are strictly immutable.
 * [OPEN]: Client-signed vs server-validated event ingestion and retention TTL.
 */
export type FocusEventDoc = SchoolFocusEventDoc | WorkFocusEventDoc;

interface BaseFocusCoinAccountFields {
  /** Account holder user ID (MUST equal document `id` within the workspace). */
  readonly userId: string;
  /** Explicit classification confirming internal non-monetary points only. */
  readonly pointUnit: 'internal_points';
  /** Current FocusCoins balance (`>= 0` unless negative reversal edge rule [OPEN]). */
  readonly currentBalance: number;
  /** Cumulative internal points credited over account lifetime (`>= 0`). */
  readonly lifetimeEarned: number;
  /** Cumulative internal points redeemed over account lifetime (`>= 0`). */
  readonly lifetimeRedeemed: number;
  /** Document ID of the most recent ledger entry that updated this balance. */
  readonly lastLedgerEntryId?: string;
  /** Timestamp of the most recent ledger transaction affecting this account. */
  readonly lastTransactionAt?: IsoTimestampString;
}

/**
 * 9A-SCHOOL. FOCUSCOINS ACCOUNT (`schoolWorkspaces/{schoolId}/coinAccounts/{userId}`)
 */
export interface SchoolFocusCoinAccountDoc
  extends SchoolScopedDocument,
    BaseFocusCoinAccountFields {}

/**
 * 9A-WORK. FOCUSCOINS ACCOUNT (`workWorkspaces/{companyId}/coinAccounts/{userId}`)
 */
export interface WorkFocusCoinAccountDoc
  extends WorkScopedDocument,
    BaseFocusCoinAccountFields {}

/**
 * 9A. FOCUSCOINS ACCOUNT (`{workspace}/{orgId}/coinAccounts/{userId}`)
 *
 * Canonical per-user, per-organization internal points account.
 * FocusCoins are internal points only — NOT money, NOT transferable across
 * users, organizations, or between SCHOOL and WORK.
 *
 * CRITICAL RULE: `currentBalance` MUST ONLY be mutated inside an atomic backend
 * transaction that simultaneously creates an immutable `FocusCoinLedgerEntryDoc`
 * via create-only semantics. Client writes are completely forbidden.
 */
export type FocusCoinAccountDoc =
  | SchoolFocusCoinAccountDoc
  | WorkFocusCoinAccountDoc;

/**
 * Ledger entry direction.
 */
export type CoinLedgerEntryType = 'credit' | 'debit' | 'reversal';

interface BaseFocusCoinLedgerEntryFields {
  /** Target `FocusCoinAccountDoc` ID within the same workspace (MUST equal `userId`). */
  readonly accountId: string;
  /** Account holder user ID within the owning organization (MUST equal `accountId`). */
  readonly userId: string;
  /** Transaction type (`credit`, `debit`, or `reversal`). */
  readonly entryType: CoinLedgerEntryType;
  /** Positive integer magnitude of internal points (`> 0`). */
  readonly amount: number;
  /** Resulting account balance snapshot immediately after this transaction (`>= 0`). */
  readonly balanceAfter: number;
  /** Optional reference to source entity (`sessionId` or `redemptionId`). */
  readonly sourceEntityId?: string;
  /** Source category identifier (e.g., `'focus_session'`, `'reward_redemption'`, `'reversal'`). */
  readonly sourceType: string;
  /**
   * Reference to an earlier ledger entry when recording a compensating reversal
   * (REQUIRED whenever `entryType === 'reversal'`; must not equal `id`).
   */
  readonly relatedLedgerEntryId?: string;
  /** Deterministic idempotency key enforced via `idempotencyLocks` transaction lock. */
  readonly idempotencyKey: string;
}

/**
 * 9B-SCHOOL. FOCUSCOINS LEDGER ENTRY (`schoolWorkspaces/{schoolId}/coinLedger/{entryId}`)
 */
export interface SchoolFocusCoinLedgerEntryDoc
  extends SchoolScopedDocument,
    BaseFocusCoinLedgerEntryFields {}

/**
 * 9B-WORK. FOCUSCOINS LEDGER ENTRY (`workWorkspaces/{companyId}/coinLedger/{entryId}`)
 */
export interface WorkFocusCoinLedgerEntryDoc
  extends WorkScopedDocument,
    BaseFocusCoinLedgerEntryFields {}

/**
 * 9B. FOCUSCOINS IMMUTABLE TRANSACTION LEDGER (`{workspace}/{orgId}/coinLedger/{entryId}`)
 *
 * Append-only, create-only transaction log for FocusCoins.
 * Reversals are strictly compensating new records referencing `relatedLedgerEntryId`;
 * historical entries are never edited or deleted. Client writes are forbidden.
 *
 * [OPEN]: Earning formula, daily/monthly caps, expiration policy, and reversal rules.
 */
export type FocusCoinLedgerEntryDoc =
  | SchoolFocusCoinLedgerEntryDoc
  | WorkFocusCoinLedgerEntryDoc;

interface BaseRewardCatalogItemFields {
  readonly title: string;
  readonly description?: string;
  /** Required internal FocusCoins cost (`> 0`). [OPEN]: point valuation rules. */
  readonly coinCost: number;
  /** Whether the reward is currently visible/redeemable. */
  readonly active: boolean;
  /** Optional maximum redemptions allowed or total inventory (`> 0` when set). [OPEN]: stock rules. */
  readonly maxQuantityAvailable?: number;
}

/**
 * 10A-SCHOOL. REWARDS CATALOG (`schoolWorkspaces/{schoolId}/rewards/{rewardId}`)
 */
export interface SchoolRewardCatalogItemDoc
  extends SchoolScopedDocument,
    BaseRewardCatalogItemFields {}

/**
 * 10A-WORK. REWARDS CATALOG (`workWorkspaces/{companyId}/rewards/{rewardId}`)
 */
export interface WorkRewardCatalogItemDoc
  extends WorkScopedDocument,
    BaseRewardCatalogItemFields {}

/**
 * 10A. REWARDS CATALOG (`{workspace}/{orgId}/rewards/{rewardId}`)
 *
 * Tenant-specific reward item available for redemption within that single
 * school or company only.
 *
 * Ownership: Managed by authorized School Admin (for SCHOOL) or Company Admin (for WORK).
 * [OPEN]: Approval policies, stock management, and age-restricted reward filters.
 */
export type RewardCatalogItemDoc =
  | SchoolRewardCatalogItemDoc
  | WorkRewardCatalogItemDoc;

/**
 * Fulfillment status of a reward redemption.
 * [OPEN]: Automatic vs human admin/teacher/parent approval workflow.
 */
export type RedemptionStatus =
  | 'requested'
  | 'approved'
  | 'fulfilled'
  | 'rejected'
  | 'cancelled';

interface BaseRewardRedemptionFields {
  readonly rewardId: string;
  /** Must equal `userId` and point to `{workspace}/{orgId}/coinAccounts/{userId}`. */
  readonly accountId: string;
  readonly userId: string;
  /** Snapshot of internal point cost at the moment of redemption (`> 0`). */
  readonly coinCostSnapshot: number;
  /** Deterministic idempotency key preventing duplicate redemption requests/debits on retries. */
  readonly idempotencyKey: string;
  /** Linked FocusCoins ledger debit entry ID. */
  readonly ledgerEntryId?: string;
  /** Optional reversal ledger entry ID if rejected/cancelled [OPEN]. */
  readonly reversalLedgerEntryId?: string;
  readonly status: RedemptionStatus;
  readonly requestedAt: IsoTimestampString;
  readonly resolvedAt?: IsoTimestampString;
  /** Human reviewer UID who approved/rejected/fulfilled (AI assists only). */
  readonly resolvedBy?: string;
}

/**
 * 10B-SCHOOL. REWARD REDEMPTIONS (`schoolWorkspaces/{schoolId}/redemptions/{redemptionId}`)
 */
export interface SchoolRewardRedemptionDoc
  extends SchoolScopedDocument,
    BaseRewardRedemptionFields {}

/**
 * 10B-WORK. REWARD REDEMPTIONS (`workWorkspaces/{companyId}/redemptions/{redemptionId}`)
 */
export interface WorkRewardRedemptionDoc
  extends WorkScopedDocument,
    BaseRewardRedemptionFields {}

/**
 * 10B. REWARD REDEMPTIONS (`{workspace}/{orgId}/redemptions/{redemptionId}`)
 *
 * Records a user's claim of a `RewardCatalogItemDoc` within their organization.
 * Ownership: Created via trusted server transaction (to enforce idempotency,
 * atomically debit account, and create ledger entry); human admins make
 * approval/fulfillment decisions.
 */
export type RewardRedemptionDoc =
  | SchoolRewardRedemptionDoc
  | WorkRewardRedemptionDoc;

/**
 * 10C. WORKSPACE IDEMPOTENCY LOCK (`{workspace}/{orgId}/idempotencyLocks/{operation}:{idempotencyKey}`)
 *
 * Create-only deterministic transaction lock ensuring retries with the same
 * `idempotencyKey` never execute duplicate workspace mutations.
 * Platform-level operations (`subscription_sync`, `organization_provisioning`,
 * `membership_provisioning`) MUST NEVER enter SCHOOL/WORK workspace collections.
 */
export const WORKSPACE_IDEMPOTENCY_OPERATIONS = {
  COIN_LEDGER: 'coin_ledger',
  FOCUS_SESSION_FINALIZATION: 'focus_session_finalization',
  REWARD_REDEMPTION: 'reward_redemption',
  REDEMPTION_RESOLUTION: 'redemption_resolution',
} as const;

export type WorkspaceIdempotencyOperationType =
  (typeof WORKSPACE_IDEMPOTENCY_OPERATIONS)[keyof typeof WORKSPACE_IDEMPOTENCY_OPERATIONS];

export const PLATFORM_IDEMPOTENCY_OPERATIONS = {
  SUBSCRIPTION_SYNC: 'subscription_sync',
  ORGANIZATION_PROVISIONING: 'organization_provisioning',
  MEMBERSHIP_PROVISIONING: 'membership_provisioning',
} as const;

export type PlatformIdempotencyOperationType =
  (typeof PLATFORM_IDEMPOTENCY_OPERATIONS)[keyof typeof PLATFORM_IDEMPOTENCY_OPERATIONS];

export type IdempotencyOperationType =
  | WorkspaceIdempotencyOperationType
  | PlatformIdempotencyOperationType;

interface BaseIdempotencyLockFields {
  readonly operation: WorkspaceIdempotencyOperationType;
  readonly idempotencyKey: string;
  /** Target user ID affected by the workspace operation. */
  readonly userId: string;
  /** Verified caller UID (or `"system"`) that initiated the idempotent request. */
  readonly callerUserId: string;
  /** Caller scope domain (must match workspace domain `'school'` or `'work'`). */
  readonly callerDomain: 'school' | 'work';
  /** Resulting immutable document ID (`ledgerEntryId`, `sessionId`, or `redemptionId`). */
  readonly targetDocumentId: string;
}

export interface SchoolIdempotencyLockDoc
  extends SchoolScopedDocument,
    BaseIdempotencyLockFields {
  readonly callerDomain: 'school';
}

export interface WorkIdempotencyLockDoc
  extends WorkScopedDocument,
    BaseIdempotencyLockFields {
  readonly callerDomain: 'work';
}

export type IdempotencyLockDoc =
  | SchoolIdempotencyLockDoc
  | WorkIdempotencyLockDoc;
