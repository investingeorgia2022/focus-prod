-- ============================================================================
-- FOCUS Rewards — PostgreSQL Migration 015 (Stage 2B.4):
--   Durable Runtime Application State Store & Least-Privilege RPCs
--
-- Additive, non-destructive migration preserving migrations 001–014 untouched.
-- Adds `public.focus_runtime_state` with ENABLE + FORCE ROW LEVEL SECURITY and
-- two least-privilege `focus_definer` SECURITY DEFINER accessors granted
-- exclusively to `focus_app_runtime` (`runtime_app_state_load` and
-- `runtime_app_state_save`) so production Node.js instances backed by
-- external PostgreSQL can persist runtime state atomically with advisory locks
-- even under strict `focus_app_service` / `focus_app_runtime` isolation.
-- ============================================================================

BEGIN;

-- ============================================================================
-- 0. Migration Executor, Role Safety & Prerequisite Verification
-- ============================================================================
DO $$
DECLARE
  r_name TEXT;
BEGIN
  IF CURRENT_USER <> 'focus_migrator' THEN
    RAISE EXCEPTION 'Migration 015 must execute as focus_migrator (run SET ROLE focus_migrator first). Current role: %', CURRENT_USER;
  END IF;

  FOREACH r_name IN ARRAY ARRAY['focus_migrator', 'focus_definer', 'focus_app_runtime', 'focus_webhook_runtime', 'focus_migrate_service']
  LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r_name) THEN
      RAISE EXCEPTION 'Missing required role %. Execute scripts/db/bootstrap_roles.sql first.', r_name;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r_name AND (rolsuper OR rolbypassrls)) THEN
      RAISE EXCEPTION 'Security violation: role % must remain NOSUPERUSER NOBYPASSRLS.', r_name;
    END IF;
  END LOOP;

  IF NOT pg_has_role('focus_migrator', 'focus_definer', 'SET') THEN
    RAISE EXCEPTION 'focus_migrator must hold SET membership on focus_definer.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.schema_migrations WHERE version = 14) THEN
    RAISE EXCEPTION 'Migration 014 prerequisite missing from schema_migrations. Apply 001-014 first.';
  END IF;
END $$;

-- ============================================================================
-- 1. Hardened Runtime State Table & Strict RLS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.focus_runtime_state (
  state_key TEXT PRIMARY KEY,
  revision BIGINT NOT NULL DEFAULT 1,
  payload JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.focus_runtime_state OWNER TO focus_migrator;
ALTER TABLE public.focus_runtime_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.focus_runtime_state FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.focus_runtime_state FROM PUBLIC, focus_app_runtime, focus_webhook_runtime;
GRANT SELECT, INSERT, UPDATE ON TABLE public.focus_runtime_state TO focus_definer;

DROP POLICY IF EXISTS p_focus_runtime_state_definer ON public.focus_runtime_state;
CREATE POLICY p_focus_runtime_state_definer
  ON public.focus_runtime_state
  FOR ALL
  TO focus_definer
  USING (TRUE)
  WITH CHECK (TRUE);

-- ============================================================================
-- 2. SECURITY DEFINER State Accessors (Owned Exclusively by focus_definer)
-- ============================================================================
GRANT CREATE ON SCHEMA public TO focus_definer;
SET LOCAL ROLE focus_definer;

CREATE OR REPLACE FUNCTION public.runtime_app_state_load(
  p_state_key TEXT DEFAULT 'primary'
)
RETURNS TABLE (
  state_revision BIGINT,
  state_payload JSONB,
  state_updated_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_key TEXT := COALESCE(NULLIF(BTRIM(p_state_key), ''), 'primary');
BEGIN
  RETURN QUERY
  SELECT rs.revision, rs.payload, rs.updated_at
  FROM public.focus_runtime_state AS rs
  WHERE rs.state_key = v_key;
END;
$$;

CREATE OR REPLACE FUNCTION public.runtime_app_state_save(
  p_state_key TEXT,
  p_expected_revision BIGINT,
  p_payload JSONB
)
RETURNS TABLE (
  next_revision BIGINT,
  saved_at TIMESTAMPTZ
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_key TEXT := COALESCE(NULLIF(BTRIM(p_state_key), ''), 'primary');
  v_now TIMESTAMPTZ := clock_timestamp();
  v_current_rev BIGINT;
  v_next_rev BIGINT;
BEGIN
  IF p_payload IS NULL THEN
    RAISE EXCEPTION 'RUNTIME_STATE_PAYLOAD_REQUIRED' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('runtime_app_state:' || v_key)::BIGINT);

  SELECT rs.revision
  INTO v_current_rev
  FROM public.focus_runtime_state AS rs
  WHERE rs.state_key = v_key
  FOR UPDATE;

  IF NOT FOUND THEN
    v_next_rev := GREATEST(COALESCE(p_expected_revision, 0) + 1, 1);
    INSERT INTO public.focus_runtime_state (state_key, revision, payload, updated_at)
    VALUES (v_key, v_next_rev, p_payload, v_now);
  ELSE
    IF p_expected_revision IS NOT NULL AND p_expected_revision > 0 AND v_current_rev <> p_expected_revision THEN
      RAISE EXCEPTION 'RUNTIME_STATE_REVISION_CONFLICT: expected %, current %', p_expected_revision, v_current_rev
        USING ERRCODE = '40001';
    END IF;
    v_next_rev := v_current_rev + 1;
    UPDATE public.focus_runtime_state AS rs
    SET revision = v_next_rev,
        payload = p_payload,
        updated_at = v_now
    WHERE rs.state_key = v_key;
  END IF;

  RETURN QUERY SELECT v_next_rev, v_now;
END;
$$;

-- ============================================================================
-- 3. Ownership, Schema Lockdown & Least-Privilege Grants
-- ============================================================================
ALTER FUNCTION public.runtime_app_state_load(TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.runtime_app_state_save(TEXT, BIGINT, JSONB) OWNER TO focus_definer;

REVOKE ALL ON FUNCTION public.runtime_app_state_load(TEXT) FROM PUBLIC, focus_webhook_runtime;
GRANT EXECUTE ON FUNCTION public.runtime_app_state_load(TEXT) TO focus_app_runtime;

REVOKE ALL ON FUNCTION public.runtime_app_state_save(TEXT, BIGINT, JSONB) FROM PUBLIC, focus_webhook_runtime;
GRANT EXECUTE ON FUNCTION public.runtime_app_state_save(TEXT, BIGINT, JSONB) TO focus_app_runtime;

SET LOCAL ROLE focus_migrator;
REVOKE CREATE ON SCHEMA public FROM focus_definer;

-- ============================================================================
-- 4. Migration Record & Fail-Closed Post-Migration Assertions
-- ============================================================================
INSERT INTO public.schema_migrations (version, name)
VALUES (15, '015_stage2b4_runtime_app_state')
ON CONFLICT (version) DO NOTHING;

DO $$
DECLARE
  v_missing_rls TEXT;
  v_fn_sig TEXT;
BEGIN
  IF has_schema_privilege('focus_definer', 'public', 'CREATE') THEN
    RAISE EXCEPTION 'Post-migration check failed: focus_definer retained CREATE privilege on schema public.';
  END IF;

  SELECT string_agg(c.relname, ', ')
  INTO v_missing_rls
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind IN ('r', 'p')
    AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = c.oid AND d.deptype = 'e')
    AND (c.relrowsecurity = FALSE OR c.relforcerowsecurity = FALSE);

  IF v_missing_rls IS NOT NULL THEN
    RAISE EXCEPTION 'Post-migration check failed: tables missing ENABLE/FORCE ROW LEVEL SECURITY: %', v_missing_rls;
  END IF;

  IF has_table_privilege('focus_app_runtime', 'public.focus_runtime_state', 'SELECT')
     OR has_table_privilege('focus_app_runtime', 'public.focus_runtime_state', 'INSERT')
     OR has_table_privilege('focus_app_runtime', 'public.focus_runtime_state', 'UPDATE')
     OR has_table_privilege('focus_app_runtime', 'public.focus_runtime_state', 'DELETE') THEN
    RAISE EXCEPTION 'Post-migration check failed: focus_app_runtime must not hold direct privileges on public.focus_runtime_state.';
  END IF;

  FOREACH v_fn_sig IN ARRAY ARRAY[
    'public.runtime_app_state_load(TEXT)',
    'public.runtime_app_state_save(TEXT, BIGINT, JSONB)'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_proc p
      WHERE p.oid = v_fn_sig::regprocedure
        AND p.prosecdef = TRUE
        AND p.proowner::regrole::text = 'focus_definer'
        AND 'search_path=pg_catalog, public' = ANY(p.proconfig)
    ) THEN
      RAISE EXCEPTION 'Post-migration check failed: % lost SECURITY DEFINER, focus_definer owner, or search_path.', v_fn_sig;
    END IF;

    IF has_function_privilege('public', v_fn_sig, 'EXECUTE')
       OR has_function_privilege('focus_webhook_runtime', v_fn_sig, 'EXECUTE')
       OR has_function_privilege('focus_migrator', v_fn_sig, 'EXECUTE')
       OR NOT has_function_privilege('focus_app_runtime', v_fn_sig, 'EXECUTE') THEN
      RAISE EXCEPTION 'Post-migration check failed: % ACL mismatch.', v_fn_sig;
    END IF;
  END LOOP;
END $$;

COMMIT;
