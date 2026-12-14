-- FOCUS Rewards — Stage 2B.9.9 bounded relational session renewal.
-- Renewal is allowed only after auth_init_session_context establishes a verified
-- claim on this same PostgreSQL transaction and backend connection.

BEGIN;

-- Mirror the established least-privilege pattern used by migrations 014/015:
-- only focus_definer may create the SECURITY DEFINER routine, and CREATE is
-- revoked before the migration commits.
GRANT CREATE ON SCHEMA public TO focus_definer;
SET LOCAL ROLE focus_definer;

CREATE OR REPLACE FUNCTION public.auth_renew_own_session()
RETURNS TABLE (
  remember_me BOOLEAN,
  expires_at TIMESTAMPTZ,
  renewed BOOLEAN,
  cookie_max_age_seconds INTEGER
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_claim RECORD;
  v_session_hash TEXT;
  v_remember BOOLEAN;
  v_created_at TIMESTAMPTZ;
  v_expires_at TIMESTAMPTZ;
  v_absolute_expires_at TIMESTAMPTZ;
  v_renewed_at TIMESTAMPTZ;
  v_role TEXT;
  v_sliding_seconds INTEGER;
  v_absolute_seconds INTEGER;
  v_absolute_cap TIMESTAMPTZ;
  v_now TIMESTAMPTZ := NOW();
  v_did_renew BOOLEAN := FALSE;
  v_cookie_age INTEGER;
BEGIN
  SELECT * INTO v_claim FROM public._app_verified_claim() LIMIT 1;
  IF NOT FOUND OR v_claim.user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATED_CONTEXT_REQUIRED' USING ERRCODE = '42501';
  END IF;

  SELECT c.session_hash INTO v_session_hash
  FROM public._db_tx_context_claims c
  WHERE c.backend_pid = pg_backend_pid()
    AND c.xact_id = pg_current_xact_id()
    AND c.user_id = v_claim.user_id
    AND c.organization_id = v_claim.organization_id
    AND c.effective_role = v_claim.effective_role;

  IF v_session_hash IS NULL THEN
    RAISE EXCEPTION 'VERIFIED_SESSION_HASH_REQUIRED' USING ERRCODE = '42501';
  END IF;

  SELECT s.remember_me, s.created_at, s.expires_at,
         s.absolute_expires_at, s.renewed_at, COALESCE(NULLIF(s.role, ''), u.role)
  INTO v_remember, v_created_at, v_expires_at,
       v_absolute_expires_at, v_renewed_at, v_role
  FROM public.user_sessions s
  JOIN public.users u
    ON u.id = s.user_id
   AND u.organization_id = s.organization_id
  WHERE s.session_hash = v_session_hash
    AND s.user_id = v_claim.user_id
    AND s.organization_id = v_claim.organization_id
    AND s.revoked_at IS NULL
    AND s.expires_at > v_now
    AND (s.absolute_expires_at IS NULL OR s.absolute_expires_at > v_now)
    AND u.status = 'active'
  FOR UPDATE OF s;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_OR_EXPIRED_SESSION' USING ERRCODE = '42501';
  END IF;

  IF v_role = 'platform:platform_admin' THEN
    v_sliding_seconds := 604800; -- ROOT: 7 days
    v_absolute_seconds := 1209600; -- ROOT: 14 days
  ELSE
    v_sliding_seconds := 1209600; -- Business users: 14 days
    v_absolute_seconds := 2592000; -- Business users: 30 days
  END IF;

  v_absolute_cap := LEAST(
    COALESCE(v_absolute_expires_at, v_created_at + make_interval(secs => v_absolute_seconds)),
    v_created_at + make_interval(secs => v_absolute_seconds)
  );

  UPDATE public.user_sessions
  SET last_seen_at = v_now,
      absolute_expires_at = v_absolute_cap
  WHERE session_hash = v_session_hash;

  IF v_remember
     AND v_absolute_cap > v_now + INTERVAL '60 seconds'
     AND (v_renewed_at IS NULL OR v_renewed_at <= v_now - INTERVAL '1 hour') THEN
    v_expires_at := LEAST(
      v_now + make_interval(secs => v_sliding_seconds),
      v_absolute_cap
    );
    UPDATE public.user_sessions
    SET expires_at = v_expires_at,
        renewed_at = v_now
    WHERE session_hash = v_session_hash;
    v_did_renew := TRUE;
  END IF;

  IF v_remember THEN
    v_cookie_age := GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (v_expires_at - v_now)))::INTEGER);
  ELSE
    v_cookie_age := NULL;
  END IF;

  RETURN QUERY SELECT v_remember, v_expires_at, v_did_renew, v_cookie_age;
END;
$$;

REVOKE ALL ON FUNCTION public.auth_renew_own_session() FROM PUBLIC, focus_webhook_runtime;
GRANT EXECUTE ON FUNCTION public.auth_renew_own_session() TO focus_app_runtime;

SET LOCAL ROLE focus_migrator;
REVOKE CREATE ON SCHEMA public FROM focus_definer;

INSERT INTO public.schema_migrations (version, name)
VALUES (16, '016_stage2b99_bounded_relational_session_renewal')
ON CONFLICT (version) DO NOTHING;

COMMIT;
