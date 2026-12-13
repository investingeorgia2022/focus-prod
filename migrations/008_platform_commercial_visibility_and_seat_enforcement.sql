-- ============================================================================
-- FOCUS Rewards — PostgreSQL Migration 008:
--   Platform Owner Commercial & Aggregate Organization Visibility,
--   Real-Time Online Activity Indexing, Hardened Privacy Wall, and
--   Atomic Row-Locked Seat Capacity Enforcement
--
-- Strictly additive migration preserving 001–007 history and existing data.
-- Execution role: focus_migrator (within a single transaction).
-- ============================================================================

BEGIN;

-- 1. Online activity column & partial index for real-time aggregate session counts
ALTER TABLE IF EXISTS public.user_sessions
  ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_user_sessions_org_online
  ON public.user_sessions (organization_id, last_seen_at DESC)
  WHERE revoked_at IS NULL;

-- 2. Harden RLS Privacy Wall on users & audit_logs
--    2a. Platform Owner may inspect ONLY platform_admin & work:owner records directly
--        (never work:admin, school:admin, work:manager, or work:employee).
DROP POLICY IF EXISTS users_tenant_and_privacy_policy ON public.users;
CREATE POLICY users_tenant_and_privacy_policy ON public.users
  USING (
    CURRENT_USER = 'focus_definer'
    OR (
      NOT public.app_is_platform_owner()
      AND organization_id = public.app_current_org_id()
    )
    OR (
      public.app_is_platform_owner()
      AND role IN ('platform:platform_admin', 'work:owner')
    )
  )
  WITH CHECK (
    CURRENT_USER = 'focus_definer'
    OR (
      NOT public.app_is_platform_owner()
      AND organization_id = public.app_current_org_id()
      AND role <> 'platform:platform_admin'
      AND is_root_super_admin = FALSE
    )
    OR (
      public.app_is_platform_owner()
      AND role IN ('platform:platform_admin', 'work:owner')
    )
  );

--    2b. Remove direct Platform Owner SELECT from audit_logs so Platform Owner
--        must read exclusively via SECURITY DEFINER redacted RPC `platform_list_audit_logs`.
DROP POLICY IF EXISTS audit_logs_isolation_policy ON public.audit_logs;
CREATE POLICY audit_logs_isolation_policy ON public.audit_logs
  USING (
    CURRENT_USER = 'focus_definer'
    OR (
      NOT public.app_is_platform_owner()
      AND organization_id = public.app_current_org_id()
    )
  )
  WITH CHECK (
    CURRENT_USER = 'focus_definer'
  );

-- 3. Tighten platform_list_audit_logs redaction & create/replace SECURITY DEFINER RPCs
--    focus_migrator owns schema public and has SET ROLE focus_definer.
--    Temporarily grant CREATE on schema public to focus_definer during function creation/replacement,
--    then immediately revoke CREATE after switching back to focus_migrator.
GRANT CREATE ON SCHEMA public TO focus_definer;
SET LOCAL ROLE focus_definer;

CREATE OR REPLACE FUNCTION public.platform_list_audit_logs(
  p_limit INTEGER DEFAULT 200,
  p_offset INTEGER DEFAULT 0,
  p_security_only BOOLEAN DEFAULT FALSE
)
RETURNS TABLE (
  id TEXT,
  sequence_no BIGINT,
  organization_id TEXT,
  domain TEXT,
  actor_id TEXT,
  actor_email TEXT,
  actor_role TEXT,
  action TEXT,
  resource_type TEXT,
  target_id TEXT,
  summary TEXT,
  prev_hash TEXT,
  entry_hash TEXT,
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_limit INTEGER;
  v_offset INTEGER;
BEGIN
  IF NOT public.app_is_platform_owner() THEN
    RAISE EXCEPTION 'Platform Owner role required.' USING ERRCODE = '42501';
  END IF;

  v_limit := LEAST(GREATEST(COALESCE(p_limit, 200), 1), 500);
  v_offset := GREATEST(COALESCE(p_offset, 0), 0);

  RETURN QUERY
  SELECT
    a.id,
    a.sequence_no,
    a.organization_id,
    a.domain,
    CASE
      WHEN a.actor_role IN ('platform:platform_admin', 'work:owner') THEN a.actor_id
      ELSE '[redacted-tenant-member]'
    END AS actor_id,
    CASE
      WHEN a.actor_role IN ('platform:platform_admin', 'work:owner') THEN a.actor_email
      ELSE '[redacted-tenant-member]'
    END AS actor_email,
    a.actor_role,
    a.action,
    a.resource_type,
    CASE
      WHEN a.actor_role IN ('platform:platform_admin', 'work:owner')
        AND COALESCE(a.resource_type, '') IN ('platform', 'organization', 'subscription', 'plan', 'contract', 'payment', 'business_invite', 'security', '')
        THEN a.target_id
      ELSE NULL::TEXT
    END AS target_id,
    CASE
      WHEN a.actor_role IN ('platform:platform_admin', 'work:owner')
        THEN regexp_replace(COALESCE(a.summary, ''), '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '[redacted-email]', 'g')
      ELSE 'Tenant security boundary denial (' || a.action || ')'
    END AS summary,
    a.prev_hash,
    a.entry_hash,
    a.created_at
  FROM public.audit_logs a
  WHERE a.audit_scope = 'platform_commercial'
    AND (
      NOT COALESCE(p_security_only, FALSE)
      OR a.action LIKE 'SECURITY_%'
      OR a.action = 'PLATFORM_STEP_UP_FAILED'
    )
  ORDER BY a.sequence_no DESC
  LIMIT v_limit
  OFFSET v_offset;
END;
$$;

-- 4. Update platform_get_org_seat_counts to exclude platform_admin & count active org members accurately
CREATE OR REPLACE FUNCTION public.platform_get_org_seat_counts()
RETURNS TABLE (
  organization_id TEXT,
  active_user_count BIGINT,
  total_user_count BIGINT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NOT public.app_is_platform_owner() THEN
    RAISE EXCEPTION 'Platform Owner role required.' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    u.organization_id,
    COUNT(*) FILTER (WHERE u.status = 'active' AND u.role <> 'platform:platform_admin')::BIGINT AS active_user_count,
    COUNT(*) FILTER (WHERE u.role <> 'platform:platform_admin')::BIGINT AS total_user_count
  FROM public.users u
  WHERE u.organization_id <> 'org-platform-root'
  GROUP BY u.organization_id;
END;
$$;

-- 5. Session last-seen activity updater (focus_definer ONLY)
CREATE OR REPLACE FUNCTION public.auth_touch_session_activity(p_session_hash TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_hash TEXT;
  v_updated INTEGER;
BEGIN
  v_hash := LOWER(BTRIM(COALESCE(p_session_hash, '')));
  IF v_hash !~ '^[0-9a-f]{64}$' THEN
    RETURN FALSE;
  END IF;

  UPDATE public.user_sessions s
  SET last_seen_at = NOW()
  WHERE s.session_hash = v_hash
    AND s.revoked_at IS NULL
    AND s.expires_at > NOW()
    AND (s.absolute_expires_at IS NULL OR s.absolute_expires_at > NOW())
    AND (s.last_seen_at IS NULL OR s.last_seen_at < NOW() - INTERVAL '60 seconds');

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated > 0;
END;
$$;

-- 6. Platform Owner Commercial & Aggregate Visibility RPCs
--    Zero employee PII, emails, phones, user IDs, session histories, or tenant ops data.

CREATE OR REPLACE FUNCTION public.platform_get_org_commercial_usage(
  p_online_window_minutes INTEGER DEFAULT 15
)
RETURNS TABLE (
  organization_id TEXT,
  organization_name TEXT,
  subscription_plan TEXT,
  subscription_status TEXT,
  billing_cycle TEXT,
  payment_status TEXT,
  contracted_seat_limit INTEGER,
  active_employee_count BIGINT,
  online_employee_count BIGINT,
  pending_invitation_count BIGINT,
  remaining_seats BIGINT,
  seat_utilization_pct NUMERIC(6, 2),
  over_limit BOOLEAN,
  approaching_limit BOOLEAN,
  monthly_price_usd NUMERIC(12, 2),
  contract_price_usd NUMERIC(12, 2),
  outstanding_balance_usd NUMERIC(12, 2),
  verified_paid_revenue_usd NUMERIC(12, 2)
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_window_mins INTEGER;
  v_online_cutoff TIMESTAMPTZ;
BEGIN
  IF NOT public.app_is_platform_owner() THEN
    RAISE EXCEPTION 'Platform Owner role required.' USING ERRCODE = '42501';
  END IF;

  v_window_mins := LEAST(GREATEST(COALESCE(p_online_window_minutes, 15), 1), 120);
  v_online_cutoff := NOW() - make_interval(mins => v_window_mins);

  RETURN QUERY
  WITH active_counts AS (
    SELECT
      u.organization_id,
      COUNT(*) FILTER (WHERE u.status = 'active' AND u.role <> 'platform:platform_admin')::BIGINT AS active_cnt
    FROM public.users u
    GROUP BY u.organization_id
  ),
  online_counts AS (
    SELECT
      s.organization_id,
      COUNT(DISTINCT s.user_id)::BIGINT AS online_cnt
    FROM public.user_sessions s
    JOIN public.users u
      ON u.id = s.user_id
     AND u.organization_id = s.organization_id
    WHERE s.revoked_at IS NULL
      AND s.expires_at > NOW()
      AND (s.absolute_expires_at IS NULL OR s.absolute_expires_at > NOW())
      AND COALESCE(s.last_seen_at, s.renewed_at, s.created_at) >= v_online_cutoff
      AND u.status = 'active'
      AND u.role <> 'platform:platform_admin'
    GROUP BY s.organization_id
  ),
  pending_invites AS (
    SELECT
      i.organization_id,
      COUNT(DISTINCT i.user_id)::BIGINT AS pending_cnt
    FROM public.invitations i
    JOIN public.users u
      ON u.id = i.user_id
     AND u.organization_id = i.organization_id
    WHERE i.status = 'pending'
      AND i.used_at IS NULL
      AND i.revoked_at IS NULL
      AND i.expires_at > NOW()
      AND u.status = 'invited'
      AND u.role <> 'platform:platform_admin'
    GROUP BY i.organization_id
  ),
  paid_totals AS (
    SELECT
      sp.organization_id,
      COALESCE(SUM(sp.amount_usd) FILTER (WHERE sp.status = 'paid'), 0)::NUMERIC(12, 2) AS paid_sum
    FROM public.subscription_payments sp
    GROUP BY sp.organization_id
  )
  SELECT
    o.id AS organization_id,
    o.name AS organization_name,
    COALESCE(s.plan_name, o.subscription_plan) AS subscription_plan,
    COALESCE(s.status, o.subscription_status) AS subscription_status,
    COALESCE(s.billing_cycle, 'monthly') AS billing_cycle,
    COALESCE(s.payment_status, 'pending') AS payment_status,
    GREATEST(COALESCE(s.seat_limit, o.seat_limit, 1), 1) AS contracted_seat_limit,
    COALESCE(ac.active_cnt, 0)::BIGINT AS active_employee_count,
    COALESCE(oc.online_cnt, 0)::BIGINT AS online_employee_count,
    COALESCE(pi.pending_cnt, 0)::BIGINT AS pending_invitation_count,
    GREATEST(
      GREATEST(COALESCE(s.seat_limit, o.seat_limit, 1), 1)
      - (COALESCE(ac.active_cnt, 0) + COALESCE(pi.pending_cnt, 0)),
      0
    )::BIGINT AS remaining_seats,
    ROUND(
      (COALESCE(ac.active_cnt, 0)::NUMERIC * 100.0)
      / GREATEST(COALESCE(s.seat_limit, o.seat_limit, 1), 1)::NUMERIC,
      2
    )::NUMERIC(6, 2) AS seat_utilization_pct,
    (COALESCE(ac.active_cnt, 0) > GREATEST(COALESCE(s.seat_limit, o.seat_limit, 1), 1)) AS over_limit,
    (
      COALESCE(ac.active_cnt, 0) <= GREATEST(COALESCE(s.seat_limit, o.seat_limit, 1), 1)
      AND ((COALESCE(ac.active_cnt, 0) + COALESCE(pi.pending_cnt, 0)) * 100.0)
          / GREATEST(COALESCE(s.seat_limit, o.seat_limit, 1), 1) >= 85.0
    ) AS approaching_limit,
    COALESCE(s.monthly_price_usd, o.monthly_price_estimate, 0)::NUMERIC(12, 2) AS monthly_price_usd,
    COALESCE(s.contract_price_usd, s.monthly_price_usd, o.monthly_price_estimate, 0)::NUMERIC(12, 2) AS contract_price_usd,
    COALESCE(s.outstanding_balance_usd, 0)::NUMERIC(12, 2) AS outstanding_balance_usd,
    COALESCE(pt.paid_sum, 0)::NUMERIC(12, 2) AS verified_paid_revenue_usd
  FROM public.organizations o
  LEFT JOIN public.subscriptions s ON s.organization_id = o.id
  LEFT JOIN active_counts ac ON ac.organization_id = o.id
  LEFT JOIN online_counts oc ON oc.organization_id = o.id
  LEFT JOIN pending_invites pi ON pi.organization_id = o.id
  LEFT JOIN paid_totals pt ON pt.organization_id = o.id
  WHERE o.domain <> 'platform'
    AND o.id <> 'org-platform-root'
  ORDER BY o.created_at DESC, o.name ASC;
END;
$$;

CREATE OR REPLACE FUNCTION public.platform_get_dashboard_aggregates(
  p_online_window_minutes INTEGER DEFAULT 15
)
RETURNS TABLE (
  total_organizations BIGINT,
  active_organizations BIGINT,
  trialing_organizations BIGINT,
  suspended_organizations BIGINT,
  cancelled_organizations BIGINT,
  expired_organizations BIGINT,
  total_active_employee_accounts BIGINT,
  total_online_employees BIGINT,
  total_pending_invitations BIGINT,
  organizations_over_limit BIGINT,
  organizations_approaching_limit BIGINT,
  verified_total_revenue_usd NUMERIC(14, 2),
  verified_mrr_usd NUMERIC(14, 2),
  verified_arr_usd NUMERIC(14, 2)
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NOT public.app_is_platform_owner() THEN
    RAISE EXCEPTION 'Platform Owner role required.' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH usage_rows AS (
    SELECT * FROM public.platform_get_org_commercial_usage(p_online_window_minutes)
  ),
  verified_revenue AS (
    SELECT
      COALESCE(SUM(sp.amount_usd) FILTER (WHERE sp.status = 'paid'), 0)::NUMERIC(14, 2) AS paid_rev
    FROM public.subscription_payments sp
    JOIN public.organizations o ON o.id = sp.organization_id
    WHERE o.domain <> 'platform' AND o.id <> 'org-platform-root'
  ),
  mrr_calc AS (
    SELECT
      COALESCE(
        SUM(u.monthly_price_usd) FILTER (
          WHERE u.subscription_status IN ('active', 'past_due', 'grace_period')
            AND u.payment_status = 'paid'
        ),
        0
      )::NUMERIC(14, 2) AS mrr
    FROM usage_rows u
  )
  SELECT
    COUNT(u.organization_id)::BIGINT AS total_organizations,
    COUNT(u.organization_id) FILTER (WHERE u.subscription_status = 'active')::BIGINT AS active_organizations,
    COUNT(u.organization_id) FILTER (WHERE u.subscription_status = 'trialing')::BIGINT AS trialing_organizations,
    COUNT(u.organization_id) FILTER (WHERE u.subscription_status = 'suspended')::BIGINT AS suspended_organizations,
    COUNT(u.organization_id) FILTER (WHERE u.subscription_status = 'cancelled')::BIGINT AS cancelled_organizations,
    COUNT(u.organization_id) FILTER (WHERE u.subscription_status = 'expired')::BIGINT AS expired_organizations,
    COALESCE(SUM(u.active_employee_count), 0)::BIGINT AS total_active_employee_accounts,
    COALESCE(SUM(u.online_employee_count), 0)::BIGINT AS total_online_employees,
    COALESCE(SUM(u.pending_invitation_count), 0)::BIGINT AS total_pending_invitations,
    COUNT(u.organization_id) FILTER (WHERE u.over_limit)::BIGINT AS organizations_over_limit,
    COUNT(u.organization_id) FILTER (WHERE u.approaching_limit)::BIGINT AS organizations_approaching_limit,
    vr.paid_rev AS verified_total_revenue_usd,
    mc.mrr AS verified_mrr_usd,
    ROUND(mc.mrr * 12.0, 2)::NUMERIC(14, 2) AS verified_arr_usd
  FROM verified_revenue vr
  CROSS JOIN mrr_calc mc
  LEFT JOIN usage_rows u ON TRUE
  GROUP BY vr.paid_rev, mc.mrr;
END;
$$;

-- 7. Atomic Row-Locked Seat Capacity Reservation & Onboarding Enforcement
CREATE OR REPLACE FUNCTION public.org_reserve_seat_for_update(
  p_organization_id TEXT,
  p_additional_seats INTEGER DEFAULT 1,
  p_ignore_user_id TEXT DEFAULT NULL
)
RETURNS TABLE (
  permitted BOOLEAN,
  contracted_seat_limit INTEGER,
  active_employee_count BIGINT,
  pending_invitation_count BIGINT,
  occupied_seats BIGINT,
  remaining_seats BIGINT
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_org public.organizations%ROWTYPE;
  v_sub public.subscriptions%ROWTYPE;
  v_limit INTEGER;
  v_active BIGINT;
  v_pending BIGINT;
  v_occupied BIGINT;
  v_add INTEGER;
BEGIN
  v_add := GREATEST(COALESCE(p_additional_seats, 1), 0);

  SELECT * INTO v_org
  FROM public.organizations o
  WHERE o.id = p_organization_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORG_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_sub
  FROM public.subscriptions s
  WHERE s.organization_id = p_organization_id
  FOR UPDATE;

  v_limit := GREATEST(COALESCE(v_sub.seat_limit, v_org.seat_limit, 1), 1);

  SELECT COUNT(*)::BIGINT
  INTO v_active
  FROM public.users u
  WHERE u.organization_id = p_organization_id
    AND u.status = 'active'
    AND u.role <> 'platform:platform_admin'
    AND (p_ignore_user_id IS NULL OR u.id <> p_ignore_user_id);

  SELECT COUNT(DISTINCT i.user_id)::BIGINT
  INTO v_pending
  FROM public.invitations i
  JOIN public.users u
    ON u.id = i.user_id
   AND u.organization_id = i.organization_id
  WHERE i.organization_id = p_organization_id
    AND i.status = 'pending'
    AND i.used_at IS NULL
    AND i.revoked_at IS NULL
    AND i.expires_at > NOW()
    AND u.status = 'invited'
    AND u.role <> 'platform:platform_admin'
    AND (p_ignore_user_id IS NULL OR u.id <> p_ignore_user_id);

  v_occupied := v_active + v_pending;

  RETURN QUERY SELECT
    ((v_occupied + v_add) <= v_limit),
    v_limit,
    v_active,
    v_pending,
    v_occupied,
    GREATEST(v_limit - v_occupied, 0)::BIGINT;
END;
$$;

-- Atomic invitation acceptance enforcing contracted seat_limit under row lock
CREATE OR REPLACE FUNCTION public.auth_accept_invitation_atomic(
  p_token_hash TEXT,
  p_new_password_hash TEXT
)
RETURNS TABLE (
  accepted BOOLEAN,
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
  v_hash TEXT;
  v_pw_hash TEXT;
  v_inv public.invitations%ROWTYPE;
  v_org public.organizations%ROWTYPE;
  v_sub public.subscriptions%ROWTYPE;
  v_user public.users%ROWTYPE;
  v_limit INTEGER;
  v_active BIGINT;
BEGIN
  v_hash := LOWER(BTRIM(COALESCE(p_token_hash, '')));
  v_pw_hash := NULLIF(BTRIM(COALESCE(p_new_password_hash, '')), '');

  IF v_hash !~ '^[0-9a-f]{64}$' OR v_pw_hash IS NULL THEN
    RAISE EXCEPTION 'INVALID_INVITATION_INPUT' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_inv
  FROM public.invitations i
  WHERE i.token_hash = v_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_INVITATION' USING ERRCODE = 'P0002';
  END IF;
  IF v_inv.role = 'platform:platform_admin' THEN
    RAISE EXCEPTION 'PRIVILEGE_ESCALATION_BLOCKED' USING ERRCODE = '42501';
  END IF;
  IF v_inv.status <> 'pending' OR v_inv.used_at IS NOT NULL OR v_inv.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'INVITATION_ALREADY_CONSUMED' USING ERRCODE = '42501';
  END IF;
  IF v_inv.expires_at <= NOW() THEN
    RAISE EXCEPTION 'INVITATION_EXPIRED' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_org FROM public.organizations o WHERE o.id = v_inv.organization_id FOR UPDATE;
  SELECT * INTO v_sub FROM public.subscriptions s WHERE s.organization_id = v_inv.organization_id FOR UPDATE;
  IF NOT FOUND AND v_org.id IS NULL THEN
    RAISE EXCEPTION 'ORG_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF COALESCE(v_sub.access_blocked, v_org.access_blocked, FALSE)
     OR COALESCE(v_sub.status, v_org.subscription_status) IN ('suspended', 'cancelled', 'expired') THEN
    RAISE EXCEPTION 'ORG_ACCESS_BLOCKED' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_user
  FROM public.users u
  WHERE u.id = v_inv.user_id
    AND u.organization_id = v_inv.organization_id
  FOR UPDATE;

  IF NOT FOUND OR v_user.status = 'suspended' OR v_user.is_root_super_admin THEN
    RAISE EXCEPTION 'INVITED_USER_UNAVAILABLE' USING ERRCODE = '42501';
  END IF;

  v_limit := GREATEST(COALESCE(v_sub.seat_limit, v_org.seat_limit, 1), 1);

  SELECT COUNT(*)::BIGINT
  INTO v_active
  FROM public.users u
  WHERE u.organization_id = v_inv.organization_id
    AND u.status = 'active'
    AND u.role <> 'platform:platform_admin'
    AND u.id <> v_user.id;

  -- Strictly enforce active seat limit even if seat_limit was lowered after invitation issue
  IF (v_active + 1) > v_limit THEN
    RAISE EXCEPTION 'SEAT_LIMIT_EXCEEDED' USING ERRCODE = '42501';
  END IF;

  UPDATE public.users
  SET password_hash = v_pw_hash,
      status = 'active',
      must_set_password = FALSE,
      email_verified = TRUE,
      email_verified_at = COALESCE(email_verified_at, NOW()),
      updated_at = NOW()
  WHERE id = v_user.id;

  UPDATE public.invitations
  SET status = 'accepted',
      used_at = NOW()
  WHERE id = v_inv.id;

  PERFORM public._audit_append_internal(
    NULL,
    v_user.organization_id,
    v_user.domain,
    v_user.id,
    v_user.email,
    v_user.role,
    'INVITATION_ACCEPTED',
    v_inv.id,
    'Employee invitation accepted under contracted seat limit',
    'security',
    NULL
  );

  RETURN QUERY SELECT TRUE, v_user.id, v_user.organization_id, v_user.role;
END;
$$;

-- Atomic organization access-code redemption with seat capacity lock
CREATE OR REPLACE FUNCTION public.onboarding_redeem_org_access_code_atomic(
  p_code_hash TEXT,
  p_redemption_id TEXT,
  p_user_id TEXT,
  p_email TEXT,
  p_display_name TEXT,
  p_password_hash TEXT
)
RETURNS TABLE (
  access_code_id TEXT,
  organization_id TEXT,
  assigned_role TEXT,
  user_id TEXT
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_hash TEXT;
  v_email TEXT;
  v_name TEXT;
  v_pw_hash TEXT;
  v_code public.org_access_codes%ROWTYPE;
  v_org public.organizations%ROWTYPE;
  v_sub public.subscriptions%ROWTYPE;
  v_role TEXT;
  v_limit INTEGER;
  v_active BIGINT;
  v_pending BIGINT;
  v_next_uses INTEGER;
  v_next_status TEXT;
BEGIN
  v_hash := LOWER(BTRIM(COALESCE(p_code_hash, '')));
  v_email := LOWER(BTRIM(COALESCE(p_email, '')));
  v_name := NULLIF(BTRIM(COALESCE(p_display_name, '')), '');
  v_pw_hash := NULLIF(BTRIM(COALESCE(p_password_hash, '')), '');

  IF v_hash !~ '^[0-9a-f]{64}$'
     OR NULLIF(BTRIM(COALESCE(p_redemption_id, '')), '') IS NULL
     OR NULLIF(BTRIM(COALESCE(p_user_id, '')), '') IS NULL
     OR length(v_email) < 5 OR position('@' IN v_email) = 0
     OR v_name IS NULL
     OR v_pw_hash IS NULL THEN
    RAISE EXCEPTION 'INVALID_ACCESS_CODE_REDEMPTION_INPUT' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_code
  FROM public.org_access_codes c
  WHERE c.code_hash = v_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_ORG_ACCESS_CODE' USING ERRCODE = 'P0002';
  END IF;

  v_role := COALESCE(v_code.assigned_role, v_code.target_role);
  IF v_role NOT IN ('work:manager', 'work:employee') THEN
    RAISE EXCEPTION 'INVALID_ORG_ACCESS_CODE_ROLE' USING ERRCODE = '42501';
  END IF;

  IF v_code.status = 'revoked' OR v_code.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'ORG_ACCESS_CODE_REVOKED' USING ERRCODE = '42501';
  END IF;
  IF v_code.expires_at <= NOW() THEN
    RAISE EXCEPTION 'ORG_ACCESS_CODE_EXPIRED' USING ERRCODE = '42501';
  END IF;
  IF v_code.used_count >= v_code.max_uses THEN
    RAISE EXCEPTION 'ORG_ACCESS_CODE_EXHAUSTED' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_org FROM public.organizations o WHERE o.id = v_code.organization_id FOR UPDATE;
  SELECT * INTO v_sub FROM public.subscriptions s WHERE s.organization_id = v_code.organization_id FOR UPDATE;
  IF v_org.id IS NULL THEN
    RAISE EXCEPTION 'ORG_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF COALESCE(v_sub.access_blocked, v_org.access_blocked, FALSE)
     OR COALESCE(v_sub.status, v_org.subscription_status) IN ('suspended', 'cancelled', 'expired') THEN
    RAISE EXCEPTION 'ORG_ACCESS_BLOCKED' USING ERRCODE = '42501';
  END IF;

  IF EXISTS (SELECT 1 FROM public.users u WHERE LOWER(u.email) = v_email) THEN
    RAISE EXCEPTION 'EMAIL_EXISTS' USING ERRCODE = '23505';
  END IF;

  v_limit := GREATEST(COALESCE(v_sub.seat_limit, v_org.seat_limit, 1), 1);

  SELECT COUNT(*)::BIGINT INTO v_active
  FROM public.users u
  WHERE u.organization_id = v_org.id
    AND u.status = 'active'
    AND u.role <> 'platform:platform_admin';

  SELECT COUNT(DISTINCT i.user_id)::BIGINT INTO v_pending
  FROM public.invitations i
  JOIN public.users u
    ON u.id = i.user_id
   AND u.organization_id = i.organization_id
  WHERE i.organization_id = v_org.id
    AND i.status = 'pending'
    AND i.used_at IS NULL
    AND i.revoked_at IS NULL
    AND i.expires_at > NOW()
    AND u.status = 'invited'
    AND u.role <> 'platform:platform_admin';

  IF (v_active + v_pending + 1) > v_limit THEN
    RAISE EXCEPTION 'SEAT_LIMIT_EXCEEDED' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.users (
    id, organization_id, email, display_name, role, domain, status,
    password_hash, must_set_password, is_root_super_admin, email_verified,
    structure_id, custom_permissions, admin_permissions, created_at, updated_at
  ) VALUES (
    BTRIM(p_user_id), v_org.id, v_email, v_name, v_role, 'work', 'active',
    v_pw_hash, FALSE, FALSE, TRUE,
    v_code.structure_id,
    CASE WHEN v_role = 'work:manager' THEN v_code.preset_permissions ELSE NULL END,
    CASE WHEN v_role = 'work:manager' THEN v_code.preset_permissions ELSE NULL END,
    NOW(), NOW()
  );

  INSERT INTO public.org_access_code_redemptions (
    id, access_code_id, organization_id, user_id, redeemed_at
  ) VALUES (
    BTRIM(p_redemption_id), v_code.id, v_org.id, BTRIM(p_user_id), NOW()
  );

  v_next_uses := v_code.used_count + 1;
  v_next_status := CASE WHEN v_next_uses >= v_code.max_uses THEN 'exhausted' ELSE v_code.status END;

  UPDATE public.org_access_codes
  SET used_count = v_next_uses,
      status = v_next_status
  WHERE id = v_code.id;

  PERFORM public._audit_append_internal(
    NULL,
    v_org.id,
    'work',
    BTRIM(p_user_id),
    v_email,
    v_role,
    'ORG_ACCESS_CODE_REDEEMED',
    v_code.id,
    format('Redeemed organization access code (%s) under contracted seat limit', v_code.code_preview),
    'security',
    NULL
  );

  RETURN QUERY SELECT v_code.id, v_org.id, v_role, BTRIM(p_user_id);
END;
$$;

-- 8. Function Ownership & Least-Privilege Execute Grants (executed as focus_definer)
ALTER FUNCTION public.platform_list_audit_logs(INTEGER, INTEGER, BOOLEAN) OWNER TO focus_definer;
ALTER FUNCTION public.platform_get_org_seat_counts() OWNER TO focus_definer;
ALTER FUNCTION public.auth_touch_session_activity(TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.platform_get_org_commercial_usage(INTEGER) OWNER TO focus_definer;
ALTER FUNCTION public.platform_get_dashboard_aggregates(INTEGER) OWNER TO focus_definer;
ALTER FUNCTION public.org_reserve_seat_for_update(TEXT, INTEGER, TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.auth_accept_invitation_atomic(TEXT, TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.onboarding_redeem_org_access_code_atomic(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) OWNER TO focus_definer;

DO $$
DECLARE
  fn_sig TEXT;
BEGIN
  -- Internal-only focus_definer helpers: zero EXECUTE grants to PUBLIC or runtime roles
  FOREACH fn_sig IN ARRAY ARRAY[
    'public._app_verified_claim()',
    'public._audit_append_internal(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB)',
    'public._auth_insert_session_internal(TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, TIMESTAMPTZ, TIMESTAMPTZ)'
  ]
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, focus_app_runtime, focus_webhook_runtime, focus_migrator', fn_sig);
  END LOOP;

  -- Migrator-only key/maintenance functions
  FOREACH fn_sig IN ARRAY ARRAY[
    'public.auth_set_login_mint_key(BYTEA, BOOLEAN)',
    'public.auth_rotate_context_key(BOOLEAN)',
    'public.auth_prune_stale_tx_context_claims()'
  ]
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, focus_app_runtime, focus_webhook_runtime', fn_sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO focus_migrator', fn_sig);
  END LOOP;

  -- RLS context accessor functions (required by any role subject to FORCE RLS, including focus_migrator)
  FOREACH fn_sig IN ARRAY ARRAY[
    'public.app_current_org_id()',
    'public.app_current_user_id()',
    'public.app_current_role()',
    'public.app_is_platform_owner()'
  ]
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, focus_webhook_runtime', fn_sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO focus_app_runtime, focus_migrator', fn_sig);
  END LOOP;

  -- Application-runtime SECURITY DEFINER functions (strictly excluded from PUBLIC & focus_webhook_runtime)
  FOREACH fn_sig IN ARRAY ARRAY[
    'public.audit_append_authenticated_event(TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, TEXT)',
    'public.audit_verify_chain()',
    'public.platform_list_audit_logs(INTEGER, INTEGER, BOOLEAN)',
    'public.auth_init_session_context(TEXT)',
    'public.auth_begin_login_verification(TEXT)',
    'public.auth_create_login_session(TEXT, TEXT, TEXT, TEXT, BOOLEAN, TIMESTAMPTZ, TIMESTAMPTZ, BIGINT, TEXT)',
    'public.auth_revoke_session(TEXT, TEXT)',
    'public.auth_revoke_own_sessions(TEXT)',
    'public.auth_issue_password_reset(TEXT, TEXT, TEXT, TIMESTAMPTZ, INTEGER)',
    'public.auth_verify_and_consume_password_reset(TEXT, TEXT, TEXT)',
    'public.auth_issue_email_verification(TEXT, TEXT, TEXT, TIMESTAMPTZ)',
    'public.auth_verify_and_consume_email_verification(TEXT)',
    'public.auth_resolve_invitation_by_hash(TEXT)',
    'public.auth_resolve_org_access_code_by_hash(TEXT)',
    'public.auth_resolve_business_invite_by_hash(TEXT)',
    'public.onboarding_claim_business_invite(TEXT, TEXT, TEXT)',
    'public.onboarding_record_business_invite_redemption(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ)',
    'public.public_get_bootstrap_config(TEXT)',
    'public.platform_get_org_seat_counts()',
    'public.auth_touch_session_activity(TEXT)',
    'public.platform_get_org_commercial_usage(INTEGER)',
    'public.platform_get_dashboard_aggregates(INTEGER)',
    'public.org_reserve_seat_for_update(TEXT, INTEGER, TEXT)',
    'public.auth_accept_invitation_atomic(TEXT, TEXT)',
    'public.onboarding_redeem_org_access_code_atomic(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT)'
  ]
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, focus_webhook_runtime', fn_sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO focus_app_runtime', fn_sig);
  END LOOP;

  -- Webhook-runtime functions ONLY (strictly excluded from PUBLIC & focus_app_runtime)
  FOREACH fn_sig IN ARRAY ARRAY[
    'public.billing_claim_webhook_event(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT)',
    'public.billing_apply_verified_webhook_outcome(TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ)'
  ]
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, focus_app_runtime', fn_sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO focus_webhook_runtime', fn_sig);
  END LOOP;
END $$;

SET LOCAL ROLE focus_migrator;
REVOKE CREATE ON SCHEMA public FROM focus_definer;

-- Least-privilege table grants needed by new focus_definer functions
GRANT SELECT ON TABLE
  public.subscription_contracts,
  public.subscription_payments
TO focus_definer;

GRANT SELECT, UPDATE ON TABLE
  public.invitations,
  public.org_access_codes
TO focus_definer;

GRANT SELECT, INSERT ON TABLE
  public.org_access_code_redemptions
TO focus_definer;

-- 9. Migration Record & Post-Migration FORCE RLS Verification
INSERT INTO public.schema_migrations (version, name)
VALUES (8, '008_platform_commercial_visibility_and_seat_enforcement')
ON CONFLICT (version) DO NOTHING;

DO $$
DECLARE
  v_missing_rls TEXT;
BEGIN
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
END $$;

COMMIT;
