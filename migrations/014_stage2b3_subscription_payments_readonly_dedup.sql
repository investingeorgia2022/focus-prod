-- ============================================================================
-- FOCUS Rewards — PostgreSQL Migration 014 (Stage 2B.3.9):
--   Subscription Payments Read-Only Deduplication Remediation
--
-- Additive, non-destructive migration preserving migrations 001–013 untouched.
-- Resolves SQLSTATE 42501 ("permission denied for table subscription_payments")
-- inside public.billing_apply_verified_webhook_outcome_v2 by removing the
-- three invalid `FOR UPDATE` row-locking clauses on append-only
-- `public.subscription_payments` where `focus_definer` intentionally holds only
-- SELECT and INSERT privileges (never UPDATE/DELETE).
--
-- Concurrency & idempotency safety remain strictly preserved by:
--   1. Early transaction-scoped `pg_advisory_xact_lock(hashtext('billing_tx:' || v_provider || ':' || v_provider_tx_id)::BIGINT)`
--   2. Exclusive `FOR UPDATE` row locks on `payment_webhook_events`, `organizations`, and `subscriptions`
--   3. Storage-level unique index `idx_sub_payments_provider_tx_unique`
--   4. READ COMMITTED snapshot semantics after advisory lock release
--
-- Execution role: focus_migrator (within a single atomic transaction).
-- Preserves exact signature, defaults, RETURNS TABLE shape, SECURITY DEFINER,
-- search_path, ownership (`focus_definer`), and `focus_webhook_runtime` ACLs.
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
    RAISE EXCEPTION 'Migration 014 must execute as focus_migrator (run SET ROLE focus_migrator first). Current role: %', CURRENT_USER;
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

  IF NOT EXISTS (SELECT 1 FROM public.schema_migrations WHERE version = 13) THEN
    RAISE EXCEPTION 'Migration 013 prerequisite missing from schema_migrations. Apply 001-013 first.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'subscription_payments'
      AND indexname = 'idx_sub_payments_provider_tx_unique'
  ) THEN
    RAISE EXCEPTION 'Prerequisite check failed: unique index idx_sub_payments_provider_tx_unique missing on public.subscription_payments.';
  END IF;

  IF has_table_privilege('focus_definer', 'public.subscription_payments', 'UPDATE')
     OR has_table_privilege('focus_definer', 'public.subscription_payments', 'DELETE')
     OR NOT has_table_privilege('focus_definer', 'public.subscription_payments', 'SELECT')
     OR NOT has_table_privilege('focus_definer', 'public.subscription_payments', 'INSERT') THEN
    RAISE EXCEPTION 'Prerequisite check failed: focus_definer privilege invariant violated on public.subscription_payments.';
  END IF;
END $$;

-- ============================================================================
-- 1. Remediated SECURITY DEFINER Function (Owned Exclusively by focus_definer)
-- ============================================================================
GRANT CREATE ON SCHEMA public TO focus_definer;
SET LOCAL ROLE focus_definer;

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
    -- Protected by transaction-scoped billing_tx advisory lock + READ COMMITTED snapshot + unique index
    SELECT * INTO v_existing_pay
    FROM public.subscription_payments sp
    WHERE sp.provider = v_provider
      AND sp.provider_transaction_id = v_provider_tx_id;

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

    -- Protected by transaction-scoped billing_tx advisory lock + READ COMMITTED snapshot
    SELECT * INTO v_existing_pay
    FROM public.subscription_payments sp
    WHERE sp.provider = v_provider
      AND sp.provider_transaction_id = v_provider_tx_id;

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

    -- Protected by transaction-scoped billing_tx advisory lock + READ COMMITTED snapshot
    SELECT * INTO v_existing_pay
    FROM public.subscription_payments sp
    WHERE sp.provider = v_provider
      AND sp.provider_transaction_id = v_provider_tx_id;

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

-- ============================================================================
-- 2. Individual Ownership, Schema Lockdown & Least-Privilege Grants
-- ============================================================================
ALTER FUNCTION public.billing_apply_verified_webhook_outcome_v2(TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT, INTEGER, TEXT, TEXT, BOOLEAN, BOOLEAN) OWNER TO focus_definer;

REVOKE ALL ON FUNCTION public.billing_apply_verified_webhook_outcome_v2(TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT, INTEGER, TEXT, TEXT, BOOLEAN, BOOLEAN) FROM PUBLIC, focus_app_runtime;
GRANT EXECUTE ON FUNCTION public.billing_apply_verified_webhook_outcome_v2(TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT, INTEGER, TEXT, TEXT, BOOLEAN, BOOLEAN) TO focus_webhook_runtime;

SET LOCAL ROLE focus_migrator;
REVOKE CREATE ON SCHEMA public FROM focus_definer;

-- ============================================================================
-- 3. Migration Record & Fail-Closed Post-Migration Assertions
-- ============================================================================
INSERT INTO public.schema_migrations (version, name)
VALUES (14, '014_stage2b3_subscription_payments_readonly_dedup')
ON CONFLICT (version) DO NOTHING;

DO $$
DECLARE
  v_missing_rls TEXT;
  v_fn_sig CONSTANT TEXT := 'public.billing_apply_verified_webhook_outcome_v2(TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT, INTEGER, TEXT, TEXT, BOOLEAN, BOOLEAN)';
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

  IF has_table_privilege('focus_definer', 'public.subscription_payments', 'UPDATE')
     OR has_table_privilege('focus_definer', 'public.subscription_payments', 'DELETE')
     OR has_table_privilege('focus_definer', 'public.subscription_payments', 'TRUNCATE')
     OR NOT has_table_privilege('focus_definer', 'public.subscription_payments', 'SELECT')
     OR NOT has_table_privilege('focus_definer', 'public.subscription_payments', 'INSERT') THEN
    RAISE EXCEPTION 'Post-migration check failed: subscription_payments privilege invariant violated for focus_definer.';
  END IF;

  IF has_table_privilege('focus_definer', 'public.subscription_history', 'UPDATE')
     OR has_table_privilege('focus_definer', 'public.subscription_history', 'DELETE') THEN
    RAISE EXCEPTION 'Post-migration check failed: subscription_history privilege invariant violated for focus_definer.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_proc p
    WHERE p.oid = v_fn_sig::regprocedure
      AND p.prosecdef = TRUE
      AND p.proowner::regrole::text = 'focus_definer'
      AND 'search_path=pg_catalog, public' = ANY(p.proconfig)
  ) THEN
    RAISE EXCEPTION 'Post-migration check failed: billing_apply_verified_webhook_outcome_v2 lost SECURITY DEFINER, focus_definer owner, or search_path.';
  END IF;

  IF has_function_privilege('public', v_fn_sig, 'EXECUTE')
     OR has_function_privilege('focus_app_runtime', v_fn_sig, 'EXECUTE')
     OR has_function_privilege('focus_migrator', v_fn_sig, 'EXECUTE')
     OR NOT has_function_privilege('focus_webhook_runtime', v_fn_sig, 'EXECUTE') THEN
    RAISE EXCEPTION 'Post-migration check failed: billing_apply_verified_webhook_outcome_v2 ACL mismatch.';
  END IF;

  IF (
    SELECT COUNT(*)
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'billing_apply_verified_webhook_outcome_v2'
  ) <> 1 THEN
    RAISE EXCEPTION 'Post-migration check failed: unexpected overload count for public.billing_apply_verified_webhook_outcome_v2.';
  END IF;
END $$;

COMMIT;
