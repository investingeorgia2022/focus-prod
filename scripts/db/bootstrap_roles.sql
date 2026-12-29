-- ============================================================================
-- VANTA — Out-of-Band Render PostgreSQL 18 Role & Ownership Bootstrap
--
-- EXECUTION ORDER (MANDATORY):
--   1. Provision Render PostgreSQL 18 database and connect as the database owner
--      (requires CREATEROLE or SUPERUSER; managed Render Postgres does not grant
--      SUPERUSER).
--   2. Execute THIS FILE ONCE (safe to re-run idempotently) as the database owner
--      BEFORE running numbered migrations 001–018 as `focus_migrate_service`
--      (`SET ROLE focus_migrator` via `scripts/db/migrate.mjs` or startup bootstrap).
--   3. Do NOT include this file inside migrations/ (migrations run as `focus_migrator`
--      without CREATEROLE or superuser privileges).
--
-- SECURITY GUARANTEES:
--   - Zero hardcoded passwords (set login passwords out-of-band via `\password`).
--   - Zero SUPERUSER or BYPASSRLS attributes on any custom role.
--   - Strict runtime isolation: neither `focus_app_service`/`focus_app_runtime` nor
--     `focus_webhook_service`/`focus_webhook_runtime` holds membership in `focus_definer`
--     or `focus_migrator`.
--   - Least-privilege cleanup: temporary non-superuser `SET` memberships on
--     `focus_migrator` and `focus_definer` (and temporary database-level `CREATE`
--     for `focus_migrator`) are revoked after `ALTER DEFAULT PRIVILEGES` succeeds
--     using PostgreSQL 16–18 `REVOKE SET OPTION FOR` so `ADMIN OPTION` is preserved
--     for idempotent reruns.
--   - Fail-closed default privileges for future migrations: new tables, sequences,
--     and functions created by `focus_migrator` or `focus_definer` grant NOTHING to
--     PUBLIC or runtime roles by default; migrations must explicitly enable FORCE RLS
--     and grant minimal privileges.
-- ============================================================================

BEGIN;

-- 0. Verify executor has CREATEROLE or SUPERUSER (Render PG 18 owner role / admin role)
DO $$
DECLARE
  v_can_create_role BOOLEAN;
BEGIN
  SELECT rolcreaterole OR rolsuper
  INTO v_can_create_role
  FROM pg_roles
  WHERE rolname = CURRENT_USER;

  IF NOT COALESCE(v_can_create_role, FALSE) THEN
    RAISE EXCEPTION 'bootstrap_roles.sql must be executed by a role with CREATEROLE or SUPERUSER, current role: %', CURRENT_USER;
  END IF;
END $$;

-- 1. Cryptographic Extension Required by Migration 007 (pgcrypto in public)
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public;

-- 2. Non-Login Functional Roles (PostgreSQL 16–18 Safe: NOSUPERUSER NOBYPASSRLS)
DO $$
DECLARE
  r_name TEXT;
BEGIN
  FOREACH r_name IN ARRAY ARRAY[
    'focus_migrator',
    'focus_definer',
    'focus_app_runtime',
    'focus_webhook_runtime'
  ]
  LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r_name) THEN
      EXECUTE format(
        'CREATE ROLE %I NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOREPLICATION',
        r_name
      );
    ELSE
      EXECUTE format(
        'ALTER ROLE %I NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOREPLICATION',
        r_name
      );
    END IF;
  END LOOP;
END $$;

-- 3. Service Login Roles (No Hardcoded Passwords; Credentials Managed Out-of-Band)
DO $$
DECLARE
  svc_name TEXT;
BEGIN
  FOREACH svc_name IN ARRAY ARRAY[
    'focus_migrate_service',
    'focus_app_service',
    'focus_webhook_service'
  ]
  LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = svc_name) THEN
      EXECUTE format(
        'CREATE ROLE %I LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOREPLICATION',
        svc_name
      );
    ELSE
      EXECUTE format(
        'ALTER ROLE %I LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOREPLICATION',
        svc_name
      );
    END IF;
  END LOOP;
END $$;

-- 4. Exact Role Membership & Separation Enforcement
-- Migration service can assume `focus_migrator`; `focus_migrator` can transfer function ownership to `focus_definer` (SET TRUE, INHERIT FALSE)
GRANT focus_migrator TO focus_migrate_service WITH INHERIT TRUE, SET TRUE;
GRANT focus_definer TO focus_migrator WITH INHERIT FALSE, SET TRUE;

-- Runtime app service holds ONLY `focus_app_runtime`
GRANT focus_app_runtime TO focus_app_service WITH INHERIT TRUE, SET TRUE;

-- Webhook service holds ONLY `focus_webhook_runtime`
GRANT focus_webhook_runtime TO focus_webhook_service WITH INHERIT TRUE, SET TRUE;

-- Defense in depth: guarantee zero cross-role privilege paths
DO $$
DECLARE
  pair RECORD;
BEGIN
  FOR pair IN
    SELECT * FROM (VALUES
      ('focus_definer',         'focus_app_runtime'),
      ('focus_definer',         'focus_app_service'),
      ('focus_definer',         'focus_webhook_runtime'),
      ('focus_definer',         'focus_webhook_service'),
      ('focus_migrator',        'focus_app_runtime'),
      ('focus_migrator',        'focus_app_service'),
      ('focus_migrator',        'focus_webhook_runtime'),
      ('focus_migrator',        'focus_webhook_service'),
      ('focus_app_runtime',     'focus_webhook_runtime'),
      ('focus_app_runtime',     'focus_webhook_service'),
      ('focus_webhook_runtime', 'focus_app_runtime'),
      ('focus_webhook_runtime', 'focus_app_service')
    ) AS t(role_to_revoke, member_role)
  LOOP
    IF pg_has_role(pair.member_role, pair.role_to_revoke, 'MEMBER') THEN
      EXECUTE format('REVOKE %I FROM %I', pair.role_to_revoke, pair.member_role);
    END IF;
  END LOOP;
END $$;

-- 5. Schema `public` Lockdown & Ownership
-- PostgreSQL 16–18 non-superuser CREATEROLE compatibility:
--   - Transferring ownership and running `ALTER DEFAULT PRIVILEGES FOR ROLE ...`
--     require SET privilege on both `focus_migrator` and `focus_definer`.
--   - Changing schema `public` ownership also requires `CREATE` on the current
--     database for `focus_migrator`.
-- All temporary grants are tracked transaction-locally and revoked in Section 8
-- only after all `ALTER DEFAULT PRIVILEGES` operations succeed.
DO $$
DECLARE
  v_is_super BOOLEAN;
  v_db TEXT := current_database();
BEGIN
  SELECT rolsuper INTO v_is_super FROM pg_roles WHERE rolname = CURRENT_USER;
  IF NOT COALESCE(v_is_super, FALSE) THEN
    IF NOT pg_has_role(CURRENT_USER, 'focus_migrator', 'SET') THEN
      EXECUTE format('GRANT focus_migrator TO %I WITH SET TRUE', CURRENT_USER);
      PERFORM set_config('vanta.temp_migrator_set_grant', 'on', TRUE);
    END IF;

    IF NOT pg_has_role(CURRENT_USER, 'focus_definer', 'SET') THEN
      EXECUTE format('GRANT focus_definer TO %I WITH SET TRUE', CURRENT_USER);
      PERFORM set_config('vanta.temp_definer_set_grant', 'on', TRUE);
    END IF;

    IF NOT has_database_privilege('focus_migrator', v_db, 'CREATE') THEN
      EXECUTE format('GRANT CREATE ON DATABASE %I TO focus_migrator', v_db);
      PERFORM set_config('vanta.temp_migrator_db_create', 'on', TRUE);
    END IF;
  END IF;
END $$;

-- Transfer schema `public` ownership idempotently
DO $$
BEGIN
  IF (
    SELECT pg_get_userbyid(nspowner)
    FROM pg_namespace
    WHERE nspname = 'public'
  ) IS DISTINCT FROM 'focus_migrator' THEN
    EXECUTE 'ALTER SCHEMA public OWNER TO focus_migrator';
  END IF;
END $$;

-- Apply schema `public` ACLs as `focus_migrator` (owner on both first run and reruns)
SET LOCAL ROLE focus_migrator;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO focus_migrator;
GRANT USAGE ON SCHEMA public TO focus_app_runtime;
GRANT USAGE ON SCHEMA public TO focus_webhook_runtime;
GRANT USAGE ON SCHEMA public TO focus_definer;
RESET ROLE;

-- Re-grant pgcrypto extension functions to focus_definer / focus_migrator
DO $$
DECLARE
  ext_fn RECORD;
BEGIN
  FOR ext_fn IN
    SELECT n.nspname AS schema_name,
           p.proname AS func_name,
           pg_get_function_identity_arguments(p.oid) AS args
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    JOIN pg_depend d ON d.objid = p.oid AND d.deptype = 'e'
    JOIN pg_extension e ON e.oid = d.refobjid
    WHERE e.extname = 'pgcrypto'
      AND n.nspname = 'public'
  LOOP
    EXECUTE format(
      'GRANT EXECUTE ON FUNCTION %I.%I(%s) TO focus_definer, focus_migrator',
      ext_fn.schema_name, ext_fn.func_name, ext_fn.args
    );
  END LOOP;
END $$;

-- 6. Transfer Ownership of Pre-Existing Application Objects (001–018) to `focus_migrator`
-- Skips extension-owned objects (such as pgcrypto) and objects already owned by `focus_migrator`.
DO $$
DECLARE
  v_migrator_oid OID;
  rel_rec RECORD;
  fn_rec RECORD;
BEGIN
  SELECT oid INTO v_migrator_oid FROM pg_roles WHERE rolname = 'focus_migrator';

  -- Tables & views (sequences tied to SERIAL columns move with owned table, plus standalone below)
  FOR rel_rec IN
    SELECT c.relname, c.relkind
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p', 'v', 'm')
      AND c.relowner <> v_migrator_oid
      AND NOT EXISTS (
        SELECT 1 FROM pg_depend d
        WHERE d.objid = c.oid AND d.deptype = 'e'
      )
  LOOP
    EXECUTE format('ALTER TABLE public.%I OWNER TO focus_migrator', rel_rec.relname);
  END LOOP;

  -- Sequences (handles any standalone sequence not owned by a table column)
  FOR rel_rec IN
    SELECT c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind = 'S'
      AND c.relowner <> v_migrator_oid
      AND NOT EXISTS (
        SELECT 1 FROM pg_depend d
        WHERE d.objid = c.oid AND d.deptype = 'e'
      )
  LOOP
    EXECUTE format('ALTER SEQUENCE public.%I OWNER TO focus_migrator', rel_rec.relname);
  END LOOP;

  -- User-defined functions/procedures (excluding pgcrypto / extension members)
  FOR fn_rec IN
    SELECT p.proname,
           p.prokind,
           pg_get_function_identity_arguments(p.oid) AS args
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prokind IN ('f', 'p')
      AND p.proowner <> v_migrator_oid
      AND NOT EXISTS (
        SELECT 1 FROM pg_depend d
        WHERE d.objid = p.oid AND d.deptype = 'e'
      )
  LOOP
    IF fn_rec.prokind = 'p' THEN
      EXECUTE format('ALTER PROCEDURE public.%I(%s) OWNER TO focus_migrator', fn_rec.proname, fn_rec.args);
    ELSE
      EXECUTE format('ALTER FUNCTION public.%I(%s) OWNER TO focus_migrator', fn_rec.proname, fn_rec.args);
    END IF;
  END LOOP;
END $$;

-- Revoke direct PUBLIC privileges on all objects in `public` as `focus_migrator`
-- (runs after Section 6 so it covers both newly transferred objects on first execution
-- and already-owned objects on idempotent reruns)
SET LOCAL ROLE focus_migrator;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
RESET ROLE;

-- 7. Fail-Closed Default Privileges for Migrations (001–018+)
-- Execute each block AS the target role via `SET LOCAL ROLE ...` so PostgreSQL 16–18
-- satisfies `has_privs_of_role(GetUserId(), roleId)` even when the executor only holds
-- temporary `SET` membership (without `INHERIT`).
SET LOCAL ROLE focus_migrator;
ALTER DEFAULT PRIVILEGES FOR ROLE focus_migrator IN SCHEMA public
  REVOKE ALL ON TABLES FROM PUBLIC, focus_app_runtime, focus_webhook_runtime;
ALTER DEFAULT PRIVILEGES FOR ROLE focus_migrator IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM PUBLIC, focus_app_runtime, focus_webhook_runtime;
ALTER DEFAULT PRIVILEGES FOR ROLE focus_migrator IN SCHEMA public
  REVOKE ALL ON FUNCTIONS FROM PUBLIC, focus_app_runtime, focus_webhook_runtime;

-- Temporarily grant `CREATE` on `public` to `focus_definer` only if missing so
-- schema-scoped `ALTER DEFAULT PRIVILEGES` succeeds across PostgreSQL 16–18,
-- then immediately revoke it below before COMMIT (preserving Migration 016 invariants).
DO $$
BEGIN
  IF NOT has_schema_privilege('focus_definer', 'public', 'CREATE') THEN
    GRANT CREATE ON SCHEMA public TO focus_definer;
    PERFORM set_config('vanta.temp_definer_schema_create', 'on', TRUE);
  END IF;
END $$;
RESET ROLE;

SET LOCAL ROLE focus_definer;
ALTER DEFAULT PRIVILEGES FOR ROLE focus_definer IN SCHEMA public
  REVOKE ALL ON TABLES FROM PUBLIC, focus_app_runtime, focus_webhook_runtime;
ALTER DEFAULT PRIVILEGES FOR ROLE focus_definer IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM PUBLIC, focus_app_runtime, focus_webhook_runtime;
ALTER DEFAULT PRIVILEGES FOR ROLE focus_definer IN SCHEMA public
  REVOKE ALL ON FUNCTIONS FROM PUBLIC, focus_app_runtime, focus_webhook_runtime;
RESET ROLE;

SET LOCAL ROLE focus_migrator;
DO $$
BEGIN
  IF current_setting('vanta.temp_definer_schema_create', TRUE) = 'on' THEN
    REVOKE CREATE ON SCHEMA public FROM focus_definer;
  END IF;
END $$;
RESET ROLE;

-- 8. Clean Up Temporary Non-Superuser Privileges (After Section 7 Succeeds)
-- Uses PostgreSQL 16–18 `REVOKE SET OPTION FOR` so the creator's `ADMIN OPTION`
-- remains intact for future idempotent reruns.
DO $$
DECLARE
  v_db TEXT := current_database();
BEGIN
  IF current_setting('vanta.temp_migrator_db_create', TRUE) = 'on' THEN
    EXECUTE format('REVOKE CREATE ON DATABASE %I FROM focus_migrator', v_db);
  END IF;

  IF current_setting('vanta.temp_migrator_set_grant', TRUE) = 'on' THEN
    EXECUTE format('REVOKE SET OPTION FOR focus_migrator FROM %I', CURRENT_USER);
  END IF;

  IF current_setting('vanta.temp_definer_set_grant', TRUE) = 'on' THEN
    EXECUTE format('REVOKE SET OPTION FOR focus_definer FROM %I', CURRENT_USER);
  END IF;
END $$;

COMMIT;
