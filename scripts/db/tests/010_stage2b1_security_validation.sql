-- ============================================================================
-- FOCUS Rewards — PostgreSQL 16 Stage 2B.1 + 2B.2 Security & Migration Validation Suite
--
-- COVERAGE (Positive & Negative Tests):
--   1. Post-009/010/011 schema, FORCE RLS, zero leftover _deploy_% policies,
--      5/10/17 canonical parity, & commercial table privilege lockdown
--   2. Atomic Migration 009 wrapper isolation & true mid-transaction failure rollback
--   3. Checkout intent & webhook binding: normal-renewal duplicate provider_transaction_id
--      across distinct external_event_ids, seat-expansion settlement & duplicate settlement,
--      mismatched/cross-tenant/superseded/cancelled/wrong-provider/wrong-currency/
--      wrong-plan-tier/underpayment, 24h expiry + 1h grace boundaries, future &
--      pre-creation event timestamps, legacy 14-arg webhook wrapper behavior
--   4. Platform Owner privacy & privilege boundaries, suspended platform admin rejection,
--      spoofed role GUC without verified tx claims, direct tenant DML denial across all
--      locked commercial tables, cross-tenant SELECT denial, narrow commercial RPCs,
--      and audit_verify_chain() after violation recording & resolution
--
-- EXECUTION SAFETY:
--   - Execute ONLY against PostgreSQL 16 AFTER migrations 001..011 are applied.
--   - Every test group ends cleanly in ROLLBACK so ZERO test fixtures or audit rows
--     are persisted. Designed to run as `postgres` (so SET LOCAL ROLE switches roles).
-- ============================================================================

\set ON_ERROR_STOP on

-- ============================================================================
-- TEST GROUP 1: Schema, FORCE RLS, Canonical Plan Parity & Static Privileges
-- ============================================================================
BEGIN;
SET LOCAL ROLE focus_migrator;

DO $$
DECLARE
  v_cnt INTEGER;
  v_missing TEXT;
BEGIN
  -- 1.1 Schema migrations 009, 010, and 011 recorded
  SELECT COUNT(*) INTO v_cnt FROM public.schema_migrations WHERE version IN (9, 10, 11);
  IF v_cnt <> 3 THEN
    RAISE EXCEPTION 'T1.1 FAILED: Expected migrations 9, 10, and 11 in schema_migrations, found %', v_cnt;
  END IF;

  -- 1.2 Zero leftover _deploy_% temporary wrapper policies anywhere in public
  SELECT string_agg(schemaname || '.' || tablename || '.' || policyname, ', ')
  INTO v_missing
  FROM pg_policies
  WHERE schemaname = 'public' AND policyname LIKE '\_deploy\_%' ESCAPE '\';
  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION 'T1.2 FAILED: Leftover temporary deploy policies found: %', v_missing;
  END IF;

  -- 1.3 Every non-extension table in public enforces ENABLE + FORCE ROW LEVEL SECURITY
  SELECT string_agg(c.relname, ', ')
  INTO v_missing
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind IN ('r', 'p')
    AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = c.oid AND d.deptype = 'e')
    AND (c.relrowsecurity = FALSE OR c.relforcerowsecurity = FALSE);
  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION 'T1.3 FAILED: Tables missing FORCE RLS: %', v_missing;
  END IF;

  -- 1.4 Canonical Starter (5), Growth (10), Enterprise (17) parity
  IF (SELECT COUNT(*) FROM public.platform_plans WHERE tier IN ('starter', 'growth', 'enterprise') AND public._canonical_plan_features_valid(tier, features)) <> 3 THEN
    RAISE EXCEPTION 'T1.4 FAILED: Canonical plan feature parity check failed';
  END IF;

  -- 1.5 Exact effective privilege boundary on all 10 locked commercial & security tables
  IF EXISTS (
    SELECT 1
    FROM unnest(ARRAY[
      'public.additional_seat_purchases',
      'public.entitlement_violations',
      'public.billing_checkout_intents',
      'public.subscriptions',
      'public.organizations',
      'public.subscription_payments',
      'public.subscription_contracts',
      'public.subscription_history',
      'public.platform_plans',
      'public.temporary_entitlement_grants'
    ]) AS tbl
    WHERE has_table_privilege('focus_app_runtime', tbl, 'INSERT')
       OR has_table_privilege('focus_app_runtime', tbl, 'UPDATE')
       OR has_table_privilege('focus_app_runtime', tbl, 'DELETE')
  ) THEN
    RAISE EXCEPTION 'T1.5 FAILED: focus_app_runtime must NOT hold INSERT/UPDATE/DELETE on locked commercial/security tables';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(ARRAY[
      'public.additional_seat_purchases',
      'public.entitlement_violations',
      'public.billing_checkout_intents',
      'public.subscriptions',
      'public.organizations',
      'public.subscription_payments',
      'public.subscription_contracts',
      'public.subscription_history',
      'public.platform_plans',
      'public.temporary_entitlement_grants'
    ]) AS tbl
    WHERE NOT has_table_privilege('focus_app_runtime', tbl, 'SELECT')
  ) THEN
    RAISE EXCEPTION 'T1.5b FAILED: focus_app_runtime must hold SELECT on all 10 locked commercial/security tables';
  END IF;

  IF has_function_privilege(
       'focus_app_runtime',
       'public.billing_apply_verified_webhook_outcome_v2(TEXT,TEXT,TEXT,TEXT,TEXT,NUMERIC,TEXT,TEXT,TEXT,TEXT,TEXT,TEXT,TEXT,TIMESTAMPTZ,TEXT,TEXT,INTEGER,TEXT,TEXT,BOOLEAN,BOOLEAN)',
       'EXECUTE'
     ) OR has_function_privilege(
       'focus_app_runtime',
       'public.billing_apply_verified_webhook_outcome(TEXT,TEXT,TEXT,TEXT,TEXT,NUMERIC,TEXT,TEXT,TEXT,TEXT,TEXT,TEXT,TEXT,TIMESTAMPTZ)',
       'EXECUTE'
     ) THEN
    RAISE EXCEPTION 'T1.6 FAILED: focus_app_runtime must NOT execute webhook RPCs';
  END IF;

  IF NOT has_function_privilege(
       'focus_webhook_runtime',
       'public.billing_apply_verified_webhook_outcome_v2(TEXT,TEXT,TEXT,TEXT,TEXT,NUMERIC,TEXT,TEXT,TEXT,TEXT,TEXT,TEXT,TEXT,TIMESTAMPTZ,TEXT,TEXT,INTEGER,TEXT,TEXT,BOOLEAN,BOOLEAN)',
       'EXECUTE'
     ) THEN
    RAISE EXCEPTION 'T1.6b FAILED: focus_webhook_runtime must execute webhook RPC';
  END IF;

  IF has_function_privilege('focus_webhook_runtime', 'public.platform_grant_temporary_entitlement(TEXT,TEXT,INTEGER,TIMESTAMPTZ,TEXT,TEXT)', 'EXECUTE')
     OR has_function_privilege('focus_webhook_runtime', 'public.org_update_operational_settings(TEXT,JSONB)', 'EXECUTE')
     OR has_function_privilege('focus_webhook_runtime', 'public.platform_update_subscription_lifecycle(TEXT,TEXT,TEXT,INTEGER,TIMESTAMPTZ,INTEGER,TIMESTAMPTZ,BOOLEAN,BOOLEAN,BOOLEAN)', 'EXECUTE') THEN
    RAISE EXCEPTION 'T1.6c FAILED: focus_webhook_runtime must NOT execute application-runtime commercial RPCs';
  END IF;

  -- 1.7 Verify audit_action_catalog_emitter_class_check includes internal_security alongside all 7 prior classes
  SELECT pg_get_constraintdef(c.oid)
  INTO v_missing
  FROM pg_constraint c
  WHERE c.conrelid = 'public.audit_action_catalog'::regclass
    AND c.conname = 'audit_action_catalog_emitter_class_check';

  IF v_missing IS NULL THEN
    RAISE EXCEPTION 'T1.7 FAILED: Missing audit_action_catalog_emitter_class_check constraint';
  END IF;

  IF v_missing NOT LIKE '%internal_bootstrap%'
     OR v_missing NOT LIKE '%internal_onboarding%'
     OR v_missing NOT LIKE '%internal_auth%'
     OR v_missing NOT LIKE '%internal_webhook%'
     OR v_missing NOT LIKE '%internal_security%'
     OR v_missing NOT LIKE '%authenticated_self%'
     OR v_missing NOT LIKE '%authenticated_security%'
     OR v_missing !~ '''authenticated''' THEN
    RAISE EXCEPTION 'T1.7b FAILED: audit_action_catalog_emitter_class_check missing expected emitter_class value: %', v_missing;
  END IF;
END $$;

-- T1.4-NEG: Genuine privilege denial for focus_app_runtime + genuine CHECK violation for focus_definer
RESET ROLE;
SET LOCAL ROLE focus_app_runtime;
DO $$
BEGIN
  BEGIN
    UPDATE public.platform_plans
    SET features = features || '["non_canonical_bogus_key"]'::jsonb
    WHERE tier = 'starter';
    RAISE EXCEPTION 'T1.4-NEGa FAILED: focus_app_runtime was permitted to UPDATE platform_plans directly';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;
END $$;

RESET ROLE;
SET LOCAL ROLE focus_definer;
DO $$
BEGIN
  BEGIN
    UPDATE public.platform_plans
    SET features = features || '["non_canonical_bogus_key"]'::jsonb
    WHERE tier = 'starter';
    RAISE EXCEPTION 'T1.4-NEGb FAILED: platform_plans CHECK constraint allowed bogus feature key under focus_definer';
  EXCEPTION
    WHEN check_violation THEN NULL;
  END;
END $$;

ROLLBACK;

-- ============================================================================
-- TEST GROUP 2: Atomic Migration 009 Temporary Policy Isolation & Mid-Tx Failure Rollback
-- ============================================================================
BEGIN;
SET LOCAL ROLE focus_migrator;

DO $$
DECLARE
  v_rls_still_forced BOOLEAN;
  v_runtime_can_write_plans BOOLEAN;
  v_leftover INTEGER;
  v_orig_name TEXT;
BEGIN
  SELECT name INTO v_orig_name FROM public.platform_plans WHERE tier = 'starter';

  -- Simulate Migration 009 atomic temporary policy creation + mid-transaction failure & rollback via subtransaction
  BEGIN
    CREATE POLICY _deploy_009_migrator ON public.platform_plans
      AS PERMISSIVE FOR ALL TO focus_migrator
      USING (CURRENT_USER = 'focus_migrator') WITH CHECK (CURRENT_USER = 'focus_migrator');

    -- Verify FORCE RLS remains TRUE even while temporary wrapper policy is open
    SELECT relrowsecurity AND relforcerowsecurity INTO v_rls_still_forced
    FROM pg_class
    WHERE oid = 'public.platform_plans'::regclass;

    IF NOT COALESCE(v_rls_still_forced, FALSE) THEN
      RAISE EXCEPTION 'T2.1 FAILED: FORCE RLS was disabled during Migration 009 wrapper simulation';
    END IF;

    -- Confirm policy role target is strictly focus_migrator (never focus_app_runtime)
    SELECT ('focus_app_runtime' = ANY(roles)) INTO v_runtime_can_write_plans
    FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'platform_plans' AND policyname = '_deploy_009_migrator';

    IF COALESCE(v_runtime_can_write_plans, TRUE) THEN
      RAISE EXCEPTION 'T2.2 FAILED: Temporary Migration 009 policy leaked to focus_app_runtime';
    END IF;

    -- Perform a DML change under the temporary policy, then simulate mid-transaction crash
    UPDATE public.platform_plans SET name = 'CRASHED_TEMP_PLAN_NAME' WHERE tier = 'starter';
    RAISE EXCEPTION 'SIMULATED_MIGRATION_009_MID_TX_FAILURE' USING ERRCODE = 'P0001';
  EXCEPTION
    WHEN SQLSTATE 'P0001' THEN NULL;
  END;

  -- After mid-tx failure rollback, temporary policy MUST be gone and DML change MUST be reverted
  SELECT COUNT(*) INTO v_leftover
  FROM pg_policies
  WHERE schemaname = 'public' AND policyname LIKE '\_deploy\_%' ESCAPE '\';

  IF v_leftover <> 0 THEN
    RAISE EXCEPTION 'T2.3 FAILED: Temporary _deploy_009_migrator policy persisted after rollback (count=%)', v_leftover;
  END IF;

  IF (SELECT name FROM public.platform_plans WHERE tier = 'starter') IS DISTINCT FROM v_orig_name THEN
    RAISE EXCEPTION 'T2.4 FAILED: Mid-transaction DML on platform_plans was not rolled back cleanly';
  END IF;
END $$;

ROLLBACK;

-- ============================================================================
-- TEST GROUP 3: Checkout Intent Creation, Supersession & Webhook Race / Expiry Matrix
-- ============================================================================
BEGIN;
RESET ROLE;
SET LOCAL ROLE focus_migrator;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public._db_context_keys WHERE purpose = 'context_mac' AND status = 'active') THEN
    PERFORM public.auth_rotate_context_key(FALSE);
  END IF;
END $$;

RESET ROLE;
SET LOCAL ROLE focus_definer;
DO $$
BEGIN
  INSERT INTO public.organizations (
    id, name, slug, domain, subscription_plan, subscription_status, seat_limit, monthly_price_estimate
  ) VALUES
    ('t2b1-org-a', 'Stage2B1 Tenant A', 't2b1-org-a', 'work', 'FOCUS Starter', 'active', 25, 199.00),
    ('t2b1-org-b', 'Stage2B1 Tenant B', 't2b1-org-b', 'work', 'FOCUS Starter', 'active', 25, 199.00);

  INSERT INTO public.subscriptions (
    id, organization_id, plan_tier, plan_name, status, payment_status, billing_cycle,
    seat_limit, included_seats, additional_purchased_seats, monthly_price_usd, contract_price_usd,
    start_date, end_date
  ) VALUES
    ('t2b1-sub-a', 't2b1-org-a', 'starter', 'FOCUS Starter', 'active', 'paid', 'monthly', 25, 25, 0, 199.00, 199.00, NOW() - INTERVAL '15 days', NOW() + INTERVAL '15 days'),
    ('t2b1-sub-b', 't2b1-org-b', 'starter', 'FOCUS Starter', 'active', 'paid', 'monthly', 25, 25, 0, 199.00, 199.00, NOW() - INTERVAL '15 days', NOW() + INTERVAL '15 days');

  INSERT INTO public.users (
    id, organization_id, email, display_name, role, domain, status, password_hash, is_root_super_admin
  ) VALUES
    ('t2b1-owner-a', 't2b1-org-a', 'owner-a@t2b1.test', 'Owner A', 'work:owner', 'work', 'active', 'hash', FALSE),
    ('t2b1-owner-b', 't2b1-org-b', 'owner-b@t2b1.test', 'Owner B', 'work:owner', 'work', 'active', 'hash', FALSE);

  PERFORM public._auth_insert_session_internal(
    encode(public.digest(convert_to('raw-session-token-owner-a-000001', 'UTF8'), 'sha256'), 'hex'),
    't2b1-owner-a', 't2b1-org-a', 'work', 'work:owner', FALSE, NOW() + INTERVAL '1 day', NOW() + INTERVAL '1 day'
  );
END $$;

-- 3.1 Authenticate as Tenant A owner via focus_app_runtime and create checkout intents
RESET ROLE;
SET LOCAL ROLE focus_app_runtime;
DO $$
DECLARE
  v_ctx RECORD;
  v_res RECORD;
  v_active_sub public.subscriptions%ROWTYPE;
BEGIN
  SELECT * INTO v_ctx FROM public.auth_init_session_context('raw-session-token-owner-a-000001');

  -- Create initial pending upgrade intent (starter -> growth)
  SELECT * INTO v_res FROM public.billing_create_checkout_intent(
    'chk-t2b1-up-1', 't2b1-org-a', 'plan_upgrade', 'growth', 'monthly', NULL, 'stripe', 'Test upgrade 1'
  );
  IF v_res.expected_amount_usd <> 449.00 OR v_res.target_plan_tier <> 'growth' THEN
    RAISE EXCEPTION 'T3.1a FAILED: Unexpected quote on chk-t2b1-up-1';
  END IF;

  -- Active tier MUST stay starter until verified webhook
  SELECT * INTO v_active_sub FROM public.subscriptions WHERE id = 't2b1-sub-a';
  IF v_active_sub.plan_tier <> 'starter' OR v_active_sub.seat_limit <> 25 THEN
    RAISE EXCEPTION 'T3.1b FAILED: Checkout intent mutated active plan pre-payment';
  END IF;

  -- Reusing any historical intent ID MUST fail closed
  BEGIN
    PERFORM * FROM public.billing_create_checkout_intent(
      'chk-t2b1-up-1', 't2b1-org-a', 'plan_upgrade', 'enterprise', 'monthly', NULL, 'stripe', 'Replay ID'
    );
    RAISE EXCEPTION 'T3.1c FAILED: Reused pending intent ID was allowed';
  EXCEPTION
    WHEN SQLSTATE '23505' THEN NULL;
  END;

  -- Creating second intent supersedes chk-t2b1-up-1 cleanly & points pending_upgrade to chk-t2b1-up-2
  PERFORM * FROM public.billing_create_checkout_intent(
    'chk-t2b1-up-2', 't2b1-org-a', 'plan_upgrade', 'enterprise', 'monthly', NULL, 'stripe', 'Superseding upgrade 2'
  );

  IF (SELECT status FROM public.billing_checkout_intents WHERE id = 'chk-t2b1-up-1') <> 'superseded' THEN
    RAISE EXCEPTION 'T3.1d FAILED: First intent was not superseded';
  END IF;
  IF (SELECT status FROM public.billing_checkout_intents WHERE id = 'chk-t2b1-up-2') <> 'pending_payment' THEN
    RAISE EXCEPTION 'T3.1e FAILED: Second intent is not pending_payment';
  END IF;

  -- Cross-org checkout intent creation MUST fail closed
  BEGIN
    PERFORM * FROM public.billing_create_checkout_intent(
      'chk-t2b1-xorg', 't2b1-org-b', 'plan_upgrade', 'enterprise', 'monthly', NULL, 'stripe', 'Cross-org probe'
    );
    RAISE EXCEPTION 'T3.1f FAILED: Cross-org checkout intent creation succeeded';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;
END $$;

-- 3.2 Execute verified webhook security cases as focus_webhook_runtime
RESET ROLE;
SET LOCAL ROLE focus_definer;
INSERT INTO public.billing_checkout_intents (
  id, organization_id, subscription_id, intent_kind, provider,
  target_plan_tier, billing_cycle, requested_seat_limit, additional_seats,
  expected_amount_usd, currency, status, expires_at, requested_by_id, requested_by_name
) VALUES (
  'chk-t2b1-orgb-1', 't2b1-org-b', 't2b1-sub-b', 'plan_upgrade', 'stripe',
  'enterprise', 'monthly', 350, 0, 899.00, 'USD', 'pending_payment',
  NOW() + INTERVAL '24 hours', 't2b1-owner-b', 'Owner B'
);

RESET ROLE;
SET LOCAL ROLE focus_webhook_runtime;
DO $$
DECLARE
  v_out RECORD;
BEGIN
  -- (a) Normal renewal webhook WITHOUT p_pending_upgrade_id ($199 starter renewal) while chk-t2b1-up-2 (enterprise) is pending
  PERFORM * FROM public.billing_claim_webhook_event('whk-t2b1-1', 'stripe', 'evt_t2b1_renew_1', 'subscription.renewed', 't2b1-org-a', repeat('a', 64));
  SELECT * INTO v_out FROM public.billing_apply_verified_webhook_outcome_v2(
    'stripe', 'evt_t2b1_renew_1', 'subscription.renewed', 't2b1-org-a',
    'pay-t2b1-1', 199.00, 'USD', 'tx_renew_1', 'INV-T2B1-1', NULL, NULL, NULL, NULL,
    NOW(), 'monthly', 'starter', NULL, NULL, NULL, FALSE, FALSE
  );
  IF NOT v_out.applied OR v_out.effective_plan_tier <> 'starter' THEN
    RAISE EXCEPTION 'T3.2a FAILED: Normal renewal without pending_upgrade_id did not stay on starter (got %)', v_out.effective_plan_tier;
  END IF;

  -- (b) Forged/buggy webhook omitting p_pending_upgrade_id while sending p_plan_tier = 'enterprise' MUST FAIL CLOSED
  PERFORM * FROM public.billing_claim_webhook_event('whk-t2b1-2', 'stripe', 'evt_t2b1_forge_tier', 'payment.succeeded', 't2b1-org-a', repeat('b', 64));
  BEGIN
    PERFORM * FROM public.billing_apply_verified_webhook_outcome_v2(
      'stripe', 'evt_t2b1_forge_tier', 'payment.succeeded', 't2b1-org-a',
      'pay-t2b1-2', 899.00, 'USD', 'tx_forge_2', 'INV-T2B1-2', NULL, NULL, NULL, NULL,
      NOW(), 'monthly', 'enterprise', NULL, NULL, NULL, FALSE, FALSE
    );
    RAISE EXCEPTION 'T3.2b FAILED: Webhook without pending_upgrade_id changed tier while pending upgrade existed';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;

  -- (c) Stale superseded intent ID chk-t2b1-up-1 MUST fail closed (never falls through to renewal)
  PERFORM * FROM public.billing_claim_webhook_event('whk-t2b1-3', 'stripe', 'evt_t2b1_stale_up1', 'payment.succeeded', 't2b1-org-a', repeat('c', 64));
  BEGIN
    PERFORM * FROM public.billing_apply_verified_webhook_outcome_v2(
      'stripe', 'evt_t2b1_stale_up1', 'payment.succeeded', 't2b1-org-a',
      'pay-t2b1-3', 449.00, 'USD', 'tx_stale_3', 'INV-T2B1-3', NULL, NULL, NULL, NULL,
      NOW(), 'monthly', 'growth', NULL, NULL, 'chk-t2b1-up-1', FALSE, FALSE
    );
    RAISE EXCEPTION 'T3.2c FAILED: Superseded pending_upgrade_id was accepted';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;

  -- (d) Cross-tenant intent ID chk-t2b1-orgb-1 sent against Org A MUST fail closed
  PERFORM * FROM public.billing_claim_webhook_event('whk-t2b1-4', 'stripe', 'evt_t2b1_xorg', 'payment.succeeded', 't2b1-org-a', repeat('d', 64));
  BEGIN
    PERFORM * FROM public.billing_apply_verified_webhook_outcome_v2(
      'stripe', 'evt_t2b1_xorg', 'payment.succeeded', 't2b1-org-a',
      'pay-t2b1-4', 899.00, 'USD', 'tx_xorg_4', 'INV-T2B1-4', NULL, NULL, NULL, NULL,
      NOW(), 'monthly', 'enterprise', NULL, NULL, 'chk-t2b1-orgb-1', FALSE, FALSE
    );
    RAISE EXCEPTION 'T3.2d FAILED: Cross-tenant pending_upgrade_id was accepted';
  EXCEPTION
    WHEN no_data_found THEN NULL;
  END;

  -- (e) Provider mismatch (paddle webhook claiming stripe intent chk-t2b1-up-2) MUST fail closed
  PERFORM * FROM public.billing_claim_webhook_event('whk-t2b1-5', 'paddle', 'evt_t2b1_wrong_prov', 'payment.succeeded', 't2b1-org-a', repeat('e', 64));
  BEGIN
    PERFORM * FROM public.billing_apply_verified_webhook_outcome_v2(
      'paddle', 'evt_t2b1_wrong_prov', 'payment.succeeded', 't2b1-org-a',
      'pay-t2b1-5', 899.00, 'USD', 'tx_prov_5', 'INV-T2B1-5', NULL, NULL, NULL, NULL,
      NOW(), 'monthly', 'enterprise', NULL, NULL, 'chk-t2b1-up-2', FALSE, FALSE
    );
    RAISE EXCEPTION 'T3.2e FAILED: Provider mismatch activated intent';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;

  -- (f) Valid matching p_pending_upgrade_id chk-t2b1-up-2 ($899 enterprise) activates upgrade cleanly
  PERFORM * FROM public.billing_claim_webhook_event('whk-t2b1-6', 'stripe', 'evt_t2b1_valid_up2', 'payment.succeeded', 't2b1-org-a', repeat('f', 64));
  SELECT * INTO v_out FROM public.billing_apply_verified_webhook_outcome_v2(
    'stripe', 'evt_t2b1_valid_up2', 'payment.succeeded', 't2b1-org-a',
    'pay-t2b1-6', 899.00, 'USD', 'tx_valid_6', 'INV-T2B1-6', NULL, NULL, NULL, NULL,
    NOW(), 'monthly', 'enterprise', NULL, NULL, 'chk-t2b1-up-2', FALSE, FALSE
  );
  IF NOT v_out.applied OR v_out.effective_plan_tier <> 'enterprise' OR v_out.effective_seat_limit <> 350 THEN
    RAISE EXCEPTION 'T3.2f FAILED: Valid upgrade chk-t2b1-up-2 did not activate enterprise (tier=%, seats=%)', v_out.effective_plan_tier, v_out.effective_seat_limit;
  END IF;

  -- (g) Duplicate settlement of chk-t2b1-up-2 under a DIFFERENT external_event_id returns applied = FALSE idempotently
  PERFORM * FROM public.billing_claim_webhook_event('whk-t2b1-7', 'stripe', 'evt_t2b1_dup_up2', 'payment.succeeded', 't2b1-org-a', repeat('1', 64));
  SELECT * INTO v_out FROM public.billing_apply_verified_webhook_outcome_v2(
    'stripe', 'evt_t2b1_dup_up2', 'payment.succeeded', 't2b1-org-a',
    'pay-t2b1-7', 899.00, 'USD', 'tx_dup_7', 'INV-T2B1-7', NULL, NULL, NULL, NULL,
    NOW(), 'monthly', 'enterprise', NULL, NULL, 'chk-t2b1-up-2', FALSE, FALSE
  );
  IF v_out.applied THEN
    RAISE EXCEPTION 'T3.2g FAILED: Duplicate settlement across distinct external_event_id re-applied side effects';
  END IF;
END $$;

-- 3.3 Check 24h expiry + bounded 1h grace & stale reuse rejection
RESET ROLE;
SET LOCAL ROLE focus_definer;
DO $$
BEGIN
  -- Case A: Payment happened 10m BEFORE expires_at, delivered 30m AFTER expires_at (within 1h grace) -> ALLOWED
  UPDATE public.subscriptions
  SET pending_upgrade = jsonb_build_object(
    'id', 'chk-t2b1-grace-ok',
    'targetPlanTier', 'growth',
    'status', 'pending_payment',
    'expiresAt', to_char((clock_timestamp() - INTERVAL '30 minutes') AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  ),
  plan_tier = 'starter',
  seat_limit = 25
  WHERE id = 't2b1-sub-a';

  INSERT INTO public.billing_checkout_intents (
    id, organization_id, subscription_id, intent_kind, provider,
    target_plan_tier, billing_cycle, requested_seat_limit, additional_seats,
    expected_amount_usd, currency, status, expires_at, requested_by_id, requested_by_name, created_at
  ) VALUES (
    'chk-t2b1-grace-ok', 't2b1-org-a', 't2b1-sub-a', 'plan_upgrade', 'stripe',
    'growth', 'monthly', 100, 0, 449.00, 'USD', 'pending_payment',
    clock_timestamp() - INTERVAL '30 minutes', 't2b1-owner-a', 'Owner A', clock_timestamp() - INTERVAL '24 hours 30 minutes'
  );

  -- Case B on Org B: Payment occurred BEFORE expires_at, delivered 90m AFTER expires_at (beyond 1h grace) -> MUST FAIL
  UPDATE public.subscriptions
  SET pending_upgrade = jsonb_build_object(
    'id', 'chk-t2b1-grace-late',
    'targetPlanTier', 'growth',
    'status', 'pending_payment',
    'expiresAt', to_char((clock_timestamp() - INTERVAL '90 minutes') AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  )
  WHERE id = 't2b1-sub-b';

  UPDATE public.billing_checkout_intents SET status = 'superseded' WHERE id = 'chk-t2b1-orgb-1';
  INSERT INTO public.billing_checkout_intents (
    id, organization_id, subscription_id, intent_kind, provider,
    target_plan_tier, billing_cycle, requested_seat_limit, additional_seats,
    expected_amount_usd, currency, status, expires_at, requested_by_id, requested_by_name, created_at
  ) VALUES (
    'chk-t2b1-grace-late', 't2b1-org-b', 't2b1-sub-b', 'plan_upgrade', 'stripe',
    'growth', 'monthly', 100, 0, 449.00, 'USD', 'pending_payment',
    clock_timestamp() - INTERVAL '90 minutes', 't2b1-owner-b', 'Owner B', clock_timestamp() - INTERVAL '25 hours 30 minutes'
  );

  -- Case C on isolated Org C / Sub C: Payment timestamp is 1 second AFTER expires_at, even though server_now is within 1h grace -> MUST FAIL
  INSERT INTO public.organizations (
    id, name, slug, domain, subscription_plan, subscription_status, seat_limit, monthly_price_estimate
  ) VALUES (
    't2b1-org-c', 'Stage2B1 Tenant C', 't2b1-org-c', 'work', 'FOCUS Starter', 'active', 25, 199.00
  );

  INSERT INTO public.subscriptions (
    id, organization_id, plan_tier, plan_name, status, payment_status, billing_cycle,
    seat_limit, included_seats, additional_purchased_seats, monthly_price_usd, contract_price_usd,
    start_date, end_date, pending_upgrade
  ) VALUES (
    't2b1-sub-c', 't2b1-org-c', 'starter', 'FOCUS Starter', 'active', 'paid', 'monthly',
    25, 25, 0, 199.00, 199.00, NOW() - INTERVAL '15 days', NOW() + INTERVAL '15 days',
    jsonb_build_object(
      'id', 'chk-t2b1-postexp-pay',
      'targetPlanTier', 'starter',
      'status', 'pending_payment',
      'expiresAt', to_char((clock_timestamp() - INTERVAL '20 minutes') AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
    )
  );

  INSERT INTO public.billing_checkout_intents (
    id, organization_id, subscription_id, intent_kind, provider,
    target_plan_tier, billing_cycle, requested_seat_limit, additional_seats,
    expected_amount_usd, currency, status, expires_at, requested_by_id, requested_by_name, created_at
  ) VALUES (
    'chk-t2b1-postexp-pay', 't2b1-org-c', 't2b1-sub-c', 'renewal', 'stripe',
    'starter', 'monthly', 25, 0, 199.00, 'USD', 'pending_payment',
    clock_timestamp() - INTERVAL '20 minutes', 't2b1-owner-c', 'Owner C', clock_timestamp() - INTERVAL '24 hours 20 minutes'
  );
END $$;

RESET ROLE;
SET LOCAL ROLE focus_webhook_runtime;
DO $$
DECLARE
  v_out RECORD;
  v_b_exp TIMESTAMPTZ;
BEGIN
  -- Within 1h grace + valid payment timestamp -> SUCCEEDS
  PERFORM * FROM public.billing_claim_webhook_event('whk-t2b1-8', 'stripe', 'evt_t2b1_grace_ok', 'payment.succeeded', 't2b1-org-a', repeat('2', 64));
  SELECT * INTO v_out FROM public.billing_apply_verified_webhook_outcome_v2(
    'stripe', 'evt_t2b1_grace_ok', 'payment.succeeded', 't2b1-org-a',
    'pay-t2b1-8', 449.00, 'USD', 'tx_grace_8', 'INV-T2B1-8', NULL, NULL, NULL, NULL,
    clock_timestamp() - INTERVAL '40 minutes', 'monthly', 'growth', NULL, NULL, 'chk-t2b1-grace-ok', FALSE, FALSE
  );
  IF NOT v_out.applied OR v_out.effective_plan_tier <> 'growth' THEN
    RAISE EXCEPTION 'T3.3a FAILED: Valid payment within 1h delivery grace was rejected';
  END IF;

  -- Beyond 1h grace -> FAILS CLOSED
  PERFORM * FROM public.billing_claim_webhook_event('whk-t2b1-9', 'stripe', 'evt_t2b1_grace_late', 'payment.succeeded', 't2b1-org-b', repeat('3', 64));
  BEGIN
    PERFORM * FROM public.billing_apply_verified_webhook_outcome_v2(
      'stripe', 'evt_t2b1_grace_late', 'payment.succeeded', 't2b1-org-b',
      'pay-t2b1-9', 449.00, 'USD', 'tx_grace_9', 'INV-T2B1-9', NULL, NULL, NULL, NULL,
      clock_timestamp() - INTERVAL '100 minutes', 'monthly', 'growth', NULL, NULL, 'chk-t2b1-grace-late', FALSE, FALSE
    );
    RAISE EXCEPTION 'T3.3b FAILED: Expired intent past 1h grace was activated';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;

  -- Event occurred 1 second AFTER expires_at even within 1h delivery grace -> FAILS CLOSED
  PERFORM * FROM public.billing_claim_webhook_event('whk-t2b1-10', 'stripe', 'evt_t2b1_postexp_pay', 'payment.succeeded', 't2b1-org-c', repeat('4', 64));
  BEGIN
    PERFORM * FROM public.billing_apply_verified_webhook_outcome_v2(
      'stripe', 'evt_t2b1_postexp_pay', 'payment.succeeded', 't2b1-org-c',
      'pay-t2b1-10', 199.00, 'USD', 'tx_postexp_10', 'INV-T2B1-10', NULL, NULL, NULL, NULL,
      clock_timestamp() - INTERVAL '19 minutes 59 seconds', 'monthly', 'starter', NULL, NULL, 'chk-t2b1-postexp-pay', FALSE, FALSE
    );
    RAISE EXCEPTION 'T3.3c FAILED: Payment timestamp past expires_at succeeded inside 1h grace';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;
END $$;

ROLLBACK;

-- ============================================================================
-- TEST GROUP 4: Platform Owner Privilege Boundary, PII Redaction & Violation RPCs
-- ============================================================================
BEGIN;
RESET ROLE;
SET LOCAL ROLE focus_migrator;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public._db_context_keys WHERE purpose = 'context_mac' AND status = 'active') THEN
    PERFORM public.auth_rotate_context_key(FALSE);
  END IF;
END $$;

RESET ROLE;
SET LOCAL ROLE focus_definer;
DO $$
BEGIN
  INSERT INTO public.organizations (id, name, slug, domain, subscription_plan, subscription_status, seat_limit, monthly_price_estimate)
  VALUES
    ('t2b1-plat-hq', 'Platform Test HQ', 't2b1-plat-hq', 'platform', 'FOCUS Enterprise', 'active', 350, 0),
    ('t2b1-ten-1', 'Privacy Tenant 1', 't2b1-ten-1', 'work', 'FOCUS Starter', 'active', 25, 199.00);

  INSERT INTO public.users (id, organization_id, email, display_name, role, domain, status, password_hash, is_root_super_admin)
  VALUES
    ('t2b1-plat-admin', 't2b1-plat-hq', 'plat-admin@t2b1.test', 'Test Platform Admin', 'platform:platform_admin', 'platform', 'active', 'hash', FALSE),
    ('t2b1-ten1-emp', 't2b1-ten-1', 'emp1@t2b1.test', 'Tenant Emp', 'work:employee', 'work', 'active', 'hash', FALSE);

  INSERT INTO public.entitlement_violations (
    id, organization_id, organization_name, affected_feature, expected_entitlement,
    actual_attempt_or_discrepancy, severity, detection_source, actor_user_id, actor_role, resolution_status
  ) VALUES (
    'viol-t2b1-open-1', 't2b1-ten-1', 'Privacy Tenant 1', 'enterprise_analytics', 'Starter plan lacks enterprise_analytics',
    'Attempted by emp1@t2b1.test', 'violation', 'api_guard', 't2b1-ten1-emp', 'work:employee', 'open'
  );

  PERFORM public._auth_insert_session_internal(
    encode(public.digest(convert_to('raw-session-token-plat-admin-001', 'UTF8'), 'sha256'), 'hex'),
    't2b1-plat-admin', 't2b1-plat-hq', 'platform', 'platform:platform_admin', FALSE, NOW() + INTERVAL '1 day', NOW() + INTERVAL '1 day'
  );
  PERFORM public._auth_insert_session_internal(
    encode(public.digest(convert_to('raw-session-token-ten1-emp-00001', 'UTF8'), 'sha256'), 'hex'),
    't2b1-ten1-emp', 't2b1-ten-1', 'work', 'work:employee', FALSE, NOW() + INTERVAL '1 day', NOW() + INTERVAL '1 day'
  );
END $$;

RESET ROLE;
SET LOCAL ROLE focus_app_runtime;
DO $$
DECLARE
  v_direct_cnt INTEGER;
  v_row RECORD;
  v_resolved RECORD;
BEGIN
  PERFORM * FROM public.auth_init_session_context('raw-session-token-plat-admin-001');

  BEGIN
    INSERT INTO public.additional_seat_purchases (
      id, organization_id, subscription_id, seat_delta, unit_price_usd, total_amount_usd, billing_cycle, payment_status
    ) VALUES ('seat-forged', 't2b1-ten-1', 'sub-missing', 10, 4, 40, 'monthly', 'paid');
    RAISE EXCEPTION 'T4.1a FAILED: Platform Owner inserted additional_seat_purchases directly';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    UPDATE public.entitlement_violations SET resolution_status = 'resolved' WHERE id = 'viol-t2b1-open-1';
    RAISE EXCEPTION 'T4.1b FAILED: Platform Owner updated entitlement_violations directly';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    DELETE FROM public.billing_checkout_intents WHERE id = 'nonexistent';
    RAISE EXCEPTION 'T4.1c FAILED: Platform Owner could DELETE on billing_checkout_intents';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;

  SELECT COUNT(*) INTO v_direct_cnt FROM public.entitlement_violations WHERE id = 'viol-t2b1-open-1';
  IF v_direct_cnt <> 0 THEN
    RAISE EXCEPTION 'T4.1d FAILED: Platform Owner read raw PII row directly from entitlement_violations';
  END IF;

  SELECT * INTO v_row FROM public.platform_list_entitlement_violations(50, 0, 'open') WHERE id = 'viol-t2b1-open-1';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'T4.1e FAILED: platform_list_entitlement_violations omitted open violation';
  END IF;
  IF v_row.actor_user_id <> '[redacted-tenant-member]' OR v_row.actual_attempt_or_discrepancy LIKE '%emp1@t2b1.test%' THEN
    RAISE EXCEPTION 'T4.1f FAILED: PII was NOT redacted in platform_list_entitlement_violations (actor_user_id=%, desc=%)', v_row.actor_user_id, v_row.actual_attempt_or_discrepancy;
  END IF;

  BEGIN
    PERFORM * FROM public.platform_resolve_entitlement_violation('viol-t2b1-open-1', 'ok');
    RAISE EXCEPTION 'T4.1g FAILED: Resolution note < 3 chars accepted';
  EXCEPTION
    WHEN invalid_parameter_value THEN NULL;
  END;

  SELECT * INTO v_resolved FROM public.platform_resolve_entitlement_violation('viol-t2b1-open-1', 'Verified customer upgrade prompt guidance.');
  IF v_resolved.resolution_status <> 'resolved' OR v_resolved.resolved_by_id <> 't2b1-plat-admin' THEN
    RAISE EXCEPTION 'T4.1h FAILED: Violation resolution metadata mismatch';
  END IF;

  BEGIN
    PERFORM * FROM public.platform_resolve_entitlement_violation('viol-t2b1-open-1', 'Duplicate resolution attempt');
    RAISE EXCEPTION 'T4.1i FAILED: Already-resolved violation allowed re-resolution';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM * FROM public.audit_append_authenticated_event(
      'ENTITLEMENT_VIOLATION_RESOLVED', NULL, 'viol-t2b1-open-1', 'Unauthorized direct audit resolution'
    );
    RAISE EXCEPTION 'T4.1k FAILED: focus_app_runtime directly emitted internal_security action ENTITLEMENT_VIOLATION_RESOLVED';
  EXCEPTION
    WHEN insufficient_privilege THEN
      IF SQLERRM NOT LIKE 'ACTION_REQUIRES_INTERNAL_DEFINER_RPC:%' THEN
        RAISE EXCEPTION 'T4.1k FAILED: Expected ACTION_REQUIRES_INTERNAL_DEFINER_RPC, got: %', SQLERRM;
      END IF;
  END;

  PERFORM * FROM (SELECT 1) AS _noop;
END $$;

DO $$
DECLARE
  v_chain RECORD;
BEGIN
  SELECT * INTO v_chain FROM public.audit_verify_chain();
  IF NOT COALESCE(v_chain.valid, FALSE) OR COALESCE(v_chain.total_checked, 0) < 1 THEN
    RAISE EXCEPTION 'T4.1j FAILED: audit_verify_chain() invalid after violation resolution (valid=%, total_checked=%, broken_at_sequence=%)',
      v_chain.valid, v_chain.total_checked, v_chain.broken_at_sequence;
  END IF;
END $$;

ROLLBACK;

-- 4.2 Tenant Employee violation recording + cross-org denial + employee audit_verify_chain() denial
BEGIN;
RESET ROLE;
SET LOCAL ROLE focus_migrator;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public._db_context_keys WHERE purpose = 'context_mac' AND status = 'active') THEN
    PERFORM public.auth_rotate_context_key(FALSE);
  END IF;
END $$;

RESET ROLE;
SET LOCAL ROLE focus_definer;
DO $$
BEGIN
  INSERT INTO public.organizations (id, name, slug, domain, subscription_plan, subscription_status, seat_limit, monthly_price_estimate)
  VALUES
    ('t2b1-ten-2', 'Privacy Tenant 2', 't2b1-ten-2', 'work', 'FOCUS Starter', 'active', 25, 199.00),
    ('t2b1-ten-other', 'Other Tenant', 't2b1-ten-other', 'work', 'FOCUS Starter', 'active', 25, 199.00);

  INSERT INTO public.users (id, organization_id, email, display_name, role, domain, status, password_hash, is_root_super_admin)
  VALUES
    ('t2b1-ten2-emp', 't2b1-ten-2', 'emp2@t2b1.test', 'Emp 2', 'work:employee', 'work', 'active', 'hash', FALSE);

  PERFORM public._auth_insert_session_internal(
    encode(public.digest(convert_to('raw-session-token-ten2-emp-00001', 'UTF8'), 'sha256'), 'hex'),
    't2b1-ten2-emp', 't2b1-ten-2', 'work', 'work:employee', FALSE, NOW() + INTERVAL '1 day', NOW() + INTERVAL '1 day'
  );
END $$;

RESET ROLE;
SET LOCAL ROLE focus_app_runtime;
DO $$
DECLARE
  v_rec RECORD;
BEGIN
  PERFORM * FROM public.auth_init_session_context('raw-session-token-ten2-emp-00001');

  SELECT * INTO v_rec FROM public.entitlement_record_violation(
    't2b1-ten-2', 'csv_json_exports', 'growth_required',
    'Blocked export for emp2@t2b1.test', 'violation', 'api_guard'
  );
  IF v_rec.organization_id <> 't2b1-ten-2' OR v_rec.resolution_status <> 'open' THEN
    RAISE EXCEPTION 'T4.2a FAILED: entitlement_record_violation did not record own-org violation';
  END IF;

  BEGIN
    PERFORM * FROM public.entitlement_record_violation(
      't2b1-ten-other', 'csv_json_exports', 'growth_required',
      'Cross-org attempt', 'violation', 'api_guard'
    );
    RAISE EXCEPTION 'T4.2b FAILED: Tenant member wrote violation to another org';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM * FROM public.platform_list_entitlement_violations(10, 0, NULL);
    RAISE EXCEPTION 'T4.2c FAILED: Tenant member listed platform violations';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM * FROM public.platform_resolve_entitlement_violation(v_rec.violation_id, 'Unauthorized self-resolve');
    RAISE EXCEPTION 'T4.2d FAILED: Tenant member resolved violation';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM * FROM public.audit_append_authenticated_event(
      'ENTITLEMENT_VIOLATION_RECORDED', 't2b1-ten-2', 'viol-forged', 'Unauthorized direct violation audit'
    );
    RAISE EXCEPTION 'T4.2f FAILED: focus_app_runtime directly emitted internal_security action ENTITLEMENT_VIOLATION_RECORDED';
  EXCEPTION
    WHEN insufficient_privilege THEN
      IF SQLERRM NOT LIKE 'ACTION_REQUIRES_INTERNAL_DEFINER_RPC:%' THEN
        RAISE EXCEPTION 'T4.2f FAILED: Expected ACTION_REQUIRES_INTERNAL_DEFINER_RPC, got: %', SQLERRM;
      END IF;
  END;

  -- Preserve employee-session denial on administrative audit_verify_chain()
  BEGIN
    PERFORM * FROM public.audit_verify_chain();
    RAISE EXCEPTION 'T4.2e-NEG FAILED: Tenant employee was permitted to execute audit_verify_chain()';
  EXCEPTION
    WHEN insufficient_privilege THEN
      IF SQLERRM NOT LIKE 'AUDIT_VERIFICATION_FORBIDDEN%' THEN
        RAISE EXCEPTION 'T4.2e-NEG FAILED: Expected AUDIT_VERIFICATION_FORBIDDEN, got: %', SQLERRM;
      END IF;
  END;
END $$;

ROLLBACK;

-- 4.2e Authorized platform-admin audit_verify_chain() after violation recording
-- (Separate transaction because auth_init_session_context() is strictly write-once per xact_id)
BEGIN;
RESET ROLE;
SET LOCAL ROLE focus_migrator;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public._db_context_keys WHERE purpose = 'context_mac' AND status = 'active') THEN
    PERFORM public.auth_rotate_context_key(FALSE);
  END IF;
END $$;

RESET ROLE;
SET LOCAL ROLE focus_definer;
DO $$
BEGIN
  INSERT INTO public.organizations (id, name, slug, domain, subscription_plan, subscription_status, seat_limit, monthly_price_estimate)
  VALUES
    ('t2b1-plat-hq2', 'Platform Test HQ 2', 't2b1-plat-hq2', 'platform', 'FOCUS Enterprise', 'active', 350, 0),
    ('t2b1-ten-2', 'Privacy Tenant 2', 't2b1-ten-2', 'work', 'FOCUS Starter', 'active', 25, 199.00);

  INSERT INTO public.users (id, organization_id, email, display_name, role, domain, status, password_hash, is_root_super_admin)
  VALUES
    ('t2b1-plat-admin2', 't2b1-plat-hq2', 'plat-admin2@t2b1.test', 'Test Platform Admin 2', 'platform:platform_admin', 'platform', 'active', 'hash', FALSE),
    ('t2b1-ten2-emp', 't2b1-ten-2', 'emp2@t2b1.test', 'Emp 2', 'work:employee', 'work', 'active', 'hash', FALSE);

  INSERT INTO public.entitlement_violations (
    id, organization_id, organization_name, affected_feature, expected_entitlement,
    actual_attempt_or_discrepancy, severity, detection_source, actor_user_id, actor_role, resolution_status
  ) VALUES (
    'viol-t2b1-42e', 't2b1-ten-2', 'Privacy Tenant 2', 'csv_json_exports', 'growth_required',
    'Blocked export for [redacted-email]', 'violation', 'api_guard', 't2b1-ten2-emp', 'work:employee', 'open'
  );

  PERFORM public._audit_append_internal(
    NULL,
    't2b1-ten-2',
    'work',
    't2b1-ten2-emp',
    'emp2@t2b1.test',
    'work:employee',
    'ENTITLEMENT_VIOLATION_RECORDED',
    'viol-t2b1-42e',
    'Entitlement violation (csv_json_exports) via api_guard',
    'security',
    jsonb_build_object('affectedFeature', 'csv_json_exports', 'severity', 'violation', 'detectionSource', 'api_guard')
  );

  PERFORM public._auth_insert_session_internal(
    encode(public.digest(convert_to('raw-session-token-plat-admin2-01', 'UTF8'), 'sha256'), 'hex'),
    't2b1-plat-admin2', 't2b1-plat-hq2', 'platform', 'platform:platform_admin', FALSE, NOW() + INTERVAL '1 day', NOW() + INTERVAL '1 day'
  );
END $$;

RESET ROLE;
SET LOCAL ROLE focus_app_runtime;
DO $$
DECLARE
  v_chain RECORD;
BEGIN
  PERFORM * FROM public.auth_init_session_context('raw-session-token-plat-admin2-01');

  SELECT * INTO v_chain FROM public.audit_verify_chain();
  IF NOT COALESCE(v_chain.valid, FALSE) OR COALESCE(v_chain.total_checked, 0) < 1 THEN
    RAISE EXCEPTION 'T4.2e FAILED: audit_verify_chain() invalid after violation recording (valid=%, total_checked=%, broken_at_sequence=%)',
      v_chain.valid, v_chain.total_checked, v_chain.broken_at_sequence;
  END IF;
END $$;

ROLLBACK;

-- ============================================================================
-- TEST GROUP 5: Stage 2B.2 Webhook Duplicate Normal Renewal, Seat Expansion,
--               Timestamp Lower Bound, Payment/Currency/Plan Validation & Legacy Wrapper
-- ============================================================================
BEGIN;
RESET ROLE;
SET LOCAL ROLE focus_migrator;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public._db_context_keys WHERE purpose = 'context_mac' AND status = 'active') THEN
    PERFORM public.auth_rotate_context_key(FALSE);
  END IF;
END $$;

RESET ROLE;
SET LOCAL ROLE focus_definer;
DO $$
BEGIN
  INSERT INTO public.organizations (
    id, name, slug, domain, subscription_plan, subscription_status, seat_limit, monthly_price_estimate
  ) VALUES
    ('t2b2-org-std', 'Std Renewal Org', 't2b2-org-std', 'work', 'FOCUS Starter', 'active', 25, 199.00),
    ('t2b2-org-ent', 'Ent Expansion Org', 't2b2-org-ent', 'work', 'FOCUS Enterprise', 'active', 350, 899.00);

  INSERT INTO public.subscriptions (
    id, organization_id, plan_tier, plan_name, status, payment_status, billing_cycle,
    seat_limit, included_seats, additional_purchased_seats, monthly_price_usd, contract_price_usd,
    start_date, end_date, currency
  ) VALUES
    ('t2b2-sub-std', 't2b2-org-std', 'starter', 'FOCUS Starter', 'active', 'paid', 'monthly', 25, 25, 0, 199.00, 199.00, NOW() - INTERVAL '15 days', NOW() + INTERVAL '15 days', 'USD'),
    ('t2b2-sub-ent', 't2b2-org-ent', 'enterprise', 'FOCUS Enterprise', 'active', 'paid', 'monthly', 350, 350, 0, 899.00, 899.00, NOW() - INTERVAL '15 days', NOW() + INTERVAL '15 days', 'USD');

  INSERT INTO public.users (
    id, organization_id, email, display_name, role, domain, status, password_hash, is_root_super_admin
  ) VALUES
    ('t2b2-owner-std', 't2b2-org-std', 'owner-std@t2b2.test', 'Std Owner', 'work:owner', 'work', 'active', 'hash', FALSE),
    ('t2b2-owner-ent', 't2b2-org-ent', 'owner-ent@t2b2.test', 'Ent Owner', 'work:owner', 'work', 'active', 'hash', FALSE);

  PERFORM public._auth_insert_session_internal(
    encode(public.digest(convert_to('raw-token-t2b2-std-owner-000001', 'UTF8'), 'sha256'), 'hex'),
    't2b2-owner-std', 't2b2-org-std', 'work', 'work:owner', FALSE, NOW() + INTERVAL '1 day', NOW() + INTERVAL '1 day'
  );
  PERFORM public._auth_insert_session_internal(
    encode(public.digest(convert_to('raw-token-t2b2-ent-owner-000001', 'UTF8'), 'sha256'), 'hex'),
    't2b2-owner-ent', 't2b2-org-ent', 'work', 'work:owner', FALSE, NOW() + INTERVAL '1 day', NOW() + INTERVAL '1 day'
  );
END $$;

-- 5A.1 Create pending upgrade checkout intent via authenticated focus_app_runtime (one session init per tx)
RESET ROLE;
SET LOCAL ROLE focus_app_runtime;
DO $$
BEGIN
  PERFORM * FROM public.auth_init_session_context('raw-token-t2b2-std-owner-000001');
  PERFORM * FROM public.billing_create_checkout_intent(
    'chk-t2b2-up-growth', 't2b2-org-std', 'plan_upgrade', 'growth', 'monthly', NULL, 'stripe', 'Growth upgrade intent'
  );
END $$;

-- 5A.2 Seed cancelled & active seat intents cleanly under focus_definer for cross-tenant & seat-pack webhook checks
RESET ROLE;
SET LOCAL ROLE focus_definer;
INSERT INTO public.billing_checkout_intents (
  id, organization_id, subscription_id, intent_kind, provider,
  target_plan_tier, billing_cycle, requested_seat_limit, additional_seats,
  expected_amount_usd, currency, status, expires_at, requested_by_id, requested_by_name
) VALUES (
  'chk-t2b2-seat-cancel', 't2b2-org-ent', 't2b2-sub-ent', 'seat_expansion', 'stripe',
  'enterprise', 'monthly', 360, 10, 40.00, 'USD', 'cancelled', NOW() + INTERVAL '24 hours', 't2b2-owner-ent', 'Ent Owner'
);
INSERT INTO public.additional_seat_purchases (
  id, organization_id, subscription_id, seat_delta, unit_price_usd, total_amount_usd, billing_cycle, payment_status
) VALUES (
  'chk-t2b2-seat-cancel', 't2b2-org-ent', 't2b2-sub-ent', 10, 4.00, 40.00, 'monthly', 'cancelled'
);

-- 5.2 Run webhook matrix as focus_webhook_runtime
RESET ROLE;
SET LOCAL ROLE focus_webhook_runtime;
DO $$
DECLARE
  v_out RECORD;
  v_end_initial TIMESTAMPTZ;
  v_end_after_1 TIMESTAMPTZ;
  v_end_after_dup TIMESTAMPTZ;
  v_end_after_2 TIMESTAMPTZ;
  v_pay_cnt INTEGER;
  v_ctr_cnt INTEGER;
  v_hist_cnt INTEGER;
  v_audit_cnt INTEGER;
  v_intent_created TIMESTAMPTZ;
BEGIN
  -- 5.2a Duplicate normal-renewal provider_transaction_id across TWO DIFFERENT external_event_ids
  -- Capture initial baseline counts via nothing (assert deltas exactly = 1 after 2 events sharing tx_norm_1)
  PERFORM * FROM public.billing_claim_webhook_event('whk-2b2-1', 'stripe', 'evt_t2b2_norm_1', 'subscription.renewed', 't2b2-org-std', repeat('a', 64));
  SELECT * INTO v_out FROM public.billing_apply_verified_webhook_outcome_v2(
    'stripe', 'evt_t2b2_norm_1', 'subscription.renewed', 't2b2-org-std',
    'pay-2b2-norm-1', 199.00, 'USD', 'tx_t2b2_norm_1', 'INV-2B2-1', NULL, NULL, NULL, NULL,
    clock_timestamp(), 'monthly', 'starter', NULL, NULL, NULL, FALSE, FALSE
  );
  IF NOT v_out.applied THEN
    RAISE EXCEPTION 'T5.2a FAILED: First legitimate normal renewal failed to apply';
  END IF;

  -- Second event has DIFFERENT external_event_id ('evt_t2b2_norm_1_dup') and DIFFERENT payment_id,
  -- but SAME provider_transaction_id ('tx_t2b2_norm_1'). Must return applied = FALSE and NOT extend or duplicate!
  PERFORM * FROM public.billing_claim_webhook_event('whk-2b2-2', 'stripe', 'evt_t2b2_norm_1_dup', 'subscription.renewed', 't2b2-org-std', repeat('b', 64));
  SELECT * INTO v_out FROM public.billing_apply_verified_webhook_outcome_v2(
    'stripe', 'evt_t2b2_norm_1_dup', 'subscription.renewed', 't2b2-org-std',
    'pay-2b2-norm-1-dup', 199.00, 'USD', 'tx_t2b2_norm_1', 'INV-2B2-1-DUP', NULL, NULL, NULL, NULL,
    clock_timestamp(), 'monthly', 'starter', NULL, NULL, NULL, FALSE, FALSE
  );
  IF v_out.applied THEN
    RAISE EXCEPTION 'T5.2b FAILED: Duplicate provider_transaction_id across distinct external_event_id returned applied = TRUE';
  END IF;

  -- Cross-tenant replay of tx_t2b2_norm_1 against t2b2-org-ent MUST fail closed with unique_violation (23505)
  PERFORM * FROM public.billing_claim_webhook_event('whk-2b2-xten', 'stripe', 'evt_t2b2_xten_tx', 'subscription.renewed', 't2b2-org-ent', repeat('c', 64));
  BEGIN
    PERFORM * FROM public.billing_apply_verified_webhook_outcome_v2(
      'stripe', 'evt_t2b2_xten_tx', 'subscription.renewed', 't2b2-org-ent',
      'pay-2b2-xten', 899.00, 'USD', 'tx_t2b2_norm_1', 'INV-2B2-XTEN', NULL, NULL, NULL, NULL,
      clock_timestamp(), 'monthly', 'enterprise', NULL, NULL, NULL, FALSE, FALSE
    );
    RAISE EXCEPTION 'T5.2c FAILED: Cross-tenant replay of settled provider_transaction_id succeeded';
  EXCEPTION
    WHEN unique_violation THEN NULL;
  END;

  -- Distinct legitimate renewal payment (tx_t2b2_norm_2) MUST succeed cleanly
  PERFORM * FROM public.billing_claim_webhook_event('whk-2b2-3', 'stripe', 'evt_t2b2_norm_2', 'subscription.renewed', 't2b2-org-std', repeat('d', 64));
  SELECT * INTO v_out FROM public.billing_apply_verified_webhook_outcome_v2(
    'stripe', 'evt_t2b2_norm_2', 'subscription.renewed', 't2b2-org-std',
    'pay-2b2-norm-2', 199.00, 'USD', 'tx_t2b2_norm_2', 'INV-2B2-2', NULL, NULL, NULL, NULL,
    clock_timestamp(), 'monthly', 'starter', NULL, NULL, NULL, FALSE, FALSE
  );
  IF NOT v_out.applied THEN
    RAISE EXCEPTION 'T5.2d FAILED: Distinct legitimate renewal payment tx_t2b2_norm_2 was rejected';
  END IF;

  -- Wrong currency rejected BEFORE settlement
  PERFORM * FROM public.billing_claim_webhook_event('whk-2b2-curr', 'stripe', 'evt_t2b2_wrong_curr', 'subscription.renewed', 't2b2-org-std', repeat('e', 64));
  BEGIN
    PERFORM * FROM public.billing_apply_verified_webhook_outcome_v2(
      'stripe', 'evt_t2b2_wrong_curr', 'subscription.renewed', 't2b2-org-std',
      'pay-2b2-curr', 199.00, 'EUR', 'tx_t2b2_curr', 'INV-2B2-CURR', NULL, NULL, NULL, NULL,
      clock_timestamp(), 'monthly', 'starter', NULL, NULL, NULL, FALSE, FALSE
    );
    RAISE EXCEPTION 'T5.2e FAILED: Wrong currency EUR was accepted for USD subscription';
  EXCEPTION
    WHEN invalid_parameter_value THEN NULL;
  END;

  -- Underpayment rejected BEFORE settlement
  PERFORM * FROM public.billing_claim_webhook_event('whk-2b2-under', 'stripe', 'evt_t2b2_underpay', 'subscription.renewed', 't2b2-org-std', repeat('f', 64));
  BEGIN
    PERFORM * FROM public.billing_apply_verified_webhook_outcome_v2(
      'stripe', 'evt_t2b2_underpay', 'subscription.renewed', 't2b2-org-std',
      'pay-2b2-under', 10.00, 'USD', 'tx_t2b2_under', 'INV-2B2-UNDER', NULL, NULL, NULL, NULL,
      clock_timestamp(), 'monthly', 'starter', NULL, NULL, NULL, FALSE, FALSE
    );
    RAISE EXCEPTION 'T5.2f FAILED: Underpayment $10.00 accepted on $199.00 renewal';
  EXCEPTION
    WHEN invalid_parameter_value THEN NULL;
  END;

  -- Wrong plan tier rejected on pending upgrade intent (intent is growth, webhook claims enterprise)
  PERFORM * FROM public.billing_claim_webhook_event('whk-2b2-wtier', 'stripe', 'evt_t2b2_wrong_tier', 'payment.succeeded', 't2b2-org-std', repeat('1', 64));
  BEGIN
    PERFORM * FROM public.billing_apply_verified_webhook_outcome_v2(
      'stripe', 'evt_t2b2_wrong_tier', 'payment.succeeded', 't2b2-org-std',
      'pay-2b2-wtier', 899.00, 'USD', 'tx_t2b2_wtier', 'INV-2B2-WTIER', NULL, NULL, NULL, NULL,
      clock_timestamp(), 'monthly', 'enterprise', NULL, NULL, 'chk-t2b2-up-growth', FALSE, FALSE
    );
    RAISE EXCEPTION 'T5.2g FAILED: Wrong plan tier enterprise accepted for growth intent';
  EXCEPTION
    WHEN invalid_parameter_value THEN NULL;
  END;

  -- Future webhook event timestamp (> now + 5m) rejected
  PERFORM * FROM public.billing_claim_webhook_event('whk-2b2-fut', 'stripe', 'evt_t2b2_future_ts', 'payment.succeeded', 't2b2-org-std', repeat('2', 64));
  BEGIN
    PERFORM * FROM public.billing_apply_verified_webhook_outcome_v2(
      'stripe', 'evt_t2b2_future_ts', 'payment.succeeded', 't2b2-org-std',
      'pay-2b2-fut', 449.00, 'USD', 'tx_t2b2_fut', 'INV-2B2-FUT', NULL, NULL, NULL, NULL,
      clock_timestamp() + INTERVAL '15 minutes', 'monthly', 'growth', NULL, NULL, 'chk-t2b2-up-growth', FALSE, FALSE
    );
    RAISE EXCEPTION 'T5.2h FAILED: Future webhook timestamp accepted';
  EXCEPTION
    WHEN invalid_parameter_value THEN NULL;
  END;

  -- Pre-creation webhook event timestamp (< intent.created_at - 5m) rejected
  PERFORM * FROM public.billing_claim_webhook_event('whk-2b2-pre', 'stripe', 'evt_t2b2_precreate', 'payment.succeeded', 't2b2-org-std', repeat('3', 64));
  BEGIN
    PERFORM * FROM public.billing_apply_verified_webhook_outcome_v2(
      'stripe', 'evt_t2b2_precreate', 'payment.succeeded', 't2b2-org-std',
      'pay-2b2-pre', 449.00, 'USD', 'tx_t2b2_pre', 'INV-2B2-PRE', NULL, NULL, NULL, NULL,
      clock_timestamp() - INTERVAL '15 minutes', 'monthly', 'growth', NULL, NULL, 'chk-t2b2-up-growth', FALSE, FALSE
    );
    RAISE EXCEPTION 'T5.2i FAILED: Pre-creation webhook timestamp accepted for pending upgrade intent';
  EXCEPTION
    WHEN invalid_parameter_value THEN NULL;
  END;

  -- Legacy 14-arg webhook wrapper works safely for legitimate renewal and NEVER activates pending upgrade
  PERFORM * FROM public.billing_claim_webhook_event('whk-2b2-leg', 'stripe', 'evt_t2b2_legacy_1', 'subscription.renewed', 't2b2-org-std', repeat('4', 64));
  PERFORM * FROM public.billing_apply_verified_webhook_outcome(
    'stripe', 'evt_t2b2_legacy_1', 'subscription.renewed', 't2b2-org-std',
    'pay-2b2-leg-1', 199.00, 'USD', 'tx_t2b2_leg_1', 'INV-2B2-LEG1', NULL, NULL, NULL, NULL,
    clock_timestamp()
  );

  -- Cancelled seat-expansion checkout intent MUST fail closed
  PERFORM * FROM public.billing_claim_webhook_event('whk-2b2-seat-can', 'stripe', 'evt_t2b2_seat_cancel', 'payment.succeeded', 't2b2-org-ent', repeat('5', 64));
  BEGIN
    PERFORM * FROM public.billing_apply_verified_webhook_outcome_v2(
      'stripe', 'evt_t2b2_seat_cancel', 'payment.succeeded', 't2b2-org-ent',
      'pay-2b2-sc', 40.00, 'USD', 'tx_t2b2_sc', 'INV-2B2-SC', NULL, NULL, NULL, NULL,
      clock_timestamp(), NULL, NULL, NULL, 'chk-t2b2-seat-cancel', NULL, FALSE, FALSE
    );
    RAISE EXCEPTION 'T5.2j FAILED: Cancelled seat-expansion intent activated';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;
END $$;

-- Verify exact ledger cardinality on t2b2-org-std (3 legitimate paid transactions: norm_1, norm_2, leg_1; 0 dupes)
-- and verify pending_upgrade stayed pending (legacy wrapper never activated it) and end_date advanced by 3 cycles (90 days), not 4
RESET ROLE;
SET LOCAL ROLE focus_definer;
DO $$
DECLARE
  v_pay_cnt INTEGER;
  v_ctr_cnt INTEGER;
  v_hist_cnt INTEGER;
  v_sub public.subscriptions%ROWTYPE;
BEGIN
  SELECT COUNT(*) INTO v_pay_cnt FROM public.subscription_payments WHERE organization_id = 't2b2-org-std' AND status = 'paid';
  SELECT COUNT(*) INTO v_ctr_cnt FROM public.subscription_contracts WHERE organization_id = 't2b2-org-std';
  SELECT COUNT(*) INTO v_hist_cnt FROM public.subscription_history WHERE organization_id = 't2b2-org-std';
  SELECT * INTO v_sub FROM public.subscriptions WHERE organization_id = 't2b2-org-std';

  IF v_pay_cnt <> 3 OR v_ctr_cnt <> 3 OR v_hist_cnt <> 3 THEN
    RAISE EXCEPTION 'T5.3 FAILED: Duplicate tx mutated payment/contract/history counts (pay=%, ctr=%, hist=%)', v_pay_cnt, v_ctr_cnt, v_hist_cnt;
  END IF;
  IF v_sub.plan_tier <> 'starter' THEN
    RAISE EXCEPTION 'T5.3b FAILED: Legacy wrapper improperly activated pending upgrade (tier=%)', v_sub.plan_tier;
  END IF;
  IF v_sub.end_date > NOW() + INTERVAL '106 days' OR v_sub.end_date < NOW() + INTERVAL '104 days' THEN
    RAISE EXCEPTION 'T5.3c FAILED: Duplicate renewal extended subscription end_date beyond 3 cycles (end_date=%)', v_sub.end_date;
  END IF;
END $$;

ROLLBACK;

-- 5B: Enterprise seat-expansion checkout intent creation + settlement + duplicate settlement across distinct external_event_ids
BEGIN;
RESET ROLE;
SET LOCAL ROLE focus_migrator;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public._db_context_keys WHERE purpose = 'context_mac' AND status = 'active') THEN
    PERFORM public.auth_rotate_context_key(FALSE);
  END IF;
END $$;

RESET ROLE;
SET LOCAL ROLE focus_definer;
DO $$
BEGIN
  INSERT INTO public.organizations (
    id, name, slug, domain, subscription_plan, subscription_status, seat_limit, monthly_price_estimate
  ) VALUES ('t2b2-org-ent2', 'Ent Expansion Org 2', 't2b2-org-ent2', 'work', 'FOCUS Enterprise', 'active', 350, 899.00);

  INSERT INTO public.subscriptions (
    id, organization_id, plan_tier, plan_name, status, payment_status, billing_cycle,
    seat_limit, included_seats, additional_purchased_seats, monthly_price_usd, contract_price_usd,
    start_date, end_date, currency
  ) VALUES ('t2b2-sub-ent2', 't2b2-org-ent2', 'enterprise', 'FOCUS Enterprise', 'active', 'paid', 'monthly', 350, 350, 0, 899.00, 899.00, NOW() - INTERVAL '15 days', NOW() + INTERVAL '15 days', 'USD');

  INSERT INTO public.users (
    id, organization_id, email, display_name, role, domain, status, password_hash, is_root_super_admin
  ) VALUES ('t2b2-owner-ent2', 't2b2-org-ent2', 'owner-ent2@t2b2.test', 'Ent Owner 2', 'work:owner', 'work', 'active', 'hash', FALSE);

  PERFORM public._auth_insert_session_internal(
    encode(public.digest(convert_to('raw-token-t2b2-ent2-owner-00001', 'UTF8'), 'sha256'), 'hex'),
    't2b2-owner-ent2', 't2b2-org-ent2', 'work', 'work:owner', FALSE, NOW() + INTERVAL '1 day', NOW() + INTERVAL '1 day'
  );
END $$;

RESET ROLE;
SET LOCAL ROLE focus_app_runtime;
DO $$
DECLARE
  v_seat_res RECORD;
BEGIN
  PERFORM * FROM public.auth_init_session_context('raw-token-t2b2-ent2-owner-00001');
  SELECT * INTO v_seat_res FROM public.billing_create_checkout_intent(
    'chk-t2b2-seat-1', 't2b2-org-ent2', 'seat_expansion', NULL, NULL, 25, 'stripe', '+25 Enterprise seats'
  );
  IF v_seat_res.expected_amount_usd <> 100.00 OR v_seat_res.target_seat_limit <> 375 THEN
    RAISE EXCEPTION 'T5.1a FAILED: Unexpected seat_expansion quote (amount=%, seats=%)', v_seat_res.expected_amount_usd, v_seat_res.target_seat_limit;
  END IF;
END $$;

RESET ROLE;
SET LOCAL ROLE focus_webhook_runtime;
DO $$
DECLARE
  v_out RECORD;
BEGIN
  PERFORM * FROM public.billing_claim_webhook_event('whk-2b2-seat-ok', 'stripe', 'evt_t2b2_seat_ok', 'payment.succeeded', 't2b2-org-ent2', repeat('6', 64));
  SELECT * INTO v_out FROM public.billing_apply_verified_webhook_outcome_v2(
    'stripe', 'evt_t2b2_seat_ok', 'payment.succeeded', 't2b2-org-ent2',
    'pay-2b2-seat-1', 100.00, 'USD', 'tx_t2b2_seat_1', 'INV-2B2-SEAT1', NULL, NULL, NULL, NULL,
    clock_timestamp(), NULL, NULL, NULL, 'chk-t2b2-seat-1', NULL, FALSE, FALSE
  );
  IF NOT v_out.applied OR v_out.effective_seat_limit <> 375 THEN
    RAISE EXCEPTION 'T5.2k FAILED: Valid seat expansion did not add +25 seats (got %)', v_out.effective_seat_limit;
  END IF;

  -- Duplicate seat settlement with DIFFERENT external_event_id & SAME provider_transaction_id -> applied = FALSE, seats stay 375
  PERFORM * FROM public.billing_claim_webhook_event('whk-2b2-seat-dup1', 'stripe', 'evt_t2b2_seat_dup1', 'payment.succeeded', 't2b2-org-ent2', repeat('7', 64));
  SELECT * INTO v_out FROM public.billing_apply_verified_webhook_outcome_v2(
    'stripe', 'evt_t2b2_seat_dup1', 'payment.succeeded', 't2b2-org-ent2',
    'pay-2b2-seat-dup1', 100.00, 'USD', 'tx_t2b2_seat_1', 'INV-2B2-SEAT-DUP1', NULL, NULL, NULL, NULL,
    clock_timestamp(), NULL, NULL, NULL, 'chk-t2b2-seat-1', NULL, FALSE, FALSE
  );
  IF v_out.applied OR v_out.effective_seat_limit <> 375 THEN
    RAISE EXCEPTION 'T5.2l FAILED: Duplicate seat expansion settlement modified seats or returned applied=TRUE (seats=%)', v_out.effective_seat_limit;
  END IF;

  -- Replaying seat-pack tx_t2b2_seat_1 as a normal renewal -> applied = FALSE, zero mutation
  PERFORM * FROM public.billing_claim_webhook_event('whk-2b2-seat-replay', 'stripe', 'evt_t2b2_seat_replay', 'subscription.renewed', 't2b2-org-ent2', repeat('8', 64));
  SELECT * INTO v_out FROM public.billing_apply_verified_webhook_outcome_v2(
    'stripe', 'evt_t2b2_seat_replay', 'subscription.renewed', 't2b2-org-ent2',
    'pay-2b2-seat-replay', 100.00, 'USD', 'tx_t2b2_seat_1', 'INV-2B2-SEAT-RPL', NULL, NULL, NULL, NULL,
    clock_timestamp(), 'monthly', 'enterprise', NULL, NULL, NULL, FALSE, FALSE
  );
  IF v_out.applied THEN
    RAISE EXCEPTION 'T5.2m FAILED: Settled seat-pack tx_id replayed as normal renewal returned applied=TRUE';
  END IF;
END $$;

ROLLBACK;

-- ============================================================================
-- TEST GROUP 6: Migration 011 Commercial Privilege Lockdown, Suspended Admin,
--               Spoofed GUCs, Cross-Tenant Isolation & Narrow Audited RPCs
-- ============================================================================
BEGIN;
RESET ROLE;
SET LOCAL ROLE focus_migrator;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public._db_context_keys WHERE purpose = 'context_mac' AND status = 'active') THEN
    PERFORM public.auth_rotate_context_key(FALSE);
  END IF;
END $$;

RESET ROLE;
SET LOCAL ROLE focus_definer;
DO $$
BEGIN
  INSERT INTO public.organizations (
    id, name, slug, domain, subscription_plan, subscription_status, seat_limit, monthly_price_estimate
  ) VALUES
    ('t2b2-plat-hq', 'Stage2B2 Platform HQ', 't2b2-plat-hq', 'platform', 'FOCUS Enterprise', 'active', 350, 0),
    ('t2b2-ten-a', 'Stage2B2 Tenant A', 't2b2-ten-a', 'work', 'FOCUS Growth', 'active', 100, 449.00),
    ('t2b2-ten-b', 'Stage2B2 Tenant B', 't2b2-ten-b', 'work', 'FOCUS Starter', 'active', 25, 199.00);

  INSERT INTO public.subscriptions (
    id, organization_id, plan_tier, plan_name, status, payment_status, billing_cycle,
    seat_limit, included_seats, additional_purchased_seats, monthly_price_usd, contract_price_usd,
    start_date, end_date
  ) VALUES
    ('t2b2-sub-a', 't2b2-ten-a', 'growth', 'FOCUS Growth', 'active', 'paid', 'monthly', 100, 100, 0, 449.00, 449.00, NOW() - INTERVAL '10 days', NOW() + INTERVAL '20 days'),
    ('t2b2-sub-b', 't2b2-ten-b', 'starter', 'FOCUS Starter', 'active', 'paid', 'monthly', 25, 25, 0, 199.00, 199.00, NOW() - INTERVAL '10 days', NOW() + INTERVAL '20 days');

  INSERT INTO public.subscription_contracts (
    id, subscription_id, organization_id, version, plan_name, billing_cycle,
    price_monthly_usd, contract_total_usd, seat_limit, start_date, end_date,
    status, created_by_id, created_by_name
  ) VALUES
    ('t2b2-ctr-a', 't2b2-sub-a', 't2b2-ten-a', 1, 'FOCUS Growth', 'monthly', 449.00, 449.00, 100, NOW() - INTERVAL '10 days', NOW() + INTERVAL '20 days', 'active', 'system', 'System'),
    ('t2b2-ctr-b', 't2b2-sub-b', 't2b2-ten-b', 1, 'FOCUS Starter', 'monthly', 199.00, 199.00, 25, NOW() - INTERVAL '10 days', NOW() + INTERVAL '20 days', 'active', 'system', 'System');

  INSERT INTO public.subscription_payments (
    id, subscription_id, organization_id, amount_usd, currency, status, payment_method, invoice_number
  ) VALUES
    ('t2b2-pay-b', 't2b2-sub-b', 't2b2-ten-b', 199.00, 'USD', 'paid', 'card', 'INV-2B2-B-001');

  INSERT INTO public.subscription_history (
    id, subscription_id, organization_id, organization_name, action, actor_id, actor_name, actor_role, reason
  ) VALUES
    ('t2b2-hist-b', 't2b2-sub-b', 't2b2-ten-b', 'Stage2B2 Tenant B', 'activated', 'system', 'System', 'platform:platform_admin', 'Seed');

  INSERT INTO public.temporary_entitlement_grants (
    id, organization_id, organization_name, feature_key, reason, granted_by_id, granted_by_name, expires_at, status
  ) VALUES
    ('t2b2-tgr-b', 't2b2-ten-b', 'Stage2B2 Tenant B', 'csv_json_exports', 'Seed grant B', 't2b2-plat-active', 'Active Admin', NOW() + INTERVAL '7 days', 'active');

  INSERT INTO public.users (
    id, organization_id, email, display_name, role, domain, status, password_hash, is_root_super_admin
  ) VALUES
    ('t2b2-plat-active', 't2b2-plat-hq', 'plat-active@t2b2.test', 'Active Admin', 'platform:platform_admin', 'platform', 'active', 'hash', FALSE),
    ('t2b2-plat-susp', 't2b2-plat-hq', 'plat-susp@t2b2.test', 'Suspended Admin', 'platform:platform_admin', 'platform', 'suspended', 'hash', FALSE),
    ('t2b2-owner-a', 't2b2-ten-a', 'owner-a@t2b2.test', 'Owner A', 'work:owner', 'work', 'active', 'hash', FALSE),
    ('t2b2-owner-b', 't2b2-ten-b', 'owner-b@t2b2.test', 'Owner B', 'work:owner', 'work', 'active', 'hash', FALSE);

  PERFORM public._auth_insert_session_internal(
    encode(public.digest(convert_to('raw-token-2b2-plat-active-0001', 'UTF8'), 'sha256'), 'hex'),
    't2b2-plat-active', 't2b2-plat-hq', 'platform', 'platform:platform_admin', FALSE, NOW() + INTERVAL '1 day', NOW() + INTERVAL '1 day'
  );
  -- Inject claimable session for suspended admin to prove DB RPCs still verify public.users.status = 'active'
  PERFORM public._auth_insert_session_internal(
    encode(public.digest(convert_to('raw-token-2b2-plat-susp-000001', 'UTF8'), 'sha256'), 'hex'),
    't2b2-plat-susp', 't2b2-plat-hq', 'platform', 'platform:platform_admin', FALSE, NOW() + INTERVAL '1 day', NOW() + INTERVAL '1 day'
  );
  PERFORM public._auth_insert_session_internal(
    encode(public.digest(convert_to('raw-token-2b2-owner-a-00000001', 'UTF8'), 'sha256'), 'hex'),
    't2b2-owner-a', 't2b2-ten-a', 'work', 'work:owner', FALSE, NOW() + INTERVAL '1 day', NOW() + INTERVAL '1 day'
  );
END $$;

-- 6.1 Spoofed role GUC WITHOUT verified _db_tx_context_claims MUST fail closed
RESET ROLE;
SET LOCAL ROLE focus_app_runtime;
DO $$
DECLARE
  v_cnt INTEGER;
BEGIN
  PERFORM set_config('app.current_role', 'platform:platform_admin', TRUE);
  SET LOCAL app.current_org_id = 't2b2-ten-b';
  SET LOCAL app.current_user_id = 't2b2-plat-active';

  IF public.app_is_platform_owner() OR public.app_current_org_id() IS NOT NULL THEN
    RAISE EXCEPTION 'T6.1a FAILED: Unverified GUC spoofed app_is_platform_owner / app_current_org_id';
  END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.organizations WHERE id = 't2b2-ten-b';
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'T6.1b FAILED: Unverified GUC bypassed RLS on organizations';
  END IF;

  BEGIN
    PERFORM * FROM public.platform_grant_temporary_entitlement(
      't2b2-ten-a', 'enterprise_analytics', NULL, NOW() + INTERVAL '5 days', 'Spoofed GUC attempt'
    );
    RAISE EXCEPTION 'T6.1c FAILED: Spoofed GUC executed platform_grant_temporary_entitlement';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM * FROM public.org_update_operational_settings('t2b2-ten-b', '{"name":"Hijacked"}'::jsonb);
    RAISE EXCEPTION 'T6.1d FAILED: Spoofed GUC executed org_update_operational_settings';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;
END $$;

-- 6.2 Authenticated Tenant A owner:
--     - Direct DML denied on ALL 7 commercial tables
--     - Cross-tenant SELECT returns 0 rows on Tenant B across all tables
--     - Tenant self-grant & platform RPCs denied
--     - Operational org settings RPC allows operational fields & rejects commercial fields
--     - Narrow billing RPCs (downgrade schedule/cancel & auto-renew) succeed cleanly
RESET ROLE;
SET LOCAL ROLE focus_app_runtime;
DO $$
DECLARE
  v_cnt INTEGER;
  v_org_out RECORD;
  v_sched RECORD;
  v_cancel RECORD;
  v_ar RECORD;
BEGIN
  PERFORM * FROM public.auth_init_session_context('raw-token-2b2-owner-a-00000001');

  -- Direct DML denial across ALL 7 commercial tables
  BEGIN
    UPDATE public.subscriptions SET seat_limit = 9999 WHERE id = 't2b2-sub-a';
    RAISE EXCEPTION 'T6.2a FAILED: Tenant updated subscriptions directly';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  BEGIN
    UPDATE public.organizations SET seat_limit = 9999 WHERE id = 't2b2-ten-a';
    RAISE EXCEPTION 'T6.2b FAILED: Tenant updated organizations directly';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  BEGIN
    INSERT INTO public.subscription_payments (id, subscription_id, organization_id, amount_usd, currency, status, payment_method)
    VALUES ('pay-forge', 't2b2-sub-a', 't2b2-ten-a', 1.00, 'USD', 'paid', 'card');
    RAISE EXCEPTION 'T6.2c FAILED: Tenant inserted subscription_payments directly';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  BEGIN
    INSERT INTO public.subscription_contracts (id, subscription_id, organization_id, version, plan_name, billing_cycle, price_monthly_usd, contract_total_usd, seat_limit, start_date, end_date, status, created_by_id, created_by_name)
    VALUES ('ctr-forge', 't2b2-sub-a', 't2b2-ten-a', 99, 'X', 'monthly', 0, 0, 5000, NOW(), NOW() + INTERVAL '30 days', 'active', 'u', 'u');
    RAISE EXCEPTION 'T6.2d FAILED: Tenant inserted subscription_contracts directly';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  BEGIN
    DELETE FROM public.subscription_history WHERE organization_id = 't2b2-ten-a';
    RAISE EXCEPTION 'T6.2e FAILED: Tenant deleted subscription_history directly';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  BEGIN
    UPDATE public.platform_plans SET monthly_price_usd = 0 WHERE tier = 'starter';
    RAISE EXCEPTION 'T6.2f FAILED: Tenant updated platform_plans directly';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  BEGIN
    INSERT INTO public.temporary_entitlement_grants (id, organization_id, organization_name, feature_key, reason, granted_by_id, granted_by_name, expires_at, status)
    VALUES ('tgr-forge', 't2b2-ten-a', 'A', 'enterprise_analytics', 'self-grant', 't2b2-owner-a', 'Owner A', NOW() + INTERVAL '30 days', 'active');
    RAISE EXCEPTION 'T6.2g FAILED: Tenant inserted temporary_entitlement_grants directly';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  -- Cross-tenant SELECT denial across Tenant B rows
  SELECT
    (SELECT COUNT(*) FROM public.organizations WHERE id = 't2b2-ten-b')
    + (SELECT COUNT(*) FROM public.subscriptions WHERE organization_id = 't2b2-ten-b')
    + (SELECT COUNT(*) FROM public.subscription_payments WHERE organization_id = 't2b2-ten-b')
    + (SELECT COUNT(*) FROM public.subscription_contracts WHERE organization_id = 't2b2-ten-b')
    + (SELECT COUNT(*) FROM public.subscription_history WHERE organization_id = 't2b2-ten-b')
    + (SELECT COUNT(*) FROM public.temporary_entitlement_grants WHERE organization_id = 't2b2-ten-b')
    + (SELECT COUNT(*) FROM public.users WHERE organization_id = 't2b2-ten-b')
  INTO v_cnt;

  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'T6.2h FAILED: Cross-tenant SELECT leaked % Tenant B row(s)', v_cnt;
  END IF;

  -- Tenant cannot call platform grant/revoke/lifecycle RPCs
  BEGIN
    PERFORM * FROM public.platform_grant_temporary_entitlement('t2b2-ten-a', 'enterprise_analytics', NULL, NOW() + INTERVAL '5 days', 'Self grant via RPC');
    RAISE EXCEPTION 'T6.2i FAILED: Tenant called platform_grant_temporary_entitlement';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  BEGIN
    PERFORM * FROM public.platform_revoke_temporary_entitlement('t2b2-tgr-b', 'Cross tenant revoke');
    RAISE EXCEPTION 'T6.2j FAILED: Tenant called platform_revoke_temporary_entitlement';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  BEGIN
    PERFORM * FROM public.platform_update_subscription_lifecycle('t2b2-ten-a', 'activate', 'Self activate');
    RAISE EXCEPTION 'T6.2k FAILED: Tenant called platform_update_subscription_lifecycle';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  -- Operational org settings RPC rejects commercial fields & permits operational fields
  BEGIN
    PERFORM * FROM public.org_update_operational_settings('t2b2-ten-a', '{"seatLimit": 9999}'::jsonb);
    RAISE EXCEPTION 'T6.2l FAILED: org_update_operational_settings allowed commercial seatLimit patch';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  BEGIN
    PERFORM * FROM public.org_update_operational_settings('t2b2-ten-a', '{"accessBlocked": false, "subscriptionStatus": "active"}'::jsonb);
    RAISE EXCEPTION 'T6.2m FAILED: org_update_operational_settings allowed commercial status patch';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  SELECT * INTO v_org_out FROM public.org_update_operational_settings(
    't2b2-ten-a',
    '{"name": "Stage2B2 Tenant A Updated", "timezone": "UTC", "currency": "USD"}'::jsonb
  );
  IF v_org_out.name <> 'Stage2B2 Tenant A Updated' OR v_org_out.timezone <> 'UTC' THEN
    RAISE EXCEPTION 'T6.2n FAILED: Valid operational settings update failed';
  END IF;

  -- Narrow billing RPCs for owner: schedule downgrade -> cancel scheduled downgrade -> toggle auto-renew
  SELECT * INTO v_sched FROM public.billing_schedule_plan_downgrade('t2b2-ten-a', 'starter', 'monthly', 25, 'Downsizing next cycle');
  IF (v_sched.scheduled_plan_change->>'targetPlanTier') <> 'starter' THEN
    RAISE EXCEPTION 'T6.2o FAILED: billing_schedule_plan_downgrade did not record starter downgrade';
  END IF;

  SELECT * INTO v_cancel FROM public.billing_cancel_scheduled_plan_change('t2b2-ten-a', 'Staying on Growth');
  IF v_cancel.cancelled_target_tier <> 'starter' THEN
    RAISE EXCEPTION 'T6.2p FAILED: billing_cancel_scheduled_plan_change did not clear downgrade';
  END IF;

  SELECT * INTO v_ar FROM public.billing_set_auto_renew('t2b2-ten-a', FALSE, 'Pause auto-renew');
  IF v_ar.auto_renew <> FALSE OR v_ar.manual_renewal_required <> TRUE THEN
    RAISE EXCEPTION 'T6.2q FAILED: billing_set_auto_renew did not disable auto_renew';
  END IF;
END $$;

ROLLBACK;

-- 6.3a Pre-suspended Platform Administrator MUST fail at auth_init_session_context & RPC layer
BEGIN;
RESET ROLE;
SET LOCAL ROLE focus_definer;
DO $$
BEGIN
  INSERT INTO public.organizations (id, name, slug, domain, subscription_plan, subscription_status, seat_limit, monthly_price_estimate)
  VALUES
    ('t2b2-plat-hq3a', 'Platform HQ 3a', 't2b2-plat-hq3a', 'platform', 'FOCUS Enterprise', 'active', 350, 0),
    ('t2b2-ten-3a', 'Tenant 3a', 't2b2-ten-3a', 'work', 'FOCUS Growth', 'active', 100, 449.00);
  INSERT INTO public.subscriptions (id, organization_id, plan_tier, plan_name, status, payment_status, billing_cycle, seat_limit, included_seats, additional_purchased_seats, monthly_price_usd, contract_price_usd, start_date, end_date)
  VALUES ('t2b2-sub-3a', 't2b2-ten-3a', 'growth', 'FOCUS Growth', 'active', 'paid', 'monthly', 100, 100, 0, 449.00, 449.00, NOW() - INTERVAL '10 days', NOW() + INTERVAL '20 days');
  INSERT INTO public.users (id, organization_id, email, display_name, role, domain, status, password_hash, is_root_super_admin)
  VALUES ('t2b2-plat-susp3a', 't2b2-plat-hq3a', 'plat-susp3a@t2b2.test', 'Suspended Admin 3a', 'platform:platform_admin', 'platform', 'suspended', 'hash', FALSE);
  PERFORM public._auth_insert_session_internal(
    encode(public.digest(convert_to('raw-token-2b2-plat-susp3a-001', 'UTF8'), 'sha256'), 'hex'),
    't2b2-plat-susp3a', 't2b2-plat-hq3a', 'platform', 'platform:platform_admin', FALSE, NOW() + INTERVAL '1 day', NOW() + INTERVAL '1 day'
  );
END $$;

RESET ROLE;
SET LOCAL ROLE focus_app_runtime;
DO $$
BEGIN
  BEGIN
    PERFORM * FROM public.auth_init_session_context('raw-token-2b2-plat-susp3a-001');
    RAISE EXCEPTION 'T6.3a-0 FAILED: Suspended platform admin obtained session context';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM * FROM public.platform_grant_temporary_entitlement('t2b2-ten-3a', 'enterprise_analytics', NULL, NOW() + INTERVAL '5 days', 'Suspended admin probe');
    RAISE EXCEPTION 'T6.3a-1 FAILED: Unauthenticated/suspended platform admin issued temporary entitlement';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

ROLLBACK;

-- 6.3b TOCTOU: Platform Administrator suspended AFTER auth_init_session_context MUST STILL fail closed across ALL Platform RPCs
BEGIN;
RESET ROLE;
SET LOCAL ROLE focus_migrator;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public._db_context_keys WHERE purpose = 'context_mac' AND status = 'active') THEN
    PERFORM public.auth_rotate_context_key(FALSE);
  END IF;
END $$;

RESET ROLE;
SET LOCAL ROLE focus_definer;
DO $$
BEGIN
  INSERT INTO public.organizations (id, name, slug, domain, subscription_plan, subscription_status, seat_limit, monthly_price_estimate)
  VALUES
    ('t2b2-plat-hq3b', 'Platform HQ 3b', 't2b2-plat-hq3b', 'platform', 'FOCUS Enterprise', 'active', 350, 0),
    ('t2b2-ten-3b', 'Tenant 3b', 't2b2-ten-3b', 'work', 'FOCUS Growth', 'active', 100, 449.00);
  INSERT INTO public.subscriptions (id, organization_id, plan_tier, plan_name, status, payment_status, billing_cycle, seat_limit, included_seats, additional_purchased_seats, monthly_price_usd, contract_price_usd, start_date, end_date)
  VALUES ('t2b2-sub-3b', 't2b2-ten-3b', 'growth', 'FOCUS Growth', 'active', 'paid', 'monthly', 100, 100, 0, 449.00, 449.00, NOW() - INTERVAL '10 days', NOW() + INTERVAL '20 days');
  INSERT INTO public.users (id, organization_id, email, display_name, role, domain, status, password_hash, is_root_super_admin)
  VALUES ('t2b2-plat-susp3b', 't2b2-plat-hq3b', 'plat-susp3b@t2b2.test', 'Suspended Admin 3b', 'platform:platform_admin', 'platform', 'active', 'hash', FALSE);
  PERFORM public._auth_insert_session_internal(
    encode(public.digest(convert_to('raw-token-2b2-plat-susp3b-001', 'UTF8'), 'sha256'), 'hex'),
    't2b2-plat-susp3b', 't2b2-plat-hq3b', 'platform', 'platform:platform_admin', FALSE, NOW() + INTERVAL '1 day', NOW() + INTERVAL '1 day'
  );
END $$;

RESET ROLE;
SET LOCAL ROLE focus_app_runtime;
SELECT * FROM public.auth_init_session_context('raw-token-2b2-plat-susp3b-001');

RESET ROLE;
SET LOCAL ROLE focus_definer;
UPDATE public.users SET status = 'suspended' WHERE id = 't2b2-plat-susp3b';

RESET ROLE;
SET LOCAL ROLE focus_app_runtime;
DO $$
BEGIN
  BEGIN
    PERFORM * FROM public.platform_grant_temporary_entitlement('t2b2-ten-3b', 'enterprise_analytics', NULL, NOW() + INTERVAL '5 days', 'Suspended admin probe');
    RAISE EXCEPTION 'T6.3b-1 FAILED: Mid-session suspended platform admin issued temporary entitlement';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  BEGIN
    PERFORM * FROM public.platform_update_subscription_lifecycle('t2b2-ten-3b', 'suspend', 'Suspended admin probe');
    RAISE EXCEPTION 'T6.3b-2 FAILED: Mid-session suspended platform admin suspended org';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  BEGIN
    PERFORM * FROM public.platform_upsert_plan('starter', 'Hacked', 1.00);
    RAISE EXCEPTION 'T6.3b-3 FAILED: Mid-session suspended platform admin updated plan';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

ROLLBACK;

-- 6.4 Active Platform Administrator positive & negative checks + direct DML denial (clean transaction)
BEGIN;
RESET ROLE;
SET LOCAL ROLE focus_migrator;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public._db_context_keys WHERE purpose = 'context_mac' AND status = 'active') THEN
    PERFORM public.auth_rotate_context_key(FALSE);
  END IF;
END $$;

RESET ROLE;
SET LOCAL ROLE focus_definer;
DO $$
BEGIN
  INSERT INTO public.organizations (id, name, slug, domain, subscription_plan, subscription_status, seat_limit, monthly_price_estimate)
  VALUES
    ('t2b2-plat-hq4', 'Stage2B2 Platform HQ 4', 't2b2-plat-hq4', 'platform', 'FOCUS Enterprise', 'active', 350, 0),
    ('t2b2-ten-a', 'Stage2B2 Tenant A', 't2b2-ten-a', 'work', 'FOCUS Growth', 'active', 100, 449.00);

  INSERT INTO public.subscriptions (id, organization_id, plan_tier, plan_name, status, payment_status, billing_cycle, seat_limit, included_seats, additional_purchased_seats, monthly_price_usd, contract_price_usd, start_date, end_date)
  VALUES ('t2b2-sub-a', 't2b2-ten-a', 'growth', 'FOCUS Growth', 'active', 'paid', 'monthly', 100, 100, 0, 449.00, 449.00, NOW() - INTERVAL '10 days', NOW() + INTERVAL '20 days');

  INSERT INTO public.users (id, organization_id, email, display_name, role, domain, status, password_hash, is_root_super_admin)
  VALUES ('t2b2-plat-active', 't2b2-plat-hq4', 'plat-active@t2b2.test', 'Active Admin', 'platform:platform_admin', 'platform', 'active', 'hash', FALSE);

  PERFORM public._auth_insert_session_internal(
    encode(public.digest(convert_to('raw-token-2b2-plat-active-0001', 'UTF8'), 'sha256'), 'hex'),
    't2b2-plat-active', 't2b2-plat-hq4', 'platform', 'platform:platform_admin', FALSE, NOW() + INTERVAL '1 day', NOW() + INTERVAL '1 day'
  );
END $$;

RESET ROLE;
SET LOCAL ROLE focus_app_runtime;
DO $$
DECLARE
  v_grant RECORD;
  v_rev RECORD;
  v_life RECORD;
  v_man RECORD;
  v_plan RECORD;
  v_chain RECORD;
BEGIN
  PERFORM * FROM public.auth_init_session_context('raw-token-2b2-plat-active-0001');

  -- Direct DML on commercial tables denied even for active Platform Owner
  BEGIN
    UPDATE public.subscriptions SET status = 'suspended' WHERE id = 't2b2-sub-a';
    RAISE EXCEPTION 'T6.4a FAILED: Active Platform Owner updated subscriptions directly';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  BEGIN
    INSERT INTO public.temporary_entitlement_grants (id, organization_id, organization_name, feature_key, reason, granted_by_id, granted_by_name, expires_at, status)
    VALUES ('tgr-direct', 't2b2-ten-a', 'A', 'enterprise_analytics', 'Direct', 't2b2-plat-active', 'A', NOW() + INTERVAL '5 days', 'active');
    RAISE EXCEPTION 'T6.4b FAILED: Active Platform Owner inserted temporary_entitlement_grants directly';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  -- Platform Owner privacy wall: cannot call tenant operational settings RPC
  BEGIN
    PERFORM * FROM public.org_update_operational_settings('t2b2-ten-a', '{"name":"Platform Override"}'::jsonb);
    RAISE EXCEPTION 'T6.4c FAILED: Platform Owner called tenant org_update_operational_settings';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  -- Temporary grant requires non-empty reason & future expiry
  BEGIN
    PERFORM * FROM public.platform_grant_temporary_entitlement('t2b2-ten-a', 'enterprise_analytics', NULL, NOW() + INTERVAL '5 days', '  ');
    RAISE EXCEPTION 'T6.4d FAILED: Blank reason accepted in platform_grant_temporary_entitlement';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;

  SELECT * INTO v_grant FROM public.platform_grant_temporary_entitlement(
    't2b2-ten-a', 'enterprise_analytics', 15, NOW() + INTERVAL '14 days', 'Enterprise trial preview for Q4 evaluation'
  );
  IF v_grant.status <> 'active' OR v_grant.extra_seats <> 15 THEN
    RAISE EXCEPTION 'T6.4e FAILED: platform_grant_temporary_entitlement failed';
  END IF;

  SELECT * INTO v_rev FROM public.platform_revoke_temporary_entitlement(v_grant.grant_id, 'Evaluation window concluded early');
  IF v_rev.status <> 'revoked' OR v_rev.revoked_by_id <> 't2b2-plat-active' THEN
    RAISE EXCEPTION 'T6.4f FAILED: platform_revoke_temporary_entitlement failed';
  END IF;

  -- Platform plan upsert succeeds cleanly with valid pricing and rejects bogus feature keys
  SELECT * INTO v_plan FROM public.platform_upsert_plan('growth', 'FOCUS Growth', 469.00, 5065.00);
  IF v_plan.monthly_price_usd <> 469.00 THEN
    RAISE EXCEPTION 'T6.4g FAILED: platform_upsert_plan did not update monthly price';
  END IF;

  BEGIN
    PERFORM * FROM public.platform_upsert_plan('starter', NULL, NULL, NULL, NULL, NULL, FALSE, NULL, NULL, '["bogus_feature"]'::jsonb);
    RAISE EXCEPTION 'T6.4h FAILED: platform_upsert_plan accepted bogus feature key';
  EXCEPTION WHEN check_violation THEN NULL; END;

  -- Platform lifecycle & manual payment RPCs
  SELECT * INTO v_life FROM public.platform_update_subscription_lifecycle('t2b2-ten-a', 'suspend', 'Compliance verification hold');
  IF v_life.status <> 'suspended' OR NOT v_life.access_blocked THEN
    RAISE EXCEPTION 'T6.4i FAILED: platform_update_subscription_lifecycle(suspend) failed';
  END IF;

  SELECT * INTO v_life FROM public.platform_update_subscription_lifecycle('t2b2-ten-a', 'reactivate', 'Verification cleared');
  IF v_life.status <> 'active' OR v_life.access_blocked THEN
    RAISE EXCEPTION 'T6.4j FAILED: platform_update_subscription_lifecycle(reactivate) failed';
  END IF;

  SELECT * INTO v_man FROM public.platform_record_manual_subscription_payment('t2b2-ten-a', 'paid', 449.00, 'wire_transfer', 'Wire settlement #9981');
  IF v_man.status <> 'paid' OR v_man.amount_usd <> 449.00 THEN
    RAISE EXCEPTION 'T6.4k FAILED: platform_record_manual_subscription_payment failed';
  END IF;

  -- Global audit hash chain remains cryptographically valid
  SELECT * INTO v_chain FROM public.audit_verify_chain();
  IF NOT COALESCE(v_chain.valid, FALSE) OR COALESCE(v_chain.total_checked, 0) < 1 THEN
    RAISE EXCEPTION 'T6.4l FAILED: audit_verify_chain() failed after commercial RPC operations (valid=%, total_checked=%, broken_at_sequence=%)',
      v_chain.valid, v_chain.total_checked, v_chain.broken_at_sequence;
  END IF;
END $$;

ROLLBACK;

-- ============================================================================
-- TEST GROUP 7: Concurrency Constraints on Checkout Intents & Webhook Settlements
-- ============================================================================
BEGIN;
RESET ROLE;
SET LOCAL ROLE focus_definer;
DO $$
BEGIN
  INSERT INTO public.organizations (
    id, name, slug, domain, subscription_plan, subscription_status, seat_limit, monthly_price_estimate
  ) VALUES ('t2b2-conc-org', 'Concurrency Test Org', 't2b2-conc-org', 'work', 'FOCUS Starter', 'active', 25, 199.00);

  INSERT INTO public.subscriptions (
    id, organization_id, plan_tier, plan_name, status, payment_status, billing_cycle,
    seat_limit, included_seats, additional_purchased_seats, monthly_price_usd, contract_price_usd,
    start_date, end_date
  ) VALUES ('t2b2-conc-sub', 't2b2-conc-org', 'starter', 'FOCUS Starter', 'active', 'paid', 'monthly', 25, 25, 0, 199.00, 199.00, NOW(), NOW() + INTERVAL '30 days');

  -- 7.1 Concurrent active upgrade intent constraint (idx_billing_intents_one_active_upgrade_per_sub)
  INSERT INTO public.billing_checkout_intents (
    id, organization_id, subscription_id, intent_kind, provider,
    target_plan_tier, billing_cycle, requested_seat_limit, additional_seats,
    expected_amount_usd, currency, status, expires_at, requested_by_id, requested_by_name,
    provider_checkout_session_id, provider_payment_intent_id
  ) VALUES (
    'chk-conc-1', 't2b2-conc-org', 't2b2-conc-sub', 'plan_upgrade', 'stripe',
    'growth', 'monthly', 100, 0, 449.00, 'USD', 'pending_payment', NOW() + INTERVAL '24 hours',
    'u-conc', 'Owner', 'cs_test_conc_1', 'pi_test_conc_1'
  );

  BEGIN
    INSERT INTO public.billing_checkout_intents (
      id, organization_id, subscription_id, intent_kind, provider,
      target_plan_tier, billing_cycle, requested_seat_limit, additional_seats,
      expected_amount_usd, currency, status, expires_at, requested_by_id, requested_by_name
    ) VALUES (
      'chk-conc-2', 't2b2-conc-org', 't2b2-conc-sub', 'plan_upgrade', 'stripe',
      'enterprise', 'monthly', 350, 0, 899.00, 'USD', 'pending_payment', NOW() + INTERVAL '24 hours',
      'u-conc', 'Owner'
    );
    RAISE EXCEPTION 'T7.1a FAILED: Unique active upgrade intent index allowed two concurrent pending upgrades';
  EXCEPTION
    WHEN unique_violation THEN NULL;
  END;

  -- Provider session ID unique index & empty-string check constraint
  BEGIN
    INSERT INTO public.billing_checkout_intents (
      id, organization_id, subscription_id, intent_kind, provider,
      target_plan_tier, billing_cycle, requested_seat_limit, additional_seats,
      expected_amount_usd, currency, status, expires_at, requested_by_id, requested_by_name,
      provider_checkout_session_id
    ) VALUES (
      'chk-conc-sess-dup', 't2b2-conc-org', 't2b2-conc-sub', 'seat_expansion', 'stripe',
      'starter', 'monthly', 25, 0, 40.00, 'USD', 'pending_payment', NOW() + INTERVAL '24 hours',
      'u-conc', 'Owner', 'cs_test_conc_1'
    );
    RAISE EXCEPTION 'T7.1b FAILED: Unique index allowed duplicate provider_checkout_session_id';
  EXCEPTION
    WHEN unique_violation THEN NULL;
  END;

  BEGIN
    INSERT INTO public.billing_checkout_intents (
      id, organization_id, subscription_id, intent_kind, provider,
      target_plan_tier, billing_cycle, requested_seat_limit, additional_seats,
      expected_amount_usd, currency, status, expires_at, requested_by_id, requested_by_name,
      provider_payment_intent_id
    ) VALUES (
      'chk-conc-pi-empty', 't2b2-conc-org', 't2b2-conc-sub', 'seat_expansion', 'stripe',
      'starter', 'monthly', 25, 0, 40.00, 'USD', 'pending_payment', NOW() + INTERVAL '24 hours',
      'u-conc', 'Owner', '   '
    );
    RAISE EXCEPTION 'T7.1c FAILED: CHECK constraint allowed whitespace-only provider_payment_intent_id';
  EXCEPTION
    WHEN check_violation THEN NULL;
  END;

  -- 7.2 Concurrent webhook settlement DB constraint: idx_sub_payments_provider_tx_unique
  INSERT INTO public.subscription_payments (
    id, subscription_id, organization_id, amount_usd, currency, status, payment_method, provider, provider_transaction_id, invoice_number
  ) VALUES (
    'pay-conc-1', 't2b2-conc-sub', 't2b2-conc-org', 199.00, 'USD', 'paid', 'card', 'stripe', 'tx_conc_unique_1', 'INV-CONC-1'
  );

  BEGIN
    INSERT INTO public.subscription_payments (
      id, subscription_id, organization_id, amount_usd, currency, status, payment_method, provider, provider_transaction_id, invoice_number
    ) VALUES (
      'pay-conc-2', 't2b2-conc-sub', 't2b2-conc-org', 199.00, 'USD', 'paid', 'card', 'stripe', 'tx_conc_unique_1', 'INV-CONC-2'
    );
    RAISE EXCEPTION 'T7.2 FAILED: idx_sub_payments_provider_tx_unique allowed duplicate (provider, provider_transaction_id)';
  EXCEPTION
    WHEN unique_violation THEN NULL;
  END;
END $$;

ROLLBACK;

-- ============================================================================
-- TEST GROUP 8: Stage 2B.2.2 Remediation Validation (Migration 012)
-- ============================================================================

-- 8.1 Webhook billing-cycle changes, SEATS_IN_USE downgrade rejection, refund validation,
--     Enterprise seat-pack refund reversal, and strict invoice/payment collisions
BEGIN;
RESET ROLE;
SET LOCAL ROLE focus_definer;
DO $$
DECLARE
  v_i INTEGER;
BEGIN
  INSERT INTO public.organizations (
    id, name, slug, domain, subscription_plan, subscription_status, seat_limit, monthly_price_estimate
  ) VALUES
    ('t2b22-org-cycle', 'Cycle Switch Org', 't2b22-org-cycle', 'work', 'FOCUS Starter', 'active', 25, 199.00),
    ('t2b22-org-seats', 'Occupied Seats Org', 't2b22-org-seats', 'work', 'FOCUS Growth', 'active', 100, 449.00),
    ('t2b22-org-ent', 'Ent Refund Org', 't2b22-org-ent', 'work', 'FOCUS Enterprise', 'active', 350, 899.00);

  INSERT INTO public.subscriptions (
    id, organization_id, plan_tier, plan_name, status, payment_status, billing_cycle,
    seat_limit, included_seats, additional_purchased_seats, monthly_price_usd, contract_price_usd,
    start_date, end_date, currency
  ) VALUES
    ('t2b22-sub-cycle', 't2b22-org-cycle', 'starter', 'FOCUS Starter', 'active', 'paid', 'monthly', 25, 25, 0, 199.00, 199.00, NOW() - INTERVAL '15 days', NOW() + INTERVAL '15 days', 'USD'),
    ('t2b22-sub-seats', 't2b22-org-seats', 'growth', 'FOCUS Growth', 'active', 'paid', 'monthly', 100, 100, 0, 449.00, 449.00, NOW() - INTERVAL '15 days', NOW() + INTERVAL '15 days', 'USD'),
    ('t2b22-sub-ent', 't2b22-org-ent', 'enterprise', 'FOCUS Enterprise', 'active', 'paid', 'monthly', 350, 350, 0, 899.00, 899.00, NOW() - INTERVAL '15 days', NOW() + INTERVAL '15 days', 'USD');

  -- Seed 30 active/invited employees (> Starter max 25) to verify SEATS_IN_USE
  FOR v_i IN 1..30 LOOP
    INSERT INTO public.users (
      id, organization_id, email, display_name, role, domain, status, password_hash, is_root_super_admin
    ) VALUES (
      't2b22-emp-' || v_i, 't2b22-org-seats', 'emp-' || v_i || '@t2b22.test',
      'Employee ' || v_i, 'work:employee', 'work', CASE WHEN v_i <= 28 THEN 'active' ELSE 'invited' END,
      'hash', FALSE
    );
  END LOOP;

  -- Pending annual billing-cycle upgrade intent on same Starter tier
  INSERT INTO public.billing_checkout_intents (
    id, organization_id, subscription_id, intent_kind, provider,
    target_plan_tier, billing_cycle, requested_seat_limit, additional_seats,
    expected_amount_usd, currency, status, expires_at, requested_by_id, requested_by_name
  ) VALUES (
    'chk-t2b22-cycle-ann', 't2b22-org-cycle', 't2b22-sub-cycle', 'plan_upgrade', 'stripe',
    'starter', 'annual', 25, 0, 2149.00, 'USD', 'pending_payment', NOW() + INTERVAL '24 hours',
    'u-cycle', 'Cycle Owner'
  );
  UPDATE public.subscriptions
  SET pending_upgrade = jsonb_build_object(
    'id', 'chk-t2b22-cycle-ann', 'status', 'pending_payment', 'targetPlanTier', 'starter', 'billingCycle', 'annual'
  )
  WHERE id = 't2b22-sub-cycle';

  -- Initial Enterprise contract in 'renewed' status + paid seat purchase
  INSERT INTO public.subscription_contracts (
    id, subscription_id, organization_id, version, plan_name, billing_cycle,
    price_monthly_usd, contract_total_usd, seat_limit, start_date, end_date,
    auto_renew, manual_renewal_required, grace_period_days, status,
    terms_summary, created_by_id, created_by_name
  ) VALUES (
    'ctr-t2b22-ent-1', 't2b22-sub-ent', 't2b22-org-ent', 1, 'FOCUS Enterprise', 'monthly',
    899.00, 899.00, 350, NOW() - INTERVAL '15 days', NOW() + INTERVAL '15 days',
    TRUE, FALSE, 14, 'renewed', 'Renewed test contract', 'u-sys', 'System'
  );

  INSERT INTO public.additional_seat_purchases (
    id, organization_id, subscription_id, seat_delta, unit_price_usd, total_amount_usd,
    billing_cycle, payment_status, provider, provider_transaction_id,
    authorized_by_id, authorized_by_name, reason
  ) VALUES
    (
      'seat-t2b22-pack-1', 't2b22-org-ent', 't2b22-sub-ent', 25, 4.00, 100.00,
      'monthly', 'pending', 'stripe', NULL,
      'u-ent', 'Ent Owner', 'Q4 team expansion'
    ),
    (
      'seat-t2b22-pack-2', 't2b22-org-ent', 't2b22-sub-ent', 15, 5.00, 75.00,
      'monthly', 'paid', 'stripe', 'ch_81h_seat',
      'u-ent', 'Ent Owner', 'Prior seat pack'
    );

  INSERT INTO public.subscription_payments (
    id, subscription_id, organization_id, amount_usd, currency, status,
    payment_method, provider, provider_transaction_id, invoice_number, notes
  ) VALUES (
    'pay-81h-reg-null', 't2b22-sub-ent', 't2b22-org-ent', 75.00, 'USD', 'paid',
    'card', 'stripe', 'ch_81h_reg', 'INV-81H-REG', NULL
  );

  INSERT INTO public.payment_webhook_events (id, provider, external_event_id, event_type, organization_id, payload_sha256)
  VALUES
    ('whk-81a', 'stripe', 'evt_81a_no_intent', 'invoice.paid', 't2b22-org-cycle', repeat('1', 64)),
    ('whk-81b', 'stripe', 'evt_81b_underpay', 'invoice.paid', 't2b22-org-cycle', repeat('2', 64)),
    ('whk-81c', 'stripe', 'evt_81c_annual_ok', 'invoice.paid', 't2b22-org-cycle', repeat('3', 64)),
    ('whk-81d', 'stripe', 'evt_81d_seats_in_use', 'invoice.paid', 't2b22-org-seats', repeat('4', 64)),
    ('whk-81e', 'stripe', 'evt_81e_refund_zero', 'refund.issued', 't2b22-org-cycle', repeat('5', 64)),
    ('whk-81f1', 'stripe', 'evt_81f1_seat_pay', 'payment.succeeded', 't2b22-org-ent', repeat('6', 64)),
    ('whk-81f2', 'stripe', 'evt_81f2_seat_refund', 'refund.issued', 't2b22-org-ent', repeat('7', 64)),
    ('whk-81g', 'stripe', 'evt_81g_dup_inv', 'invoice.paid', 't2b22-org-cycle', repeat('8', 64)),
    ('whk-81h', 'stripe', 'evt_81h_null_notes_refund', 'refund.issued', 't2b22-org-ent', repeat('9', 64));
END $$;

RESET ROLE;
SET LOCAL ROLE focus_webhook_runtime;
DO $$
DECLARE
  v_res RECORD;
BEGIN
  -- T8.1a Same-tier monthly -> annual without p_pending_upgrade_id fails closed
  BEGIN
    PERFORM * FROM public.billing_apply_verified_webhook_outcome_v2(
      'stripe', 'evt_81a_no_intent', 'invoice.paid', 't2b22-org-cycle', NULL,
      2149.00, 'USD', 'ch_81a', 'INV-81A', NULL, NULL, NULL, NULL, NOW(),
      'annual', 'starter', NULL, NULL, NULL, FALSE, FALSE
    );
    RAISE EXCEPTION 'T8.1a FAILED: Same-tier billing-cycle change bypassed missing pending_upgrade_id';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  -- T8.1b Same-tier monthly -> annual underpayment ($199 vs $2149) fails closed
  BEGIN
    PERFORM * FROM public.billing_apply_verified_webhook_outcome_v2(
      'stripe', 'evt_81b_underpay', 'invoice.paid', 't2b22-org-cycle', NULL,
      199.00, 'USD', 'ch_81b', 'INV-81B', NULL, NULL, NULL, NULL, NOW(),
      'annual', 'starter', NULL, NULL, 'chk-t2b22-cycle-ann', FALSE, FALSE
    );
    RAISE EXCEPTION 'T8.1b FAILED: Same-tier monthly-to-annual underpayment ($199) was accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;

  -- T8.1c Matching annual checkout intent activates cleanly at $2149.00
  SELECT * INTO v_res FROM public.billing_apply_verified_webhook_outcome_v2(
    'stripe', 'evt_81c_annual_ok', 'invoice.paid', 't2b22-org-cycle', NULL,
    2149.00, 'USD', 'ch_81c', 'INV-81C', NULL, NULL, NULL, NULL, NOW(),
    'annual', 'starter', NULL, NULL, 'chk-t2b22-cycle-ann', FALSE, FALSE
  );
  IF NOT v_res.applied THEN
    RAISE EXCEPTION 'T8.1c FAILED: Annual billing-cycle checkout activation mismatch';
  END IF;
END $$;

RESET ROLE;
SET LOCAL ROLE focus_definer;
DO $$
DECLARE
  v_sub RECORD;
BEGIN
  SELECT * INTO v_sub FROM public.subscriptions WHERE id = 't2b22-sub-cycle';
  IF v_sub.billing_cycle <> 'annual' OR v_sub.contract_price_usd <> 2149.00 THEN
    RAISE EXCEPTION 'T8.1c FAILED: Annual billing-cycle checkout activation mismatch';
  END IF;
END $$;

RESET ROLE;
SET LOCAL ROLE focus_webhook_runtime;
DO $$
BEGIN
  -- T8.1d Unsolicited downgrade with 30 occupied users > 25 target seats raises SEATS_IN_USE
  BEGIN
    PERFORM * FROM public.billing_apply_verified_webhook_outcome_v2(
      'stripe', 'evt_81d_seats_in_use', 'invoice.paid', 't2b22-org-seats', NULL,
      199.00, 'USD', 'ch_81d', 'INV-81D', NULL, NULL, NULL, NULL, NOW(),
      'monthly', 'starter', NULL, NULL, NULL, FALSE, FALSE
    );
    RAISE EXCEPTION 'T8.1d FAILED: Unsolicited downgrade accepted despite 30 occupied seats > 25 limit';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  -- T8.1e Refund rejects $0.00 amount & currency mismatch
  BEGIN
    PERFORM * FROM public.billing_apply_verified_webhook_outcome_v2(
      'stripe', 'evt_81e_refund_zero', 'refund.issued', 't2b22-org-cycle', NULL,
      0.00, 'USD', 're_81e_zero', NULL, NULL, NULL, NULL, 'Zero refund probe', NOW(),
      NULL, NULL, NULL, NULL, NULL, FALSE, FALSE
    );
    RAISE EXCEPTION 'T8.1e FAILED: Zero-dollar refund accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;

  -- T8.1f Enterprise seat-pack settlement + refund with distinct re_* tx ID & omitted p_seat_purchase_id
  PERFORM * FROM public.billing_apply_verified_webhook_outcome_v2(
    'stripe', 'evt_81f1_seat_pay', 'payment.succeeded', 't2b22-org-ent', NULL,
    100.00, 'USD', 'ch_81f1_seat', 'INV-81F1', NULL, NULL, NULL, NULL, NOW(),
    NULL, NULL, 25, 'seat-t2b22-pack-1', NULL, FALSE, FALSE
  );
  PERFORM * FROM public.billing_apply_verified_webhook_outcome_v2(
    'stripe', 'evt_81f2_seat_refund', 'refund.issued', 't2b22-org-ent', NULL,
    100.00, 'USD', 're_81f2_seat', NULL, NULL, NULL, NULL, 'Customer requested seat pack refund', NOW(),
    NULL, NULL, NULL, NULL, NULL, FALSE, FALSE
  );
END $$;

RESET ROLE;
SET LOCAL ROLE focus_definer;
DO $$
DECLARE
  v_sub RECORD;
  v_ctr_seats INTEGER;
  v_pack_status TEXT;
BEGIN
  SELECT * INTO v_sub FROM public.subscriptions WHERE id = 't2b22-sub-ent';
  SELECT seat_limit INTO v_ctr_seats FROM public.subscription_contracts WHERE id = 'ctr-t2b22-ent-1';
  SELECT payment_status INTO v_pack_status FROM public.additional_seat_purchases WHERE id = 'seat-t2b22-pack-1';
  IF v_sub.seat_limit <> 350 OR v_ctr_seats <> 350 OR v_pack_status <> 'cancelled' THEN
    RAISE EXCEPTION 'T8.1f FAILED: Seat-pack refund reversal mismatch (sub=%, ctr=%, pack=%)',
      v_sub.seat_limit, v_ctr_seats, v_pack_status;
  END IF;
END $$;

RESET ROLE;
SET LOCAL ROLE focus_webhook_runtime;
DO $$
BEGIN
  -- T8.1g Duplicate caller-supplied invoice number raises 23505 instead of mutating ID
  BEGIN
    PERFORM * FROM public.billing_apply_verified_webhook_outcome_v2(
      'stripe', 'evt_81g_dup_inv', 'invoice.paid', 't2b22-org-cycle', NULL,
      2149.00, 'USD', 'ch_81g_new', 'INV-81C', NULL, NULL, NULL, NULL, NOW(),
      'annual', 'starter', NULL, NULL, NULL, FALSE, FALSE
    );
    RAISE EXCEPTION 'T8.1g FAILED: Duplicate caller invoice_number was silently rewritten';
  EXCEPTION WHEN unique_violation THEN NULL; END;

  -- T8.1h NULL-notes regular payment prevents false ambiguous seat-pack refund correlation
  PERFORM * FROM public.billing_apply_verified_webhook_outcome_v2(
    'stripe', 'evt_81h_null_notes_refund', 'refund.issued', 't2b22-org-ent', NULL,
    75.00, 'USD', 're_81h_refund', NULL, NULL, NULL, NULL, 'Regular invoice refund', NOW(),
    NULL, NULL, NULL, NULL, NULL, FALSE, FALSE
  );
END $$;

RESET ROLE;
SET LOCAL ROLE focus_definer;
DO $$
DECLARE
  v_pack_status TEXT;
BEGIN
  SELECT payment_status INTO v_pack_status FROM public.additional_seat_purchases WHERE id = 'seat-t2b22-pack-2';
  IF v_pack_status <> 'paid' THEN
    RAISE EXCEPTION 'T8.1h FAILED: Seat pack was erroneously cancelled when regular payment had notes IS NULL (status=%)', v_pack_status;
  END IF;
END $$;

ROLLBACK;

-- 8.2 Operational settings allowlists/currency sync/entitlements, owner lock guard,
--     and subscription_history BEFORE UPDATE OR DELETE immutability
BEGIN;
RESET ROLE;
SET LOCAL ROLE focus_migrator;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public._db_context_keys WHERE purpose = 'context_mac' AND status = 'active') THEN
    PERFORM public.auth_rotate_context_key(FALSE);
  END IF;
END $$;

RESET ROLE;
SET LOCAL ROLE focus_definer;
DO $$
BEGIN
  INSERT INTO public.organizations (
    id, name, slug, domain, subscription_plan, subscription_status, seat_limit, monthly_price_estimate, currency
  ) VALUES
    ('t2b22-org-ops', 'Ops Hardened Org', 't2b22-org-ops', 'work', 'FOCUS Starter', 'active', 25, 199.00, 'USD'),
    ('t2b22-org-lock', 'Locked Cancel Org', 't2b22-org-lock', 'work', 'FOCUS Growth', 'suspended', 100, 449.00, 'USD');

  INSERT INTO public.subscriptions (
    id, organization_id, plan_tier, plan_name, status, payment_status, billing_cycle,
    seat_limit, included_seats, additional_purchased_seats, monthly_price_usd, contract_price_usd,
    start_date, end_date, currency, access_blocked, scheduled_plan_change
  ) VALUES
    ('t2b22-sub-ops', 't2b22-org-ops', 'starter', 'FOCUS Starter', 'active', 'paid', 'monthly', 25, 25, 0, 199.00, 199.00, NOW(), NOW() + INTERVAL '30 days', 'USD', FALSE, NULL),
    ('t2b22-sub-lock', 't2b22-org-lock', 'growth', 'FOCUS Growth', 'suspended', 'failed', 'monthly', 100, 100, 0, 449.00, 449.00, NOW(), NOW() + INTERVAL '30 days', 'USD', TRUE, '{"targetPlanTier":"starter"}'::jsonb);

  INSERT INTO public.users (
    id, organization_id, email, display_name, role, domain, status, password_hash, is_root_super_admin
  ) VALUES
    ('t2b22-ops-owner', 't2b22-org-ops', 'ops@t2b22.test', 'Ops Owner', 'work:owner', 'work', 'active', 'hash', FALSE),
    ('t2b22-lock-owner', 't2b22-org-lock', 'lock@t2b22.test', 'Lock Owner', 'work:owner', 'work', 'active', 'hash', FALSE);

  INSERT INTO public.billing_checkout_intents (
    id, organization_id, subscription_id, intent_kind, provider,
    target_plan_tier, billing_cycle, requested_seat_limit, additional_seats,
    expected_amount_usd, currency, status, expires_at, requested_by_id, requested_by_name
  ) VALUES (
    'chk-t2b22-ops-pending', 't2b22-org-ops', 't2b22-sub-ops', 'plan_upgrade', 'stripe',
    'growth', 'monthly', 100, 0, 449.00, 'USD', 'pending_payment', NOW() + INTERVAL '24 hours',
    't2b22-ops-owner', 'Ops Owner'
  );

  INSERT INTO public.subscription_history (
    id, subscription_id, organization_id, organization_name, action,
    actor_id, actor_name, actor_role, reason, previous_values, new_values
  ) VALUES (
    'subh-t2b22-immut', 't2b22-sub-ops', 't2b22-org-ops', 'Ops Hardened Org', 'created',
    'system', 'System', 'platform:platform_admin', 'Seed history', '{}'::jsonb, '{"status":"active"}'::jsonb
  );

  -- T8.2f Verify subscription_history immutability trigger rejects UPDATE and DELETE even as focus_definer
  BEGIN
    UPDATE public.subscription_history SET reason = 'Tampered' WHERE id = 'subh-t2b22-immut';
    RAISE EXCEPTION 'T8.2f1 FAILED: UPDATE on subscription_history succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  BEGIN
    DELETE FROM public.subscription_history WHERE id = 'subh-t2b22-immut';
    RAISE EXCEPTION 'T8.2f2 FAILED: DELETE on subscription_history succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  PERFORM public._auth_insert_session_internal(
    encode(public.digest(convert_to('raw-token-t2b22-ops-owner-0001', 'UTF8'), 'sha256'), 'hex'),
    't2b22-ops-owner', 't2b22-org-ops', 'work', 'work:owner', FALSE, NOW() + INTERVAL '1 day', NOW() + INTERVAL '1 day'
  );
  PERFORM public._auth_insert_session_internal(
    encode(public.digest(convert_to('raw-token-t2b22-lock-owner-0001', 'UTF8'), 'sha256'), 'hex'),
    't2b22-lock-owner', 't2b22-org-lock', 'work', 'work:owner', FALSE, NOW() + INTERVAL '1 day', NOW() + INTERVAL '1 day'
  );
END $$;

RESET ROLE;
SET LOCAL ROLE focus_app_runtime;
DO $$
DECLARE
  v_sub_cur TEXT;
  v_org_cur TEXT;
BEGIN
  PERFORM * FROM public.auth_init_session_context('raw-token-t2b22-ops-owner-0001');

  -- T8.2a Unsupported currency rejected explicitly
  BEGIN
    PERFORM * FROM public.org_update_operational_settings('t2b22-org-ops', '{"currency":"BTC"}'::jsonb);
    RAISE EXCEPTION 'T8.2a FAILED: Unsupported currency accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;

  -- T8.2b Currency change blocked while pending checkout intent exists
  BEGIN
    PERFORM * FROM public.org_update_operational_settings('t2b22-org-ops', '{"currency":"EUR"}'::jsonb);
    RAISE EXCEPTION 'T8.2b FAILED: Currency change succeeded despite pending checkout intent';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  -- Clear pending checkout intent inside sub-block as definer? No, verify starter rewardBudget gate & format validations directly first
  -- T8.2d rewardBudget blocked on Starter without monthly_coin_budgets entitlement
  BEGIN
    PERFORM * FROM public.org_update_operational_settings(
      't2b22-org-ops', '{"rewardBudget":{"monthlyCoinBudget":5000}}'::jsonb
    );
    RAISE EXCEPTION 'T8.2d1 FAILED: rewardBudget mutated on Starter without monthly_coin_budgets entitlement';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  -- Invalid timezone / brandAccent / workSchedule rejected cleanly
  BEGIN
    PERFORM * FROM public.org_update_operational_settings('t2b22-org-ops', '{"timezone":"bad tz!"}'::jsonb);
    RAISE EXCEPTION 'T8.2d2 FAILED: Invalid timezone accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;

  BEGIN
    PERFORM * FROM public.org_update_operational_settings('t2b22-org-ops', '{"brandAccent":"red"}'::jsonb);
    RAISE EXCEPTION 'T8.2d3 FAILED: Invalid hex brandAccent accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;

  -- T8.2d4/d5 Reject protocol-relative // logoUrl on both top-level and nested branding.logoUrl
  BEGIN
    PERFORM * FROM public.org_update_operational_settings('t2b22-org-ops', '{"logoUrl":"//evil.example/logo.png"}'::jsonb);
    RAISE EXCEPTION 'T8.2d4 FAILED: Protocol-relative // top-level logoUrl accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;

  BEGIN
    PERFORM * FROM public.org_update_operational_settings('t2b22-org-ops', '{"branding":{"logoUrl":"//evil.example/logo.png"}}'::jsonb);
    RAISE EXCEPTION 'T8.2d5 FAILED: Protocol-relative // nested branding.logoUrl accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;

  -- T8.2d6 Valid single-slash relative logo paths succeed cleanly
  PERFORM * FROM public.org_update_operational_settings(
    't2b22-org-ops',
    '{"logoUrl":"/assets/logo.png","branding":{"logoUrl":"/assets/brand-mark.png"}}'::jsonb
  );
END $$;

-- T8.2c Clear pending checkout intent and confirm currency update syncs subscriptions.currency
RESET ROLE;
SET LOCAL ROLE focus_definer;
UPDATE public.billing_checkout_intents SET status = 'cancelled' WHERE id = 'chk-t2b22-ops-pending';

RESET ROLE;
SET LOCAL ROLE focus_app_runtime;
DO $$
DECLARE
  v_sub_cur TEXT;
  v_org_cur TEXT;
BEGIN
  PERFORM * FROM public.org_update_operational_settings('t2b22-org-ops', '{"currency":"EUR","timezone":"Europe/London"}'::jsonb);
  SELECT currency INTO v_org_cur FROM public.organizations WHERE id = 't2b22-org-ops';
  SELECT currency INTO v_sub_cur FROM public.subscriptions WHERE id = 't2b22-sub-ops';
  IF v_org_cur <> 'EUR' OR v_sub_cur <> 'EUR' THEN
    RAISE EXCEPTION 'T8.2c FAILED: Currency change did not sync org/sub (org=%, sub=%)', v_org_cur, v_sub_cur;
  END IF;
END $$;

ROLLBACK;

-- 8.2e Locked owner cannot cancel scheduled plan change, plus 8.3 Platform lifecycle & manual payment state machines
BEGIN;
RESET ROLE;
SET LOCAL ROLE focus_migrator;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public._db_context_keys WHERE purpose = 'context_mac' AND status = 'active') THEN
    PERFORM public.auth_rotate_context_key(FALSE);
  END IF;
END $$;

RESET ROLE;
SET LOCAL ROLE focus_definer;
DO $$
BEGIN
  INSERT INTO public.organizations (
    id, name, slug, domain, subscription_plan, subscription_status, seat_limit, monthly_price_estimate
  ) VALUES
    ('t2b22-plat-hq', 'Platform HQ 83', 't2b22-plat-hq', 'platform', 'FOCUS Enterprise', 'active', 350, 0),
    ('t2b22-org-canc', 'Cancelled Org 83', 't2b22-org-canc', 'work', 'FOCUS Growth', 'cancelled', 100, 449.00),
    ('t2b22-org-susp', 'Suspended Org 83', 't2b22-org-susp', 'work', 'FOCUS Growth', 'suspended', 100, 449.00);

  INSERT INTO public.subscriptions (
    id, organization_id, plan_tier, plan_name, status, payment_status, billing_cycle,
    seat_limit, included_seats, additional_purchased_seats, monthly_price_usd, contract_price_usd,
    start_date, end_date, access_blocked, scheduled_plan_change
  ) VALUES
    ('t2b22-sub-canc', 't2b22-org-canc', 'growth', 'FOCUS Growth', 'cancelled', 'paid', 'monthly', 100, 100, 0, 449.00, 449.00, NOW() - INTERVAL '30 days', NOW() + INTERVAL '10 days', TRUE, NULL),
    ('t2b22-sub-susp', 't2b22-org-susp', 'growth', 'FOCUS Growth', 'suspended', 'failed', 'monthly', 100, 100, 0, 449.00, 449.00, NOW() - INTERVAL '30 days', NOW() + INTERVAL '10 days', TRUE, '{"targetPlanTier":"starter"}'::jsonb);

  INSERT INTO public.subscription_contracts (
    id, subscription_id, organization_id, version, plan_name, billing_cycle,
    price_monthly_usd, contract_total_usd, seat_limit, start_date, end_date,
    auto_renew, manual_renewal_required, grace_period_days, status,
    terms_summary, created_by_id, created_by_name
  ) VALUES (
    'ctr-t2b22-susp-1', 't2b22-sub-susp', 't2b22-org-susp', 1, 'FOCUS Growth', 'monthly',
    449.00, 449.00, 100, NOW() - INTERVAL '30 days', NOW() + INTERVAL '10 days',
    TRUE, FALSE, 14, 'renewed', 'Renewed contract', 'u-sys', 'System'
  );

  INSERT INTO public.users (
    id, organization_id, email, display_name, role, domain, status, password_hash, is_root_super_admin
  ) VALUES
    ('t2b22-plat-83', 't2b22-plat-hq', 'plat83@t2b22.test', 'Plat Admin 83', 'platform:platform_admin', 'platform', 'active', 'hash', FALSE),
    ('t2b22-susp-own', 't2b22-org-susp', 'susp83@t2b22.test', 'Susp Owner 83', 'work:owner', 'work', 'active', 'hash', FALSE);

  PERFORM public._auth_insert_session_internal(
    encode(public.digest(convert_to('raw-token-t2b22-plat-83-00001', 'UTF8'), 'sha256'), 'hex'),
    't2b22-plat-83', 't2b22-plat-hq', 'platform', 'platform:platform_admin', FALSE, NOW() + INTERVAL '1 day', NOW() + INTERVAL '1 day'
  );
  PERFORM public._auth_insert_session_internal(
    encode(public.digest(convert_to('raw-token-t2b22-susp-own-0001', 'UTF8'), 'sha256'), 'hex'),
    't2b22-susp-own', 't2b22-org-susp', 'work', 'work:owner', FALSE, NOW() + INTERVAL '1 day', NOW() + INTERVAL '1 day'
  );
END $$;

RESET ROLE;
SET LOCAL ROLE focus_app_runtime;
DO $$
DECLARE
  v_life RECORD;
  v_prev JSONB;
  v_sub RECORD;
  v_ctr_status TEXT;
  v_chain RECORD;
BEGIN
  PERFORM * FROM public.auth_init_session_context('raw-token-t2b22-plat-83-00001');

  -- T8.3a extend_contract preserves 'suspended' access_blocked=TRUE, updates 'renewed' contract, populates previous_values, rejects end <= start
  BEGIN
    PERFORM * FROM public.platform_update_subscription_lifecycle(
      't2b22-org-susp', 'extend_contract', 'Bad date check', NULL, NOW() - INTERVAL '40 days'
    );
    RAISE EXCEPTION 'T8.3a1 FAILED: extend_contract accepted p_new_end_date <= start_date';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;

  SELECT * INTO v_life FROM public.platform_update_subscription_lifecycle(
    't2b22-org-susp', 'extend_contract', 'Contract date administrative extension while suspended', 15
  );
  SELECT status INTO v_ctr_status FROM public.subscription_contracts WHERE id = 'ctr-t2b22-susp-1';
  SELECT previous_values INTO v_prev FROM public.subscription_history WHERE subscription_id = 't2b22-sub-susp' ORDER BY created_at DESC LIMIT 1;
  IF v_life.status <> 'suspended' OR NOT v_life.access_blocked OR v_ctr_status <> 'extended' OR v_prev IS NULL THEN
    RAISE EXCEPTION 'T8.3a2 FAILED: extend_contract state/history error (status=%, blocked=%, ctr=%, prev=%)',
      v_life.status, v_life.access_blocked, v_ctr_status, v_prev;
  END IF;

  -- T8.3b extend_contract and grant_grace_period reject cancelled subscription
  BEGIN
    PERFORM * FROM public.platform_update_subscription_lifecycle('t2b22-org-canc', 'extend_contract', 'Invalid on cancelled', 10);
    RAISE EXCEPTION 'T8.3b1 FAILED: extend_contract succeeded on cancelled subscription';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  BEGIN
    PERFORM * FROM public.platform_update_subscription_lifecycle('t2b22-org-canc', 'grant_grace_period', 'Invalid grace', NULL, NULL, 7);
    RAISE EXCEPTION 'T8.3b2 FAILED: grant_grace_period succeeded on cancelled subscription';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  -- T8.3c manual payment never changes cancelled -> pending_payment or reactivates cancelled
  PERFORM * FROM public.platform_record_manual_subscription_payment('t2b22-org-canc', 'failed', 449.00, 'wire_transfer', 'Bounced wire on cancelled sub');
  SELECT * INTO v_sub FROM public.subscriptions WHERE id = 't2b22-sub-canc';
  IF v_sub.status <> 'cancelled' THEN
    RAISE EXCEPTION 'T8.3c1 FAILED: failed manual payment overwrote cancelled status to %', v_sub.status;
  END IF;

  PERFORM * FROM public.platform_record_manual_subscription_payment('t2b22-org-canc', 'paid', 449.00, 'wire_transfer', 'Settled prior balance on cancelled sub');
  SELECT * INTO v_sub FROM public.subscriptions WHERE id = 't2b22-sub-canc';
  IF v_sub.status <> 'cancelled' OR NOT v_sub.access_blocked THEN
    RAISE EXCEPTION 'T8.3c2 FAILED: paid manual payment implicitly reactivated cancelled subscription';
  END IF;

  -- T8.3d Global audit chain valid across all Stage 2B.2.2 operations
  SELECT * INTO v_chain FROM public.audit_verify_chain();
  IF NOT COALESCE(v_chain.valid, FALSE) OR COALESCE(v_chain.total_checked, 0) < 1 OR v_chain.broken_at_sequence IS NOT NULL THEN
    RAISE EXCEPTION 'T8.3d FAILED: audit_verify_chain() invalid (valid=%, total_checked=%, broken_at_sequence=%)',
      v_chain.valid, v_chain.total_checked, v_chain.broken_at_sequence;
  END IF;
END $$;

ROLLBACK;

-- 8.4 Suspended tenant owner cannot call billing_cancel_scheduled_plan_change
BEGIN;
RESET ROLE;
SET LOCAL ROLE focus_migrator;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public._db_context_keys WHERE purpose = 'context_mac' AND status = 'active') THEN
    PERFORM public.auth_rotate_context_key(FALSE);
  END IF;
END $$;

RESET ROLE;
SET LOCAL ROLE focus_definer;
DO $$
BEGIN
  INSERT INTO public.organizations (
    id, name, slug, domain, subscription_plan, subscription_status, seat_limit, monthly_price_estimate
  ) VALUES ('t2b22-org-84', 'Suspended Cancel 84', 't2b22-org-84', 'work', 'FOCUS Growth', 'suspended', 100, 449.00);

  INSERT INTO public.subscriptions (
    id, organization_id, plan_tier, plan_name, status, payment_status, billing_cycle,
    seat_limit, included_seats, additional_purchased_seats, monthly_price_usd, contract_price_usd,
    start_date, end_date, access_blocked, scheduled_plan_change
  ) VALUES (
    't2b22-sub-84', 't2b22-org-84', 'growth', 'FOCUS Growth', 'suspended', 'failed', 'monthly',
    100, 100, 0, 449.00, 449.00, NOW() - INTERVAL '10 days', NOW() + INTERVAL '20 days',
    TRUE, '{"targetPlanTier":"starter"}'::jsonb
  );

  INSERT INTO public.users (
    id, organization_id, email, display_name, role, domain, status, password_hash, is_root_super_admin
  ) VALUES ('t2b22-own-84', 't2b22-org-84', 'own84@t2b22.test', 'Susp Owner 84', 'work:owner', 'work', 'active', 'hash', FALSE);

  PERFORM public._auth_insert_session_internal(
    encode(public.digest(convert_to('raw-token-t2b22-own-84-00001', 'UTF8'), 'sha256'), 'hex'),
    't2b22-own-84', 't2b22-org-84', 'work', 'work:owner', FALSE, NOW() + INTERVAL '1 day', NOW() + INTERVAL '1 day'
  );
END $$;

RESET ROLE;
SET LOCAL ROLE focus_app_runtime;
DO $$
BEGIN
  PERFORM * FROM public.auth_init_session_context('raw-token-t2b22-own-84-00001');

  BEGIN
    PERFORM * FROM public.billing_cancel_scheduled_plan_change('t2b22-org-84', 'Attempt while suspended');
    RAISE EXCEPTION 'T8.2e FAILED: Suspended tenant owner cancelled scheduled plan change';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

ROLLBACK;

-- ============================================================================
-- TEST GROUP 9: Stage 2B.3 PL/pgSQL Column Qualification & Untested Branches
-- ============================================================================
-- 9.1 Email verification consumption, lifecycle (block_access, unblock_access,
--     cancel, end_contract), overdue manual payment session revocation,
--     and platform_upsert_plan INSERT + ON CONFLICT UPDATE paths.
BEGIN;
RESET ROLE;
SET LOCAL ROLE focus_migrator;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public._db_context_keys WHERE purpose = 'context_mac' AND status = 'active') THEN
    PERFORM public.auth_rotate_context_key(FALSE);
  END IF;
END $$;

RESET ROLE;
SET LOCAL ROLE focus_definer;
DO $$
DECLARE
  v_ev_hash TEXT := encode(public.digest(convert_to('raw-ev-token-t2b3-0001', 'UTF8'), 'sha256'), 'hex');
BEGIN
  INSERT INTO public.organizations (
    id, name, slug, domain, subscription_plan, subscription_status, seat_limit, monthly_price_estimate
  ) VALUES
    ('t2b3-plat-hq', 'Stage2B3 Platform HQ', 't2b3-plat-hq', 'platform', 'FOCUS Enterprise', 'active', 350, 0),
    ('t2b3-org-a', 'Stage2B3 Org A', 't2b3-org-a', 'work', 'FOCUS Growth', 'active', 100, 449.00),
    ('t2b3-org-b', 'Stage2B3 Org B', 't2b3-org-b', 'work', 'FOCUS Growth', 'active', 100, 449.00),
    ('t2b3-org-c', 'Stage2B3 Org C', 't2b3-org-c', 'work', 'FOCUS Growth', 'active', 100, 449.00),
    ('t2b3-org-d', 'Stage2B3 Org D', 't2b3-org-d', 'work', 'FOCUS Growth', 'active', 100, 449.00);

  INSERT INTO public.subscriptions (
    id, organization_id, plan_tier, plan_name, status, payment_status, billing_cycle,
    seat_limit, included_seats, additional_purchased_seats, monthly_price_usd, contract_price_usd,
    block_when_unpaid, start_date, end_date
  ) VALUES
    ('t2b3-sub-a', 't2b3-org-a', 'growth', 'FOCUS Growth', 'active', 'paid', 'monthly', 100, 100, 0, 449.00, 449.00, TRUE, NOW() - INTERVAL '10 days', NOW() + INTERVAL '20 days'),
    ('t2b3-sub-b', 't2b3-org-b', 'growth', 'FOCUS Growth', 'active', 'paid', 'monthly', 100, 100, 0, 449.00, 449.00, TRUE, NOW() - INTERVAL '10 days', NOW() + INTERVAL '20 days'),
    ('t2b3-sub-c', 't2b3-org-c', 'growth', 'FOCUS Growth', 'active', 'paid', 'monthly', 100, 100, 0, 449.00, 449.00, TRUE, NOW() - INTERVAL '10 days', NOW() + INTERVAL '20 days'),
    ('t2b3-sub-d', 't2b3-org-d', 'growth', 'FOCUS Growth', 'active', 'paid', 'monthly', 100, 100, 0, 449.00, 449.00, TRUE, NOW() - INTERVAL '10 days', NOW() + INTERVAL '20 days');

  INSERT INTO public.subscription_contracts (
    id, subscription_id, organization_id, version, plan_name, billing_cycle,
    price_monthly_usd, contract_total_usd, seat_limit, start_date, end_date,
    auto_renew, manual_renewal_required, grace_period_days, status,
    terms_summary, created_by_id, created_by_name
  ) VALUES
    ('ctr-t2b3-b-1', 't2b3-sub-b', 't2b3-org-b', 1, 'FOCUS Growth', 'monthly', 449.00, 449.00, 100, NOW() - INTERVAL '10 days', NOW() + INTERVAL '20 days', TRUE, FALSE, 14, 'active', 'Initial B', 'u-sys', 'System'),
    ('ctr-t2b3-d-1', 't2b3-sub-d', 't2b3-org-d', 1, 'FOCUS Growth', 'monthly', 449.00, 449.00, 100, NOW() - INTERVAL '10 days', NOW() + INTERVAL '20 days', TRUE, FALSE, 14, 'renewed', 'Initial D', 'u-sys', 'System');

  INSERT INTO public.users (
    id, organization_id, email, display_name, role, domain, status, password_hash, email_verified, is_root_super_admin
  ) VALUES
    ('t2b3-plat-adm', 't2b3-plat-hq', 'plat91@t2b3.test', 'Platform Admin 91', 'platform:platform_admin', 'platform', 'active', 'hash', TRUE, FALSE),
    ('t2b3-own-a', 't2b3-org-a', 'owna@t2b3.test', 'Owner A', 'work:owner', 'work', 'active', 'hash', FALSE, FALSE),
    ('t2b3-own-b', 't2b3-org-b', 'ownb@t2b3.test', 'Owner B', 'work:owner', 'work', 'active', 'hash', TRUE, FALSE),
    ('t2b3-own-c', 't2b3-org-c', 'ownc@t2b3.test', 'Owner C', 'work:owner', 'work', 'active', 'hash', TRUE, FALSE),
    ('t2b3-own-d', 't2b3-org-d', 'ownd@t2b3.test', 'Owner D', 'work:owner', 'work', 'active', 'hash', TRUE, FALSE);

  INSERT INTO public.email_verifications (
    id, user_id, organization_id, email, token_hash, used, created_at, expires_at
  ) VALUES (
    'ev-t2b3-a-1', 't2b3-own-a', 't2b3-org-a', 'owna@t2b3.test', v_ev_hash, FALSE, NOW(), NOW() + INTERVAL '1 hour'
  );

  PERFORM public._auth_insert_session_internal(
    encode(public.digest(convert_to('raw-token-t2b3-plat-00001', 'UTF8'), 'sha256'), 'hex'),
    't2b3-plat-adm', 't2b3-plat-hq', 'platform', 'platform:platform_admin', FALSE, NOW() + INTERVAL '1 day', NOW() + INTERVAL '1 day'
  );
  PERFORM public._auth_insert_session_internal(
    encode(public.digest(convert_to('raw-token-t2b3-own-a-0001', 'UTF8'), 'sha256'), 'hex'),
    't2b3-own-a', 't2b3-org-a', 'work', 'work:owner', FALSE, NOW() + INTERVAL '1 day', NOW() + INTERVAL '1 day'
  );
  PERFORM public._auth_insert_session_internal(
    encode(public.digest(convert_to('raw-token-t2b3-own-b-0001', 'UTF8'), 'sha256'), 'hex'),
    't2b3-own-b', 't2b3-org-b', 'work', 'work:owner', FALSE, NOW() + INTERVAL '1 day', NOW() + INTERVAL '1 day'
  );
  PERFORM public._auth_insert_session_internal(
    encode(public.digest(convert_to('raw-token-t2b3-own-c-0001', 'UTF8'), 'sha256'), 'hex'),
    't2b3-own-c', 't2b3-org-c', 'work', 'work:owner', FALSE, NOW() + INTERVAL '1 day', NOW() + INTERVAL '1 day'
  );
  PERFORM public._auth_insert_session_internal(
    encode(public.digest(convert_to('raw-token-t2b3-own-d-0001', 'UTF8'), 'sha256'), 'hex'),
    't2b3-own-d', 't2b3-org-d', 'work', 'work:owner', FALSE, NOW() + INTERVAL '1 day', NOW() + INTERVAL '1 day'
  );
END $$;

RESET ROLE;
SET LOCAL ROLE focus_app_runtime;
DO $$
DECLARE
  v_ev_hash TEXT := encode(pg_catalog.sha256(convert_to('raw-ev-token-t2b3-0001', 'UTF8')), 'hex');
  v_ev_res RECORD;
  v_life RECORD;
  v_man RECORD;
  v_plan RECORD;
  v_chain RECORD;
BEGIN
  -- 1. Email verification consumption (pre-auth invocation)
  SELECT * INTO v_ev_res FROM public.auth_verify_and_consume_email_verification(v_ev_hash);
  IF NOT COALESCE(v_ev_res.verified, FALSE)
     OR v_ev_res.user_id IS DISTINCT FROM 't2b3-own-a'
     OR v_ev_res.organization_id IS DISTINCT FROM 't2b3-org-a' THEN
    RAISE EXCEPTION 'T9.1a FAILED: auth_verify_and_consume_email_verification returned unexpected row (verified=%, user_id=%, org_id=%)',
      v_ev_res.verified, v_ev_res.user_id, v_ev_res.organization_id;
  END IF;

  -- Replaying consumed token must fail closed cleanly
  SELECT * INTO v_ev_res FROM public.auth_verify_and_consume_email_verification(v_ev_hash);
  IF COALESCE(v_ev_res.verified, TRUE) THEN
    RAISE EXCEPTION 'T9.1b FAILED: Consumed email verification token succeeded on replay';
  END IF;

  -- Initialize authenticated Platform Owner context once for lifecycle, payment & plan upsert checks
  PERFORM * FROM public.auth_init_session_context('raw-token-t2b3-plat-00001');

  -- 2. Lifecycle: block_access -> suspend -> unblock_access -> end_contract -> cancel
  SELECT * INTO v_life FROM public.platform_update_subscription_lifecycle('t2b3-org-a', 'block_access', 'Security hold on tenant A');
  IF NOT COALESCE(v_life.access_blocked, FALSE) THEN
    RAISE EXCEPTION 'T9.2a FAILED: block_access did not set access_blocked = TRUE';
  END IF;

  SELECT * INTO v_life FROM public.platform_update_subscription_lifecycle('t2b3-org-a', 'suspend', 'Compliance suspension on tenant A');
  IF v_life.status IS DISTINCT FROM 'suspended' OR NOT COALESCE(v_life.access_blocked, FALSE) THEN
    RAISE EXCEPTION 'T9.2b FAILED: suspend failed (status=%, blocked=%)', v_life.status, v_life.access_blocked;
  END IF;

  SELECT * INTO v_life FROM public.platform_update_subscription_lifecycle('t2b3-org-a', 'unblock_access', 'Lifted access block on tenant A');
  IF v_life.status IS DISTINCT FROM 'active' OR COALESCE(v_life.access_blocked, TRUE) THEN
    RAISE EXCEPTION 'T9.2c FAILED: unblock_access did not restore suspended -> active (status=%, blocked=%)',
      v_life.status, v_life.access_blocked;
  END IF;

  SELECT * INTO v_life FROM public.platform_update_subscription_lifecycle('t2b3-org-b', 'end_contract', 'Contract ended by request on tenant B');
  IF v_life.status IS DISTINCT FROM 'expired' OR NOT COALESCE(v_life.access_blocked, FALSE) THEN
    RAISE EXCEPTION 'T9.2d FAILED: end_contract failed (status=%, blocked=%)', v_life.status, v_life.access_blocked;
  END IF;

  SELECT * INTO v_life FROM public.platform_update_subscription_lifecycle('t2b3-org-d', 'cancel', 'Cancelled agreement on tenant D');
  IF v_life.status IS DISTINCT FROM 'cancelled' OR NOT COALESCE(v_life.access_blocked, FALSE) THEN
    RAISE EXCEPTION 'T9.2e FAILED: cancel failed (status=%, blocked=%)', v_life.status, v_life.access_blocked;
  END IF;

  -- 3. Manual overdue payment when block_when_unpaid = TRUE revokes active tenant session
  SELECT * INTO v_man FROM public.platform_record_manual_subscription_payment(
    't2b3-org-c', 'overdue', 449.00, 'invoice_net30', 'Net-30 invoice past due by 15 days'
  );
  IF v_man.status IS DISTINCT FROM 'overdue' OR v_man.outstanding_balance_usd <> 449.00 THEN
    RAISE EXCEPTION 'T9.3a FAILED: manual overdue payment returned status=% outstanding=%',
      v_man.status, v_man.outstanding_balance_usd;
  END IF;

  -- 4. Upsert INSERT + UPDATE via ON CONFLICT ON CONSTRAINT platform_plans_pkey
  SELECT * INTO v_plan FROM public.platform_upsert_plan(
    'custom', 'FOCUS Custom Initial', 1299.00, 14029.00, 500, NULL, FALSE, TRUE, 3.50,
    '["focus_coins_standard","enterprise_analytics"]'::jsonb,
    '["Dedicated SLA","Custom capacity"]'::jsonb,
    TRUE
  );
  IF v_plan.tier IS DISTINCT FROM 'custom' OR v_plan.name IS DISTINCT FROM 'FOCUS Custom Initial' OR v_plan.monthly_price_usd <> 1299.00 THEN
    RAISE EXCEPTION 'T9.4a FAILED: platform_upsert_plan INSERT custom tier failed (tier=%, name=%, monthly=%)',
      v_plan.tier, v_plan.name, v_plan.monthly_price_usd;
  END IF;

  SELECT * INTO v_plan FROM public.platform_upsert_plan(
    'custom', 'FOCUS Custom Revised', 1499.00, 16189.00, 600
  );
  IF v_plan.tier IS DISTINCT FROM 'custom' OR v_plan.name IS DISTINCT FROM 'FOCUS Custom Revised' OR v_plan.monthly_price_usd <> 1499.00 OR v_plan.included_seats <> 600 THEN
    RAISE EXCEPTION 'T9.4b FAILED: platform_upsert_plan ON CONFLICT UPDATE custom tier failed (tier=%, name=%, monthly=%, seats=%)',
      v_plan.tier, v_plan.name, v_plan.monthly_price_usd, v_plan.included_seats;
  END IF;

  -- 5. Audit hash chain integrity remains intact
  SELECT * INTO v_chain FROM public.audit_verify_chain();
  IF NOT COALESCE(v_chain.valid, FALSE) OR COALESCE(v_chain.total_checked, 0) < 1 OR v_chain.broken_at_sequence IS NOT NULL THEN
    RAISE EXCEPTION 'T9.5a FAILED: audit_verify_chain() invalid after Group 9 (valid=%, broken=%)',
      v_chain.valid, v_chain.broken_at_sequence;
  END IF;
END $$;

-- Verify persisted internal auth & commercial row mutations directly under focus_definer
RESET ROLE;
SET LOCAL ROLE focus_definer;
DO $$
DECLARE
  v_ev_used BOOLEAN;
  v_email_verified BOOLEAN;
  v_email_verified_at TIMESTAMPTZ;
  v_rev_reason TEXT;
  v_ctr_status TEXT;
  v_sub_c public.subscriptions%ROWTYPE;
BEGIN
  SELECT used INTO v_ev_used FROM public.email_verifications WHERE id = 'ev-t2b3-a-1';
  SELECT email_verified, email_verified_at INTO v_email_verified, v_email_verified_at FROM public.users WHERE id = 't2b3-own-a';
  IF NOT COALESCE(v_ev_used, FALSE) OR NOT COALESCE(v_email_verified, FALSE) OR v_email_verified_at IS NULL THEN
    RAISE EXCEPTION 'T9.1c FAILED: email verification state not persisted (ev_used=%, verified=%, verified_at=%)',
      v_ev_used, v_email_verified, v_email_verified_at;
  END IF;

  SELECT revocation_reason INTO v_rev_reason FROM public.user_sessions WHERE user_id = 't2b3-own-a' AND revoked_at IS NOT NULL LIMIT 1;
  IF v_rev_reason IS DISTINCT FROM 'org_blocked_by_platform' THEN
    RAISE EXCEPTION 'T9.2f FAILED: tenant A session not revoked with org_blocked_by_platform (got %)', v_rev_reason;
  END IF;

  SELECT revocation_reason INTO v_rev_reason FROM public.user_sessions WHERE user_id = 't2b3-own-b' AND revoked_at IS NOT NULL LIMIT 1;
  SELECT status INTO v_ctr_status FROM public.subscription_contracts WHERE id = 'ctr-t2b3-b-1';
  IF v_rev_reason IS DISTINCT FROM 'org_contract_ended' OR v_ctr_status IS DISTINCT FROM 'expired' THEN
    RAISE EXCEPTION 'T9.2g FAILED: end_contract post-state mismatch (reason=%, contract=%)', v_rev_reason, v_ctr_status;
  END IF;

  SELECT revocation_reason INTO v_rev_reason FROM public.user_sessions WHERE user_id = 't2b3-own-d' AND revoked_at IS NOT NULL LIMIT 1;
  SELECT status INTO v_ctr_status FROM public.subscription_contracts WHERE id = 'ctr-t2b3-d-1';
  IF v_rev_reason IS DISTINCT FROM 'org_cancelled_by_platform' OR v_ctr_status IS DISTINCT FROM 'cancelled' THEN
    RAISE EXCEPTION 'T9.2h FAILED: cancel post-state mismatch (reason=%, contract=%)', v_rev_reason, v_ctr_status;
  END IF;

  SELECT * INTO v_sub_c FROM public.subscriptions WHERE id = 't2b3-sub-c';
  SELECT revocation_reason INTO v_rev_reason FROM public.user_sessions WHERE user_id = 't2b3-own-c' AND revoked_at IS NOT NULL LIMIT 1;
  IF v_sub_c.status IS DISTINCT FROM 'pending_payment' OR NOT v_sub_c.access_blocked OR v_rev_reason IS DISTINCT FROM 'org_payment_overdue' THEN
    RAISE EXCEPTION 'T9.3b FAILED: overdue manual payment post-state mismatch (sub_status=%, blocked=%, reason=%)',
      v_sub_c.status, v_sub_c.access_blocked, v_rev_reason;
  END IF;
END $$;

ROLLBACK;

-- 9.2 Renewal & upgrade checkout intent creation + supersession under billing_create_checkout_intent
BEGIN;
RESET ROLE;
SET LOCAL ROLE focus_migrator;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public._db_context_keys WHERE purpose = 'context_mac' AND status = 'active') THEN
    PERFORM public.auth_rotate_context_key(FALSE);
  END IF;
END $$;

RESET ROLE;
SET LOCAL ROLE focus_definer;
DO $$
BEGIN
  INSERT INTO public.organizations (
    id, name, slug, domain, subscription_plan, subscription_status, seat_limit, monthly_price_estimate
  ) VALUES ('t2b3-org-chk', 'Stage2B3 Checkout Org', 't2b3-org-chk', 'work', 'FOCUS Growth', 'active', 100, 449.00);

  INSERT INTO public.subscriptions (
    id, organization_id, plan_tier, plan_name, status, payment_status, billing_cycle,
    seat_limit, included_seats, additional_purchased_seats, monthly_price_usd, contract_price_usd,
    start_date, end_date
  ) VALUES (
    't2b3-sub-chk', 't2b3-org-chk', 'growth', 'FOCUS Growth', 'active', 'paid', 'monthly',
    100, 100, 0, 449.00, 449.00, NOW() - INTERVAL '10 days', NOW() + INTERVAL '20 days'
  );

  INSERT INTO public.users (
    id, organization_id, email, display_name, role, domain, status, password_hash, is_root_super_admin
  ) VALUES ('t2b3-own-chk', 't2b3-org-chk', 'chk92@t2b3.test', 'Checkout Owner 92', 'work:owner', 'work', 'active', 'hash', FALSE);

  PERFORM public._auth_insert_session_internal(
    encode(public.digest(convert_to('raw-token-t2b3-chk-00001', 'UTF8'), 'sha256'), 'hex'),
    't2b3-own-chk', 't2b3-org-chk', 'work', 'work:owner', FALSE, NOW() + INTERVAL '1 day', NOW() + INTERVAL '1 day'
  );
END $$;

RESET ROLE;
SET LOCAL ROLE focus_app_runtime;
DO $$
DECLARE
  v_res RECORD;
  v_status TEXT;
  v_superseded_by TEXT;
BEGIN
  PERFORM * FROM public.auth_init_session_context('raw-token-t2b3-chk-00001');

  SELECT * INTO v_res FROM public.billing_create_checkout_intent(
    'chk-t2b3-ren-1', 't2b3-org-chk', 'renewal', 'growth', 'monthly', NULL, 'stripe', 'Initial monthly renewal intent'
  );
  IF v_res.intent_kind IS DISTINCT FROM 'renewal' OR v_res.expected_amount_usd <> 449.00 THEN
    RAISE EXCEPTION 'T9.6a FAILED: renewal intent returned kind=% amount=%', v_res.intent_kind, v_res.expected_amount_usd;
  END IF;

  SELECT * INTO v_res FROM public.billing_create_checkout_intent(
    'chk-t2b3-ren-2', 't2b3-org-chk', 'renewal', 'growth', 'annual', NULL, 'stripe', 'Superseding annual renewal intent'
  );
  SELECT status, superseded_by_intent_id INTO v_status, v_superseded_by
  FROM public.billing_checkout_intents WHERE id = 'chk-t2b3-ren-1';
  IF v_status IS DISTINCT FROM 'superseded' OR v_superseded_by IS DISTINCT FROM 'chk-t2b3-ren-2' THEN
    RAISE EXCEPTION 'T9.6b FAILED: renewal supersession mismatch (status=%, superseded_by=%)', v_status, v_superseded_by;
  END IF;

  SELECT * INTO v_res FROM public.billing_create_checkout_intent(
    'chk-t2b3-upg-3', 't2b3-org-chk', 'plan_upgrade', 'enterprise', 'monthly', NULL, 'stripe', 'Upgrade superseding pending renewal'
  );
  SELECT status, superseded_by_intent_id INTO v_status, v_superseded_by
  FROM public.billing_checkout_intents WHERE id = 'chk-t2b3-ren-2';
  IF v_status IS DISTINCT FROM 'superseded' OR v_superseded_by IS DISTINCT FROM 'chk-t2b3-upg-3' THEN
    RAISE EXCEPTION 'T9.6c FAILED: upgrade supersession over renewal failed (status=%, superseded_by=%)', v_status, v_superseded_by;
  END IF;
END $$;

ROLLBACK;

-- ============================================================================
-- TEST GROUP 10: Migration 014 Read-Only subscription_payments Dedup &
--                Migration 015 Hardened runtime_app_state Isolation
-- ============================================================================
BEGIN;

RESET ROLE;
SET LOCAL ROLE focus_migrator;
DO $$
DECLARE
  v_rev BIGINT;
BEGIN
  IF has_table_privilege('focus_definer', 'public.subscription_payments', 'UPDATE')
     OR has_table_privilege('focus_definer', 'public.subscription_payments', 'DELETE')
     OR has_table_privilege('focus_app_runtime', 'public.subscription_payments', 'UPDATE')
     OR has_table_privilege('focus_webhook_runtime', 'public.subscription_payments', 'UPDATE') THEN
    RAISE EXCEPTION 'T10.1 FAILED: UPDATE/DELETE privilege leaked on public.subscription_payments';
  END IF;

  IF has_table_privilege('focus_app_runtime', 'public.focus_runtime_state', 'SELECT')
     OR has_table_privilege('focus_app_runtime', 'public.focus_runtime_state', 'INSERT')
     OR has_table_privilege('focus_app_runtime', 'public.focus_runtime_state', 'UPDATE') THEN
    RAISE EXCEPTION 'T10.2 FAILED: focus_app_runtime holds direct privilege on public.focus_runtime_state';
  END IF;

  IF has_function_privilege('focus_app_runtime', 'public.runtime_app_state_load(TEXT)', 'EXECUTE')
     OR has_function_privilege('focus_app_runtime', 'public.runtime_app_state_save(TEXT, BIGINT, JSONB)', 'EXECUTE')
     OR has_function_privilege('focus_migrator', 'public.runtime_app_state_load(TEXT)', 'EXECUTE')
     OR has_function_privilege('focus_migrator', 'public.runtime_app_state_save(TEXT, BIGINT, JSONB)', 'EXECUTE') THEN
    RAISE EXCEPTION 'T10.3 FAILED: runtime_app_state_* still executable after Stage 2B.9 decommission';
  END IF;
END $$;

RESET ROLE;
SET LOCAL ROLE focus_app_runtime;
DO $$
BEGIN
  BEGIN
    PERFORM * FROM public.runtime_app_state_save('t10_runtime_key', 0, '{"step":1}'::jsonb);
    RAISE EXCEPTION 'T10.4a FAILED: decommissioned runtime_app_state_save succeeded';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM * FROM public.runtime_app_state_load('t10_runtime_key');
    RAISE EXCEPTION 'T10.4b FAILED: decommissioned runtime_app_state_load succeeded';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;
END $$;

ROLLBACK;

-- ============================================================================
-- TEST GROUP 11: Stage 2B.9 Relational Runtime RPCs & Root Identity Enforcement
-- ============================================================================
BEGIN;

RESET ROLE;
SET LOCAL ROLE focus_migrator;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public._db_context_keys WHERE purpose = 'context_mac' AND status = 'active') THEN
    PERFORM public.auth_rotate_context_key(FALSE);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.schema_migrations WHERE version = 16) THEN
    RAISE EXCEPTION 'T11.1 FAILED: Migration 016 missing from schema_migrations';
  END IF;
END $$;

RESET ROLE;
SET LOCAL ROLE focus_app_runtime;
DO $$
DECLARE
  v_sync RECORD;
  v_policy RECORD;
  v_reg RECORD;
  v_mem RECORD;
  v_login RECORD;
  v_sess RECORD;
  v_sess_hash TEXT := encode(pg_catalog.sha256(convert_to('raw-t11-biz-owner-token-001', 'UTF8')), 'hex');
  v_mem_hash TEXT := encode(pg_catalog.sha256(convert_to('raw-t11-member-token-000001', 'UTF8')), 'hex');
  v_root_hash TEXT := encode(pg_catalog.sha256(convert_to('raw-t11-root-token-00000001', 'UTF8')), 'hex');
BEGIN
  -- 11.2 Official Root Platform Owner sync idempotency & non-destructive password preservation
  SELECT * INTO v_sync FROM public.auth_provision_or_sync_root_owner(
    'noamiosefi@gmail.com', 'Noam Iosefi', 'ioni2010', '$scrypt$test$root_hash_v1', TRUE, FALSE
  );
  IF NOT v_sync.out_provisioned OR v_sync.out_email <> 'noamiosefi@gmail.com' THEN
    RAISE EXCEPTION 'T11.2a FAILED: Root owner sync did not provision official account';
  END IF;

  -- Second sync with different password & p_force_password_update = FALSE must preserve password & avoid duplicate
  SELECT * INTO v_sync FROM public.auth_provision_or_sync_root_owner(
    'noamiosefi@gmail.com', 'Noam Iosefi', 'ioni2010', '$scrypt$test$ignored_overwrite', TRUE, FALSE
  );
  SELECT * INTO v_login FROM public.auth_begin_login_verification_v2('noamiosefi@gmail.com');
  IF v_login.password_hash <> '$scrypt$test$root_hash_v1' OR v_login.identification_code <> 'ioni2010' OR NOT v_login.is_root_super_admin THEN
    RAISE EXCEPTION 'T11.2b FAILED: Root owner password/identity altered on repeat sync';
  END IF;

  SELECT * INTO v_policy FROM public.auth_get_runtime_policy();
  IF v_policy.setup_required OR v_policy.official_root_owner_email <> 'noamiosefi@gmail.com' OR v_policy.official_root_owner_identification_code <> 'ioni2010' THEN
    RAISE EXCEPTION 'T11.2c FAILED: Runtime policy mismatch after root owner sync';
  END IF;

  -- 11.3 Atomic self-serve business owner & member registration under reserved-root protection
  BEGIN
    PERFORM * FROM public.auth_register_business_owner_atomic(
      't11-org-bad', 'Spoofed Org', 'work', 'IL', 'USD', 'Asia/Jerusalem',
      'usr-t11-bad', 'Attacker', 'noamiosefi@gmail.com', '+972500000000', 'hash',
      FALSE, 'growth', 'monthly', 100, v_sess_hash, NOW() + INTERVAL '1 day'
    );
    RAISE EXCEPTION 'T11.3a FAILED: Allowed registering reserved root email as business owner';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;

  SELECT * INTO v_reg FROM public.auth_register_business_owner_atomic(
    't11-org-1', 'Stage 2B9 Corp', 'work', 'IL', 'USD', 'Asia/Jerusalem',
    'usr-t11-own-1', 'T11 Owner', 'owner-t11@example.test', NULL, '$scrypt$test$own',
    FALSE, 'growth', 'monthly', 100, v_sess_hash, NOW() + INTERVAL '1 day'
  );
  IF v_reg.out_organization_id <> 't11-org-1' OR v_reg.out_role <> 'work:owner' THEN
    RAISE EXCEPTION 'T11.3b FAILED: Business owner atomic registration mismatch';
  END IF;

  SELECT * INTO v_mem FROM public.auth_register_member_atomic(
    't11-org-1', 'usr-t11-emp-1', 'emp-t11@example.test', 'T11 Employee',
    'work:employee', '$scrypt$test$emp', v_mem_hash, NOW() + INTERVAL '1 day', 50, TRUE
  );
  IF v_mem.out_user_id <> 'usr-t11-emp-1' OR v_mem.out_role <> 'work:employee' THEN
    RAISE EXCEPTION 'T11.3c FAILED: Member atomic registration mismatch';
  END IF;

  -- 11.4 Direct SQL privilege escalation on users.identification_code / is_root_super_admin blocked by RLS WITH CHECK
  SELECT * INTO v_sess FROM public.auth_init_session_context('raw-t11-biz-owner-token-001');
  BEGIN
    UPDATE public.users SET identification_code = 'ioni2010' WHERE id = 'usr-t11-own-1';
    RAISE EXCEPTION 'T11.4a FAILED: Non-root tenant owner set identification_code directly';
  EXCEPTION
    WHEN insufficient_privilege OR check_violation THEN NULL;
  END;

  BEGIN
    UPDATE public.users SET is_root_super_admin = TRUE WHERE id = 'usr-t11-emp-1';
    RAISE EXCEPTION 'T11.4b FAILED: Non-root tenant owner set is_root_super_admin = TRUE directly';
  EXCEPTION
    WHEN insufficient_privilege OR check_violation THEN NULL;
  END;
END $$;

-- 11.5 Complete Root login challenge & test platform_update_settings
RESET ROLE;
SET LOCAL ROLE focus_app_runtime;
DO $$
DECLARE
  v_login RECORD;
  v_root_tok TEXT := 'raw-t11-root-token-00000001';
  v_root_hash TEXT := encode(pg_catalog.sha256(convert_to('raw-t11-root-token-00000001', 'UTF8')), 'hex');
BEGIN
  SELECT * INTO v_login FROM public.auth_begin_login_verification_v2('noamiosefi@gmail.com');
  IF NOT COALESCE(v_login.has_login_mint_key, FALSE) THEN
    PERFORM * FROM public.auth_complete_login_session(
      v_login.challenge_nonce, v_login.user_id, v_root_hash, NULL, FALSE,
      NOW() + INTERVAL '1 day', NOW() + INTERVAL '7 days'
    );
    PERFORM * FROM public.auth_init_session_context(v_root_tok);
    IF NOT public.platform_update_settings('{"platformName":"FOCUS Rewards Staging"}'::jsonb) THEN
      RAISE EXCEPTION 'T11.5 FAILED: platform_update_settings returned FALSE';
    END IF;
  END IF;
END $$;

ROLLBACK;

