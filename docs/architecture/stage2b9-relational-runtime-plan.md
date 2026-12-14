# Stage 2B.9 — Relational Runtime and Database-Level Tenant Isolation

Status: design/audit checkpoint only. No production database was accessed and no runtime behavior was changed.

## Baseline verified on main

- The current application runtime is backed by `src/server/pgPersistentStore.ts`.
- Migration 015 creates `public.focus_runtime_state(state_key, revision, payload JSONB, updated_at)`.
- The PostgreSQL store loads and persists the complete application state through `runtime_app_state_load` / `runtime_app_state_save` in RPC mode, and has a direct-table fallback. This is durable PostgreSQL persistence, but it is not normalized relational runtime persistence.
- Migrations 001–014 define operational relational tables, including organizations, users, sessions, structures, focus_sessions, rewards, redemptions, coin_transactions, tasks, attendance, and commercial entities.
- Migration 002 defines tenant and platform-owner policies for a subset of operational tables. The existence of those tables/policies does not prove they protect requests while the application uses the JSONB snapshot path.
- Migration 015's SECURITY DEFINER functions are intentionally privileged, and the runtime caller can load/save a whole state payload through them. Therefore table-level tenant RLS is not the effective isolation boundary for the operational objects embedded in that payload.

## Required implementation sequence

1. Inventory every collection in `FocusDatabaseSchema` and map it to an existing relational table or explicitly approved new table.
2. Inventory every read/write path in `focusBackend.ts` and related backends; classify by entity, transaction boundary, tenant scope, and actor role.
3. Define canonical relational repositories and transaction APIs. Every tenant request must establish `app.current_org_id`, `app.current_role`, and `app.current_user_id` transaction-locally on the same connection as its SQL.
4. Verify all tenant-owned tables have ENABLE + FORCE RLS, appropriate SELECT/INSERT/UPDATE/DELETE policies, and indexes for tenant predicates. Root platform-owner access must be explicitly denied on employee-operational tables and limited to approved commercial metadata.
5. Keep JSONB snapshot reads as the compatibility source during a controlled backfill. Add deterministic, idempotent backfill with row counts, checksums, referential-integrity checks, and a rollback/restore procedure.
6. Implement dual-write only if writes are transactionally consistent and failure-safe; otherwise use an outbox/replay design. Do not silently accept divergence.
7. Add DB-level integration tests using the actual least-privilege runtime roles (not table owner/superuser): Org A cannot read/write Org B; employee cannot read peer records; manager is team-scoped; owner is organization-scoped; ROOT cannot read operational records; missing tenant context fails closed; pooled connections do not retain prior tenant context.
8. Cut over reads and writes by entity only after parity tests pass. Retain snapshot rollback until reconciliation proves no data loss.
9. Remove or permanently disable operational use of whole-state load/save only after all collections have migrated and production reconciliation passes.

## Hard acceptance gates

- No tenant operational request depends on `focus_runtime_state` JSONB as its source of truth.
- No normal tenant request uses a superuser, table-owner, or BYPASSRLS role.
- RLS is tested under the exact production application role and connection-pool mode.
- ROOT sees only aggregate organization/subscription/payment/seat information and cannot query employee operational data through APIs or direct database access.
- Cross-tenant negative tests, migration/backfill tests, rollback tests, and restart/persistence tests all pass.
- No production cutover until a tested backup and restore path exists.

## Explicit non-goals for this checkpoint

- Do not drop `focus_runtime_state`.
- Do not run migrations against a live database.
- Do not backfill or delete data.
- Do not change production credentials, hosting, or DNS.
- Do not weaken or bypass existing security policies to make the migration easier.

## Current conclusion

The repository has a substantial relational schema and RLS foundation, but the active PostgreSQL persistence architecture still serializes the application state into a single JSONB payload. Stage 2B.9 must migrate the runtime access paths, not merely add more schema or policies.


---

## Stage 2B.9.1 — Schema-to-Runtime Inventory (repository inspection)

### Runtime state contract

`FocusDatabaseSchema` in `src/server/types.ts` contains these collections:

| Runtime collection | Existing relational target | Notes |
|---|---|---|
| organizations | organizations | Commercial/org metadata |
| users | users | Sensitive identity and role data |
| structures | structures | Tenant teams/departments/branches |
| focusSessions | focus_sessions | Operational focus records |
| focusEvents | focus_events | Operational event stream |
| tasks | tasks | Tenant work/task records |
| goals | goals | Tenant goals |
| storeItems | rewards | Reward catalog |
| rewardCategories | reward_categories | Optional collection |
| redemptions | redemptions | Reward redemption records |
| ledger | coin_transactions | FocusCoins ledger |
| challenges | challenges | Tenant challenges |
| notifications | notifications | Tenant notifications |
| auditLogs | audit_logs | Audit chain / scope rules |
| passwordResets | password_resets | Auth-secret table; definer-only policy after 007 |
| sessions | user_sessions | Auth-secret table; definer-only policy after 007 |
| invitations | invitations | Tenant invitations |
| subscriptions | subscriptions | Commercial data |
| subscriptionPayments | subscription_payments | Commercial data |
| subscriptionContracts | subscription_contracts | Commercial data |
| subscriptionHistory | subscription_history | Commercial data |
| timetables | class_timetables | Legacy school-domain collection |
| liveLessonSessions | live_lesson_sessions | Legacy school-domain collection |
| schoolGpsEvents | school_gps_events | Legacy school-domain collection |
| platformSettings | platform_settings | Platform-only |
| platformPlans | platform_plans | Platform commercial configuration |
| businessOnboardingInvites | business_onboarding_invites | Platform onboarding |
| orgAccessCodes | org_access_codes | Tenant onboarding/access |
| emailVerifications | email_verifications | Auth-secret table; definer-only policy after 007 |
| processedWebhookEvents | payment_webhook_events | Webhook idempotency |
| temporaryEntitlementGrants | temporary_entitlement_grants | Commercial entitlements |
| additionalSeatPurchases | additional_seat_purchases | Commercial entitlements |
| entitlementViolations | entitlement_violations | Commercial/platform audit |
| departmentBudgets | department_budget_allocations | Tenant budget |
| enterpriseSlaConfigs | enterprise_sla_configs | Tenant contract configuration |
| approvalWorkflowConfigs | approval_workflow_configs | Tenant approval configuration |
| bonusSettings | bonus_settings | Bonus module |
| bonusBudgets | bonus_budgets | Bonus module |
| bonusBudgetAllocations | bonus_budget_allocations | Bonus module |
| bonusGoals | performance_goals | Bonus module |
| bonusGoalRevisions | goal_revisions | Bonus module |
| bonusGoalMeasurements | goal_measurements | Bonus module |
| bonusCycles | bonus_cycles | Bonus module |
| bonusRecommendations | bonus_recommendations | Bonus module |
| bonusApprovals | bonus_approvals | Bonus module |
| bonusDistributions | bonus_distributions | Bonus module |
| bonusAuditEvents | bonus_audit_events | Bonus module |

The inventory shows that most application collections already have plausible relational targets. The key missing work is not to create duplicate tables; it is to replace the whole-state persistence adapter with repositories that preserve existing domain semantics and transaction boundaries.

### RLS coverage observed in migration source

- Migration 002 applies tenant isolation and explicit platform-owner denial to core operational tables: structures, focus_sessions, rewards, redemptions, coin_transactions, tasks, GPS attendance, and access-code redemption tables. It separately defines users and commercial/platform policies.
- Migration 003 adds tenant RLS to reward_categories.
- Migration 004 adds tenant RLS to entitlement and enterprise-configuration tables.
- Migration 005 enables and forces RLS on all eleven bonus-management tables, with tenant-only policies that deny platform-owner access.
- Migration 006 adds tenant RLS to invitations, focus_events, goals, challenges, notifications, and legacy school tables; commercial policies cover subscription contracts/history.
- Migration 007 materially tightens the model: auth-secret tables become focus_definer-only; verified database claims replace trust in caller-supplied session variables for security helper functions; audit and notification policies are refined; platform privacy rules are tightened.
- Migration 010 adds RLS to billing checkout intents, legacy audit archive, and rate-limit buckets, and defines restricted platform aggregate/readiness functions.

### Important implementation constraint discovered

Migration 002's original comments describe transaction-local `set_config('app.current_org_id', ...)` context. Migration 007 replaces the security helper functions with SECURITY DEFINER functions that read a verified database claim via `_app_verified_claim()`. Therefore Stage 2B.9 repositories MUST NOT assume that setting arbitrary `app.current_org_id` / `app.current_role` values is sufficient to establish identity. The new adapter must use the verified-claim issuance/validation path implemented by migrations 007–014, and tests must prove that a caller cannot forge or replay another tenant's claim.

### Confirmed blocker remains

`pgPersistentStore.ts` currently calls `runtime_app_state_load` and `runtime_app_state_save` (RPC mode) or reads/writes `focus_runtime_state.payload` (table mode). This loads/saves a complete `TState`, not individual domain records. The presence of RLS on relational targets does not make those policies the active row-level access boundary for records serialized inside that JSONB payload.

### Stage 2B.9.1 conclusion

- Relational target coverage: broad; most collections have an existing table.
- RLS schema foundation: substantial; policies exist across core, bonus, auth, and commercial areas.
- Runtime adoption: not established; current persistence adapter remains whole-state JSONB.
- Safe next task: build a read-only access-path inventory of `focusBackend.ts` (collection mutations, transaction boundaries, role checks, and tenant scoping) before implementing repositories. No migration or live data operation is authorized by this inventory.


---

## Stage 2B.9.2 — Runtime Access-Path Inventory (static inspection)

### Scope inspected

- `src/server/focusBackend.ts` on `main` (20,382 lines).
- Direct calls to the injected persistence abstraction were enumerated.
- This was source inspection only; no tests, database, or production service were executed.

### Measured persistence coupling

- 166 direct `this.store.read()`, `this.store.update()`, and `this.store.transact()` call sites were identified.
- The calls span authentication/session lifecycle, registration/invitations, employee focus sessions, rewards and coin ledger, organization/team administration, tasks/goals/challenges, analytics, subscription lifecycle, school legacy workflows, platform-owner controls, onboarding codes, MFA, webhooks, backups, audit, and enterprise entitlements.
- The backend directly accesses most collections in `FocusDatabaseSchema`; the persistence abstraction is therefore not an isolated implementation detail. Replacing it in one step would create a large regression surface.

### Highest-risk transaction groups

1. Focus-session lifecycle: start, pause, resume, interruption handling, sync, complete, abandon. These operations affect focus_sessions, focus_events, ledger, and potentially rewards/analytics. They require atomicity and idempotency.
2. Reward redemption and point adjustments: redemptions, rewards inventory, coin ledger, and approvals must remain consistent under concurrent requests.
3. Identity and access: login, registration, invitations, password reset, session renewal/logout, MFA, role transitions, permission changes, and access-code redemption. These must use verified database claims and must not rely on caller-controlled tenant context.
4. Billing/webhooks: subscription/payment state and webhook idempotency must be committed atomically; existing `transact` paths are especially sensitive.
5. Platform owner workflows: organization creation and commercial/seat/subscription operations must remain separate from employee-operational reads. Aggregate platform functions must be used where appropriate.

### Migration design consequence

Do not convert the entire 20k-line backend by replacing `store.update` with ad-hoc SQL. First introduce a typed repository boundary behind the existing backend API, then migrate one cohesive vertical slice at a time. Each slice must:
- define exact relational read/write queries;
- establish verified DB identity/tenant claim on the same transaction connection;
- use the production least-privilege runtime role;
- preserve existing business validation and transaction semantics;
- prove tenant isolation and platform-owner denial at the database layer;
- include concurrency, idempotency, restart, and parity tests where relevant.

### Recommended slice order

1. Read-only organization/platform commercial aggregates using the restricted platform functions already introduced in migration 010. This reduces ROOT dependence on the broad application snapshot.
2. Tenant identity/session repository, after documenting the verified-claim issuance/validation protocol from migrations 007–014.
3. Employee focus-session lifecycle and focus-event persistence.
4. Reward catalog, redemption, and coin ledger.
5. Tasks, goals, challenges, notifications, and analytics.
6. Bonus approvals/distributions and audit.
7. Subscription, checkout, webhook, and remaining platform operations.
8. Remove the JSONB snapshot only after every collection has a verified relational owner and parity/rollback has passed.

### Current decision

The measured 166 call sites make a full persistence replacement unsafe as a single patch. Stage 2B.9 should be implemented as an incremental strangler migration, with the JSONB store retained as a temporary compatibility/rollback mechanism, not as the permanent source of truth. No production data cutover is permitted until each slice passes its acceptance gates.
