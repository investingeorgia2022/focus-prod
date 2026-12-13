-- ============================================================================
-- FOCUS Rewards — PostgreSQL Migration 013 (Stage 2B.3.6):
--   PL/pgSQL Variable/Column Qualification Remediation
--
-- Additive, non-destructive migration preserving migrations 001–012 untouched.
-- Remediates PL/pgSQL variable-vs-column ambiguity (SQLSTATE 42702 under
-- PostgreSQL 16 plpgsql.variable_conflict = error) by qualifying column
-- references with explicit table aliases and canonical constraint naming:
--   1. public.auth_verify_and_consume_email_verification(TEXT)
--   2. public.billing_create_checkout_intent(...)
--   3. public.platform_upsert_plan(...) [ON CONFLICT ON CONSTRAINT platform_plans_pkey]
--   4. public.platform_update_subscription_lifecycle(...)
--   5. public.platform_record_manual_subscription_payment(...)
--
-- Execution role: focus_migrator (within a single atomic transaction).
-- Preserves all signatures, defaults, return shapes, RLS, FORCE RLS,
-- role separation, ownership, and per-function EXECUTE ACLs verbatim.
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
    RAISE EXCEPTION 'Migration 013 must execute as focus_migrator (run SET ROLE focus_migrator first). Current role: %', CURRENT_USER;
  END IF;

  FOREACH r_name IN ARRAY ARRAY['focus_migrator', 'focus_definer', 'focus_app_runtime', 'focus_webhook_runtime', 'focus_migrate_service']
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
    SELECT 1 FROM pg_roles
    WHERE rolname IN ('focus_app_runtime', 'focus_app_service', 'focus_webhook_runtime', 'focus_webhook_service')
      AND (pg_has_role(rolname, 'focus_definer', 'MEMBER') OR pg_has_role(rolname, 'focus_migrator', 'MEMBER'))
  ) THEN
    RAISE EXCEPTION 'Security violation: runtime/webhook roles must never hold membership in focus_definer or focus_migrator.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.schema_migrations WHERE version = 12) THEN
    RAISE EXCEPTION 'Migration 012 prerequisite missing from schema_migrations. Apply 001-012 first.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    JOIN pg_attribute att ON att.attrelid = rel.oid AND att.attnum = con.conkey[1]
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'platform_plans'
      AND con.conname = 'platform_plans_pkey'
      AND con.contype = 'p'
      AND array_length(con.conkey, 1) = 1
      AND att.attname = 'tier'
  ) THEN
    RAISE EXCEPTION 'Prerequisite check failed: public.platform_plans_pkey(tier) primary key constraint missing.';
  END IF;
END $$;

-- ============================================================================
-- 1. Remediated SECURITY DEFINER Functions (Owned Exclusively by focus_definer)
-- ============================================================================
GRANT CREATE ON SCHEMA public TO focus_definer;
SET LOCAL ROLE focus_definer;

-- 1.1 auth_verify_and_consume_email_verification (from Migration 007)
CREATE OR REPLACE FUNCTION public.auth_verify_and_consume_email_verification(p_token_hash TEXT)
RETURNS TABLE (
  verified BOOLEAN,
  user_id TEXT,
  organization_id TEXT
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_hash TEXT;
  v_ev public.email_verifications%ROWTYPE;
  v_user public.users%ROWTYPE;
BEGIN
  v_hash := LOWER(BTRIM(COALESCE(p_token_hash, '')));
  IF v_hash !~ '^[0-9a-f]{64}$' THEN
    RETURN QUERY SELECT FALSE, NULL::TEXT, NULL::TEXT;
    RETURN;
  END IF;

  SELECT *
  INTO v_ev
  FROM public.email_verifications ev
  WHERE ev.token_hash = v_hash
    AND ev.used = FALSE
    AND ev.expires_at > NOW()
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT FALSE, NULL::TEXT, NULL::TEXT;
    RETURN;
  END IF;

  SELECT * INTO v_user
  FROM public.users u
  WHERE u.id = v_ev.user_id
    AND u.organization_id = v_ev.organization_id
  FOR UPDATE;

  IF NOT FOUND OR v_user.status = 'suspended' THEN
    RETURN QUERY SELECT FALSE, NULL::TEXT, NULL::TEXT;
    RETURN;
  END IF;

  UPDATE public.email_verifications AS ev
  SET used = TRUE
  WHERE ev.user_id = v_user.id AND ev.used = FALSE;

  UPDATE public.users AS u
  SET email_verified = TRUE,
      email_verified_at = NOW(),
      updated_at = NOW()
  WHERE u.id = v_user.id;

  PERFORM public._audit_append_internal(
    NULL,
    v_user.organization_id,
    v_user.domain,
    v_user.id,
    v_user.email,
    v_user.role,
    'AUTH_EMAIL_VERIFIED',
    v_user.id,
    'Verified email address ' || v_user.email,
    'security',
    NULL
  );

  RETURN QUERY SELECT TRUE, v_user.id, v_user.organization_id;
END;
$$;

-- 1.2 billing_create_checkout_intent (from Migration 010)
CREATE OR REPLACE FUNCTION public.billing_create_checkout_intent(
  p_intent_id TEXT,
  p_organization_id TEXT,
  p_intent_kind TEXT,
  p_target_plan_tier TEXT DEFAULT NULL,
  p_billing_cycle TEXT DEFAULT NULL,
  p_additional_seats INTEGER DEFAULT NULL,
  p_provider TEXT DEFAULT 'stripe',
  p_reason TEXT DEFAULT NULL
)
RETURNS TABLE (
  intent_id TEXT,
  organization_id TEXT,
  intent_kind TEXT,
  expected_amount_usd NUMERIC(12, 2),
  currency TEXT,
  target_plan_tier TEXT,
  billing_cycle TEXT,
  target_seat_limit INTEGER,
  additional_seats INTEGER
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
  v_pricing RECORD;
  v_clean_intent_id TEXT;
  v_kind TEXT;
  v_provider TEXT;
  v_cycle TEXT;
  v_target_tier TEXT;
  v_target_seats INTEGER;
  v_seat_delta INTEGER := 0;
  v_unit_price NUMERIC(10, 2) := 0.00;
  v_expected_amount NUMERIC(12, 2) := 0.00;
  v_currency TEXT;
  v_now TIMESTAMPTZ := clock_timestamp();
  v_expires_at TIMESTAMPTZ;
  v_superseded_id TEXT := NULL;
  c_intent_ttl CONSTANT INTERVAL := INTERVAL '24 hours';
  c_late_grace CONSTANT INTERVAL := INTERVAL '1 hour';
BEGIN
  SELECT * INTO v_claim FROM public._app_verified_claim() LIMIT 1;
  IF NOT FOUND OR v_claim.user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATED_CONTEXT_REQUIRED' USING ERRCODE = '42501';
  END IF;

  IF public.app_is_platform_owner() OR v_claim.effective_role NOT IN ('work:owner', 'school:admin') THEN
    RAISE EXCEPTION 'BILLING_OWNER_ONLY' USING ERRCODE = '42501';
  END IF;

  IF NULLIF(BTRIM(COALESCE(p_organization_id, '')), '') IS DISTINCT FROM v_claim.organization_id THEN
    RAISE EXCEPTION 'CROSS_ORG_BILLING_DENIED' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_actor
  FROM public.users u
  WHERE u.id = v_claim.user_id
    AND u.organization_id = v_claim.organization_id
    AND u.status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACTIVE_OWNER_NOT_FOUND' USING ERRCODE = '42501';
  END IF;

  v_clean_intent_id := COALESCE(NULLIF(BTRIM(COALESCE(p_intent_id, '')), ''), 'chk-' || encode(public.gen_random_bytes(8), 'hex'));
  v_kind := LOWER(BTRIM(COALESCE(p_intent_kind, '')));
  v_provider := LOWER(BTRIM(COALESCE(p_provider, 'stripe')));
  v_expires_at := v_now + c_intent_ttl;

  IF v_kind NOT IN ('plan_upgrade', 'seat_expansion', 'renewal') THEN
    RAISE EXCEPTION 'INVALID_CHECKOUT_INTENT_KIND: %', COALESCE(p_intent_kind, '<null>') USING ERRCODE = '22023';
  END IF;

  IF v_provider NOT IN ('stripe', 'paddle', 'tranzila') THEN
    RAISE EXCEPTION 'INVALID_PAYMENT_PROVIDER: %', COALESCE(p_provider, '<null>') USING ERRCODE = '22023';
  END IF;

  -- Deterministic row lock order: organizations -> subscriptions
  SELECT * INTO v_org FROM public.organizations o WHERE o.id = v_claim.organization_id FOR UPDATE;
  SELECT * INTO v_sub FROM public.subscriptions s WHERE s.organization_id = v_claim.organization_id FOR UPDATE;
  IF v_org.id IS NULL OR v_sub.id IS NULL THEN
    RAISE EXCEPTION 'SUBSCRIPTION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF v_sub.status = 'cancelled' THEN
    RAISE EXCEPTION 'SUBSCRIPTION_CANCELLED' USING ERRCODE = '42501';
  END IF;

  -- Reject reuse of ANY previously created intent ID (activated, expired, cancelled, superseded, or active)
  IF EXISTS (SELECT 1 FROM public.billing_checkout_intents bi WHERE bi.id = v_clean_intent_id)
     OR EXISTS (SELECT 1 FROM public.additional_seat_purchases sp WHERE sp.id = v_clean_intent_id)
     OR (v_sub.pending_upgrade IS NOT NULL AND (v_sub.pending_upgrade->>'id') = v_clean_intent_id) THEN
    RAISE EXCEPTION 'DUPLICATE_CHECKOUT_INTENT_ID: %', v_clean_intent_id USING ERRCODE = '23505';
  END IF;

  -- Sweep any stale pending intents past expiry + late-delivery grace before creating a new intent
  UPDATE public.billing_checkout_intents AS bci
  SET status = 'expired',
      updated_at = v_now
  WHERE bci.subscription_id = v_sub.id
    AND bci.status = 'pending_payment'
    AND bci.expires_at + c_late_grace <= v_now;

  v_currency := UPPER(COALESCE(NULLIF(BTRIM(v_sub.currency), ''), 'USD'));

  IF v_kind = 'seat_expansion' THEN
    IF v_sub.access_blocked OR v_sub.status IN ('suspended', 'expired') THEN
      RAISE EXCEPTION 'SUBSCRIPTION_LOCKED' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_pricing FROM public._billing_compute_canonical_pricing(v_sub.plan_tier, v_sub.seat_limit, v_sub.billing_cycle);
    IF NOT v_pricing.allows_additional_seats THEN
      PERFORM public._audit_append_internal(
        NULL, v_org.id, v_org.domain, v_actor.id, v_actor.email, v_actor.role,
        'SECURITY_SEAT_EXPANSION_REQUIRES_ENTERPRISE', v_sub.id,
        'Blocked paid seat expansion checkout on non-Enterprise plan ' || v_sub.plan_tier,
        'subscription', jsonb_build_object('planTier', v_sub.plan_tier)
      );
      RAISE EXCEPTION 'ENTERPRISE_REQUIRED_FOR_SEAT_EXPANSION' USING ERRCODE = '42501';
    END IF;

    v_seat_delta := COALESCE(p_additional_seats, 0);
    IF v_seat_delta < 1 OR v_seat_delta > 10000 THEN
      RAISE EXCEPTION 'INVALID_SEAT_DELTA' USING ERRCODE = '22023';
    END IF;
    IF (v_sub.seat_limit + v_seat_delta) > 25000 THEN
      RAISE EXCEPTION 'MAX_ENTERPRISE_SEAT_CAP_EXCEEDED' USING ERRCODE = '22023';
    END IF;

    v_target_tier := v_pricing.official_plan;
    v_cycle := v_sub.billing_cycle;
    v_target_seats := v_sub.seat_limit + v_seat_delta;
    v_unit_price := CASE WHEN v_pricing.per_extra_seat_usd > 0 THEN v_pricing.per_extra_seat_usd ELSE 4.00 END;
    v_expected_amount := CASE v_cycle
      WHEN 'annual' THEN ROUND(v_seat_delta * v_unit_price * 12 * 0.90, 2)
      WHEN 'quarterly' THEN ROUND(v_seat_delta * v_unit_price * 3, 2)
      ELSE ROUND(v_seat_delta * v_unit_price, 2)
    END;

    -- Persist durable seat_expansion checkout intent (with 24h TTL) and strictly PENDING purchase row
    INSERT INTO public.billing_checkout_intents (
      id, organization_id, subscription_id, intent_kind, provider,
      target_plan_tier, billing_cycle, requested_seat_limit, additional_seats,
      expected_amount_usd, currency, status, expires_at,
      requested_by_id, requested_by_name, created_at, updated_at
    ) VALUES (
      v_clean_intent_id, v_org.id, v_sub.id, v_kind, v_provider,
      v_target_tier, v_cycle, v_target_seats, v_seat_delta,
      v_expected_amount, v_currency, 'pending_payment', v_expires_at,
      v_actor.id, v_actor.display_name, v_now, v_now
    );

    INSERT INTO public.additional_seat_purchases (
      id, organization_id, subscription_id, seat_delta, unit_price_usd, total_amount_usd,
      billing_cycle, payment_status, provider, provider_transaction_id, activated_at,
      authorized_by_id, authorized_by_name, reason, created_at
    ) VALUES (
      v_clean_intent_id, v_org.id, v_sub.id, v_seat_delta, v_unit_price, v_expected_amount,
      v_cycle, 'pending', v_provider, NULL, NULL,
      v_actor.id, v_actor.display_name,
      COALESCE(NULLIF(BTRIM(p_reason), ''), format('Pending checkout for +%s Enterprise seats', v_seat_delta)),
      v_now
    );

  ELSE
    v_target_tier := LOWER(BTRIM(COALESCE(NULLIF(p_target_plan_tier, ''), v_sub.plan_tier)));
    v_cycle := LOWER(BTRIM(COALESCE(NULLIF(p_billing_cycle, ''), v_sub.billing_cycle)));

    IF v_kind = 'plan_upgrade' AND NOT v_sub.is_trial THEN
      IF (CASE v_target_tier WHEN 'starter' THEN 1 WHEN 'growth' THEN 2 ELSE 3 END)
         < (CASE LOWER(BTRIM(v_sub.plan_tier)) WHEN 'starter' THEN 1 WHEN 'growth' THEN 2 ELSE 3 END) THEN
        RAISE EXCEPTION 'USE_SCHEDULED_DOWNGRADE_FOR_LOWER_TIER' USING ERRCODE = '42501';
      END IF;
    END IF;

    IF v_kind = 'renewal' THEN
      v_target_seats := v_sub.seat_limit;
      SELECT * INTO v_pricing FROM public._billing_compute_canonical_pricing(v_target_tier, v_target_seats, v_cycle);
    ELSE
      SELECT * INTO v_pricing FROM public._billing_compute_canonical_pricing(v_target_tier, v_sub.seat_limit, v_cycle);
      v_target_seats := GREATEST(v_pricing.included_seats, v_sub.seat_limit)
        + CASE WHEN v_pricing.allows_additional_seats THEN GREATEST(0, COALESCE(p_additional_seats, 0)) ELSE 0 END;
      SELECT * INTO v_pricing FROM public._billing_compute_canonical_pricing(v_pricing.official_plan, v_target_seats, v_cycle);
    END IF;

    v_target_tier := v_pricing.official_plan;
    v_target_seats := v_pricing.seat_limit;
    v_expected_amount := v_pricing.contract_total_usd;

    -- Explicitly supersede any prior pending upgrade/renewal intent (partial unique index guarantees 1 active)
    UPDATE public.billing_checkout_intents AS bci
    SET status = 'superseded',
        superseded_by_intent_id = v_clean_intent_id,
        updated_at = v_now
    WHERE bci.subscription_id = v_sub.id
      AND bci.status = 'pending_payment'
      AND bci.intent_kind IN ('plan_upgrade', 'renewal')
    RETURNING bci.id INTO v_superseded_id;

    INSERT INTO public.billing_checkout_intents (
      id, organization_id, subscription_id, intent_kind, provider,
      target_plan_tier, billing_cycle, requested_seat_limit, additional_seats,
      expected_amount_usd, currency, status, expires_at,
      requested_by_id, requested_by_name, created_at, updated_at
    ) VALUES (
      v_clean_intent_id, v_org.id, v_sub.id, v_kind, v_provider,
      v_target_tier, v_cycle, v_target_seats, 0,
      v_expected_amount, v_currency, 'pending_payment', v_expires_at,
      v_actor.id, v_actor.display_name, v_now, v_now
    );

    -- Persist ONLY pending_upgrade metadata; active plan_tier, seat_limit & status remain untouched until webhook settles
    UPDATE public.subscriptions AS sub
    SET pending_upgrade = jsonb_build_object(
          'id', v_clean_intent_id,
          'intentKind', v_kind,
          'targetPlanTier', v_pricing.official_plan,
          'billingCycle', v_cycle,
          'requestedSeatLimit', v_pricing.seat_limit,
          'quotedMonthlyPriceUsd', v_pricing.monthly_price_usd,
          'expectedContractAmountUsd', v_expected_amount,
          'currency', v_currency,
          'provider', v_provider,
          'requestedById', v_actor.id,
          'requestedByName', v_actor.display_name,
          'requestedAt', to_char(v_now AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
          'expiresAt', to_char(v_expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
          'supersededIntentId', v_superseded_id,
          'status', 'pending_payment'
        ),
        updated_at = v_now
    WHERE sub.id = v_sub.id;
  END IF;

  PERFORM public._audit_append_internal(
    NULL, v_org.id, v_org.domain, v_actor.id, v_actor.email, v_actor.role,
    'BUSINESS_CHECKOUT_INITIATED', v_clean_intent_id,
    format('Initiated %s checkout via %s (%s, %s seats, $%s, expires %s)', v_kind, v_provider, v_target_tier, v_target_seats, v_expected_amount, to_char(v_expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
    'payment', jsonb_build_object('intentKind', v_kind, 'provider', v_provider, 'expectedAmountUsd', v_expected_amount, 'expiresAt', v_expires_at, 'supersededIntentId', v_superseded_id)
  );

  RETURN QUERY SELECT
    v_clean_intent_id,
    v_org.id,
    v_kind,
    v_expected_amount,
    v_currency,
    v_target_tier,
    v_cycle,
    v_target_seats,
    v_seat_delta;
END;
$$;

-- 1.3 platform_upsert_plan (from Migration 011; conflict target via verified PK constraint)
CREATE OR REPLACE FUNCTION public.platform_upsert_plan(
  p_tier TEXT,
  p_name TEXT DEFAULT NULL,
  p_monthly_price_usd NUMERIC DEFAULT NULL,
  p_annual_price_usd NUMERIC DEFAULT NULL,
  p_included_seats INTEGER DEFAULT NULL,
  p_max_teams INTEGER DEFAULT NULL,
  p_clear_max_teams BOOLEAN DEFAULT FALSE,
  p_allows_additional_seats BOOLEAN DEFAULT NULL,
  p_per_extra_seat_usd NUMERIC DEFAULT NULL,
  p_features JSONB DEFAULT NULL,
  p_highlights JSONB DEFAULT NULL,
  p_active BOOLEAN DEFAULT NULL
)
RETURNS TABLE (
  tier TEXT,
  name TEXT,
  monthly_price_usd NUMERIC(12, 2),
  annual_price_usd NUMERIC(12, 2),
  included_seats INTEGER,
  max_teams INTEGER,
  allows_additional_seats BOOLEAN,
  per_extra_seat_usd NUMERIC(10, 2),
  features JSONB,
  active BOOLEAN,
  updated_at TIMESTAMPTZ
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_claim RECORD;
  v_admin public.users%ROWTYPE;
  v_existing public.platform_plans%ROWTYPE;
  v_has_existing BOOLEAN := FALSE;
  v_tier TEXT;
  v_name TEXT;
  v_monthly NUMERIC(12, 2);
  v_annual NUMERIC(12, 2);
  v_seats INTEGER;
  v_max_teams INTEGER;
  v_allows_extra BOOLEAN;
  v_extra_rate NUMERIC(10, 2);
  v_features JSONB;
  v_highlights JSONB;
  v_active BOOLEAN;
  v_now TIMESTAMPTZ := clock_timestamp();
BEGIN
  IF NOT public.app_is_platform_owner() THEN
    RAISE EXCEPTION 'PLATFORM_OWNER_REQUIRED' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_claim FROM public._app_verified_claim() LIMIT 1;
  IF NOT FOUND OR v_claim.user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATED_CONTEXT_REQUIRED' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_admin
  FROM public.users u
  WHERE u.id = v_claim.user_id
    AND u.organization_id = v_claim.organization_id
    AND u.role = 'platform:platform_admin'
    AND u.status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACTIVE_PLATFORM_ADMIN_REQUIRED' USING ERRCODE = '42501';
  END IF;

  v_tier := LOWER(BTRIM(COALESCE(p_tier, '')));
  IF v_tier NOT IN ('starter', 'growth', 'institutional', 'enterprise', 'custom') THEN
    RAISE EXCEPTION 'INVALID_PLAN_TIER: %', COALESCE(p_tier, '<null>') USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_existing FROM public.platform_plans p WHERE p.tier = v_tier FOR UPDATE;
  v_has_existing := FOUND;

  v_name := COALESCE(NULLIF(BTRIM(COALESCE(p_name, '')), ''), CASE WHEN v_has_existing THEN v_existing.name ELSE 'FOCUS ' || initcap(v_tier) END);
  v_monthly := ROUND(COALESCE(p_monthly_price_usd, CASE WHEN v_has_existing THEN v_existing.monthly_price_usd ELSE 0 END), 2);
  v_annual := ROUND(COALESCE(p_annual_price_usd, CASE WHEN p_monthly_price_usd IS NOT NULL THEN ROUND(v_monthly * 12 * 0.90) WHEN v_has_existing THEN COALESCE(v_existing.annual_price_usd, ROUND(v_monthly * 12 * 0.90)) ELSE ROUND(v_monthly * 12 * 0.90) END), 2);
  v_seats := COALESCE(p_included_seats, CASE WHEN v_has_existing THEN v_existing.included_seats ELSE 25 END);
  v_max_teams := CASE
    WHEN COALESCE(p_clear_max_teams, FALSE) THEN NULL
    WHEN p_max_teams IS NOT NULL THEN p_max_teams
    WHEN v_has_existing THEN v_existing.max_teams
    ELSE NULL
  END;
  v_allows_extra := COALESCE(p_allows_additional_seats, CASE WHEN v_has_existing THEN v_existing.allows_additional_seats ELSE FALSE END);
  v_extra_rate := ROUND(COALESCE(p_per_extra_seat_usd, CASE WHEN v_has_existing THEN v_existing.per_extra_seat_usd ELSE 0 END), 2);
  v_features := COALESCE(p_features, CASE WHEN v_has_existing THEN v_existing.features ELSE '[]'::jsonb END);
  v_highlights := COALESCE(p_highlights, CASE WHEN v_has_existing THEN v_existing.highlights ELSE '[]'::jsonb END);
  v_active := COALESCE(p_active, CASE WHEN v_has_existing THEN v_existing.active ELSE TRUE END);

  IF v_monthly < 0 OR v_annual < 0 OR v_extra_rate < 0 THEN
    RAISE EXCEPTION 'INVALID_PLAN_PRICE' USING ERRCODE = '22023';
  END IF;

  IF v_seats < 1 OR v_seats > 25000 THEN
    RAISE EXCEPTION 'INVALID_INCLUDED_SEATS' USING ERRCODE = '22023';
  END IF;

  -- DB CHECK constraint platform_plans_canonical_features_check validates Starter 5 / Growth 10 / Enterprise 17 parity
  INSERT INTO public.platform_plans (
    tier, name, monthly_price_usd, annual_price_usd, included_seats,
    max_teams, allows_additional_seats, per_extra_seat_usd,
    features, highlights, active, updated_by_id, updated_at
  ) VALUES (
    v_tier, v_name, v_monthly, v_annual, v_seats,
    v_max_teams, v_allows_extra, v_extra_rate,
    v_features, v_highlights, v_active, v_admin.id, v_now
  )
  ON CONFLICT ON CONSTRAINT platform_plans_pkey DO UPDATE SET
    name = EXCLUDED.name,
    monthly_price_usd = EXCLUDED.monthly_price_usd,
    annual_price_usd = EXCLUDED.annual_price_usd,
    included_seats = EXCLUDED.included_seats,
    max_teams = EXCLUDED.max_teams,
    allows_additional_seats = EXCLUDED.allows_additional_seats,
    per_extra_seat_usd = EXCLUDED.per_extra_seat_usd,
    features = EXCLUDED.features,
    highlights = EXCLUDED.highlights,
    active = EXCLUDED.active,
    updated_by_id = EXCLUDED.updated_by_id,
    updated_at = EXCLUDED.updated_at;

  PERFORM public._audit_append_internal(
    NULL,
    v_admin.organization_id,
    'platform',
    v_admin.id,
    v_admin.email,
    v_admin.role,
    'PLATFORM_PLAN_UPDATED',
    v_tier,
    format('Updated platform plan %s ($%s/mo, $%s/yr, %s seats)', v_name, v_monthly, v_annual, v_seats),
    'plan',
    jsonb_build_object('tier', v_tier, 'monthlyPriceUsd', v_monthly, 'annualPriceUsd', v_annual, 'includedSeats', v_seats)
  );

  RETURN QUERY SELECT v_tier, v_name, v_monthly, v_annual, v_seats, v_max_teams, v_allows_extra, v_extra_rate, v_features, v_active, v_now;
END;
$$;

-- 1.4 platform_update_subscription_lifecycle (from Migration 012)
CREATE OR REPLACE FUNCTION public.platform_update_subscription_lifecycle(
  p_organization_id TEXT,
  p_action TEXT,
  p_reason TEXT DEFAULT NULL,
  p_extend_days INTEGER DEFAULT NULL,
  p_new_end_date TIMESTAMPTZ DEFAULT NULL,
  p_grace_period_days INTEGER DEFAULT NULL,
  p_scheduled_cancellation_date TIMESTAMPTZ DEFAULT NULL,
  p_block_when_unpaid BOOLEAN DEFAULT NULL,
  p_manual_renewal_required BOOLEAN DEFAULT NULL,
  p_expiration_notifications_enabled BOOLEAN DEFAULT NULL
)
RETURNS TABLE (
  subscription_id TEXT,
  organization_id TEXT,
  status TEXT,
  access_blocked BOOLEAN,
  end_date TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_claim RECORD;
  v_admin public.users%ROWTYPE;
  v_org public.organizations%ROWTYPE;
  v_sub public.subscriptions%ROWTYPE;
  v_clean_org_id TEXT;
  v_action TEXT;
  v_reason TEXT;
  v_hist_action TEXT;
  v_audit_action TEXT;
  v_next_end TIMESTAMPTZ;
  v_grace_days INTEGER;
  v_grace_end TIMESTAMPTZ;
  v_revoked INTEGER := 0;
  v_prev_values JSONB;
  v_now TIMESTAMPTZ := clock_timestamp();
BEGIN
  IF NOT public.app_is_platform_owner() THEN
    RAISE EXCEPTION 'PLATFORM_OWNER_REQUIRED' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_claim FROM public._app_verified_claim() LIMIT 1;
  IF NOT FOUND OR v_claim.user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATED_CONTEXT_REQUIRED' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_admin
  FROM public.users u
  WHERE u.id = v_claim.user_id
    AND u.organization_id = v_claim.organization_id
    AND u.role = 'platform:platform_admin'
    AND u.status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACTIVE_PLATFORM_ADMIN_REQUIRED' USING ERRCODE = '42501';
  END IF;

  v_clean_org_id := NULLIF(BTRIM(COALESCE(p_organization_id, '')), '');
  v_action := LOWER(BTRIM(COALESCE(p_action, '')));
  v_reason := NULLIF(BTRIM(COALESCE(p_reason, '')), '');

  IF v_clean_org_id IS NULL THEN
    RAISE EXCEPTION 'TARGET_ORGANIZATION_REQUIRED' USING ERRCODE = '22023';
  END IF;

  IF v_action NOT IN (
    'activate', 'suspend', 'block_access', 'unblock_access',
    'cancel', 'schedule_cancellation', 'end_contract',
    'extend_contract', 'grant_grace_period', 'reactivate', 'update_policy'
  ) THEN
    RAISE EXCEPTION 'INVALID_SUBSCRIPTION_LIFECYCLE_ACTION: %', COALESCE(p_action, '<null>') USING ERRCODE = '22023';
  END IF;

  IF v_action IN ('suspend', 'block_access', 'cancel', 'end_contract') AND (v_reason IS NULL OR LENGTH(v_reason) < 3) THEN
    RAISE EXCEPTION 'NON_EMPTY_REASON_REQUIRED' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_org FROM public.organizations o WHERE o.id = v_clean_org_id FOR UPDATE;
  SELECT * INTO v_sub FROM public.subscriptions s WHERE s.organization_id = v_clean_org_id FOR UPDATE;
  IF v_org.id IS NULL OR v_sub.id IS NULL OR v_org.domain = 'platform' THEN
    RAISE EXCEPTION 'CUSTOMER_SUBSCRIPTION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  v_prev_values := jsonb_build_object(
    'status', v_sub.status,
    'accessBlocked', v_sub.access_blocked,
    'paymentStatus', v_sub.payment_status,
    'endDate', v_sub.end_date,
    'gracePeriodDays', v_sub.grace_period_days,
    'gracePeriodEndsAt', v_sub.grace_period_ends_at,
    'blockWhenUnpaid', v_sub.block_when_unpaid,
    'manualRenewalRequired', v_sub.manual_renewal_required
  );

  IF v_action = 'activate' THEN
    UPDATE public.subscriptions AS sub
    SET status = 'active',
        access_blocked = FALSE,
        payment_status = 'paid',
        outstanding_balance_usd = 0,
        suspension_reason = NULL,
        cancellation_reason = NULL,
        updated_at = v_now
    WHERE sub.id = v_sub.id;

    UPDATE public.organizations AS org
    SET subscription_status = 'active',
        access_blocked = FALSE,
        updated_at = v_now
    WHERE org.id = v_org.id;

    v_hist_action := 'activated';
    v_audit_action := 'SUBSCRIPTION_ACTIVATED';
    v_reason := COALESCE(v_reason, 'Subscription activated by Platform Owner.');

  ELSIF v_action = 'suspend' THEN
    UPDATE public.subscriptions AS sub
    SET status = 'suspended',
        access_blocked = TRUE,
        suspension_reason = v_reason,
        updated_at = v_now
    WHERE sub.id = v_sub.id;

    UPDATE public.organizations AS org
    SET subscription_status = 'suspended',
        access_blocked = TRUE,
        updated_at = v_now
    WHERE org.id = v_org.id;

    UPDATE public.user_sessions AS us
    SET revoked_at = v_now,
        revocation_reason = 'org_suspended_by_platform'
    WHERE us.organization_id = v_org.id
      AND us.revoked_at IS NULL;
    GET DIAGNOSTICS v_revoked = ROW_COUNT;

    v_hist_action := 'suspended';
    v_audit_action := 'SUBSCRIPTION_SUSPENDED';

  ELSIF v_action = 'block_access' THEN
    UPDATE public.subscriptions AS sub
    SET access_blocked = TRUE,
        updated_at = v_now
    WHERE sub.id = v_sub.id;

    UPDATE public.organizations AS org
    SET access_blocked = TRUE,
        updated_at = v_now
    WHERE org.id = v_org.id;

    UPDATE public.user_sessions AS us
    SET revoked_at = v_now,
        revocation_reason = 'org_blocked_by_platform'
    WHERE us.organization_id = v_org.id
      AND us.revoked_at IS NULL;
    GET DIAGNOSTICS v_revoked = ROW_COUNT;

    v_hist_action := 'access_blocked';
    v_audit_action := 'SUBSCRIPTION_ACCESS_BLOCKED';

  ELSIF v_action = 'unblock_access' THEN
    UPDATE public.subscriptions AS sub
    SET access_blocked = FALSE,
        status = CASE WHEN sub.status = 'suspended' THEN 'active' ELSE sub.status END,
        updated_at = v_now
    WHERE sub.id = v_sub.id;

    UPDATE public.organizations AS org
    SET access_blocked = FALSE,
        subscription_status = CASE WHEN org.subscription_status = 'suspended' THEN 'active' ELSE org.subscription_status END,
        updated_at = v_now
    WHERE org.id = v_org.id;

    v_hist_action := 'access_unblocked';
    v_audit_action := 'SUBSCRIPTION_ACCESS_UNBLOCKED';
    v_reason := COALESCE(v_reason, 'Platform Owner lifted manual access block.');

  ELSIF v_action = 'cancel' THEN
    UPDATE public.subscriptions AS sub
    SET status = 'cancelled',
        auto_renew = FALSE,
        access_blocked = TRUE,
        cancellation_reason = v_reason,
        pending_upgrade = NULL,
        scheduled_plan_change = NULL,
        updated_at = v_now
    WHERE sub.id = v_sub.id;

    UPDATE public.organizations AS org
    SET subscription_status = 'cancelled',
        access_blocked = TRUE,
        updated_at = v_now
    WHERE org.id = v_org.id;

    UPDATE public.subscription_contracts AS sc
    SET status = 'cancelled'
    WHERE sc.organization_id = v_org.id
      AND sc.subscription_id = v_sub.id
      AND sc.status IN ('active', 'extended', 'renewed');

    UPDATE public.user_sessions AS us
    SET revoked_at = v_now,
        revocation_reason = 'org_cancelled_by_platform'
    WHERE us.organization_id = v_org.id
      AND us.revoked_at IS NULL;
    GET DIAGNOSTICS v_revoked = ROW_COUNT;

    v_hist_action := 'cancelled';
    v_audit_action := 'SUBSCRIPTION_CANCELLED';

  ELSIF v_action = 'schedule_cancellation' THEN
    IF p_scheduled_cancellation_date IS NULL OR p_scheduled_cancellation_date <= v_now THEN
      RAISE EXCEPTION 'VALID_FUTURE_CANCELLATION_DATE_REQUIRED' USING ERRCODE = '22023';
    END IF;

    UPDATE public.subscriptions AS sub
    SET scheduled_cancellation_date = p_scheduled_cancellation_date,
        auto_renew = FALSE,
        updated_at = v_now
    WHERE sub.id = v_sub.id;

    v_hist_action := 'scheduled_cancellation';
    v_audit_action := 'SUBSCRIPTION_SCHEDULED_CANCELLATION';
    v_reason := COALESCE(v_reason, format('Cancellation scheduled for %s.', to_char(p_scheduled_cancellation_date AT TIME ZONE 'UTC', 'YYYY-MM-DD')));

  ELSIF v_action = 'end_contract' THEN
    UPDATE public.subscriptions AS sub
    SET status = 'expired',
        auto_renew = FALSE,
        access_blocked = TRUE,
        end_date = v_now,
        updated_at = v_now
    WHERE sub.id = v_sub.id;

    UPDATE public.organizations AS org
    SET subscription_status = 'expired',
        access_blocked = TRUE,
        updated_at = v_now
    WHERE org.id = v_org.id;

    UPDATE public.subscription_contracts AS sc
    SET status = 'expired'
    WHERE sc.organization_id = v_org.id
      AND sc.subscription_id = v_sub.id
      AND sc.status IN ('active', 'extended', 'renewed');

    UPDATE public.user_sessions AS us
    SET revoked_at = v_now,
        revocation_reason = 'org_contract_ended'
    WHERE us.organization_id = v_org.id
      AND us.revoked_at IS NULL;
    GET DIAGNOSTICS v_revoked = ROW_COUNT;

    v_hist_action := 'contract_ended';
    v_audit_action := 'SUBSCRIPTION_CONTRACT_ENDED';

  ELSIF v_action = 'extend_contract' THEN
    IF v_sub.status = 'cancelled' THEN
      RAISE EXCEPTION 'INVALID_LIFECYCLE_TRANSITION: cannot extend cancelled subscription; reactivate first' USING ERRCODE = '42501';
    END IF;

    IF p_new_end_date IS NOT NULL THEN
      IF p_new_end_date <= v_sub.start_date OR p_new_end_date <= v_now THEN
        RAISE EXCEPTION 'INVALID_CONTRACT_END_DATE: new end_date (%) must be after start_date (%) and now (%)',
          p_new_end_date, v_sub.start_date, v_now USING ERRCODE = '22023';
      END IF;
      v_next_end := p_new_end_date;
    ELSE
      IF p_extend_days IS NOT NULL AND (p_extend_days < 1 OR p_extend_days > 3650) THEN
        RAISE EXCEPTION 'INVALID_EXTEND_DAYS: %', p_extend_days USING ERRCODE = '22023';
      END IF;
      v_next_end := GREATEST(v_now, COALESCE(v_sub.end_date, v_now)) + make_interval(days => COALESCE(p_extend_days, 30));
    END IF;

    -- Extending a 'suspended' subscription updates contract end_date ONLY and NEVER unblocks access
    UPDATE public.subscriptions AS sub
    SET end_date = v_next_end,
        next_billing_date = v_next_end,
        notified_thresholds_days = '[]'::jsonb,
        status = CASE WHEN v_sub.status IN ('expired', 'grace_period') THEN 'active' ELSE v_sub.status END,
        access_blocked = CASE WHEN v_sub.status = 'suspended' THEN TRUE WHEN v_sub.status IN ('expired', 'grace_period') THEN FALSE ELSE v_sub.access_blocked END,
        updated_at = v_now
    WHERE sub.id = v_sub.id;

    IF v_sub.status IN ('expired', 'grace_period') THEN
      UPDATE public.organizations AS org
      SET subscription_status = 'active',
          access_blocked = FALSE,
          updated_at = v_now
      WHERE org.id = v_org.id;
    END IF;

    UPDATE public.subscription_contracts AS sc_target
    SET end_date = v_next_end,
        status = 'extended'
    WHERE sc_target.id = (
      SELECT sc.id FROM public.subscription_contracts sc
      WHERE sc.organization_id = v_org.id AND sc.subscription_id = v_sub.id
        AND sc.status IN ('active', 'expired', 'extended', 'renewed')
      ORDER BY sc.version DESC LIMIT 1
    );

    v_hist_action := 'contract_extended';
    v_audit_action := 'SUBSCRIPTION_CONTRACT_EXTENDED';
    v_reason := COALESCE(v_reason, format('Extended contract end date to %s.', to_char(v_next_end AT TIME ZONE 'UTC', 'YYYY-MM-DD')));

  ELSIF v_action = 'grant_grace_period' THEN
    IF v_sub.status IN ('cancelled', 'suspended') THEN
      RAISE EXCEPTION 'INVALID_LIFECYCLE_TRANSITION: cannot grant grace period to % subscription; reactivate first', v_sub.status USING ERRCODE = '42501';
    END IF;

    v_grace_days := LEAST(GREATEST(COALESCE(p_grace_period_days, 14), 1), 90);
    v_grace_end := GREATEST(v_now, COALESCE(v_sub.end_date, v_now)) + make_interval(days => v_grace_days);

    UPDATE public.subscriptions AS sub
    SET grace_period_days = v_grace_days,
        grace_period_ends_at = v_grace_end,
        status = 'grace_period',
        access_blocked = FALSE,
        updated_at = v_now
    WHERE sub.id = v_sub.id;

    UPDATE public.organizations AS org
    SET subscription_status = 'grace_period',
        access_blocked = FALSE,
        updated_at = v_now
    WHERE org.id = v_org.id;

    v_hist_action := 'grace_period_granted';
    v_audit_action := 'SUBSCRIPTION_GRACE_PERIOD_GRANTED';
    v_reason := COALESCE(v_reason, format('Granted %s-day grace period until %s.', v_grace_days, to_char(v_grace_end AT TIME ZONE 'UTC', 'YYYY-MM-DD')));

  ELSIF v_action = 'reactivate' THEN
    v_next_end := CASE
      WHEN v_sub.end_date <= v_now THEN v_now + CASE v_sub.billing_cycle
        WHEN 'annual' THEN INTERVAL '365 days'
        WHEN 'quarterly' THEN INTERVAL '90 days'
        ELSE INTERVAL '30 days'
      END
      ELSE v_sub.end_date
    END;

    UPDATE public.subscriptions AS sub
    SET status = 'active',
        access_blocked = FALSE,
        suspension_reason = NULL,
        cancellation_reason = NULL,
        scheduled_cancellation_date = NULL,
        end_date = v_next_end,
        next_billing_date = v_next_end,
        payment_status = CASE WHEN sub.payment_status = 'overdue' THEN 'paid' ELSE sub.payment_status END,
        outstanding_balance_usd = CASE WHEN sub.payment_status = 'overdue' THEN 0 ELSE sub.outstanding_balance_usd END,
        last_payment_date = CASE WHEN sub.payment_status = 'overdue' THEN v_now ELSE sub.last_payment_date END,
        updated_at = v_now
    WHERE sub.id = v_sub.id;

    UPDATE public.organizations AS org
    SET subscription_status = 'active',
        access_blocked = FALSE,
        updated_at = v_now
    WHERE org.id = v_org.id;

    v_hist_action := 'reactivated';
    v_audit_action := 'SUBSCRIPTION_REACTIVATED';
    v_reason := COALESCE(v_reason, 'Business subscription reactivated and access restored cleanly.');

  ELSE
    -- 'update_policy': strictly billing policy toggles only
    UPDATE public.subscriptions AS sub
    SET block_when_unpaid = COALESCE(p_block_when_unpaid, sub.block_when_unpaid),
        manual_renewal_required = COALESCE(p_manual_renewal_required, sub.manual_renewal_required),
        expiration_notifications_enabled = COALESCE(p_expiration_notifications_enabled, sub.expiration_notifications_enabled),
        grace_period_days = COALESCE(LEAST(GREATEST(p_grace_period_days, 0), 90), sub.grace_period_days),
        updated_at = v_now
    WHERE sub.id = v_sub.id;

    v_hist_action := 'policy_updated';
    v_audit_action := 'SUBSCRIPTION_POLICY_UPDATED';
    v_reason := COALESCE(v_reason, 'Updated commercial billing policy settings.');
  END IF;

  SELECT * INTO v_sub FROM public.subscriptions s WHERE s.id = v_sub.id;

  INSERT INTO public.subscription_history (
    id, subscription_id, organization_id, organization_name, action,
    actor_id, actor_name, actor_role, reason, previous_values, new_values, created_at
  ) VALUES (
    'subh-' || encode(public.gen_random_bytes(8), 'hex'),
    v_sub.id, v_org.id, v_org.name, v_hist_action,
    v_admin.id, v_admin.display_name, v_admin.role, v_reason,
    v_prev_values,
    jsonb_build_object('status', v_sub.status, 'accessBlocked', v_sub.access_blocked, 'endDate', v_sub.end_date, 'revokedSessions', v_revoked),
    v_now
  );

  PERFORM public._audit_append_internal(
    NULL,
    v_org.id,
    v_org.domain,
    v_admin.id,
    v_admin.email,
    v_admin.role,
    v_audit_action,
    v_sub.id,
    v_reason,
    'subscription',
    jsonb_build_object('action', v_action, 'status', v_sub.status, 'accessBlocked', v_sub.access_blocked, 'revokedSessions', v_revoked)
  );

  RETURN QUERY SELECT v_sub.id, v_org.id, v_sub.status, v_sub.access_blocked, v_sub.end_date, v_sub.updated_at;
END;
$$;

-- 1.5 platform_record_manual_subscription_payment (from Migration 012)
CREATE OR REPLACE FUNCTION public.platform_record_manual_subscription_payment(
  p_organization_id TEXT,
  p_status TEXT,
  p_amount_usd NUMERIC DEFAULT NULL,
  p_payment_method TEXT DEFAULT 'wire_transfer',
  p_reason TEXT DEFAULT NULL,
  p_invoice_number TEXT DEFAULT NULL,
  p_payment_id TEXT DEFAULT NULL
)
RETURNS TABLE (
  payment_id TEXT,
  subscription_id TEXT,
  organization_id TEXT,
  status TEXT,
  amount_usd NUMERIC(12, 2),
  invoice_number TEXT,
  outstanding_balance_usd NUMERIC(12, 2)
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_claim RECORD;
  v_admin public.users%ROWTYPE;
  v_org public.organizations%ROWTYPE;
  v_sub public.subscriptions%ROWTYPE;
  v_clean_org_id TEXT;
  v_pay_status TEXT;
  v_method TEXT;
  v_amt NUMERIC(12, 2);
  v_reason TEXT;
  v_pay_id TEXT;
  v_invoice_no TEXT;
  v_next_outstanding NUMERIC(12, 2);
  v_audit_action TEXT;
  v_hist_action TEXT;
  v_now TIMESTAMPTZ := clock_timestamp();
BEGIN
  IF NOT public.app_is_platform_owner() THEN
    RAISE EXCEPTION 'PLATFORM_OWNER_REQUIRED' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_claim FROM public._app_verified_claim() LIMIT 1;
  IF NOT FOUND OR v_claim.user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATED_CONTEXT_REQUIRED' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_admin
  FROM public.users u
  WHERE u.id = v_claim.user_id
    AND u.organization_id = v_claim.organization_id
    AND u.role = 'platform:platform_admin'
    AND u.status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACTIVE_PLATFORM_ADMIN_REQUIRED' USING ERRCODE = '42501';
  END IF;

  v_clean_org_id := NULLIF(BTRIM(COALESCE(p_organization_id, '')), '');
  v_pay_status := LOWER(BTRIM(COALESCE(p_status, '')));
  v_method := LOWER(BTRIM(COALESCE(NULLIF(p_payment_method, ''), 'wire_transfer')));
  v_reason := NULLIF(BTRIM(COALESCE(p_reason, '')), '');

  IF v_clean_org_id IS NULL THEN
    RAISE EXCEPTION 'TARGET_ORGANIZATION_REQUIRED' USING ERRCODE = '22023';
  END IF;

  IF v_pay_status NOT IN ('paid', 'failed', 'overdue') THEN
    RAISE EXCEPTION 'INVALID_MANUAL_PAYMENT_STATUS: %', COALESCE(p_status, '<null>') USING ERRCODE = '22023';
  END IF;

  IF v_method NOT IN ('card', 'wire_transfer', 'invoice_net30', 'manual_entry') THEN
    RAISE EXCEPTION 'INVALID_PAYMENT_METHOD: %', COALESCE(p_payment_method, '<null>') USING ERRCODE = '22023';
  END IF;

  IF v_pay_status IN ('failed', 'overdue') AND (v_reason IS NULL OR LENGTH(v_reason) < 3) THEN
    RAISE EXCEPTION 'NON_EMPTY_REASON_REQUIRED' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_org FROM public.organizations o WHERE o.id = v_clean_org_id FOR UPDATE;
  SELECT * INTO v_sub FROM public.subscriptions s WHERE s.organization_id = v_clean_org_id FOR UPDATE;
  IF v_org.id IS NULL OR v_sub.id IS NULL OR v_org.domain = 'platform' THEN
    RAISE EXCEPTION 'CUSTOMER_SUBSCRIPTION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  v_amt := ROUND(
    COALESCE(
      p_amount_usd,
      CASE WHEN v_pay_status = 'paid' THEN COALESCE(NULLIF(v_sub.outstanding_balance_usd, 0), v_sub.contract_price_usd) ELSE v_sub.contract_price_usd END,
      0
    ),
    2
  );
  IF v_amt <= 0 THEN
    RAISE EXCEPTION 'INVALID_PAYMENT_AMOUNT: must be > 0' USING ERRCODE = '22023';
  END IF;

  v_pay_id := COALESCE(NULLIF(BTRIM(COALESCE(p_payment_id, '')), ''), 'pay-' || encode(public.gen_random_bytes(8), 'hex'));
  v_invoice_no := COALESCE(
    NULLIF(BTRIM(COALESCE(p_invoice_number, '')), ''),
    'INV-' || to_char(v_now AT TIME ZONE 'UTC', 'YYYY') || '-' || upper(encode(public.gen_random_bytes(4), 'hex'))
  );

  INSERT INTO public.subscription_payments (
    id, subscription_id, organization_id, amount_usd, currency, status,
    payment_method, method, provider, provider_transaction_id, invoice_number,
    notes, billing_period_start, billing_period_end, due_date, paid_at,
    recorded_by_id, recorded_by_name, created_at
  ) VALUES (
    v_pay_id, v_sub.id, v_org.id, v_amt,
    UPPER(COALESCE(NULLIF(BTRIM(v_sub.currency), ''), 'USD')),
    v_pay_status,
    v_method, v_method, 'manual', NULL, v_invoice_no,
    COALESCE(v_reason, CASE WHEN v_pay_status = 'paid' THEN 'Payment confirmed by Platform Owner.' ELSE 'Unpaid/failed balance recorded by Platform Owner.' END),
    v_sub.start_date, v_sub.end_date, v_now,
    CASE WHEN v_pay_status = 'paid' THEN v_now ELSE NULL END,
    v_admin.id, v_admin.display_name, v_now
  );

  IF v_pay_status = 'paid' THEN
    v_next_outstanding := GREATEST(0, COALESCE(v_sub.outstanding_balance_usd, 0) - v_amt);
    -- Never implicitly reactivate cancelled or suspended subscriptions on manual payment; require explicit reactivate RPC
    UPDATE public.subscriptions AS sub
    SET payment_status = 'paid',
        outstanding_balance_usd = v_next_outstanding,
        last_payment_date = v_now,
        status = CASE WHEN v_sub.status = 'pending_payment' THEN 'active' ELSE v_sub.status END,
        access_blocked = CASE
          WHEN v_sub.status IN ('cancelled', 'suspended') THEN TRUE
          WHEN v_sub.status = 'pending_payment' THEN FALSE
          ELSE v_sub.access_blocked
        END,
        updated_at = v_now
    WHERE sub.id = v_sub.id;

    IF v_sub.status = 'pending_payment' THEN
      UPDATE public.organizations AS org
      SET subscription_status = 'active',
          access_blocked = FALSE,
          updated_at = v_now
      WHERE org.id = v_org.id;
    END IF;

    v_hist_action := 'payment_recorded';
    v_audit_action := 'SUBSCRIPTION_PAYMENT_RECORDED';
    v_reason := COALESCE(v_reason, format('Confirmed manual payment of $%s.', v_amt));
  ELSE
    v_next_outstanding := COALESCE(v_sub.outstanding_balance_usd, 0) + v_amt;
    -- Never downgrade 'cancelled' or 'suspended' back to 'pending_payment'
    UPDATE public.subscriptions AS sub
    SET payment_status = v_pay_status,
        outstanding_balance_usd = v_next_outstanding,
        status = CASE
          WHEN v_sub.status IN ('cancelled', 'suspended') THEN v_sub.status
          WHEN sub.block_when_unpaid THEN 'pending_payment'
          ELSE v_sub.status
        END,
        access_blocked = CASE WHEN v_sub.status IN ('cancelled', 'suspended') OR sub.block_when_unpaid THEN TRUE ELSE v_sub.access_blocked END,
        updated_at = v_now
    WHERE sub.id = v_sub.id;

    IF v_sub.block_when_unpaid THEN
      UPDATE public.organizations AS org
      SET subscription_status = CASE WHEN v_sub.status IN ('cancelled', 'suspended') THEN v_sub.status ELSE 'pending_payment' END,
          access_blocked = TRUE,
          updated_at = v_now
      WHERE org.id = v_org.id;

      UPDATE public.user_sessions AS us
      SET revoked_at = v_now,
          revocation_reason = 'org_payment_overdue'
      WHERE us.organization_id = v_org.id
        AND us.revoked_at IS NULL;
    END IF;

    v_hist_action := CASE WHEN v_pay_status = 'failed' THEN 'payment_failed' ELSE 'marked_unpaid' END;
    v_audit_action := 'SUBSCRIPTION_PAYMENT_MARKED_UNPAID';
  END IF;

  INSERT INTO public.subscription_history (
    id, subscription_id, organization_id, organization_name, action,
    actor_id, actor_name, actor_role, reason, previous_values, new_values, created_at
  ) VALUES (
    'subh-' || encode(public.gen_random_bytes(8), 'hex'),
    v_sub.id, v_org.id, v_org.name, v_hist_action,
    v_admin.id, v_admin.display_name, v_admin.role, v_reason,
    jsonb_build_object('status', v_sub.status, 'paymentStatus', v_sub.payment_status, 'outstandingBalanceUsd', v_sub.outstanding_balance_usd),
    jsonb_build_object('paymentStatus', v_pay_status, 'outstandingBalanceUsd', v_next_outstanding, 'paymentId', v_pay_id),
    v_now
  );

  PERFORM public._audit_append_internal(
    NULL,
    v_org.id,
    v_org.domain,
    v_admin.id,
    v_admin.email,
    v_admin.role,
    v_audit_action,
    v_pay_id,
    v_reason,
    'payment',
    jsonb_build_object('paymentId', v_pay_id, 'status', v_pay_status, 'amountUsd', v_amt, 'invoiceNumber', v_invoice_no)
  );

  RETURN QUERY SELECT v_pay_id, v_sub.id, v_org.id, v_pay_status, v_amt, v_invoice_no, v_next_outstanding;
END;
$$;

-- ============================================================================
-- 2. Individual Ownership, Schema Lockdown & Least-Privilege Grants
--    (Preserves exact per-function ACLs established in migrations 007–012)
-- ============================================================================
ALTER FUNCTION public.auth_verify_and_consume_email_verification(TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.billing_create_checkout_intent(TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.platform_upsert_plan(TEXT, TEXT, NUMERIC, NUMERIC, INTEGER, INTEGER, BOOLEAN, BOOLEAN, NUMERIC, JSONB, JSONB, BOOLEAN) OWNER TO focus_definer;
ALTER FUNCTION public.platform_update_subscription_lifecycle(TEXT, TEXT, TEXT, INTEGER, TIMESTAMPTZ, INTEGER, TIMESTAMPTZ, BOOLEAN, BOOLEAN, BOOLEAN) OWNER TO focus_definer;
ALTER FUNCTION public.platform_record_manual_subscription_payment(TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT) OWNER TO focus_definer;

-- 2.1 public.auth_verify_and_consume_email_verification(TEXT) -> focus_app_runtime ONLY
REVOKE ALL ON FUNCTION public.auth_verify_and_consume_email_verification(TEXT) FROM PUBLIC, focus_webhook_runtime;
GRANT EXECUTE ON FUNCTION public.auth_verify_and_consume_email_verification(TEXT) TO focus_app_runtime;

-- 2.2 public.billing_create_checkout_intent(...) -> focus_app_runtime ONLY
REVOKE ALL ON FUNCTION public.billing_create_checkout_intent(TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT) FROM PUBLIC, focus_webhook_runtime;
GRANT EXECUTE ON FUNCTION public.billing_create_checkout_intent(TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT) TO focus_app_runtime;

-- 2.3 public.platform_upsert_plan(...) -> focus_app_runtime ONLY
REVOKE ALL ON FUNCTION public.platform_upsert_plan(TEXT, TEXT, NUMERIC, NUMERIC, INTEGER, INTEGER, BOOLEAN, BOOLEAN, NUMERIC, JSONB, JSONB, BOOLEAN) FROM PUBLIC, focus_webhook_runtime;
GRANT EXECUTE ON FUNCTION public.platform_upsert_plan(TEXT, TEXT, NUMERIC, NUMERIC, INTEGER, INTEGER, BOOLEAN, BOOLEAN, NUMERIC, JSONB, JSONB, BOOLEAN) TO focus_app_runtime;

-- 2.4 public.platform_update_subscription_lifecycle(...) -> focus_app_runtime ONLY
REVOKE ALL ON FUNCTION public.platform_update_subscription_lifecycle(TEXT, TEXT, TEXT, INTEGER, TIMESTAMPTZ, INTEGER, TIMESTAMPTZ, BOOLEAN, BOOLEAN, BOOLEAN) FROM PUBLIC, focus_webhook_runtime;
GRANT EXECUTE ON FUNCTION public.platform_update_subscription_lifecycle(TEXT, TEXT, TEXT, INTEGER, TIMESTAMPTZ, INTEGER, TIMESTAMPTZ, BOOLEAN, BOOLEAN, BOOLEAN) TO focus_app_runtime;

-- 2.5 public.platform_record_manual_subscription_payment(...) -> focus_app_runtime ONLY
REVOKE ALL ON FUNCTION public.platform_record_manual_subscription_payment(TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, focus_webhook_runtime;
GRANT EXECUTE ON FUNCTION public.platform_record_manual_subscription_payment(TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT) TO focus_app_runtime;

SET LOCAL ROLE focus_migrator;
REVOKE CREATE ON SCHEMA public FROM focus_definer;

-- ============================================================================
-- 3. Migration Record & Fail-Closed Post-Migration Assertions
-- ============================================================================
INSERT INTO public.schema_migrations (version, name)
VALUES (13, '013_stage2b3_plpgsql_column_qualification')
ON CONFLICT (version) DO NOTHING;

DO $$
DECLARE
  v_missing_rls TEXT;
  v_invalid_plans TEXT;
  v_leftover_deploy_policies TEXT;
  v_bad_runtime_writes TEXT;
  v_bad_webhook_grants TEXT;
  v_fn_sig TEXT;
  v_fn_name TEXT;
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

  SELECT string_agg(p.tier, ', ')
  INTO v_invalid_plans
  FROM (VALUES ('starter'), ('growth'), ('enterprise')) AS req(tier)
  LEFT JOIN public.platform_plans p ON p.tier = req.tier
  WHERE p.tier IS NULL
     OR NOT public._canonical_plan_features_valid(p.tier, p.features);

  IF v_invalid_plans IS NOT NULL THEN
    RAISE EXCEPTION 'Post-migration check failed: canonical platform_plans feature parity failed for tiers: %', v_invalid_plans;
  END IF;

  SELECT string_agg(schemaname || '.' || tablename || '.' || policyname, ', ')
  INTO v_leftover_deploy_policies
  FROM pg_policies
  WHERE schemaname = 'public'
    AND policyname LIKE '\_deploy\_%' ESCAPE '\';

  IF v_leftover_deploy_policies IS NOT NULL THEN
    RAISE EXCEPTION 'Post-migration check failed: temporary deploy policies remain: %', v_leftover_deploy_policies;
  END IF;

  SELECT string_agg(tbl, ', ')
  INTO v_bad_runtime_writes
  FROM unnest(ARRAY[
    'public.subscriptions',
    'public.organizations',
    'public.subscription_payments',
    'public.subscription_contracts',
    'public.subscription_history',
    'public.platform_plans',
    'public.temporary_entitlement_grants',
    'public.additional_seat_purchases',
    'public.entitlement_violations',
    'public.billing_checkout_intents'
  ]) AS tbl
  WHERE has_table_privilege('focus_app_runtime', tbl, 'INSERT')
     OR has_table_privilege('focus_app_runtime', tbl, 'UPDATE')
     OR has_table_privilege('focus_app_runtime', tbl, 'DELETE');

  IF v_bad_runtime_writes IS NOT NULL THEN
    RAISE EXCEPTION 'Post-migration check failed: focus_app_runtime retained direct write privileges on: %', v_bad_runtime_writes;
  END IF;

  SELECT string_agg(tbl, ', ')
  INTO v_bad_webhook_grants
  FROM unnest(ARRAY[
    'public.subscriptions',
    'public.organizations',
    'public.subscription_payments',
    'public.subscription_contracts',
    'public.subscription_history',
    'public.platform_plans',
    'public.temporary_entitlement_grants',
    'public.additional_seat_purchases',
    'public.entitlement_violations',
    'public.billing_checkout_intents'
  ]) AS tbl
  WHERE has_table_privilege('focus_webhook_runtime', tbl, 'SELECT')
     OR has_table_privilege('focus_webhook_runtime', tbl, 'INSERT')
     OR has_table_privilege('focus_webhook_runtime', tbl, 'UPDATE')
     OR has_table_privilege('focus_webhook_runtime', tbl, 'DELETE');

  IF v_bad_webhook_grants IS NOT NULL THEN
    RAISE EXCEPTION 'Post-migration check failed: focus_webhook_runtime retained direct table grants on: %', v_bad_webhook_grants;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'subscription_history'
      AND t.tgname = 'trg_subscription_history_immutable'
      AND NOT t.tgisinternal
  ) THEN
    RAISE EXCEPTION 'Post-migration check failed: trg_subscription_history_immutable missing on public.subscription_history.';
  END IF;

  -- Verify all 5 updated RPCs retain SECURITY DEFINER, focus_definer owner, safe search_path, and strict app-runtime-only ACLs
  FOREACH v_fn_sig IN ARRAY ARRAY[
    'public.auth_verify_and_consume_email_verification(TEXT)',
    'public.billing_create_checkout_intent(TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT)',
    'public.platform_upsert_plan(TEXT, TEXT, NUMERIC, NUMERIC, INTEGER, INTEGER, BOOLEAN, BOOLEAN, NUMERIC, JSONB, JSONB, BOOLEAN)',
    'public.platform_update_subscription_lifecycle(TEXT, TEXT, TEXT, INTEGER, TIMESTAMPTZ, INTEGER, TIMESTAMPTZ, BOOLEAN, BOOLEAN, BOOLEAN)',
    'public.platform_record_manual_subscription_payment(TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT)'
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
      RAISE EXCEPTION 'Post-migration check failed: % lost SECURITY DEFINER, focus_definer owner, or hardened search_path.', v_fn_sig;
    END IF;

    IF has_function_privilege('public', v_fn_sig, 'EXECUTE')
       OR has_function_privilege('focus_webhook_runtime', v_fn_sig, 'EXECUTE')
       OR has_function_privilege('focus_migrator', v_fn_sig, 'EXECUTE')
       OR NOT has_function_privilege('focus_app_runtime', v_fn_sig, 'EXECUTE') THEN
      RAISE EXCEPTION 'Post-migration check failed: % ACL mismatch across PUBLIC / focus_webhook_runtime / focus_migrator / focus_app_runtime.', v_fn_sig;
    END IF;
  END LOOP;

  -- Confirm no duplicate overloaded signatures were accidentally created
  FOREACH v_fn_name IN ARRAY ARRAY[
    'auth_verify_and_consume_email_verification',
    'billing_create_checkout_intent',
    'platform_upsert_plan',
    'platform_update_subscription_lifecycle',
    'platform_record_manual_subscription_payment'
  ]
  LOOP
    IF (
      SELECT COUNT(*)
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname = v_fn_name
    ) <> 1 THEN
      RAISE EXCEPTION 'Post-migration check failed: unexpected overload count for public.%', v_fn_name;
    END IF;
  END LOOP;
END $$;

COMMIT;
