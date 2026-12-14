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


---

## Stage 2B.9.3 — Verified Database Identity Context Integration Gate

### Database protocol found in Migration 007

The verified identity mechanism is not a caller-selected organization setting. The migration defines `public.auth_init_session_context(p_raw_session_token)`, which:
- validates the raw session token against the persisted session record;
- binds the authenticated user, organization, effective role, backend PID, and current transaction ID;
- stores a private transaction claim in `_db_tx_context_claims`;
- creates an HMAC over the claim using a DB-managed context key;
- sets transaction-local GUC values, including `app.current_ctx_mac`;
- makes `_app_verified_claim()` verify the private claim, transaction identity, backend PID, and HMAC before RLS helper functions return identity.

The claim is transaction-bound and must be initialized and used on the same PostgreSQL connection and transaction. A pool checkout or a later query on another connection cannot reuse the context.

### Runtime integration check

Static search of `server.ts`, `src/server/focusBackend.ts`, and `src/server/pgPersistentStore.ts` found no references to `auth_init_session_context`, `_app_verified_claim`, or the context-MAC GUCs. The existing persistence adapter's operational queries are instead the whole-state load/save calls described above.

This does not prove that no external wrapper or deployment-specific component exists, but it does mean the inspected Node runtime files do not show the verified-claim initialization path.

### New hard gate before any relational repository can ship

Implement a dedicated transaction-scoped PostgreSQL request context API that:
1. checks out one pool client;
2. begins a transaction;
3. invokes `auth_init_session_context($rawSessionToken)` on that client;
4. verifies exactly one active identity row is returned (and handles unauthenticated flows separately);
5. performs all tenant SQL using that same client/transaction;
6. commits or rolls back and releases the client in a `finally` block;
7. never logs or persists the raw session token;
8. never accepts organization ID or role as trusted input from the HTTP request.

For unauthenticated login, registration, webhook, maintenance, and platform bootstrap paths, define separate narrow-purpose DB functions/roles and do not manufacture a tenant claim. The webhook role must remain separate from the normal application runtime role.

### Acceptance tests required

- Valid session creates a claim bound to the current backend PID and transaction ID.
- Invalid, expired, revoked, or mismatched session creates no usable claim.
- Caller-forged GUCs without a valid private claim are rejected by RLS.
- Claim cannot be reused after COMMIT/ROLLBACK or on another pooled connection.
- SAVEPOINT/rollback behavior cannot restore or forge an earlier claim.
- A tenant A session cannot read or mutate tenant B rows even if request parameters contain tenant B identifiers.
- Platform-owner identity cannot read employee operational tables; only approved commercial/aggregate functions are reachable.
- The test runs as the exact least-privilege production runtime role, not a table owner or superuser.

### Conclusion

The verified-claim database security design is present in migration source, but its integration into the inspected Node request path is not demonstrated. Therefore relational runtime work must begin with the transaction-scoped identity adapter and tests, not with direct SQL repositories or arbitrary `set_config` calls.

## Stage 2B.9.4 — Transaction Context Adapter and HTTP Integration Gate

### Verified findings from the current server path

- `server.ts` extracts the raw session token from the Bearer header or `focus_session` cookie in `extractRequestToken()`.
- `requireAuth()` currently validates the signed application token with `verifyAuthToken()`, populates `req.auth`, and calls `service.assertSessionPermitted()`.
- PostgreSQL is initialized in `startServer()` through `createPostgresFocusDatabase()`; the store exposes the existing synchronous snapshot interface used by the backend.
- Migration 007's `auth_init_session_context(TEXT)` returns exactly one row with user, organization, effective role, domain, and step-up timestamp after validating the hashed raw session token. It binds its verified claim to the current PostgreSQL backend PID and transaction ID.
- Migration 007 grants execution of this function to `focus_app_runtime` through the existing runtime-function grant block.

### Why the adapter is not yet wired into `requireAuth()`

The RLS claim is valid only on the same PostgreSQL connection and transaction that executes protected SQL. Calling the initializer from Express middleware on a separate pooled connection, then continuing to use the current snapshot store, would not protect the store's later SQL. It would create a false sense of tenant isolation. The current store's synchronous `read/update/transact` API also cannot transparently await a per-request PostgreSQL transaction.

### Implemented isolated primitive

`src/server/pgVerifiedSessionContext.ts` checks out one client, begins a transaction, calls `auth_init_session_context($1)`, validates the returned identity, invokes the caller with that same client, and commits or rolls back. It never logs or returns the raw session token. Unit tests cover transaction ordering, empty identity, callback failure, malformed token, and discarding a client after rollback failure.

### Required next integration sequence

1. Add a request-scoped async database unit-of-work abstraction that owns the checked-out client and verified identity.
2. Move one narrow repository slice to SQL executed through that unit of work; do not route protected SQL through the legacy snapshot connection.
3. Add PostgreSQL 16 integration tests using the least-privilege `focus_app_runtime` role for valid/revoked sessions, forged GUC rejection, cross-tenant denial, root denial to employee operational rows, and context invalidation after transaction completion.
4. Only after the slice passes parity and RLS tests, expand to the next domain. Keep Migration 015 JSONB state available for rollback until all migrated slices have verified parity.

No HTTP route or production runtime was changed in this stage.


---

## Stage 2B.9.5 — Read-only Platform Aggregate Repository

### Implemented on the audit branch

- Added `src/server/pgPlatformAggregateRepository.ts`.
- Added `src/server/__tests__/pgPlatformAggregateRepository.test.ts`.
- The repository uses `withVerifiedSessionTransaction`; identity verification and all aggregate RPCs share one checked-out PostgreSQL client and transaction.
- It accepts only a verified `platform:platform_admin` identity in the `platform` domain before issuing any dashboard query.
- It calls only the pre-existing narrow aggregate functions:
  - `platform_get_org_commercial_usage(15)`
  - `platform_get_dashboard_aggregates(15)`
  - `platform_get_entitlement_usage_aggregates()`
  - `platform_get_readiness_metrics()`
- It does not issue direct SQL against employee, focus-session, focus-event, reward, or redemption tables. The approved SECURITY DEFINER functions return aggregate/commercial fields only.
- Tests cover same-transaction query ordering, rejection of non-platform identities, and fail-closed behavior when session initialization fails.

### Scope and limitations

This is a repository primitive, not yet an HTTP route and not yet a replacement for existing ROOT dashboard calls in `focusBackend.ts`. No runtime route has been redirected, no migration was added, and no live database was accessed. The existing JSONB snapshot remains unchanged.

### Acceptance still required

- CI must pass on the exact branch head.
- PostgreSQL 16 integration tests must invoke the repository using the real `focus_app_runtime` role and seeded platform/business sessions.
- Verify that a business owner cannot call the platform aggregate RPCs, ROOT cannot query operational tables directly, and the aggregate output contains no employee PII.
- Only after those checks should a dedicated HTTP endpoint be wired to this repository, without sending ROOT through the broad JSONB snapshot path.


### Stage 2B.9.5 — PostgreSQL 16 aggregate privacy verification

Added `scripts/db/tests/014_stage2b95_platform_aggregate_privacy.sql` and wired it into `.github/workflows/ci-verification.yml` after the existing security suite.

The disposable PostgreSQL 16 test now:
- seeds an isolated platform admin, business owner, and a real business focus-session row;
- authenticates as the actual `focus_app_runtime` role using `auth_init_session_context`;
- verifies ROOT cannot directly read the seeded `focus_sessions` row;
- verifies ROOT can call the four approved aggregate/readiness RPCs;
- checks the aggregate result shapes for employee-identifying fields;
- verifies a verified business-owner session is rejected by all four platform-only RPCs;
- removes its fixtures from the disposable CI database.

**Verification result:** GitHub Actions run [49283574105](https://github.com/investingeorgia2022/focus-prod/actions/runs/49283574105) passed on exact branch head `00a67d78a3d833d58926337b1938abf186de13fd`. The workflow also completed the existing unit, lint, build, migration, PostgreSQL security, HTTP integration, and Docker runtime/restart checks.

This proves the tested aggregate access path against the disposable PostgreSQL 16 CI database. It does not prove that the current production deployment is wired to this repository, does not replace the legacy JSONB runtime, and does not authorize merging or production cutover.


## Stage 2B.9.6 — HTTP/session integration blocker clarification

A source-level comparison of `server.ts`, `focusBackend.ts`, and Migration 007 found an important credential distinction:

- The HTTP Authorization/Cookie value is a signed application token. `verifyAuthToken()` validates it and extracts the opaque `sid` claim.
- Migration 007's `auth_init_session_context(TEXT)` does **not** validate that signed HTTP token. It hashes the supplied value and compares it to `user_sessions.session_hash`; Migration 007's legacy backfill creates that hash from `user_sessions.id`.
- Therefore the value passed to the database initializer must be the verified `sid` claim, not the complete signed bearer token. The transaction helper and aggregate repository now name this parameter `sessionId` to make that contract explicit.

### Why the HTTP endpoint is still not wired

The current Node login/session lifecycle in `focusBackend.ts` creates and renews sessions in the legacy snapshot store. Static inspection did not find runtime calls to the relational `auth_create_login_session` / `auth_init_session_context` path. Consequently, the relational `user_sessions` table is not yet demonstrated to contain the active sessions issued by the current HTTP login flow.

Wiring the aggregate endpoint now would make it fail closed for current users (or tempt an unsafe fallback to the JSONB snapshot). Neither is acceptable. The endpoint remains intentionally unwired.

### Next required slice

Implement and test the narrow relational authentication/session lifecycle so login, renewal, and revocation create/update/revoke the same `user_sessions` records that `auth_init_session_context` validates. Preserve the signed HTTP token boundary: Express must verify the signature, pass only its verified `sid` to the PostgreSQL unit of work, and let PostgreSQL independently validate the persisted session, status, expiry, and tenant identity. Add end-to-end tests for login → relational session row → verified transaction → revocation/expiry denial before exposing the ROOT aggregate route.

This is a deliberate security gate, not a production-ready endpoint. No HTTP route, production runtime, or live database was changed.


## Stage 2B.9.7 — Relational authentication/session primitives

### Implemented repository primitives

Added `src/server/pgRelationalAuthSession.ts`:
- `beginDatabaseLoginVerification(pool, email)` calls the database-owned, rate/identity-aware login challenge function and maps its authoritative identity result.
- `createDatabaseSessionMint(...)` generates an opaque 256-bit session ID, stores only its SHA-256 hash as the database session token hash, and calculates the Migration 007 HMAC payload exactly as `nonce|user_id|organization_id|role|session_hash`.
- `createDatabaseLoginSession(...)` calls the single-use challenge finalizer using parameterized SQL and verifies the returned user/org/role matches the login challenge identity.
- `revokeDatabaseLoginSession(...)` delegates revocation to the database function; it never updates `user_sessions` directly.
- Unit tests cover mint compatibility, weak-secret rejection, challenge mapping, session identity mismatch, parameterization, and revocation.

Added `AUTH_DB_MINT_SECRET` to `.env.example`. The secret must be at least 32 bytes and must match the separately provisioned PostgreSQL `login_mint` key. It must be supplied through the deployment secret manager, never committed.

### Important integration gate

These are tested repository primitives, **not yet the active HTTP login path**. The current login implementation still verifies credentials/MFA and issues its session through the JSONB snapshot store. Before switching the live login flow, the deployment must provision the same `AUTH_DB_MINT_SECRET` into the Node runtime and into PostgreSQL via the restricted `auth_set_login_mint_key(BYTEA, BOOLEAN)` function using the migration/admin procedure. The app must not attempt to rotate or read the database key at normal startup.

The next integration change must route the existing password/MFA-verified login through the DB challenge/finalizer, then sign the returned raw session ID into the existing HTTP token format. Renewal and logout must also use the relational session record. Do not remove legacy session handling until login, MFA recovery, renewal, logout, invitation acceptance, bootstrap, and dev-preview paths have explicit parity decisions and end-to-end tests.

No credentials or live database were accessed. No production session was changed.

### PostgreSQL 16 integration verification added

Added `scripts/db/tests/015_stage2b97_relational_auth_session.sql` to CI. It:
- provisions an isolated CI user and organization;
- provisions a fixed test-only `login_mint` key through `focus_migrator`;
- requests a one-time login challenge as `focus_app_runtime`;
- computes the HMAC proof outside the application role (the runtime role is not granted direct pgcrypto digest/HMAC access);
- finalizes the session as `focus_app_runtime`;
- verifies the raw opaque session ID establishes the correct database-verified identity;
- revokes the session and proves that the same ID can no longer establish a verified context;
- cleans up the test fixtures and test key.

**CI result:** GitHub Actions run [49287451850](https://github.com/investingeorgia2022/focus-prod/actions/runs/49287451850) passed on commit `3574e9dcce806409107cb8ff4e39b265334b854a`, including the new PostgreSQL 16 login/session integration test, the platform aggregate privacy test, the existing HTTP integration suite, Docker runtime/restart checks, TypeScript, unit tests, and build checks.

This validates the database protocol and the new Node repository primitives separately. It does not yet prove the live HTTP login route uses the relational session path; the legacy JSONB session lifecycle remains active until the next explicit integration slice.


## Stage 2B.9.8 — Verified relational logout-all primitive

### Implemented

Added `src/server/pgRelationalSessionLifecycle.ts`:
- `revokeDatabaseOwnSessions(pool, sessionId, reason)` establishes the database-verified identity with `withVerifiedSessionTransaction`.
- It invokes only `public.auth_revoke_own_sessions($1)`, which derives the user from the verified transaction claim; no user ID or organization ID is accepted from the HTTP caller.
- The identity initialization and revocation function execute on the same checked-out PostgreSQL client and transaction.
- The helper validates the returned revocation count and commits only on a valid result. Errors roll back; rollback failure causes the shared transaction helper to discard the connection.

Added `src/server/__tests__/pgRelationalSessionLifecycle.test.ts` with five tests covering same-transaction execution, missing verified identity, database failure rollback, invalid reason rejection before pool checkout, and invalid result handling.

### Scope boundary

This is a tested repository primitive only. It is **not wired to `/api/auth/logout-all`** because the current Express app does not yet expose the underlying PostgreSQL pool through a dedicated auth dependency, and its existing logout-all route still uses the JSONB snapshot service. No HTTP route, login behavior, session renewal behavior, migration, or production database was changed.

### Remaining lifecycle work

- Add relational session renewal with explicit preservation of the current sliding and absolute expiry rules.
- Introduce a narrow auth dependency boundary that exposes the PostgreSQL pool without coupling HTTP handlers to the snapshot store internals.
- Wire login, session restore/renewal, single logout, and logout-all together only after end-to-end tests prove the DB session row is the one validated by `auth_init_session_context`.
- Keep the existing legacy path available until parity is demonstrated for MFA, recovery codes, bootstrap, invitations, preview login, and remember-me expiry behavior.

No live database or production server was accessed. The new helper and tests are pending GitHub Actions verification.


## Stage 2B.9.9 — Bounded relational session renewal

### Implemented

Added migration `016_stage2b99_bounded_relational_session_renewal.sql` and registered its SHA-256 checksum. The new SECURITY DEFINER function `auth_renew_own_session()`:
- Requires the HMAC-verified transaction claim created by `auth_init_session_context` on the same backend and transaction.
- Derives the session hash, user, organization, and role from the private transaction claim; it accepts no caller-selected user or session ID.
- Updates only the authenticated session and never renews a revoked, expired, absolutely expired, or inactive-user session.
- Preserves existing policy: no renewal for non-Remember-Me sessions; 14-day sliding / 30-day absolute cap for business users; 7-day sliding / 14-day absolute cap for ROOT; renewal at most once per hour.
- Returns the DB-authoritative expiry and cookie max-age metadata for the HTTP layer.

Added `renewDatabaseOwnSession()` to `pgRelationalSessionLifecycle.ts`. It calls the renewal function only after verified session initialization, on the same checked-out PostgreSQL client and transaction. Unit tests cover Remember Me and standard-session behavior plus malformed DB metadata.

Extended PostgreSQL 16 integration test 015 to mint a Remember-Me session, move its renewal timestamp beyond the one-hour throttle, initialize a fresh verified transaction, and prove that the database applies the 14-day sliding policy.

### Scope and deployment boundary

The renewal function and repository adapter are implemented but are **not yet wired into Express session restore**. The HTTP layer still uses the legacy snapshot store. CI must pass on the exact branch head before this migration is considered verified. No live database, server, or production session was touched.


### 2B.9.9 verification follow-up

The first PostgreSQL 16 execution exposed a malformed dollar-quote delimiter in the new SQL integration test (the migration itself applied successfully under the least-privilege migration pattern). The test block now uses an explicit `$renew$` delimiter. The migration also derives the effective role with `COALESCE(NULLIF(user_sessions.role, ''), users.role)`, matching `auth_init_session_context` so ROOT sessions retain the stricter 7-day sliding / 14-day absolute policy even when the session role is inherited from the user record. The migration checksum was updated. These corrections require a fresh full CI run before acceptance.


The corrected PostgreSQL 16 Stage 2B.9.9 integration test now passes, and the live HTTP PostgreSQL integration suite also passes with migration 016. The subsequent Docker runtime check exposed one final stale assertion in `scripts/ci/verify-docker-runtime.mjs` (expected migrationVersion 15); it has been updated to 16. A fresh end-to-end CI run is required to verify the final branch head.


### Stage 2B.9.10 — isolated relational login orchestration adapter

Added `src/server/pgRelationalLogin.ts` and native Node tests in `src/server/__tests__/pgRelationalLogin.test.ts`.

The adapter composes the existing database-authoritative login challenge and session-mint primitives. It receives password verification and MFA verification as injected callbacks so the next integration step can reuse the application's existing password hashing, TOTP decryption, replay protection, and recovery-code verification rather than duplicating cryptography. It enforces the database-returned identity/status, invited and suspended states, organization access blocking, email-verification policy, MFA-required/invalid states, and session lifetime policy (standard 8 hours; business Remember Me 14-day sliding / 30-day absolute; ROOT 7-day sliding / 14-day absolute). Only a successful challenge and verification can mint a relational session. The raw opaque session ID is returned only to the caller and is never included in SQL parameters.

**Scope boundary:** this is an isolated orchestration adapter, not yet wired to `POST /api/auth/login`, `/api/auth/session`, or logout routes. The existing Express login flow remains unchanged. The adapter intentionally does not duplicate or replace password/MFA cryptography, login lockout storage, auth-token signing, or workspace construction. Those must be integrated together in a separately tested service boundary before enabling the route. No production runtime, live database, or deployment was changed.


### Stage 2B.9.11 — production password/MFA cryptography bridge

Extended `pgRelationalLogin.ts` with `createRelationalLoginCryptoDependencies()`. It reuses the existing application's password verifier, encrypted TOTP-secret decryption, RFC 6238 verifier (including last-used-step replay checks), recovery-code normalization, and constant-time opaque-hash comparison. It returns the matched TOTP step or matched recovery hash to the database session-mint RPC, which is responsible for atomically consuming/updating the one-time MFA state. No recovery code or TOTP replay marker is mutated in application memory.

Added tests for valid/invalid passwords, TOTP step verification, and recovery-code matching. The integration remains isolated: lockout/rate-limit state, signed token issuance, workspace hydration, and the Express login route are not switched. The current workspace still comes from the JSONB snapshot service, so a relational session alone is not yet sufficient to safely replace the legacy login route. No production database, server, or deployment was accessed.


### Stage 2B.9.12 — atomic relational MFA enforcement (Migration 017)

A source audit found that the previous relational session-mint RPC accepted missing MFA proof for accounts with MFA enabled, did not enforce monotonic TOTP replay protection, and could silently accept an already-consumed recovery hash. Migration 017 replaces the existing `auth_create_login_session` body while preserving its signature, owner, and grants.

The database now locks the authoritative user row before MFA checks; requires exactly one proof for MFA-enabled users; rejects MFA proof for accounts without MFA; accepts only a TOTP step within the current ±1 step window and strictly greater than the stored last-used step; and verifies that a recovery hash is currently present before consuming it. The locked row plus conditional update serializes concurrent login finalizations, so the same TOTP step or recovery hash cannot mint two sessions. The migration also rejects accounts still requiring password setup.

Added disposable PostgreSQL 16 integration coverage for missing-proof bypass, fresh TOTP acceptance, TOTP replay, unknown recovery hash, successful one-time recovery-code consumption, and migration version 17. CI applies migrations 001–017, verifies the new SHA-256 checksum, runs the MFA SQL suite, and expects readiness to report migration version 17.

The existing HTTP login route remains on the legacy JSONB session path. This migration changes the relational login primitive only; it does not enable relational login in production. No live database or deployment was accessed.


### Stage 2B.9.11 — relational login JWT issuance

Extended the isolated relational login adapter to sign the existing application-compatible auth token only after PostgreSQL successfully creates the session. The JWT `sid` is the same opaque raw session ID whose SHA-256 hash is stored in PostgreSQL; the JWT user, organization, role, and domain come from the database-verified login challenge. The token TTL matches the applicable server-side session policy (standard 8 hours; business Remember Me 14 days; ROOT Remember Me 7 days). Unsupported authentication domains fail closed.

Unit coverage verifies the issued token with the production `verifyAuthToken` verifier and asserts that its session and tenant identity match the DB-minted result.

**Scope boundary remains:** this does not wire `POST /api/auth/login` or `/api/auth/session`. The rest of the application still resolves workspace and most operational user data from the JSONB snapshot store. Switching the login route before relational workspace/user reads and session authorization are available would create split-brain identity and inconsistent authorization. The active login route therefore remains unchanged pending a request-scoped relational auth + workspace bridge and integration tests covering login, session restore/renewal, logout, logout-all, MFA, recovery codes, invitations, and billing-recovery behavior.
