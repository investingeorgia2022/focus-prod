# FOCUS Complete Firebase Firestore Database Architecture Specification

> **Status:** Architecture Specification & TypeScript Contracts Only (Post-Audit Remediated)  
> **Not Connected:** No live Firebase project, no database, no authentication, no payment gateway, no Focus engine, and no fake records exist.

---

## Critical Product Rules & Invariants

1. **FocusCoins are internal points, not money:** `FocusCoinAccountDoc.pointUnit` is strictly `'internal_points'`. Points carry zero monetary value and cannot be transferred between users, organizations, or across `SCHOOL` and `WORK`.
2. **Canonical per-organization, per-user FocusCoins account:** Every account resides strictly at `schoolWorkspaces/{schoolId}/coinAccounts/{userId}` or `workWorkspaces/{companyId}/coinAccounts/{userId}` (`doc.id === doc.userId`), never in a top-level `/coinAccounts` collection.
3. **Create-only ledger, events, locks, and audit logs:** `coinLedger`, `focusEvents`, `idempotencyLocks`, and `auditLogs` require strict create-only writes (`.create()`, never `.set()` overwrite or `.update()`). Reversals are always new `'reversal'` records referencing `relatedLedgerEntryId`.
4. **Validated history is immutable:** `focusSessions` with `validatedAt != null` cannot be modified or deleted, and `focusEvents` cannot be appended after a session is finalized (`completed`, `cancelled`, or `validatedAt != null`).
5. **Collision-free organization-scoped memberships:** Memberships live at `organizations/{organizationId}/memberships/{userId}` (`doc.id === doc.userId`), eliminating composite delimiter collisions while preserving O(1) Firestore Security Rules `get()` lookups.
6. **Canonical organization identity:** `organizations/{organizationId}` is the single canonical tenant root (`schoolId === organizationId` for `type === 'school'`; `companyId === organizationId` for `type === 'company'`). Workspace access requires parent `organizations/{orgId}` to be `active` with matching `type`/`domain`.
7. **Admin SDK bypasses Security Rules:** Trusted backend services MUST independently enforce token verification, active organization/membership checks, RBAC (`src/platform/access`), tenant isolation (`src/platform/organizations`), full validation, atomic transactions, idempotency locks, and audit logging.
8. **Zero employee surveillance & Human-in-the-loop AI:** `WorkFocusSessionDoc` and `FocusEventDoc` store only non-surveillance lifecycle metadata; AI assists only while humans make decisions (`resolvedBy`).

---

## A. Canonical Firestore Collections & Document Paths

### Shared Identity, Governance & Catalog Collections
- `organizations/{organizationId}` (`OrganizationDoc`)
- `organizations/{organizationId}/memberships/{userId}` (`OrganizationMembershipDoc` — collision-free scoped subcollection; `collectionGroup('memberships')` used for user-level listing)
- `users/{userId}` (`UserDoc`)
- `roleDefinitions/{roleId}` (`RoleDefinitionDoc`)
- `permissionDefinitions/{permissionId}` (`PermissionDefinitionDoc`)
- `subscriptionPlans/{planId}` (`SubscriptionPlanDoc`)
- `subscriptions/{subscriptionId}` (`SubscriptionDoc` — `'school'` or `'company'` only)
- `activeSubscriptions/{organizationId}` (`ActiveOrganizationSubscriptionDoc` — 1-per-org active subscription guarantee)
- `platformIdempotencyLocks/{operation}:{organizationId}:{idempotencyKey}` (`PlatformIdempotencyLockDoc` — governance locks for `organization_provisioning`, `membership_provisioning`, `subscription_sync`, isolated from SCHOOL/WORK workspaces)
- `auditLogs/{auditLogId}` (`AuditLogDoc`)

### Isolated SCHOOL Workspace (`schoolWorkspaces/{schoolId}/...` where `schoolId === organizationId`)
- `schoolWorkspaces/{schoolId}/structures/{structureId}` (`SchoolStructureUnitDoc`)
- `schoolWorkspaces/{schoolId}/rosterLinks/{structureId}:{userId}` (`SchoolRosterLinkDoc` — deterministic ID; single source of truth for student/teacher unit membership)
- `schoolWorkspaces/{schoolId}/parentStudentLinks/{parentUserId}:{studentUserId}` (`ParentStudentLinkDoc` — deterministic ID for O(1) Security Rules lookup)
- `schoolWorkspaces/{schoolId}/focusSessions/{sessionId}` (`SchoolFocusSessionDoc`)
- `schoolWorkspaces/{schoolId}/focusEvents/{eventId}` (`SchoolFocusEventDoc`)
- `schoolWorkspaces/{schoolId}/coinAccounts/{userId}` (`SchoolFocusCoinAccountDoc`)
- `schoolWorkspaces/{schoolId}/coinLedger/{entryId}` (`SchoolFocusCoinLedgerEntryDoc`)
- `schoolWorkspaces/{schoolId}/rewards/{rewardId}` (`SchoolRewardCatalogItemDoc`)
- `schoolWorkspaces/{schoolId}/redemptions/{redemptionId}` (`SchoolRewardRedemptionDoc`)
- `schoolWorkspaces/{schoolId}/idempotencyLocks/{operation}:{idempotencyKey}` (`SchoolIdempotencyLockDoc` — `coin_ledger`, `focus_session_finalization`, `reward_redemption`, `redemption_resolution`)

### Isolated WORK Workspace (`workWorkspaces/{companyId}/...` where `companyId === organizationId`)
- `workWorkspaces/{companyId}/structures/{structureId}` (`CompanyStructureUnitDoc`)
- `workWorkspaces/{companyId}/teamLinks/{structureId}:{userId}` (`CompanyTeamLinkDoc` — deterministic ID; single source of truth for employee/manager unit membership)
- `workWorkspaces/{companyId}/focusSessions/{sessionId}` (`WorkFocusSessionDoc`)
- `workWorkspaces/{companyId}/focusEvents/{eventId}` (`WorkFocusEventDoc`)
- `workWorkspaces/{companyId}/coinAccounts/{userId}` (`WorkFocusCoinAccountDoc`)
- `workWorkspaces/{companyId}/coinLedger/{entryId}` (`WorkFocusCoinLedgerEntryDoc`)
- `workWorkspaces/{companyId}/rewards/{rewardId}` (`WorkRewardCatalogItemDoc`)
- `workWorkspaces/{companyId}/redemptions/{redemptionId}` (`WorkRewardRedemptionDoc`)
- `workWorkspaces/{companyId}/idempotencyLocks/{operation}:{idempotencyKey}` (`WorkIdempotencyLockDoc` — `coin_ledger`, `focus_session_finalization`, `reward_redemption`, `redemption_resolution`)

---

## B. Multi-Tenant Data Isolation & RBAC Alignment

- **Alignment with `src/platform/organizations/`:** `OrganizationDoc` mirrors `FocusOrganization` (`id`, `type`, `name`, `countryCode`, `status`, `settings`, `createdAt`) and adds `partnerId` (`[OPEN]`) and `activeSubscriptionId`. `resolveCanonicalWorkspaceRoot()` validates `status === 'active'` before resolving `schoolWorkspaces/{id}` or `workWorkspaces/{id}` and rejects `'platform'`.
- **Alignment with `src/platform/access/`:** `OrganizationMembershipDoc` lives under `organizations/{organizationId}/memberships/{userId}`, accepts only `FocusRole` values whose `getRoleDomain(role)` matches `membership.domain`, supports `partnerId` strictly in the `platform` domain, and validates incompatible multi-role pairs via `validateRoleAssignments()`.
- **Discriminated Workspace Types:** All operational workspace schemas (`FocusSessionDoc`, `FocusEventDoc`, `FocusCoinAccountDoc`, `FocusCoinLedgerEntryDoc`, `RewardCatalogItemDoc`, `RewardRedemptionDoc`, `IdempotencyLockDoc`) are strict discriminated unions of `SchoolScopedDocument | WorkScopedDocument`. `validateWorkspaceOwnership()` rejects `'platform'` entities and mismatched `organizationType`/`domain` pairs.

---

## C–F. Security Rules vs. Trusted Backend, Retention & Repository Contracts

- **Security Rules vs. Trusted Backend Matrix:** Defined in `src/platform/database/securityRulesSpec.ts` (`SECURITY_RESPONSIBILITY_MATRIX`, `MANDATORY_BACKEND_SECURITY_CHECKS`, `FIRESTORE_SECURITY_REQUIREMENTS`).
- **Trusted Backend Operations:** Defined in `TRUSTED_BACKEND_OPERATIONS` with explicit `create_only`, `atomic_transaction`, and matching `IdempotencyOperationType` locks.
- **Repository & Service Contracts:** Defined in `src/platform/database/repositories.ts`, requiring explicit `AuthenticatedCallerContext` / `SchoolCallerContext` / `WorkCallerContext` / `PlatformCallerContext` and explicit `idempotencyKey` wrappers across identity, structure, focus, coin, redemption, subscription, and audit contracts.
- **Full Validators:** Implemented in `src/platform/database/validation.ts` covering all 12 entity groups plus `PlatformIdempotencyLockDoc`, `validateFocusSessionMutation()`, `validateFocusSessionFinalization()`, `validateFocusSessionDeletion()`, and parent-validated `validateFocusEventDoc()`.

---

## Unresolved Decisions Marked `[OPEN]`

1. **Users & Minor Privacy `[OPEN]`:** Email-less student identifiers, minimum age rules, parent-student verification workflow, custody/consent rules, and GDPR/COPPA account erasure vs ledger referential integrity.
2. **Cross-Product Memberships & Invitations `[OPEN]`:** Whether a single user account may hold active memberships in both a `school` and a `company` concurrently, plus invitation acceptance/expiry flows (`invited -> active`).
3. **Partner Hierarchy & Tenant Delegation `[OPEN]`:** Whether partners are standalone organizations or platform-scoped partner entities (`partnerId`), and whether Partner Admins can modify tenant settings after onboarding.
4. **School & Company Hierarchies `[OPEN]`:** Multi-campus school hierarchy customization per country/district.
5. **Focus Session & Event Rules `[OPEN]`:** Minimum/maximum session durations, pause/abandonment thresholds, client-vs-server timer authority, allowed break/wellbeing event taxonomy, and raw `focusEvents` TTL/archival.
6. **Wellbeing & Workplace Privacy `[OPEN]`:** Visibility boundaries between `Psychologist`/`Social Worker` and `School Admin` in SCHOOL, and aggregated-only vs individual session visibility for `Manager` roles in WORK.
7. **FocusCoins & Rewards Rules `[OPEN]`:** Coin earning formulas, daily/periodic caps, expiration, negative-balance reversal edge cases, automatic vs human-approval workflows, parental consent for minor redemptions, and inventory/stock/refund rules.
8. **Subscriptions & Billing `[OPEN]`:** Payment provider integration, pricing tiers, currencies, seat-limit enforcement timing, trial durations, grace periods, dunning transitions, and public vs authenticated plan catalog visibility.
9. **Audit Retention & Read-Access Auditing `[OPEN]`:** Jurisdictional retention durations (`IL`, `GE`, `EU`, `US`) and mandatory read-access audit triggers for sensitive wellbeing records.
