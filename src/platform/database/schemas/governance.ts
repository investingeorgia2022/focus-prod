/**
 * @fileoverview Firestore document schemas for:
 * 11. Subscription plans (`subscriptionPlans/{planId}`),
 *     Organization subscriptions (`subscriptions/{subscriptionId}`), and
 *     Single-active-subscription locks (`activeSubscriptions/{organizationId}`)
 * 12. Immutable audit logs (`auditLogs/{auditLogId}`)
 *
 * Note: Billing providers, plan pricing, seat limits, and retention durations are
 * NOT implemented or assumed here and are explicitly marked [OPEN].
 */

import { AccessDomain } from '../../access/domains';
import { FocusRole } from '../../access/roles';
import { OrganizationType } from '../../organizations/types';
import { FirestoreDocumentBase, IsoTimestampString } from '../types';
import { PlatformIdempotencyOperationType } from './focusAndRewards';

/**
 * 11A. SUBSCRIPTION PLANS (`subscriptionPlans/{planId}`)
 *
 * Catalog of structural plan templates partitioned strictly by target product
 * domain (`'school'` or `'work'`).
 *
 * Ownership: Platform-owned (`platform`), read-only for clients; written only by
 * trusted platform administration pipelines.
 *
 * [OPEN]: Plan pricing, currencies, billing intervals, seat tiers, and trial rules.
 */
export interface SubscriptionPlanDoc extends FirestoreDocumentBase {
  /** Unique human-readable plan code (e.g., open catalog key). */
  readonly planCode: string;
  /** Product domain this plan applies to (`'school'` or `'work'`). */
  readonly targetDomain: 'school' | 'work';
  /** Display name of the plan template. */
  readonly name: string;
  /** Optional short description of intended organizational audience. */
  readonly description?: string;
  /** Whether this plan template is currently selectable for new subscriptions. */
  readonly active: boolean;
  /** Optional structural capability identifiers included in the plan [OPEN]. */
  readonly includedModules?: readonly string[];
}

/**
 * Structural lifecycle statuses of an organization subscription.
 * [OPEN]: Trial duration, grace periods, and dunning transitions.
 */
export type SubscriptionStatus =
  | 'trialing'
  | 'active'
  | 'past_due'
  | 'paused'
  | 'cancelled'
  | 'expired';

/**
 * Non-terminal subscription statuses eligible to occupy the single active
 * organization subscription slot (`activeSubscriptions/{organizationId}`).
 */
export type ActiveSubscriptionStatus =
  | 'trialing'
  | 'active'
  | 'past_due'
  | 'paused';

interface BaseSubscriptionFields {
  readonly organizationId: string;
  /** Reference to `subscriptionPlans/{planId}`. */
  readonly planId: string;
  /** Snapshot of `planCode` at subscription creation/renewal [OPEN]. */
  readonly planCode: string;
  readonly status: SubscriptionStatus;
  /** Optional seat allocation limit [OPEN]. */
  readonly seatLimit?: number;
  readonly currentPeriodStart: IsoTimestampString;
  readonly currentPeriodEnd: IsoTimestampString;
  /** External billing provider reference ID (optional, opaque) [OPEN]. */
  readonly externalProviderRef?: string;
}

export interface SchoolSubscriptionDoc
  extends FirestoreDocumentBase,
    BaseSubscriptionFields {
  readonly organizationType: 'school';
  readonly domain: 'school';
}

export interface WorkSubscriptionDoc
  extends FirestoreDocumentBase,
    BaseSubscriptionFields {
  readonly organizationType: 'company';
  readonly domain: 'work';
}

/**
 * 11B. ORGANIZATION SUBSCRIPTIONS (`subscriptions/{subscriptionId}`)
 *
 * Tracks commercial/institutional subscription history bound strictly to a
 * `'school'` (`domain: 'school'`) or `'company'` (`domain: 'work'`) organization
 * and a matching `SubscriptionPlanDoc` (`plan.targetDomain === subscription.domain`).
 * Platform administration entities do not hold commercial subscriptions.
 *
 * Client writes MUST be completely denied; mutations occur exclusively via
 * trusted backend billing webhooks / platform admin services.
 *
 * [OPEN]: Payment provider integration, billing cadence, seat limits, and
 * grace-period feature gating rules.
 */
export type SubscriptionDoc = SchoolSubscriptionDoc | WorkSubscriptionDoc;

interface BaseActiveOrganizationSubscriptionFields {
  /** Owning organization ID (MUST equal document `id`). */
  readonly organizationId: string;
  /** ID of the single currently active `subscriptions/{subscriptionId}` document. */
  readonly activeSubscriptionId: string;
  readonly planId: string;
  readonly status: ActiveSubscriptionStatus;
}

export interface ActiveSchoolSubscriptionDoc
  extends FirestoreDocumentBase,
    BaseActiveOrganizationSubscriptionFields {
  readonly organizationType: 'school';
  readonly domain: 'school';
}

export interface ActiveWorkSubscriptionDoc
  extends FirestoreDocumentBase,
    BaseActiveOrganizationSubscriptionFields {
  readonly organizationType: 'company';
  readonly domain: 'work';
}

/**
 * 11C. ACTIVE ORGANIZATION SUBSCRIPTION POINTER (`activeSubscriptions/{organizationId}`)
 *
 * Structural key guarantee ensuring at most ONE active/non-terminal subscription
 * exists per organization at any point in time (`doc.id === doc.organizationId`).
 * Updated atomically inside the same backend transaction as `subscriptions/{subscriptionId}`
 * and `organizations/{organizationId}.activeSubscriptionId` without inventing
 * pricing, trial, or billing business rules.
 */
export type ActiveOrganizationSubscriptionDoc =
  | ActiveSchoolSubscriptionDoc
  | ActiveWorkSubscriptionDoc;

/**
 * 12. AUDIT LOGS (`auditLogs/{auditLogId}`)
 *
 * Strictly immutable, append-only / create-only security and compliance log
 * capturing sensitive state changes (role assignments, organization updates,
 * ledger transactions, reward approvals, subscription changes, wellbeing access).
 *
 * Client creates, updates, and deletes MUST all be denied (`allow write: if false`).
 * Trusted backend functions MUST use Firestore `.create()` (create-only; never `.set()`
 * overwrite or `.update()`).
 *
 * [OPEN]: Retention period by country/regulation (`IL`, `GE`, `EU`, `US`) and
 * mandatory read-access logging scope for wellbeing specialists.
 */
export interface AuditLogDoc extends FirestoreDocumentBase {
  /** Target organization ID, or `null` for global platform-level actions. */
  readonly organizationId: string | null;
  /** Access domain in which the action occurred. */
  readonly domain: AccessDomain;
  /** Acting human user UID or `"system"`. */
  readonly actorUserId: string;
  /** Distinguishes human decisions from automated backend jobs (AI assists only). */
  readonly actorType: 'human' | 'system';
  /** Snapshot of roles held by the actor at the time of the event. */
  readonly actorRoles: readonly FocusRole[];
  /** Optional marker noting whether an AI assistant surfaced a recommendation for a human decision. */
  readonly aiAssisted?: boolean;
  /** Action identifier (e.g., `'membership.role_assigned'`, `'reward.approved'`). */
  readonly action: string;
  /** Target Firestore collection path. */
  readonly targetCollection: string;
  /** Target Firestore document ID. */
  readonly targetDocumentId: string;
  /** Timestamp when the audited action occurred. */
  readonly occurredAt: IsoTimestampString;
  /** Optional retention classification tag [OPEN: jurisdictional TTL]. */
  readonly retentionPolicyKey?: string;
  /** Optional non-sensitive structured diff or context summary. */
  readonly metadata?: Readonly<Record<string, string | number | boolean>>;
}

/**
 * 13. PLATFORM / GOVERNANCE IDEMPOTENCY LOCKS
 * (`platformIdempotencyLocks/{operation}:{organizationId}:{idempotencyKey}`)
 *
 * Top-level create-only deterministic lock collection for platform-level and
 * organization-lifecycle operations (`organization_provisioning`,
 * `membership_provisioning`, `subscription_sync`).
 *
 * Strictly isolated from SCHOOL/WORK workspace collections (`schoolWorkspaces`,
 * `workWorkspaces`) so platform locks never enter workspace schemas while
 * preventing cross-tenant and cross-operation collisions via `{organizationId}`
 * in the composite document ID.
 */
export interface PlatformIdempotencyLockDoc extends FirestoreDocumentBase {
  readonly operation: PlatformIdempotencyOperationType;
  readonly idempotencyKey: string;
  /** Target organization ID being provisioned, subscribed, or assigned membership. */
  readonly organizationId: string;
  /** Target organization type (`'school' | 'company' | 'platform'`). */
  readonly organizationType: OrganizationType;
  /** Target domain (`'school' | 'work' | 'platform'`; must match `organizationType`). */
  readonly domain: AccessDomain;
  /** Caller domain authorized to invoke the operation (`'platform'`, or matching tenant domain for memberships). */
  readonly callerDomain: AccessDomain;
  /** Verified caller UID (or `"system"` for verified billing webhook). */
  readonly callerUserId: string;
  /** Target resulting document ID (`organizationId`, `userId`, or `subscriptionId`). */
  readonly targetDocumentId: string;
}
