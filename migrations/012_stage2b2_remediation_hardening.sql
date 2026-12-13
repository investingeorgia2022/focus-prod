-- ============================================================================
-- FOCUS Rewards — PostgreSQL Migration 012 (Stage 2B.2.2):
--   Critical Billing, Security & Validation Remediation
--
-- Remediates all P0/P1 findings from the Stage 2B.2.1 Source-Level Audit:
--   1. Webhook billing-cycle & plan-change integrity:
--        - Detects BOTH plan_tier AND billing_cycle changes (including same-tier
--          monthly <-> quarterly <-> annual switches).
--        - Requires a valid, matching pending checkout intent for paid plan or
--          billing-cycle changes (non-bypassable via legacy 14-arg wrapper).
--        - Computes expected contract totals strictly from canonical pricing for
--          the requested billing cycle (never stale previous contract prices).
--        - Rejects unsolicited downgrades exceeding occupied seats with SEATS_IN_USE
--          instead of silently downgrading + warning.
--   2. Webhook failure/refund validation, Enterprise seat-pack refund reversal,
--      'renewed' contract status coverage, and strict payment/invoice collision errors.
--   3. org_update_operational_settings currency allowlist + drift prevention,
--      monthly_coin_budgets entitlement enforcement, and strict operational field
--      & JSONB sub-key validation.
--   4. Lifecycle & manual payment state-machine hardening + locked owner guard on
--      billing_cancel_scheduled_plan_change + previous_values history completeness.
--   5. Append-only BEFORE UPDATE OR DELETE immutability trigger on
--      public.subscription_history.
--
-- Strictly additive migration preserving migrations 001–011 completely untouched.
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
    RAISE EXCEPTION 'Migration 012 must execute as focus_migrator (run SET ROLE focus_migrator first). Current role: %', CURRENT_USER;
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

  IF NOT EXISTS (SELECT 1 FROM public.schema_migrations WHERE version = 11) THEN
    RAISE EXCEPTION 'Migration 011 prerequisite missing from schema_migrations. Apply 001-011 first.';
  END IF;
END $$;

-- ============================================================================
-- 1. Enforce Append-Only Immutability Trigger on public.subscription_history
--    Re-affirms zero UPDATE/DELETE grants even for focus_definer and installs a
--    BEFORE UPDATE OR DELETE trigger enforcing append-only financial history.
--    Note: PostgreSQL table owners / superusers retain DDL ability to ALTER TABLE
--    DISABLE TRIGGER unless blocked administratively; runtime and definer roles
--    cannot disable triggers or issue UPDATE/DELETE.
-- ============================================================================
REVOKE ALL ON TABLE public.subscription_history FROM PUBLIC, focus_app_runtime, focus_webhook_runtime, focus_definer;
GRANT SELECT ON TABLE public.subscription_history TO focus_app_runtime;
GRANT SELECT, INSERT ON TABLE public.subscription_history TO focus_definer;

GRANT CREATE ON SCHEMA public TO focus_definer;
SET LOCAL ROLE focus_definer;

CREATE OR REPLACE FUNCTION public.prevent_subscription_history_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  RAISE EXCEPTION 'SUBSCRIPTION_HISTORY_IMMUTABLE: subscription_history is append-only; UPDATE and DELETE are forbidden'
    USING ERRCODE = '42501';
END;
$$;

-- focus_migrator holds focus_definer with INHERIT FALSE, so grant temporary
-- EXECUTE to focus_migrator solely to attach the trigger as table owner, then
-- revoke EXECUTE from PUBLIC, runtime roles, and focus_migrator as focus_definer.
REVOKE ALL ON FUNCTION public.prevent_subscription_history_mutation() FROM PUBLIC, focus_app_runtime, focus_webhook_runtime, focus_migrator;
GRANT EXECUTE ON FUNCTION public.prevent_subscription_history_mutation() TO focus_migrator;

SET LOCAL ROLE focus_migrator;

DROP TRIGGER IF EXISTS trg_subscription_history_immutable ON public.subscription_history;
CREATE TRIGGER trg_subscription_history_immutable
  BEFORE UPDATE OR DELETE ON public.subscription_history
  FOR EACH ROW EXECUTE FUNCTION public.prevent_subscription_history_mutation();

SET LOCAL ROLE focus_definer;
REVOKE ALL ON FUNCTION public.prevent_subscription_history_mutation() FROM PUBLIC, focus_app_runtime, focus_webhook_runtime, focus_migrator;

-- ============================================================================
-- 2. Remediated SECURITY DEFINER RPCs (Owned Exclusively by focus_definer)
-- ============================================================================
SET LOCAL ROLE focus_definer;

-- 2.1 Billing Webhook Settlement State Machine (v2)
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
  v_req_invoice_no TEXT;
  v_invoice_no TEXT;
  v_req_pay_id TEXT;
  v_pay_id TEXT;
  v_raw_cycle TEXT;
  v_cycle TEXT;
  v_raw_tier TEXT;
  v_target_tier TEXT;
  v_norm_req_tier TEXT;
  v_sub_official_tier TEXT;
  v_plan_changed BOOLEAN := FALSE;
  v_cycle_changed BOOLEAN := FALSE;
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
  v_refund_match_count INTEGER := 0;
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

  v_raw_cycle := NULLIF(LOWER(BTRIM(COALESCE(p_billing_cycle, ''))), '');
  IF v_raw_cycle IS NOT NULL AND v_raw_cycle NOT IN ('monthly', 'quarterly', 'annual') THEN
    RAISE EXCEPTION 'INVALID_BILLING_CYCLE: %', v_raw_cycle USING ERRCODE = '22023';
  END IF;

  v_raw_tier := NULLIF(LOWER(BTRIM(COALESCE(p_plan_tier, ''))), '');
  IF v_raw_tier IS NOT NULL AND v_raw_tier NOT IN ('starter', 'growth', 'enterprise', 'institutional', 'custom') THEN
    RAISE EXCEPTION 'INVALID_PLAN_TIER: %', v_raw_tier USING ERRCODE = '22023';
  END IF;

  -- Deterministic deadlock-free lock order:
  --   1) payment_webhook_events
  --   2) transaction-scoped billing_tx advisory lock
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

  -- True per-event idempotency guard
  IF v_whk.applied_outcome_at IS NOT NULL THEN
    RETURN QUERY SELECT FALSE, v_sub.status, v_sub.payment_status, 0, v_sub.seat_limit, v_sub.plan_tier;
    RETURN;
  END IF;

  v_amt := ROUND(COALESCE(p_amount_usd, 0), 2);
  v_sub_currency := UPPER(COALESCE(NULLIF(BTRIM(v_sub.currency), ''), 'USD'));
  v_clean_currency := COALESCE(NULLIF(UPPER(BTRIM(p_currency)), ''), v_sub_currency);
  v_cycle := COALESCE(v_raw_cycle, v_sub.billing_cycle);

  v_sub_official_tier := CASE LOWER(BTRIM(COALESCE(v_sub.plan_tier, 'starter')))
    WHEN 'starter' THEN 'starter'
    WHEN 'growth' THEN 'growth'
    ELSE 'enterprise'
  END;
  IF v_raw_tier IS NOT NULL THEN
    v_norm_req_tier := CASE v_raw_tier
      WHEN 'starter' THEN 'starter'
      WHEN 'growth' THEN 'growth'
      ELSE 'enterprise'
    END;
  ELSE
    v_norm_req_tier := NULL;
  END IF;

  v_req_seat_id := NULLIF(BTRIM(COALESCE(p_seat_purchase_id, '')), '');
  v_req_upgrade_id := NULLIF(BTRIM(COALESCE(p_pending_upgrade_id, '')), '');
  v_req_invoice_no := NULLIF(BTRIM(COALESCE(p_invoice_number, '')), '');
  v_req_pay_id := NULLIF(BTRIM(COALESCE(p_payment_id, '')), '');

  IF v_req_seat_id IS NOT NULL AND v_req_upgrade_id IS NOT NULL THEN
    RAISE EXCEPTION 'INVALID_WEBHOOK_INTENT_COMBINATION' USING ERRCODE = '22023';
  END IF;

  IF p_event_type IN ('payment.succeeded', 'invoice.paid', 'subscription.renewed') THEN
    IF v_provider_tx_id IS NULL THEN
      RAISE EXCEPTION 'PROVIDER_TRANSACTION_ID_REQUIRED' USING ERRCODE = '22023';
    END IF;

    IF v_amt <= 0 THEN
      RAISE EXCEPTION 'INVALID_PAYMENT_AMOUNT: must be > 0, got %', v_amt USING ERRCODE = '22023';
    END IF;

    IF v_clean_currency <> v_sub_currency THEN
      RAISE EXCEPTION 'SUBSCRIPTION_CURRENCY_MISMATCH: expected %, got %', v_sub_currency, v_clean_currency USING ERRCODE = '22023';
    END IF;

    -- CRITICAL DUPLICATE-TRANSACTION CHECK BEFORE ANY MUTATION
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

    -- (A) Additional Enterprise seat purchase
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
        -- Unsolicited seat add-on without checkout intent: require positive seats and canonical rate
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

      -- Reject caller-supplied p_invoice_number or p_payment_id collisions strictly (never mutate caller IDs)
      IF v_req_invoice_no IS NOT NULL THEN
        IF EXISTS (SELECT 1 FROM public.subscription_payments sp WHERE sp.invoice_number = v_req_invoice_no) THEN
          RAISE EXCEPTION 'DUPLICATE_INVOICE_NUMBER: %', v_req_invoice_no USING ERRCODE = '23505';
        END IF;
        v_invoice_no := v_req_invoice_no;
      ELSE
        LOOP
          v_invoice_no := 'INV-' || to_char(v_now AT TIME ZONE 'UTC', 'YYYY') || '-' || upper(encode(public.gen_random_bytes(4), 'hex'));
          EXIT WHEN NOT EXISTS (SELECT 1 FROM public.subscription_payments sp WHERE sp.invoice_number = v_invoice_no);
        END LOOP;
      END IF;

      IF v_req_pay_id IS NOT NULL THEN
        IF EXISTS (SELECT 1 FROM public.subscription_payments sp WHERE sp.id = v_req_pay_id) THEN
          RAISE EXCEPTION 'DUPLICATE_PAYMENT_ID: %', v_req_pay_id USING ERRCODE = '23505';
        END IF;
        v_pay_id := v_req_pay_id;
      ELSE
        LOOP
          v_pay_id := 'pay-' || encode(public.gen_random_bytes(8), 'hex');
          EXIT WHEN NOT EXISTS (SELECT 1 FROM public.subscription_payments sp WHERE sp.id = v_pay_id);
        END LOOP;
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
        AND status IN ('active', 'extended', 'renewed');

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
      -- (B) Pending upgrade / billing-cycle change / scheduled downgrade / normal renewal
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

        IF v_norm_req_tier IS NOT NULL AND v_norm_req_tier <> v_intent.target_plan_tier THEN
          RAISE EXCEPTION 'PENDING_UPGRADE_PLAN_MISMATCH: expected %, got %', v_intent.target_plan_tier, v_norm_req_tier USING ERRCODE = '22023';
        END IF;

        IF v_raw_cycle IS NOT NULL AND v_raw_cycle <> v_intent.billing_cycle THEN
          RAISE EXCEPTION 'PENDING_UPGRADE_CYCLE_MISMATCH: expected %, got %', v_intent.billing_cycle, v_raw_cycle USING ERRCODE = '22023';
        END IF;

        v_pending_match := TRUE;
        v_target_tier := v_intent.target_plan_tier;
        v_cycle := v_intent.billing_cycle;
        v_target_seats := v_intent.requested_seat_limit;
        SELECT * INTO v_pricing FROM public._billing_compute_canonical_pricing(v_target_tier, v_target_seats, v_cycle);

        IF v_pricing.seat_limit < v_sub.seat_limit THEN
          SELECT COUNT(*)::INTEGER INTO v_occupied_seats
          FROM public.users u
          WHERE u.organization_id = v_org.id
            AND u.status IN ('active', 'invited')
            AND u.role <> 'platform:platform_admin';
          IF v_occupied_seats > v_pricing.seat_limit THEN
            RAISE EXCEPTION 'SEATS_IN_USE: % active/invited users exceed target plan seat limit %', v_occupied_seats, v_pricing.seat_limit USING ERRCODE = '42501';
          END IF;
        END IF;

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
        v_audit_summary := format('Activated verified %s upgrade to %s (%s, %s seats, $%s) for %s', v_provider, v_pricing.plan_name, v_cycle, v_pricing.seat_limit, v_amt, v_org.name);

      ELSE
        -- Missing p_pending_upgrade_id: NEVER activate a pending checkout OR an unbacked paid plan/cycle change.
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

        v_plan_changed := (v_norm_req_tier IS NOT NULL AND v_norm_req_tier <> v_sub_official_tier);
        v_cycle_changed := (v_cycle <> v_sub.billing_cycle);

        IF v_downgrade_due AND NOT v_plan_changed THEN
          v_target_tier := LOWER(BTRIM(v_sub.scheduled_plan_change->>'targetPlanTier'));
          v_cycle := LOWER(BTRIM(COALESCE(NULLIF(v_sub.scheduled_plan_change->>'targetBillingCycle', ''), v_cycle)));
          v_target_seats := COALESCE((v_sub.scheduled_plan_change->>'targetSeatLimit')::INTEGER, v_sub.seat_limit);
          SELECT * INTO v_pricing FROM public._billing_compute_canonical_pricing(v_target_tier, v_target_seats, v_cycle);

          IF v_pricing.seat_limit < v_sub.seat_limit THEN
            SELECT COUNT(*)::INTEGER INTO v_occupied_seats
            FROM public.users u
            WHERE u.organization_id = v_org.id
              AND u.status IN ('active', 'invited')
              AND u.role <> 'platform:platform_admin';
            IF v_occupied_seats > v_pricing.seat_limit THEN
              RAISE EXCEPTION 'SEATS_IN_USE: % active/invited users exceed target plan seat limit %', v_occupied_seats, v_pricing.seat_limit USING ERRCODE = '42501';
            END IF;
          END IF;

          IF v_amt < v_pricing.contract_total_usd THEN
            RAISE EXCEPTION 'INSUFFICIENT_RENEWAL_PAYMENT_AMOUNT: expected >= %, got %', v_pricing.contract_total_usd, v_amt USING ERRCODE = '22023';
          END IF;
          v_audit_action := 'BILLING_WEBHOOK_DOWNGRADE_APPLIED';
          v_audit_summary := format('Applied scheduled %s downgrade at renewal to %s (%s, %s seats, $%s) for %s', v_provider, v_pricing.plan_name, v_cycle, v_pricing.seat_limit, v_amt, v_org.name);

        ELSIF v_plan_changed OR v_cycle_changed THEN
          -- Plan or billing-cycle change validation path without pending_upgrade_id:
          v_target_tier := COALESCE(v_norm_req_tier, v_sub_official_tier);
          SELECT * INTO v_pricing FROM public._billing_compute_canonical_pricing(v_target_tier, v_sub.seat_limit, v_cycle);

          -- Enforce occupied-seat limits BEFORE accepting unsolicited downgrades (fail closed, never silent warning)
          IF v_pricing.seat_limit < v_sub.seat_limit THEN
            SELECT COUNT(*)::INTEGER INTO v_occupied_seats
            FROM public.users u
            WHERE u.organization_id = v_org.id
              AND u.status IN ('active', 'invited')
              AND u.role <> 'platform:platform_admin';
            IF v_occupied_seats > v_pricing.seat_limit THEN
              RAISE EXCEPTION 'SEATS_IN_USE: % active/invited users exceed target plan seat limit %', v_occupied_seats, v_pricing.seat_limit USING ERRCODE = '42501';
            END IF;
          END IF;

          -- Calculate expected contract total strictly using requested billing-cycle pricing (never old monthly contract_price_usd)
          IF v_amt < v_pricing.contract_total_usd THEN
            RAISE EXCEPTION 'INSUFFICIENT_PLAN_CHANGE_AMOUNT: expected >= %, got %', v_pricing.contract_total_usd, v_amt USING ERRCODE = '22023';
          END IF;

          -- Paid plan or billing-cycle changes strictly require a valid matching pending checkout intent
          RAISE EXCEPTION 'PENDING_UPGRADE_INTENT_ID_REQUIRED: explicit pending_upgrade_id required for paid plan or billing-cycle changes' USING ERRCODE = '42501';

        ELSE
          -- Same tier + same billing cycle normal renewal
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

      -- Enforce strict caller-supplied invoice_number / payment_id collision errors
      IF v_req_invoice_no IS NOT NULL THEN
        IF EXISTS (SELECT 1 FROM public.subscription_payments sp WHERE sp.invoice_number = v_req_invoice_no) THEN
          RAISE EXCEPTION 'DUPLICATE_INVOICE_NUMBER: %', v_req_invoice_no USING ERRCODE = '23505';
        END IF;
        v_invoice_no := v_req_invoice_no;
      ELSE
        LOOP
          v_invoice_no := 'INV-' || to_char(v_now AT TIME ZONE 'UTC', 'YYYY') || '-' || upper(encode(public.gen_random_bytes(4), 'hex'));
          EXIT WHEN NOT EXISTS (SELECT 1 FROM public.subscription_payments sp WHERE sp.invoice_number = v_invoice_no);
        END LOOP;
      END IF;

      IF v_req_pay_id IS NOT NULL THEN
        IF EXISTS (SELECT 1 FROM public.subscription_payments sp WHERE sp.id = v_req_pay_id) THEN
          RAISE EXCEPTION 'DUPLICATE_PAYMENT_ID: %', v_req_pay_id USING ERRCODE = '23505';
        END IF;
        v_pay_id := v_req_pay_id;
      ELSE
        LOOP
          v_pay_id := 'pay-' || encode(public.gen_random_bytes(8), 'hex');
          EXIT WHEN NOT EXISTS (SELECT 1 FROM public.subscription_payments sp WHERE sp.id = v_pay_id);
        END LOOP;
      END IF;

      v_base_end := CASE
        WHEN v_sub.is_trial OR v_sub.end_date IS NULL OR v_sub.end_date < v_now THEN v_now
        ELSE v_sub.end_date
      END;
      v_next_end := v_base_end + CASE v_cycle
        WHEN 'annual' THEN INTERVAL '365 days'
        WHEN 'quarterly' THEN INTERVAL '90 days'
        ELSE INTERVAL '30 days'
      END;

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
        jsonb_build_object('planTier', v_sub.plan_tier, 'billingCycle', v_sub.billing_cycle, 'seatLimit', v_sub.seat_limit, 'status', v_sub.status),
        jsonb_build_object('planTier', v_pricing.official_plan, 'billingCycle', v_cycle, 'seatLimit', v_pricing.seat_limit, 'status', 'active', 'endDate', v_next_end),
        v_now
      );
    END IF;

  ELSIF p_event_type IN ('payment.failed', 'subscription.past_due') THEN
    IF v_provider_tx_id IS NULL THEN
      RAISE EXCEPTION 'PROVIDER_TRANSACTION_ID_REQUIRED' USING ERRCODE = '22023';
    END IF;

    IF v_clean_currency <> v_sub_currency THEN
      RAISE EXCEPTION 'SUBSCRIPTION_CURRENCY_MISMATCH: expected %, got %', v_sub_currency, v_clean_currency USING ERRCODE = '22023';
    END IF;

    IF p_amount_usd IS NOT NULL THEN
      IF v_amt <= 0 THEN
        RAISE EXCEPTION 'INVALID_PAYMENT_AMOUNT: must be > 0, got %', v_amt USING ERRCODE = '22023';
      END IF;
    ELSE
      v_amt := ROUND(COALESCE(NULLIF(v_sub.contract_price_usd, 0), v_sub.monthly_price_usd, 0), 2);
      IF v_amt <= 0 THEN
        RAISE EXCEPTION 'INVALID_PAYMENT_AMOUNT: must be > 0' USING ERRCODE = '22023';
      END IF;
    END IF;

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

    v_retries := COALESCE(v_sub.failed_payment_retries, 0) + 1;
    v_next_retry := CASE
      WHEN v_retries = 1 THEN v_now + INTERVAL '1 day'
      WHEN v_retries = 2 THEN v_now + INTERVAL '3 days'
      WHEN v_retries = 3 THEN v_now + INTERVAL '7 days'
      ELSE NULL
    END;

    IF v_req_invoice_no IS NOT NULL THEN
      IF EXISTS (SELECT 1 FROM public.subscription_payments sp WHERE sp.invoice_number = v_req_invoice_no) THEN
        RAISE EXCEPTION 'DUPLICATE_INVOICE_NUMBER: %', v_req_invoice_no USING ERRCODE = '23505';
      END IF;
      v_invoice_no := v_req_invoice_no;
    ELSE
      LOOP
        v_invoice_no := 'INV-FAIL-' || upper(encode(public.gen_random_bytes(4), 'hex'));
        EXIT WHEN NOT EXISTS (SELECT 1 FROM public.subscription_payments sp WHERE sp.invoice_number = v_invoice_no);
      END LOOP;
    END IF;

    IF v_req_pay_id IS NOT NULL THEN
      IF EXISTS (SELECT 1 FROM public.subscription_payments sp WHERE sp.id = v_req_pay_id) THEN
        RAISE EXCEPTION 'DUPLICATE_PAYMENT_ID: %', v_req_pay_id USING ERRCODE = '23505';
      END IF;
      v_pay_id := v_req_pay_id;
    ELSE
      LOOP
        v_pay_id := 'pay-' || encode(public.gen_random_bytes(8), 'hex');
        EXIT WHEN NOT EXISTS (SELECT 1 FROM public.subscription_payments sp WHERE sp.id = v_pay_id);
      END LOOP;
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

    IF v_retries > 3 AND v_sub.block_when_unpaid AND v_sub.status <> 'cancelled' THEN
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
        suspension_reason = CASE WHEN v_retries > 3 AND block_when_unpaid AND status <> 'cancelled' THEN format('Automatic suspension after %s consecutive failed payments.', v_retries) ELSE suspension_reason END,
        grace_period_ends_at = CASE WHEN v_retries <= 3 OR NOT block_when_unpaid THEN COALESCE(grace_period_ends_at, v_now + (GREATEST(COALESCE(grace_period_days, 7), 1) || ' days')::INTERVAL) ELSE grace_period_ends_at END,
        updated_at = v_now
    WHERE id = v_sub.id;

    IF v_retries > 3 AND v_sub.block_when_unpaid THEN
      UPDATE public.organizations
      SET subscription_status = v_active_sub_status,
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
    IF v_provider_tx_id IS NULL THEN
      RAISE EXCEPTION 'PROVIDER_TRANSACTION_ID_REQUIRED' USING ERRCODE = '22023';
    END IF;

    IF v_amt <= 0 THEN
      RAISE EXCEPTION 'INVALID_REFUND_AMOUNT: must be > 0, got %', v_amt USING ERRCODE = '22023';
    END IF;

    IF v_clean_currency <> v_sub_currency THEN
      RAISE EXCEPTION 'SUBSCRIPTION_CURRENCY_MISMATCH: expected %, got %', v_sub_currency, v_clean_currency USING ERRCODE = '22023';
    END IF;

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

    IF v_req_invoice_no IS NOT NULL THEN
      IF EXISTS (SELECT 1 FROM public.subscription_payments sp WHERE sp.invoice_number = v_req_invoice_no) THEN
        RAISE EXCEPTION 'DUPLICATE_INVOICE_NUMBER: %', v_req_invoice_no USING ERRCODE = '23505';
      END IF;
      v_invoice_no := v_req_invoice_no;
    ELSE
      LOOP
        v_invoice_no := 'REF-' || upper(encode(public.gen_random_bytes(4), 'hex'));
        EXIT WHEN NOT EXISTS (SELECT 1 FROM public.subscription_payments sp WHERE sp.invoice_number = v_invoice_no);
      END LOOP;
    END IF;

    IF v_req_pay_id IS NOT NULL THEN
      IF EXISTS (SELECT 1 FROM public.subscription_payments sp WHERE sp.id = v_req_pay_id) THEN
        RAISE EXCEPTION 'DUPLICATE_PAYMENT_ID: %', v_req_pay_id USING ERRCODE = '23505';
      END IF;
      v_pay_id := v_req_pay_id;
    ELSE
      LOOP
        v_pay_id := 'pay-' || encode(public.gen_random_bytes(8), 'hex');
        EXIT WHEN NOT EXISTS (SELECT 1 FROM public.subscription_payments sp WHERE sp.id = v_pay_id);
      END LOOP;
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

    -- Enterprise seat-pack refund lookup:
    --   1. Explicit p_seat_purchase_id (required if ambiguous; must belong to org & be paid & match refund amount).
    --   2. Direct original charge tx match (`sp.provider_transaction_id = v_provider_tx_id`).
    --   3. Safe unambiguous correlation when refund carries a distinct refund tx ID (e.g. re_...) and omits p_seat_purchase_id.
    v_seat_purchase.id := NULL;
    IF v_req_seat_id IS NOT NULL THEN
      SELECT * INTO v_seat_purchase
      FROM public.additional_seat_purchases sp
      WHERE sp.id = v_req_seat_id
        AND sp.organization_id = v_org.id
        AND sp.subscription_id = v_sub.id
        AND sp.payment_status = 'paid'
      FOR UPDATE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'SEAT_PURCHASE_NOT_FOUND_FOR_REFUND: %', v_req_seat_id USING ERRCODE = 'P0002';
      END IF;
      IF v_amt < v_seat_purchase.total_amount_usd THEN
        RAISE EXCEPTION 'INVALID_SEAT_REFUND_AMOUNT: expected >= %, got %', v_seat_purchase.total_amount_usd, v_amt USING ERRCODE = '22023';
      END IF;
    ELSE
      SELECT * INTO v_seat_purchase
      FROM public.additional_seat_purchases sp
      WHERE sp.organization_id = v_org.id
        AND sp.subscription_id = v_sub.id
        AND sp.provider = v_provider
        AND sp.provider_transaction_id = v_provider_tx_id
        AND sp.payment_status = 'paid'
      FOR UPDATE;

      IF NOT FOUND THEN
        SELECT COUNT(*)::INTEGER INTO v_refund_match_count
        FROM public.additional_seat_purchases sp
        WHERE sp.organization_id = v_org.id
          AND sp.subscription_id = v_sub.id
          AND sp.provider = v_provider
          AND sp.payment_status = 'paid'
          AND sp.total_amount_usd = v_amt
          AND NOT EXISTS (
            SELECT 1 FROM public.subscription_payments pay
            WHERE pay.organization_id = v_org.id
              AND pay.subscription_id = v_sub.id
              AND pay.status = 'paid'
              AND pay.amount_usd = v_amt
              AND pay.provider = v_provider
              AND pay.provider_transaction_id IS DISTINCT FROM sp.provider_transaction_id
              AND COALESCE(pay.notes, '') NOT LIKE '%seat expansion%'
          );

        IF v_refund_match_count > 1 THEN
          RAISE EXCEPTION 'AMBIGUOUS_SEAT_PACK_REFUND: % matching paid seat packs found for $%; supply seat_purchase_id', v_refund_match_count, v_amt USING ERRCODE = '22023';
        ELSIF v_refund_match_count = 1 THEN
          BEGIN
            SELECT sp.* INTO STRICT v_seat_purchase
            FROM public.additional_seat_purchases sp
            WHERE sp.organization_id = v_org.id
              AND sp.subscription_id = v_sub.id
              AND sp.provider = v_provider
              AND sp.payment_status = 'paid'
              AND sp.total_amount_usd = v_amt
              AND NOT EXISTS (
                SELECT 1 FROM public.subscription_payments pay
                WHERE pay.organization_id = v_org.id
                  AND pay.subscription_id = v_sub.id
                  AND pay.status = 'paid'
                  AND pay.amount_usd = v_amt
                  AND pay.provider = v_provider
                  AND pay.provider_transaction_id IS DISTINCT FROM sp.provider_transaction_id
                  AND COALESCE(pay.notes, '') NOT LIKE '%seat expansion%'
              )
            FOR UPDATE;
          EXCEPTION
            WHEN too_many_rows THEN
              RAISE EXCEPTION 'AMBIGUOUS_SEAT_PACK_REFUND: multiple matching paid seat packs found for $%; supply seat_purchase_id', v_amt USING ERRCODE = '22023';
          END;
        END IF;
      END IF;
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
        AND status IN ('active', 'extended', 'renewed');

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

      INSERT INTO public.subscription_history (
        id, subscription_id, organization_id, organization_name, action,
        actor_id, actor_name, actor_role, reason, previous_values, new_values, created_at
      ) VALUES (
        'subh-' || encode(public.gen_random_bytes(8), 'hex'),
        v_sub.id, v_org.id, v_org.name, 'plan_changed',
        'system-webhook', upper(v_provider) || ' Verified Webhook', 'platform:platform_admin',
        format('Reversed +%s seats after verified %s refund ($%s)', v_seat_purchase.seat_delta, v_provider, v_amt),
        jsonb_build_object('seatLimit', v_sub.seat_limit, 'additionalPurchasedSeats', v_sub.additional_purchased_seats),
        jsonb_build_object('seatLimit', v_pricing.seat_limit, 'additionalPurchasedSeats', v_pricing.extra_seats, 'refundAmountUsd', v_amt),
        v_now
      );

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
      'billingCycle', v_sub.billing_cycle,
      'planTier', v_sub.plan_tier,
      'lateDeliveryAccepted', v_late_delivery
    )
  );

  RETURN QUERY SELECT TRUE, v_sub.status, v_sub.payment_status, v_revoked, v_sub.seat_limit, v_sub.plan_tier;
END;
$$;

-- 2.2 Hardened Tenant Operational Organization Settings RPC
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
  v_sub public.subscriptions%ROWTYPE;
  v_has_sub BOOLEAN := FALSE;
  v_clean_org_id TEXT;
  v_key TEXT;
  v_subkey TEXT;
  v_subdomain TEXT;
  v_age_tier TEXT;
  v_name TEXT;
  v_tagline TEXT;
  v_logo_url TEXT;
  v_currency TEXT;
  v_timezone TEXT;
  v_brand_accent TEXT;
  v_admin_name TEXT;
  v_admin_email TEXT;
  v_contact_phone TEXT;
  v_branding JSONB;
  v_branding_logo_url TEXT;
  v_branding_display_name TEXT;
  v_branding_theme TEXT;
  v_work_schedule JSONB;
  v_geofence JSONB;
  v_points_config JSONB;
  v_reward_budget JSONB;
  v_security_config JSONB;
  v_features_config JSONB;
  v_interruption_policy JSONB;
  v_settings JSONB;
  v_ws_start TEXT;
  v_ws_end TEXT;
  v_ws_start_min INTEGER;
  v_ws_end_min INTEGER;
  v_elem TEXT;
  v_num NUMERIC;
  v_int INTEGER;
  v_has_budget_entitlement BOOLEAN := FALSE;
  v_official_tier TEXT;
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
      'contractPriceUsd', 'contract_price_usd',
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

  SELECT * INTO v_sub FROM public.subscriptions s WHERE s.organization_id = v_org.id FOR UPDATE;
  v_has_sub := FOUND;

  IF p_patch ? 'name' THEN
    IF jsonb_typeof(p_patch->'name') <> 'string' THEN
      RAISE EXCEPTION 'INVALID_ORG_NAME' USING ERRCODE = '22023';
    END IF;
    v_name := NULLIF(BTRIM(p_patch->>'name'), '');
    IF v_name IS NULL OR LENGTH(v_name) < 2 OR LENGTH(v_name) > 120 THEN
      RAISE EXCEPTION 'INVALID_ORG_NAME' USING ERRCODE = '22023';
    END IF;
  ELSE
    v_name := v_org.name;
  END IF;

  IF p_patch ? 'tagline' THEN
    IF jsonb_typeof(p_patch->'tagline') NOT IN ('string', 'null') THEN
      RAISE EXCEPTION 'INVALID_TAGLINE' USING ERRCODE = '22023';
    END IF;
    v_tagline := BTRIM(COALESCE(p_patch->>'tagline', ''));
    IF LENGTH(v_tagline) > 240 THEN
      RAISE EXCEPTION 'INVALID_TAGLINE: exceeds 240 characters' USING ERRCODE = '22023';
    END IF;
  ELSE
    v_tagline := v_org.tagline;
  END IF;

  IF (p_patch ? 'logoUrl') OR (p_patch ? 'logo_url') THEN
    IF (p_patch ? 'logoUrl' AND jsonb_typeof(p_patch->'logoUrl') NOT IN ('string', 'null'))
       OR (p_patch ? 'logo_url' AND jsonb_typeof(p_patch->'logo_url') NOT IN ('string', 'null')) THEN
      RAISE EXCEPTION 'INVALID_LOGO_URL' USING ERRCODE = '22023';
    END IF;
    v_logo_url := NULLIF(BTRIM(COALESCE(p_patch->>'logoUrl', p_patch->>'logo_url', '')), '');
    IF v_logo_url IS NOT NULL THEN
      IF LENGTH(v_logo_url) > 2048 OR NOT (
        v_logo_url ~ '^https://[A-Za-z0-9._~:/?#\[\]@!$&''()*+,;=%-]+$'
        OR (
          v_logo_url ~ '^/[A-Za-z0-9._~:/?#\[\]@!$&''()*+,;=%-]+$'
          AND v_logo_url !~ '^//'
        )
        OR v_logo_url ~ '^data:image/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$'
      ) THEN
        RAISE EXCEPTION 'INVALID_LOGO_URL' USING ERRCODE = '22023';
      END IF;
    END IF;
  ELSE
    v_logo_url := v_org.logo_url;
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
    IF (p_patch ? 'customSubdomain' AND jsonb_typeof(p_patch->'customSubdomain') NOT IN ('string', 'null'))
       OR (p_patch ? 'custom_subdomain' AND jsonb_typeof(p_patch->'custom_subdomain') NOT IN ('string', 'null')) THEN
      RAISE EXCEPTION 'INVALID_SUBDOMAIN_FORMAT' USING ERRCODE = '22023';
    END IF;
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

  -- Strict currency allowlist & atomic org/subscription currency drift guard
  IF p_patch ? 'currency' THEN
    IF jsonb_typeof(p_patch->'currency') <> 'string' THEN
      RAISE EXCEPTION 'INVALID_CURRENCY' USING ERRCODE = '22023';
    END IF;
    v_currency := UPPER(BTRIM(p_patch->>'currency'));
    IF v_currency NOT IN ('USD', 'ILS', 'EUR', 'GBP', 'GEL') THEN
      RAISE EXCEPTION 'INVALID_CURRENCY: unsupported currency %', v_currency USING ERRCODE = '22023';
    END IF;
    IF v_currency IS DISTINCT FROM UPPER(COALESCE(v_org.currency, 'USD')) THEN
      IF v_has_sub THEN
        IF v_sub.status IN ('suspended', 'cancelled', 'expired') OR v_sub.access_blocked OR v_org.access_blocked THEN
          RAISE EXCEPTION 'CURRENCY_CHANGE_BLOCKED_SUBSCRIPTION_LOCKED' USING ERRCODE = '42501';
        END IF;
        IF COALESCE(v_sub.outstanding_balance_usd, 0) > 0 THEN
          RAISE EXCEPTION 'CURRENCY_CHANGE_BLOCKED_OUTSTANDING_BALANCE' USING ERRCODE = '42501';
        END IF;
        IF EXISTS (
          SELECT 1 FROM public.billing_checkout_intents bi
          WHERE bi.organization_id = v_org.id AND bi.status = 'pending_payment'
        ) THEN
          RAISE EXCEPTION 'CURRENCY_CHANGE_BLOCKED_PENDING_CHECKOUT' USING ERRCODE = '42501';
        END IF;

        UPDATE public.subscriptions
        SET currency = v_currency,
            updated_at = v_now
        WHERE id = v_sub.id;
      END IF;
    END IF;
  ELSE
    v_currency := v_org.currency;
  END IF;

  -- Strict timezone format validation (reject invalid values explicitly instead of silently ignoring)
  IF p_patch ? 'timezone' THEN
    IF jsonb_typeof(p_patch->'timezone') <> 'string' THEN
      RAISE EXCEPTION 'INVALID_TIMEZONE' USING ERRCODE = '22023';
    END IF;
    v_timezone := BTRIM(p_patch->>'timezone');
    IF LENGTH(v_timezone) < 3 OR LENGTH(v_timezone) > 64 OR NOT (
      v_timezone = 'UTC'
      OR v_timezone ~ '^[A-Za-z_]{2,32}(/[A-Za-z0-9_+.-]{1,32}){1,2}$'
    ) THEN
      RAISE EXCEPTION 'INVALID_TIMEZONE: %', v_timezone USING ERRCODE = '22023';
    END IF;
  ELSE
    v_timezone := v_org.timezone;
  END IF;

  -- Strict brandAccent hex validation
  IF (p_patch ? 'brandAccent') OR (p_patch ? 'brand_accent') THEN
    IF (p_patch ? 'brandAccent' AND jsonb_typeof(p_patch->'brandAccent') <> 'string')
       OR (p_patch ? 'brand_accent' AND jsonb_typeof(p_patch->'brand_accent') <> 'string') THEN
      RAISE EXCEPTION 'INVALID_BRAND_ACCENT' USING ERRCODE = '22023';
    END IF;
    v_brand_accent := BTRIM(COALESCE(p_patch->>'brandAccent', p_patch->>'brand_accent', ''));
    IF v_brand_accent !~ '^#[0-9A-Fa-f]{6}$' THEN
      RAISE EXCEPTION 'INVALID_BRAND_ACCENT: %', v_brand_accent USING ERRCODE = '22023';
    END IF;
  ELSE
    v_brand_accent := v_org.brand_accent;
  END IF;

  IF (p_patch ? 'adminName') OR (p_patch ? 'admin_name') THEN
    IF (p_patch ? 'adminName' AND jsonb_typeof(p_patch->'adminName') NOT IN ('string', 'null'))
       OR (p_patch ? 'admin_name' AND jsonb_typeof(p_patch->'admin_name') NOT IN ('string', 'null')) THEN
      RAISE EXCEPTION 'INVALID_ADMIN_NAME' USING ERRCODE = '22023';
    END IF;
    v_admin_name := NULLIF(BTRIM(COALESCE(p_patch->>'adminName', p_patch->>'admin_name', '')), '');
    IF v_admin_name IS NOT NULL AND LENGTH(v_admin_name) > 120 THEN
      RAISE EXCEPTION 'INVALID_ADMIN_NAME' USING ERRCODE = '22023';
    END IF;
  ELSE
    v_admin_name := v_org.admin_name;
  END IF;

  IF (p_patch ? 'adminEmail') OR (p_patch ? 'admin_email') THEN
    IF (p_patch ? 'adminEmail' AND jsonb_typeof(p_patch->'adminEmail') NOT IN ('string', 'null'))
       OR (p_patch ? 'admin_email' AND jsonb_typeof(p_patch->'admin_email') NOT IN ('string', 'null')) THEN
      RAISE EXCEPTION 'INVALID_ADMIN_EMAIL' USING ERRCODE = '22023';
    END IF;
    v_admin_email := NULLIF(LOWER(BTRIM(COALESCE(p_patch->>'adminEmail', p_patch->>'admin_email', ''))), '');
    IF v_admin_email IS NOT NULL AND (LENGTH(v_admin_email) > 254 OR v_admin_email !~ '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$') THEN
      RAISE EXCEPTION 'INVALID_ADMIN_EMAIL' USING ERRCODE = '22023';
    END IF;
  ELSE
    v_admin_email := v_org.admin_email;
  END IF;

  IF (p_patch ? 'contactPhone') OR (p_patch ? 'contact_phone') THEN
    IF (p_patch ? 'contactPhone' AND jsonb_typeof(p_patch->'contactPhone') NOT IN ('string', 'null'))
       OR (p_patch ? 'contact_phone' AND jsonb_typeof(p_patch->'contact_phone') NOT IN ('string', 'null')) THEN
      RAISE EXCEPTION 'INVALID_CONTACT_PHONE' USING ERRCODE = '22023';
    END IF;
    v_contact_phone := NULLIF(BTRIM(COALESCE(p_patch->>'contactPhone', p_patch->>'contact_phone', '')), '');
    IF v_contact_phone IS NOT NULL AND v_contact_phone !~ '^[0-9+() .-]{5,32}$' THEN
      RAISE EXCEPTION 'INVALID_CONTACT_PHONE' USING ERRCODE = '22023';
    END IF;
  ELSE
    v_contact_phone := v_org.contact_phone;
  END IF;

  -- Validate allowlisted nested JSONB sub-objects strictly
  IF p_patch ? 'branding' THEN
    IF jsonb_typeof(p_patch->'branding') <> 'object' THEN
      RAISE EXCEPTION 'INVALID_BRANDING_OBJECT' USING ERRCODE = '22023';
    END IF;
    FOR v_subkey IN SELECT k FROM jsonb_object_keys(p_patch->'branding') AS k LOOP
      IF NOT (v_subkey = ANY(ARRAY['primaryColor', 'secondaryColor', 'accentColor', 'logoUrl', 'displayName', 'theme', 'darkMode'])) THEN
        RAISE EXCEPTION 'UNSUPPORTED_BRANDING_FIELD: %', v_subkey USING ERRCODE = '22023';
      END IF;
      IF v_subkey IN ('primaryColor', 'secondaryColor', 'accentColor') THEN
        IF jsonb_typeof((p_patch->'branding')->v_subkey) <> 'string'
           OR BTRIM(COALESCE((p_patch->'branding')->>v_subkey, '')) !~ '^#[0-9A-Fa-f]{6}$' THEN
          RAISE EXCEPTION 'INVALID_BRANDING_COLOR: %', v_subkey USING ERRCODE = '22023';
        END IF;
      ELSIF v_subkey = 'logoUrl' THEN
        IF jsonb_typeof((p_patch->'branding')->'logoUrl') NOT IN ('string', 'null') THEN
          RAISE EXCEPTION 'INVALID_BRANDING_LOGO_URL' USING ERRCODE = '22023';
        END IF;
        v_branding_logo_url := NULLIF(BTRIM(COALESCE((p_patch->'branding')->>'logoUrl', '')), '');
        IF v_branding_logo_url IS NOT NULL THEN
          IF LENGTH(v_branding_logo_url) > 2048 OR NOT (
            v_branding_logo_url ~ '^https://[A-Za-z0-9._~:/?#\[\]@!$&''()*+,;=%-]+$'
            OR (
              v_branding_logo_url ~ '^/[A-Za-z0-9._~:/?#\[\]@!$&''()*+,;=%-]+$'
              AND v_branding_logo_url !~ '^//'
            )
            OR v_branding_logo_url ~ '^data:image/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$'
          ) THEN
            RAISE EXCEPTION 'INVALID_BRANDING_LOGO_URL' USING ERRCODE = '22023';
          END IF;
        END IF;
      ELSIF v_subkey = 'displayName' THEN
        IF jsonb_typeof((p_patch->'branding')->'displayName') NOT IN ('string', 'null') THEN
          RAISE EXCEPTION 'INVALID_BRANDING_DISPLAY_NAME' USING ERRCODE = '22023';
        END IF;
        v_branding_display_name := NULLIF(BTRIM(COALESCE((p_patch->'branding')->>'displayName', '')), '');
        IF v_branding_display_name IS NOT NULL AND (
          LENGTH(v_branding_display_name) > 120
          OR v_branding_display_name ~ '[[:cntrl:]]'
        ) THEN
          RAISE EXCEPTION 'INVALID_BRANDING_DISPLAY_NAME' USING ERRCODE = '22023';
        END IF;
      ELSIF v_subkey = 'theme' THEN
        IF jsonb_typeof((p_patch->'branding')->'theme') NOT IN ('string', 'null') THEN
          RAISE EXCEPTION 'INVALID_BRANDING_THEME' USING ERRCODE = '22023';
        END IF;
        v_branding_theme := NULLIF(BTRIM(COALESCE((p_patch->'branding')->>'theme', '')), '');
        IF v_branding_theme IS NOT NULL AND (
          LENGTH(v_branding_theme) > 64
          OR v_branding_theme !~ '^[A-Za-z0-9][A-Za-z0-9 _.-]{0,63}$'
        ) THEN
          RAISE EXCEPTION 'INVALID_BRANDING_THEME' USING ERRCODE = '22023';
        END IF;
      ELSIF v_subkey = 'darkMode' THEN
        IF jsonb_typeof((p_patch->'branding')->'darkMode') <> 'boolean' THEN
          RAISE EXCEPTION 'INVALID_BRANDING_DARK_MODE' USING ERRCODE = '22023';
        END IF;
      END IF;
    END LOOP;
    v_branding := COALESCE(v_org.branding, '{}'::jsonb) || (p_patch->'branding');
  ELSE
    v_branding := v_org.branding;
  END IF;

  IF (p_patch ? 'workSchedule') OR (p_patch ? 'work_schedule') THEN
    v_work_schedule := COALESCE(p_patch->'workSchedule', p_patch->'work_schedule');
    IF jsonb_typeof(v_work_schedule) <> 'object' THEN
      RAISE EXCEPTION 'INVALID_WORK_SCHEDULE_OBJECT' USING ERRCODE = '22023';
    END IF;
    FOR v_subkey IN SELECT k FROM jsonb_object_keys(v_work_schedule) AS k LOOP
      IF NOT (v_subkey = ANY(ARRAY['workDays', 'startTime', 'endTime', 'enforceSchedule'])) THEN
        RAISE EXCEPTION 'UNSUPPORTED_WORK_SCHEDULE_FIELD: %', v_subkey USING ERRCODE = '22023';
      END IF;
    END LOOP;
    IF v_work_schedule ? 'workDays' THEN
      IF jsonb_typeof(v_work_schedule->'workDays') <> 'array' OR jsonb_array_length(v_work_schedule->'workDays') = 0 THEN
        RAISE EXCEPTION 'INVALID_WORK_DAYS' USING ERRCODE = '22023';
      END IF;
      FOR v_elem IN SELECT jsonb_array_elements_text(v_work_schedule->'workDays') LOOP
        IF v_elem !~ '^[0-6]$' THEN
          RAISE EXCEPTION 'INVALID_WORK_DAY: %', v_elem USING ERRCODE = '22023';
        END IF;
      END LOOP;
    END IF;
    IF v_work_schedule ? 'enforceSchedule' AND jsonb_typeof(v_work_schedule->'enforceSchedule') <> 'boolean' THEN
      RAISE EXCEPTION 'INVALID_ENFORCE_SCHEDULE_FLAG' USING ERRCODE = '22023';
    END IF;
    v_work_schedule := COALESCE(v_org.work_schedule, '{}'::jsonb) || v_work_schedule;
    v_ws_start := BTRIM(COALESCE(v_work_schedule->>'startTime', '08:30'));
    v_ws_end := BTRIM(COALESCE(v_work_schedule->>'endTime', '18:00'));
    IF v_ws_start !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' OR v_ws_end !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN
      RAISE EXCEPTION 'INVALID_WORK_SCHEDULE_TIME' USING ERRCODE = '22023';
    END IF;
    v_ws_start_min := split_part(v_ws_start, ':', 1)::INTEGER * 60 + split_part(v_ws_start, ':', 2)::INTEGER;
    v_ws_end_min := split_part(v_ws_end, ':', 1)::INTEGER * 60 + split_part(v_ws_end, ':', 2)::INTEGER;
    IF v_ws_start_min >= v_ws_end_min THEN
      RAISE EXCEPTION 'INVALID_WORK_SCHEDULE_TIME_RANGE' USING ERRCODE = '22023';
    END IF;
  ELSE
    v_work_schedule := v_org.work_schedule;
  END IF;

  IF p_patch ? 'geofence' THEN
    IF jsonb_typeof(p_patch->'geofence') <> 'object' THEN
      RAISE EXCEPTION 'INVALID_GEOFENCE_OBJECT' USING ERRCODE = '22023';
    END IF;
    FOR v_subkey IN SELECT k FROM jsonb_object_keys(p_patch->'geofence') AS k LOOP
      IF NOT (v_subkey = ANY(ARRAY['enabled', 'latitude', 'longitude', 'radiusMeters', 'address', 'strictEnforcement', 'requireLocationVerification', 'allowManualOverride'])) THEN
        RAISE EXCEPTION 'UNSUPPORTED_GEOFENCE_FIELD: %', v_subkey USING ERRCODE = '22023';
      END IF;
    END LOOP;
    IF (p_patch->'geofence') ? 'latitude' THEN
      IF jsonb_typeof((p_patch->'geofence')->'latitude') <> 'number' OR ((p_patch->'geofence')->>'latitude')::NUMERIC < -90 OR ((p_patch->'geofence')->>'latitude')::NUMERIC > 90 THEN
        RAISE EXCEPTION 'INVALID_GEOFENCE_LATITUDE' USING ERRCODE = '22023';
      END IF;
    END IF;
    IF (p_patch->'geofence') ? 'longitude' THEN
      IF jsonb_typeof((p_patch->'geofence')->'longitude') <> 'number' OR ((p_patch->'geofence')->>'longitude')::NUMERIC < -180 OR ((p_patch->'geofence')->>'longitude')::NUMERIC > 180 THEN
        RAISE EXCEPTION 'INVALID_GEOFENCE_LONGITUDE' USING ERRCODE = '22023';
      END IF;
    END IF;
    IF (p_patch->'geofence') ? 'radiusMeters' THEN
      IF jsonb_typeof((p_patch->'geofence')->'radiusMeters') <> 'number' OR ((p_patch->'geofence')->>'radiusMeters')::NUMERIC < 20 OR ((p_patch->'geofence')->>'radiusMeters')::NUMERIC > 10000 THEN
        RAISE EXCEPTION 'INVALID_GEOFENCE_RADIUS' USING ERRCODE = '22023';
      END IF;
    END IF;
    v_geofence := COALESCE(v_org.geofence, '{}'::jsonb) || (p_patch->'geofence');
  ELSE
    v_geofence := v_org.geofence;
  END IF;

  IF (p_patch ? 'pointsConfig') OR (p_patch ? 'points_config') THEN
    v_points_config := COALESCE(p_patch->'pointsConfig', p_patch->'points_config');
    IF jsonb_typeof(v_points_config) <> 'object' THEN
      RAISE EXCEPTION 'INVALID_POINTS_CONFIG_OBJECT' USING ERRCODE = '22023';
    END IF;
    FOR v_subkey IN SELECT k FROM jsonb_object_keys(v_points_config) AS k LOOP
      IF NOT (v_subkey = ANY(ARRAY['pointsPerMinute', 'dailyGoalBonus', 'welcomeBonus', 'requireReasonOnDeduct'])) THEN
        RAISE EXCEPTION 'UNSUPPORTED_POINTS_CONFIG_FIELD: %', v_subkey USING ERRCODE = '22023';
      END IF;
    END LOOP;
    IF v_points_config ? 'pointsPerMinute' THEN
      IF jsonb_typeof(v_points_config->'pointsPerMinute') <> 'number' OR ROUND((v_points_config->>'pointsPerMinute')::NUMERIC) < 1 OR ROUND((v_points_config->>'pointsPerMinute')::NUMERIC) > 10 THEN
        RAISE EXCEPTION 'INVALID_POINTS_PER_MINUTE' USING ERRCODE = '22023';
      END IF;
    END IF;
    IF v_points_config ? 'dailyGoalBonus' THEN
      IF jsonb_typeof(v_points_config->'dailyGoalBonus') <> 'number' OR ROUND((v_points_config->>'dailyGoalBonus')::NUMERIC) < 0 OR ROUND((v_points_config->>'dailyGoalBonus')::NUMERIC) > 500 THEN
        RAISE EXCEPTION 'INVALID_DAILY_GOAL_BONUS' USING ERRCODE = '22023';
      END IF;
    END IF;
    IF v_points_config ? 'welcomeBonus' THEN
      IF jsonb_typeof(v_points_config->'welcomeBonus') <> 'number' OR ROUND((v_points_config->>'welcomeBonus')::NUMERIC) < 0 OR ROUND((v_points_config->>'welcomeBonus')::NUMERIC) > 500 THEN
        RAISE EXCEPTION 'INVALID_WELCOME_BONUS' USING ERRCODE = '22023';
      END IF;
    END IF;
    IF v_points_config ? 'requireReasonOnDeduct' AND jsonb_typeof(v_points_config->'requireReasonOnDeduct') <> 'boolean' THEN
      RAISE EXCEPTION 'INVALID_REQUIRE_REASON_ON_DEDUCT' USING ERRCODE = '22023';
    END IF;
    v_points_config := COALESCE(v_org.points_config, '{}'::jsonb) || v_points_config;
  ELSE
    v_points_config := v_org.points_config;
  END IF;

  IF (p_patch ? 'rewardBudget') OR (p_patch ? 'reward_budget') THEN
    v_reward_budget := COALESCE(p_patch->'rewardBudget', p_patch->'reward_budget');
    IF jsonb_typeof(v_reward_budget) <> 'object' THEN
      RAISE EXCEPTION 'INVALID_REWARD_BUDGET_OBJECT' USING ERRCODE = '22023';
    END IF;

    -- Entitlement enforcement: monthly_coin_budgets required on work organizations
    IF v_org.domain = 'work' THEN
      v_official_tier := CASE LOWER(BTRIM(COALESCE(v_sub.plan_tier, 'starter')))
        WHEN 'starter' THEN 'starter'
        WHEN 'growth' THEN 'growth'
        ELSE 'enterprise'
      END;
      v_has_budget_entitlement :=
        v_has_sub
        AND NOT v_sub.access_blocked
        AND NOT v_org.access_blocked
        AND v_sub.status NOT IN ('suspended', 'cancelled', 'expired')
        AND (
          EXISTS (
            SELECT 1 FROM public.platform_plans pp
            WHERE pp.tier = v_official_tier
              AND pp.features @> '["monthly_coin_budgets"]'::jsonb
          )
          OR EXISTS (
            SELECT 1 FROM public.temporary_entitlement_grants tg
            WHERE tg.organization_id = v_org.id
              AND tg.status = 'active'
              AND tg.expires_at > v_now
              AND tg.feature_key = 'monthly_coin_budgets'
          )
        );
      IF NOT v_has_budget_entitlement THEN
        RAISE EXCEPTION 'ENTITLEMENT_REQUIRED: monthly_coin_budgets requires FOCUS Growth or Enterprise' USING ERRCODE = '42501';
      END IF;
    END IF;

    FOR v_subkey IN SELECT k FROM jsonb_object_keys(v_reward_budget) AS k LOOP
      IF NOT (v_subkey = ANY(ARRAY['monthlyCoinBudget', 'monthlyCashBudgetUsd', 'alertThresholdPct'])) THEN
        RAISE EXCEPTION 'UNSUPPORTED_REWARD_BUDGET_FIELD: %', v_subkey USING ERRCODE = '22023';
      END IF;
    END LOOP;
    IF v_reward_budget ? 'monthlyCoinBudget' THEN
      IF jsonb_typeof(v_reward_budget->'monthlyCoinBudget') <> 'number' THEN
        RAISE EXCEPTION 'INVALID_MONTHLY_COIN_BUDGET' USING ERRCODE = '22023';
      END IF;
      v_num := (v_reward_budget->>'monthlyCoinBudget')::NUMERIC;
      IF v_num < 100 OR v_num > 10000000 THEN
        RAISE EXCEPTION 'INVALID_MONTHLY_COIN_BUDGET' USING ERRCODE = '22023';
      END IF;
    END IF;
    IF v_reward_budget ? 'monthlyCashBudgetUsd' THEN
      IF jsonb_typeof(v_reward_budget->'monthlyCashBudgetUsd') <> 'number' THEN
        RAISE EXCEPTION 'INVALID_MONTHLY_CASH_BUDGET' USING ERRCODE = '22023';
      END IF;
      v_num := (v_reward_budget->>'monthlyCashBudgetUsd')::NUMERIC;
      IF v_num < 50 OR v_num > 1000000 THEN
        RAISE EXCEPTION 'INVALID_MONTHLY_CASH_BUDGET' USING ERRCODE = '22023';
      END IF;
    END IF;
    IF v_reward_budget ? 'alertThresholdPct' THEN
      IF jsonb_typeof(v_reward_budget->'alertThresholdPct') <> 'number' THEN
        RAISE EXCEPTION 'INVALID_BUDGET_ALERT_THRESHOLD' USING ERRCODE = '22023';
      END IF;
      v_int := ROUND((v_reward_budget->>'alertThresholdPct')::NUMERIC);
      IF v_int < 10 OR v_int > 100 THEN
        RAISE EXCEPTION 'INVALID_BUDGET_ALERT_THRESHOLD' USING ERRCODE = '22023';
      END IF;
    END IF;
    v_reward_budget := COALESCE(v_org.reward_budget, '{}'::jsonb) || v_reward_budget;
  ELSE
    v_reward_budget := v_org.reward_budget;
  END IF;

  IF (p_patch ? 'securityConfig') OR (p_patch ? 'security_config') THEN
    v_security_config := COALESCE(p_patch->'securityConfig', p_patch->'security_config');
    IF jsonb_typeof(v_security_config) <> 'object' THEN
      RAISE EXCEPTION 'INVALID_SECURITY_CONFIG_OBJECT' USING ERRCODE = '22023';
    END IF;
    FOR v_subkey IN SELECT k FROM jsonb_object_keys(v_security_config) AS k LOOP
      IF NOT (v_subkey = ANY(ARRAY['allowSelfRegistration', 'sessionLockEnforced', 'strictPrivacyD308', 'requireMfaForAdmins', 'requireEmailVerification'])) THEN
        RAISE EXCEPTION 'UNSUPPORTED_SECURITY_CONFIG_FIELD: %', v_subkey USING ERRCODE = '22023';
      END IF;
      IF jsonb_typeof(v_security_config->v_subkey) <> 'boolean' THEN
        RAISE EXCEPTION 'INVALID_SECURITY_CONFIG_BOOLEAN: %', v_subkey USING ERRCODE = '22023';
      END IF;
    END LOOP;
    v_security_config := COALESCE(v_org.security_config, '{}'::jsonb) || v_security_config;
  ELSE
    v_security_config := v_org.security_config;
  END IF;

  IF (p_patch ? 'featuresConfig') OR (p_patch ? 'features_config') THEN
    v_features_config := COALESCE(p_patch->'featuresConfig', p_patch->'features_config');
    IF jsonb_typeof(v_features_config) <> 'object' THEN
      RAISE EXCEPTION 'INVALID_FEATURES_CONFIG_OBJECT' USING ERRCODE = '22023';
    END IF;
    FOR v_subkey IN SELECT k FROM jsonb_object_keys(v_features_config) AS k LOOP
      IF NOT (v_subkey = ANY(ARRAY['streaksEnabled', 'requireTaskApproval', 'allowGroupTasks'])) THEN
        RAISE EXCEPTION 'UNSUPPORTED_FEATURES_CONFIG_FIELD: %', v_subkey USING ERRCODE = '22023';
      END IF;
      IF jsonb_typeof(v_features_config->v_subkey) <> 'boolean' THEN
        RAISE EXCEPTION 'INVALID_FEATURES_CONFIG_BOOLEAN: %', v_subkey USING ERRCODE = '22023';
      END IF;
    END LOOP;
    v_features_config := COALESCE(v_org.features_config, '{}'::jsonb) || v_features_config;
  ELSE
    v_features_config := v_org.features_config;
  END IF;

  IF (p_patch ? 'interruptionPolicy') OR (p_patch ? 'interruption_policy') THEN
    v_interruption_policy := COALESCE(p_patch->'interruptionPolicy', p_patch->'interruption_policy');
    IF jsonb_typeof(v_interruption_policy) <> 'object' THEN
      RAISE EXCEPTION 'INVALID_INTERRUPTION_POLICY_OBJECT' USING ERRCODE = '22023';
    END IF;
    FOR v_subkey IN SELECT k FROM jsonb_object_keys(v_interruption_policy) AS k LOOP
      IF NOT (v_subkey = ANY(ARRAY['mode', 'gracePeriodSeconds', 'maxInterruptionsPerSession', 'autoCloseOnExceeded'])) THEN
        RAISE EXCEPTION 'UNSUPPORTED_INTERRUPTION_POLICY_FIELD: %', v_subkey USING ERRCODE = '22023';
      END IF;
    END LOOP;
    IF v_interruption_policy ? 'mode' AND COALESCE(v_interruption_policy->>'mode', '') NOT IN ('pause_and_register', 'pause_only', 'register_only') THEN
      RAISE EXCEPTION 'INVALID_INTERRUPTION_MODE' USING ERRCODE = '22023';
    END IF;
    IF v_interruption_policy ? 'gracePeriodSeconds' THEN
      IF jsonb_typeof(v_interruption_policy->'gracePeriodSeconds') <> 'number' OR ROUND((v_interruption_policy->>'gracePeriodSeconds')::NUMERIC) < 0 OR ROUND((v_interruption_policy->>'gracePeriodSeconds')::NUMERIC) > 30 THEN
        RAISE EXCEPTION 'INVALID_GRACE_PERIOD_SECONDS' USING ERRCODE = '22023';
      END IF;
    END IF;
    IF v_interruption_policy ? 'maxInterruptionsPerSession' THEN
      IF jsonb_typeof(v_interruption_policy->'maxInterruptionsPerSession') <> 'number' OR ROUND((v_interruption_policy->>'maxInterruptionsPerSession')::NUMERIC) < 0 OR ROUND((v_interruption_policy->>'maxInterruptionsPerSession')::NUMERIC) > 20 THEN
        RAISE EXCEPTION 'INVALID_MAX_INTERRUPTIONS' USING ERRCODE = '22023';
      END IF;
    END IF;
    IF v_interruption_policy ? 'autoCloseOnExceeded' AND jsonb_typeof(v_interruption_policy->'autoCloseOnExceeded') <> 'boolean' THEN
      RAISE EXCEPTION 'INVALID_AUTO_CLOSE_FLAG' USING ERRCODE = '22023';
    END IF;
    v_interruption_policy := COALESCE(v_org.interruption_policy, '{}'::jsonb) || v_interruption_policy;
  ELSE
    v_interruption_policy := v_org.interruption_policy;
  END IF;

  IF p_patch ? 'settings' THEN
    IF jsonb_typeof(p_patch->'settings') <> 'object' THEN
      RAISE EXCEPTION 'INVALID_SETTINGS_OBJECT' USING ERRCODE = '22023';
    END IF;
    FOR v_subkey IN SELECT k FROM jsonb_object_keys(p_patch->'settings') AS k LOOP
      IF v_subkey = ANY(ARRAY[
        'subscriptionPlan', 'subscriptionStatus', 'accessBlocked', 'seatLimit',
        'monthlyPriceEstimate', 'monthlyPriceUsd', 'contractPriceUsd',
        'planTier', 'billingCycle', 'paymentStatus'
      ]) THEN
        RAISE EXCEPTION 'COMMERCIAL_FIELDS_FORBIDDEN_IN_ORG_SETTINGS: %', v_subkey USING ERRCODE = '42501';
      END IF;
      IF NOT (v_subkey = ANY(ARRAY[
        'defaultLanguage', 'rtlEnabled', 'notificationsEnabled', 'soundEnabled',
        'weeklyDigestEnabled', 'leaderboardVisible', 'theme', 'calmVisualDefault'
      ])) THEN
        RAISE EXCEPTION 'UNSUPPORTED_ORG_SETTINGS_SUBKEY: %', v_subkey USING ERRCODE = '22023';
      END IF;
    END LOOP;
    v_settings := COALESCE(v_org.settings, '{}'::jsonb) || (p_patch->'settings');
  ELSE
    v_settings := v_org.settings;
  END IF;

  UPDATE public.organizations
  SET name = v_name,
      tagline = v_tagline,
      logo_url = v_logo_url,
      custom_subdomain = v_subdomain,
      age_group_tier = v_age_tier,
      currency = v_currency,
      timezone = v_timezone,
      brand_accent = v_brand_accent,
      branding = v_branding,
      work_schedule = v_work_schedule,
      geofence = v_geofence,
      points_config = v_points_config,
      reward_budget = v_reward_budget,
      security_config = v_security_config,
      features_config = v_features_config,
      interruption_policy = v_interruption_policy,
      settings = v_settings,
      admin_name = v_admin_name,
      admin_email = v_admin_email,
      contact_phone = v_contact_phone,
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
    jsonb_build_object(
      'updatedKeys', (SELECT jsonb_agg(k) FROM jsonb_object_keys(p_patch) AS k),
      'currency', v_org.currency,
      'timezone', v_org.timezone
    )
  );

  RETURN QUERY SELECT v_org.id, v_org.name, v_org.currency, v_org.timezone, v_org.custom_subdomain, v_org.updated_at;
END;
$$;

-- 2.3 Hardened Billing Scheduled Change Cancellation (tenant lock check)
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

  IF v_actor.role <> 'platform:platform_admin' THEN
    IF v_sub.status IN ('suspended', 'cancelled', 'expired') OR v_sub.access_blocked OR v_org.access_blocked THEN
      RAISE EXCEPTION 'SUBSCRIPTION_LOCKED_PLATFORM_APPROVAL_REQUIRED' USING ERRCODE = '42501';
    END IF;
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

-- 2.4 Hardened Platform Subscription Lifecycle State Machine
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
    WHERE organization_id = v_org.id
      AND subscription_id = v_sub.id
      AND status IN ('active', 'extended', 'renewed');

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
    WHERE organization_id = v_org.id
      AND subscription_id = v_sub.id
      AND status IN ('active', 'extended', 'renewed');

    UPDATE public.user_sessions
    SET revoked_at = v_now,
        revocation_reason = 'org_contract_ended'
    WHERE organization_id = v_org.id AND revoked_at IS NULL;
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
    UPDATE public.subscriptions
    SET end_date = v_next_end,
        next_billing_date = v_next_end,
        notified_thresholds_days = '[]'::jsonb,
        status = CASE WHEN v_sub.status IN ('expired', 'grace_period') THEN 'active' ELSE v_sub.status END,
        access_blocked = CASE WHEN v_sub.status = 'suspended' THEN TRUE WHEN v_sub.status IN ('expired', 'grace_period') THEN FALSE ELSE v_sub.access_blocked END,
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

-- 2.5 Hardened Platform Manual Subscription Payment State Machine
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
    UPDATE public.subscriptions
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
    -- Never downgrade 'cancelled' or 'suspended' back to 'pending_payment'
    UPDATE public.subscriptions
    SET payment_status = v_pay_status,
        outstanding_balance_usd = v_next_outstanding,
        status = CASE
          WHEN v_sub.status IN ('cancelled', 'suspended') THEN v_sub.status
          WHEN block_when_unpaid THEN 'pending_payment'
          ELSE v_sub.status
        END,
        access_blocked = CASE WHEN v_sub.status IN ('cancelled', 'suspended') OR block_when_unpaid THEN TRUE ELSE v_sub.access_blocked END,
        updated_at = v_now
    WHERE id = v_sub.id;

    IF v_sub.block_when_unpaid THEN
      UPDATE public.organizations
      SET subscription_status = CASE WHEN v_sub.status IN ('cancelled', 'suspended') THEN v_sub.status ELSE 'pending_payment' END,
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
-- 3. Ownership, Schema Lockdown & Least-Privilege Grants
-- ============================================================================
ALTER FUNCTION public.prevent_subscription_history_mutation() OWNER TO focus_definer;
ALTER FUNCTION public.billing_apply_verified_webhook_outcome_v2(TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT, INTEGER, TEXT, TEXT, BOOLEAN, BOOLEAN) OWNER TO focus_definer;
ALTER FUNCTION public.org_update_operational_settings(TEXT, JSONB) OWNER TO focus_definer;
ALTER FUNCTION public.billing_cancel_scheduled_plan_change(TEXT, TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.platform_update_subscription_lifecycle(TEXT, TEXT, TEXT, INTEGER, TIMESTAMPTZ, INTEGER, TIMESTAMPTZ, BOOLEAN, BOOLEAN, BOOLEAN) OWNER TO focus_definer;
ALTER FUNCTION public.platform_record_manual_subscription_payment(TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT) OWNER TO focus_definer;

REVOKE ALL ON FUNCTION public.prevent_subscription_history_mutation() FROM PUBLIC, focus_app_runtime, focus_webhook_runtime, focus_migrator;

REVOKE ALL ON FUNCTION public.billing_apply_verified_webhook_outcome_v2(TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT, INTEGER, TEXT, TEXT, BOOLEAN, BOOLEAN) FROM PUBLIC, focus_app_runtime;
GRANT EXECUTE ON FUNCTION public.billing_apply_verified_webhook_outcome_v2(TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT, INTEGER, TEXT, TEXT, BOOLEAN, BOOLEAN) TO focus_webhook_runtime;

DO $$
DECLARE
  fn_sig TEXT;
BEGIN
  FOREACH fn_sig IN ARRAY ARRAY[
    'public.org_update_operational_settings(TEXT, JSONB)',
    'public.billing_cancel_scheduled_plan_change(TEXT, TEXT)',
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
-- 4. Migration Record & Fail-Closed Post-Migration Assertions
-- ============================================================================
INSERT INTO public.schema_migrations (version, name)
VALUES (12, '012_stage2b2_remediation_hardening')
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

  IF has_table_privilege('focus_definer', 'public.subscription_history', 'UPDATE')
     OR has_table_privilege('focus_definer', 'public.subscription_history', 'DELETE') THEN
    RAISE EXCEPTION 'Post-migration check failed: focus_definer must not hold UPDATE/DELETE on public.subscription_history.';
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

  IF NOT EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'prevent_subscription_history_mutation'
      AND p.prosecdef = TRUE
      AND p.proowner::regrole::text = 'focus_definer'
  ) THEN
    RAISE EXCEPTION 'Post-migration check failed: prevent_subscription_history_mutation() must be SECURITY DEFINER owned by focus_definer.';
  END IF;

  IF has_function_privilege('public', 'public.prevent_subscription_history_mutation()', 'EXECUTE')
     OR has_function_privilege('focus_migrator', 'public.prevent_subscription_history_mutation()', 'EXECUTE')
     OR has_function_privilege('focus_app_runtime', 'public.prevent_subscription_history_mutation()', 'EXECUTE')
     OR has_function_privilege('focus_webhook_runtime', 'public.prevent_subscription_history_mutation()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Post-migration check failed: prevent_subscription_history_mutation() must not remain executable by PUBLIC, focus_migrator, focus_app_runtime, or focus_webhook_runtime.';
  END IF;
END $$;

COMMIT;
