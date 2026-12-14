-- Stage 2B.9.13 — durable PostgreSQL login throttling.
-- Run after migrations 001-018 as a privileged CI-only test connection.

DO $$
BEGIN
  IF NOT has_function_privilege('focus_app_runtime', 'public.auth_login_rate_limit_status(text,text)', 'EXECUTE')
     OR NOT has_function_privilege('focus_app_runtime', 'public.auth_login_rate_limit_failure(text,text)', 'EXECUTE')
     OR NOT has_function_privilege('focus_app_runtime', 'public.auth_login_rate_limit_clear_email(text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'focus_app_runtime is missing login rate-limit RPC permissions';
  END IF;
  IF has_table_privilege('focus_app_runtime', 'public.auth_login_rate_limits', 'SELECT')
     OR has_table_privilege('focus_app_runtime', 'public.auth_login_rate_limits', 'INSERT')
     OR has_table_privilege('focus_app_runtime', 'public.auth_login_rate_limits', 'UPDATE')
     OR has_table_privilege('focus_app_runtime', 'public.auth_login_rate_limits', 'DELETE') THEN
    RAISE EXCEPTION 'focus_app_runtime must not access the private login rate-limit table directly';
  END IF;
END;
$$;

SET ROLE focus_app_runtime;

DO $$
DECLARE
  v_email TEXT := repeat('a', 64);
  v_network TEXT := repeat('b', 64);
  v_allowed BOOLEAN;
  v_retry INTEGER;
  i INTEGER;
BEGIN
  SELECT allowed, retry_after_seconds INTO v_allowed, v_retry
  FROM public.auth_login_rate_limit_status(v_email, v_network);
  IF NOT v_allowed OR v_retry <> 0 THEN
    RAISE EXCEPTION 'New login fingerprints must begin unblocked';
  END IF;

  FOR i IN 1..7 LOOP
    SELECT allowed, retry_after_seconds INTO v_allowed, v_retry
    FROM public.auth_login_rate_limit_failure(v_email, v_network);
    IF NOT v_allowed THEN
      RAISE EXCEPTION 'Email fingerprint blocked before the eighth failed attempt';
    END IF;
  END LOOP;

  SELECT allowed, retry_after_seconds INTO v_allowed, v_retry
  FROM public.auth_login_rate_limit_failure(v_email, v_network);
  IF v_allowed OR v_retry <= 0 THEN
    RAISE EXCEPTION 'Eighth failed email attempt must activate a timed block';
  END IF;

  SELECT allowed, retry_after_seconds INTO v_allowed, v_retry
  FROM public.auth_login_rate_limit_status(v_email, v_network);
  IF v_allowed OR v_retry <= 0 THEN
    RAISE EXCEPTION 'Blocked email fingerprint must remain blocked during the lockout window';
  END IF;

  PERFORM public.auth_login_rate_limit_clear_email(v_email);
  SELECT allowed, retry_after_seconds INTO v_allowed, v_retry
  FROM public.auth_login_rate_limit_status(v_email, v_network);
  IF NOT v_allowed OR v_retry <> 0 THEN
    RAISE EXCEPTION 'Successful-login clear must remove only the email lockout';
  END IF;
END;
$$;

RESET ROLE;

DELETE FROM public.auth_login_rate_limits
WHERE fingerprint_hash IN (repeat('a', 64), repeat('b', 64));
