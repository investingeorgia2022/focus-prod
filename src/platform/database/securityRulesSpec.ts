/**
 * @fileoverview Formal Firestore Security Rules vs. Trusted Backend Enforcement specification.
 *
 * No live `firestore.rules` file is deployed yet because Firebase is not connected.
 * This specification explicitly separates:
 * - Invariants enforceable declaratively by Firestore Security Rules
 * - Invariants that MUST be enforced by Trusted Backend Services (especially because
 *   Firebase Admin SDK bypasses all Firestore Security Rules)
 * - Deterministic document IDs required for O(1) authorization lookups in Rules
 */

import { IdempotencyOperationType } from './schemas/focusAndRewards';

export interface CollectionSecurityRequirement {
  readonly pathPattern: string;
  readonly domainScope: 'shared' | 'school' | 'work' | 'platform';
  readonly readRequirement: string;
  readonly createRequirement: string;
  readonly updateRequirement: string;
  readonly deleteRequirement: string;
  readonly immutableFields: readonly string[];
  readonly forbiddenClientOperations: readonly string[];
  readonly rulesEnforceableInvariants: readonly string[];
  readonly backendRequiredInvariants: readonly string[];
  readonly openDecisions: readonly string[];
}

export interface SecurityResponsibilityEntry {
  readonly capability: string;
  readonly enforcedByRules: string;
  readonly enforcedByBackend: string;
  readonly rationale: string;
}

/**
 * Mandatory guard pipeline for all Trusted Backend Services using Firebase Admin SDK.
 * Admin SDK bypasses Firestore Security Rules completely; skipping any step is a
 * critical security defect.
 */
export const MANDATORY_BACKEND_SECURITY_CHECKS: readonly string[] = [
  '1. Verify Firebase ID token (`callerUserId`) and confirm `users/{callerUserId}.status == "active"`; never trust client-supplied user/role/org claims without token + DB check.',
  '2. Load `organizations/{organizationId}` and confirm `status == "active"` and `type`/`domain` match the requested workspace (`school` or `work`).',
  '3. Load `organizations/{organizationId}/memberships/{callerUserId}` and confirm `status == "active"` and `domain` matches the organization.',
  '4. Evaluate RBAC via `hasPermission()` (`src/platform/access/evaluator.ts`) enforcing `multiRoleAuthorized` and incompatible role pair checks.',
  '5. Enforce tenant and domain isolation (`assertOrganizationAccess` / `assertSameOrganizationScope`).',
  '6. Run complete TypeScript schema and historical integrity validators (`src/platform/database/validation.ts`).',
  '7. Execute multi-document mutations inside Firestore `runTransaction()` with deterministic `idempotencyLocks` create-only guards.',
  '8. Use strictly create-only writes (`.create()`, never `.set()` overwrite or `.update()`) for `coinLedger`, `focusEvents`, `idempotencyLocks`, and `auditLogs`.',
  '9. Emit an immutable `AuditLogDoc` for privileged/sensitive actions.',
];

/**
 * Explicit separation of Firestore Security Rules responsibilities vs. Trusted Backend responsibilities.
 */
export const SECURITY_RESPONSIBILITY_MATRIX: readonly SecurityResponsibilityEntry[] =
  [
    {
      capability: 'Default-deny & Authentication baseline',
      enforcedByRules:
        '`match /{document=**} { allow read, write: if false; }` and `request.auth != null` on all collections.',
      enforcedByBackend:
        'Verify Firebase ID token signature/revocation and `users/{uid}.status == "active"`.',
      rationale:
        'Rules block unauthenticated Firestore SDK calls; Admin SDK bypasses Rules and must verify tokens explicitly.',
    },
    {
      capability: 'Organization identity & active status before workspace access',
      enforcedByRules:
        'Verify `get(/databases/.../organizations/$(orgId)).data.status == "active"` and `.type == "school"` (or `"company"` for `workWorkspaces`).',
      enforcedByBackend:
        'Validate `OrganizationDoc` via `resolveCanonicalWorkspaceRoot()` before every workspace read/write.',
      rationale:
        'Prevents orphaned or cross-domain workspaces (`schoolWorkspaces/{companyId}`) from ever being accessed.',
    },
    {
      capability: 'Membership lookup & cross-tenant isolation',
      enforcedByRules:
        'O(1) `get(/databases/.../organizations/$(orgId)/memberships/$(request.auth.uid)).data.status == "active"` + matching `domain` + path-to-field equality.',
      enforcedByBackend:
        'Verify scoped membership + `hasPermission()` + `assertSameOrganizationScope()`.',
      rationale:
        'Organization-scoped subcollection `organizations/{orgId}/memberships/{uid}` removes composite-ID collisions.',
    },
    {
      capability: 'Deterministic relationship lookups (Parent/Student, Roster, Team)',
      enforcedByRules:
        'O(1) `exists()` / `get()` on deterministic IDs (`parentStudentLinks/{parentUid}:{studentUid}`, `rosterLinks/{structureId}:{uid}`, `teamLinks/{structureId}:{uid}`).',
      enforcedByBackend:
        'Validate deterministic composite IDs via `buildParentStudentLinkId` / `buildRosterLinkId` / `buildTeamLinkId` (`:` forbidden in ID segments).',
      rationale:
        'Firestore Security Rules cannot query collections; deterministic collision-free IDs are required for O(1) authorization.',
    },
    {
      capability: 'Immutable fields & validated session lock',
      enforcedByRules:
        'Block client writes to `validatedAt`; deny all `update`/`delete` when `resource.data.validatedAt != null`; enforce immutable fields (`id`, `organizationId`, `organizationType`, `domain`, `userId`, `createdBy`, `createdAt`, `startedAt`) via `affectedKeys()`.',
      enforcedByBackend:
        'Run `validateFocusSessionMutation()` for updates, `validateFocusSessionFinalization()` to stamp server `validatedAt`, `validateFocusSessionDeletion()` to block deletions, and `validateFocusEventDoc(event, parentSession)` before event appends.',
      rationale:
        'Rules enforce baseline non-mutation; server controls authoritative clocks (`validatedAt`), parent-session bounds, and historical non-deletion.',
    },
    {
      capability: 'FocusCoins balance arithmetic, ledger & idempotency',
      enforcedByRules:
        'Deny ALL client creates, updates, and deletes (`allow write: if false`) on `coinAccounts`, `coinLedger`, and `idempotencyLocks`.',
      enforcedByBackend:
        'Execute atomic `runTransaction()` pairing `idempotencyLocks/{coin_ledger:key}` `.create()`, `coinLedger/{entryId}` `.create()`, and `coinAccounts/{userId}` balance update.',
      rationale:
        'Rules cannot enforce global `idempotencyKey` uniqueness or multi-document balance arithmetic safely.',
    },
    {
      capability: 'Reward redemptions & human-in-the-loop reversals',
      enforcedByRules:
        'Deny ALL client creates, updates, and deletes on `redemptions` settlement fields (`coinCostSnapshot`, `ledgerEntryId`, `reversalLedgerEntryId`, `resolvedAt`, `resolvedBy`).',
      enforcedByBackend:
        'Snapshot cost from `rewards/{rewardId}`, enforce `idempotencyLocks/{reward_redemption:key}`, create atomic debit/reversal ledger records, and record human `resolvedBy`.',
      rationale:
        'Prevents double-spending, price tampering, and unreviewed automated fulfillment.',
    },
    {
      capability: 'Subscriptions & single-active-per-organization enforcement',
      enforcedByRules:
        'Deny ALL client writes (`allow write: if false`) on `subscriptionPlans`, `subscriptions`, and `activeSubscriptions`.',
      enforcedByBackend:
        'Verify billing webhook / platform admin auth, match `plan.targetDomain === subscription.domain`, and atomically update `activeSubscriptions/{organizationId}`.',
      rationale:
        'Prevents self-upgrading plans and guarantees one active subscription pointer per tenant.',
    },
    {
      capability: 'Security & compliance audit logs',
      enforcedByRules:
        'Deny ALL client writes (`allow create, update, delete: if false`); allow scoped Admin / Platform Admin reads only.',
      enforcedByBackend:
        'Create-only writes (`.create()`) in `TrustedAuditLogWriter.createImmutableAuditLog()`.',
      rationale:
        'Prevents forging, suppressing, or overwriting audit evidence across all clients and backend paths.',
    },
  ];

/**
 * Authoritative security requirements matrix for future `firestore.rules`.
 *
 * Baseline rule assumptions:
 * - Default deny: `match /{document=**} { allow read, write: if false; }`
 * - Authenticated identity required: `request.auth != null`
 * - Organization validity verified via `get(/databases/$(database)/documents/organizations/$(orgId))`
 * - Active tenant membership verified via `get(/databases/$(database)/documents/organizations/$(orgId)/memberships/$(request.auth.uid))`
 */
export const FIRESTORE_SECURITY_REQUIREMENTS: readonly CollectionSecurityRequirement[] =
  [
    {
      pathPattern: '/organizations/{organizationId}',
      domainScope: 'shared',
      readRequirement:
        'Active member of `organizations/{organizationId}/memberships/{uid}` OR authorized Platform/Partner Admin.',
      createRequirement:
        'Denied for direct untrusted clients; Platform/Partner Admin via trusted provisioning backend.',
      updateRequirement:
        'School Admin (if `type == "school"`), Company Admin (if `type == "company"`), or Platform Admin. Cannot mutate `id`, `type`, `domain`, `activeSubscriptionId`, or `createdAt`.',
      deleteRequirement:
        'Denied for all clients (soft-archive via `status = "archived"` only).',
      immutableFields: ['id', 'type', 'domain', 'createdAt'],
      forbiddenClientOperations: ['delete', 'create (direct untrusted)', 'update activeSubscriptionId'],
      rulesEnforceableInvariants: [
        'Default-deny + authenticated caller',
        'Immutability of `id`, `type`, `domain`, `createdAt`',
        'Domain-matched admin check via `organizations/{orgId}/memberships/{uid}`',
      ],
      backendRequiredInvariants: [
        'Atomic provisioning with initial admin membership and audit log',
        'Partner scope verification against `partnerId` [OPEN]',
      ],
      openDecisions: [
        'OPEN: Whether Partner Admins can update tenant settings after onboarding.',
      ],
    },
    {
      pathPattern: '/organizations/{organizationId}/memberships/{userId}',
      domainScope: 'shared',
      readRequirement:
        'Target member (`request.auth.uid == userId` and `resource.data.userId == userId`) OR active School Admin / Company Admin within the same `organizationId` and `domain` OR Platform Admin.',
      createRequirement:
        'Trusted backend provisioning OR active School Admin (`school` roles only) / Company Admin (`work` roles only); document ID `{userId}` MUST equal `data.userId`, `data.organizationId == organizationId`, and `data.domain` MUST match parent organization.',
      updateRequirement:
        'Authorized admin of the same organization/domain; cannot change `id`, `organizationId`, `organizationType`, `domain`, `userId`, or `createdAt`.',
      deleteRequirement:
        'Denied for all clients (soft-revoke via `status = "revoked"` only).',
      immutableFields: [
        'id',
        'organizationId',
        'organizationType',
        'domain',
        'userId',
        'createdAt',
      ],
      forbiddenClientOperations: ['delete', 'cross-domain role assignment'],
      rulesEnforceableInvariants: [
        'O(1) path identity (`{userId} == data.userId` and `{organizationId} == data.organizationId`)',
        'Zero delimiter collision risk',
        'Immutable ownership fields and domain-to-parent-organization equality',
      ],
      backendRequiredInvariants: [
        'Full `validateRoleAssignments()` incompatible multi-role matrix check',
        'Mandatory `AuditLogDoc` emission on role/status changes',
      ],
      openDecisions: [
        'OPEN: Concurrent active memberships across SCHOOL and WORK for one user.',
        'OPEN: Self-acceptance flow for invited memberships (`status: "invited" -> "active"`).',
      ],
    },
    {
      pathPattern: '/users/{userId}',
      domainScope: 'shared',
      readRequirement:
        'Self (`request.auth.uid == userId`), authorized organization admins when user holds active membership in caller org, or Platform Admin.',
      createRequirement:
        'Self on initial profile bootstrap (`status == "active"` or `"invited"`) OR trusted backend onboarding service.',
      updateRequirement:
        'Self may update limited preferences (`displayName`, `preferredLocale`) only; `status`, `id`, and `createdAt` cannot be modified by clients.',
      deleteRequirement:
        'Denied for clients; handled via GDPR/privacy erasure pipeline.',
      immutableFields: ['id', 'createdAt'],
      forbiddenClientOperations: ['delete', 'update status'],
      rulesEnforceableInvariants: [
        'Self-only preference updates via `affectedKeys().hasOnly(["displayName", "preferredLocale", "updatedAt"])`',
      ],
      backendRequiredInvariants: [
        'Minor/student account provisioning without email and parent-consent gating [OPEN]',
      ],
      openDecisions: [
        'OPEN: Minor/student profile creation and parent consent verification rules.',
      ],
    },
    {
      pathPattern: '/roleDefinitions/{roleId} & /permissionDefinitions/{permissionId}',
      domainScope: 'platform',
      readRequirement: 'Readable by authenticated users as reference metadata.',
      createRequirement: 'Denied for all clients (deployment/platform backend only).',
      updateRequirement: 'Denied for all clients.',
      deleteRequirement: 'Denied for all clients.',
      immutableFields: ['id', 'domain', 'createdAt'],
      forbiddenClientOperations: ['create', 'update', 'delete'],
      rulesEnforceableInvariants: ['Complete client write denial (`allow write: if false`)'],
      backendRequiredInvariants: ['Sync with authoritative `src/platform/access` registries'],
      openDecisions: [],
    },
    {
      pathPattern: '/schoolWorkspaces/{schoolId}/{subcollection}/{docId}',
      domainScope: 'school',
      readRequirement:
        'Parent `organizations/{schoolId}` MUST have `type == "school"`, `domain == "school"`, `status == "active"`; caller MUST have active membership in `organizations/{schoolId}/memberships/{uid}` with `domain == "school"` AND role-appropriate access (`parentStudentLinks/{uid}:{studentUid}` verified for Parents; `school:wellbeing:support` for wellbeing records; own or admin read on `coinAccounts`/`coinLedger`).',
      createRequirement:
        'Parent org active & `type == "school"`; caller active school member; doc `organizationId == schoolId`, `organizationType == "school"`, `domain == "school"`. Note: `coinAccounts`, `coinLedger`, `idempotencyLocks`, and `redemptions` are SERVER-WRITE-ONLY (`allow create: if false` for clients). `focusEvents` create requires parent `focusSessions/{sessionId}` to exist and have `validatedAt == null`.',
      updateRequirement:
        'Strictly restricted by role/ownership; `focusEvents`, `coinAccounts`, `coinLedger`, `idempotencyLocks`, `redemptions` settlement fields, and `focusSessions` with `validatedAt != null` are strictly immutable (`allow update: if false` for clients). Clients can never write `validatedAt`.',
      deleteRequirement:
        'Denied on `focusSessions`, `focusEvents`, `coinAccounts`, `coinLedger`, `idempotencyLocks`, `redemptions`; limited admin archiving on `structures`/`rewards`.',
      immutableFields: [
        'id',
        'organizationId',
        'organizationType',
        'domain',
        'createdBy',
        'createdAt',
      ],
      forbiddenClientOperations: [
        'All client writes on `coinAccounts`, `coinLedger`, `idempotencyLocks`',
        'Client writes on `redemptions` settlement fields (`coinCostSnapshot`, `ledgerEntryId`, `reversalLedgerEntryId`, `resolvedAt`, `resolvedBy`)',
        'Client writes to `focusSessions.validatedAt` or updates/deletes after `validatedAt != null`',
        'Client updates/deletes on `focusEvents`',
      ],
      rulesEnforceableInvariants: [
        'Cross-check parent `organizations/{schoolId}` active + `type == "school"`',
        'Active `school` membership check + path/field equality',
        'O(1) deterministic `exists()` checks for `parentStudentLinks/{parentUid}:{studentUid}` and `rosterLinks/{structureId}:{uid}`',
        'Lock `validatedAt` and deny client writes on coins/ledger/locks',
      ],
      backendRequiredInvariants: [
        'Atomic `coinAccounts` + create-only `coinLedger` + `idempotencyLocks` transactions',
        'Server-clock session validation (`validatedAt`) and blocking `focusEvents` on finalized sessions',
        'Human reward approval/rejection and compensating reversals',
      ],
      openDecisions: [
        'OPEN: Psychologist/Social Worker visibility boundaries vs School Admin visibility for student wellbeing records.',
        'OPEN: Whether Students write initial `focusSessions` directly or exclusively via Cloud Functions.',
      ],
    },
    {
      pathPattern: '/workWorkspaces/{companyId}/{subcollection}/{docId}',
      domainScope: 'work',
      readRequirement:
        'Parent `organizations/{companyId}` MUST have `type == "company"`, `domain == "work"`, `status == "active"`; caller MUST have active membership in `organizations/{companyId}/memberships/{uid}` with `domain == "work"` AND role-appropriate access; enforces zero employee surveillance.',
      createRequirement:
        'Parent org active & `type == "company"`; caller active work member; doc `organizationId == companyId`, `organizationType == "company"`, `domain == "work"`. `coinAccounts`, `coinLedger`, `idempotencyLocks`, and `redemptions` are SERVER-WRITE-ONLY. `focusEvents` create requires parent `focusSessions/{sessionId}` to exist with `validatedAt == null`.',
      updateRequirement:
        'Strictly restricted by role/ownership; `focusEvents`, `coinAccounts`, `coinLedger`, `idempotencyLocks`, `redemptions` settlement fields, and `focusSessions` with `validatedAt != null` are strictly immutable for clients. Clients can never write `validatedAt`.',
      deleteRequirement:
        'Denied on `focusSessions`, `focusEvents`, `coinAccounts`, `coinLedger`, `idempotencyLocks`, `redemptions`.',
      immutableFields: [
        'id',
        'organizationId',
        'organizationType',
        'domain',
        'createdBy',
        'createdAt',
      ],
      forbiddenClientOperations: [
        'All client writes on `coinAccounts`, `coinLedger`, `idempotencyLocks`',
        'Client writes on `redemptions` settlement fields',
        'Client writes to `focusSessions.validatedAt` or updates/deletes after `validatedAt != null`',
        'Client updates/deletes on `focusEvents`',
      ],
      rulesEnforceableInvariants: [
        'Cross-check parent `organizations/{companyId}` active + `type == "company"`',
        'Active `work` membership check + path/field equality',
        'O(1) deterministic `teamLinks/{structureId}:{uid}` authorization checks',
        'Lock `validatedAt` and deny client writes on coins/ledger/locks',
      ],
      backendRequiredInvariants: [
        'Atomic `coinAccounts` + create-only `coinLedger` + `idempotencyLocks` transactions',
        'Server-clock session validation (`validatedAt`) and blocking `focusEvents` on finalized sessions',
        'Non-surveillance payload enforcement and aggregated team reporting rules [OPEN]',
      ],
      openDecisions: [
        'OPEN: Employee privacy boundaries (aggregated team summaries vs individual focus sessions for Managers).',
      ],
    },
    {
      pathPattern: '/subscriptionPlans/{planId}',
      domainScope: 'platform',
      readRequirement:
        'Readable by authenticated organization admins and platform/partner admins.',
      createRequirement: 'Denied for all clients (trusted platform backend only).',
      updateRequirement: 'Denied for all clients (trusted platform backend only).',
      deleteRequirement: 'Denied for all clients.',
      immutableFields: ['id', 'planCode', 'targetDomain', 'createdAt'],
      forbiddenClientOperations: ['create', 'update', 'delete'],
      rulesEnforceableInvariants: ['Complete client write denial (`allow write: if false`)'],
      backendRequiredInvariants: ['Plan domain partitioning (`school` vs `work`)'],
      openDecisions: [
        'OPEN: Public marketing visibility vs authenticated-only plan catalog reads.',
      ],
    },
    {
      pathPattern: '/subscriptions/{subscriptionId} & /activeSubscriptions/{organizationId}',
      domainScope: 'shared',
      readRequirement:
        'Active School Admin / Company Admin of `organizationId` OR Platform/Partner Admin.',
      createRequirement: 'Denied for all clients (trusted billing backend only).',
      updateRequirement: 'Denied for all clients (trusted billing webhook/backend only).',
      deleteRequirement: 'Denied for all clients.',
      immutableFields: ['id', 'organizationId', 'organizationType', 'domain', 'createdAt'],
      forbiddenClientOperations: ['create', 'update', 'delete'],
      rulesEnforceableInvariants: [
        'Complete client write denial (`allow write: if false`)',
        'Tenant-scoped read isolation',
      ],
      backendRequiredInvariants: [
        'Billing webhook verification',
        'Enforce `subscription.domain === plan.targetDomain` (never `platform`)',
        'Atomic single-active-subscription guarantee at `activeSubscriptions/{organizationId}`',
      ],
      openDecisions: [
        'OPEN: Billing provider webhook verification, pricing tiers, and seat-enforcement timing.',
      ],
    },
    {
      pathPattern: '/platformIdempotencyLocks/{lockId}',
      domainScope: 'platform',
      readRequirement: 'Denied for standard clients; readable only by Platform Admin auditing tools if needed.',
      createRequirement: 'Denied for all clients (trusted backend Functions/services `.create()` only).',
      updateRequirement: 'Denied for all clients (strictly immutable).',
      deleteRequirement: 'Denied for all clients (strictly immutable).',
      immutableFields: [
        'id',
        'operation',
        'idempotencyKey',
        'organizationId',
        'organizationType',
        'domain',
        'callerDomain',
        'callerUserId',
        'targetDocumentId',
        'createdAt',
      ],
      forbiddenClientOperations: ['create', 'update', 'delete'],
      rulesEnforceableInvariants: [
        'Complete client write denial (`allow write: if false`)',
        'Strict separation from SCHOOL/WORK workspace collections',
      ],
      backendRequiredInvariants: [
        'Deterministic 3-segment ID `{operation}:{organizationId}:{idempotencyKey}` preventing cross-tenant and cross-operation collisions',
        'Validate via `validatePlatformIdempotencyLockDoc()` before create-only `.create()`',
      ],
      openDecisions: ['OPEN: Archival/TTL cleanup window for expired governance idempotency locks.'],
    },
    {
      pathPattern: '/auditLogs/{auditLogId}',
      domainScope: 'shared',
      readRequirement:
        'School Admin / Company Admin scoped strictly to `resource.data.organizationId`, OR Platform Admin (`platform:roles:audit`).',
      createRequirement: 'Denied for all clients (trusted backend Functions/services only).',
      updateRequirement: 'Denied for all clients (strictly immutable).',
      deleteRequirement: 'Denied for all clients (strictly immutable).',
      immutableFields: [
        'id',
        'organizationId',
        'domain',
        'actorUserId',
        'actorType',
        'actorRoles',
        'action',
        'targetCollection',
        'targetDocumentId',
        'occurredAt',
        'createdAt',
      ],
      forbiddenClientOperations: ['create', 'update', 'delete'],
      rulesEnforceableInvariants: [
        'Complete client write denial (`allow create, update, delete: if false`)',
        'Strict tenant-scoped admin read isolation',
      ],
      backendRequiredInvariants: [
        'Create-only `.create()` writes (never `.set()` overwrite)',
        'Mandatory emission on all privileged mutations',
      ],
      openDecisions: [
        'OPEN: Regional audit retention window (`IL`, `GE`, `EU`, `US`).',
      ],
    },
  ];

/**
 * Specification of operations that MUST be executed exclusively by trusted
 * backend services (e.g., Firebase Cloud Functions / Admin SDK) rather than
 * direct Firestore client SDK writes.
 */
export interface TrustedBackendOperationSpec {
  readonly operationId: string;
  readonly idempotencyOperation?: IdempotencyOperationType;
  readonly idempotencyLockCollection?: string;
  readonly summary: string;
  readonly targetCollections: readonly string[];
  readonly writeSemantics: 'create_only' | 'atomic_transaction' | 'validated_mutation';
  readonly rationale: string;
  readonly auditRequired: boolean;
}

export const TRUSTED_BACKEND_OPERATIONS: readonly TrustedBackendOperationSpec[] = [
  {
    operationId: 'coin.apply_ledger_transaction',
    idempotencyOperation: 'coin_ledger',
    idempotencyLockCollection: '{workspace}/{orgId}/idempotencyLocks/{coin_ledger}:{idempotencyKey}',
    summary:
      'Credit, debit, or reverse FocusCoins internal points inside an atomic Firestore transaction.',
    targetCollections: ['coinAccounts', 'coinLedger', 'idempotencyLocks'],
    writeSemantics: 'atomic_transaction',
    rationale:
      'Guarantees every FocusCoins balance change pairs with a create-only immutable ledger entry, `validateCoinLedgerEntryAgainstAccount()`, and deterministic `idempotencyLocks` guard.',
    auditRequired: true,
  },
  {
    operationId: 'focus.validate_and_finalize_session',
    idempotencyOperation: 'focus_session_finalization',
    idempotencyLockCollection:
      '{workspace}/{orgId}/idempotencyLocks/{focus_session_finalization}:{idempotencyKey}',
    summary: 'Validate completed focus session bounds and stamp server-authoritative `validatedAt`.',
    targetCollections: ['focusSessions', 'coinAccounts', 'coinLedger', 'idempotencyLocks'],
    writeSemantics: 'atomic_transaction',
    rationale:
      'Prevents client clock tampering via `validateFocusSessionFinalization()`, deduplicates retries, and seals validated historical records against edits/deletes/new events.',
    auditRequired: true,
  },
  {
    operationId: 'reward.request_redemption',
    idempotencyOperation: 'reward_redemption',
    idempotencyLockCollection:
      '{workspace}/{orgId}/idempotencyLocks/{reward_redemption}:{idempotencyKey}',
    summary:
      'Idempotently create redemption request, snapshot reward cost, verify balance, and debit FocusCoins atomically.',
    targetCollections: ['redemptions', 'coinAccounts', 'coinLedger', 'idempotencyLocks', 'rewards'],
    writeSemantics: 'atomic_transaction',
    rationale:
      'Prevents double-spending internal points and price tampering via deterministic `idempotencyLocks`.',
    auditRequired: true,
  },
  {
    operationId: 'reward.resolve_redemption',
    idempotencyOperation: 'redemption_resolution',
    idempotencyLockCollection:
      '{workspace}/{orgId}/idempotencyLocks/{redemption_resolution}:{idempotencyKey}',
    summary:
      'Human-in-the-loop approval/rejection/fulfillment transition with optional compensating reversal ledger record.',
    targetCollections: ['redemptions', 'coinAccounts', 'coinLedger', 'idempotencyLocks'],
    writeSemantics: 'atomic_transaction',
    rationale:
      'Enforces `validateRewardRedemptionTransition()`, deduplicates resolution retries, and preserves human reviewer accountability (`resolvedBy`).',
    auditRequired: true,
  },
  {
    operationId: 'organization.provision_with_initial_admin',
    idempotencyOperation: 'organization_provisioning',
    idempotencyLockCollection:
      'platformIdempotencyLocks/{organization_provisioning}:{organizationId}:{idempotencyKey}',
    summary:
      'Atomically provision an organization alongside its initial admin membership and audit log.',
    targetCollections: ['organizations', 'organizations/{orgId}/memberships', 'platformIdempotencyLocks'],
    writeSemantics: 'atomic_transaction',
    rationale:
      'Prevents duplicate tenant creation on retries while enforcing platform caller scope without polluting SCHOOL/WORK workspaces.',
    auditRequired: true,
  },
  {
    operationId: 'organization.upsert_membership',
    idempotencyOperation: 'membership_provisioning',
    idempotencyLockCollection:
      'platformIdempotencyLocks/{membership_provisioning}:{organizationId}:{idempotencyKey}',
    summary:
      'Assign or update `organizations/{orgId}/memberships/{uid}` with domain, caller scope, and RBAC validation.',
    targetCollections: ['organizations/{orgId}/memberships', 'platformIdempotencyLocks'],
    writeSemantics: 'atomic_transaction',
    rationale:
      'Prevents cross-tenant/cross-domain membership escalation, enforces `validateRoleAssignments()`, and deduplicates retries cleanly.',
    auditRequired: true,
  },
  {
    operationId: 'billing.sync_organization_subscription',
    idempotencyOperation: 'subscription_sync',
    idempotencyLockCollection:
      'platformIdempotencyLocks/{subscription_sync}:{organizationId}:{idempotencyKey}',
    summary:
      'Atomically update subscription record and single `activeSubscriptions/{organizationId}` pointer from verified billing events.',
    targetCollections: [
      'subscriptions',
      'activeSubscriptions',
      'subscriptionPlans',
      'organizations',
      'platformIdempotencyLocks',
    ],
    writeSemantics: 'atomic_transaction',
    rationale:
      'Prevents duplicate webhook processing, enforces `plan.targetDomain === subscription.domain`, and guarantees at most one active subscription per organization.',
    auditRequired: true,
  },
  {
    operationId: 'governance.append_audit_log',
    summary: 'Write immutable compliance and security audit log records using create-only `.create()`.',
    targetCollections: ['auditLogs'],
    writeSemantics: 'create_only',
    rationale:
      'Prevents actors from forging, suppressing, overwriting, or altering historical audit evidence.',
    auditRequired: false,
  },
];

/**
 * Data retention, historical immutability, and audit requirements.
 */
export interface RetentionRequirementSpec {
  readonly dataCategory: string;
  readonly collections: readonly string[];
  readonly immutabilityPolicy: string;
  readonly retentionPolicy: string;
}

export const DATA_RETENTION_AND_AUDIT_SPEC: readonly RetentionRequirementSpec[] = [
  {
    dataCategory: 'FocusCoins Accounts, Ledger & Idempotency Locks',
    collections: ['coinAccounts', 'coinLedger', 'idempotencyLocks'],
    immutabilityPolicy:
      'Ledger entries and idempotency locks are strictly create-only; reversals require a new `reversal` entry referencing `relatedLedgerEntryId`.',
    retentionPolicy:
      'Retained for the lifetime of the organization and statutory accounting/audit window [OPEN: exact post-closure retention period].',
  },
  {
    dataCategory: 'Validated Focus Sessions & Events',
    collections: ['focusSessions', 'focusEvents'],
    immutabilityPolicy:
      'Once `validatedAt` is stamped on a session (or terminal status reached), sessions and `focusEvents` are strictly immutable and no new events may be appended.',
    retentionPolicy:
      'Raw `focusEvents` TTL and archival aggregation schedule [OPEN: 90d vs 365d vs jurisdiction].',
  },
  {
    dataCategory: 'Security & Compliance Audit Logs',
    collections: ['auditLogs'],
    immutabilityPolicy:
      'Strictly create-only (`.create()`); updates, overwrites, and deletes are permanently denied across all roles and backend jobs.',
    retentionPolicy:
      'Jurisdiction-dependent retention window (`IL`, `GE`, `EU`, `US`) [OPEN].',
  },
  {
    dataCategory: 'User & Minor Student Accounts',
    collections: ['users', 'organizations/{orgId}/memberships', 'parentStudentLinks'],
    immutabilityPolicy:
      'Membership history changes emit audit logs rather than silent deletions.',
    retentionPolicy:
      'Subject to GDPR/COPPA-equivalent deletion/anonymization requests without breaking ledger referential integrity [OPEN].',
  },
];
