-- FOCUS Rewards — Stage 2B.9.12 PostgreSQL 16 atomic MFA enforcement tests.
-- Runs only against the disposable CI database after migrations 001-017.

\set ON_ERROR_STOP on
\set mint_secret 's2b912-ci-mint-secret-32-bytes-minimum!'
\set backup_plain 'S2B912-ONE-TIME-BACKUP'
SELECT encode(public.digest(convert_to(:'backup_plain', 'UTF8'), 'sha256'), 'hex') AS backup_hash
\gset

BEGIN;
INSERT INTO public.organizations
  (id, name, slug, domain, subscription_plan, subscription_status, seat_limit, monthly_price_estimate)
VALUES
  ('s2b912-mfa-org', 'Stage 2B.9.12 MFA Test', 's2b912-mfa-org', 'work', 'FOCUS Starter', 'active', 25, 199);

INSERT INTO public.users
  (id, organization_id, email, display_name, role, domain, status, password_hash,
   is_root_super_admin, email_verified, mfa_enabled, mfa_last_used_step, mfa_backup_code_hashes)
VALUES
  ('s2b912-mfa-user', 's2b912-mfa-org', 's2b912-mfa@focus-ci.local', 'CI MFA User',
   'work:owner', 'work', 'active', 'ci-hash', FALSE, TRUE, TRUE,
   FLOOR(EXTRACT(EPOCH FROM NOW()) / 30)::BIGINT - 1,
   jsonb_build_array(encode(public.digest(convert_to('S2B912-ONE-TIME-BACKUP', 'UTF8'), 'sha256'), 'hex')));
COMMIT;

BEGIN;
SET LOCAL ROLE focus_migrator;
SELECT public.auth_set_login_mint_key(convert_to(:'mint_secret', 'UTF8'), TRUE);
COMMIT;

CREATE OR REPLACE FUNCTION public.ci_try_relational_login_mint(
  p_nonce TEXT,
  p_user_id TEXT,
  p_session_hash TEXT,
  p_mint_mac TEXT,
  p_totp_step BIGINT,
  p_backup_hash TEXT
) RETURNS BOOLEAN
LANGUAGE plpgsql
AS $$
BEGIN
  PERFORM public.auth_create_login_session(
    p_nonce, p_user_id, p_session_hash, p_mint_mac, FALSE,
    NOW() + INTERVAL '8 hours', NOW() + INTERVAL '8 hours',
    p_totp_step, p_backup_hash
  );
  RETURN TRUE;
EXCEPTION WHEN insufficient_privilege THEN
  RETURN FALSE;
END;
$$;

-- Case 1: MFA-enabled account cannot mint a session without a proof.
BEGIN;
SET LOCAL ROLE focus_app_runtime;
SELECT * FROM public.auth_begin_login_verification('s2b912-mfa@focus-ci.local');
\gset missing_
COMMIT;
SELECT
  encode(public.digest(convert_to('s2b912-mfa-missing-proof-session', 'UTF8'), 'sha256'), 'hex') AS session_hash,
  encode(public.hmac(
    convert_to(format('%s|%s|%s|%s|%s', :'missing_challenge_nonce', :'missing_user_id',
      :'missing_organization_id', :'missing_role',
      encode(public.digest(convert_to('s2b912-mfa-missing-proof-session', 'UTF8'), 'sha256'), 'hex')), 'UTF8'),
    convert_to(:'mint_secret', 'UTF8'), 'sha256'), 'hex') AS mint_mac
\gset missing_
BEGIN;
SET LOCAL ROLE focus_app_runtime;
SELECT public.ci_try_relational_login_mint(
  :'missing_challenge_nonce', :'missing_user_id', :'missing_session_hash', :'missing_mint_mac', NULL, NULL
) AS accepted
\gset missing_result_
COMMIT;
\if :missing_result_accepted
  \echo 'ERROR: MFA bypass accepted without a proof'
  \quit 1
\endif

-- Case 2: a current TOTP step is accepted once and committed to the user row.
SELECT FLOOR(EXTRACT(EPOCH FROM NOW()) / 30)::BIGINT AS valid_totp_step
\gset
BEGIN;
SET LOCAL ROLE focus_app_runtime;
SELECT * FROM public.auth_begin_login_verification('s2b912-mfa@focus-ci.local');
\gset totp_
COMMIT;
SELECT
  encode(public.digest(convert_to('s2b912-mfa-valid-totp-session', 'UTF8'), 'sha256'), 'hex') AS session_hash,
  encode(public.hmac(
    convert_to(format('%s|%s|%s|%s|%s', :'totp_challenge_nonce', :'totp_user_id',
      :'totp_organization_id', :'totp_role',
      encode(public.digest(convert_to('s2b912-mfa-valid-totp-session', 'UTF8'), 'sha256'), 'hex')), 'UTF8'),
    convert_to(:'mint_secret', 'UTF8'), 'sha256'), 'hex') AS mint_mac
\gset totp_
BEGIN;
SET LOCAL ROLE focus_app_runtime;
SELECT public.ci_try_relational_login_mint(
  :'totp_challenge_nonce', :'totp_user_id', :'totp_session_hash', :'totp_mint_mac', :valid_totp_step, NULL
) AS accepted
\gset totp_result_
COMMIT;
\if :{?totp_result_accepted}
\else
  \echo 'ERROR: TOTP result missing'
  \quit 1
\endif
\if :totp_result_accepted
\else
  \echo 'ERROR: fresh TOTP proof was rejected'
  \quit 1
\endif

-- Case 3: the same TOTP step cannot be replayed on a second challenge.
BEGIN;
SET LOCAL ROLE focus_app_runtime;
SELECT * FROM public.auth_begin_login_verification('s2b912-mfa@focus-ci.local');
\gset replay_totp_
COMMIT;
SELECT
  encode(public.digest(convert_to('s2b912-mfa-replay-totp-session', 'UTF8'), 'sha256'), 'hex') AS session_hash,
  encode(public.hmac(
    convert_to(format('%s|%s|%s|%s|%s', :'replay_totp_challenge_nonce', :'replay_totp_user_id',
      :'replay_totp_organization_id', :'replay_totp_role',
      encode(public.digest(convert_to('s2b912-mfa-replay-totp-session', 'UTF8'), 'sha256'), 'hex')), 'UTF8'),
    convert_to(:'mint_secret', 'UTF8'), 'sha256'), 'hex') AS mint_mac
\gset replay_totp_
BEGIN;
SET LOCAL ROLE focus_app_runtime;
SELECT public.ci_try_relational_login_mint(
  :'replay_totp_challenge_nonce', :'replay_totp_user_id', :'replay_totp_session_hash',
  :'replay_totp_mint_mac', :valid_totp_step, NULL
) AS accepted
\gset replay_totp_result_
COMMIT;
\if :replay_totp_result_accepted
  \echo 'ERROR: replayed TOTP step was accepted'
  \quit 1
\endif

-- Case 4: a well-formed but unknown recovery hash is rejected.
BEGIN;
SET LOCAL ROLE focus_app_runtime;
SELECT * FROM public.auth_begin_login_verification('s2b912-mfa@focus-ci.local');
\gset bad_backup_
COMMIT;
SELECT
  encode(public.digest(convert_to('s2b912-mfa-bad-backup-session', 'UTF8'), 'sha256'), 'hex') AS session_hash,
  encode(public.hmac(
    convert_to(format('%s|%s|%s|%s|%s', :'bad_backup_challenge_nonce', :'bad_backup_user_id',
      :'bad_backup_organization_id', :'bad_backup_role',
      encode(public.digest(convert_to('s2b912-mfa-bad-backup-session', 'UTF8'), 'sha256'), 'hex')), 'UTF8'),
    convert_to(:'mint_secret', 'UTF8'), 'sha256'), 'hex') AS mint_mac
\gset bad_backup_
BEGIN;
SET LOCAL ROLE focus_app_runtime;
SELECT public.ci_try_relational_login_mint(
  :'bad_backup_challenge_nonce', :'bad_backup_user_id', :'bad_backup_session_hash',
  :'bad_backup_mint_mac', NULL,
  'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
) AS accepted
\gset bad_backup_result_
COMMIT;
\if :bad_backup_result_accepted
  \echo 'ERROR: unknown backup-code hash was accepted'
  \quit 1
\endif

-- Case 5: the real backup hash is consumed exactly once.
BEGIN;
SET LOCAL ROLE focus_app_runtime;
SELECT * FROM public.auth_begin_login_verification('s2b912-mfa@focus-ci.local');
\gset good_backup_
COMMIT;
SELECT
  encode(public.digest(convert_to('s2b912-mfa-good-backup-session', 'UTF8'), 'sha256'), 'hex') AS session_hash,
  encode(public.hmac(
    convert_to(format('%s|%s|%s|%s|%s', :'good_backup_challenge_nonce', :'good_backup_user_id',
      :'good_backup_organization_id', :'good_backup_role',
      encode(public.digest(convert_to('s2b912-mfa-good-backup-session', 'UTF8'), 'sha256'), 'hex')), 'UTF8'),
    convert_to(:'mint_secret', 'UTF8'), 'sha256'), 'hex') AS mint_mac
\gset good_backup_
BEGIN;
SET LOCAL ROLE focus_app_runtime;
SELECT public.ci_try_relational_login_mint(
  :'good_backup_challenge_nonce', :'good_backup_user_id', :'good_backup_session_hash',
  :'good_backup_mint_mac', NULL, :'backup_hash'
) AS accepted
\gset good_backup_result_
COMMIT;
\if :good_backup_result_accepted
\else
  \echo 'ERROR: valid backup code was rejected'
  \quit 1
\endif

-- The consumed backup hash must no longer be present.
DO $mfa_check$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.users
    WHERE id = 's2b912-mfa-user'
      AND mfa_backup_code_hashes @> jsonb_build_array(encode(public.digest(convert_to('S2B912-ONE-TIME-BACKUP', 'UTF8'), 'sha256'), 'hex'))
  ) THEN
    RAISE EXCEPTION 'MFA backup hash was not consumed';
  END IF;
END $mfa_check$;

-- A later challenge cannot reuse the consumed recovery hash.
BEGIN;
SET LOCAL ROLE focus_app_runtime;
SELECT * FROM public.auth_begin_login_verification('s2b912-mfa@focus-ci.local');
\gset replay_backup_
COMMIT;
SELECT
  encode(public.digest(convert_to('s2b912-mfa-replay-backup-session', 'UTF8'), 'sha256'), 'hex') AS session_hash,
  encode(public.hmac(
    convert_to(format('%s|%s|%s|%s|%s', :'replay_backup_challenge_nonce', :'replay_backup_user_id',
      :'replay_backup_organization_id', :'replay_backup_role',
      encode(public.digest(convert_to('s2b912-mfa-replay-backup-session', 'UTF8'), 'sha256'), 'hex')), 'UTF8'),
    convert_to(:'mint_secret', 'UTF8'), 'sha256'), 'hex') AS mint_mac
\gset replay_backup_
BEGIN;
SET LOCAL ROLE focus_app_runtime;
SELECT public.ci_try_relational_login_mint(
  :'replay_backup_challenge_nonce', :'replay_backup_user_id', :'replay_backup_session_hash',
  :'replay_backup_mint_mac', NULL,
  :'backup_hash'
) AS accepted
\gset replay_backup_result_
COMMIT;
\if :replay_backup_result_accepted
  \echo 'ERROR: consumed backup hash was accepted a second time'
  \quit 1
\endif

-- Cleanup only disposable fixtures and the CI-only mint key.
BEGIN;
DELETE FROM public.user_sessions
WHERE user_id = 's2b912-mfa-user';
DELETE FROM public._db_login_challenges
WHERE user_id = 's2b912-mfa-user';
DELETE FROM public.users WHERE id = 's2b912-mfa-user';
DELETE FROM public.organizations WHERE id = 's2b912-mfa-org';
DELETE FROM public._db_context_keys
WHERE purpose = 'login_mint'
  AND secret = convert_to(:'mint_secret', 'UTF8');
DROP FUNCTION public.ci_try_relational_login_mint(TEXT, TEXT, TEXT, TEXT, BIGINT, TEXT);
COMMIT;

\echo 'Stage 2B.9.12 PostgreSQL atomic MFA enforcement tests passed.'
