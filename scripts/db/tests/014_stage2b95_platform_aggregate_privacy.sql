-- FOCUS Rewards — Stage 2B.9.5 real PostgreSQL platform aggregate privacy tests.
-- Runs only against the disposable PostgreSQL 16 CI database after migrations 001..015.
-- All fixtures are removed at the end; no production database is targeted.

\set ON_ERROR_STOP on

-- Seed isolated fixtures as the disposable CI database superuser. This is test setup only;
-- the assertions below execute as focus_app_runtime with FORCE RLS active.
BEGIN;

INSERT INTO public.organizations
  (id, name, slug, domain, subscription_plan, subscription_status, seat_limit, monthly_price_estimate)
VALUES
  ('s2b95-platform-org', 'Stage 2B.9.5 Platform', 's2b95-platform-org', 'platform', 'FOCUS Enterprise', 'active', 350, 0),
  ('s2b95-business-org', 'Stage 2B.9.5 Business', 's2b95-business-org', 'work', 'FOCUS Starter', 'active', 25, 199);

INSERT INTO public.users
  (id, organization_id, email, display_name, role, domain, status, password_hash, is_root_super_admin)
VALUES
  ('s2b95-platform-user', 's2b95-platform-org', 's2b95-platform@focus-ci.local', 'CI Platform Admin', 'platform:platform_admin', 'platform', 'active', 'ci-hash', TRUE),
  ('s2b95-business-user', 's2b95-business-org', 's2b95-owner@focus-ci.local', 'CI Business Owner', 'work:owner', 'work', 'active', 'ci-hash', FALSE);

INSERT INTO public.focus_sessions
  (id, organization_id, user_id, status, target_duration_seconds, elapsed_seconds, started_at)
VALUES
  ('s2b95-private-focus-session', 's2b95-business-org', 's2b95-business-user', 'completed', 1800, 1800, NOW() - INTERVAL '1 hour');

SELECT public._auth_insert_session_internal(
  encode(public.digest(convert_to('s2b95-platform-raw-session', 'UTF8'), 'sha256'), 'hex'),
  's2b95-platform-user', 's2b95-platform-org', 'platform', 'platform:platform_admin',
  FALSE, NOW() + INTERVAL '1 day', NOW() + INTERVAL '1 day'
);
SELECT public._auth_insert_session_internal(
  encode(public.digest(convert_to('s2b95-business-raw-session', 'UTF8'), 'sha256'), 'sha256'), 
  's2b95-business-user', 's2b95-business-org', 'work', 'work:owner',
  FALSE, NOW() + INTERVAL '1 day', NOW() + INTERVAL '1 day'
);
COMMIT;

-- ROOT: approved aggregate RPCs work, but direct employee-operational reads stay invisible.
BEGIN;
SET LOCAL ROLE focus_app_runtime;
DO $$
DECLARE
  v_ctx RECORD;
  v_usage RECORD;
  v_dashboard RECORD;
  v_entitlement RECORD;
  v_readiness RECORD;
  v_operational_count BIGINT;
  v_row JSONB;
BEGIN
  SELECT * INTO v_ctx FROM public.auth_init_session_context('s2b95-platform-raw-session');
  IF v_ctx.role <> 'platform:platform_admin' OR v_ctx.domain <> 'platform' THEN
    RAISE EXCEPTION 'S2B9.5 ROOT fixture did not resolve to platform identity';
  END IF;

  SELECT COUNT(*) INTO v_operational_count FROM public.focus_sessions;
  IF v_operational_count <> 0 THEN
    RAISE EXCEPTION 'S2B9.5 privacy failure: ROOT directly read % focus-session rows', v_operational_count;
  END IF;

  SELECT * INTO v_usage
  FROM public.platform_get_org_commercial_usage(15)
  WHERE organization_id = 's2b95-business-org';
  IF v_usage.organization_id IS DISTINCT FROM 's2b95-business-org' THEN
    RAISE EXCEPTION 'S2B9.5 expected business commercial aggregate was not returned';
  END IF;
  v_row := to_jsonb(v_usage);
  IF v_row ?| ARRAY['email','display_name','user_id','employee_id','session_id','phone','employee_name'] THEN
    RAISE EXCEPTION 'S2B9.5 privacy failure: commercial aggregate contains employee PII keys: %', v_row;
  END IF;

  SELECT * INTO v_dashboard FROM public.platform_get_dashboard_aggregates(15);
  IF v_dashboard.total_organizations < 1 THEN
    RAISE EXCEPTION 'S2B9.5 dashboard aggregate returned no organizations';
  END IF;
  v_row := to_jsonb(v_dashboard);
  IF v_row ?| ARRAY['email','display_name','user_id','employee_id','session_id','phone','employee_name'] THEN
    RAISE EXCEPTION 'S2B9.5 privacy failure: dashboard aggregate contains employee PII keys: %', v_row;
  END IF;

  SELECT * INTO v_entitlement
  FROM public.platform_get_entitlement_usage_aggregates()
  WHERE organization_id = 's2b95-business-org';
  IF v_entitlement.organization_id IS DISTINCT FROM 's2b95-business-org' THEN
    RAISE EXCEPTION 'S2B9.5 entitlement aggregate did not return the business aggregate';
  END IF;
  v_row := to_jsonb(v_entitlement);
  IF v_row ?| ARRAY['email','display_name','user_id','employee_id','session_id','phone','employee_name'] THEN
    RAISE EXCEPTION 'S2B9.5 privacy failure: entitlement aggregate contains employee PII keys: %', v_row;
  END IF;

  SELECT * INTO v_readiness FROM public.platform_get_readiness_metrics();
  IF v_readiness.latest_migration_version < 1 THEN
    RAISE EXCEPTION 'S2B9.5 readiness metrics returned invalid migration version';
  END IF;
  v_row := to_jsonb(v_readiness);
  IF v_row ?| ARRAY['email','display_name','user_id','employee_id','session_id','phone','employee_name'] THEN
    RAISE EXCEPTION 'S2B9.5 privacy failure: readiness metrics contain employee PII keys: %', v_row;
  END IF;
END $$;
COMMIT;

-- Business owner: platform-only aggregate RPCs must reject the verified tenant identity.
BEGIN;
SET LOCAL ROLE focus_app_runtime;
DO $$
BEGIN
  PERFORM * FROM public.auth_init_session_context('s2b95-business-raw-session');

  BEGIN
    PERFORM * FROM public.platform_get_org_commercial_usage(15);
    RAISE EXCEPTION 'S2B9.5 privilege failure: business owner called platform_get_org_commercial_usage';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM * FROM public.platform_get_dashboard_aggregates(15);
    RAISE EXCEPTION 'S2B9.5 privilege failure: business owner called platform_get_dashboard_aggregates';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM * FROM public.platform_get_entitlement_usage_aggregates();
    RAISE EXCEPTION 'S2B9.5 privilege failure: business owner called platform_get_entitlement_usage_aggregates';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM * FROM public.platform_get_readiness_metrics();
    RAISE EXCEPTION 'S2B9.5 privilege failure: business owner called platform_get_readiness_metrics';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
COMMIT;

-- Remove only this test's isolated fixtures as the disposable CI database superuser.
BEGIN;
DELETE FROM public.focus_sessions WHERE id = 's2b95-private-focus-session';
DELETE FROM public.user_sessions WHERE session_hash IN (
  encode(public.digest(convert_to('s2b95-platform-raw-session', 'UTF8'), 'sha256'), 'hex'),
  encode(public.digest(convert_to('s2b95-business-raw-session', 'UTF8'), 'sha256'), 'hex')
);
DELETE FROM public.users WHERE id IN ('s2b95-platform-user', 's2b95-business-user');
DELETE FROM public.organizations WHERE id IN ('s2b95-platform-org', 's2b95-business-org');
COMMIT;

\echo 'Stage 2B.9.5 PostgreSQL platform aggregate privacy tests passed.'
