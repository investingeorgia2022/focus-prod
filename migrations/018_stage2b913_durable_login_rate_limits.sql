-- FOCUS Rewards — Stage 2B.9.13 durable relational login throttling.
-- Stores only keyed fingerprints; raw email addresses and client IPs are never persisted.

BEGIN;

GRANT CREATE ON SCHEMA public TO focus_definer;
SET LOCAL ROLE focus_definer;

CREATE TABLE public.auth_login_rate_limits (
  scope TEXT NOT NULL CHECK (scope IN ('email', 'network')),
  fingerprint_hash TEXT NOT NULL CHECK (fingerprint_hash ~ '^[0-9a-f]{64}$'),
  window_started_at TIMESTAMPTZ NOT NULL,
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  blocked_until TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (scope, fingerprint_hash)
);

ALTER TABLE public.auth_login_rate_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auth_login_rate_limits FORCE ROW LEVEL SECURITY;
CREATE INDEX auth_login_rate_limits_updated_at_idx ON public.auth_login_rate_limits (updated_at);
CREATE POLICY auth_login_rate_limits_definer_only
  ON public.auth_login_rate_limits
  FOR ALL TO focus_definer
  USING (TRUE) WITH CHECK (TRUE);
REVOKE ALL ON public.auth_login_rate_limits FROM PUBLIC, focus_app_runtime, focus_webhook_runtime;

CREATE OR REPLACE FUNCTION public.auth_login_rate_limit_status(
  p_email_fingerprint TEXT,
  p_network_fingerprint TEXT
)
RETURNS TABLE (allowed BOOLEAN, retry_after_seconds INTEGER)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_now TIMESTAMPTZ := clock_timestamp();
  v_blocked_until TIMESTAMPTZ;
BEGIN
  IF COALESCE(p_email_fingerprint, '') !~ '^[0-9a-f]{64}$'
     OR COALESCE(p_network_fingerprint, '') !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'INVALID_LOGIN_RATE_LIMIT_FINGERPRINT' USING ERRCODE = '22023';
  END IF;

  SELECT MAX(l.blocked_until)
  INTO v_blocked_until
  FROM public.auth_login_rate_limits l
  WHERE (l.scope = 'email' AND l.fingerprint_hash = p_email_fingerprint)
     OR (l.scope = 'network' AND l.fingerprint_hash = p_network_fingerprint);

  RETURN QUERY SELECT
    v_blocked_until IS NULL OR v_blocked_until <= v_now,
    CASE WHEN v_blocked_until > v_now
      THEN GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_blocked_until - v_now)))::INTEGER)
      ELSE 0
    END;
END;
$$;

CREATE OR REPLACE FUNCTION public.auth_login_rate_limit_failure(
  p_email_fingerprint TEXT,
  p_network_fingerprint TEXT
)
RETURNS TABLE (allowed BOOLEAN, retry_after_seconds INTEGER)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_now TIMESTAMPTZ := clock_timestamp();
  v_scope TEXT;
  v_fingerprint TEXT;
  v_limit INTEGER;
  v_blocked_until TIMESTAMPTZ;
BEGIN
  IF COALESCE(p_email_fingerprint, '') !~ '^[0-9a-f]{64} v_scope IN ARRAY ARRAY['email', 'network'] LOOP
    IF v_scope = 'email' THEN
      v_fingerprint := p_email_fingerprint;
      v_limit := 8;
    ELSE
      v_fingerprint := p_network_fingerprint;
      v_limit := 30;
    END IF;

    INSERT INTO public.auth_login_rate_limits AS current_limit
      (scope, fingerprint_hash, window_started_at, attempt_count, blocked_until, updated_at)
    VALUES (v_scope, v_fingerprint, v_now, 1, NULL, v_now)
    ON CONFLICT (scope, fingerprint_hash) DO UPDATE
    SET window_started_at = CASE
          WHEN current_limit.window_started_at <= v_now - INTERVAL '15 minutes' THEN v_now
          ELSE current_limit.window_started_at
        END,
        attempt_count = CASE
          WHEN current_limit.window_started_at <= v_now - INTERVAL '15 minutes' THEN 1
          ELSE current_limit.attempt_count + 1
        END,
        blocked_until = CASE
          WHEN current_limit.window_started_at <= v_now - INTERVAL '15 minutes' THEN NULL
          ELSE current_limit.blocked_until
        END,
        updated_at = v_now;

    UPDATE public.auth_login_rate_limits l
    SET blocked_until = GREATEST(COALESCE(l.blocked_until, v_now), v_now + INTERVAL '15 minutes'),
        updated_at = v_now
    WHERE l.scope = v_scope
      AND l.fingerprint_hash = v_fingerprint
      AND l.attempt_count >= v_limit;
  END LOOP;

  SELECT MAX(l.blocked_until)
  INTO v_blocked_until
  FROM public.auth_login_rate_limits l
  WHERE (l.scope = 'email' AND l.fingerprint_hash = p_email_fingerprint)
     OR (l.scope = 'network' AND l.fingerprint_hash = p_network_fingerprint);

  RETURN QUERY SELECT
    v_blocked_until IS NULL OR v_blocked_until <= v_now,
    CASE WHEN v_blocked_until > v_now
      THEN GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_blocked_until - v_now)))::INTEGER)
      ELSE 0
    END;
END;
$$;

CREATE OR REPLACE FUNCTION public.auth_login_rate_limit_clear_email(
  p_email_fingerprint TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF COALESCE(p_email_fingerprint, '') !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'INVALID_LOGIN_RATE_LIMIT_FINGERPRINT' USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.auth_login_rate_limits
  WHERE scope = 'email'
    AND fingerprint_hash = p_email_fingerprint;
  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.auth_login_rate_limit_status(TEXT, TEXT) FROM PUBLIC, focus_webhook_runtime;
REVOKE ALL ON FUNCTION public.auth_login_rate_limit_failure(TEXT, TEXT) FROM PUBLIC, focus_webhook_runtime;
REVOKE ALL ON FUNCTION public.auth_login_rate_limit_clear_email(TEXT) FROM PUBLIC, focus_webhook_runtime;
GRANT EXECUTE ON FUNCTION public.auth_login_rate_limit_status(TEXT, TEXT) TO focus_app_runtime;
GRANT EXECUTE ON FUNCTION public.auth_login_rate_limit_failure(TEXT, TEXT) TO focus_app_runtime;
GRANT EXECUTE ON FUNCTION public.auth_login_rate_limit_clear_email(TEXT) TO focus_app_runtime;

SET LOCAL ROLE focus_migrator;
REVOKE CREATE ON SCHEMA public FROM focus_definer;

INSERT INTO public.schema_migrations (version, name)
VALUES (18, '018_stage2b913_durable_login_rate_limits')
ON CONFLICT (version) DO NOTHING;

COMMIT;

     OR COALESCE(p_network_fingerprint, '') !~ '^[0-9a-f]{64} v_scope IN ARRAY ARRAY['email', 'network'] LOOP
    IF v_scope = 'email' THEN
      v_fingerprint := p_email_fingerprint;
      v_limit := 8;
    ELSE
      v_fingerprint := p_network_fingerprint;
      v_limit := 30;
    END IF;

    INSERT INTO public.auth_login_rate_limits AS current_limit
      (scope, fingerprint_hash, window_started_at, attempt_count, blocked_until, updated_at)
    VALUES (v_scope, v_fingerprint, v_now, 1, NULL, v_now)
    ON CONFLICT (scope, fingerprint_hash) DO UPDATE
    SET window_started_at = CASE
          WHEN current_limit.window_started_at <= v_now - INTERVAL '15 minutes' THEN v_now
          ELSE current_limit.window_started_at
        END,
        attempt_count = CASE
          WHEN current_limit.window_started_at <= v_now - INTERVAL '15 minutes' THEN 1
          ELSE current_limit.attempt_count + 1
        END,
        blocked_until = CASE
          WHEN current_limit.window_started_at <= v_now - INTERVAL '15 minutes' THEN NULL
          ELSE current_limit.blocked_until
        END,
        updated_at = v_now;

    UPDATE public.auth_login_rate_limits l
    SET blocked_until = GREATEST(COALESCE(l.blocked_until, v_now), v_now + INTERVAL '15 minutes'),
        updated_at = v_now
    WHERE l.scope = v_scope
      AND l.fingerprint_hash = v_fingerprint
      AND l.attempt_count >= v_limit;
  END LOOP;

  SELECT MAX(l.blocked_until)
  INTO v_blocked_until
  FROM public.auth_login_rate_limits l
  WHERE (l.scope = 'email' AND l.fingerprint_hash = p_email_fingerprint)
     OR (l.scope = 'network' AND l.fingerprint_hash = p_network_fingerprint);

  RETURN QUERY SELECT
    v_blocked_until IS NULL OR v_blocked_until <= v_now,
    CASE WHEN v_blocked_until > v_now
      THEN GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_blocked_until - v_now)))::INTEGER)
      ELSE 0
    END;
END;
$$;

CREATE OR REPLACE FUNCTION public.auth_login_rate_limit_clear_email(
  p_email_fingerprint TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF COALESCE(p_email_fingerprint, '') !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'INVALID_LOGIN_RATE_LIMIT_FINGERPRINT' USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.auth_login_rate_limits
  WHERE scope = 'email'
    AND fingerprint_hash = p_email_fingerprint;
  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.auth_login_rate_limit_status(TEXT, TEXT) FROM PUBLIC, focus_webhook_runtime;
REVOKE ALL ON FUNCTION public.auth_login_rate_limit_failure(TEXT, TEXT) FROM PUBLIC, focus_webhook_runtime;
REVOKE ALL ON FUNCTION public.auth_login_rate_limit_clear_email(TEXT) FROM PUBLIC, focus_webhook_runtime;
GRANT EXECUTE ON FUNCTION public.auth_login_rate_limit_status(TEXT, TEXT) TO focus_app_runtime;
GRANT EXECUTE ON FUNCTION public.auth_login_rate_limit_failure(TEXT, TEXT) TO focus_app_runtime;
GRANT EXECUTE ON FUNCTION public.auth_login_rate_limit_clear_email(TEXT) TO focus_app_runtime;

SET LOCAL ROLE focus_migrator;
REVOKE CREATE ON SCHEMA public FROM focus_definer;

INSERT INTO public.schema_migrations (version, name)
VALUES (18, '018_stage2b913_durable_login_rate_limits')
ON CONFLICT (version) DO NOTHING;

COMMIT;
 THEN
    RAISE EXCEPTION 'INVALID_LOGIN_RATE_LIMIT_FINGERPRINT' USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.auth_login_rate_limits WHERE updated_at < v_now - INTERVAL '24 hours';

  FOREACH v_scope IN ARRAY ARRAY['email', 'network'] LOOP
    IF v_scope = 'email' THEN
      v_fingerprint := p_email_fingerprint;
      v_limit := 8;
    ELSE
      v_fingerprint := p_network_fingerprint;
      v_limit := 30;
    END IF;

    INSERT INTO public.auth_login_rate_limits AS current_limit
      (scope, fingerprint_hash, window_started_at, attempt_count, blocked_until, updated_at)
    VALUES (v_scope, v_fingerprint, v_now, 1, NULL, v_now)
    ON CONFLICT (scope, fingerprint_hash) DO UPDATE
    SET window_started_at = CASE
          WHEN current_limit.window_started_at <= v_now - INTERVAL '15 minutes' THEN v_now
          ELSE current_limit.window_started_at
        END,
        attempt_count = CASE
          WHEN current_limit.window_started_at <= v_now - INTERVAL '15 minutes' THEN 1
          ELSE current_limit.attempt_count + 1
        END,
        blocked_until = CASE
          WHEN current_limit.window_started_at <= v_now - INTERVAL '15 minutes' THEN NULL
          ELSE current_limit.blocked_until
        END,
        updated_at = v_now;

    UPDATE public.auth_login_rate_limits l
    SET blocked_until = GREATEST(COALESCE(l.blocked_until, v_now), v_now + INTERVAL '15 minutes'),
        updated_at = v_now
    WHERE l.scope = v_scope
      AND l.fingerprint_hash = v_fingerprint
      AND l.attempt_count >= v_limit;
  END LOOP;

  SELECT MAX(l.blocked_until)
  INTO v_blocked_until
  FROM public.auth_login_rate_limits l
  WHERE (l.scope = 'email' AND l.fingerprint_hash = p_email_fingerprint)
     OR (l.scope = 'network' AND l.fingerprint_hash = p_network_fingerprint);

  RETURN QUERY SELECT
    v_blocked_until IS NULL OR v_blocked_until <= v_now,
    CASE WHEN v_blocked_until > v_now
      THEN GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_blocked_until - v_now)))::INTEGER)
      ELSE 0
    END;
END;
$$;

CREATE OR REPLACE FUNCTION public.auth_login_rate_limit_clear_email(
  p_email_fingerprint TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF COALESCE(p_email_fingerprint, '') !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'INVALID_LOGIN_RATE_LIMIT_FINGERPRINT' USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.auth_login_rate_limits
  WHERE scope = 'email'
    AND fingerprint_hash = p_email_fingerprint;
  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.auth_login_rate_limit_status(TEXT, TEXT) FROM PUBLIC, focus_webhook_runtime;
REVOKE ALL ON FUNCTION public.auth_login_rate_limit_failure(TEXT, TEXT) FROM PUBLIC, focus_webhook_runtime;
REVOKE ALL ON FUNCTION public.auth_login_rate_limit_clear_email(TEXT) FROM PUBLIC, focus_webhook_runtime;
GRANT EXECUTE ON FUNCTION public.auth_login_rate_limit_status(TEXT, TEXT) TO focus_app_runtime;
GRANT EXECUTE ON FUNCTION public.auth_login_rate_limit_failure(TEXT, TEXT) TO focus_app_runtime;
GRANT EXECUTE ON FUNCTION public.auth_login_rate_limit_clear_email(TEXT) TO focus_app_runtime;

SET LOCAL ROLE focus_migrator;
REVOKE CREATE ON SCHEMA public FROM focus_definer;

INSERT INTO public.schema_migrations (version, name)
VALUES (18, '018_stage2b913_durable_login_rate_limits')
ON CONFLICT (version) DO NOTHING;

COMMIT;
