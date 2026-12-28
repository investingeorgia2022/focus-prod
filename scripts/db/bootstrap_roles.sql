-- ============================================================================
-- FOCUS Rewards — Out-of-Band Cloud SQL PostgreSQL 16 Role & Ownership Bootstrap
--
-- EXECUTION ORDER (MANDATORY):
--   1. Cloud SQL PG 16 provisioning (database + login accounts created via IAM/Terraform/gcloud).
--   2. Execute THIS FILE ONCE (and re-run idempotently if needed) as `postgres`
--      (`cloudsqlsuperuser`) BEFORE running numbered migrations 001..007 as
--      `focus_migrate_service` (`SET ROLE focus_migrator`).
--   3. Do NOT include this file inside migrations/ (migrations run as `focus_migrator`
--      without CREATEROLE or superuser privileges).
--
-- SECURITY GUARANTEES:
--   - Zero hardcoded passwords (Cloud SQL Secret Manager / IAM sets login credentials).
--   - Zero SUPERUSER or BYPASSRLS attributes on any custom role.
--   - Strict runtime isolation: neither `focus_app_service`/`focus_app_runtime` nor
--     `focus_webhook_service`/`focus_webhook_runtime` holds membership in `focus_definer`
--     or `focus_migrator`.
--   - Fail-closed default privileges for future migrations (008+): new tables,
--     sequences, and functions created by `focus_migrator` grant NOTHING to PUBLIC or
--     runtime roles by default; future migrations must explicitly enable FORCE RLS
--     and grant minimal privileges.
-- ============================================================================

BEGIN;

-- 0. Verify executor has CREATEROLE (e.g. Cloud SQL `postgres` / `cloudsqlsuperuser`)
DO $$
DECLARE
  v_can_create_role BOOLEAN;
BEGIN
  SELECT rolcreaterole OR rolsuper
  INTO v_can_create_role
  FROM pg_roles
  WHERE rolname = CURRENT_USER;

  IF NOT COALESCE(v_can_create_role, FALSE) THEN
    RAISE EXCEPTION 'bootstrap_roles.sql must be executed by a role with CREATEROLE (e.g. Cloud SQL postgres), current role: %', CURRENT_USER;
  END IF;
END $$;

-- 1. Cryptographic Extension Required by Migration 007 (pgcrypto in public)
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public;

-- 2. Non-Login Functional Roles (Cloud SQL PG 16 Safe: NOSUPERUSER NOBYPASSRLS)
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
-- PostgreSQL 16-18 non-superuser CREATEROLE compatibility: transferring ownership
-- requires SET privilege on the target role. Grant it temporarily if missing and
-- revoke it at the end of Section 6.
DO $$
DECLARE
  v_is_super BOOLEAN;
BEGIN
  SELECT rolsuper INTO v_is_super FROM pg_roles WHERE rolname = CURRENT_USER;
  IF NOT COALESCE(v_is_super, FALSE) AND NOT pg_has_role(CURRENT_USER, 'focus_migrator', 'SET') THEN
    EXECUTE format('GRANT focus_migrator TO %I WITH SET TRUE', CURRENT_USER);
    PERFORM set_config('vanta.temp_migrator_set_grant', 'on', TRUE);
  END IF;
END $$;

ALTER SCHEMA public OWNER TO focus_migrator;

REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO focus_migrator;
GRANT USAGE ON SCHEMA public TO focus_app_runtime;
GRANT USAGE ON SCHEMA public TO focus_webhook_runtime;
GRANT USAGE ON SCHEMA public TO focus_definer;

-- Revoke direct schema PUBLIC defaults on any already-present objects
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;

-- Re-grant pgcrypto extension functions to focus_definer / focus_migrator (and USAGE only where required)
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

-- 6. Transfer Ownership of Pre-Existing Application Objects (001..006) to `focus_migrator`
-- Skips extension-owned objects (such as pgcrypto functions/operators).
DO $$
DECLARE
  rel_rec RECORD;
  fn_rec RECORD;
BEGIN
  -- Tables & views (sequences tied to SERIAL columns move with owned table, plus standalone below)
  FOR rel_rec IN
    SELECT c.relname, c.relkind
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p', 'v', 'm')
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

-- Clean up temporary non-superuser SET membership granted in Section 5
DO $$
BEGIN
  IF current_setting('vanta.temp_migrator_set_grant', TRUE) = 'on' THEN
    EXECUTE format('REVOKE focus_migrator FROM %I', CURRENT_USER);
  END IF;
END $$;

-- 7. Fail-Closed Default Privileges for Future Migrations (008+)
-- Objects created by `focus_migrator` or `focus_definer` grant ZERO access to PUBLIC or runtime roles by default.
ALTER DEFAULT PRIVILEGES FOR ROLE focus_migrator IN SCHEMA public
  REVOKE ALL ON TABLES FROM PUBLIC, focus_app_runtime, focus_webhook_runtime;
ALTER DEFAULT PRIVILEGES FOR ROLE focus_migrator IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM PUBLIC, focus_app_runtime, focus_webhook_runtime;
ALTER DEFAULT PRIVILEGES FOR ROLE focus_migrator IN SCHEMA public
  REVOKE ALL ON FUNCTIONS FROM PUBLIC, focus_app_runtime, focus_webhook_runtime;

ALTER DEFAULT PRIVILEGES FOR ROLE focus_definer IN SCHEMA public
  REVOKE ALL ON TABLES FROM PUBLIC, focus_app_runtime, focus_webhook_runtime;
ALTER DEFAULT PRIVILEGES FOR ROLE focus_definer IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM PUBLIC, focus_app_runtime, focus_webhook_runtime;
ALTER DEFAULT PRIVILEGES FOR ROLE focus_definer IN SCHEMA public
  REVOKE ALL ON FUNCTIONS FROM PUBLIC, focus_app_runtime, focus_webhook_runtime;

COMMIT;
