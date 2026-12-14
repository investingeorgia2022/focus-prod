-- FOCUS Rewards — Stage 2B.9.7 PostgreSQL login/session lifecycle integration test.
-- Disposable PostgreSQL 16 CI database only. Fixed test key is never used in production.

\set ON_ERROR_STOP on

BEGIN;
INSERT INTO public.organizations
  (id, name, slug, domain, subscription_plan, subscription_status, seat_limit, monthly_price_estimate)
VALUES
  ('s2b97-auth-org', 'Stage 2B.9.7 Auth Test', 's2b97-auth-org', 'work', 'FOCUS Starter', 'active', 25, 199);
INSERT INTO public.users
  (id, organization_id, email, display_name, role, domain, status, password_hash, is_root_super_admin, email_verified, mfa_enabled)
VALUES
  ('s2b97-auth-user', 's2b97-auth-org', 's2b97-auth@focus-ci.local', 'CI Auth User', 'work:owner', 'work', 'active', 'ci-hash', FALSE, TRUE, FALSE);
COMMIT;

BEGIN;
SET LOCAL ROLE focus_migrator;
SELECT public.auth_set_login_mint_key(convert_to('s2b97-ci-login-mint-secret-32-bytes!', 'UTF8'), TRUE);
COMMIT;

-- The app role issues the one-time challenge.
BEGIN;
SET LOCAL ROLE focus_app_runtime;
SELECT * FROM public.auth_begin_login_verification('s2b97-auth@focus-ci.local');
\gset
COMMIT;

-- The disposable CI superuser computes the same SHA-256/HMAC proof as the Node adapter.
BEGIN;
SET LOCAL ROLE focus_definer;
SELECT encode(public.digest(convert_to('s2b97-opaque-session-id-12345678901234567890', 'UTF8'), 'sha256'), 'hex') AS session_hash
\gset
SELECT encode(
  public.hmac(
    convert_to(format('%s|%s|%s|%s|%s', :'challenge_nonce', :'user_id', :'organization_id', :'role', :'session_hash'), 'UTF8'),
    convert_to('s2b97-ci-login-mint-secret-32-bytes!', 'UTF8'),
    'sha256'
  ),
  'hex'
) AS mint_mac
\gset
COMMIT;

-- The app role finalizes the one-time challenge.
BEGIN;
SET LOCAL ROLE focus_app_runtime;
SELECT COUNT(*) AS created_session_count
FROM public.auth_create_login_session(
  :'challenge_nonce', :'user_id', :'session_hash', :'mint_mac', TRUE,
  NOW() + INTERVAL '8 hours', NOW() + INTERVAL '30 days', NULL, NULL
)
\gset
COMMIT;

-- Verify the raw session ID establishes the correct claim.
BEGIN;
SET LOCAL ROLE focus_app_runtime;
DO $$
DECLARE v_identity RECORD;
BEGIN
  SELECT * INTO v_identity
  FROM public.auth_init_session_context('s2b97-opaque-session-id-12345678901234567890');
  IF v_identity.user_id <> 's2b97-auth-user'
     OR v_identity.organization_id <> 's2b97-auth-org'
     OR v_identity.role <> 'work:owner' THEN
    RAISE EXCEPTION 'S2B9.7 verified session context did not match the minted session';
  END IF;
END $$;
COMMIT;

-- Force the test session outside the one-hour renewal throttle.
BEGIN;
DO $setup$
DECLARE v_updated INTEGER;
BEGIN
  UPDATE public.user_sessions
  SET renewed_at = NOW() - INTERVAL '2 hours'
  WHERE session_hash = encode(
    public.digest(convert_to('s2b97-opaque-session-id-12345678901234567890', 'UTF8'), 'sha256'),
    'hex'
  );
  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated <> 1 THEN
    RAISE EXCEPTION 'S2B9.9 fixture setup expected one session row, updated %', v_updated;
  END IF;
END $setup$;
COMMIT;

-- Reinitialize the verified claim and renew on that exact transaction/client.
BEGIN;
SET LOCAL ROLE focus_app_runtime;
DO $renew$
DECLARE v_identity RECORD; v_renewal RECORD;
BEGIN
  SELECT * INTO v_identity
  FROM public.auth_init_session_context('s2b97-opaque-session-id-12345678901234567890');
  SELECT * INTO v_renewal FROM public.auth_renew_own_session();
  IF NOT v_renewal.remember_me OR NOT v_renewal.renewed
     OR v_renewal.expires_at < NOW() + INTERVAL '13 days'
     OR v_renewal.cookie_max_age_seconds < 1123200 THEN
    RAISE EXCEPTION 'S2B9.9 Remember Me renewal did not honor the 14-day sliding window: %', row_to_json(v_renewal);
  END IF;
END $renew$;
COMMIT;

-- Revoke, then prove the same session can no longer establish a claim.
BEGIN;
SET LOCAL ROLE focus_app_runtime;
SELECT public.auth_revoke_session('s2b97-opaque-session-id-12345678901234567890', 'stage2b97_test');
COMMIT;

BEGIN;
SET LOCAL ROLE focus_app_runtime;
DO $$
BEGIN
  BEGIN
    PERFORM * FROM public.auth_init_session_context('s2b97-opaque-session-id-12345678901234567890');
    RAISE EXCEPTION 'S2B9.7 security failure: revoked session established a verified context';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END $$;
COMMIT;

-- Clean only disposable test fixtures and test key.
BEGIN;
DELETE FROM public.user_sessions WHERE session_hash = :'session_hash';
DELETE FROM public.users WHERE id = 's2b97-auth-user';
DELETE FROM public.organizations WHERE id = 's2b97-auth-org';
DELETE FROM public._db_context_keys
WHERE purpose = 'login_mint'
  AND secret = convert_to('s2b97-ci-login-mint-secret-32-bytes!', 'UTF8');
COMMIT;

\echo 'Stage 2B.9.7 PostgreSQL login/session lifecycle integration tests passed.'
