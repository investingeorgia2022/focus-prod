# FOCUS Rewards — PostgreSQL 16 Migration `001`–`010` & Atomic `009` Deployment Runbook

## 1. Purpose & Non-Negotiable Constraints

`migrations/009_subscription_integrity_alignment.sql` executes `INSERT`/`UPDATE` statements as `focus_migrator` on four `FORCE ROW LEVEL SECURITY` tables (`audit_action_catalog`, `platform_plans`, `subscriptions`, `organizations`) whose active policies from `007` only permit runtime context or `focus_definer`:

- Because `009:176–192` asserts **inside its own transaction** that every non-extension table in `public` has `relrowsecurity = TRUE AND relforcerowsecurity = TRUE`, wrapping `009` with `ALTER TABLE ... NO FORCE ROW LEVEL SECURITY` fails the migration's own post-check.
- Because `009` already contains outer `BEGIN;` (`line 10`) and `COMMIT;` (`line 194`), naively running `\i migrations/009_subscription_integrity_alignment.sql` inside an outer manual `psql` transaction would cause `009:194` (`COMMIT;`) to commit prematurely before cleanup `DROP POLICY` statements execute.
- `migrations/001`–`009` are **strictly immutable** and must never be edited.

---

## 2. Exact End-to-End Execution Order & Role Matrix

| Step | Artifact | Execution Role | RLS / `FORCE RLS` State | Notes |
| --- | --- | --- | --- | --- |
| 0 | `scripts/db/bootstrap_roles.sql` | `postgres` (`cloudsqlsuperuser`) | `N/A` (cluster role/ext bootstrap) | Installs `pgcrypto`, creates `focus_migrator`, `focus_definer`, `focus_app_runtime`, `focus_webhook_runtime`, `focus_migrate_service`, `focus_app_service`, `focus_webhook_service`; locks down `public`, transfers existing ownership to `focus_migrator`, configures `ALTER DEFAULT PRIVILEGES`. |
| 1 | `001`–`006` | `focus_migrate_service` -> `SET LOCAL ROLE focus_migrator` | Enabled + forced progressively (`002`+) | Acquires `pg_advisory_xact_lock(hashtext('focus_rewards_schema_migrations')::BIGINT)`. Each file executes inside one atomic transaction. |
| 2 | `007_security_roles_preauth_and_privacy.sql` | `focus_migrate_service` -> `SET LOCAL ROLE focus_migrator` | `ENABLE` + `FORCE` on all tables | Locks `audit_action_catalog` (`007:1013`), `organizations` (`007:891`), `subscriptions` (`007:909`), `platform_plans` (`006:84`). |
| 3 | `008_platform_commercial_visibility_and_seat_enforcement.sql` | `focus_migrator` (`SET LOCAL ROLE focus_definer` transiently for definer RPCs) | `FORCE RLS` active throughout | Verifies `007` role separation and `FORCE RLS`. |
| 4 | `009_subscription_integrity_alignment.sql` via atomic runner wrapper | `focus_migrate_service` -> `SET LOCAL ROLE focus_migrator` | `FORCE RLS` **strictly `TRUE` at every instant** | Uses temporary `_deploy_009_migrator` policies (`TO focus_migrator`) created & dropped within the **same single transaction**. Runtime/webhook roles gain **zero** access changes. |
| 5 | `010_stage2b_entitlement_and_webhook_parity.sql` | `focus_migrator` (`SET LOCAL ROLE focus_definer` transiently for definer RPCs) | `FORCE RLS` active throughout | Enforces canonical 5/10/17 features, `legacy_audit_archive`, `billing_checkout_intents`, tightened RLS on `additional_seat_purchases`/`entitlement_violations`, zero leftover `_deploy_%` check, zero write grants on locked tables to `focus_app_runtime`. |

---

## 3. Atomic Wrapper Mechanism for Migration 009 (`scripts/db/migrate.mjs`)

For Migration `009`, `buildMigration009AtomicSql()` constructs a single PostgreSQL 16 transaction:

1. `BEGIN;`
2. `SELECT pg_advisory_xact_lock(hashtext('focus_rewards_schema_migrations')::BIGINT);` — serializes concurrent deploy pipelines without affecting unrelated connections.
3. `SET LOCAL ROLE focus_migrator;` — ensures `CURRENT_USER = 'focus_migrator'` (`NOSUPERUSER`, `NOBYPASSRLS`).
4. **Pre-check `DO $$` block**:
   - Verifies `CURRENT_USER = 'focus_migrator'` and `schema_migrations` version `8` is already applied.
   - Queries `pg_class` to fail closed unless all 4 target tables (`audit_action_catalog`, `platform_plans`, `subscriptions`, `organizations`) already have `relrowsecurity = TRUE AND relforcerowsecurity = TRUE`.
5. **Temporary `TO focus_migrator` Permissive Policies**:
   - Drops (if present) and creates `_deploy_009_migrator` (`AS PERMISSIVE FOR ALL TO focus_migrator USING (CURRENT_USER = 'focus_migrator') WITH CHECK (CURRENT_USER = 'focus_migrator')`) on ONLY:
     - `public.audit_action_catalog`
     - `public.platform_plans`
     - `public.subscriptions`
     - `public.organizations`
   - Because `TO focus_migrator` matches only `focus_migrator`, concurrent sessions executing as `focus_app_runtime` or `focus_webhook_runtime` are unaffected, and `FORCE ROW LEVEL SECURITY` stays enabled throughout.
6. **Unmodified `009` Logical Body**:
   - `stripOuterSqlTransactionBoundaries()` strips **only** the outer opening `BEGIN;` (`009:10`) and closing `COMMIT;` (`009:194`) after validating that zero nested top-level `BEGIN`/`COMMIT`/`ROLLBACK`/`START TRANSACTION`/`SAVEPOINT` statements exist outside dollar-quoted blocks (`DO $$ ... $$`), string literals, or comments.
   - Executes every statement of `009:12–192`, including `009:176–192` (`FORCE RLS` check) and `INSERT INTO public.schema_migrations (version, name) VALUES (9, ...)`.
7. **Deterministic Cleanup & Verification**:
   - `DROP POLICY IF EXISTS _deploy_009_migrator ON public.<table_name>;` for all 4 tables.
   - Post-cleanup `DO $$` block asserts `pg_policies` contains zero rows in `public` where `policyname LIKE '\_deploy\_%' ESCAPE '\'`.
8. `COMMIT;`

### Failure, Rollback, Concurrency & Retry Semantics

- **Mid-flight failure**: Any SQL error in pre-checks, temporary policy setup, `009`'s body, `009:176–192` assertions, or `_deploy_%` cleanup immediately aborts the transaction; `COMMIT` is never reached and PostgreSQL rolls back all DDL/DML atomically (`_deploy_009_migrator` policies do not survive rollback). `scripts/db/migrate.mjs` also explicitly issues `ROLLBACK;` on catch before closing.
- **Retry safety**: Because `schema_migrations` version `9` and all `009` changes roll back together, retrying after fixing the cause finds a clean pre-`009` state and re-runs deterministically.
- **Concurrent runners**: `pg_advisory_xact_lock(hashtext('focus_rewards_schema_migrations')::BIGINT)` forces a second concurrent deployer to block cleanly until the first transaction commits or rolls back, then skip already-applied versions via `schema_migrations`.

---

## 4. Production Invocation Commands

### Option A (Preferred): Automated Node Migration Runner

```bash
# 1. Inspect planned sequence offline (zero DB connection):
node scripts/db/migrate.mjs --plan

# 2. Bootstrap roles once as Cloud SQL postgres superuser:
psql "$DATABASE_URL_ADMIN" -v ON_ERROR_STOP=1 -f scripts/db/bootstrap_roles.sql

# 3. Apply all pending migrations (001..010) atomically as focus_migrate_service:
DATABASE_URL_MIGRATOR="postgres://focus_migrate_service:***@HOST:5432/focus_rewards" \
  node scripts/db/migrate.mjs
```

### Option B (`psql` Manual Pipeline Without Nesting Raw `\i 009`)

Never pipe raw `\i migrations/009_subscription_integrity_alignment.sql` inside another `BEGIN;` block. Instead emit the exact single-transaction wrapper from `migrate.mjs` directly to `psql`:

```bash
psql "$DATABASE_URL_MIGRATOR" -v ON_ERROR_STOP=1 -c "SET ROLE focus_migrator;" -f migrations/001_initial_enterprise_schema.sql
# ... 002..008 via migrate.mjs or individual -f calls ...

# Migration 009 via generated single-transaction atomic wrapper:
node scripts/db/migrate.mjs --print-009-wrapper | psql "$DATABASE_URL_MIGRATOR" -v ON_ERROR_STOP=1

# Migration 010:
psql "$DATABASE_URL_MIGRATOR" -v ON_ERROR_STOP=1 -f migrations/010_stage2b_entitlement_and_webhook_parity.sql
```
