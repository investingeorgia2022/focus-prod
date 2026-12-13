-- ============================================================================
-- FOCUS Rewards — PostgreSQL Migration 011 (Stage 2B.2):
--   Normal-Renewal Duplicate Transaction Settlement Fix,
--   Checkout Intent Event Timestamp Lower-Bound Enforcement,
--   Checkout Intent Provider Correlation Preparation, and
--   Commercial Table Runtime Privilege Lockdown + Narrow Audited RPCs
--
-- Strictly additive migration preserving 001–010 history and existing data.
-- Execution role: focus_migrator (within a single transaction).
-- Do NOT weaken RLS, FORCE ROW LEVEL SECURITY, or Platform Owner privacy walls.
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
    RAISE EXCEPTION 'Migration 011 must execute as focus_migrator (run SET ROLE focus_migrator first). Current role: %', CURRENT_USER;
  END IF;

  FOREACH r_name IN ARRAY ARRAY['focus_migrator', 'focus_definer', 'focus_app_runtime', 'focus_webhook_runtime']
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

  IF NOT EXISTS (SELECT 1 FROM public.schema_migrations WHERE version = 10) THEN
    RAISE EXCEPTION 'Migration 010 prerequisite missing from schema_migrations. Apply 001-010 first.';
  END IF;
END $$;

-- ============================================================================
-- 1. Checkout Intent Provider Correlation Preparation
--    Prepares provider session / payment-intent correlation with strict NULL
--    or non-empty safety and provider-scoped unique partial indexes.
-- ============================================================================
ALTER TABLE IF EXISTS public.billing_checkout_intents
  ADD COLUMN IF NOT EXISTS provider_checkout_session_id TEXT,
  ADD COLUMN IF NOT EXISTS provider_payment_intent_id TEXT;

DO $$
DECLARE
  c_name TEXT;
BEGIN
  FOR c_name IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    WHERE rel.relnamespace = 'public'::regnamespace
      AND rel.relname = 'billing_checkout_intents'
      AND con.contype = 'c'
      AND con.conname IN (
        'billing_checkout_intents_provider_checkout_session_id_nonempty',
        'billing_checkout_intents_provider_payment_intent_id_nonempty'
      )
  LOOP
    EXECUTE format('ALTER TABLE public.billing_checkout_intents DROP CONSTRAINT %I', c_name);
  END LOOP;
END $$;

ALTER TABLE public.billing_checkout_intents
  ADD CONSTRAINT billing_checkout_intents_provider_checkout_session_id_nonempty
    CHECK (provider_checkout_session_id IS NULL OR BTRIM(provider_checkout_session_id) <> ''),
  ADD CONSTRAINT billing_checkout_intents_provider_payment_intent_id_nonempty
    CHECK (provider_payment_intent_id IS NULL OR BTRIM(provider_payment_intent_id) <> '');

CREATE UNIQUE INDEX IF NOT EXISTS idx_billing_intents_provider_session_unique
  ON public.billing_checkout_intents (provider, provider_checkout_session_id)
  WHERE provider_checkout_session_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_billing_intents_provider_payment_intent_unique
  ON public.billing_checkout_intents (provider, provider_payment_intent_id)
  WHERE provider_payment_intent_id IS NOT NULL;

-- ============================================================================
-- 2. Register Subscription Policy Audit Action in Catalog
-- ============================================================================
ALTER TABLE public.audit_action_catalog NO FORCE ROW LEVEL SECURITY;

INSERT INTO public.audit_action_catalog (
  action_code, audit_scope, emitter_class, allowed_actor_roles, require_matching_org, description, delegable_custom_permissions
) VALUES (
  'SUBSCRIPTION_POLICY_UPDATED',
  'platform_commercial',
  'authenticated',
  ARRAY['platform:platform_admin'],
  FALSE,
  'Commercial subscription billing policy flags updated by Platform Owner',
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
-- 3. Commercial Table Privilege Lockdown & RLS Tightening
--    Targets:
--      - subscriptions
--      - organizations
--      - subscription_payments
--      - subscription_contracts
--      - subscription_history
--      - platform_plans
--      - temporary_entitlement_grants
--
--    focus_app_runtime receives SELECT-only (under strict RLS).
--    ALL mutations are restricted exclusively to narrow, audited SECURITY DEFINER
--    RPCs owned by focus_definer (plus focus_webhook_runtime for webhooks).
-- ============================================================================
REVOKE INSERT, UPDATE, DELETE ON TABLE
  public.subscriptions,
  public.organizations,
  public.subscription_payments,
  public.subscription_contracts,
  public.subscription_history,
  public.platform_plans,
  public.temporary_entitlement_grants
FROM PUBLIC, focus_app_runtime, focus_webhook_runtime;

GRANT SELECT ON TABLE
  public.subscriptions,
  public.organizations,
  public.subscription_payments,
  public.subscription_contracts,
  public.subscription_history,
  public.platform_plans,
  public.temporary_entitlement_grants
TO focus_app_runtime;

-- Enforce minimal focus_definer table grants (zero DELETE on commercial ledger/history/grant tables)
REVOKE ALL ON TABLE
  public.subscriptions,
  public.organizations,
  public.subscription_payments,
  public.subscription_contracts,
  public.subscription_history,
  public.platform_plans,
  public.temporary_entitlement_grants
FROM focus_definer;

GRANT SELECT, INSERT, UPDATE ON TABLE
  public.subscriptions,
  public.organizations,
  public.subscription_contracts,
  public.platform_plans,
  public.temporary_entitlement_grants
TO focus_definer;

GRANT SELECT, INSERT ON TABLE
  public.subscription_payments,
  public.subscription_history
TO focus_definer;

-- Tighten RLS WITH CHECK across all 7 commercial tables strictly to focus_definer
DROP POLICY IF EXISTS organizations_commercial_policy ON public.organizations;
CREATE POLICY organizations_commercial_policy ON public.organizations
  USING (
    CURRENT_USER = 'focus_definer'
    OR public.app_is_platform_owner()
    OR id = public.app_current_org_id()
  )
  WITH CHECK (
    CURRENT_USER = 'focus_definer'
  );

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'subscriptions',
    'subscription_payments',
    'subscription_contracts',
    'subscription_history'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS commercial_tenant_policy ON public.%I', tbl);
    EXECUTE format(
      'CREATE POLICY commercial_tenant_policy ON public.%I
       USING (
         CURRENT_USER = ''focus_definer''
         OR public.app_is_platform_owner()
         OR organization_id = public.app_current_org_id()
       )
       WITH CHECK (
         CURRENT_USER = ''focus_definer''
       )',
      tbl
    );
  END LOOP;
END $$;

DROP POLICY IF EXISTS rls_temp_grants_tenant ON public.temporary_entitlement_grants;
CREATE POLICY rls_temp_grants_tenant ON public.temporary_entitlement_grants
  USING (
    CURRENT_USER = 'focus_definer'
    OR public.app_is_platform_owner()
    OR organization_id = public.app_current_org_id()
  )
  WITH CHECK (
    CURRENT_USER = 'focus_definer'
  );

DROP POLICY IF EXISTS platform_plans_read_all ON public.platform_plans;
CREATE POLICY platform_plans_read_all ON public.platform_plans
  FOR SELECT
  USING (TRUE);

DROP POLICY IF EXISTS platform_plans_write_platform_owner ON public.platform_plans;
DROP POLICY IF EXISTS platform_plans_write_definer_only ON public.platform_plans;
CREATE POLICY platform_plans_write_definer_only ON public.platform_plans
  FOR ALL
  USING (
    CURRENT_USER = 'focus_definer'
    OR public.app_is_platform_owner()
  )
  WITH CHECK (
    CURRENT_USER = 'focus_definer'
  );

-- ============================================================================
-- 4. SECURITY DEFINER Functions (Owned Exclusively by focus_definer)
-- ============================================================================
GRANT CREATE ON SCHEMA public TO focus_definer;
SET LOCAL ROLE focus_definer;

-- 4.1 Hardened Idempotent Webhook Outcome State Machine (v2)
--
-- EXACT TIMESTAMP SEMANTICS (Verified Event Flow):
--   Let v_server_now := clock_timestamp() and v_event_ts := COALESCE(p_occurred_at, v_server_now).
--   Let c_event_ts_skew := INTERVAL '5 minutes' and c_late_delivery_grace := INTERVAL '1 hour'.
--   1. Future-clock upper bound (all webhook events):
--        v_event_ts <= v_server_now + 5 minutes
--      Rejects fabricated/future timestamps beyond 5 minutes clock skew.
--   2. Pre-creation lower bound (pending checkout intents & seat purchases):
--        v_event_ts >= intent.created_at - 5 minutes
--      Rejects stale/backdated provider events preceding checkout intent creation.
--   3. 24-hour intent expiry bound (pending checkout intents):
--        v_event_ts <= intent.expires_at
--      Payments initiated after the 24h checkout intent expiry ALWAYS fail closed.
--   4. Bounded 1-hour late-delivery grace window (pending checkout intents):
--        v_server_now <= intent.expires_at + 1 hour
--      A payment that legitimately occurred at or before intent.expires_at may still
--      be delivered within 1 hour of expiry; deliveries past 1 hour ALWAYS fail closed.
--
-- NORMAL-RENEWAL DUPLICATE SETTLEMENT GUARANTEE:
--   For all paid settlement events ('payment.succeeded', 'invoice.paid', 'subscription.renewed'):
--     - A non-empty provider_transaction_id is mandatory.
--     - Positive payment amount (> 0) and exact currency parity with subscription.currency
--       are enforced BEFORE any state change.
--     - Transaction-scoped advisory lock on ('billing_tx:' || provider || ':' || tx_id)
--       is acquired strictly BEFORE organizations/subscriptions locks to serialize
--       concurrent events carrying the same provider_transaction_id across different
--       external_event_ids without deadlock.
--     - public.subscription_payments (and additional_seat_purchases) are inspected FOR UPDATE
--       BEFORE mutating ANY subscription period, organization record, contract version,
--       history entry, payment record, or audit log.
--     - Already-settled matching paid transactions return deterministic applied = FALSE
--       with zero secondary side effects; cross-org or conflicting status replays fail closed.
CREATE OR REPLACE FUNCTION public.billing_apply_verified_webhook_outcome_v2(
  p_provider TEXT,
  p_external_event_id TEXT,
  p_event_type TEXT,
  p_organization_id TEXT,
  p_payment_id TEXT,
  p_amount_usd NUMERIC,
  p_currency TEXT DEFAULT 'USD',
  p_provider_transaction_id TEXT DEFAULT NULL,
  p_invoice_number TEXT DEFAULT NULL,
  p_receipt_url TEXT DEFAULT NULL,
  p_provider_customer_id TEXT DEFAULT NULL,
  p_provider_subscription_id TEXT DEFAULT NULL,
  p_failure_reason TEXT DEFAULT NULL,
  p_occurred_at TIMESTAMPTZ DEFAULT NOW(),
  p_billing_cycle TEXT DEFAULT NULL,
  p_plan_tier TEXT DEFAULT NULL,
  p_additional_seats INTEGER DEFAULT NULL,
  p_seat_purchase_id TEXT DEFAULT NULL,
  p_pending_upgrade_id TEXT DEFAULT NULL,
  p_extend_cycle BOOLEAN DEFAULT FALSE,
  p_revoke_access_on_refund BOOLEAN DEFAULT FALSE
)
RETURNS TABLE (
  applied BOOLEAN,
  subscription_status TEXT,
  payment_status TEXT,
  revoked_sessions INTEGER,
  effective_seat_limit INTEGER,
  effective_plan_tier TEXT
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_provider TEXT;
  v_provider_tx_id TEXT;
  v_whk public.payment_webhook_events%ROWTYPE;
  v_org public.organizations%ROWTYPE;
  v_sub public.subscriptions%ROWTYPE;
  v_existing_pay public.subscription_payments%ROWTYPE;
  v_existing_seat_tx public.additional_seat_purchases%ROWTYPE;
  v_seat_purchase public.additional_seat_purchases%ROWTYPE;
  v_intent public.billing_checkout_intents%ROWTYPE;
  v_pricing RECORD;
  v_server_now TIMESTAMPTZ := clock_timestamp();
  v_event_ts TIMESTAMPTZ;
  v_now TIMESTAMPTZ;
  v_base_end TIMESTAMPTZ;
  v_next_end TIMESTAMPTZ;
  v_amt NUMERIC(12, 2);
  v_expected_amt NUMERIC(12, 2);
  v_sub_currency TEXT;
  v_clean_currency TEXT;
  v_retries INTEGER;
  v_next_retry TIMESTAMPTZ;
  v_revoked INTEGER := 0;
  v_audit_action TEXT;
  v_audit_summary TEXT;
  v_invoice_no TEXT;
  v_pay_id TEXT;
  v_cycle TEXT;
  v_target_tier TEXT;
  v_target_seats INTEGER;
  v_seat_delta INTEGER := 0;
  v_req_seat_id TEXT;
  v_req_upgrade_id TEXT;
  v_pending_match BOOLEAN := FALSE;
  v_downgrade_due BOOLEAN := FALSE;
  v_late_delivery BOOLEAN := FALSE;
  v_next_contract_ver INTEGER;
  v_occupied_seats INTEGER;
  v_active_sub_status TEXT;
  c_event_ts_skew CONSTANT INTERVAL := INTERVAL '5 minutes';
  c_late_delivery_grace CONSTANT INTERVAL := INTERVAL '1 hour';
BEGIN
  v_provider := LOWER(BTRIM(COALESCE(p_provider, '')));
  v_provider_tx_id := NULLIF(BTRIM(COALESCE(p_provider_transaction_id, '')), '');
  v_event_ts := COALESCE(p_occurred_at, v_server_now);
  v_now := v_event_ts;

  IF v_provider NOT IN ('stripe', 'paddle', 'tranzila') THEN
    RAISE EXCEPTION 'INVALID_WEBHOOK_PROVIDER' USING ERRCODE = '22023';
  END IF;

  IF v_event_ts > v_server_now + c_event_ts_skew THEN
    RAISE EXCEPTION 'INVALID_WEBHOOK_EVENT_TIMESTAMP' USING ERRCODE = '22023';
  END IF;

  -- Deterministic deadlock-free lock order:
  --   1) payment_webhook_events
  --   2) transaction-scoped billing_tx advisory lock (when provider_transaction_id supplied)
  --   3) organizations -> 4) subscriptions
  SELECT *
  INTO v_whk
  FROM public.payment_webhook_events w
  WHERE w.provider = v_provider
    AND w.external_event_id = p_external_event_id
    AND w.organization_id = p_organization_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'UNCLAIMED_WEBHOOK_EVENT' USING ERRCODE = '42501';
  END IF;

  IF v_provider_tx_id IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('billing_tx:' || v_provider || ':' || v_provider_tx_id)::BIGINT);
  END IF;

  SELECT * INTO v_org FROM public.organizations o WHERE o.id = p_organization_id FOR UPDATE;
  SELECT * INTO v_sub FROM public.subscriptions s WHERE s.organization_id = p_organization_id FOR UPDATE;
  IF v_org.id IS NULL OR v_sub.id IS NULL THEN
    RAISE EXCEPTION 'WEBHOOK_ORG_OR_SUB_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  -- True per-event idempotency guard: already-applied external_event_id returns deterministically
  IF v_whk.applied_outcome_at IS NOT NULL THEN
    RETURN QUERY SELECT FALSE, v_sub.status, v_sub.payment_status, 0, v_sub.seat_limit, v_sub.plan_tier;
    RETURN;
  END IF;

  v_amt := ROUND(COALESCE(p_amount_usd, 0), 2);
  v_sub_currency := UPPER(COALESCE(NULLIF(BTRIM(v_sub.currency), ''), 'USD'));
  v_clean_currency := COALESCE(NULLIF(UPPER(BTRIM(p_currency)), ''), v_sub_currency);
  v_cycle := LOWER(BTRIM(COALESCE(NULLIF(p_billing_cycle, ''), v_sub.billing_cycle)));
  IF v_cycle NOT IN ('monthly', 'quarterly', 'annual') THEN
    v_cycle := v_sub.billing_cycle;
  END IF;

  v_req_seat_id := NULLIF(BTRIM(COALESCE(p_seat_purchase_id, '')), '');
  v_req_upgrade_id := NULLIF(BTRIM(COALESCE(p_pending_upgrade_id, '')), '');

  IF v_req_seat_id IS NOT NULL AND v_req_upgrade_id IS NOT NULL THEN
    RAISE EXCEPTION 'INVALID_WEBHOOK_INTENT_COMBINATION' USING ERRCODE = '22023';
  END IF;

  IF p_event_type IN ('payment.succeeded', 'invoice.paid', 'subscription.renewed') THEN
    -- Strict pre-settlement validation of transaction identity, positive amount & subscription currency
    IF v_provider_tx_id IS NULL THEN
      RAISE EXCEPTION 'PROVIDER_TRANSACTION_ID_REQUIRED' USING ERRCODE = '22023';
    END IF;

    IF v_amt <= 0 THEN
      RAISE EXCEPTION 'INVALID_PAYMENT_AMOUNT: must be > 0, got %', v_amt USING ERRCODE = '22023';
    END IF;

    IF v_clean_currency <> v_sub_currency THEN
      RAISE EXCEPTION 'SUBSCRIPTION_CURRENCY_MISMATCH: expected %, got %', v_sub_currency, v_clean_currency USING ERRCODE = '22023';
    END IF;

    -- CRITICAL DUPLICATE-TRANSACTION CHECK BEFORE ANY SUBSCRIPTION / CONTRACT / HISTORY / PAYMENT MUTATION:
    -- Detects any already-settled (provider, provider_transaction_id) across distinct external_event_ids.
    SELECT * INTO v_existing_pay
    FROM public.subscription_payments sp
    WHERE sp.provider = v_provider
      AND sp.provider_transaction_id = v_provider_tx_id
    FOR UPDATE;

    IF FOUND THEN
      IF v_existing_pay.organization_id = v_org.id
         AND v_existing_pay.subscription_id = v_sub.id
         AND v_existing_pay.status = 'paid' THEN
        UPDATE public.payment_webhook_events
        SET applied_outcome_at = v_server_now,
            outcome_status = v_sub.status
        WHERE id = v_whk.id;
        RETURN QUERY SELECT FALSE, v_sub.status, v_sub.payment_status, 0, v_sub.seat_limit, v_sub.plan_tier;
        RETURN;
      ELSE
        RAISE EXCEPTION 'CONFLICTING_PROVIDER_TRANSACTION_ID: %/% already settled for org=% status=%',
          v_provider, v_provider_tx_id, v_existing_pay.organization_id, v_existing_pay.status
          USING ERRCODE = '23505';
      END IF;
    END IF;

    SELECT * INTO v_existing_seat_tx
    FROM public.additional_seat_purchases sp
    WHERE sp.provider = v_provider
      AND sp.provider_transaction_id = v_provider_tx_id
    FOR UPDATE;

    IF FOUND THEN
      IF v_existing_seat_tx.organization_id = v_org.id
         AND v_existing_seat_tx.subscription_id = v_sub.id
         AND v_existing_seat_tx.payment_status = 'paid' THEN
        UPDATE public.payment_webhook_events
        SET applied_outcome_at = v_server_now,
            outcome_status = v_sub.status
        WHERE id = v_whk.id;
        RETURN QUERY SELECT FALSE, v_sub.status, v_sub.payment_status, 0, v_sub.seat_limit, v_sub.plan_tier;
        RETURN;
      ELSE
        RAISE EXCEPTION 'CONFLICTING_SEAT_TRANSACTION_ID: %/% already recorded for org=% status=%',
          v_provider, v_provider_tx_id, v_existing_seat_tx.organization_id, v_existing_seat_tx.payment_status
          USING ERRCODE = '23505';
      END IF;
    END IF;

    -- Determine whether this verified payment settles:
    -- (A) an additional Enterprise seat purchase
    IF v_req_seat_id IS NOT NULL OR COALESCE(p_additional_seats, 0) > 0 THEN
      IF v_req_upgrade_id IS NOT NULL THEN
        RAISE EXCEPTION 'INVALID_WEBHOOK_INTENT_COMBINATION' USING ERRCODE = '22023';
      END IF;

      SELECT * INTO v_pricing FROM public._billing_compute_canonical_pricing(v_sub.plan_tier, v_sub.seat_limit, v_sub.billing_cycle);
      IF NOT v_pricing.allows_additional_seats THEN
        RAISE EXCEPTION 'ENTERPRISE_REQUIRED_FOR_SEAT_EXPANSION' USING ERRCODE = '42501';
      END IF;

      IF v_req_seat_id IS NOT NULL THEN
        SELECT * INTO v_seat_purchase
        FROM public.additional_seat_purchases sp
        WHERE sp.id = v_req_seat_id
          AND sp.organization_id = v_org.id
        FOR UPDATE;

        IF NOT FOUND THEN
          RAISE EXCEPTION 'SEAT_PURCHASE_INTENT_NOT_FOUND' USING ERRCODE = 'P0002';
        END IF;

        SELECT * INTO v_intent
        FROM public.billing_checkout_intents i
        WHERE i.id = v_req_seat_id
          AND i.organization_id = v_org.id
          AND i.subscription_id = v_sub.id
          AND i.intent_kind = 'seat_expansion'
        FOR UPDATE;

        -- Duplicate settlement across distinct external_event_ids: return deterministic already-applied result
        IF v_seat_purchase.payment_status = 'paid' AND v_seat_purchase.activated_at IS NOT NULL THEN
          UPDATE public.payment_webhook_events
          SET applied_outcome_at = v_server_now,
              outcome_status = v_sub.status
          WHERE id = v_whk.id;
          RETURN QUERY SELECT FALSE, v_sub.status, v_sub.payment_status, 0, v_sub.seat_limit, v_sub.plan_tier;
          RETURN;
        END IF;

        IF v_seat_purchase.payment_status IN ('cancelled', 'failed')
           OR (v_intent.id IS NOT NULL AND v_intent.status IN ('cancelled', 'superseded')) THEN
          RAISE EXCEPTION 'SEAT_PURCHASE_INTENT_NOT_ACTIVE' USING ERRCODE = '42501';
        END IF;

        IF v_seat_purchase.provider IS NOT NULL AND v_seat_purchase.provider <> v_provider THEN
          RAISE EXCEPTION 'SEAT_PURCHASE_PROVIDER_MISMATCH: expected %, got %', v_seat_purchase.provider, v_provider USING ERRCODE = '42501';
        END IF;

        -- Pre-creation event timestamp lower bound on seat purchase / checkout intent
        IF v_intent.id IS NOT NULL THEN
          IF v_intent.provider <> v_provider THEN
            RAISE EXCEPTION 'SEAT_PURCHASE_PROVIDER_MISMATCH: expected %, got %', v_intent.provider, v_provider USING ERRCODE = '42501';
          END IF;
          IF v_clean_currency <> v_intent.currency THEN
            RAISE EXCEPTION 'SEAT_PURCHASE_CURRENCY_MISMATCH: expected %, got %', v_intent.currency, v_clean_currency USING ERRCODE = '22023';
          END IF;
          IF v_event_ts < v_intent.created_at - c_event_ts_skew THEN
            RAISE EXCEPTION 'PENDING_CHECKOUT_EVENT_BEFORE_CREATION: event_at=% precedes intent created_at=%',
              v_event_ts, v_intent.created_at USING ERRCODE = '22023';
          END IF;
          IF v_intent.status = 'expired'
             OR v_event_ts > v_intent.expires_at
             OR v_server_now > v_intent.expires_at + c_late_delivery_grace THEN
            RAISE EXCEPTION 'SEAT_PURCHASE_INTENT_EXPIRED: %', v_req_seat_id USING ERRCODE = '42501';
          END IF;
          IF v_server_now > v_intent.expires_at THEN
            v_late_delivery := TRUE;
          END IF;
        ELSIF v_event_ts < v_seat_purchase.created_at - c_event_ts_skew THEN
          RAISE EXCEPTION 'PENDING_CHECKOUT_EVENT_BEFORE_CREATION: event_at=% precedes seat purchase created_at=%',
            v_event_ts, v_seat_purchase.created_at USING ERRCODE = '22023';
        END IF;

        IF v_amt < v_seat_purchase.total_amount_usd THEN
          RAISE EXCEPTION 'INSUFFICIENT_PAYMENT_AMOUNT: expected >= %, got %', v_seat_purchase.total_amount_usd, v_amt USING ERRCODE = '22023';
        END IF;

        v_seat_delta := v_seat_purchase.seat_delta;

        UPDATE public.additional_seat_purchases
        SET payment_status = 'paid',
            provider = v_provider,
            provider_transaction_id = v_provider_tx_id,
            activated_at = v_now
        WHERE id = v_seat_purchase.id;

        IF v_intent.id IS NOT NULL THEN
          UPDATE public.billing_checkout_intents
          SET status = 'activated',
              activated_by_event_id = p_external_event_id,
              activated_at = v_server_now,
              updated_at = v_server_now
          WHERE id = v_intent.id;
        END IF;
      ELSE
        -- Provider-initiated direct seat add-on (canonical Enterprise rate)
        v_seat_delta := p_additional_seats;
        v_expected_amt := CASE v_sub.billing_cycle
          WHEN 'annual' THEN ROUND(v_seat_delta * GREATEST(v_pricing.per_extra_seat_usd, 4.00) * 12 * 0.90, 2)
          WHEN 'quarterly' THEN ROUND(v_seat_delta * GREATEST(v_pricing.per_extra_seat_usd, 4.00) * 3, 2)
          ELSE ROUND(v_seat_delta * GREATEST(v_pricing.per_extra_seat_usd, 4.00), 2)
        END;
        IF v_amt < v_expected_amt THEN
          RAISE EXCEPTION 'INSUFFICIENT_PAYMENT_AMOUNT: expected >= %, got %', v_expected_amt, v_amt USING ERRCODE = '22023';
        END IF;

        INSERT INTO public.additional_seat_purchases (
          id, organization_id, subscription_id, seat_delta, unit_price_usd, total_amount_usd,
          billing_cycle, payment_status, provider, provider_transaction_id, activated_at,
          authorized_by_id, authorized_by_name, reason, created_at
        ) VALUES (
          'seat-' || encode(public.gen_random_bytes(8), 'hex'),
          v_org.id, v_sub.id, v_seat_delta, GREATEST(v_pricing.per_extra_seat_usd, 4.00), v_amt,
          v_sub.billing_cycle, 'paid', v_provider, v_provider_tx_id, v_now,
          'system-webhook', upper(v_provider) || ' Verified Webhook',
          format('Verified %s seat pack webhook (%s)', v_provider, p_external_event_id), v_now
        );
      END IF;

      v_target_seats := LEAST(25000, v_sub.seat_limit + v_seat_delta);
      SELECT * INTO v_pricing FROM public._billing_compute_canonical_pricing(v_sub.plan_tier, v_target_seats, v_sub.billing_cycle);

      v_next_end := CASE
        WHEN COALESCE(p_extend_cycle, FALSE) THEN
          GREATEST(v_now, COALESCE(v_sub.end_date, v_now)) + CASE v_sub.billing_cycle
            WHEN 'annual' THEN INTERVAL '365 days'
            WHEN 'quarterly' THEN INTERVAL '90 days'
            ELSE INTERVAL '30 days'
          END
        ELSE COALESCE(v_sub.end_date, v_now + INTERVAL '30 days')
      END;

      v_invoice_no := COALESCE(
        NULLIF(BTRIM(p_invoice_number), ''),
        'INV-' || to_char(v_now AT TIME ZONE 'UTC', 'YYYY') || '-' || upper(encode(public.gen_random_bytes(4), 'hex'))
      );
      IF EXISTS (SELECT 1 FROM public.subscription_payments sp WHERE sp.invoice_number = v_invoice_no) THEN
        v_invoice_no := v_invoice_no || '-' || upper(encode(public.gen_random_bytes(2), 'hex'));
      END IF;
      v_pay_id := COALESCE(NULLIF(BTRIM(p_payment_id), ''), 'pay-' || encode(public.gen_random_bytes(8), 'hex'));
      IF EXISTS (SELECT 1 FROM public.subscription_payments sp WHERE sp.id = v_pay_id) THEN
        v_pay_id := v_pay_id || '-' || encode(public.gen_random_bytes(3), 'hex');
      END IF;

      -- Database unique index idx_sub_payments_provider_tx_unique provides final enforcement
      INSERT INTO public.subscription_payments (
        id, subscription_id, organization_id, amount_usd, currency, status,
        payment_method, method, provider, provider_transaction_id, invoice_number,
        receipt_url, notes, billing_period_start, billing_period_end, due_date, paid_at,
        recorded_by_id, recorded_by_name, created_at
      ) VALUES (
        v_pay_id,
        v_sub.id, v_org.id, v_amt, v_clean_currency, 'paid',
        'card', 'card', v_provider, v_provider_tx_id, v_invoice_no,
        p_receipt_url, format('Verified %s seat expansion +%s seats (%s)', v_provider, v_seat_delta, p_external_event_id),
        v_now, COALESCE(v_sub.end_date, v_next_end), v_now, v_now,
        'system-webhook', upper(v_provider) || ' Verified Webhook', v_now
      );

      UPDATE public.subscriptions
      SET seat_limit = v_pricing.seat_limit,
          included_seats = v_pricing.included_seats,
          additional_purchased_seats = v_pricing.extra_seats,
          monthly_price_usd = CASE WHEN is_trial THEN 0 ELSE v_pricing.monthly_price_usd END,
          contract_price_usd = CASE WHEN is_trial THEN 0 ELSE v_pricing.contract_total_usd END,
          payment_status = 'paid',
          outstanding_balance_usd = 0,
          last_payment_date = v_now,
          end_date = v_next_end,
          next_billing_date = v_next_end,
          payment_provider = v_provider,
          provider_customer_id = COALESCE(p_provider_customer_id, provider_customer_id),
          provider_subscription_id = COALESCE(p_provider_subscription_id, provider_subscription_id),
          updated_at = v_now
      WHERE id = v_sub.id;

      UPDATE public.organizations
      SET seat_limit = v_pricing.seat_limit,
          monthly_price_estimate = CASE WHEN v_sub.is_trial THEN 0 ELSE v_pricing.monthly_price_usd END,
          updated_at = v_now
      WHERE id = v_org.id;

      UPDATE public.subscription_contracts
      SET seat_limit = v_pricing.seat_limit,
          price_monthly_usd = CASE WHEN v_sub.is_trial THEN 0 ELSE v_pricing.monthly_price_usd END,
          contract_total_usd = CASE WHEN v_sub.is_trial THEN 0 ELSE v_pricing.contract_total_usd END
      WHERE organization_id = v_org.id
        AND subscription_id = v_sub.id
        AND status IN ('active', 'extended');

      INSERT INTO public.subscription_history (
        id, subscription_id, organization_id, organization_name, action,
        actor_id, actor_name, actor_role, reason, previous_values, new_values, created_at
      ) VALUES (
        'subh-' || encode(public.gen_random_bytes(8), 'hex'),
        v_sub.id, v_org.id, v_org.name, 'plan_changed',
        'system-webhook', upper(v_provider) || ' Verified Webhook', 'platform:platform_admin',
        format('Activated +%s additional Enterprise seats via %s (%s)', v_seat_delta, v_provider, v_invoice_no),
        jsonb_build_object('seatLimit', v_sub.seat_limit, 'additionalPurchasedSeats', v_sub.additional_purchased_seats),
        jsonb_build_object('seatLimit', v_pricing.seat_limit, 'additionalPurchasedSeats', v_pricing.extra_seats, 'amountUsd', v_amt),
        v_now
      );

      v_audit_action := 'BILLING_WEBHOOK_SEATS_ACTIVATED';
      v_audit_summary := format('Verified %s seat expansion +%s seats ($%s) for %s', v_provider, v_seat_delta, v_amt, v_org.name);

    ELSE
      -- (B) Pending upgrade / renewal / scheduled downgrade / standard renewal
      IF v_req_upgrade_id IS NOT NULL THEN
        SELECT * INTO v_intent
        FROM public.billing_checkout_intents i
        WHERE i.id = v_req_upgrade_id
        FOR UPDATE;

        IF NOT FOUND
           OR v_intent.organization_id <> v_org.id
           OR v_intent.subscription_id <> v_sub.id
           OR v_intent.intent_kind NOT IN ('plan_upgrade', 'renewal') THEN
          RAISE EXCEPTION 'PENDING_UPGRADE_INTENT_MISMATCH: %', v_req_upgrade_id USING ERRCODE = 'P0002';
        END IF;

        IF v_intent.provider <> v_provider THEN
          RAISE EXCEPTION 'PENDING_UPGRADE_PROVIDER_MISMATCH: expected %, got %', v_intent.provider, v_provider USING ERRCODE = '42501';
        END IF;

        -- Duplicate settlement across distinct external_event_ids: return deterministic already-applied result
        IF v_intent.status = 'activated' THEN
          UPDATE public.payment_webhook_events
          SET applied_outcome_at = v_server_now,
              outcome_status = v_sub.status
          WHERE id = v_whk.id;
          RETURN QUERY SELECT FALSE, v_sub.status, v_sub.payment_status, 0, v_sub.seat_limit, v_sub.plan_tier;
          RETURN;
        END IF;

        IF v_intent.status IN ('superseded', 'cancelled') THEN
          RAISE EXCEPTION 'PENDING_UPGRADE_INTENT_NOT_ACTIVE: % (status=%)', v_req_upgrade_id, v_intent.status USING ERRCODE = '42501';
        END IF;

        IF v_clean_currency <> v_intent.currency THEN
          RAISE EXCEPTION 'PENDING_UPGRADE_CURRENCY_MISMATCH: expected %, got %', v_intent.currency, v_clean_currency USING ERRCODE = '22023';
        END IF;

        -- Pre-creation event timestamp lower bound on pending checkout intent
        IF v_event_ts < v_intent.created_at - c_event_ts_skew THEN
          RAISE EXCEPTION 'PENDING_CHECKOUT_EVENT_BEFORE_CREATION: % (created_at=%, event_at=%)',
            v_req_upgrade_id, v_intent.created_at, v_event_ts USING ERRCODE = '22023';
        END IF;

        IF v_intent.status = 'expired'
           OR v_event_ts > v_intent.expires_at
           OR v_server_now > v_intent.expires_at + c_late_delivery_grace THEN
          RAISE EXCEPTION 'PENDING_UPGRADE_INTENT_EXPIRED: % (expires_at=%, event_at=%, server_at=%)',
            v_req_upgrade_id, v_intent.expires_at, v_event_ts, v_server_now USING ERRCODE = '42501';
        END IF;

        IF v_server_now > v_intent.expires_at THEN
          v_late_delivery := TRUE;
        END IF;

        IF v_sub.pending_upgrade IS NULL
           OR (v_sub.pending_upgrade->>'id') IS DISTINCT FROM v_req_upgrade_id
           OR COALESCE(v_sub.pending_upgrade->>'status', '') <> 'pending_payment' THEN
          RAISE EXCEPTION 'PENDING_UPGRADE_INTENT_MISMATCH: %', v_req_upgrade_id USING ERRCODE = 'P0002';
        END IF;

        IF NULLIF(BTRIM(COALESCE(p_plan_tier, '')), '') IS NOT NULL
           AND LOWER(BTRIM(p_plan_tier)) <> v_intent.target_plan_tier THEN
          RAISE EXCEPTION 'PENDING_UPGRADE_PLAN_MISMATCH: expected %, got %', v_intent.target_plan_tier, LOWER(BTRIM(p_plan_tier)) USING ERRCODE = '22023';
        END IF;

        v_pending_match := TRUE;
        v_target_tier := v_intent.target_plan_tier;
        v_cycle := v_intent.billing_cycle;
        v_target_seats := v_intent.requested_seat_limit;
        SELECT * INTO v_pricing FROM public._billing_compute_canonical_pricing(v_target_tier, v_target_seats, v_cycle);

        IF v_amt < GREATEST(v_pricing.contract_total_usd, v_intent.expected_amount_usd) THEN
          RAISE EXCEPTION 'INSUFFICIENT_UPGRADE_PAYMENT_AMOUNT: expected >= %, got %',
            GREATEST(v_pricing.contract_total_usd, v_intent.expected_amount_usd), v_amt USING ERRCODE = '22023';
        END IF;

        UPDATE public.billing_checkout_intents
        SET status = 'activated',
            activated_by_event_id = p_external_event_id,
            activated_at = v_server_now,
            updated_at = v_server_now
        WHERE id = v_intent.id;

        v_audit_action := 'BILLING_WEBHOOK_UPGRADE_ACTIVATED';
        v_audit_summary := format('Activated verified %s upgrade to %s (%s seats, $%s) for %s', v_provider, v_pricing.plan_name, v_pricing.seat_limit, v_amt, v_org.name);

      ELSE
        -- Missing p_pending_upgrade_id: NEVER activate a pending upgrade.
        -- Lazily mark any expired pending intent beyond grace as expired without activating.
        v_pending_match := FALSE;
        UPDATE public.billing_checkout_intents
        SET status = 'expired',
            updated_at = v_server_now
        WHERE subscription_id = v_sub.id
          AND status = 'pending_payment'
          AND expires_at + c_late_delivery_grace <= v_server_now;

        v_downgrade_due :=
          p_event_type = 'subscription.renewed'
          AND v_sub.scheduled_plan_change IS NOT NULL
          AND NULLIF(BTRIM(COALESCE(v_sub.scheduled_plan_change->>'effectiveAt', '')), '') IS NOT NULL
          AND (v_sub.scheduled_plan_change->>'effectiveAt')::TIMESTAMPTZ <= GREATEST(v_now, COALESCE(v_sub.end_date, v_now));

        IF NULLIF(BTRIM(COALESCE(p_plan_tier, '')), '') IS NOT NULL
           AND LOWER(BTRIM(p_plan_tier)) <> v_sub.plan_tier THEN
          IF (
            v_sub.pending_upgrade IS NOT NULL
            AND COALESCE(v_sub.pending_upgrade->>'status', '') = 'pending_payment'
          ) OR EXISTS (
            SELECT 1 FROM public.billing_checkout_intents bi
            WHERE bi.subscription_id = v_sub.id
              AND bi.status = 'pending_payment'
              AND bi.intent_kind IN ('plan_upgrade', 'renewal')
          ) THEN
            RAISE EXCEPTION 'PENDING_UPGRADE_INTENT_ID_REQUIRED: explicit pending_upgrade_id required when pending checkout exists' USING ERRCODE = '42501';
          END IF;

          v_target_tier := LOWER(BTRIM(p_plan_tier));
          SELECT * INTO v_pricing FROM public._billing_compute_canonical_pricing(v_target_tier, v_sub.seat_limit, v_cycle);

          IF v_amt < v_pricing.contract_total_usd THEN
            RAISE EXCEPTION 'INSUFFICIENT_PLAN_CHANGE_AMOUNT: expected >= %, got %', v_pricing.contract_total_usd, v_amt USING ERRCODE = '22023';
          END IF;
          v_audit_action := 'BILLING_WEBHOOK_UPGRADE_ACTIVATED';
          v_audit_summary := format('Activated verified %s plan change to %s ($%s) for %s', v_provider, v_pricing.plan_name, v_amt, v_org.name);

        ELSIF v_downgrade_due THEN
          v_target_tier := LOWER(BTRIM(v_sub.scheduled_plan_change->>'targetPlanTier'));
          v_cycle := LOWER(BTRIM(COALESCE(NULLIF(v_sub.scheduled_plan_change->>'targetBillingCycle', ''), v_cycle)));
          v_target_seats := COALESCE((v_sub.scheduled_plan_change->>'targetSeatLimit')::INTEGER, v_sub.seat_limit);
          SELECT * INTO v_pricing FROM public._billing_compute_canonical_pricing(v_target_tier, v_target_seats, v_cycle);

          IF v_amt < v_pricing.contract_total_usd THEN
            RAISE EXCEPTION 'INSUFFICIENT_RENEWAL_PAYMENT_AMOUNT: expected >= %, got %', v_pricing.contract_total_usd, v_amt USING ERRCODE = '22023';
          END IF;
          v_audit_action := 'BILLING_WEBHOOK_DOWNGRADE_APPLIED';
          v_audit_summary := format('Applied scheduled %s downgrade at renewal to %s (%s seats, $%s) for %s', v_provider, v_pricing.plan_name, v_pricing.seat_limit, v_amt, v_org.name);

        ELSE
          SELECT * INTO v_pricing FROM public._billing_compute_canonical_pricing(v_sub.plan_tier, v_sub.seat_limit, v_cycle);
          v_expected_amt := CASE
            WHEN v_sub.is_trial THEN v_pricing.contract_total_usd
            ELSE COALESCE(NULLIF(v_sub.contract_price_usd, 0), v_pricing.contract_total_usd)
          END;
          IF v_expected_amt > 0 AND v_amt < v_expected_amt THEN
            RAISE EXCEPTION 'INSUFFICIENT_RENEWAL_PAYMENT_AMOUNT: expected >= %, got %', v_expected_amt, v_amt USING ERRCODE = '22023';
          END IF;
          v_audit_action := 'BILLING_WEBHOOK_PAYMENT_SUCCEEDED';
          v_audit_summary := format('Verified %s payment $%s for %s', v_provider, v_amt, v_org.name);
        END IF;
      END IF;

      -- Advance cycle from GREATEST(now, current end_date) so early renewals never forfeit remaining days
      v_base_end := CASE
        WHEN v_sub.is_trial OR v_sub.end_date IS NULL OR v_sub.end_date < v_now THEN v_now
        ELSE v_sub.end_date
      END;
      v_next_end := v_base_end + CASE v_cycle
        WHEN 'annual' THEN INTERVAL '365 days'
        WHEN 'quarterly' THEN INTERVAL '90 days'
        ELSE INTERVAL '30 days'
      END;

      v_invoice_no := COALESCE(
        NULLIF(BTRIM(p_invoice_number), ''),
        'INV-' || to_char(v_now AT TIME ZONE 'UTC', 'YYYY') || '-' || upper(encode(public.gen_random_bytes(4), 'hex'))
      );
      IF EXISTS (SELECT 1 FROM public.subscription_payments sp WHERE sp.invoice_number = v_invoice_no) THEN
        v_invoice_no := v_invoice_no || '-' || upper(encode(public.gen_random_bytes(2), 'hex'));
      END IF;
      v_pay_id := COALESCE(NULLIF(BTRIM(p_payment_id), ''), 'pay-' || encode(public.gen_random_bytes(8), 'hex'));
      IF EXISTS (SELECT 1 FROM public.subscription_payments sp WHERE sp.id = v_pay_id) THEN
        v_pay_id := v_pay_id || '-' || encode(public.gen_random_bytes(3), 'hex');
      END IF;

      -- Unconditional INSERT after early deduplication: enforces idx_sub_payments_provider_tx_unique
      INSERT INTO public.subscription_payments (
        id, subscription_id, organization_id, amount_usd, currency, status,
        payment_method, method, provider, provider_transaction_id, invoice_number,
        receipt_url, notes, billing_period_start, billing_period_end, due_date, paid_at,
        recorded_by_id, recorded_by_name, created_at
      ) VALUES (
        v_pay_id,
        v_sub.id, v_org.id, v_amt, v_clean_currency, 'paid',
        'card', 'card', v_provider, v_provider_tx_id, v_invoice_no,
        p_receipt_url, format('Verified %s webhook (%s)', v_provider, p_external_event_id),
        v_base_end, v_next_end, v_now, v_now,
        'system-webhook', upper(v_provider) || ' Verified Webhook', v_now
      );

      UPDATE public.subscriptions
      SET plan_tier = v_pricing.official_plan,
          plan_name = v_pricing.plan_name,
          billing_cycle = v_cycle,
          seat_limit = v_pricing.seat_limit,
          included_seats = v_pricing.included_seats,
          additional_purchased_seats = v_pricing.extra_seats,
          monthly_price_usd = v_pricing.monthly_price_usd,
          contract_price_usd = v_pricing.contract_total_usd,
          status = 'active',
          is_trial = FALSE,
          payment_status = 'paid',
          outstanding_balance_usd = 0,
          access_blocked = FALSE,
          failed_payment_retries = 0,
          next_payment_retry_at = NULL,
          grace_period_ends_at = NULL,
          suspension_reason = NULL,
          pending_upgrade = CASE
            WHEN v_pending_match THEN jsonb_set(
              jsonb_set(v_sub.pending_upgrade, '{status}', '"activated"'::jsonb, TRUE),
              '{activatedAt}',
              to_jsonb(to_char(v_server_now AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
              TRUE
            )
            WHEN v_sub.pending_upgrade IS NOT NULL
                 AND COALESCE(v_sub.pending_upgrade->>'status', '') = 'pending_payment'
                 AND NULLIF(v_sub.pending_upgrade->>'expiresAt', '') IS NOT NULL
                 AND (v_sub.pending_upgrade->>'expiresAt')::TIMESTAMPTZ + c_late_delivery_grace <= v_server_now
              THEN jsonb_set(v_sub.pending_upgrade, '{status}', '"expired"'::jsonb, TRUE)
            ELSE pending_upgrade
          END,
          scheduled_plan_change = CASE
            WHEN v_downgrade_due OR v_pending_match THEN NULL
            ELSE scheduled_plan_change
          END,
          last_payment_date = v_now,
          end_date = v_next_end,
          next_billing_date = v_next_end,
          payment_provider = v_provider,
          provider_customer_id = COALESCE(p_provider_customer_id, provider_customer_id),
          provider_subscription_id = COALESCE(p_provider_subscription_id, provider_subscription_id),
          updated_at = v_now
      WHERE id = v_sub.id;

      UPDATE public.organizations
      SET subscription_plan = v_pricing.plan_name,
          subscription_status = 'active',
          seat_limit = v_pricing.seat_limit,
          monthly_price_estimate = v_pricing.monthly_price_usd,
          access_blocked = FALSE,
          updated_at = v_now
      WHERE id = v_org.id;

      -- Versioned contract update (lock existing contracts, mark superseded, insert new active version)
      PERFORM 1 FROM public.subscription_contracts sc WHERE sc.subscription_id = v_sub.id FOR UPDATE;
      SELECT COALESCE(MAX(sc.version), 0) + 1 INTO v_next_contract_ver
      FROM public.subscription_contracts sc
      WHERE sc.subscription_id = v_sub.id;

      UPDATE public.subscription_contracts
      SET status = 'superseded'
      WHERE subscription_id = v_sub.id
        AND status IN ('active', 'extended', 'renewed');

      INSERT INTO public.subscription_contracts (
        id, subscription_id, organization_id, version, plan_name, billing_cycle,
        price_monthly_usd, contract_total_usd, seat_limit, start_date, end_date,
        auto_renew, manual_renewal_required, grace_period_days, status,
        terms_summary, created_by_id, created_by_name, created_at
      ) VALUES (
        'ctr-' || encode(public.gen_random_bytes(8), 'hex'),
        v_sub.id, v_org.id, v_next_contract_ver, v_pricing.plan_name, v_cycle,
        v_pricing.monthly_price_usd, v_pricing.contract_total_usd, v_pricing.seat_limit,
        v_base_end, v_next_end, v_sub.auto_renew, v_sub.manual_renewal_required,
        v_sub.grace_period_days, 'active',
        format('%s verified billing term (%s)', upper(v_provider), v_invoice_no),
        'system-webhook', upper(v_provider) || ' Verified Webhook', v_now
      );

      INSERT INTO public.subscription_history (
        id, subscription_id, organization_id, organization_name, action,
        actor_id, actor_name, actor_role, reason, previous_values, new_values, created_at
      ) VALUES (
        'subh-' || encode(public.gen_random_bytes(8), 'hex'),
        v_sub.id, v_org.id, v_org.name,
        CASE WHEN v_pending_match OR v_downgrade_due THEN 'plan_changed' ELSE 'payment_recorded' END,
        'system-webhook', upper(v_provider) || ' Verified Webhook', 'platform:platform_admin',
        v_audit_summary,
        jsonb_build_object('planTier', v_sub.plan_tier, 'seatLimit', v_sub.seat_limit, 'status', v_sub.status),
        jsonb_build_object('planTier', v_pricing.official_plan, 'seatLimit', v_pricing.seat_limit, 'status', 'active', 'endDate', v_next_end),
        v_now
      );

      IF v_pricing.seat_limit < v_sub.seat_limit THEN
        SELECT COUNT(*)::INTEGER INTO v_occupied_seats
        FROM public.users u
        WHERE u.organization_id = v_org.id
          AND u.status IN ('active', 'invited')
          AND u.role <> 'platform:platform_admin';

        IF v_occupied_seats > v_pricing.seat_limit THEN
          INSERT INTO public.entitlement_violations (
            id, organization_id, organization_name, affected_feature, expected_entitlement,
            actual_attempt_or_discrepancy, severity, detection_source, created_at, resolution_status
          ) VALUES (
            'viol-' || encode(public.gen_random_bytes(8), 'hex'),
            v_org.id, v_org.name, 'seat_limit',
            format('seat_limit <= %s under %s', v_pricing.seat_limit, v_pricing.official_plan),
            format('%s active/invited users exceed lowered seat limit %s after %s', v_occupied_seats, v_pricing.seat_limit, CASE WHEN v_downgrade_due THEN 'scheduled downgrade' ELSE 'plan change' END),
            'warning', 'webhook_reconcile', v_now, 'open'
          );
        END IF;
      END IF;
    END IF;

  ELSIF p_event_type IN ('payment.failed', 'subscription.past_due') THEN
    IF v_provider_tx_id IS NOT NULL THEN
      SELECT * INTO v_existing_pay
      FROM public.subscription_payments sp
      WHERE sp.provider = v_provider
        AND sp.provider_transaction_id = v_provider_tx_id
      FOR UPDATE;

      IF FOUND THEN
        IF v_existing_pay.organization_id = v_org.id
           AND v_existing_pay.subscription_id = v_sub.id
           AND v_existing_pay.status = 'failed' THEN
          UPDATE public.payment_webhook_events
          SET applied_outcome_at = v_server_now,
              outcome_status = v_sub.status
          WHERE id = v_whk.id;
          RETURN QUERY SELECT FALSE, v_sub.status, v_sub.payment_status, 0, v_sub.seat_limit, v_sub.plan_tier;
          RETURN;
        ELSE
          RAISE EXCEPTION 'CONFLICTING_PROVIDER_TRANSACTION_ID: %/%', v_provider, v_provider_tx_id USING ERRCODE = '23505';
        END IF;
      END IF;
    END IF;

    v_retries := COALESCE(v_sub.failed_payment_retries, 0) + 1;
    v_next_retry := CASE
      WHEN v_retries = 1 THEN v_now + INTERVAL '1 day'
      WHEN v_retries = 2 THEN v_now + INTERVAL '3 days'
      WHEN v_retries = 3 THEN v_now + INTERVAL '7 days'
      ELSE NULL
    END;
    v_amt := CASE WHEN v_amt > 0 THEN v_amt ELSE v_sub.monthly_price_usd END;
    v_invoice_no := COALESCE(
      NULLIF(BTRIM(p_invoice_number), ''),
      'INV-FAIL-' || upper(encode(public.gen_random_bytes(4), 'hex'))
    );
    IF EXISTS (SELECT 1 FROM public.subscription_payments sp WHERE sp.invoice_number = v_invoice_no) THEN
      v_invoice_no := v_invoice_no || '-F' || v_retries::TEXT || '-' || upper(encode(public.gen_random_bytes(2), 'hex'));
    END IF;
    v_pay_id := COALESCE(NULLIF(BTRIM(p_payment_id), ''), 'pay-' || encode(public.gen_random_bytes(8), 'hex'));
    IF EXISTS (SELECT 1 FROM public.subscription_payments sp WHERE sp.id = v_pay_id) THEN
      v_pay_id := v_pay_id || '-' || encode(public.gen_random_bytes(3), 'hex');
    END IF;

    INSERT INTO public.subscription_payments (
      id, subscription_id, organization_id, amount_usd, currency, status,
      payment_method, method, provider, provider_transaction_id, invoice_number,
      notes, billing_period_start, billing_period_end, due_date,
      recorded_by_id, recorded_by_name, created_at
    ) VALUES (
      v_pay_id,
      v_sub.id, v_org.id, v_amt, v_clean_currency, 'failed',
      'card', 'card', v_provider, v_provider_tx_id, v_invoice_no,
      COALESCE(p_failure_reason, format('Verified %s payment failure', v_provider)),
      v_sub.start_date, v_sub.end_date, v_now,
      'system-webhook', upper(v_provider) || ' Verified Webhook', v_now
    );

    IF v_retries > 3 AND v_sub.block_when_unpaid THEN
      v_active_sub_status := 'suspended';
    ELSIF v_sub.status IN ('active', 'trialing', 'past_due') THEN
      v_active_sub_status := 'grace_period';
    ELSE
      v_active_sub_status := v_sub.status;
    END IF;

    UPDATE public.subscriptions
    SET failed_payment_retries = v_retries,
        next_payment_retry_at = v_next_retry,
        payment_status = 'failed',
        outstanding_balance_usd = GREATEST(outstanding_balance_usd, v_amt),
        payment_provider = v_provider,
        status = v_active_sub_status,
        access_blocked = CASE WHEN v_retries > 3 AND block_when_unpaid THEN TRUE ELSE access_blocked END,
        suspension_reason = CASE WHEN v_retries > 3 AND block_when_unpaid THEN format('Automatic suspension after %s consecutive failed payments.', v_retries) ELSE suspension_reason END,
        grace_period_ends_at = CASE WHEN v_retries <= 3 OR NOT block_when_unpaid THEN COALESCE(grace_period_ends_at, v_now + (GREATEST(COALESCE(grace_period_days, 7), 1) || ' days')::INTERVAL) ELSE grace_period_ends_at END,
        updated_at = v_now
    WHERE id = v_sub.id;

    IF v_retries > 3 AND v_sub.block_when_unpaid THEN
      UPDATE public.organizations
      SET subscription_status = 'suspended',
          access_blocked = TRUE,
          updated_at = v_now
      WHERE id = v_org.id;

      UPDATE public.user_sessions
      SET revoked_at = v_now,
          revocation_reason = 'payment_retries_exhausted'
      WHERE organization_id = v_org.id
        AND revoked_at IS NULL;
      GET DIAGNOSTICS v_revoked = ROW_COUNT;
    ELSE
      UPDATE public.organizations
      SET subscription_status = v_active_sub_status,
          updated_at = v_now
      WHERE id = v_org.id;
    END IF;

    INSERT INTO public.subscription_history (
      id, subscription_id, organization_id, organization_name, action,
      actor_id, actor_name, actor_role, reason, previous_values, new_values, created_at
    ) VALUES (
      'subh-' || encode(public.gen_random_bytes(8), 'hex'),
      v_sub.id, v_org.id, v_org.name,
      CASE WHEN v_retries > 3 AND v_sub.block_when_unpaid THEN 'suspended' ELSE 'grace_period_granted' END,
      'system-webhook', upper(v_provider) || ' Verified Webhook', 'platform:platform_admin',
      COALESCE(p_failure_reason, format('Payment failure #%s via %s', v_retries, v_provider)),
      jsonb_build_object('status', v_sub.status, 'failedRetries', v_sub.failed_payment_retries),
      jsonb_build_object('status', v_active_sub_status, 'failedRetries', v_retries, 'nextRetryAt', v_next_retry),
      v_now
    );

    v_audit_action := 'BILLING_WEBHOOK_PAYMENT_FAILED';
    v_audit_summary := format('Verified %s payment failure #%s for %s ($%s)', v_provider, v_retries, v_org.name, v_amt);

  ELSIF p_event_type = 'subscription.cancelled' THEN
    UPDATE public.billing_checkout_intents
    SET status = 'cancelled',
        updated_at = v_server_now
    WHERE subscription_id = v_sub.id
      AND status = 'pending_payment';

    UPDATE public.subscriptions
    SET status = 'cancelled',
        auto_renew = FALSE,
        access_blocked = TRUE,
        pending_upgrade = NULL,
        scheduled_plan_change = NULL,
        cancellation_reason = COALESCE(p_failure_reason, format('Cancelled via %s billing webhook.', v_provider)),
        updated_at = v_now
    WHERE id = v_sub.id;

    UPDATE public.organizations
    SET subscription_status = 'cancelled',
        access_blocked = TRUE,
        updated_at = v_now
    WHERE id = v_org.id;

    UPDATE public.subscription_contracts
    SET status = 'cancelled'
    WHERE subscription_id = v_sub.id
      AND status IN ('active', 'extended', 'renewed');

    UPDATE public.user_sessions
    SET revoked_at = v_now,
        revocation_reason = 'webhook_subscription_cancelled'
    WHERE organization_id = v_org.id
      AND revoked_at IS NULL;
    GET DIAGNOSTICS v_revoked = ROW_COUNT;

    INSERT INTO public.subscription_history (
      id, subscription_id, organization_id, organization_name, action,
      actor_id, actor_name, actor_role, reason, previous_values, new_values, created_at
    ) VALUES (
      'subh-' || encode(public.gen_random_bytes(8), 'hex'),
      v_sub.id, v_org.id, v_org.name, 'cancelled',
      'system-webhook', upper(v_provider) || ' Verified Webhook', 'platform:platform_admin',
      COALESCE(p_failure_reason, format('Cancelled via %s webhook', v_provider)),
      jsonb_build_object('status', v_sub.status),
      jsonb_build_object('status', 'cancelled', 'revokedSessions', v_revoked),
      v_now
    );

    v_audit_action := 'BILLING_WEBHOOK_SUBSCRIPTION_CANCELLED';
    v_audit_summary := format('Subscription cancelled via %s webhook for %s', v_provider, v_org.name);

  ELSIF p_event_type = 'refund.issued' THEN
    IF v_provider_tx_id IS NOT NULL THEN
      SELECT * INTO v_existing_pay
      FROM public.subscription_payments sp
      WHERE sp.provider = v_provider
        AND sp.provider_transaction_id = v_provider_tx_id
      FOR UPDATE;

      IF FOUND THEN
        IF v_existing_pay.organization_id = v_org.id
           AND v_existing_pay.subscription_id = v_sub.id
           AND v_existing_pay.status = 'refunded' THEN
          UPDATE public.payment_webhook_events
          SET applied_outcome_at = v_server_now,
              outcome_status = v_sub.status
          WHERE id = v_whk.id;
          RETURN QUERY SELECT FALSE, v_sub.status, v_sub.payment_status, 0, v_sub.seat_limit, v_sub.plan_tier;
          RETURN;
        ELSE
          RAISE EXCEPTION 'CONFLICTING_PROVIDER_TRANSACTION_ID: %/%', v_provider, v_provider_tx_id USING ERRCODE = '23505';
        END IF;
      END IF;
    END IF;

    v_invoice_no := COALESCE(
      NULLIF(BTRIM(p_invoice_number), ''),
      'REF-' || upper(encode(public.gen_random_bytes(4), 'hex'))
    );
    IF EXISTS (SELECT 1 FROM public.subscription_payments sp WHERE sp.invoice_number = v_invoice_no) THEN
      v_invoice_no := v_invoice_no || '-REF-' || upper(encode(public.gen_random_bytes(2), 'hex'));
    END IF;
    v_pay_id := COALESCE(NULLIF(BTRIM(p_payment_id), ''), 'pay-' || encode(public.gen_random_bytes(8), 'hex'));
    IF EXISTS (SELECT 1 FROM public.subscription_payments sp WHERE sp.id = v_pay_id) THEN
      v_pay_id := v_pay_id || '-' || encode(public.gen_random_bytes(3), 'hex');
    END IF;

    INSERT INTO public.subscription_payments (
      id, subscription_id, organization_id, amount_usd, currency, status,
      payment_method, method, provider, provider_transaction_id, invoice_number,
      notes, billing_period_start, billing_period_end, due_date, paid_at,
      recorded_by_id, recorded_by_name, created_at
    ) VALUES (
      v_pay_id,
      v_sub.id, v_org.id, v_amt, v_clean_currency, 'refunded',
      'card', 'card', v_provider, v_provider_tx_id, v_invoice_no,
      format('Verified %s refund (%s)', v_provider, p_external_event_id),
      v_sub.start_date, v_sub.end_date, v_now, v_now,
      'system-webhook', upper(v_provider) || ' Verified Webhook', v_now
    );

    -- Check if refund reverses an activated additional seat pack
    v_seat_purchase.id := NULL;
    IF v_req_seat_id IS NOT NULL THEN
      SELECT * INTO v_seat_purchase
      FROM public.additional_seat_purchases sp
      WHERE sp.id = v_req_seat_id
        AND sp.organization_id = v_org.id
        AND sp.payment_status = 'paid'
      FOR UPDATE;
    ELSIF v_provider_tx_id IS NOT NULL THEN
      SELECT * INTO v_seat_purchase
      FROM public.additional_seat_purchases sp
      WHERE sp.organization_id = v_org.id
        AND sp.provider = v_provider
        AND sp.provider_transaction_id = v_provider_tx_id
        AND sp.payment_status = 'paid'
      FOR UPDATE;
    END IF;

    IF v_seat_purchase.id IS NOT NULL THEN
      UPDATE public.additional_seat_purchases
      SET payment_status = 'cancelled',
          activated_at = NULL,
          reason = COALESCE(reason, '') || format(' [Refunded via %s webhook %s]', v_provider, p_external_event_id)
      WHERE id = v_seat_purchase.id;

      UPDATE public.billing_checkout_intents
      SET status = 'cancelled',
          updated_at = v_server_now
      WHERE id = v_seat_purchase.id
        AND status IN ('pending_payment', 'activated');

      v_target_seats := GREATEST(v_sub.included_seats, v_sub.seat_limit - v_seat_purchase.seat_delta);
      SELECT * INTO v_pricing FROM public._billing_compute_canonical_pricing(v_sub.plan_tier, v_target_seats, v_sub.billing_cycle);

      UPDATE public.subscriptions
      SET seat_limit = v_pricing.seat_limit,
          additional_purchased_seats = v_pricing.extra_seats,
          monthly_price_usd = CASE WHEN is_trial THEN 0 ELSE v_pricing.monthly_price_usd END,
          contract_price_usd = CASE WHEN is_trial THEN 0 ELSE v_pricing.contract_total_usd END,
          updated_at = v_now
      WHERE id = v_sub.id;

      UPDATE public.organizations
      SET seat_limit = v_pricing.seat_limit,
          monthly_price_estimate = CASE WHEN v_sub.is_trial THEN 0 ELSE v_pricing.monthly_price_usd END,
          updated_at = v_now
      WHERE id = v_org.id;

      UPDATE public.subscription_contracts
      SET seat_limit = v_pricing.seat_limit,
          price_monthly_usd = CASE WHEN v_sub.is_trial THEN 0 ELSE v_pricing.monthly_price_usd END,
          contract_total_usd = CASE WHEN v_sub.is_trial THEN 0 ELSE v_pricing.contract_total_usd END
      WHERE subscription_id = v_sub.id
        AND status IN ('active', 'extended');

      SELECT COUNT(*)::INTEGER INTO v_occupied_seats
      FROM public.users u
      WHERE u.organization_id = v_org.id
        AND u.status IN ('active', 'invited')
        AND u.role <> 'platform:platform_admin';

      IF v_occupied_seats > v_pricing.seat_limit THEN
        INSERT INTO public.entitlement_violations (
          id, organization_id, organization_name, affected_feature, expected_entitlement,
          actual_attempt_or_discrepancy, severity, detection_source, created_at, resolution_status
        ) VALUES (
          'viol-' || encode(public.gen_random_bytes(8), 'hex'),
          v_org.id, v_org.name, 'enterprise_seat_expansion',
          format('seat_limit <= %s after refunded seat pack', v_pricing.seat_limit),
          format('%s active/invited users exceed reduced seat limit %s after refund', v_occupied_seats, v_pricing.seat_limit),
          'warning', 'webhook_reconcile', v_now, 'open'
        );
      END IF;

      v_audit_action := 'BILLING_WEBHOOK_SEATS_REVERSED';
      v_audit_summary := format('Reversed %s seats after verified %s refund ($%s) for %s', v_seat_purchase.seat_delta, v_provider, v_amt, v_org.name);
    ELSE
      IF COALESCE(p_revoke_access_on_refund, FALSE) THEN
        UPDATE public.subscriptions
        SET status = 'suspended',
            access_blocked = TRUE,
            suspension_reason = COALESCE(p_failure_reason, format('Suspended following %s refund (%s).', v_provider, p_external_event_id)),
            updated_at = v_now
        WHERE id = v_sub.id;

        UPDATE public.organizations
        SET subscription_status = 'suspended',
            access_blocked = TRUE,
            updated_at = v_now
        WHERE id = v_org.id;

        UPDATE public.user_sessions
        SET revoked_at = v_now,
            revocation_reason = 'webhook_refund_revoked'
        WHERE organization_id = v_org.id
          AND revoked_at IS NULL;
        GET DIAGNOSTICS v_revoked = ROW_COUNT;

        INSERT INTO public.subscription_history (
          id, subscription_id, organization_id, organization_name, action,
          actor_id, actor_name, actor_role, reason, previous_values, new_values, created_at
        ) VALUES (
          'subh-' || encode(public.gen_random_bytes(8), 'hex'),
          v_sub.id, v_org.id, v_org.name, 'suspended',
          'system-webhook', upper(v_provider) || ' Verified Webhook', 'platform:platform_admin',
          format('Access suspended on verified %s refund ($%s)', v_provider, v_amt),
          jsonb_build_object('status', v_sub.status),
          jsonb_build_object('status', 'suspended', 'revokedSessions', v_revoked),
          v_now
        );
      END IF;

      v_audit_action := 'BILLING_WEBHOOK_REFUND_ISSUED';
      v_audit_summary := format('Verified %s refund $%s for %s', v_provider, v_amt, v_org.name);
    END IF;

  ELSE
    RAISE EXCEPTION 'UNSUPPORTED_WEBHOOK_EVENT_TYPE: %', p_event_type USING ERRCODE = '22023';
  END IF;

  SELECT s.* INTO v_sub FROM public.subscriptions s WHERE s.id = v_sub.id;

  UPDATE public.payment_webhook_events
  SET applied_outcome_at = v_server_now,
      outcome_status = v_sub.status
  WHERE id = v_whk.id;

  PERFORM public._audit_append_internal(
    NULL,
    v_org.id,
    v_org.domain,
    'system-webhook',
    v_provider || '-webhook@system.internal',
    'platform:platform_admin',
    v_audit_action,
    v_sub.id,
    v_audit_summary,
    'subscription',
    jsonb_build_object(
      'provider', v_provider,
      'externalEventId', p_external_event_id,
      'providerTransactionId', v_provider_tx_id,
      'eventType', p_event_type,
      'seatLimit', v_sub.seat_limit,
      'planTier', v_sub.plan_tier,
      'lateDeliveryAccepted', v_late_delivery
    )
  );

  RETURN QUERY SELECT TRUE, v_sub.status, v_sub.payment_status, v_revoked, v_sub.seat_limit, v_sub.plan_tier;
END;
$$;

-- 4.2 Temporary Entitlement Grants (Active Platform Owner ONLY)
CREATE OR REPLACE FUNCTION public.platform_grant_temporary_entitlement(
  p_organization_id TEXT,
  p_feature_key TEXT DEFAULT NULL,
  p_extra_seats INTEGER DEFAULT NULL,
  p_expires_at TIMESTAMPTZ DEFAULT NULL,
  p_reason TEXT DEFAULT NULL,
  p_grant_id TEXT DEFAULT NULL
)
RETURNS TABLE (
  grant_id TEXT,
  organization_id TEXT,
  feature_key TEXT,
  extra_seats INTEGER,
  expires_at TIMESTAMPTZ,
  status TEXT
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
  v_clean_org_id TEXT;
  v_clean_feature TEXT;
  v_clean_reason TEXT;
  v_clean_grant_id TEXT;
  v_extra_seats INTEGER;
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
  v_clean_feature := NULLIF(BTRIM(COALESCE(p_feature_key, '')), '');
  v_clean_reason := NULLIF(BTRIM(COALESCE(p_reason, '')), '');
  v_clean_grant_id := COALESCE(NULLIF(BTRIM(COALESCE(p_grant_id, '')), ''), 'tgr-' || encode(public.gen_random_bytes(8), 'hex'));
  v_extra_seats := p_extra_seats;

  IF v_clean_reason IS NULL OR LENGTH(v_clean_reason) < 3 THEN
    RAISE EXCEPTION 'NON_EMPTY_REASON_REQUIRED' USING ERRCODE = '22023';
  END IF;

  IF p_expires_at IS NULL OR p_expires_at <= v_now THEN
    RAISE EXCEPTION 'INVALID_TEMPORARY_GRANT_EXPIRY' USING ERRCODE = '22023';
  END IF;

  IF v_extra_seats IS NOT NULL AND (v_extra_seats < 1 OR v_extra_seats > 10000) THEN
    RAISE EXCEPTION 'INVALID_TEMPORARY_GRANT_SEATS' USING ERRCODE = '22023';
  END IF;

  IF v_clean_feature IS NULL AND COALESCE(v_extra_seats, 0) < 1 THEN
    RAISE EXCEPTION 'TEMPORARY_GRANT_FEATURE_OR_SEATS_REQUIRED' USING ERRCODE = '22023';
  END IF;

  IF v_clean_feature IS NOT NULL AND NOT (
    v_clean_feature = ANY(ARRAY[
      'focus_coins_standard',
      'standard_rewards_catalog',
      'basic_weekly_analytics',
      'privacy_d308',
      'localization_en_he_rtl',
      'unlimited_teams_departments',
      'full_analytics_center',
      'csv_json_exports',
      'customized_rewards_catalog',
      'monthly_coin_budgets',
      'multi_branch_hierarchy',
      'enterprise_analytics',
      'enterprise_sla_config',
      'enterprise_department_budgets',
      'enterprise_approval_workflows',
      'enterprise_audit_logs',
      'enterprise_seat_expansion'
    ])
  ) THEN
    RAISE EXCEPTION 'INVALID_ENTITLEMENT_FEATURE_KEY: %', v_clean_feature USING ERRCODE = '22023';
  END IF;

  IF v_clean_org_id IS NULL THEN
    RAISE EXCEPTION 'TARGET_ORGANIZATION_REQUIRED' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_org
  FROM public.organizations o
  WHERE o.id = v_clean_org_id
  FOR UPDATE;

  IF NOT FOUND OR v_org.domain = 'platform' OR v_org.id = v_admin.organization_id THEN
    RAISE EXCEPTION 'CUSTOMER_ORGANIZATION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.temporary_entitlement_grants (
    id, organization_id, organization_name, feature_key, extra_seats,
    reason, granted_by_id, granted_by_name, created_at, expires_at, status
  ) VALUES (
    v_clean_grant_id, v_org.id, v_org.name, v_clean_feature, v_extra_seats,
    v_clean_reason, v_admin.id, v_admin.display_name, v_now, p_expires_at, 'active'
  );

  PERFORM public._audit_append_internal(
    NULL,
    v_org.id,
    v_org.domain,
    v_admin.id,
    v_admin.email,
    v_admin.role,
    'ENTITLEMENT_TEMPORARY_GRANT_CREATED',
    v_clean_grant_id,
    format('Granted temporary entitlement (%s) to %s until %s: %s',
      COALESCE(v_clean_feature, '+' || v_extra_seats::TEXT || ' seats'),
      v_org.name,
      to_char(p_expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD'),
      v_clean_reason
    ),
    'subscription',
    jsonb_build_object(
      'grantId', v_clean_grant_id,
      'targetOrganizationId', v_org.id,
      'featureKey', v_clean_feature,
      'extraSeats', v_extra_seats,
      'expiresAt', p_expires_at
    )
  );

  RETURN QUERY SELECT v_clean_grant_id, v_org.id, v_clean_feature, v_extra_seats, p_expires_at, 'active'::TEXT;
END;
$$;

CREATE OR REPLACE FUNCTION public.platform_revoke_temporary_entitlement(
  p_grant_id TEXT,
  p_reason TEXT
)
RETURNS TABLE (
  grant_id TEXT,
  organization_id TEXT,
  status TEXT,
  revoked_by_id TEXT,
  revoked_at TIMESTAMPTZ,
  revoked_reason TEXT
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_claim RECORD;
  v_admin public.users%ROWTYPE;
  v_grant public.temporary_entitlement_grants%ROWTYPE;
  v_org public.organizations%ROWTYPE;
  v_clean_grant_id TEXT;
  v_clean_reason TEXT;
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

  v_clean_grant_id := NULLIF(BTRIM(COALESCE(p_grant_id, '')), '');
  v_clean_reason := NULLIF(BTRIM(COALESCE(p_reason, '')), '');

  IF v_clean_grant_id IS NULL THEN
    RAISE EXCEPTION 'GRANT_ID_REQUIRED' USING ERRCODE = '22023';
  END IF;

  IF v_clean_reason IS NULL OR LENGTH(v_clean_reason) < 3 THEN
    RAISE EXCEPTION 'NON_EMPTY_REASON_REQUIRED' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_grant
  FROM public.temporary_entitlement_grants g
  WHERE g.id = v_clean_grant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'TEMPORARY_GRANT_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF v_grant.status = 'revoked' THEN
    RAISE EXCEPTION 'TEMPORARY_GRANT_ALREADY_REVOKED' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_org FROM public.organizations o WHERE o.id = v_grant.organization_id;

  UPDATE public.temporary_entitlement_grants
  SET status = 'revoked',
      revoked_at = v_now,
      revoked_by_id = v_admin.id,
      revoked_reason = v_clean_reason
  WHERE id = v_grant.id;

  PERFORM public._audit_append_internal(
    NULL,
    v_grant.organization_id,
    COALESCE(v_org.domain, 'work'),
    v_admin.id,
    v_admin.email,
    v_admin.role,
    'ENTITLEMENT_TEMPORARY_GRANT_REVOKED',
    v_grant.id,
    format('Revoked temporary entitlement grant %s for %s: %s', v_grant.id, v_grant.organization_name, v_clean_reason),
    'subscription',
    jsonb_build_object('grantId', v_grant.id, 'previousStatus', v_grant.status, 'targetOrganizationId', v_grant.organization_id)
  );

  RETURN QUERY SELECT v_grant.id, v_grant.organization_id, 'revoked'::TEXT, v_admin.id, v_now, v_clean_reason;
END;
$$;

-- 4.3 Canonical Platform Plans Management (Active Platform Owner ONLY)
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
  ON CONFLICT (tier) DO UPDATE SET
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

-- 4.4 Narrow Tenant Operational Organization Settings RPC
--     Allows verified tenant admins/owners (NEVER Platform Owner) to update ONLY
--     operational/branding settings while rejecting all commercial/billing/seat/status fields.
CREATE OR REPLACE FUNCTION public.org_update_operational_settings(
  p_organization_id TEXT,
  p_patch JSONB
)
RETURNS TABLE (
  organization_id TEXT,
  name TEXT,
  currency TEXT,
  timezone TEXT,
  custom_subdomain TEXT,
  updated_at TIMESTAMPTZ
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
  v_clean_org_id TEXT;
  v_key TEXT;
  v_subdomain TEXT;
  v_age_tier TEXT;
  v_name TEXT;
  v_now TIMESTAMPTZ := clock_timestamp();
BEGIN
  IF public.app_is_platform_owner() THEN
    RAISE EXCEPTION 'PLATFORM_PRIVACY_BOUNDARY_DENIED' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_claim FROM public._app_verified_claim() LIMIT 1;
  IF NOT FOUND OR v_claim.user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATED_CONTEXT_REQUIRED' USING ERRCODE = '42501';
  END IF;

  v_clean_org_id := NULLIF(BTRIM(COALESCE(p_organization_id, '')), '');
  IF v_clean_org_id IS NULL OR v_clean_org_id IS DISTINCT FROM v_claim.organization_id THEN
    RAISE EXCEPTION 'CROSS_ORG_SETTINGS_DENIED' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_actor
  FROM public.users u
  WHERE u.id = v_claim.user_id
    AND u.organization_id = v_claim.organization_id
    AND u.status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACTIVE_ACTOR_NOT_FOUND' USING ERRCODE = '42501';
  END IF;

  IF v_actor.role NOT IN ('work:owner', 'work:admin', 'school:admin') THEN
    RAISE EXCEPTION 'ORG_SETTINGS_PERMISSION_DENIED' USING ERRCODE = '42501';
  END IF;

  IF v_actor.custom_permissions IS NOT NULL AND EXISTS (
    SELECT 1
    FROM jsonb_array_elements_text(COALESCE(v_actor.custom_permissions->'restricted', '[]'::jsonb)) AS r(perm)
    WHERE r.perm = 'org:edit_settings'
  ) THEN
    RAISE EXCEPTION 'ORG_SETTINGS_PERMISSION_RESTRICTED' USING ERRCODE = '42501';
  END IF;

  IF p_patch IS NULL OR jsonb_typeof(p_patch) <> 'object' THEN
    RAISE EXCEPTION 'INVALID_SETTINGS_PATCH' USING ERRCODE = '22023';
  END IF;

  FOR v_key IN SELECT k FROM jsonb_object_keys(p_patch) AS k
  LOOP
    IF v_key = ANY(ARRAY[
      'subscriptionPlan', 'subscription_plan',
      'subscriptionStatus', 'subscription_status',
      'accessBlocked', 'access_blocked',
      'seatLimit', 'seat_limit',
      'monthlyPriceEstimate', 'monthly_price_estimate',
      'monthlyPriceUsd', 'monthly_price_usd',
      'planTier', 'plan_tier',
      'billingCycle', 'billing_cycle',
      'paymentStatus', 'payment_status',
      'startDate', 'start_date',
      'endDate', 'end_date',
      'autoRenew', 'auto_renew',
      'gracePeriodDays', 'grace_period_days',
      'domain', 'id', 'slug', 'createdAt', 'created_at'
    ]) THEN
      RAISE EXCEPTION 'COMMERCIAL_FIELDS_FORBIDDEN_IN_ORG_SETTINGS: %', v_key USING ERRCODE = '42501';
    END IF;

    IF NOT (v_key = ANY(ARRAY[
      'name', 'tagline',
      'logoUrl', 'logo_url',
      'customSubdomain', 'custom_subdomain',
      'ageGroupTier', 'age_group_tier',
      'currency', 'timezone',
      'brandAccent', 'brand_accent',
      'branding',
      'workSchedule', 'work_schedule',
      'geofence',
      'pointsConfig', 'points_config',
      'rewardBudget', 'reward_budget',
      'securityConfig', 'security_config',
      'featuresConfig', 'features_config',
      'interruptionPolicy', 'interruption_policy',
      'settings',
      'adminName', 'admin_name',
      'adminEmail', 'admin_email',
      'contactPhone', 'contact_phone'
    ])) THEN
      RAISE EXCEPTION 'UNSUPPORTED_ORG_SETTINGS_FIELD: %', v_key USING ERRCODE = '22023';
    END IF;
  END LOOP;

  SELECT * INTO v_org FROM public.organizations o WHERE o.id = v_claim.organization_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORG_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF p_patch ? 'name' THEN
    v_name := NULLIF(BTRIM(COALESCE(p_patch->>'name', '')), '');
    IF v_name IS NULL OR LENGTH(v_name) < 2 THEN
      RAISE EXCEPTION 'INVALID_ORG_NAME' USING ERRCODE = '22023';
    END IF;
  ELSE
    v_name := v_org.name;
  END IF;

  IF (p_patch ? 'ageGroupTier') OR (p_patch ? 'age_group_tier') THEN
    v_age_tier := LOWER(BTRIM(COALESCE(p_patch->>'ageGroupTier', p_patch->>'age_group_tier', '')));
    IF v_age_tier NOT IN ('elementary', 'secondary', 'university_adult') THEN
      RAISE EXCEPTION 'INVALID_AGE_GROUP_TIER' USING ERRCODE = '22023';
    END IF;
  ELSE
    v_age_tier := v_org.age_group_tier;
  END IF;

  IF (p_patch ? 'customSubdomain') OR (p_patch ? 'custom_subdomain') THEN
    v_subdomain := NULLIF(LOWER(BTRIM(COALESCE(p_patch->>'customSubdomain', p_patch->>'custom_subdomain', ''))), '');
    IF v_subdomain IS NOT NULL THEN
      IF v_subdomain !~ '^[a-z0-9]([a-z0-9-]{1,46}[a-z0-9])?$' THEN
        RAISE EXCEPTION 'INVALID_SUBDOMAIN_FORMAT' USING ERRCODE = '22023';
      END IF;
      IF EXISTS (
        SELECT 1 FROM public.organizations o2
        WHERE o2.id <> v_org.id AND LOWER(o2.custom_subdomain) = v_subdomain
      ) THEN
        RAISE EXCEPTION 'SUBDOMAIN_ALREADY_TAKEN: %', v_subdomain USING ERRCODE = '23505';
      END IF;
    END IF;
  ELSE
    v_subdomain := v_org.custom_subdomain;
  END IF;

  UPDATE public.organizations
  SET name = v_name,
      tagline = CASE WHEN p_patch ? 'tagline' THEN COALESCE(BTRIM(p_patch->>'tagline'), '') ELSE tagline END,
      logo_url = CASE
        WHEN p_patch ? 'logoUrl' THEN NULLIF(BTRIM(COALESCE(p_patch->>'logoUrl', '')), '')
        WHEN p_patch ? 'logo_url' THEN NULLIF(BTRIM(COALESCE(p_patch->>'logo_url', '')), '')
        ELSE logo_url
      END,
      custom_subdomain = v_subdomain,
      age_group_tier = v_age_tier,
      currency = CASE WHEN p_patch ? 'currency' THEN UPPER(BTRIM(p_patch->>'currency')) ELSE currency END,
      timezone = CASE WHEN p_patch ? 'timezone' AND LENGTH(BTRIM(COALESCE(p_patch->>'timezone', ''))) >= 3 THEN BTRIM(p_patch->>'timezone') ELSE timezone END,
      brand_accent = CASE
        WHEN p_patch ? 'brandAccent' THEN BTRIM(p_patch->>'brandAccent')
        WHEN p_patch ? 'brand_accent' THEN BTRIM(p_patch->>'brand_accent')
        ELSE brand_accent
      END,
      branding = CASE WHEN p_patch ? 'branding' AND jsonb_typeof(p_patch->'branding') = 'object' THEN branding || (p_patch->'branding') ELSE branding END,
      work_schedule = CASE
        WHEN p_patch ? 'workSchedule' AND jsonb_typeof(p_patch->'workSchedule') = 'object' THEN work_schedule || (p_patch->'workSchedule')
        WHEN p_patch ? 'work_schedule' AND jsonb_typeof(p_patch->'work_schedule') = 'object' THEN work_schedule || (p_patch->'work_schedule')
        ELSE work_schedule
      END,
      geofence = CASE WHEN p_patch ? 'geofence' AND jsonb_typeof(p_patch->'geofence') = 'object' THEN geofence || (p_patch->'geofence') ELSE geofence END,
      points_config = CASE
        WHEN p_patch ? 'pointsConfig' AND jsonb_typeof(p_patch->'pointsConfig') = 'object' THEN points_config || (p_patch->'pointsConfig')
        WHEN p_patch ? 'points_config' AND jsonb_typeof(p_patch->'points_config') = 'object' THEN points_config || (p_patch->'points_config')
        ELSE points_config
      END,
      reward_budget = CASE
        WHEN p_patch ? 'rewardBudget' AND jsonb_typeof(p_patch->'rewardBudget') = 'object' THEN COALESCE(reward_budget, '{}'::jsonb) || (p_patch->'rewardBudget')
        WHEN p_patch ? 'reward_budget' AND jsonb_typeof(p_patch->'reward_budget') = 'object' THEN COALESCE(reward_budget, '{}'::jsonb) || (p_patch->'reward_budget')
        ELSE reward_budget
      END,
      security_config = CASE
        WHEN p_patch ? 'securityConfig' AND jsonb_typeof(p_patch->'securityConfig') = 'object' THEN security_config || (p_patch->'securityConfig')
        WHEN p_patch ? 'security_config' AND jsonb_typeof(p_patch->'security_config') = 'object' THEN security_config || (p_patch->'security_config')
        ELSE security_config
      END,
      features_config = CASE
        WHEN p_patch ? 'featuresConfig' AND jsonb_typeof(p_patch->'featuresConfig') = 'object' THEN COALESCE(features_config, '{}'::jsonb) || (p_patch->'featuresConfig')
        WHEN p_patch ? 'features_config' AND jsonb_typeof(p_patch->'features_config') = 'object' THEN COALESCE(features_config, '{}'::jsonb) || (p_patch->'features_config')
        ELSE features_config
      END,
      interruption_policy = CASE
        WHEN p_patch ? 'interruptionPolicy' AND jsonb_typeof(p_patch->'interruptionPolicy') = 'object' THEN interruption_policy || (p_patch->'interruptionPolicy')
        WHEN p_patch ? 'interruption_policy' AND jsonb_typeof(p_patch->'interruption_policy') = 'object' THEN interruption_policy || (p_patch->'interruption_policy')
        ELSE interruption_policy
      END,
      settings = CASE WHEN p_patch ? 'settings' AND jsonb_typeof(p_patch->'settings') = 'object' THEN settings || (p_patch->'settings') ELSE settings END,
      admin_name = CASE
        WHEN p_patch ? 'adminName' THEN NULLIF(BTRIM(COALESCE(p_patch->>'adminName', '')), '')
        WHEN p_patch ? 'admin_name' THEN NULLIF(BTRIM(COALESCE(p_patch->>'admin_name', '')), '')
        ELSE admin_name
      END,
      admin_email = CASE
        WHEN p_patch ? 'adminEmail' THEN NULLIF(LOWER(BTRIM(COALESCE(p_patch->>'adminEmail', ''))), '')
        WHEN p_patch ? 'admin_email' THEN NULLIF(LOWER(BTRIM(COALESCE(p_patch->>'admin_email', ''))), '')
        ELSE admin_email
      END,
      contact_phone = CASE
        WHEN p_patch ? 'contactPhone' THEN NULLIF(BTRIM(COALESCE(p_patch->>'contactPhone', '')), '')
        WHEN p_patch ? 'contact_phone' THEN NULLIF(BTRIM(COALESCE(p_patch->>'contact_phone', '')), '')
        ELSE contact_phone
      END,
      updated_at = v_now
  WHERE id = v_org.id;

  SELECT * INTO v_org FROM public.organizations o WHERE o.id = v_org.id;

  PERFORM public._audit_append_internal(
    NULL,
    v_org.id,
    v_org.domain,
    v_actor.id,
    v_actor.email,
    v_actor.role,
    'ORG_CONFIG_UPDATE',
    v_org.id,
    format('Updated operational organization settings for %s', v_org.name),
    'organization',
    jsonb_build_object('updatedKeys', (SELECT jsonb_agg(k) FROM jsonb_object_keys(p_patch) AS k))
  );

  RETURN QUERY SELECT v_org.id, v_org.name, v_org.currency, v_org.timezone, v_org.custom_subdomain, v_org.updated_at;
END;
$$;

-- 4.5 Narrow Audited Subscription / Billing RPCs
CREATE OR REPLACE FUNCTION public.billing_schedule_plan_downgrade(
  p_organization_id TEXT,
  p_target_plan_tier TEXT,
  p_target_billing_cycle TEXT DEFAULT NULL,
  p_target_seat_limit INTEGER DEFAULT NULL,
  p_reason TEXT DEFAULT NULL
)
RETURNS TABLE (
  subscription_id TEXT,
  organization_id TEXT,
  scheduled_plan_change JSONB,
  updated_at TIMESTAMPTZ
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
  v_clean_org_id TEXT;
  v_target_tier TEXT;
  v_cur_rank INTEGER;
  v_target_rank INTEGER;
  v_cycle TEXT;
  v_requested_seats INTEGER;
  v_occupied INTEGER;
  v_sched JSONB;
  v_reason TEXT;
  v_now TIMESTAMPTZ := clock_timestamp();
BEGIN
  SELECT * INTO v_claim FROM public._app_verified_claim() LIMIT 1;
  IF NOT FOUND OR v_claim.user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATED_CONTEXT_REQUIRED' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_actor
  FROM public.users u
  WHERE u.id = v_claim.user_id
    AND u.organization_id = v_claim.organization_id
    AND u.status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACTIVE_ACTOR_NOT_FOUND' USING ERRCODE = '42501';
  END IF;

  v_clean_org_id := NULLIF(BTRIM(COALESCE(p_organization_id, '')), '');
  IF v_actor.role = 'platform:platform_admin' THEN
    IF v_clean_org_id IS NULL THEN
      RAISE EXCEPTION 'TARGET_ORGANIZATION_REQUIRED' USING ERRCODE = '22023';
    END IF;
  ELSIF v_actor.role IN ('work:owner', 'school:admin') THEN
    IF v_clean_org_id IS DISTINCT FROM v_actor.organization_id THEN
      RAISE EXCEPTION 'CROSS_ORG_BILLING_DENIED' USING ERRCODE = '42501';
    END IF;
  ELSE
    RAISE EXCEPTION 'BILLING_OWNER_ONLY' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_org FROM public.organizations o WHERE o.id = v_clean_org_id FOR UPDATE;
  SELECT * INTO v_sub FROM public.subscriptions s WHERE s.organization_id = v_clean_org_id FOR UPDATE;
  IF v_org.id IS NULL OR v_sub.id IS NULL THEN
    RAISE EXCEPTION 'SUBSCRIPTION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF v_actor.role <> 'platform:platform_admin' THEN
    IF v_sub.status IN ('suspended', 'cancelled', 'expired') OR v_sub.access_blocked OR v_org.access_blocked THEN
      RAISE EXCEPTION 'SUBSCRIPTION_LOCKED_PLATFORM_APPROVAL_REQUIRED' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF v_sub.is_trial OR v_sub.status <> 'active' OR v_sub.end_date <= v_now THEN
    RAISE EXCEPTION 'SCHEDULED_DOWNGRADE_REQUIRES_ACTIVE_PAID_TERM' USING ERRCODE = '42501';
  END IF;

  v_target_tier := CASE LOWER(BTRIM(COALESCE(p_target_plan_tier, '')))
    WHEN 'starter' THEN 'starter'
    WHEN 'growth' THEN 'growth'
    WHEN 'enterprise' THEN 'enterprise'
    ELSE NULL
  END;
  IF v_target_tier IS NULL THEN
    RAISE EXCEPTION 'INVALID_TARGET_PLAN_TIER' USING ERRCODE = '22023';
  END IF;

  v_cur_rank := CASE LOWER(BTRIM(v_sub.plan_tier)) WHEN 'starter' THEN 1 WHEN 'growth' THEN 2 ELSE 3 END;
  v_target_rank := CASE v_target_tier WHEN 'starter' THEN 1 WHEN 'growth' THEN 2 ELSE 3 END;
  IF v_target_rank >= v_cur_rank THEN
    RAISE EXCEPTION 'TARGET_TIER_MUST_BE_LOWER_THAN_ACTIVE_TIER' USING ERRCODE = '22023';
  END IF;

  v_cycle := LOWER(BTRIM(COALESCE(NULLIF(p_target_billing_cycle, ''), v_sub.billing_cycle)));
  IF v_cycle NOT IN ('monthly', 'quarterly', 'annual') THEN
    RAISE EXCEPTION 'INVALID_BILLING_CYCLE' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_pricing FROM public._billing_compute_canonical_pricing(v_target_tier, COALESCE(p_target_seat_limit, 0), v_cycle);
  v_requested_seats := COALESCE(p_target_seat_limit, v_pricing.included_seats);
  IF v_requested_seats < 1 OR v_requested_seats > v_pricing.included_seats THEN
    RAISE EXCEPTION 'TARGET_SEAT_LIMIT_EXCEEDS_DOWNGRADE_PLAN_CAP' USING ERRCODE = '22023';
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_occupied
  FROM public.users u
  WHERE u.organization_id = v_org.id
    AND u.status IN ('active', 'invited')
    AND u.role <> 'platform:platform_admin';

  IF v_occupied > v_requested_seats THEN
    RAISE EXCEPTION 'SEATS_IN_USE: % occupied seats exceed target limit %', v_occupied, v_requested_seats USING ERRCODE = '42501';
  END IF;

  v_reason := COALESCE(
    NULLIF(BTRIM(COALESCE(p_reason, '')), ''),
    format('Scheduled downgrade to %s (%s seats) at billing cycle end.', v_pricing.plan_name, v_requested_seats)
  );

  v_sched := jsonb_build_object(
    'targetPlanTier', v_pricing.official_plan,
    'targetBillingCycle', v_cycle,
    'targetSeatLimit', v_requested_seats,
    'effectiveAt', to_char(v_sub.end_date AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'requestedById', v_actor.id,
    'requestedByName', v_actor.display_name,
    'requestedAt', to_char(v_now AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'reason', v_reason
  );

  UPDATE public.subscriptions
  SET scheduled_plan_change = v_sched,
      updated_at = v_now
  WHERE id = v_sub.id;

  INSERT INTO public.subscription_history (
    id, subscription_id, organization_id, organization_name, action,
    actor_id, actor_name, actor_role, reason, previous_values, new_values, created_at
  ) VALUES (
    'subh-' || encode(public.gen_random_bytes(8), 'hex'),
    v_sub.id, v_org.id, v_org.name, 'plan_changed',
    v_actor.id, v_actor.display_name, v_actor.role, v_reason,
    jsonb_build_object('planName', v_sub.plan_name, 'seatLimit', v_sub.seat_limit),
    jsonb_build_object('scheduledPlanTier', v_pricing.official_plan, 'targetSeatLimit', v_requested_seats, 'effectiveAt', v_sub.end_date),
    v_now
  );

  PERFORM public._audit_append_internal(
    NULL,
    v_org.id,
    v_org.domain,
    v_actor.id,
    v_actor.email,
    v_actor.role,
    'BUSINESS_SUBSCRIPTION_SCHEDULED_CHANGE',
    v_sub.id,
    v_reason,
    'subscription',
    v_sched
  );

  RETURN QUERY SELECT v_sub.id, v_org.id, v_sched, v_now;
END;
$$;

CREATE OR REPLACE FUNCTION public.billing_cancel_scheduled_plan_change(
  p_organization_id TEXT,
  p_reason TEXT DEFAULT NULL
)
RETURNS TABLE (
  subscription_id TEXT,
  organization_id TEXT,
  cancelled_target_tier TEXT,
  updated_at TIMESTAMPTZ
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
  v_clean_org_id TEXT;
  v_prev_target TEXT;
  v_reason TEXT;
  v_now TIMESTAMPTZ := clock_timestamp();
BEGIN
  SELECT * INTO v_claim FROM public._app_verified_claim() LIMIT 1;
  IF NOT FOUND OR v_claim.user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATED_CONTEXT_REQUIRED' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_actor
  FROM public.users u
  WHERE u.id = v_claim.user_id
    AND u.organization_id = v_claim.organization_id
    AND u.status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACTIVE_ACTOR_NOT_FOUND' USING ERRCODE = '42501';
  END IF;

  v_clean_org_id := NULLIF(BTRIM(COALESCE(p_organization_id, '')), '');
  IF v_actor.role = 'platform:platform_admin' THEN
    IF v_clean_org_id IS NULL THEN
      RAISE EXCEPTION 'TARGET_ORGANIZATION_REQUIRED' USING ERRCODE = '22023';
    END IF;
  ELSIF v_actor.role IN ('work:owner', 'school:admin') THEN
    IF v_clean_org_id IS DISTINCT FROM v_actor.organization_id THEN
      RAISE EXCEPTION 'CROSS_ORG_BILLING_DENIED' USING ERRCODE = '42501';
    END IF;
  ELSE
    RAISE EXCEPTION 'BILLING_OWNER_ONLY' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_org FROM public.organizations o WHERE o.id = v_clean_org_id FOR UPDATE;
  SELECT * INTO v_sub FROM public.subscriptions s WHERE s.organization_id = v_clean_org_id FOR UPDATE;
  IF v_org.id IS NULL OR v_sub.id IS NULL THEN
    RAISE EXCEPTION 'SUBSCRIPTION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF v_sub.scheduled_plan_change IS NULL THEN
    RAISE EXCEPTION 'NO_SCHEDULED_CHANGE' USING ERRCODE = 'P0002';
  END IF;

  v_prev_target := COALESCE(v_sub.scheduled_plan_change->>'targetPlanTier', 'unknown');
  v_reason := COALESCE(
    NULLIF(BTRIM(COALESCE(p_reason, '')), ''),
    format('Cancelled scheduled downgrade to %s; keeping %s.', v_prev_target, v_sub.plan_name)
  );

  UPDATE public.subscriptions
  SET scheduled_plan_change = NULL,
      updated_at = v_now
  WHERE id = v_sub.id;

  INSERT INTO public.subscription_history (
    id, subscription_id, organization_id, organization_name, action,
    actor_id, actor_name, actor_role, reason, previous_values, new_values, created_at
  ) VALUES (
    'subh-' || encode(public.gen_random_bytes(8), 'hex'),
    v_sub.id, v_org.id, v_org.name, 'plan_changed',
    v_actor.id, v_actor.display_name, v_actor.role, v_reason,
    jsonb_build_object('scheduledPlanChange', v_sub.scheduled_plan_change),
    jsonb_build_object('scheduledPlanChange', NULL),
    v_now
  );

  PERFORM public._audit_append_internal(
    NULL,
    v_org.id,
    v_org.domain,
    v_actor.id,
    v_actor.email,
    v_actor.role,
    'BUSINESS_SUBSCRIPTION_SCHEDULED_CHANGE_CANCELLED',
    v_sub.id,
    format('Cancelled scheduled downgrade to %s on %s', v_prev_target, v_org.name),
    'subscription',
    jsonb_build_object('cancelledTargetTier', v_prev_target)
  );

  RETURN QUERY SELECT v_sub.id, v_org.id, v_prev_target, v_now;
END;
$$;

CREATE OR REPLACE FUNCTION public.billing_set_auto_renew(
  p_organization_id TEXT,
  p_auto_renew BOOLEAN,
  p_reason TEXT DEFAULT NULL
)
RETURNS TABLE (
  subscription_id TEXT,
  organization_id TEXT,
  auto_renew BOOLEAN,
  manual_renewal_required BOOLEAN,
  updated_at TIMESTAMPTZ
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
  v_clean_org_id TEXT;
  v_next_auto BOOLEAN;
  v_reason TEXT;
  v_audit_action TEXT;
  v_hist_action TEXT;
  v_now TIMESTAMPTZ := clock_timestamp();
BEGIN
  IF p_auto_renew IS NULL THEN
    RAISE EXCEPTION 'AUTO_RENEW_FLAG_REQUIRED' USING ERRCODE = '22023';
  END IF;
  v_next_auto := p_auto_renew;

  SELECT * INTO v_claim FROM public._app_verified_claim() LIMIT 1;
  IF NOT FOUND OR v_claim.user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATED_CONTEXT_REQUIRED' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_actor
  FROM public.users u
  WHERE u.id = v_claim.user_id
    AND u.organization_id = v_claim.organization_id
    AND u.status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACTIVE_ACTOR_NOT_FOUND' USING ERRCODE = '42501';
  END IF;

  v_clean_org_id := NULLIF(BTRIM(COALESCE(p_organization_id, '')), '');
  IF v_actor.role = 'platform:platform_admin' THEN
    IF v_clean_org_id IS NULL THEN
      RAISE EXCEPTION 'TARGET_ORGANIZATION_REQUIRED' USING ERRCODE = '22023';
    END IF;
  ELSIF v_actor.role IN ('work:owner', 'school:admin') THEN
    IF v_clean_org_id IS DISTINCT FROM v_actor.organization_id THEN
      RAISE EXCEPTION 'CROSS_ORG_BILLING_DENIED' USING ERRCODE = '42501';
    END IF;
  ELSE
    RAISE EXCEPTION 'BILLING_OWNER_ONLY' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_org FROM public.organizations o WHERE o.id = v_clean_org_id FOR UPDATE;
  SELECT * INTO v_sub FROM public.subscriptions s WHERE s.organization_id = v_clean_org_id FOR UPDATE;
  IF v_org.id IS NULL OR v_sub.id IS NULL THEN
    RAISE EXCEPTION 'SUBSCRIPTION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF v_actor.role <> 'platform:platform_admin' THEN
    IF v_sub.status IN ('suspended', 'cancelled', 'expired') OR v_sub.access_blocked OR v_org.access_blocked THEN
      RAISE EXCEPTION 'SUBSCRIPTION_LOCKED_PLATFORM_APPROVAL_REQUIRED' USING ERRCODE = '42501';
    END IF;
  END IF;

  v_hist_action := CASE WHEN v_next_auto THEN 'auto_renew_enabled' ELSE 'auto_renew_disabled' END;
  v_audit_action := CASE
    WHEN v_actor.role = 'platform:platform_admin' AND v_next_auto THEN 'SUBSCRIPTION_AUTO_RENEW_ENABLED'
    WHEN v_actor.role = 'platform:platform_admin' AND NOT v_next_auto THEN 'SUBSCRIPTION_AUTO_RENEW_DISABLED'
    WHEN v_next_auto THEN 'BUSINESS_SUBSCRIPTION_AUTO_RENEW_ENABLED'
    ELSE 'BUSINESS_SUBSCRIPTION_AUTO_RENEW_DISABLED'
  END;
  v_reason := COALESCE(
    NULLIF(BTRIM(COALESCE(p_reason, '')), ''),
    CASE WHEN v_next_auto THEN 'Automatic renewal enabled.' ELSE 'Automatic renewal disabled.' END
  );

  UPDATE public.subscriptions
  SET auto_renew = v_next_auto,
      manual_renewal_required = NOT v_next_auto,
      scheduled_cancellation_date = CASE WHEN v_next_auto THEN NULL ELSE scheduled_cancellation_date END,
      updated_at = v_now
  WHERE id = v_sub.id;

  INSERT INTO public.subscription_history (
    id, subscription_id, organization_id, organization_name, action,
    actor_id, actor_name, actor_role, reason, previous_values, new_values, created_at
  ) VALUES (
    'subh-' || encode(public.gen_random_bytes(8), 'hex'),
    v_sub.id, v_org.id, v_org.name, v_hist_action,
    v_actor.id, v_actor.display_name, v_actor.role, v_reason,
    jsonb_build_object('autoRenew', v_sub.auto_renew, 'manualRenewalRequired', v_sub.manual_renewal_required),
    jsonb_build_object('autoRenew', v_next_auto, 'manualRenewalRequired', NOT v_next_auto),
    v_now
  );

  PERFORM public._audit_append_internal(
    NULL,
    v_org.id,
    v_org.domain,
    v_actor.id,
    v_actor.email,
    v_actor.role,
    v_audit_action,
    v_sub.id,
    v_reason,
    'subscription',
    jsonb_build_object('autoRenew', v_next_auto)
  );

  RETURN QUERY SELECT v_sub.id, v_org.id, v_next_auto, (NOT v_next_auto), v_now;
END;
$$;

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

  IF v_action = 'activate' THEN
    UPDATE public.subscriptions
    SET status = 'active',
        access_blocked = FALSE,
        payment_status = 'paid',
        outstanding_balance_usd = 0,
        suspension_reason = NULL,
        cancellation_reason = NULL,
        updated_at = v_now
    WHERE id = v_sub.id;

    UPDATE public.organizations
    SET subscription_status = 'active',
        access_blocked = FALSE,
        updated_at = v_now
    WHERE id = v_org.id;

    v_hist_action := 'activated';
    v_audit_action := 'SUBSCRIPTION_ACTIVATED';
    v_reason := COALESCE(v_reason, 'Subscription activated by Platform Owner.');

  ELSIF v_action = 'suspend' THEN
    UPDATE public.subscriptions
    SET status = 'suspended',
        access_blocked = TRUE,
        suspension_reason = v_reason,
        updated_at = v_now
    WHERE id = v_sub.id;

    UPDATE public.organizations
    SET subscription_status = 'suspended',
        access_blocked = TRUE,
        updated_at = v_now
    WHERE id = v_org.id;

    UPDATE public.user_sessions
    SET revoked_at = v_now,
        revocation_reason = 'org_suspended_by_platform'
    WHERE organization_id = v_org.id AND revoked_at IS NULL;
    GET DIAGNOSTICS v_revoked = ROW_COUNT;

    v_hist_action := 'suspended';
    v_audit_action := 'SUBSCRIPTION_SUSPENDED';

  ELSIF v_action = 'block_access' THEN
    UPDATE public.subscriptions SET access_blocked = TRUE, updated_at = v_now WHERE id = v_sub.id;
    UPDATE public.organizations SET access_blocked = TRUE, updated_at = v_now WHERE id = v_org.id;

    UPDATE public.user_sessions
    SET revoked_at = v_now,
        revocation_reason = 'org_blocked_by_platform'
    WHERE organization_id = v_org.id AND revoked_at IS NULL;
    GET DIAGNOSTICS v_revoked = ROW_COUNT;

    v_hist_action := 'access_blocked';
    v_audit_action := 'SUBSCRIPTION_ACCESS_BLOCKED';

  ELSIF v_action = 'unblock_access' THEN
    UPDATE public.subscriptions
    SET access_blocked = FALSE,
        status = CASE WHEN status = 'suspended' THEN 'active' ELSE status END,
        updated_at = v_now
    WHERE id = v_sub.id;

    UPDATE public.organizations
    SET access_blocked = FALSE,
        subscription_status = CASE WHEN subscription_status = 'suspended' THEN 'active' ELSE subscription_status END,
        updated_at = v_now
    WHERE id = v_org.id;

    v_hist_action := 'access_unblocked';
    v_audit_action := 'SUBSCRIPTION_ACCESS_UNBLOCKED';
    v_reason := COALESCE(v_reason, 'Platform Owner lifted manual access block.');

  ELSIF v_action = 'cancel' THEN
    UPDATE public.subscriptions
    SET status = 'cancelled',
        auto_renew = FALSE,
        access_blocked = TRUE,
        cancellation_reason = v_reason,
        pending_upgrade = NULL,
        scheduled_plan_change = NULL,
        updated_at = v_now
    WHERE id = v_sub.id;

    UPDATE public.organizations
    SET subscription_status = 'cancelled',
        access_blocked = TRUE,
        updated_at = v_now
    WHERE id = v_org.id;

    UPDATE public.subscription_contracts
    SET status = 'cancelled'
    WHERE organization_id = v_org.id AND subscription_id = v_sub.id AND status IN ('active', 'extended');

    UPDATE public.user_sessions
    SET revoked_at = v_now,
        revocation_reason = 'org_cancelled_by_platform'
    WHERE organization_id = v_org.id AND revoked_at IS NULL;
    GET DIAGNOSTICS v_revoked = ROW_COUNT;

    v_hist_action := 'cancelled';
    v_audit_action := 'SUBSCRIPTION_CANCELLED';

  ELSIF v_action = 'schedule_cancellation' THEN
    IF p_scheduled_cancellation_date IS NULL OR p_scheduled_cancellation_date <= v_now THEN
      RAISE EXCEPTION 'VALID_FUTURE_CANCELLATION_DATE_REQUIRED' USING ERRCODE = '22023';
    END IF;

    UPDATE public.subscriptions
    SET scheduled_cancellation_date = p_scheduled_cancellation_date,
        auto_renew = FALSE,
        updated_at = v_now
    WHERE id = v_sub.id;

    v_hist_action := 'scheduled_cancellation';
    v_audit_action := 'SUBSCRIPTION_SCHEDULED_CANCELLATION';
    v_reason := COALESCE(v_reason, format('Cancellation scheduled for %s.', to_char(p_scheduled_cancellation_date AT TIME ZONE 'UTC', 'YYYY-MM-DD')));

  ELSIF v_action = 'end_contract' THEN
    UPDATE public.subscriptions
    SET status = 'expired',
        auto_renew = FALSE,
        access_blocked = TRUE,
        end_date = v_now,
        updated_at = v_now
    WHERE id = v_sub.id;

    UPDATE public.organizations
    SET subscription_status = 'expired',
        access_blocked = TRUE,
        updated_at = v_now
    WHERE id = v_org.id;

    UPDATE public.subscription_contracts
    SET status = 'expired'
    WHERE organization_id = v_org.id AND subscription_id = v_sub.id AND status IN ('active', 'extended');

    UPDATE public.user_sessions
    SET revoked_at = v_now,
        revocation_reason = 'org_contract_ended'
    WHERE organization_id = v_org.id AND revoked_at IS NULL;
    GET DIAGNOSTICS v_revoked = ROW_COUNT;

    v_hist_action := 'contract_ended';
    v_audit_action := 'SUBSCRIPTION_CONTRACT_ENDED';

  ELSIF v_action = 'extend_contract' THEN
    IF p_new_end_date IS NOT NULL THEN
      v_next_end := p_new_end_date;
    ELSE
      v_next_end := GREATEST(v_now, COALESCE(v_sub.end_date, v_now)) + make_interval(days => GREATEST(1, COALESCE(p_extend_days, 30)));
    END IF;

    UPDATE public.subscriptions
    SET end_date = v_next_end,
        next_billing_date = v_next_end,
        notified_thresholds_days = '[]'::jsonb,
        status = CASE WHEN status IN ('expired', 'grace_period') THEN 'active' ELSE status END,
        access_blocked = CASE WHEN status IN ('expired', 'grace_period') THEN FALSE ELSE access_blocked END,
        updated_at = v_now
    WHERE id = v_sub.id;

    IF v_sub.status IN ('expired', 'grace_period') THEN
      UPDATE public.organizations
      SET subscription_status = 'active',
          access_blocked = FALSE,
          updated_at = v_now
      WHERE id = v_org.id;
    END IF;

    UPDATE public.subscription_contracts
    SET end_date = v_next_end,
        status = 'extended'
    WHERE id = (
      SELECT sc.id FROM public.subscription_contracts sc
      WHERE sc.organization_id = v_org.id AND sc.subscription_id = v_sub.id
        AND sc.status IN ('active', 'expired', 'extended')
      ORDER BY sc.version DESC LIMIT 1
    );

    v_hist_action := 'contract_extended';
    v_audit_action := 'SUBSCRIPTION_CONTRACT_EXTENDED';
    v_reason := COALESCE(v_reason, format('Extended contract end date to %s.', to_char(v_next_end AT TIME ZONE 'UTC', 'YYYY-MM-DD')));

  ELSIF v_action = 'grant_grace_period' THEN
    v_grace_days := LEAST(GREATEST(COALESCE(p_grace_period_days, 14), 1), 90);
    v_grace_end := GREATEST(v_now, COALESCE(v_sub.end_date, v_now)) + make_interval(days => v_grace_days);

    UPDATE public.subscriptions
    SET grace_period_days = v_grace_days,
        grace_period_ends_at = v_grace_end,
        status = 'grace_period',
        access_blocked = FALSE,
        updated_at = v_now
    WHERE id = v_sub.id;

    UPDATE public.organizations
    SET subscription_status = 'grace_period',
        access_blocked = FALSE,
        updated_at = v_now
    WHERE id = v_org.id;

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

    UPDATE public.subscriptions
    SET status = 'active',
        access_blocked = FALSE,
        suspension_reason = NULL,
        cancellation_reason = NULL,
        scheduled_cancellation_date = NULL,
        end_date = v_next_end,
        next_billing_date = v_next_end,
        payment_status = CASE WHEN payment_status = 'overdue' THEN 'paid' ELSE payment_status END,
        outstanding_balance_usd = CASE WHEN payment_status = 'overdue' THEN 0 ELSE outstanding_balance_usd END,
        last_payment_date = CASE WHEN payment_status = 'overdue' THEN v_now ELSE last_payment_date END,
        updated_at = v_now
    WHERE id = v_sub.id;

    UPDATE public.organizations
    SET subscription_status = 'active',
        access_blocked = FALSE,
        updated_at = v_now
    WHERE id = v_org.id;

    v_hist_action := 'reactivated';
    v_audit_action := 'SUBSCRIPTION_REACTIVATED';
    v_reason := COALESCE(v_reason, 'Business subscription reactivated and access restored cleanly.');

  ELSE
    -- 'update_policy': strictly billing policy toggles only
    UPDATE public.subscriptions
    SET block_when_unpaid = COALESCE(p_block_when_unpaid, block_when_unpaid),
        manual_renewal_required = COALESCE(p_manual_renewal_required, manual_renewal_required),
        expiration_notifications_enabled = COALESCE(p_expiration_notifications_enabled, expiration_notifications_enabled),
        grace_period_days = COALESCE(LEAST(GREATEST(p_grace_period_days, 0), 90), grace_period_days),
        updated_at = v_now
    WHERE id = v_sub.id;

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
    NULL,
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
    UPDATE public.subscriptions
    SET payment_status = 'paid',
        outstanding_balance_usd = v_next_outstanding,
        last_payment_date = v_now,
        status = CASE WHEN status = 'pending_payment' THEN 'active' ELSE status END,
        access_blocked = CASE WHEN status = 'pending_payment' THEN FALSE ELSE access_blocked END,
        updated_at = v_now
    WHERE id = v_sub.id;

    IF v_sub.status = 'pending_payment' THEN
      UPDATE public.organizations
      SET subscription_status = 'active',
          access_blocked = FALSE,
          updated_at = v_now
      WHERE id = v_org.id;
    END IF;

    v_hist_action := 'payment_recorded';
    v_audit_action := 'SUBSCRIPTION_PAYMENT_RECORDED';
    v_reason := COALESCE(v_reason, format('Confirmed manual payment of $%s.', v_amt));
  ELSE
    v_next_outstanding := COALESCE(v_sub.outstanding_balance_usd, 0) + v_amt;
    UPDATE public.subscriptions
    SET payment_status = v_pay_status,
        outstanding_balance_usd = v_next_outstanding,
        status = CASE WHEN block_when_unpaid THEN 'pending_payment' ELSE status END,
        access_blocked = CASE WHEN block_when_unpaid THEN TRUE ELSE access_blocked END,
        updated_at = v_now
    WHERE id = v_sub.id;

    IF v_sub.block_when_unpaid THEN
      UPDATE public.organizations
      SET subscription_status = 'pending_payment',
          access_blocked = TRUE,
          updated_at = v_now
      WHERE id = v_org.id;

      UPDATE public.user_sessions
      SET revoked_at = v_now,
          revocation_reason = 'org_payment_overdue'
      WHERE organization_id = v_org.id AND revoked_at IS NULL;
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
    jsonb_build_object('paymentStatus', v_sub.payment_status, 'outstandingBalanceUsd', v_sub.outstanding_balance_usd),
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
-- 5. Function Ownership, Schema Lockdown & Least-Privilege Grants
-- ============================================================================
ALTER FUNCTION public.billing_apply_verified_webhook_outcome_v2(TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT, INTEGER, TEXT, TEXT, BOOLEAN, BOOLEAN) OWNER TO focus_definer;
ALTER FUNCTION public.platform_grant_temporary_entitlement(TEXT, TEXT, INTEGER, TIMESTAMPTZ, TEXT, TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.platform_revoke_temporary_entitlement(TEXT, TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.platform_upsert_plan(TEXT, TEXT, NUMERIC, NUMERIC, INTEGER, INTEGER, BOOLEAN, BOOLEAN, NUMERIC, JSONB, JSONB, BOOLEAN) OWNER TO focus_definer;
ALTER FUNCTION public.org_update_operational_settings(TEXT, JSONB) OWNER TO focus_definer;
ALTER FUNCTION public.billing_schedule_plan_downgrade(TEXT, TEXT, TEXT, INTEGER, TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.billing_cancel_scheduled_plan_change(TEXT, TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.billing_set_auto_renew(TEXT, BOOLEAN, TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.platform_update_subscription_lifecycle(TEXT, TEXT, TEXT, INTEGER, TIMESTAMPTZ, INTEGER, TIMESTAMPTZ, BOOLEAN, BOOLEAN, BOOLEAN) OWNER TO focus_definer;
ALTER FUNCTION public.platform_record_manual_subscription_payment(TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT) OWNER TO focus_definer;

DO $$
DECLARE
  fn_sig TEXT;
BEGIN
  -- Webhook-only SECURITY DEFINER RPC (strictly excluded from PUBLIC & focus_app_runtime)
  FOREACH fn_sig IN ARRAY ARRAY[
    'public.billing_apply_verified_webhook_outcome_v2(TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT, INTEGER, TEXT, TEXT, BOOLEAN, BOOLEAN)'
  ]
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, focus_app_runtime', fn_sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO focus_webhook_runtime', fn_sig);
  END LOOP;

  -- Narrow audited application-runtime RPCs (strictly excluded from PUBLIC & focus_webhook_runtime)
  FOREACH fn_sig IN ARRAY ARRAY[
    'public.platform_grant_temporary_entitlement(TEXT, TEXT, INTEGER, TIMESTAMPTZ, TEXT, TEXT)',
    'public.platform_revoke_temporary_entitlement(TEXT, TEXT)',
    'public.platform_upsert_plan(TEXT, TEXT, NUMERIC, NUMERIC, INTEGER, INTEGER, BOOLEAN, BOOLEAN, NUMERIC, JSONB, JSONB, BOOLEAN)',
    'public.org_update_operational_settings(TEXT, JSONB)',
    'public.billing_schedule_plan_downgrade(TEXT, TEXT, TEXT, INTEGER, TEXT)',
    'public.billing_cancel_scheduled_plan_change(TEXT, TEXT)',
    'public.billing_set_auto_renew(TEXT, BOOLEAN, TEXT)',
    'public.platform_update_subscription_lifecycle(TEXT, TEXT, TEXT, INTEGER, TIMESTAMPTZ, INTEGER, TIMESTAMPTZ, BOOLEAN, BOOLEAN, BOOLEAN)',
    'public.platform_record_manual_subscription_payment(TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT)'
  ]
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, focus_webhook_runtime', fn_sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO focus_app_runtime', fn_sig);
  END LOOP;
END $$;

SET LOCAL ROLE focus_migrator;
REVOKE CREATE ON SCHEMA public FROM focus_definer;

-- ============================================================================
-- 6. Migration Record & Fail-Closed Post-Migration Assertions
-- ============================================================================
INSERT INTO public.schema_migrations (version, name)
VALUES (11, '011_commercial_runtime_privilege_lockdown')
ON CONFLICT (version) DO NOTHING;

DO $$
DECLARE
  v_missing_rls TEXT;
  v_invalid_plans TEXT;
  v_leftover_deploy_policies TEXT;
  v_bad_runtime_writes TEXT;
  v_bad_runtime_select TEXT;
  v_bad_webhook_grants TEXT;
BEGIN
  -- Every non-extension table in public enforces ENABLE + FORCE ROW LEVEL SECURITY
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

  -- Canonical 5 / 10 / 17 feature parity in platform_plans remains intact
  SELECT string_agg(p.tier, ', ')
  INTO v_invalid_plans
  FROM (VALUES ('starter'), ('growth'), ('enterprise')) AS req(tier)
  LEFT JOIN public.platform_plans p ON p.tier = req.tier
  WHERE p.tier IS NULL
     OR NOT public._canonical_plan_features_valid(p.tier, p.features);

  IF v_invalid_plans IS NOT NULL THEN
    RAISE EXCEPTION 'Post-migration check failed: canonical platform_plans feature parity failed for tiers: %', v_invalid_plans;
  END IF;

  -- Zero temporary _deploy_% policies remain
  SELECT string_agg(schemaname || '.' || tablename || '.' || policyname, ', ')
  INTO v_leftover_deploy_policies
  FROM pg_policies
  WHERE schemaname = 'public'
    AND policyname LIKE '\_deploy\_%' ESCAPE '\';

  IF v_leftover_deploy_policies IS NOT NULL THEN
    RAISE EXCEPTION 'Post-migration check failed: temporary deploy policies remain: %', v_leftover_deploy_policies;
  END IF;

  -- focus_app_runtime holds ZERO direct INSERT/UPDATE/DELETE across ALL 10 locked commercial/security tables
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

  -- focus_app_runtime holds SELECT on all 10 tables
  SELECT string_agg(tbl, ', ')
  INTO v_bad_runtime_select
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
  WHERE NOT has_table_privilege('focus_app_runtime', tbl, 'SELECT');

  IF v_bad_runtime_select IS NOT NULL THEN
    RAISE EXCEPTION 'Post-migration check failed: focus_app_runtime missing SELECT privilege on: %', v_bad_runtime_select;
  END IF;

  -- focus_webhook_runtime holds ZERO direct table privileges on commercial tables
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
END $$;

COMMIT;
