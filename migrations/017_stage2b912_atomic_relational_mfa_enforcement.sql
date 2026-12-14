-- FOCUS Rewards — Stage 2B.9.12 atomic MFA enforcement during relational session mint.
-- Prevents bypass, replay, and duplicate recovery-code consumption at the database boundary.

BEGIN;

GRANT CREATE ON SCHEMA public TO focus_definer;
SET LOCAL ROLE focus_definer;

CREATE OR REPLACE FUNCTION public.auth_create_login_session(
  p_challenge_nonce TEXT,
  p_user_id TEXT,
  p_session_hash TEXT,
  p_mint_mac TEXT,
  p_remember_me BOOLEAN,
  p_expires_at TIMESTAMPTZ,
  p_absolute_expires_at TIMESTAMPTZ,
  p_matched_totp_step BIGINT DEFAULT NULL,
  p_consumed_backup_hash TEXT DEFAULT NULL
)
RETURNS TABLE (
  session_row_id TEXT,
  user_id TEXT,
  organization_id TEXT,
  role TEXT
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_nonce TEXT;
  v_hash TEXT;
  v_mac TEXT;
  v_backup_hash TEXT;
  v_challenge public._db_login_challenges%ROWTYPE;
  v_user public.users%ROWTYPE;
  v_key RECORD;
  v_payload TEXT;
  v_expected_mac TEXT;
  v_valid_mac BOOLEAN := FALSE;
  v_sess_row TEXT;
  v_remaining INTEGER;
  v_current_totp_step BIGINT;
  v_rows INTEGER;
BEGIN
  v_nonce := LOWER(BTRIM(COALESCE(p_challenge_nonce, '')));
  v_hash := LOWER(BTRIM(COALESCE(p_session_hash, '')));
  v_mac := LOWER(BTRIM(COALESCE(p_mint_mac, '')));
  v_backup_hash := LOWER(BTRIM(COALESCE(p_consumed_backup_hash, '')));

  IF v_nonce !~ '^[0-9a-f]{32}$'
     OR v_hash !~ '^[0-9a-f]{64}$'
     OR v_mac !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'INVALID_LOGIN_MINT_INPUT' USING ERRCODE = '42501';
  END IF;

  IF p_matched_totp_step IS NOT NULL AND v_backup_hash <> '' THEN
    RAISE EXCEPTION 'MULTIPLE_MFA_PROOFS_NOT_ALLOWED' USING ERRCODE = '42501';
  END IF;
  IF v_backup_hash <> '' AND v_backup_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'INVALID_MFA_BACKUP_HASH' USING ERRCODE = '42501';
  END IF;

  -- Consume the short-lived, single-use challenge.
  DELETE FROM public._db_login_challenges c
  WHERE c.nonce = v_nonce
    AND c.expires_at > NOW()
  RETURNING * INTO v_challenge;

  IF NOT FOUND OR v_challenge.user_id <> p_user_id THEN
    RAISE EXCEPTION 'INVALID_OR_EXPIRED_LOGIN_CHALLENGE' USING ERRCODE = '42501';
  END IF;

  -- Lock the authoritative user row before checking MFA state; concurrent
  -- finalizations for the same user serialize here.
  SELECT *
  INTO v_user
  FROM public.users u
  WHERE u.id = v_challenge.user_id
    AND u.organization_id = v_challenge.organization_id
    AND u.status = 'active'
    AND COALESCE(u.must_set_password, FALSE) = FALSE
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACCOUNT_INACTIVE_OR_MISSING' USING ERRCODE = '42501';
  END IF;

  v_payload := format(
    '%s|%s|%s|%s|%s',
    v_challenge.nonce,
    v_user.id,
    v_user.organization_id,
    v_user.role,
    v_hash
  );

  FOR v_key IN
    SELECT secret
    FROM public._db_context_keys
    WHERE purpose = 'login_mint'
      AND status IN ('active', 'retiring')
  LOOP
    v_expected_mac := encode(public.hmac(convert_to(v_payload, 'UTF8'), v_key.secret, 'sha256'), 'hex');
    IF public.digest(convert_to(v_expected_mac, 'UTF8'), 'sha256') =
       public.digest(convert_to(v_mac, 'UTF8'), 'sha256') THEN
      v_valid_mac := TRUE;
      EXIT;
    END IF;
  END LOOP;

  IF NOT v_valid_mac THEN
    RAISE EXCEPTION 'INVALID_LOGIN_MINT_SIGNATURE' USING ERRCODE = '42501';
  END IF;

  -- MFA is mandatory whenever the current authoritative account has MFA enabled.
  -- A proof is rejected for non-MFA accounts, and exactly one proof is accepted.
  IF COALESCE(v_user.mfa_enabled, FALSE) THEN
    IF p_matched_totp_step IS NULL AND v_backup_hash = '' THEN
      RAISE EXCEPTION 'MFA_PROOF_REQUIRED' USING ERRCODE = '42501';
    END IF;

    IF p_matched_totp_step IS NOT NULL THEN
      v_current_totp_step := FLOOR(EXTRACT(EPOCH FROM clock_timestamp()) / 30)::BIGINT;
      IF p_matched_totp_step < v_current_totp_step - 1
         OR p_matched_totp_step > v_current_totp_step + 1
         OR (v_user.mfa_last_used_step IS NOT NULL
             AND p_matched_totp_step <= v_user.mfa_last_used_step) THEN
        RAISE EXCEPTION 'MFA_TOTP_REPLAY_OR_EXPIRED' USING ERRCODE = '42501';
      END IF;

      UPDATE public.users
      SET mfa_last_used_step = p_matched_totp_step,
          updated_at = NOW()
      WHERE id = v_user.id
        AND (mfa_last_used_step IS NULL OR mfa_last_used_step < p_matched_totp_step);
      GET DIAGNOSTICS v_rows = ROW_COUNT;
      IF v_rows <> 1 THEN
        RAISE EXCEPTION 'MFA_TOTP_REPLAY_OR_EXPIRED' USING ERRCODE = '42501';
      END IF;
    ELSE
      IF jsonb_typeof(COALESCE(v_user.mfa_backup_code_hashes, '[]'::jsonb)) <> 'array' THEN
        RAISE EXCEPTION 'MFA_BACKUP_CODE_INVALID_OR_USED' USING ERRCODE = '42501';
      END IF;
      IF NOT EXISTS (
        SELECT 1
        FROM jsonb_array_elements_text(COALESCE(v_user.mfa_backup_code_hashes, '[]'::jsonb)) AS item(value)
        WHERE item.value = v_backup_hash
      ) THEN
        RAISE EXCEPTION 'MFA_BACKUP_CODE_INVALID_OR_USED' USING ERRCODE = '42501';
      END IF;

      UPDATE public.users
      SET mfa_backup_code_hashes = COALESCE((
            SELECT jsonb_agg(to_jsonb(item.value))
            FROM jsonb_array_elements_text(COALESCE(v_user.mfa_backup_code_hashes, '[]'::jsonb)) AS item(value)
            WHERE item.value <> v_backup_hash
          ), '[]'::jsonb),
          updated_at = NOW()
      WHERE id = v_user.id
      RETURNING jsonb_array_length(mfa_backup_code_hashes) INTO v_remaining;
      GET DIAGNOSTICS v_rows = ROW_COUNT;
      IF v_rows <> 1 THEN
        RAISE EXCEPTION 'MFA_BACKUP_CODE_INVALID_OR_USED' USING ERRCODE = '42501';
      END IF;

      PERFORM public._audit_append_internal(
        NULL,
        v_user.organization_id,
        v_user.domain,
        v_user.id,
        v_user.email,
        v_user.role,
        'AUTH_MFA_BACKUP_CODE_USED',
        v_user.id,
        format('Used single-use MFA backup recovery code (%s remaining)', COALESCE(v_remaining, 0)),
        'security',
        NULL
      );
    END IF;
  ELSIF p_matched_totp_step IS NOT NULL OR v_backup_hash <> '' THEN
    RAISE EXCEPTION 'MFA_PROOF_NOT_EXPECTED' USING ERRCODE = '42501';
  END IF;

  v_sess_row := public._auth_insert_session_internal(
    v_hash,
    v_user.id,
    v_user.organization_id,
    v_user.domain,
    v_user.role,
    p_remember_me,
    p_expires_at,
    p_absolute_expires_at
  );

  RETURN QUERY SELECT v_sess_row, v_user.id, v_user.organization_id, v_user.role;
END;
$$;

-- CREATE OR REPLACE preserves the established owner and explicit EXECUTE grants.
SET LOCAL ROLE focus_migrator;
REVOKE CREATE ON SCHEMA public FROM focus_definer;

INSERT INTO public.schema_migrations (version, name)
VALUES (17, '017_stage2b912_atomic_relational_mfa_enforcement')
ON CONFLICT (version) DO NOTHING;

COMMIT;
