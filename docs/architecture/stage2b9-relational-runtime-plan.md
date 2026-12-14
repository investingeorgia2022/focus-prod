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
