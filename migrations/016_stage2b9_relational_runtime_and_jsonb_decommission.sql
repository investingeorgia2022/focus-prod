-- ============================================================================
-- FOCUS Rewards — PostgreSQL Migration 016 (Stage 2B.9):
--   Relational Runtime Convergence, Transaction-Bound RLS RPC Parity,
--   Root Platform Owner Identity Hardening & JSONB Runtime Decommission
--
-- Strictly additive, non-destructive migration preserving migrations 001–015
-- untouched. Replaces the Stage 2B.4 JSONB snapshot persistence path
-- (`focus_runtime_state` / `runtime_app_state_load` / `runtime_app_state_save`)
-- with first-class relational PostgreSQL execution under `auth_init_session_context`,
-- strict `ENABLE + FORCE ROW LEVEL SECURITY`, Platform Owner privacy walls, and
-- narrow `focus_definer` SECURITY DEFINER RPCs for pre-auth and privileged ops.
--
-- Execution role: focus_migrator (within a single atomic transaction).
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
    RAISE EXCEPTION 'Migration 016 must execute as focus_migrator (run SET ROLE focus_migrator first). Current role: %', CURRENT_USER;
  END IF;

  FOREACH r_name IN ARRAY ARRAY[
    'focus_migrator',
    'focus_definer',
    'focus_app_runtime',
    'focus_webhook_runtime',
    'focus_migrate_service'
  ]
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

  IF EXISTS (
    SELECT 1
    FROM pg_roles
    WHERE rolname IN ('focus_app_runtime', 'focus_app_service', 'focus_webhook_runtime', 'focus_webhook_service')
      AND (pg_has_role(rolname, 'focus_definer', 'MEMBER') OR pg_has_role(rolname, 'focus_migrator', 'MEMBER'))
  ) THEN
    RAISE EXCEPTION 'Security violation: runtime/webhook roles must never hold membership in focus_definer or focus_migrator.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.schema_migrations WHERE version = 15) THEN
    RAISE EXCEPTION 'Migration 015 prerequisite missing from schema_migrations. Apply 001-015 first.';
  END IF;
END $$;

-- ============================================================================
-- 1. Non-Destructive Relational Schema Parity & RLS Hardening
-- ============================================================================
ALTER TABLE IF EXISTS public.platform_settings
  ADD COLUMN IF NOT EXISTS official_root_owner_name TEXT NOT NULL DEFAULT 'Noam Iosefi',
  ADD COLUMN IF NOT EXISTS official_root_owner_identification_code TEXT NOT NULL DEFAULT 'ioni2010',
  ADD COLUMN IF NOT EXISTS demo_seed_version INTEGER NOT NULL DEFAULT 0;

ALTER TABLE IF EXISTS public.users
  ADD COLUMN IF NOT EXISTS identification_code TEXT,
  ADD COLUMN IF NOT EXISTS login_attempts INTEGER NOT NULL DEFAULT 0 CHECK (login_attempts >= 0),
  ADD COLUMN IF NOT EXISTS login_locked_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS invited_by_id TEXT,
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;

ALTER TABLE IF EXISTS public.organizations
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;

ALTER TABLE IF EXISTS public.focus_sessions
  ADD COLUMN IF NOT EXISTS paused_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_verified_gps JSONB,
  ADD COLUMN IF NOT EXISTS expected_end_at TIMESTAMPTZ;

ALTER TABLE IF EXISTS public.redemptions
  ADD COLUMN IF NOT EXISTS fulfilled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS fulfilled_by TEXT,
  ADD COLUMN IF NOT EXISTS fulfillment_notes TEXT,
  ADD COLUMN IF NOT EXISTS refund_transaction_id TEXT;

ALTER TABLE IF EXISTS public.rewards
  ADD COLUMN IF NOT EXISTS redemption_type TEXT,
  ADD COLUMN IF NOT EXISTS is_limited_time BOOLEAN NOT NULL DEFAULT FALSE;

-- Harden `users` tenant WITH CHECK so non-root tenant actors can NEVER self-claim
-- `platform:platform_admin`, `is_root_super_admin`, or an `identification_code` directly in SQL.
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
      AND identification_code IS NULL
    )
    OR (
      public.app_is_platform_owner()
      AND role IN ('platform:platform_admin', 'work:owner')
    )
  );

-- Extend minimal `focus_definer` grants needed by atomic onboarding/commercial RPCs
-- (never grant UPDATE or DELETE on append-only `subscription_payments` or `subscription_history`).
GRANT SELECT, INSERT, UPDATE ON TABLE
  public.platform_settings,
  public.business_onboarding_invites,
  public.org_access_codes
TO focus_definer;

GRANT SELECT, INSERT ON TABLE
  public.bonus_settings,
  public.coin_transactions,
  public.additional_seat_purchases,
  public.org_access_code_redemptions
TO focus_definer;

-- ============================================================================
-- 2. Complete `audit_action_catalog` Coverage for Relational Runtime Events
-- ============================================================================
ALTER TABLE public.audit_action_catalog NO FORCE ROW LEVEL SECURITY;

INSERT INTO public.audit_action_catalog (
  action_code, audit_scope, emitter_class, allowed_actor_roles, require_matching_org, description, delegable_custom_permissions
) VALUES
  (
    'BUSINESS_SUBSCRIPTION_SCHEDULED_CHANGE_CANCELLED',
    'platform_commercial',
    'authenticated',
    ARRAY['work:owner','school:admin','platform:platform_admin'],
    FALSE,
    'Scheduled subscription downgrade cancelled before renewal boundary',
    ARRAY[]::TEXT[]
  ),
  (
    'BUSINESS_SUBSCRIPTION_SEATS_PURCHASED',
    'platform_commercial',
    'authenticated',
    ARRAY['work:owner','school:admin','platform:platform_admin'],
    FALSE,
    'Enterprise additional seat pack purchased and applied to subscription',
    ARRAY[]::TEXT[]
  ),
  (
    'ENTERPRISE_APPROVAL_WORKFLOW_UPDATED',
    'tenant_operational',
    'authenticated',
    ARRAY['work:owner','work:admin','school:admin'],
    TRUE,
    'Enterprise approval workflow routing configuration updated',
    ARRAY['org:edit_settings']::TEXT[]
  ),
  (
    'ENTERPRISE_DEPT_BUDGET_UPDATED',
    'tenant_operational',
    'authenticated',
    ARRAY['work:owner','work:admin','school:admin'],
    TRUE,
    'Enterprise departmental budget cap configuration updated',
    ARRAY['org:edit_settings']::TEXT[]
  ),
  (
    'ENTERPRISE_SLA_UPDATED',
    'tenant_operational',
    'authenticated',
    ARRAY['work:owner','work:admin','school:admin'],
    TRUE,
    'Enterprise SLA targets and escalation policy updated',
    ARRAY['org:edit_settings']::TEXT[]
  ),
  (
    'ENTITLEMENT_TEMPORARY_GRANT_CREATED',
    'platform_commercial',
    'authenticated',
    ARRAY['platform:platform_admin'],
    FALSE,
    'Time-bounded temporary entitlement override granted by Platform Owner',
    ARRAY[]::TEXT[]
  ),
  (
    'ENTITLEMENT_TEMPORARY_GRANT_REVOKED',
    'platform_commercial',
    'authenticated',
    ARRAY['platform:platform_admin'],
    FALSE,
    'Temporary entitlement override revoked by Platform Owner',
    ARRAY[]::TEXT[]
  ),
  (
    'CUSTOMER_LOYALTY_CHECKIN',
    'tenant_operational',
    'authenticated',
    ARRAY['work:customer','work:employee','work:manager','work:branch_admin','work:owner','work:admin'],
    TRUE,
    'Customer loyalty visit check-in credited',
    ARRAY[]::TEXT[]
  )
ON CONFLICT (action_code) DO UPDATE SET
  audit_scope = EXCLUDED.audit_scope,
  emitter_class = EXCLUDED.emitter_class,
  allowed_actor_roles = EXCLUDED.allowed_actor_roles,
  require_matching_org = EXCLUDED.require_matching_org,
  description = EXCLUDED.description,
  delegable_custom_permissions = EXCLUDED.delegable_custom_permissions;

ALTER TABLE public.audit_action_catalog FORCE ROW LEVEL SECURITY;

-- ============================================================================
-- 3. Non-Destructive Transition & Hard Decommission of Stage 2B.4 JSONB State
--    - Preserves `focus_runtime_state` table structure/data forensically without
--      destructive DROP/TRUNCATE.
--    - If an existing DB has legacy JSONB state in `focus_runtime_state` ('primary')
--      while relational `organizations` / `users` are empty, safely seeds core
--      entities idempotently (`ON CONFLICT DO NOTHING`) during migration.
--    - Revokes all runtime/migrator EXECUTE privileges and replaces
--      `runtime_app_state_load` & `runtime_app_state_save` to fail closed.
-- ============================================================================
ALTER TABLE public.focus_runtime_state NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.platform_plans NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.organizations NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.users NO FORCE ROW LEVEL SECURITY;

DO $$
DECLARE
  v_payload JSONB;
  v_user_count BIGINT := 0;
  v_org JSONB;
  v_usr JSONB;
  v_ps JSONB;
BEGIN
  SELECT COUNT(*) INTO v_user_count FROM public.users;

  SELECT rs.payload
  INTO v_payload
  FROM public.focus_runtime_state rs
  WHERE rs.state_key = 'primary'
  LIMIT 1;

  IF v_payload IS NOT NULL AND v_user_count = 0 THEN
    v_ps := v_payload->'platformSettings';
    IF v_ps IS NOT NULL THEN
      INSERT INTO public.platform_settings (
        id,
        official_root_owner_email,
        official_root_owner_name,
        official_root_owner_identification_code,
        platform_name,
        support_email,
        allow_additional_super_admins,
        require_step_up_for_sensitive_actions,
        default_seat_limit,
        session_ttl_days,
        trial_enabled,
        default_trial_days,
        trial_default_plan_tier,
        trial_seat_limit,
        allow_manager_to_admin_promotion,
        default_language,
        global_notification_banner,
        allow_self_serve_signup,
        require_email_verification,
        mfa_policy,
        data_retention_days,
        feature_controls
      ) VALUES (
        1,
        COALESCE(NULLIF(LOWER(BTRIM(v_ps->>'officialRootOwnerEmail')), ''), 'noamiosefi@gmail.com'),
        COALESCE(NULLIF(BTRIM(v_ps->>'officialRootOwnerName'), ''), 'Noam Iosefi'),
        COALESCE(NULLIF(BTRIM(v_ps->>'officialRootOwnerIdentificationCode'), ''), 'ioni2010'),
        COALESCE(NULLIF(BTRIM(v_ps->>'platformName'), ''), 'FOCUS Rewards'),
        COALESCE(NULLIF(BTRIM(v_ps->>'supportEmail'), ''), 'support@focusrewards.com'),
        COALESCE((v_ps->>'allowAdditionalSuperAdmins')::BOOLEAN, TRUE),
        COALESCE((v_ps->>'requireStepUpForSensitiveActions')::BOOLEAN, TRUE),
        GREATEST(COALESCE((v_ps->>'defaultSeatLimit')::INTEGER, 100), 1),
        LEAST(GREATEST(COALESCE((v_ps->>'sessionTtlDays')::INTEGER, 7), 1), 30),
        COALESCE((v_ps->>'trialEnabled')::BOOLEAN, TRUE),
        LEAST(GREATEST(COALESCE((v_ps->>'defaultTrialDays')::INTEGER, 14), 1), 90),
        COALESCE(NULLIF(BTRIM(v_ps->>'trialDefaultPlanTier'), ''), 'growth'),
        GREATEST(COALESCE((v_ps->>'trialSeatLimit')::INTEGER, 25), 1),
        COALESCE((v_ps->>'allowManagerToAdminPromotion')::BOOLEAN, TRUE),
        CASE WHEN (v_ps->>'defaultLanguage') IN ('en','he','ka') THEN v_ps->>'defaultLanguage' ELSE 'en' END,
        NULLIF(BTRIM(v_ps->>'globalNotificationBanner'), ''),
        COALESCE((v_ps->>'allowSelfServeSignup')::BOOLEAN, TRUE),
        COALESCE((v_ps->>'requireEmailVerification')::BOOLEAN, FALSE),
        CASE WHEN (v_ps->>'mfaPolicy') IN ('optional','recommended','required_for_admins') THEN v_ps->>'mfaPolicy' ELSE 'required_for_admins' END,
        GREATEST(COALESCE((v_ps->>'dataRetentionDays')::INTEGER, 365), 30),
        COALESCE(v_ps->'featureControls', '{}'::jsonb)
      )
      ON CONFLICT (id) DO NOTHING;
    END IF;

    IF jsonb_typeof(v_payload->'organizations') = 'array' THEN
      FOR v_org IN SELECT value FROM jsonb_array_elements(v_payload->'organizations')
      LOOP
        INSERT INTO public.organizations (
          id, name, domain, country_code, currency, timezone, admin_name, admin_email,
          contact_phone, subscription_plan, subscription_status, seat_limit,
          monthly_price_estimate, access_blocked, branding, work_schedule, geofence, settings
        ) VALUES (
          v_org->>'id',
          COALESCE(v_org->>'name', v_org->>'id'),
          CASE WHEN (v_org->>'domain') IN ('school','work','platform') THEN v_org->>'domain' ELSE 'work' END,
          COALESCE(NULLIF(v_org->>'countryCode', ''), 'IL'),
          COALESCE(NULLIF(v_org->>'currency', ''), 'USD'),
          COALESCE(NULLIF(v_org->>'timezone', ''), 'Asia/Jerusalem'),
          NULLIF(v_org->>'adminName', ''),
          NULLIF(v_org->>'adminEmail', ''),
          NULLIF(v_org->>'contactPhone', ''),
          COALESCE(NULLIF(v_org->>'subscriptionPlan', ''), 'FOCUS Growth'),
          CASE WHEN (v_org->>'subscriptionStatus') IN ('active','trialing','past_due','suspended','expired','cancelled','pending_payment','grace_period')
            THEN v_org->>'subscriptionStatus' ELSE 'active' END,
          GREATEST(COALESCE((v_org->>'seatLimit')::INTEGER, 25), 1),
          GREATEST(COALESCE((v_org->>'monthlyPriceEstimate')::NUMERIC, 0), 0),
          COALESCE((v_org->>'accessBlocked')::BOOLEAN, FALSE),
          COALESCE(v_org->'branding', '{}'::jsonb),
          COALESCE(v_org->'workSchedule', '{}'::jsonb),
          COALESCE(v_org->'geofence', '{}'::jsonb),
          COALESCE(v_org->'settings', '{}'::jsonb)
        )
        ON CONFLICT (id) DO NOTHING;
      END LOOP;
    END IF;

    IF jsonb_typeof(v_payload->'users') = 'array' THEN
      FOR v_usr IN SELECT value FROM jsonb_array_elements(v_payload->'users')
      LOOP
        INSERT INTO public.users (
          id, organization_id, email, display_name, role, domain, status,
          password_hash, must_set_password, is_root_super_admin, identification_code,
          email_verified, focus_coins, lifetime_coins, streak_days, structure_ids, preferences
        ) VALUES (
          v_usr->>'id',
          v_usr->>'organizationId',
          LOWER(BTRIM(v_usr->>'email')),
          COALESCE(v_usr->>'displayName', v_usr->>'email'),
          v_usr->>'role',
          CASE WHEN (v_usr->>'domain') IN ('school','work','platform') THEN v_usr->>'domain' ELSE 'work' END,
          CASE WHEN (v_usr->>'status') IN ('active','invited','suspended') THEN v_usr->>'status' ELSE 'active' END,
          COALESCE(v_usr->>'passwordHash', ''),
          COALESCE((v_usr->>'mustSetPassword')::BOOLEAN, FALSE),
          COALESCE((v_usr->>'isRootSuperAdmin')::BOOLEAN, FALSE),
          NULLIF(BTRIM(v_usr->>'identificationCode'), ''),
          COALESCE((v_usr->>'emailVerified')::BOOLEAN, FALSE),
          GREATEST(COALESCE((v_usr->>'coinsBalance')::INTEGER, 0), 0),
          GREATEST(COALESCE((v_usr->>'lifetimeCoinsEarned')::INTEGER, 0), 0),
          GREATEST(COALESCE((v_usr->>'streakDays')::INTEGER, 0), 0),
          COALESCE(v_usr->'structureIds', '[]'::jsonb),
          COALESCE(v_usr->'preferences', '{}'::jsonb)
        )
        ON CONFLICT DO NOTHING;
      END LOOP;
    END IF;
  END IF;
END $$;

ALTER TABLE public.focus_runtime_state FORCE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings FORCE ROW LEVEL SECURITY;
ALTER TABLE public.platform_plans FORCE ROW LEVEL SECURITY;
ALTER TABLE public.organizations FORCE ROW LEVEL SECURITY;
ALTER TABLE public.users FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.focus_runtime_state FROM PUBLIC, focus_app_runtime, focus_webhook_runtime, focus_definer;

-- Ensure singleton default platform_settings row & root org anchor exist idempotently
ALTER TABLE public.platform_settings NO FORCE ROW LEVEL SECURITY;
INSERT INTO public.platform_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
ALTER TABLE public.platform_settings FORCE ROW LEVEL SECURITY;

ALTER TABLE public.organizations NO FORCE ROW LEVEL SECURITY;
INSERT INTO public.organizations (
  id, name, slug, domain, country_code, currency, timezone,
  subscription_plan, subscription_status, seat_limit, monthly_price_estimate
) VALUES (
  'org-platform-root',
  'FOCUS Platform Administration',
  'org-platform-root',
  'platform',
  'IL',
  'USD',
  'Asia/Jerusalem',
  'FOCUS Enterprise',
  'active',
  350,
  0
)
ON CONFLICT (id) DO NOTHING;
ALTER TABLE public.organizations FORCE ROW LEVEL SECURITY;

-- ============================================================================
-- 4. SECURITY DEFINER Functions (Owned Exclusively by focus_definer)
-- ============================================================================
GRANT CREATE ON SCHEMA public TO focus_definer;
SET LOCAL ROLE focus_definer;

-- 4.1 Decommission Stage 2B.4 JSONB runtime RPCs (fail-closed)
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
BEGIN
  RAISE EXCEPTION 'RUNTIME_APP_STATE_DECOMMISSIONED: Stage 2B.9 uses normalized relational PostgreSQL tables and RLS.'
    USING ERRCODE = '42501';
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
BEGIN
  RAISE EXCEPTION 'RUNTIME_APP_STATE_DECOMMISSIONED: Stage 2B.9 uses normalized relational PostgreSQL tables and RLS.'
    USING ERRCODE = '42501';
END;
$$;

-- 4.2 Idempotent Startup Official Root Platform Owner Sync (Non-Destructive)
CREATE OR REPLACE FUNCTION public.auth_provision_or_sync_root_owner(
  p_email TEXT,
  p_display_name TEXT,
  p_identification_code TEXT,
  p_password_hash TEXT DEFAULT NULL,
  p_enforce_official_email BOOLEAN DEFAULT TRUE,
  p_force_password_update BOOLEAN DEFAULT FALSE
)
RETURNS TABLE (
  out_user_id TEXT,
  out_email TEXT,
  out_provisioned BOOLEAN,
  out_setup_required BOOLEAN
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_email TEXT := LOWER(BTRIM(COALESCE(p_email, 'noamiosefi@gmail.com')));
  v_name TEXT := COALESCE(NULLIF(BTRIM(p_display_name), ''), 'Noam Iosefi');
  v_code TEXT := COALESCE(NULLIF(BTRIM(p_identification_code), ''), 'ioni2010');
  v_pw_hash TEXT := NULLIF(BTRIM(COALESCE(p_password_hash, '')), '');
  v_existing public.users%ROWTYPE;
  v_target_id TEXT;
  v_now TIMESTAMPTZ := clock_timestamp();
BEGIN
  IF p_enforce_official_email THEN
    v_email := 'noamiosefi@gmail.com';
    v_name := 'Noam Iosefi';
    v_code := 'ioni2010';
  END IF;

  INSERT INTO public.platform_settings (
    id, official_root_owner_email, official_root_owner_name, official_root_owner_identification_code
  ) VALUES (1, v_email, v_name, v_code)
  ON CONFLICT (id) DO UPDATE SET
    official_root_owner_email = v_email,
    official_root_owner_name = v_name,
    official_root_owner_identification_code = v_code,
    updated_at = v_now;

  INSERT INTO public.organizations (
    id, name, slug, domain, country_code, currency, timezone,
    subscription_plan, subscription_status, seat_limit, monthly_price_estimate
  ) VALUES (
    'org-platform-root', 'FOCUS Platform Administration', 'org-platform-root',
    'platform', 'IL', 'USD', 'Asia/Jerusalem', 'FOCUS Enterprise', 'active', 350, 0
  )
  ON CONFLICT (id) DO NOTHING;

  -- Clean any non-official users that might hold stray root flags or identification codes
  UPDATE public.users u
  SET is_root_super_admin = FALSE,
      identification_code = NULL,
      updated_at = v_now
  WHERE LOWER(u.email) <> v_email
    AND (u.is_root_super_admin = TRUE OR u.identification_code IS NOT NULL);

  -- Downgrade non-root platform admins to active org if accidentally mismatched, never drop accounts
  SELECT *
  INTO v_existing
  FROM public.users u
  WHERE LOWER(u.email) = v_email
     OR u.is_root_super_admin = TRUE
  ORDER BY (LOWER(u.email) = v_email) DESC, u.created_at ASC
  LIMIT 1
  FOR UPDATE;

  IF FOUND THEN
    UPDATE public.users u
    SET email = v_email,
        display_name = v_name,
        organization_id = 'org-platform-root',
        domain = 'platform',
        role = 'platform:platform_admin',
        status = 'active',
        is_root_super_admin = TRUE,
        email_verified = TRUE,
        email_verified_at = COALESCE(u.email_verified_at, v_now),
        must_set_password = FALSE,
        identification_code = v_code,
        password_hash = CASE
          WHEN v_pw_hash IS NOT NULL AND (COALESCE(p_force_password_update, FALSE) OR NULLIF(BTRIM(u.password_hash), '') IS NULL)
            THEN v_pw_hash
          ELSE u.password_hash
        END,
        updated_at = v_now
    WHERE u.id = v_existing.id
    RETURNING u.id INTO v_target_id;

    UPDATE public.platform_settings ps
    SET root_super_admin_user_id = v_target_id,
        updated_at = v_now
    WHERE ps.id = 1;

    RETURN QUERY SELECT v_target_id, v_email, TRUE, FALSE;
    RETURN;
  END IF;

  IF v_pw_hash IS NULL THEN
    RETURN QUERY SELECT
      NULL::TEXT,
      v_email,
      FALSE,
      NOT EXISTS (SELECT 1 FROM public.users u WHERE u.role = 'platform:platform_admin');
    RETURN;
  END IF;

  v_target_id := 'usr-root-platform-owner';

  INSERT INTO public.users (
    id, organization_id, email, display_name, role, domain, status,
    password_hash, must_set_password, is_root_super_admin, identification_code,
    email_verified, email_verified_at, focus_coins, lifetime_coins, streak_days,
    created_at, updated_at
  ) VALUES (
    v_target_id, 'org-platform-root', v_email, v_name, 'platform:platform_admin', 'platform', 'active',
    v_pw_hash, FALSE, TRUE, v_code,
    TRUE, v_now, 0, 0, 0,
    v_now, v_now
  );

  UPDATE public.platform_settings ps
  SET root_super_admin_user_id = v_target_id,
      updated_at = v_now
  WHERE ps.id = 1;

  IF EXISTS (SELECT 1 FROM public.audit_chain_head h WHERE h.id = 1) THEN
    PERFORM public._audit_append_internal(
      NULL,
      'org-platform-root',
      'platform',
      v_target_id,
      v_email,
      'platform:platform_admin',
      'AUTH_ROOT_BOOTSTRAP',
      v_target_id,
      'Official Root Platform Owner account provisioned in PostgreSQL',
      'platform',
      NULL
    );
  END IF;

  RETURN QUERY SELECT v_target_id, v_email, TRUE, FALSE;
END;
$$;

-- 4.3 Runtime Policy Snapshot (Safe STABLE config for auth/signup/MFA validation)
CREATE OR REPLACE FUNCTION public.auth_get_runtime_policy()
RETURNS TABLE (
  setup_required BOOLEAN,
  root_super_admin_user_id TEXT,
  official_root_owner_email TEXT,
  official_root_owner_name TEXT,
  official_root_owner_identification_code TEXT,
  platform_name TEXT,
  support_email TEXT,
  allow_additional_super_admins BOOLEAN,
  require_step_up_for_sensitive_actions BOOLEAN,
  default_seat_limit INTEGER,
  session_ttl_days INTEGER,
  trial_enabled BOOLEAN,
  default_trial_days INTEGER,
  trial_default_plan_tier TEXT,
  trial_seat_limit INTEGER,
  allow_manager_to_admin_promotion BOOLEAN,
  default_language TEXT,
  global_notification_banner TEXT,
  allow_self_serve_signup BOOLEAN,
  require_email_verification BOOLEAN,
  mfa_policy TEXT,
  data_retention_days INTEGER,
  feature_controls JSONB,
  active_organizations_count BIGINT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_ps public.platform_settings%ROWTYPE;
  v_setup_req BOOLEAN;
  v_org_cnt BIGINT;
BEGIN
  SELECT NOT EXISTS (
    SELECT 1 FROM public.users u WHERE u.role = 'platform:platform_admin'
  ) INTO v_setup_req;

  SELECT COUNT(*)::BIGINT
  INTO v_org_cnt
  FROM public.organizations o
  WHERE o.domain <> 'platform'
    AND o.id <> 'org-platform-root'
    AND o.archived_at IS NULL;

  SELECT * INTO v_ps FROM public.platform_settings ps WHERE ps.id = 1;

  RETURN QUERY SELECT
    COALESCE(v_setup_req, TRUE),
    v_ps.root_super_admin_user_id,
    COALESCE(v_ps.official_root_owner_email, 'noamiosefi@gmail.com'),
    COALESCE(v_ps.official_root_owner_name, 'Noam Iosefi'),
    COALESCE(v_ps.official_root_owner_identification_code, 'ioni2010'),
    COALESCE(v_ps.platform_name, 'FOCUS Rewards'),
    COALESCE(v_ps.support_email, 'support@focusrewards.com'),
    COALESCE(v_ps.allow_additional_super_admins, TRUE),
    COALESCE(v_ps.require_step_up_for_sensitive_actions, TRUE),
    COALESCE(v_ps.default_seat_limit, 100),
    COALESCE(v_ps.session_ttl_days, 7),
    COALESCE(v_ps.trial_enabled, TRUE),
    COALESCE(v_ps.default_trial_days, 14),
    COALESCE(v_ps.trial_default_plan_tier, 'growth'),
    COALESCE(v_ps.trial_seat_limit, 25),
    COALESCE(v_ps.allow_manager_to_admin_promotion, TRUE),
    COALESCE(v_ps.default_language, 'en'),
    v_ps.global_notification_banner,
    COALESCE(v_ps.allow_self_serve_signup, TRUE),
    COALESCE(v_ps.require_email_verification, FALSE),
    COALESCE(v_ps.mfa_policy, 'required_for_admins'),
    COALESCE(v_ps.data_retention_days, 365),
    COALESCE(v_ps.feature_controls, '{}'::jsonb),
    COALESCE(v_org_cnt, 0);
END;
$$;

-- 4.4 Initial Admin Bootstrap (atomic; fails closed once any platform_admin exists)
CREATE OR REPLACE FUNCTION public.auth_bootstrap_initial_admin(
  p_org_id TEXT,
  p_org_name TEXT,
  p_user_id TEXT,
  p_email TEXT,
  p_display_name TEXT,
  p_password_hash TEXT,
  p_session_hash TEXT,
  p_expires_at TIMESTAMPTZ,
  p_identification_code TEXT DEFAULT NULL,
  p_allow_custom_email BOOLEAN DEFAULT FALSE
)
RETURNS TABLE (
  out_user_id TEXT,
  out_organization_id TEXT,
  out_email TEXT,
  out_role TEXT
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_email TEXT := LOWER(BTRIM(COALESCE(p_email, '')));
  v_name TEXT := NULLIF(BTRIM(COALESCE(p_display_name, '')), '');
  v_org_id TEXT := COALESCE(NULLIF(BTRIM(p_org_id), ''), 'org-platform-root');
  v_org_name TEXT := COALESCE(NULLIF(BTRIM(p_org_name), ''), 'FOCUS Platform Administration');
  v_user_id TEXT := COALESCE(NULLIF(BTRIM(p_user_id), ''), 'usr-root-platform-owner');
  v_pw_hash TEXT := NULLIF(BTRIM(COALESCE(p_password_hash, '')), '');
  v_sess_hash TEXT := LOWER(BTRIM(COALESCE(p_session_hash, '')));
  v_official_email TEXT;
  v_is_official BOOLEAN;
  v_now TIMESTAMPTZ := clock_timestamp();
BEGIN
  IF EXISTS (SELECT 1 FROM public.users u WHERE u.role = 'platform:platform_admin') THEN
    RAISE EXCEPTION 'SETUP_ALREADY_COMPLETE' USING ERRCODE = '42501';
  END IF;

  IF length(v_email) < 5 OR position('@' IN v_email) = 0 OR v_name IS NULL OR v_pw_hash IS NULL OR v_sess_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'INVALID_BOOTSTRAP_INPUT' USING ERRCODE = '22023';
  END IF;

  SELECT LOWER(BTRIM(ps.official_root_owner_email))
  INTO v_official_email
  FROM public.platform_settings ps
  WHERE ps.id = 1;

  v_official_email := COALESCE(v_official_email, 'noamiosefi@gmail.com');
  v_is_official := (v_email = v_official_email);

  IF NOT p_allow_custom_email AND NOT v_is_official THEN
    RAISE EXCEPTION 'OFFICIAL_ROOT_EMAIL_REQUIRED' USING ERRCODE = '42501';
  END IF;

  IF EXISTS (SELECT 1 FROM public.users u WHERE LOWER(u.email) = v_email) THEN
    RAISE EXCEPTION 'EMAIL_EXISTS' USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.organizations (
    id, name, slug, domain, country_code, currency, timezone,
    admin_name, admin_email, subscription_plan, subscription_status,
    seat_limit, monthly_price_estimate
  ) VALUES (
    v_org_id, v_org_name, v_org_id, 'platform', 'IL', 'USD', 'Asia/Jerusalem',
    v_name, v_email, 'FOCUS Enterprise', 'active', 350, 0
  )
  ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    admin_name = EXCLUDED.admin_name,
    admin_email = EXCLUDED.admin_email,
    updated_at = v_now;

  INSERT INTO public.users (
    id, organization_id, email, display_name, role, domain, status,
    password_hash, must_set_password, is_root_super_admin, identification_code,
    email_verified, email_verified_at, created_at, updated_at
  ) VALUES (
    v_user_id, v_org_id, v_email, v_name, 'platform:platform_admin', 'platform', 'active',
    v_pw_hash, FALSE, TRUE,
    CASE WHEN v_is_official THEN COALESCE(NULLIF(BTRIM(p_identification_code), ''), 'ioni2010') ELSE NULL END,
    TRUE, v_now, v_now, v_now
  );

  UPDATE public.platform_settings ps
  SET root_super_admin_user_id = v_user_id,
      official_root_owner_email = CASE WHEN p_allow_custom_email THEN v_email ELSE ps.official_root_owner_email END,
      updated_at = v_now
  WHERE ps.id = 1;

  PERFORM public._auth_insert_session_internal(
    v_sess_hash,
    v_user_id,
    v_org_id,
    'platform',
    'platform:platform_admin',
    FALSE,
    p_expires_at,
    p_expires_at
  );

  PERFORM public._audit_append_internal(
    NULL,
    v_org_id,
    'platform',
    v_user_id,
    v_email,
    'platform:platform_admin',
    'AUTH_ROOT_BOOTSTRAP',
    v_user_id,
    'Initialized Root Super Admin account ' || v_email,
    'platform',
    NULL
  );

  RETURN QUERY SELECT v_user_id, v_org_id, v_email, 'platform:platform_admin'::TEXT;
END;
$$;

-- 4.5 Login Pre-Auth Snapshot & Complete Login / Failure Tracking
CREATE OR REPLACE FUNCTION public.auth_begin_login_verification_v2(p_email TEXT)
RETURNS TABLE (
  challenge_nonce TEXT,
  user_id TEXT,
  organization_id TEXT,
  email TEXT,
  display_name TEXT,
  role TEXT,
  domain TEXT,
  status TEXT,
  must_set_password BOOLEAN,
  is_root_super_admin BOOLEAN,
  identification_code TEXT,
  email_verified BOOLEAN,
  password_hash TEXT,
  mfa_enabled BOOLEAN,
  mfa_secret_encrypted TEXT,
  mfa_pending_secret_encrypted TEXT,
  mfa_backup_code_hashes JSONB,
  mfa_last_used_step BIGINT,
  login_attempts INTEGER,
  login_locked_until TIMESTAMPTZ,
  focus_coins INTEGER,
  lifetime_coins INTEGER,
  streak_days INTEGER,
  structure_ids JSONB,
  structure_id TEXT,
  custom_permissions JSONB,
  admin_permissions JSONB,
  preferences JSONB,
  phone_number TEXT,
  today_focused_minutes INTEGER,
  weekly_focused_minutes INTEGER,
  monthly_focused_minutes INTEGER,
  xp_points INTEGER,
  level INTEGER,
  loyalty_tier TEXT,
  parental_consent_confirmed BOOLEAN,
  last_gps_verification JSONB,
  org_name TEXT,
  org_domain TEXT,
  org_subscription_status TEXT,
  org_access_blocked BOOLEAN,
  require_email_verification BOOLEAN,
  mfa_policy TEXT,
  session_ttl_days INTEGER,
  has_login_mint_key BOOLEAN
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_email TEXT := LOWER(BTRIM(COALESCE(p_email, '')));
  v_ps public.platform_settings%ROWTYPE;
  v_u public.users%ROWTYPE;
  v_o public.organizations%ROWTYPE;
  v_nonce TEXT;
  v_has_mint BOOLEAN := FALSE;
BEGIN
  IF length(v_email) < 5 OR position('@' IN v_email) = 0 THEN
    RETURN;
  END IF;

  SELECT * INTO v_ps FROM public.platform_settings ps WHERE ps.id = 1;

  SELECT u.*
  INTO v_u
  FROM public.users u
  WHERE LOWER(u.email) = v_email
    AND u.archived_at IS NULL
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT o.*
  INTO v_o
  FROM public.organizations o
  WHERE o.id = v_u.organization_id
    AND o.archived_at IS NULL
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  DELETE FROM public._db_login_challenges lc WHERE lc.expires_at <= NOW();
  v_nonce := encode(public.gen_random_bytes(16), 'hex');

  INSERT INTO public._db_login_challenges (
    nonce, user_id, organization_id, role, expires_at
  ) VALUES (
    v_nonce, v_u.id, v_u.organization_id, v_u.role, NOW() + INTERVAL '60 seconds'
  );

  SELECT EXISTS (
    SELECT 1 FROM public._db_context_keys k
    WHERE k.purpose = 'login_mint' AND k.status IN ('active', 'retiring')
  ) INTO v_has_mint;

  RETURN QUERY SELECT
    v_nonce,
    v_u.id,
    v_u.organization_id,
    v_u.email,
    v_u.display_name,
    v_u.role,
    v_u.domain,
    v_u.status,
    v_u.must_set_password,
    v_u.is_root_super_admin,
    v_u.identification_code,
    v_u.email_verified,
    v_u.password_hash,
    v_u.mfa_enabled,
    v_u.mfa_secret_encrypted,
    v_u.mfa_pending_secret_encrypted,
    v_u.mfa_backup_code_hashes,
    v_u.mfa_last_used_step,
    v_u.login_attempts,
    v_u.login_locked_until,
    v_u.focus_coins,
    v_u.lifetime_coins,
    v_u.streak_days,
    v_u.structure_ids,
    v_u.structure_id,
    v_u.custom_permissions,
    v_u.admin_permissions,
    v_u.preferences,
    v_u.phone_number,
    v_u.today_focused_minutes,
    v_u.weekly_focused_minutes,
    v_u.monthly_focused_minutes,
    v_u.xp_points,
    v_u.level,
    v_u.loyalty_tier,
    v_u.parental_consent_confirmed,
    v_u.last_gps_verification,
    v_o.name,
    v_o.domain,
    v_o.subscription_status,
    v_o.access_blocked,
    COALESCE(v_ps.require_email_verification, FALSE),
    COALESCE(v_ps.mfa_policy, 'required_for_admins'),
    COALESCE(v_ps.session_ttl_days, 7),
    v_has_mint;
END;
$$;

CREATE OR REPLACE FUNCTION public.auth_record_login_failure(
  p_email TEXT,
  p_max_attempts INTEGER DEFAULT 5,
  p_lock_minutes INTEGER DEFAULT 15
)
RETURNS TABLE (
  out_attempts INTEGER,
  out_locked_until TIMESTAMPTZ
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_email TEXT := LOWER(BTRIM(COALESCE(p_email, '')));
  v_u public.users%ROWTYPE;
  v_next INTEGER;
  v_lock TIMESTAMPTZ;
  v_now TIMESTAMPTZ := clock_timestamp();
BEGIN
  SELECT * INTO v_u
  FROM public.users u
  WHERE LOWER(u.email) = v_email
    AND u.archived_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 0, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  v_next := COALESCE(v_u.login_attempts, 0) + 1;
  IF v_next >= GREATEST(COALESCE(p_max_attempts, 5), 1) THEN
    v_lock := v_now + make_interval(mins => GREATEST(COALESCE(p_lock_minutes, 15), 1));
  ELSE
    v_lock := NULL;
  END IF;

  UPDATE public.users u
  SET login_attempts = v_next,
      login_locked_until = COALESCE(v_lock, u.login_locked_until),
      updated_at = v_now
  WHERE u.id = v_u.id;

  IF v_lock IS NOT NULL THEN
    PERFORM public._audit_append_internal(
      NULL,
      v_u.organization_id,
      v_u.domain,
      v_u.id,
      v_u.email,
      v_u.role,
      'AUTH_LOGIN_LOCKED',
      v_u.id,
      format('Account temporarily locked for %s minutes after %s invalid password attempts', GREATEST(COALESCE(p_lock_minutes, 15), 1), v_next),
      'security',
      NULL
    );
  END IF;

  RETURN QUERY SELECT v_next, COALESCE(v_lock, v_u.login_locked_until);
END;
$$;

CREATE OR REPLACE FUNCTION public.auth_complete_login_session(
  p_challenge_nonce TEXT,
  p_user_id TEXT,
  p_session_hash TEXT,
  p_mint_mac TEXT DEFAULT NULL,
  p_remember_me BOOLEAN DEFAULT FALSE,
  p_expires_at TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '7 days'),
  p_absolute_expires_at TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '30 days'),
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
  v_nonce TEXT := LOWER(BTRIM(COALESCE(p_challenge_nonce, '')));
  v_hash TEXT := LOWER(BTRIM(COALESCE(p_session_hash, '')));
  v_mac TEXT := LOWER(BTRIM(COALESCE(p_mint_mac, '')));
  v_challenge public._db_login_challenges%ROWTYPE;
  v_user public.users%ROWTYPE;
  v_has_mint_key BOOLEAN := FALSE;
  v_key RECORD;
  v_payload TEXT;
  v_expected_mac TEXT;
  v_valid_mac BOOLEAN := FALSE;
  v_sess_row TEXT;
  v_remaining INTEGER;
  v_now TIMESTAMPTZ := clock_timestamp();
BEGIN
  IF v_nonce !~ '^[0-9a-f]{32}$' OR v_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'INVALID_LOGIN_MINT_INPUT' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public._db_login_challenges c
  WHERE c.nonce = v_nonce
    AND c.expires_at > NOW()
  RETURNING * INTO v_challenge;

  IF NOT FOUND OR v_challenge.user_id <> p_user_id THEN
    RAISE EXCEPTION 'INVALID_OR_EXPIRED_LOGIN_CHALLENGE' USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_user
  FROM public.users u
  WHERE u.id = v_challenge.user_id
    AND u.organization_id = v_challenge.organization_id
    AND u.status = 'active'
    AND u.archived_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACCOUNT_INACTIVE_OR_MISSING' USING ERRCODE = '42501';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public._db_context_keys k
    WHERE k.purpose = 'login_mint'
      AND k.status IN ('active', 'retiring')
  ) INTO v_has_mint_key;

  -- If login_mint key is configured in PostgreSQL, enforce strict HMAC verification identical to auth_create_login_session
  IF v_has_mint_key THEN
    IF v_mac !~ '^[0-9a-f]{64}$' THEN
      RAISE EXCEPTION 'INVALID_LOGIN_MINT_SIGNATURE' USING ERRCODE = '42501';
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
      SELECT k.secret
      FROM public._db_context_keys k
      WHERE k.purpose = 'login_mint'
        AND k.status IN ('active', 'retiring')
    LOOP
      v_expected_mac := encode(public.hmac(convert_to(v_payload, 'UTF8'), v_key.secret, 'sha256'), 'hex');
      IF public.digest(convert_to(v_expected_mac, 'UTF8'), 'sha256') = public.digest(convert_to(v_mac, 'UTF8'), 'sha256') THEN
        v_valid_mac := TRUE;
        EXIT;
      END IF;
    END LOOP;
    IF NOT v_valid_mac THEN
      RAISE EXCEPTION 'INVALID_LOGIN_MINT_SIGNATURE' USING ERRCODE = '42501';
    END IF;
  END IF;

  UPDATE public.users u
  SET login_attempts = 0,
      login_locked_until = NULL,
      last_login_at = v_now,
      mfa_last_used_step = COALESCE(p_matched_totp_step, u.mfa_last_used_step),
      updated_at = v_now
  WHERE u.id = v_user.id;

  IF NULLIF(BTRIM(COALESCE(p_consumed_backup_hash, '')), '') IS NOT NULL THEN
    UPDATE public.users u
    SET mfa_backup_code_hashes = COALESCE((
          SELECT jsonb_agg(elem)
          FROM jsonb_array_elements_text(u.mfa_backup_code_hashes) AS elem
          WHERE elem <> p_consumed_backup_hash
        ), '[]'::jsonb),
        updated_at = v_now
    WHERE u.id = v_user.id
    RETURNING jsonb_array_length(mfa_backup_code_hashes) INTO v_remaining;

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

  v_sess_row := public._auth_insert_session_internal(
    v_hash,
    v_user.id,
    v_user.organization_id,
    v_user.domain,
    v_user.role,
    COALESCE(p_remember_me, FALSE),
    p_expires_at,
    p_absolute_expires_at
  );

  RETURN QUERY SELECT v_sess_row, v_user.id, v_user.organization_id, v_user.role;
END;
$$;

-- 4.6 Authenticated Session Renewal / Step-Up Verification / Own Password & MFA
CREATE OR REPLACE FUNCTION public.auth_renew_or_step_up_session(
  p_raw_session_token TEXT,
  p_new_expires_at TIMESTAMPTZ DEFAULT NULL,
  p_step_up_until TIMESTAMPTZ DEFAULT NULL
)
RETURNS TABLE (
  out_expires_at TIMESTAMPTZ,
  out_step_up_verified_until TIMESTAMPTZ
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_claim RECORD;
  v_raw TEXT := NULLIF(BTRIM(COALESCE(p_raw_session_token, '')), '');
  v_hash TEXT;
  v_sess public.user_sessions%ROWTYPE;
  v_now TIMESTAMPTZ := clock_timestamp();
BEGIN
  SELECT * INTO v_claim FROM public._app_verified_claim() LIMIT 1;
  IF NOT FOUND OR v_claim.user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATED_CONTEXT_REQUIRED' USING ERRCODE = '42501';
  END IF;

  IF v_raw IS NULL THEN
    RAISE EXCEPTION 'INVALID_SESSION_TOKEN' USING ERRCODE = '42501';
  END IF;

  v_hash := encode(public.digest(convert_to(v_raw, 'UTF8'), 'sha256'), 'hex');

  SELECT * INTO v_sess
  FROM public.user_sessions s
  WHERE s.session_hash = v_hash
    AND s.user_id = v_claim.user_id
    AND s.organization_id = v_claim.organization_id
    AND s.revoked_at IS NULL
    AND s.expires_at > v_now
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'SESSION_NOT_FOUND' USING ERRCODE = '42501';
  END IF;

  UPDATE public.user_sessions s
  SET expires_at = CASE
        WHEN p_new_expires_at IS NOT NULL THEN LEAST(p_new_expires_at, COALESCE(s.absolute_expires_at, p_new_expires_at))
        ELSE s.expires_at
      END,
      renewed_at = CASE WHEN p_new_expires_at IS NOT NULL THEN v_now ELSE s.renewed_at END,
      step_up_verified_until = COALESCE(p_step_up_until, s.step_up_verified_until),
      last_seen_at = v_now
  WHERE s.id = v_sess.id
  RETURNING s.expires_at, s.step_up_verified_until INTO v_sess.expires_at, v_sess.step_up_verified_until;

  RETURN QUERY SELECT v_sess.expires_at, v_sess.step_up_verified_until;
END;
$$;

CREATE OR REPLACE FUNCTION public.auth_change_own_password(
  p_new_password_hash TEXT,
  p_keep_session_token TEXT DEFAULT NULL
)
RETURNS INTEGER
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_claim RECORD;
  v_user public.users%ROWTYPE;
  v_pw_hash TEXT := NULLIF(BTRIM(COALESCE(p_new_password_hash, '')), '');
  v_keep_hash TEXT;
  v_revoked INTEGER := 0;
  v_now TIMESTAMPTZ := clock_timestamp();
BEGIN
  SELECT * INTO v_claim FROM public._app_verified_claim() LIMIT 1;
  IF NOT FOUND OR v_claim.user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATED_CONTEXT_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF v_pw_hash IS NULL THEN
    RAISE EXCEPTION 'INVALID_PASSWORD_HASH' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_user
  FROM public.users u
  WHERE u.id = v_claim.user_id
    AND u.organization_id = v_claim.organization_id
    AND u.status = 'active'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACTOR_NOT_FOUND' USING ERRCODE = '42501';
  END IF;

  UPDATE public.users u
  SET password_hash = v_pw_hash,
      must_set_password = FALSE,
      updated_at = v_now
  WHERE u.id = v_user.id;

  IF NULLIF(BTRIM(COALESCE(p_keep_session_token, '')), '') IS NOT NULL THEN
    v_keep_hash := encode(public.digest(convert_to(BTRIM(p_keep_session_token), 'UTF8'), 'sha256'), 'hex');
  END IF;

  UPDATE public.user_sessions s
  SET revoked_at = v_now,
      revocation_reason = 'password_changed'
  WHERE s.user_id = v_user.id
    AND s.organization_id = v_user.organization_id
    AND s.revoked_at IS NULL
    AND (v_keep_hash IS NULL OR s.session_hash <> v_keep_hash);

  GET DIAGNOSTICS v_revoked = ROW_COUNT;

  PERFORM public._audit_append_internal(
    NULL,
    v_user.organization_id,
    v_user.domain,
    v_user.id,
    v_user.email,
    v_user.role,
    'AUTH_PASSWORD_CHANGED',
    v_user.id,
    format('Updated account password (revoked %s prior sessions)', v_revoked),
    'security',
    NULL
  );

  RETURN v_revoked;
END;
$$;

CREATE OR REPLACE FUNCTION public.auth_update_own_mfa(
  p_mode TEXT,
  p_pending_secret_encrypted TEXT DEFAULT NULL,
  p_secret_encrypted TEXT DEFAULT NULL,
  p_backup_code_hashes JSONB DEFAULT NULL,
  p_last_used_step BIGINT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_claim RECORD;
  v_user public.users%ROWTYPE;
  v_mode TEXT := LOWER(BTRIM(COALESCE(p_mode, '')));
  v_now TIMESTAMPTZ := clock_timestamp();
BEGIN
  SELECT * INTO v_claim FROM public._app_verified_claim() LIMIT 1;
  IF NOT FOUND OR v_claim.user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATED_CONTEXT_REQUIRED' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_user
  FROM public.users u
  WHERE u.id = v_claim.user_id
    AND u.organization_id = v_claim.organization_id
    AND u.status = 'active'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACTOR_NOT_FOUND' USING ERRCODE = '42501';
  END IF;

  IF v_mode = 'initiate' THEN
    UPDATE public.users u
    SET mfa_pending_secret_encrypted = p_pending_secret_encrypted,
        updated_at = v_now
    WHERE u.id = v_user.id;

    PERFORM public._audit_append_internal(
      NULL, v_user.organization_id, v_user.domain, v_user.id, v_user.email, v_user.role,
      'AUTH_MFA_SETUP_INITIATED', v_user.id, 'Initiated TOTP MFA setup', 'security', NULL
    );
  ELSIF v_mode = 'enable' THEN
    UPDATE public.users u
    SET mfa_enabled = TRUE,
        mfa_secret_encrypted = COALESCE(p_secret_encrypted, u.mfa_pending_secret_encrypted),
        mfa_pending_secret_encrypted = NULL,
        mfa_backup_code_hashes = COALESCE(p_backup_code_hashes, '[]'::jsonb),
        mfa_last_used_step = p_last_used_step,
        mfa_enrolled_at = v_now,
        updated_at = v_now
    WHERE u.id = v_user.id;

    PERFORM public._audit_append_internal(
      NULL, v_user.organization_id, v_user.domain, v_user.id, v_user.email, v_user.role,
      'AUTH_MFA_ENABLED', v_user.id, 'Enabled TOTP MFA with backup recovery codes', 'security', NULL
    );
  ELSIF v_mode = 'disable' THEN
    UPDATE public.users u
    SET mfa_enabled = FALSE,
        mfa_secret_encrypted = NULL,
        mfa_pending_secret_encrypted = NULL,
        mfa_backup_code_hashes = '[]'::jsonb,
        mfa_last_used_step = NULL,
        mfa_enrolled_at = NULL,
        updated_at = v_now
    WHERE u.id = v_user.id;

    PERFORM public._audit_append_internal(
      NULL, v_user.organization_id, v_user.domain, v_user.id, v_user.email, v_user.role,
      'AUTH_MFA_DISABLED', v_user.id, 'Disabled TOTP MFA on account', 'security', NULL
    );
  ELSE
    RAISE EXCEPTION 'INVALID_MFA_MODE' USING ERRCODE = '22023';
  END IF;

  RETURN TRUE;
END;
$$;

-- 4.7 Atomic Self-Serve Business Registration / Trial / Invite + Member Signup
CREATE OR REPLACE FUNCTION public.auth_register_business_owner_atomic(
  p_org_id TEXT,
  p_org_name TEXT,
  p_domain TEXT,
  p_country_code TEXT,
  p_currency TEXT,
  p_timezone TEXT,
  p_owner_user_id TEXT,
  p_owner_name TEXT,
  p_owner_email TEXT,
  p_owner_phone TEXT DEFAULT NULL,
  p_password_hash TEXT DEFAULT '',
  p_is_trial BOOLEAN DEFAULT FALSE,
  p_plan_tier TEXT DEFAULT 'growth',
  p_billing_cycle TEXT DEFAULT 'monthly',
  p_seat_limit INTEGER DEFAULT NULL,
  p_session_hash TEXT DEFAULT '',
  p_session_expires_at TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '7 days'),
  p_email_verified BOOLEAN DEFAULT TRUE,
  p_verification_id TEXT DEFAULT NULL,
  p_verification_token_hash TEXT DEFAULT NULL,
  p_verification_expires_at TIMESTAMPTZ DEFAULT NULL,
  p_business_invite_secret_hash TEXT DEFAULT NULL,
  p_invite_redemption_id TEXT DEFAULT NULL,
  p_payment_provider TEXT DEFAULT NULL,
  p_provider_tx_id TEXT DEFAULT NULL
)
RETURNS TABLE (
  out_organization_id TEXT,
  out_user_id TEXT,
  out_subscription_id TEXT,
  out_role TEXT
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_email TEXT := LOWER(BTRIM(COALESCE(p_owner_email, '')));
  v_org_id TEXT := NULLIF(BTRIM(COALESCE(p_org_id, '')), '');
  v_org_name TEXT := NULLIF(BTRIM(COALESCE(p_org_name, '')), '');
  v_user_id TEXT := NULLIF(BTRIM(COALESCE(p_owner_user_id, '')), '');
  v_owner_name TEXT := NULLIF(BTRIM(COALESCE(p_owner_name, '')), '');
  v_domain TEXT := CASE WHEN p_domain IN ('school', 'work') THEN p_domain ELSE 'work' END;
  v_role TEXT := CASE WHEN p_domain = 'school' THEN 'school:admin' ELSE 'work:owner' END;
  v_pw_hash TEXT := NULLIF(BTRIM(COALESCE(p_password_hash, '')), '');
  v_sess_hash TEXT := LOWER(BTRIM(COALESCE(p_session_hash, '')));
  v_ps public.platform_settings%ROWTYPE;
  v_plan public.platform_plans%ROWTYPE;
  v_tier TEXT := LOWER(BTRIM(COALESCE(p_plan_tier, 'growth')));
  v_cycle TEXT := CASE WHEN p_billing_cycle IN ('monthly','quarterly','annual') THEN p_billing_cycle ELSE 'monthly' END;
  v_seats INTEGER;
  v_monthly_usd NUMERIC(12, 2);
  v_contract_usd NUMERIC(12, 2);
  v_sub_id TEXT;
  v_ctr_id TEXT;
  v_hist_id TEXT;
  v_inv_org_id TEXT := NULL;
  v_inv_plan_tier TEXT := NULL;
  v_inv_seat_limit INTEGER := NULL;
  v_existing_org public.organizations%ROWTYPE;
  v_existing_sub public.subscriptions%ROWTYPE;
  v_now TIMESTAMPTZ := clock_timestamp();
  v_end TIMESTAMPTZ;
  v_sub_status TEXT;
  v_pay_status TEXT;
BEGIN
  IF length(v_email) < 5 OR position('@' IN v_email) = 0 OR v_org_id IS NULL OR v_org_name IS NULL
     OR v_user_id IS NULL OR v_owner_name IS NULL OR v_pw_hash IS NULL OR v_sess_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'INVALID_BUSINESS_REGISTRATION_INPUT' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_ps FROM public.platform_settings ps WHERE ps.id = 1;
  IF LOWER(BTRIM(COALESCE(v_ps.official_root_owner_email, 'noamiosefi@gmail.com'))) = v_email THEN
    RAISE EXCEPTION 'RESERVED_ROOT_OWNER_EMAIL' USING ERRCODE = '42501';
  END IF;

  IF EXISTS (SELECT 1 FROM public.users u WHERE LOWER(u.email) = v_email) THEN
    RAISE EXCEPTION 'EMAIL_EXISTS' USING ERRCODE = '23505';
  END IF;

  IF NULLIF(BTRIM(COALESCE(p_business_invite_secret_hash, '')), '') IS NOT NULL THEN
    SELECT c.target_organization_id, c.plan_tier, c.seat_limit
    INTO v_inv_org_id, v_inv_plan_tier, v_inv_seat_limit
    FROM public.onboarding_claim_business_invite(
      p_business_invite_secret_hash, v_email, NULL
    ) AS c;
    IF v_inv_org_id IS NOT NULL THEN
      v_org_id := v_inv_org_id;
    END IF;
    IF v_inv_plan_tier IS NOT NULL THEN
      v_tier := LOWER(BTRIM(v_inv_plan_tier));
    END IF;
  END IF;

  IF p_is_trial THEN
    v_tier := LOWER(BTRIM(COALESCE(v_ps.trial_default_plan_tier, 'growth')));
  END IF;

  SELECT * INTO v_plan FROM public.platform_plans pl WHERE pl.tier = v_tier;
  IF NOT FOUND THEN
    SELECT * INTO v_plan FROM public.platform_plans pl WHERE pl.tier = 'growth';
  END IF;

  IF p_is_trial THEN
    v_seats := GREATEST(COALESCE(v_ps.trial_seat_limit, v_plan.included_seats, 25), 1);
    v_end := v_now + make_interval(days => GREATEST(COALESCE(v_ps.default_trial_days, 14), 1));
    v_sub_status := 'trialing';
    v_pay_status := 'trial';
    v_monthly_usd := COALESCE(v_plan.monthly_price_usd, 449.00);
    v_contract_usd := 0;
  ELSE
    v_seats := GREATEST(
      COALESCE(
        v_inv_seat_limit,
        p_seat_limit,
        v_plan.included_seats,
        100
      ),
      1
    );
    v_end := CASE
      WHEN v_cycle = 'annual' THEN v_now + INTERVAL '365 days'
      WHEN v_cycle = 'quarterly' THEN v_now + INTERVAL '90 days'
      ELSE v_now + INTERVAL '30 days'
    END;
    v_sub_status := 'active';
    v_pay_status := CASE WHEN p_business_invite_secret_hash IS NOT NULL THEN 'paid' ELSE 'paid' END;
    v_monthly_usd := COALESCE(v_plan.monthly_price_usd, 449.00)
      + GREATEST(v_seats - COALESCE(v_plan.included_seats, v_seats), 0) * COALESCE(v_plan.per_extra_seat_usd, 0);
    v_contract_usd := CASE
      WHEN v_cycle = 'annual' THEN COALESCE(v_plan.annual_price_usd, ROUND(v_monthly_usd * 12 * 0.90, 2))
      WHEN v_cycle = 'quarterly' THEN ROUND(v_monthly_usd * 3, 2)
      ELSE v_monthly_usd
    END;
  END IF;

  SELECT * INTO v_existing_org FROM public.organizations o WHERE o.id = v_org_id FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO public.organizations (
      id, name, slug, domain, country_code, currency, timezone,
      admin_name, admin_email, contact_phone,
      subscription_plan, subscription_status, seat_limit, monthly_price_estimate,
      access_blocked, created_at, updated_at
    ) VALUES (
      v_org_id, v_org_name, v_org_id, v_domain,
      COALESCE(NULLIF(BTRIM(p_country_code), ''), 'IL'),
      COALESCE(NULLIF(BTRIM(p_currency), ''), 'USD'),
      COALESCE(NULLIF(BTRIM(p_timezone), ''), 'Asia/Jerusalem'),
      v_owner_name, v_email, NULLIF(BTRIM(p_owner_phone), ''),
      COALESCE(v_plan.name, 'FOCUS Growth'), v_sub_status, v_seats, v_monthly_usd,
      FALSE, v_now, v_now
    );
  ELSE
    UPDATE public.organizations o
    SET admin_name = COALESCE(o.admin_name, v_owner_name),
        admin_email = COALESCE(o.admin_email, v_email),
        contact_phone = COALESCE(o.contact_phone, NULLIF(BTRIM(p_owner_phone), '')),
        updated_at = v_now
    WHERE o.id = v_org_id;
  END IF;

  INSERT INTO public.users (
    id, organization_id, email, display_name, role, domain, status,
    password_hash, must_set_password, is_root_super_admin,
    email_verified, email_verified_at, phone_number,
    created_at, updated_at
  ) VALUES (
    v_user_id, v_org_id, v_email, v_owner_name, v_role, v_domain, 'active',
    v_pw_hash, FALSE, FALSE,
    COALESCE(p_email_verified, TRUE),
    CASE WHEN COALESCE(p_email_verified, TRUE) THEN v_now ELSE NULL END,
    NULLIF(BTRIM(p_owner_phone), ''),
    v_now, v_now
  );

  SELECT * INTO v_existing_sub FROM public.subscriptions s WHERE s.organization_id = v_org_id FOR UPDATE;
  IF NOT FOUND THEN
    v_sub_id := 'sub-' || encode(public.gen_random_bytes(6), 'hex');
    INSERT INTO public.subscriptions (
      id, organization_id, organization_name, domain, admin_user_id, admin_name,
      contact_email, contact_phone, plan_tier, plan_name, status, payment_status,
      billing_cycle, seat_limit, included_seats, additional_purchased_seats,
      monthly_price_usd, contract_price_usd, currency, outstanding_balance_usd,
      is_trial, auto_renew, access_blocked, payment_provider,
      start_date, end_date, next_billing_date, trial_started_at, trial_ends_at,
      original_start_date, created_at, updated_at
    ) VALUES (
      v_sub_id, v_org_id, v_org_name, v_domain, v_user_id, v_owner_name,
      v_email, NULLIF(BTRIM(p_owner_phone), ''), v_plan.tier, v_plan.name, v_sub_status, v_pay_status,
      v_cycle, v_seats, COALESCE(v_plan.included_seats, v_seats),
      GREATEST(v_seats - COALESCE(v_plan.included_seats, v_seats), 0),
      v_monthly_usd, v_contract_usd, COALESCE(NULLIF(BTRIM(p_currency), ''), 'USD'), 0,
      p_is_trial, TRUE, FALSE,
      CASE WHEN p_payment_provider IN ('stripe','paddle','tranzila','manual') THEN p_payment_provider ELSE NULL END,
      v_now, v_end, v_end,
      CASE WHEN p_is_trial THEN v_now ELSE NULL END,
      CASE WHEN p_is_trial THEN v_end ELSE NULL END,
      v_now, v_now, v_now
    );

    v_ctr_id := 'ctr-' || encode(public.gen_random_bytes(6), 'hex');
    INSERT INTO public.subscription_contracts (
      id, subscription_id, organization_id, version, plan_name, billing_cycle,
      price_monthly_usd, contract_total_usd, seat_limit, start_date, end_date,
      auto_renew, manual_renewal_required, grace_period_days, status,
      terms_summary, created_by_id, created_by_name, created_at
    ) VALUES (
      v_ctr_id, v_sub_id, v_org_id, 1, v_plan.name, v_cycle,
      v_monthly_usd, v_contract_usd, v_seats, v_now, v_end,
      TRUE, FALSE, 7, 'active',
      CASE WHEN p_is_trial THEN '14-day self-serve trial agreement' ELSE 'Self-serve business subscription agreement' END,
      v_user_id, v_owner_name, v_now
    );

    v_hist_id := 'shist-' || encode(public.gen_random_bytes(6), 'hex');
    INSERT INTO public.subscription_history (
      id, subscription_id, organization_id, organization_name, action,
      actor_id, actor_name, actor_role, reason, new_values, created_at
    ) VALUES (
      v_hist_id, v_sub_id, v_org_id, v_org_name,
      CASE WHEN p_is_trial THEN 'trial_started' ELSE 'created' END,
      v_user_id, v_owner_name, v_role,
      CASE WHEN p_is_trial THEN 'Business free trial started' ELSE 'Business subscription created' END,
      jsonb_build_object('planTier', v_plan.tier, 'seatLimit', v_seats, 'status', v_sub_status),
      v_now
    );
  ELSE
    v_sub_id := v_existing_sub.id;
  END IF;

  IF v_domain = 'work' THEN
    INSERT INTO public.bonus_settings (
      organization_id, updated_by_id, updated_by_name, updated_at
    ) VALUES (v_org_id, v_user_id, v_owner_name, v_now)
    ON CONFLICT (organization_id) DO NOTHING;
  END IF;

  IF p_verification_id IS NOT NULL AND p_verification_token_hash IS NOT NULL AND p_verification_expires_at IS NOT NULL THEN
    INSERT INTO public.email_verifications (
      id, user_id, organization_id, email, token_hash, used, created_at, expires_at
    ) VALUES (
      p_verification_id, v_user_id, v_org_id, v_email, LOWER(BTRIM(p_verification_token_hash)), FALSE, v_now, p_verification_expires_at
    );
  END IF;

  IF p_business_invite_secret_hash IS NOT NULL AND p_invite_redemption_id IS NOT NULL THEN
    PERFORM * FROM public.onboarding_record_business_invite_redemption(
      p_business_invite_secret_hash,
      p_invite_redemption_id,
      v_org_id,
      v_org_name,
      v_user_id,
      v_owner_name,
      v_email,
      v_sess_hash,
      p_session_expires_at
    );
  ELSE
    PERFORM public._auth_insert_session_internal(
      v_sess_hash, v_user_id, v_org_id, v_domain, v_role,
      FALSE, p_session_expires_at, p_session_expires_at
    );

    PERFORM public._audit_append_internal(
      NULL,
      v_org_id,
      v_domain,
      v_user_id,
      v_email,
      v_role,
      CASE WHEN p_is_trial THEN 'BUSINESS_TRIAL_STARTED' ELSE 'BUSINESS_OWNER_REGISTERED' END,
      v_org_id,
      format('Registered %s (%s) on %s', v_org_name, v_email, v_plan.name),
      'organization',
      NULL
    );
  END IF;

  RETURN QUERY SELECT v_org_id, v_user_id, v_sub_id, v_role;
END;
$$;

CREATE OR REPLACE FUNCTION public.auth_register_member_atomic(
  p_organization_id TEXT,
  p_user_id TEXT,
  p_email TEXT,
  p_display_name TEXT,
  p_role TEXT,
  p_password_hash TEXT,
  p_session_hash TEXT,
  p_expires_at TIMESTAMPTZ,
  p_welcome_coins INTEGER DEFAULT 0,
  p_email_verified BOOLEAN DEFAULT TRUE,
  p_verification_id TEXT DEFAULT NULL,
  p_verification_token_hash TEXT DEFAULT NULL,
  p_verification_expires_at TIMESTAMPTZ DEFAULT NULL
)
RETURNS TABLE (
  out_user_id TEXT,
  out_organization_id TEXT,
  out_domain TEXT,
  out_role TEXT
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_org public.organizations%ROWTYPE;
  v_sub public.subscriptions%ROWTYPE;
  v_ps public.platform_settings%ROWTYPE;
  v_email TEXT := LOWER(BTRIM(COALESCE(p_email, '')));
  v_name TEXT := NULLIF(BTRIM(COALESCE(p_display_name, '')), '');
  v_pw_hash TEXT := NULLIF(BTRIM(COALESCE(p_password_hash, '')), '');
  v_sess_hash TEXT := LOWER(BTRIM(COALESCE(p_session_hash, '')));
  v_limit INTEGER;
  v_active BIGINT;
  v_pending BIGINT;
  v_coins INTEGER := GREATEST(COALESCE(p_welcome_coins, 0), 0);
  v_now TIMESTAMPTZ := clock_timestamp();
BEGIN
  IF length(v_email) < 5 OR position('@' IN v_email) = 0 OR v_name IS NULL OR v_pw_hash IS NULL OR v_sess_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'INVALID_REGISTRATION_INPUT' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_ps FROM public.platform_settings ps WHERE ps.id = 1;
  IF LOWER(BTRIM(COALESCE(v_ps.official_root_owner_email, 'noamiosefi@gmail.com'))) = v_email THEN
    RAISE EXCEPTION 'RESERVED_ROOT_OWNER_EMAIL' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_org
  FROM public.organizations o
  WHERE o.id = p_organization_id
    AND o.archived_at IS NULL
  FOR UPDATE;

  IF NOT FOUND OR v_org.domain = 'platform' THEN
    RAISE EXCEPTION 'ORG_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF COALESCE((v_org.settings->>'allowSelfRegistration')::BOOLEAN, TRUE) = FALSE THEN
    RAISE EXCEPTION 'SELF_REGISTRATION_DISABLED' USING ERRCODE = '42501';
  END IF;

  IF p_role NOT IN ('school:student', 'work:employee', 'work:customer') THEN
    RAISE EXCEPTION 'PRIVILEGE_ESCALATION_BLOCKED' USING ERRCODE = '42501';
  END IF;
  IF (v_org.domain = 'school' AND p_role <> 'school:student')
     OR (v_org.domain = 'work' AND p_role NOT IN ('work:employee', 'work:customer')) THEN
    RAISE EXCEPTION 'CROSS_DOMAIN_ROLE' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_sub FROM public.subscriptions s WHERE s.organization_id = v_org.id FOR UPDATE;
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
  JOIN public.users u ON u.id = i.user_id AND u.organization_id = i.organization_id
  WHERE i.organization_id = v_org.id
    AND i.status = 'pending' AND i.used_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > NOW()
    AND u.status = 'invited';

  IF (v_active + v_pending + 1) > v_limit THEN
    RAISE EXCEPTION 'SEAT_LIMIT_EXCEEDED' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.users (
    id, organization_id, email, display_name, role, domain, status,
    password_hash, must_set_password, is_root_super_admin, email_verified,
    email_verified_at, focus_coins, lifetime_coins, loyalty_tier,
    created_at, updated_at
  ) VALUES (
    p_user_id, v_org.id, v_email, v_name, p_role, v_org.domain, 'active',
    v_pw_hash, FALSE, FALSE, COALESCE(p_email_verified, TRUE),
    CASE WHEN COALESCE(p_email_verified, TRUE) THEN v_now ELSE NULL END,
    v_coins, v_coins,
    CASE WHEN p_role = 'work:customer' THEN 'Silver' ELSE NULL END,
    v_now, v_now
  );

  IF v_coins > 0 THEN
    INSERT INTO public.coin_transactions (
      id, organization_id, user_id, user_name, domain, amount, entry_type,
      tx_type, source, reason, balance_after, created_at
    ) VALUES (
      'ctx-' || encode(public.gen_random_bytes(6), 'hex'),
      v_org.id, p_user_id, v_name, v_org.domain, v_coins, 'credit',
      'welcome_bonus', 'welcome_bonus', 'Welcome FocusCoins bonus', v_coins, v_now
    );
  END IF;

  IF p_verification_id IS NOT NULL AND p_verification_token_hash IS NOT NULL AND p_verification_expires_at IS NOT NULL THEN
    INSERT INTO public.email_verifications (
      id, user_id, organization_id, email, token_hash, used, created_at, expires_at
    ) VALUES (
      p_verification_id, p_user_id, v_org.id, v_email, LOWER(BTRIM(p_verification_token_hash)), FALSE, v_now, p_verification_expires_at
    );
  END IF;

  PERFORM public._auth_insert_session_internal(
    v_sess_hash, p_user_id, v_org.id, v_org.domain, p_role,
    FALSE, p_expires_at, p_expires_at
  );

  PERFORM public._audit_append_internal(
    NULL, v_org.id, v_org.domain, p_user_id, v_email, p_role,
    'USER_REGISTERED', p_user_id, 'Self-registered account under ' || v_org.name, 'user', NULL
  );

  RETURN QUERY SELECT p_user_id, v_org.id, v_org.domain, p_role;
END;
$$;

-- 4.8 Atomic Accept Invitation & Redeem Org Access Code WITH Session Creation
CREATE OR REPLACE FUNCTION public.auth_accept_invitation_with_session(
  p_token_hash TEXT,
  p_new_password_hash TEXT,
  p_session_hash TEXT,
  p_expires_at TIMESTAMPTZ
)
RETURNS TABLE (
  out_user_id TEXT,
  out_organization_id TEXT,
  out_role TEXT,
  out_domain TEXT
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_res RECORD;
  v_dom TEXT;
  v_sess_hash TEXT := LOWER(BTRIM(COALESCE(p_session_hash, '')));
BEGIN
  IF v_sess_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'INVALID_SESSION_HASH' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_res FROM public.auth_accept_invitation_atomic(p_token_hash, p_new_password_hash);

  SELECT u.domain INTO v_dom FROM public.users u WHERE u.id = v_res.user_id;

  PERFORM public._auth_insert_session_internal(
    v_sess_hash,
    v_res.user_id,
    v_res.organization_id,
    COALESCE(v_dom, 'work'),
    v_res.role,
    FALSE,
    p_expires_at,
    p_expires_at
  );

  RETURN QUERY SELECT v_res.user_id, v_res.organization_id, v_res.role, COALESCE(v_dom, 'work');
END;
$$;

CREATE OR REPLACE FUNCTION public.onboarding_redeem_org_access_code_with_session(
  p_code_hash TEXT,
  p_redemption_id TEXT,
  p_user_id TEXT,
  p_email TEXT,
  p_display_name TEXT,
  p_password_hash TEXT,
  p_session_hash TEXT,
  p_expires_at TIMESTAMPTZ,
  p_welcome_coins INTEGER DEFAULT 0
)
RETURNS TABLE (
  out_access_code_id TEXT,
  out_organization_id TEXT,
  out_assigned_role TEXT,
  out_user_id TEXT
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_res RECORD;
  v_sess_hash TEXT := LOWER(BTRIM(COALESCE(p_session_hash, '')));
  v_coins INTEGER := GREATEST(COALESCE(p_welcome_coins, 0), 0);
  v_now TIMESTAMPTZ := clock_timestamp();
BEGIN
  IF v_sess_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'INVALID_SESSION_HASH' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_res FROM public.onboarding_redeem_org_access_code_atomic(
    p_code_hash, p_redemption_id, p_user_id, p_email, p_display_name, p_password_hash
  );

  IF v_coins > 0 THEN
    UPDATE public.users u
    SET focus_coins = u.focus_coins + v_coins,
        lifetime_coins = u.lifetime_coins + v_coins,
        updated_at = v_now
    WHERE u.id = v_res.user_id;

    INSERT INTO public.coin_transactions (
      id, organization_id, user_id, user_name, domain, amount, entry_type,
      tx_type, source, reason, balance_after, created_at
    ) VALUES (
      'ctx-' || encode(public.gen_random_bytes(6), 'hex'),
      v_res.organization_id, v_res.user_id, BTRIM(p_display_name), 'work', v_coins,
      'credit', 'welcome_bonus', 'welcome_bonus', 'Welcome FocusCoins bonus', v_coins, v_now
    );
  END IF;

  UPDATE public.org_access_codes c
  SET joined_users = COALESCE(c.joined_users, '[]'::jsonb) || jsonb_build_array(
        jsonb_build_object(
          'userId', v_res.user_id,
          'email', LOWER(BTRIM(p_email)),
          'displayName', BTRIM(p_display_name),
          'role', v_res.assigned_role,
          'joinedAt', v_now
        )
      )
  WHERE c.id = v_res.access_code_id;

  PERFORM public._auth_insert_session_internal(
    v_sess_hash,
    v_res.user_id,
    v_res.organization_id,
    'work',
    v_res.assigned_role,
    FALSE,
    p_expires_at,
    p_expires_at
  );

  RETURN QUERY SELECT v_res.access_code_id, v_res.organization_id, v_res.assigned_role, v_res.user_id;
END;
$$;

-- 4.9 Platform Owner Governance & Commercial Write RPCs (Strictly app_is_platform_owner)
CREATE OR REPLACE FUNCTION public.platform_update_settings(p_patch JSONB)
RETURNS BOOLEAN
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_claim RECORD;
  v_actor public.users%ROWTYPE;
  v_ps public.platform_settings%ROWTYPE;
  v_now TIMESTAMPTZ := clock_timestamp();
BEGIN
  IF NOT public.app_is_platform_owner() THEN
    RAISE EXCEPTION 'Platform Owner role required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_claim FROM public._app_verified_claim() LIMIT 1;
  SELECT * INTO v_actor FROM public.users u WHERE u.id = v_claim.user_id;
  IF NOT FOUND OR NOT v_actor.is_root_super_admin THEN
    RAISE EXCEPTION 'SECURITY_ROOT_SUPER_ADMIN_ONLY' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_ps FROM public.platform_settings ps WHERE ps.id = 1 FOR UPDATE;

  UPDATE public.platform_settings ps
  SET
    platform_name = COALESCE(NULLIF(BTRIM(p_patch->>'platformName'), ''), ps.platform_name),
    support_email = COALESCE(NULLIF(LOWER(BTRIM(p_patch->>'supportEmail')), ''), ps.support_email),
    allow_additional_super_admins = COALESCE((p_patch->>'allowAdditionalSuperAdmins')::BOOLEAN, ps.allow_additional_super_admins),
    require_step_up_for_sensitive_actions = COALESCE((p_patch->>'requireStepUpForSensitiveActions')::BOOLEAN, ps.require_step_up_for_sensitive_actions),
    default_seat_limit = COALESCE(NULLIF((p_patch->>'defaultSeatLimit')::INTEGER, 0), ps.default_seat_limit),
    session_ttl_days = CASE WHEN p_patch ? 'sessionTtlDays' THEN LEAST(GREATEST((p_patch->>'sessionTtlDays')::INTEGER, 1), 30) ELSE ps.session_ttl_days END,
    trial_enabled = COALESCE((p_patch->>'trialEnabled')::BOOLEAN, ps.trial_enabled),
    default_trial_days = CASE WHEN p_patch ? 'defaultTrialDays' THEN LEAST(GREATEST((p_patch->>'defaultTrialDays')::INTEGER, 1), 90) ELSE ps.default_trial_days END,
    trial_default_plan_tier = COALESCE(NULLIF(LOWER(BTRIM(p_patch->>'trialDefaultPlanTier')), ''), ps.trial_default_plan_tier),
    trial_seat_limit = CASE WHEN p_patch ? 'trialSeatLimit' THEN GREATEST((p_patch->>'trialSeatLimit')::INTEGER, 1) ELSE ps.trial_seat_limit END,
    allow_manager_to_admin_promotion = COALESCE((p_patch->>'allowManagerToAdminPromotion')::BOOLEAN, ps.allow_manager_to_admin_promotion),
    default_language = CASE WHEN (p_patch->>'defaultLanguage') IN ('en','he','ka') THEN p_patch->>'defaultLanguage' ELSE ps.default_language END,
    global_notification_banner = CASE WHEN p_patch ? 'globalNotificationBanner' THEN NULLIF(BTRIM(p_patch->>'globalNotificationBanner'), '') ELSE ps.global_notification_banner END,
    allow_self_serve_signup = COALESCE((p_patch->>'allowSelfServeSignup')::BOOLEAN, ps.allow_self_serve_signup),
    require_email_verification = COALESCE((p_patch->>'requireEmailVerification')::BOOLEAN, ps.require_email_verification),
    mfa_policy = CASE WHEN (p_patch->>'mfaPolicy') IN ('optional','recommended','required_for_admins') THEN p_patch->>'mfaPolicy' ELSE ps.mfa_policy END,
    data_retention_days = CASE WHEN p_patch ? 'dataRetentionDays' THEN GREATEST((p_patch->>'dataRetentionDays')::INTEGER, 30) ELSE ps.data_retention_days END,
    feature_controls = CASE WHEN p_patch ? 'featureControls' THEN COALESCE(ps.feature_controls, '{}'::jsonb) || (p_patch->'featureControls') ELSE ps.feature_controls END,
    updated_at = v_now
  WHERE ps.id = 1;

  PERFORM public._audit_append_internal(
    NULL, v_actor.organization_id, v_actor.domain, v_actor.id, v_actor.email, v_actor.role,
    'PLATFORM_SETTINGS_UPDATED', 'platform-settings', 'Updated global platform configuration settings', 'platform', NULL
  );

  RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.platform_create_organization_atomic(
  p_org_id TEXT,
  p_name TEXT,
  p_domain TEXT,
  p_country_code TEXT,
  p_currency TEXT,
  p_timezone TEXT,
  p_plan_tier TEXT,
  p_subscription_status TEXT,
  p_billing_cycle TEXT,
  p_seat_limit INTEGER,
  p_monthly_price_usd NUMERIC,
  p_admin_name TEXT DEFAULT NULL,
  p_admin_email TEXT DEFAULT NULL,
  p_contact_phone TEXT DEFAULT NULL,
  p_initial_owner_user_id TEXT DEFAULT NULL,
  p_initial_owner_password_hash TEXT DEFAULT NULL
)
RETURNS TABLE (
  out_organization_id TEXT,
  out_subscription_id TEXT
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_claim RECORD;
  v_actor public.users%ROWTYPE;
  v_plan public.platform_plans%ROWTYPE;
  v_tier TEXT := LOWER(BTRIM(COALESCE(p_plan_tier, 'growth')));
  v_cycle TEXT := CASE WHEN p_billing_cycle IN ('monthly','quarterly','annual') THEN p_billing_cycle ELSE 'monthly' END;
  v_status TEXT := CASE WHEN p_subscription_status IN ('active','trialing','past_due','suspended','expired','cancelled','pending_payment','grace_period') THEN p_subscription_status ELSE 'active' END;
  v_sub_id TEXT := 'sub-' || encode(public.gen_random_bytes(6), 'hex');
  v_ctr_id TEXT := 'ctr-' || encode(public.gen_random_bytes(6), 'hex');
  v_hist_id TEXT := 'shist-' || encode(public.gen_random_bytes(6), 'hex');
  v_seats INTEGER;
  v_monthly NUMERIC(12, 2);
  v_contract NUMERIC(12, 2);
  v_now TIMESTAMPTZ := clock_timestamp();
  v_end TIMESTAMPTZ;
  v_owner_email TEXT := NULLIF(LOWER(BTRIM(COALESCE(p_admin_email, ''))), '');
  v_owner_role TEXT := CASE WHEN p_domain = 'school' THEN 'school:admin' ELSE 'work:owner' END;
BEGIN
  IF NOT public.app_is_platform_owner() THEN
    RAISE EXCEPTION 'Platform Owner role required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_claim FROM public._app_verified_claim() LIMIT 1;
  SELECT * INTO v_actor FROM public.users u WHERE u.id = v_claim.user_id;

  SELECT * INTO v_plan FROM public.platform_plans pl WHERE pl.tier = v_tier;
  IF NOT FOUND THEN
    SELECT * INTO v_plan FROM public.platform_plans pl WHERE pl.tier = 'growth';
  END IF;

  v_seats := GREATEST(COALESCE(p_seat_limit, v_plan.included_seats, 50), 1);
  v_monthly := GREATEST(COALESCE(p_monthly_price_usd, v_plan.monthly_price_usd, 0), 0);
  v_contract := CASE
    WHEN v_cycle = 'annual' THEN ROUND(v_monthly * 12 * 0.90, 2)
    WHEN v_cycle = 'quarterly' THEN ROUND(v_monthly * 3, 2)
    ELSE v_monthly
  END;
  v_end := CASE
    WHEN v_status = 'trialing' THEN v_now + INTERVAL '14 days'
    WHEN v_cycle = 'annual' THEN v_now + INTERVAL '365 days'
    WHEN v_cycle = 'quarterly' THEN v_now + INTERVAL '90 days'
    ELSE v_now + INTERVAL '30 days'
  END;

  INSERT INTO public.organizations (
    id, name, slug, domain, country_code, currency, timezone,
    admin_name, admin_email, contact_phone,
    subscription_plan, subscription_status, seat_limit, monthly_price_estimate,
    access_blocked, created_at, updated_at
  ) VALUES (
    p_org_id, BTRIM(p_name), p_org_id,
    CASE WHEN p_domain IN ('school','work') THEN p_domain ELSE 'work' END,
    COALESCE(NULLIF(BTRIM(p_country_code), ''), 'IL'),
    COALESCE(NULLIF(BTRIM(p_currency), ''), 'USD'),
    COALESCE(NULLIF(BTRIM(p_timezone), ''), 'Asia/Jerusalem'),
    NULLIF(BTRIM(p_admin_name), ''), v_owner_email, NULLIF(BTRIM(p_contact_phone), ''),
    v_plan.name, v_status, v_seats, v_monthly,
    v_status IN ('suspended','cancelled','expired'), v_now, v_now
  );

  IF p_initial_owner_user_id IS NOT NULL AND v_owner_email IS NOT NULL AND NULLIF(BTRIM(COALESCE(p_initial_owner_password_hash, '')), '') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM public.users u WHERE LOWER(u.email) = v_owner_email) THEN
      RAISE EXCEPTION 'EMAIL_EXISTS' USING ERRCODE = '23505';
    END IF;
    INSERT INTO public.users (
      id, organization_id, email, display_name, role, domain, status,
      password_hash, must_set_password, is_root_super_admin, email_verified,
      phone_number, created_at, updated_at
    ) VALUES (
      p_initial_owner_user_id, p_org_id, v_owner_email, COALESCE(NULLIF(BTRIM(p_admin_name), ''), v_owner_email),
      v_owner_role, CASE WHEN p_domain = 'school' THEN 'school' ELSE 'work' END, 'active',
      p_initial_owner_password_hash, FALSE, FALSE, TRUE, NULLIF(BTRIM(p_contact_phone), ''), v_now, v_now
    );
  END IF;

  INSERT INTO public.subscriptions (
    id, organization_id, organization_name, domain, admin_user_id, admin_name,
    contact_email, contact_phone, plan_tier, plan_name, status, payment_status,
    billing_cycle, seat_limit, included_seats, additional_purchased_seats,
    monthly_price_usd, contract_price_usd, currency, outstanding_balance_usd,
    is_trial, auto_renew, access_blocked, start_date, end_date, next_billing_date,
    original_start_date, created_at, updated_at
  ) VALUES (
    v_sub_id, p_org_id, BTRIM(p_name), CASE WHEN p_domain IN ('school','work') THEN p_domain ELSE 'work' END,
    p_initial_owner_user_id, NULLIF(BTRIM(p_admin_name), ''), v_owner_email, NULLIF(BTRIM(p_contact_phone), ''),
    v_plan.tier, v_plan.name, v_status,
    CASE WHEN v_status = 'trialing' THEN 'trial' ELSE 'paid' END,
    v_cycle, v_seats, COALESCE(v_plan.included_seats, v_seats),
    GREATEST(v_seats - COALESCE(v_plan.included_seats, v_seats), 0),
    v_monthly, v_contract, COALESCE(NULLIF(BTRIM(p_currency), ''), 'USD'), 0,
    (v_status = 'trialing'), TRUE, v_status IN ('suspended','cancelled','expired'),
    v_now, v_end, v_end, v_now, v_now, v_now
  );

  INSERT INTO public.subscription_contracts (
    id, subscription_id, organization_id, version, plan_name, billing_cycle,
    price_monthly_usd, contract_total_usd, seat_limit, start_date, end_date,
    auto_renew, manual_renewal_required, grace_period_days, status,
    terms_summary, created_by_id, created_by_name, created_at
  ) VALUES (
    v_ctr_id, v_sub_id, p_org_id, 1, v_plan.name, v_cycle,
    v_monthly, v_contract, v_seats, v_now, v_end,
    TRUE, FALSE, 7, 'active', 'Platform-provisioned commercial subscription',
    v_actor.id, v_actor.display_name, v_now
  );

  INSERT INTO public.subscription_history (
    id, subscription_id, organization_id, organization_name, action,
    actor_id, actor_name, actor_role, reason, new_values, created_at
  ) VALUES (
    v_hist_id, v_sub_id, p_org_id, BTRIM(p_name), 'created',
    v_actor.id, v_actor.display_name, v_actor.role, 'Organization created by Platform Owner',
    jsonb_build_object('planTier', v_plan.tier, 'seatLimit', v_seats, 'status', v_status),
    v_now
  );

  IF p_domain = 'work' THEN
    INSERT INTO public.bonus_settings (
      organization_id, updated_by_id, updated_by_name, updated_at
    ) VALUES (p_org_id, v_actor.id, v_actor.display_name, v_now)
    ON CONFLICT (organization_id) DO NOTHING;
  END IF;

  PERFORM public._audit_append_internal(
    NULL, p_org_id, CASE WHEN p_domain = 'school' THEN 'school' ELSE 'work' END,
    v_actor.id, v_actor.email, v_actor.role,
    'PLATFORM_ORG_CREATED', p_org_id,
    format('Provisioned organization %s on %s', BTRIM(p_name), v_plan.name),
    'organization', NULL
  );

  RETURN QUERY SELECT p_org_id, v_sub_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.platform_update_org_commercial_atomic(
  p_organization_id TEXT,
  p_patch JSONB
)
RETURNS BOOLEAN
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_claim RECORD;
  v_actor public.users%ROWTYPE;
  v_org public.organizations%ROWTYPE;
  v_sub public.subscriptions%ROWTYPE;
  v_now TIMESTAMPTZ := clock_timestamp();
BEGIN
  IF NOT public.app_is_platform_owner() THEN
    RAISE EXCEPTION 'Platform Owner role required.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_claim FROM public._app_verified_claim() LIMIT 1;
  SELECT * INTO v_actor FROM public.users u WHERE u.id = v_claim.user_id;

  SELECT * INTO v_org FROM public.organizations o WHERE o.id = p_organization_id AND o.archived_at IS NULL FOR UPDATE;
  IF NOT FOUND OR v_org.domain = 'platform' THEN
    RAISE EXCEPTION 'ORG_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.organizations o
  SET
    name = COALESCE(NULLIF(BTRIM(p_patch->>'name'), ''), o.name),
    country_code = COALESCE(NULLIF(BTRIM(p_patch->>'countryCode'), ''), o.country_code),
    currency = COALESCE(NULLIF(BTRIM(p_patch->>'currency'), ''), o.currency),
    timezone = COALESCE(NULLIF(BTRIM(p_patch->>'timezone'), ''), o.timezone),
    admin_name = CASE WHEN p_patch ? 'adminName' THEN NULLIF(BTRIM(p_patch->>'adminName'), '') ELSE o.admin_name END,
    admin_email = CASE WHEN p_patch ? 'adminEmail' THEN NULLIF(LOWER(BTRIM(p_patch->>'adminEmail')), '') ELSE o.admin_email END,
    contact_phone = CASE WHEN p_patch ? 'contactPhone' THEN NULLIF(BTRIM(p_patch->>'contactPhone'), '') ELSE o.contact_phone END,
    subscription_plan = COALESCE(NULLIF(BTRIM(p_patch->>'subscriptionPlan'), ''), o.subscription_plan),
    subscription_status = CASE WHEN (p_patch->>'subscriptionStatus') IN ('active','trialing','past_due','suspended','expired','cancelled','pending_payment','grace_period') THEN p_patch->>'subscriptionStatus' ELSE o.subscription_status END,
    seat_limit = CASE WHEN p_patch ? 'seatLimit' THEN GREATEST((p_patch->>'seatLimit')::INTEGER, 1) ELSE o.seat_limit END,
    monthly_price_estimate = CASE WHEN p_patch ? 'monthlyPriceEstimate' THEN GREATEST((p_patch->>'monthlyPriceEstimate')::NUMERIC, 0) ELSE o.monthly_price_estimate END,
    access_blocked = CASE WHEN p_patch ? 'accessBlocked' THEN COALESCE((p_patch->>'accessBlocked')::BOOLEAN, o.access_blocked) ELSE o.access_blocked END,
    updated_at = v_now
  WHERE o.id = v_org.id
  RETURNING * INTO v_org;

  SELECT * INTO v_sub FROM public.subscriptions s WHERE s.organization_id = v_org.id FOR UPDATE;
  IF FOUND THEN
    UPDATE public.subscriptions s
    SET
      organization_name = v_org.name,
      plan_name = v_org.subscription_plan,
      status = v_org.subscription_status,
      seat_limit = v_org.seat_limit,
      monthly_price_usd = v_org.monthly_price_estimate,
      access_blocked = v_org.access_blocked,
      updated_at = v_now
    WHERE s.id = v_sub.id;
  END IF;

  PERFORM public._audit_append_internal(
    NULL, v_org.id, v_org.domain, v_actor.id, v_actor.email, v_actor.role,
    'PLATFORM_ORG_COMMERCIAL_UPDATED', v_org.id,
    'Updated commercial profile for ' || v_org.name, 'organization', NULL
  );

  RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.platform_delete_organization_atomic(
  p_organization_id TEXT,
  p_confirmation_name TEXT,
  p_reason TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_claim RECORD;
  v_actor public.users%ROWTYPE;
  v_org public.organizations%ROWTYPE;
  v_now TIMESTAMPTZ := clock_timestamp();
BEGIN
  IF NOT public.app_is_platform_owner() THEN
    RAISE EXCEPTION 'Platform Owner role required.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_claim FROM public._app_verified_claim() LIMIT 1;
  SELECT * INTO v_actor FROM public.users u WHERE u.id = v_claim.user_id;
  IF NOT FOUND OR NOT v_actor.is_root_super_admin THEN
    RAISE EXCEPTION 'SECURITY_ROOT_SUPER_ADMIN_ONLY' USING ERRCODE = '42501';
  END IF;
  IF length(BTRIM(COALESCE(p_reason, ''))) < 5 THEN
    RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_org FROM public.organizations o WHERE o.id = p_organization_id AND o.archived_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORG_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;
  IF v_org.id = v_actor.organization_id OR v_org.domain = 'platform' OR v_org.id = 'org-platform-root' THEN
    RAISE EXCEPTION 'CANNOT_DELETE_HOME_ORG' USING ERRCODE = '42501';
  END IF;
  IF LOWER(BTRIM(COALESCE(p_confirmation_name, ''))) <> LOWER(BTRIM(v_org.name)) THEN
    RAISE EXCEPTION 'CONFIRMATION_NAME_MISMATCH' USING ERRCODE = '22023';
  END IF;

  -- Non-destructive archive preserving immutable financial/audit chains while revoking access & sessions
  UPDATE public.user_sessions s
  SET revoked_at = v_now,
      revocation_reason = 'organization_deleted'
  WHERE s.organization_id = v_org.id
    AND s.revoked_at IS NULL;

  UPDATE public.users u
  SET status = 'suspended',
      archived_at = v_now,
      updated_at = v_now
  WHERE u.organization_id = v_org.id;

  UPDATE public.subscriptions s
  SET status = 'cancelled',
      auto_renew = FALSE,
      access_blocked = TRUE,
      cancellation_reason = 'Permanently archived by Root Super Admin: ' || BTRIM(p_reason),
      updated_at = v_now
  WHERE s.organization_id = v_org.id;

  UPDATE public.organizations o
  SET subscription_status = 'cancelled',
      access_blocked = TRUE,
      archived_at = v_now,
      updated_at = v_now
  WHERE o.id = v_org.id;

  PERFORM public._audit_append_internal(
    NULL, v_org.id, v_org.domain, v_actor.id, v_actor.email, v_actor.role,
    'BUSINESS_PERMANENTLY_DELETED', v_org.id,
    format('Workspace %s archived/deleted: %s', v_org.name, BTRIM(p_reason)),
    'organization', NULL
  );

  RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.platform_manage_business_invite(
  p_action TEXT,
  p_invite_id TEXT,
  p_code_hash TEXT DEFAULT NULL,
  p_token_hash TEXT DEFAULT NULL,
  p_code_preview TEXT DEFAULT NULL,
  p_code_encrypted TEXT DEFAULT NULL,
  p_token_encrypted TEXT DEFAULT NULL,
  p_target_org_id TEXT DEFAULT NULL,
  p_target_org_name TEXT DEFAULT NULL,
  p_intended_company_name TEXT DEFAULT NULL,
  p_intended_email TEXT DEFAULT NULL,
  p_plan_tier TEXT DEFAULT NULL,
  p_seat_limit INTEGER DEFAULT NULL,
  p_max_uses INTEGER DEFAULT 1,
  p_expires_at TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '14 days'),
  p_notes TEXT DEFAULT NULL
)
RETURNS TABLE (
  out_invite_id TEXT,
  out_status TEXT
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_claim RECORD;
  v_actor public.users%ROWTYPE;
  v_inv public.business_onboarding_invites%ROWTYPE;
  v_action TEXT := LOWER(BTRIM(COALESCE(p_action, '')));
  v_now TIMESTAMPTZ := clock_timestamp();
BEGIN
  IF NOT public.app_is_platform_owner() THEN
    RAISE EXCEPTION 'Platform Owner role required.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_claim FROM public._app_verified_claim() LIMIT 1;
  SELECT * INTO v_actor FROM public.users u WHERE u.id = v_claim.user_id;

  IF v_action = 'create' THEN
    INSERT INTO public.business_onboarding_invites (
      id, code_hash, token_hash, code_preview, code_encrypted, token_encrypted,
      target_organization_id, target_organization_name, intended_company_name,
      intended_email, plan_tier, seat_limit, max_uses, used_count, status,
      expires_at, created_by_id, created_by_name, notes, created_at
    ) VALUES (
      p_invite_id, LOWER(BTRIM(p_code_hash)), LOWER(BTRIM(p_token_hash)),
      p_code_preview, p_code_encrypted, p_token_encrypted,
      NULLIF(BTRIM(p_target_org_id), ''), NULLIF(BTRIM(p_target_org_name), ''),
      NULLIF(BTRIM(p_intended_company_name), ''), NULLIF(LOWER(BTRIM(p_intended_email)), ''),
      NULLIF(LOWER(BTRIM(p_plan_tier)), ''), p_seat_limit,
      GREATEST(COALESCE(p_max_uses, 1), 1), 0, 'pending',
      p_expires_at, v_actor.id, v_actor.display_name, NULLIF(BTRIM(p_notes), ''), v_now
    );

    PERFORM public._audit_append_internal(
      NULL, v_actor.organization_id, v_actor.domain, v_actor.id, v_actor.email, v_actor.role,
      'PLATFORM_BUSINESS_INVITE_CREATED', p_invite_id,
      'Created business onboarding invite ' || COALESCE(p_code_preview, p_invite_id),
      'business_invite', NULL
    );

    RETURN QUERY SELECT p_invite_id, 'pending'::TEXT;
  ELSIF v_action = 'revoke' THEN
    SELECT * INTO v_inv FROM public.business_onboarding_invites b WHERE b.id = p_invite_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'INVITE_NOT_FOUND' USING ERRCODE = 'P0002';
    END IF;
    UPDATE public.business_onboarding_invites b
    SET status = 'revoked', revoked_at = v_now, revoked_by_id = v_actor.id
    WHERE b.id = v_inv.id;

    PERFORM public._audit_append_internal(
      NULL, v_actor.organization_id, v_actor.domain, v_actor.id, v_actor.email, v_actor.role,
      'PLATFORM_BUSINESS_INVITE_REVOKED', v_inv.id,
      'Revoked business onboarding invite ' || v_inv.code_preview,
      'business_invite', NULL
    );

    RETURN QUERY SELECT v_inv.id, 'revoked'::TEXT;
  ELSIF v_action = 'regenerate' THEN
    SELECT * INTO v_inv FROM public.business_onboarding_invites b WHERE b.id = p_invite_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'INVITE_NOT_FOUND' USING ERRCODE = 'P0002';
    END IF;
    UPDATE public.business_onboarding_invites b
    SET code_hash = LOWER(BTRIM(p_code_hash)),
        token_hash = LOWER(BTRIM(p_token_hash)),
        code_preview = p_code_preview,
        code_encrypted = p_code_encrypted,
        token_encrypted = p_token_encrypted,
        status = 'pending',
        revoked_at = NULL,
        revoked_by_id = NULL,
        expires_at = p_expires_at
    WHERE b.id = v_inv.id;

    PERFORM public._audit_append_internal(
      NULL, v_actor.organization_id, v_actor.domain, v_actor.id, v_actor.email, v_actor.role,
      'PLATFORM_BUSINESS_INVITE_REGENERATED', v_inv.id,
      'Regenerated business onboarding invite ' || COALESCE(p_code_preview, v_inv.id),
      'business_invite', NULL
    );

    RETURN QUERY SELECT v_inv.id, 'pending'::TEXT;
  ELSE
    RAISE EXCEPTION 'INVALID_INVITE_ACTION' USING ERRCODE = '22023';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.tenant_purchase_additional_seats_atomic(
  p_organization_id TEXT,
  p_additional_seats INTEGER,
  p_provider TEXT DEFAULT 'stripe',
  p_payment_method TEXT DEFAULT 'card'
)
RETURNS TABLE (
  out_purchase_id TEXT,
  out_payment_id TEXT,
  out_new_seat_limit INTEGER,
  out_total_charge_usd NUMERIC(12, 2)
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_claim RECORD;
  v_actor public.users%ROWTYPE;
  v_org public.organizations%ROWTYPE;
  v_sub public.subscriptions%ROWTYPE;
  v_plan public.platform_plans%ROWTYPE;
  v_add INTEGER := COALESCE(p_additional_seats, 0);
  v_new_limit INTEGER;
  v_charge NUMERIC(12, 2);
  v_purchase_id TEXT := 'seat-' || encode(public.gen_random_bytes(6), 'hex');
  v_payment_id TEXT := 'pay-' || encode(public.gen_random_bytes(6), 'hex');
  v_hist_id TEXT := 'shist-' || encode(public.gen_random_bytes(6), 'hex');
  v_now TIMESTAMPTZ := clock_timestamp();
BEGIN
  SELECT * INTO v_claim FROM public._app_verified_claim() LIMIT 1;
  IF NOT FOUND OR v_claim.user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATED_CONTEXT_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF v_claim.organization_id <> p_organization_id OR v_claim.effective_role NOT IN ('work:owner', 'school:admin') THEN
    RAISE EXCEPTION 'SECURITY_BILLING_OWNER_ONLY' USING ERRCODE = '42501';
  END IF;
  IF v_add < 1 OR v_add > 5000 THEN
    RAISE EXCEPTION 'INVALID_ADDITIONAL_SEATS' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_actor FROM public.users u WHERE u.id = v_claim.user_id;
  SELECT * INTO v_org FROM public.organizations o WHERE o.id = p_organization_id FOR UPDATE;
  SELECT * INTO v_sub FROM public.subscriptions s WHERE s.organization_id = p_organization_id FOR UPDATE;
  SELECT * INTO v_plan FROM public.platform_plans pl WHERE pl.tier = v_sub.plan_tier;

  IF NOT COALESCE(v_plan.allows_additional_seats, FALSE) THEN
    RAISE EXCEPTION 'ENTITLEMENT_UPGRADE_REQUIRED' USING ERRCODE = '42501';
  END IF;

  v_charge := ROUND(v_add * COALESCE(v_plan.per_extra_seat_usd, 4.00), 2);
  v_new_limit := GREATEST(v_sub.seat_limit, 1) + v_add;

  UPDATE public.subscriptions s
  SET additional_purchased_seats = COALESCE(s.additional_purchased_seats, 0) + v_add,
      seat_limit = v_new_limit,
      monthly_price_usd = s.monthly_price_usd + v_charge,
      contract_price_usd = s.contract_price_usd + v_charge,
      updated_at = v_now
  WHERE s.id = v_sub.id;

  UPDATE public.organizations o
  SET seat_limit = v_new_limit,
      monthly_price_estimate = v_sub.monthly_price_usd + v_charge,
      updated_at = v_now
  WHERE o.id = v_org.id;

  INSERT INTO public.additional_seat_purchases (
    id, organization_id, subscription_id, seat_delta, unit_price_usd,
    total_amount_usd, billing_cycle, payment_status, provider, provider_transaction_id,
    activated_at, authorized_by_id, authorized_by_name, reason, created_at
  ) VALUES (
    v_purchase_id, v_org.id, v_sub.id, v_add, COALESCE(v_plan.per_extra_seat_usd, 4.00),
    v_charge, v_sub.billing_cycle, 'paid',
    CASE WHEN p_provider IN ('stripe','paddle','tranzila','manual') THEN p_provider ELSE 'stripe' END,
    v_payment_id,
    v_now, v_actor.id, v_actor.display_name,
    format('Purchased +%s additional Enterprise seats', v_add),
    v_now
  );

  INSERT INTO public.subscription_payments (
    id, subscription_id, organization_id, amount_usd, currency, status,
    payment_method, method, provider, invoice_number, notes,
    billing_period_start, billing_period_end, due_date, paid_at,
    recorded_by_id, recorded_by_name, created_at
  ) VALUES (
    v_payment_id, v_sub.id, v_org.id, v_charge, v_sub.currency, 'paid',
    COALESCE(NULLIF(BTRIM(p_payment_method), ''), 'card'),
    COALESCE(NULLIF(BTRIM(p_payment_method), ''), 'card'),
    CASE WHEN p_provider IN ('stripe','paddle','tranzila','manual') THEN p_provider ELSE 'stripe' END,
    'INV-SEAT-' || upper(encode(public.gen_random_bytes(4), 'hex')),
    format('Purchased +%s additional Enterprise seats', v_add),
    v_now, v_sub.end_date, v_now, v_now,
    v_actor.id, v_actor.display_name, v_now
  );

  INSERT INTO public.subscription_history (
    id, subscription_id, organization_id, organization_name, action,
    actor_id, actor_name, actor_role, reason, new_values, created_at
  ) VALUES (
    v_hist_id, v_sub.id, v_org.id, v_org.name, 'plan_changed',
    v_actor.id, v_actor.display_name, v_actor.role,
    format('Purchased +%s additional seats (new seat limit: %s)', v_add, v_new_limit),
    jsonb_build_object('seatsAdded', v_add, 'seatLimit', v_new_limit, 'chargeUsd', v_charge),
    v_now
  );

  PERFORM public._audit_append_internal(
    NULL, v_org.id, v_org.domain, v_actor.id, v_actor.email, v_actor.role,
    'BUSINESS_SUBSCRIPTION_SEATS_PURCHASED', v_purchase_id,
    format('Purchased +%s additional Enterprise seats (total %s)', v_add, v_new_limit),
    'subscription', NULL
  );

  RETURN QUERY SELECT v_purchase_id, v_payment_id, v_new_limit, v_charge;
END;
$$;

-- ============================================================================
-- 5. Function Ownership, Schema Lockdown & Least-Privilege Execute Grants
-- ============================================================================
ALTER FUNCTION public.runtime_app_state_load(TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.runtime_app_state_save(TEXT, BIGINT, JSONB) OWNER TO focus_definer;
ALTER FUNCTION public.auth_provision_or_sync_root_owner(TEXT, TEXT, TEXT, TEXT, BOOLEAN, BOOLEAN) OWNER TO focus_definer;
ALTER FUNCTION public.auth_get_runtime_policy() OWNER TO focus_definer;
ALTER FUNCTION public.auth_bootstrap_initial_admin(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, BOOLEAN) OWNER TO focus_definer;
ALTER FUNCTION public.auth_begin_login_verification_v2(TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.auth_record_login_failure(TEXT, INTEGER, INTEGER) OWNER TO focus_definer;
ALTER FUNCTION public.auth_complete_login_session(TEXT, TEXT, TEXT, TEXT, BOOLEAN, TIMESTAMPTZ, TIMESTAMPTZ, BIGINT, TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.auth_renew_or_step_up_session(TEXT, TIMESTAMPTZ, TIMESTAMPTZ) OWNER TO focus_definer;
ALTER FUNCTION public.auth_change_own_password(TEXT, TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.auth_update_own_mfa(TEXT, TEXT, TEXT, JSONB, BIGINT) OWNER TO focus_definer;
ALTER FUNCTION public.auth_register_business_owner_atomic(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT, TEXT, INTEGER, TEXT, TIMESTAMPTZ, BOOLEAN, TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT, TEXT, TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.auth_register_member_atomic(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, INTEGER, BOOLEAN, TEXT, TEXT, TIMESTAMPTZ) OWNER TO focus_definer;
ALTER FUNCTION public.auth_accept_invitation_with_session(TEXT, TEXT, TEXT, TIMESTAMPTZ) OWNER TO focus_definer;
ALTER FUNCTION public.onboarding_redeem_org_access_code_with_session(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, INTEGER) OWNER TO focus_definer;
ALTER FUNCTION public.platform_update_settings(JSONB) OWNER TO focus_definer;
ALTER FUNCTION public.platform_create_organization_atomic(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.platform_update_org_commercial_atomic(TEXT, JSONB) OWNER TO focus_definer;
ALTER FUNCTION public.platform_delete_organization_atomic(TEXT, TEXT, TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.platform_manage_business_invite(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER, TIMESTAMPTZ, TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.tenant_purchase_additional_seats_atomic(TEXT, INTEGER, TEXT, TEXT) OWNER TO focus_definer;

-- Lock down decommissioned Stage 2B.4 JSONB runtime RPCs (zero EXECUTE to any runtime/migrator role)
REVOKE ALL ON FUNCTION public.runtime_app_state_load(TEXT)
  FROM PUBLIC, focus_app_runtime, focus_webhook_runtime, focus_migrator;
REVOKE ALL ON FUNCTION public.runtime_app_state_save(TEXT, BIGINT, JSONB)
  FROM PUBLIC, focus_app_runtime, focus_webhook_runtime, focus_migrator;

-- Grant new Stage 2B.9 relational RPCs strictly to `focus_app_runtime`
DO $$
DECLARE
  v_fn_sig TEXT;
BEGIN
  FOREACH v_fn_sig IN ARRAY ARRAY[
    'public.auth_provision_or_sync_root_owner(TEXT, TEXT, TEXT, TEXT, BOOLEAN, BOOLEAN)',
    'public.auth_get_runtime_policy()',
    'public.auth_bootstrap_initial_admin(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, BOOLEAN)',
    'public.auth_begin_login_verification_v2(TEXT)',
    'public.auth_record_login_failure(TEXT, INTEGER, INTEGER)',
    'public.auth_complete_login_session(TEXT, TEXT, TEXT, TEXT, BOOLEAN, TIMESTAMPTZ, TIMESTAMPTZ, BIGINT, TEXT)',
    'public.auth_renew_or_step_up_session(TEXT, TIMESTAMPTZ, TIMESTAMPTZ)',
    'public.auth_change_own_password(TEXT, TEXT)',
    'public.auth_update_own_mfa(TEXT, TEXT, TEXT, JSONB, BIGINT)',
    'public.auth_register_business_owner_atomic(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT, TEXT, INTEGER, TEXT, TIMESTAMPTZ, BOOLEAN, TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT, TEXT, TEXT)',
    'public.auth_register_member_atomic(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, INTEGER, BOOLEAN, TEXT, TEXT, TIMESTAMPTZ)',
    'public.auth_accept_invitation_with_session(TEXT, TEXT, TEXT, TIMESTAMPTZ)',
    'public.onboarding_redeem_org_access_code_with_session(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, INTEGER)',
    'public.platform_update_settings(JSONB)',
    'public.platform_create_organization_atomic(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT)',
    'public.platform_update_org_commercial_atomic(TEXT, JSONB)',
    'public.platform_delete_organization_atomic(TEXT, TEXT, TEXT)',
    'public.platform_manage_business_invite(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER, TIMESTAMPTZ, TEXT)',
    'public.tenant_purchase_additional_seats_atomic(TEXT, INTEGER, TEXT, TEXT)'
  ]
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, focus_webhook_runtime', v_fn_sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO focus_app_runtime', v_fn_sig);
  END LOOP;
END $$;

SET LOCAL ROLE focus_migrator;
REVOKE CREATE ON SCHEMA public FROM focus_definer;

-- ============================================================================
-- 6. Migration Record & Fail-Closed Post-Migration Assertions
-- ============================================================================
INSERT INTO public.schema_migrations (version, name)
VALUES (16, '016_stage2b9_relational_runtime_and_jsonb_decommission')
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

  FOREACH v_fn_sig IN ARRAY ARRAY[
    'public.runtime_app_state_load(TEXT)',
    'public.runtime_app_state_save(TEXT, BIGINT, JSONB)'
  ]
  LOOP
    IF has_function_privilege('public', v_fn_sig, 'EXECUTE')
       OR has_function_privilege('focus_app_runtime', v_fn_sig, 'EXECUTE')
       OR has_function_privilege('focus_webhook_runtime', v_fn_sig, 'EXECUTE')
       OR has_function_privilege('focus_migrator', v_fn_sig, 'EXECUTE') THEN
      RAISE EXCEPTION 'Post-migration check failed: decommissioned % still has EXECUTE grants.', v_fn_sig;
    END IF;
  END LOOP;

  FOREACH v_fn_sig IN ARRAY ARRAY[
    'public.auth_provision_or_sync_root_owner(TEXT, TEXT, TEXT, TEXT, BOOLEAN, BOOLEAN)',
    'public.auth_get_runtime_policy()',
    'public.auth_bootstrap_initial_admin(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, BOOLEAN)',
    'public.auth_begin_login_verification_v2(TEXT)',
    'public.auth_complete_login_session(TEXT, TEXT, TEXT, TEXT, BOOLEAN, TIMESTAMPTZ, TIMESTAMPTZ, BIGINT, TEXT)',
    'public.auth_renew_or_step_up_session(TEXT, TIMESTAMPTZ, TIMESTAMPTZ)',
    'public.auth_register_business_owner_atomic(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT, TEXT, INTEGER, TEXT, TIMESTAMPTZ, BOOLEAN, TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT, TEXT, TEXT)',
    'public.auth_register_member_atomic(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, INTEGER, BOOLEAN, TEXT, TEXT, TIMESTAMPTZ)',
    'public.platform_update_settings(JSONB)',
    'public.tenant_purchase_additional_seats_atomic(TEXT, INTEGER, TEXT, TEXT)'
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
       OR NOT has_function_privilege('focus_app_runtime', v_fn_sig, 'EXECUTE') THEN
      RAISE EXCEPTION 'Post-migration check failed: % ACL mismatch.', v_fn_sig;
    END IF;
  END LOOP;
END $$;

COMMIT;
