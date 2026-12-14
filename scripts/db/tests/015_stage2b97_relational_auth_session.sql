-- FOCUS Rewards — Stage 2B.9.7 PostgreSQL login/session lifecycle integration test.
-- Runs only against the disposable PostgreSQL 16 CI database after migrations 001..015.
-- Uses a fixed CI-only mint key; never reuse this key outside disposable tests.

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

-- Provision a disposable-only DB login mint key using the migration role.
BEGIN;
SET LOCAL ROLE focus_migrator;
SELECT public.auth_set_login_mint_key(
  convert_to('s2b97-ci-login-mint-secret-32-bytes!', 'UTF8'),
  TRUE
);
COMMIT;

-- Challenge issuance + session minting must succeed only through the one-time challenge
-- and the HMAC payload shared with src/server/pgRelationalAuthSession.ts.
BEGIN;
SET LOCAL ROLE focus_app_runtime;
DO $$
DECLARE
  v_challenge RECORD;
  v_created RECORD;
  v_raw_session_id TEXT := 's2b97-opaque-session-id-12345678901234567890';
  v_session_hash TEXT;
  v_payload TEXT;
  v_mac TEXT;
  v_secret TEXT := 's2b97-ci-login-mint-secret-32-bytes!';
BEGIN
  SELECT * INTO v_challenge
  FROM public.auth_begin_login_verification('s2b97-auth@focus-ci.local');

  IF v_challenge.challenge_nonce IS NULL
     OR v_challenge.user_id <> 's2b97-auth-user'
     OR v_challenge.organization_id <> 's2b97-auth-org'
     OR v_challenge.role <> 'work:owner' THEN
    RAISE EXCEPTION 'S2B9.7 login challenge returned an unexpected identity';
  END IF;

  v_session_hash := encode(public.digest(convert_to(v_raw_session_id, 'UTF8'), 'sha256'), 'hex');
  v_payload := format(
    '%s|%s|%s|%s|%s',
    v_challenge.challenge_nonce,
    v_challenge.user_id,
    v_challenge.organization_id,
    v_challenge.role,
    v_session_hash
  );
  v_mac := encode(public.hmac(convert_to(v_payload, 'UTF8'), convert_to(v_secret, 'UTF8'), 'sha256'), 'hex');

  SELECT * INTO v_created
  FROM public.auth_create_login_session(
    v_challenge.challenge_nonce,
    v_challenge.user_id,
    v_session_hash,
    v_mac,
    FALSE,
    NOW() + INTERVAL '1 hour',
    NOW() + INTERVAL '1 hour',
    NULL,
    NULL
  );

  IF v_created.session_row_id IS NULL
     OR v_created.user_id <> 's2b97-auth-user'
     OR v_created.organization_id <> 's2b97-auth-org'
     OR v_created.role <> 'work:owner' THEN
    RAISE EXCEPTION 'S2B9.7 login session finalization returned an unexpected identity';
  END IF;
END $$;
COMMIT;

-- The raw opaque session ID must independently establish the verified DB claim.
BEGIN;
SET LOCAL ROLE focus_app_runtime;
DO $$
DECLARE
  v_identity RECORD;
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

-- Revocation must invalidate the same raw session ID on the next transaction.
BEGIN;
SET LOCAL ROLE focus_app_runtime;
DO $$
DECLARE
  v_revoked BOOLEAN;
BEGIN
  v_revoked := public.auth_revoke_session(
    's2b97-opaque-session-id-12345678901234567890',
    'stage2b97_test'
  );
  IF NOT v_revoked THEN
    RAISE EXCEPTION 'S2B9.7 expected the minted session to be revoked';
  END IF;
END $$;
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

-- Remove test fixtures and the single CI-only login mint key created above.
BEGIN;
DELETE FROM public.user_sessions
WHERE session_hash = encode(
  public.digest(convert_to('s2b97-opaque-session-id-12345678901234567890', 'UTF8'), 'sha256'),
  'hex'
);
DELETE FROM public.users WHERE id = 's2b97-auth-user';
DELETE FROM public.organizations WHERE id = 's2b97-auth-org';
DELETE FROM public._db_context_keys
WHERE purpose = 'login_mint'
  AND secret = convert_to('s2b97-ci-login-mint-secret-32-bytes!', 'UTF8');
COMMIT;

\echo 'Stage 2B.9.7 PostgreSQL login/session lifecycle integration tests passed.'
