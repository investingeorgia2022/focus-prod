-- ============================================================================
-- FOCUS Rewards — PostgreSQL Migration 010 (Stage 2B.1):
--   Subscription Entitlement Key Parity (Starter 5 / Growth 10 / Enterprise 17),
--   Immutable Legacy Audit Archive & Custom-Permission-Safe Audit Catalog,
--   Checkout Intents & Idempotent Atomic Webhook State Machine,
--   Platform Owner Aggregate Usage & Readiness RPCs, and Distributed Rate Limiting
--
-- Strictly additive & idempotent migration preserving 001–009 history and data.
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
    RAISE EXCEPTION 'Migration 010 must execute as focus_migrator (run SET ROLE focus_migrator first). Current role: %', CURRENT_USER;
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

  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pgcrypto') THEN
    RAISE EXCEPTION 'pgcrypto extension is missing.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.schema_migrations WHERE version = 9) THEN
    RAISE EXCEPTION 'Migration 009 prerequisite missing from schema_migrations. Apply 001-009 first.';
  END IF;
END $$;

-- ============================================================================
-- 1. Canonical Platform Plan Feature Parity (Priority 1)
--    Reconciles platform_plans.features against src/server/entitlementEngine.ts:
--      - Starter:    5 canonical keys ($199/mo, $2,149/yr, 25 seats, max 5 teams)
--      - Growth:    10 canonical keys ($449/mo, $4,849/yr, 100 seats, unlimited teams)
--      - Enterprise:17 canonical keys ($899/mo, $9,709/yr, 350 seats, +$4/extra seat)
-- ============================================================================
CREATE OR REPLACE FUNCTION public._canonical_plan_features_valid(
  p_tier TEXT,
  p_features JSONB
)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
SECURITY INVOKER
SET search_path = pg_catalog
AS $$
  SELECT
    p_features IS NOT NULL
    AND pg_catalog.jsonb_typeof(p_features) = 'array'
    AND CASE p_tier
      WHEN 'starter' THEN (
        SELECT
          COUNT(*) = 5
          AND COUNT(DISTINCT elem) = 5
          AND COUNT(*) FILTER (
            WHERE elem = ANY(ARRAY[
              'focus_coins_standard',
              'standard_rewards_catalog',
              'basic_weekly_analytics',
              'privacy_d308',
              'localization_en_he_rtl'
            ])
          ) = 5
        FROM pg_catalog.jsonb_array_elements_text(p_features) AS elem
      )
      WHEN 'growth' THEN (
        SELECT
          COUNT(*) = 10
          AND COUNT(DISTINCT elem) = 10
          AND COUNT(*) FILTER (
            WHERE elem = ANY(ARRAY[
              'focus_coins_standard',
              'standard_rewards_catalog',
              'basic_weekly_analytics',
              'privacy_d308',
              'localization_en_he_rtl',
              'unlimited_teams_departments',
              'full_analytics_center',
              'csv_json_exports',
              'customized_rewards_catalog',
              'monthly_coin_budgets'
            ])
          ) = 10
        FROM pg_catalog.jsonb_array_elements_text(p_features) AS elem
      )
      WHEN 'enterprise' THEN (
        SELECT
          COUNT(*) = 17
          AND COUNT(DISTINCT elem) = 17
          AND COUNT(*) FILTER (
            WHERE elem = ANY(ARRAY[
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
          ) = 17
        FROM pg_catalog.jsonb_array_elements_text(p_features) AS elem
      )
      ELSE NOT EXISTS (
        SELECT 1
        FROM pg_catalog.jsonb_array_elements_text(p_features) AS elem
        WHERE NOT (elem = ANY(ARRAY[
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
        ]))
      )
    END;
$$;

-- Temporarily suspend FORCE RLS for migrator reconciliation inside this single transaction
ALTER TABLE public.platform_plans NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.organizations NO FORCE ROW LEVEL SECURITY;

ALTER TABLE public.platform_plans
  DROP CONSTRAINT IF EXISTS platform_plans_canonical_features_check;

INSERT INTO public.platform_plans (
  tier, name, monthly_price_usd, annual_price_usd, included_seats,
  max_teams, allows_additional_seats, per_extra_seat_usd, features, highlights, active, updated_at
) VALUES
  (
    'starter',
    'FOCUS Starter',
    199.00,
    2149.00,
    25,
    5,
    FALSE,
    0.00,
    '["focus_coins_standard","standard_rewards_catalog","basic_weekly_analytics","privacy_d308","localization_en_he_rtl"]'::jsonb,
    '["Up to 25 employee seats","Up to 5 teams","Basic weekly analytics summary","Standard rewards catalog & FocusCoins","Strict employee privacy & EN / HE RTL"]'::jsonb,
    TRUE,
    NOW()
  ),
  (
    'growth',
    'FOCUS Growth',
    449.00,
    4849.00,
    100,
    NULL,
    FALSE,
    0.00,
    '["focus_coins_standard","standard_rewards_catalog","basic_weekly_analytics","privacy_d308","localization_en_he_rtl","unlimited_teams_departments","full_analytics_center","csv_json_exports","customized_rewards_catalog","monthly_coin_budgets"]'::jsonb,
    '["Up to 100 employee seats","Unlimited teams & departments","Full analytics center + CSV & JSON exports","Customized rewards catalog & monthly coin budgets","Strict employee privacy & EN / HE RTL"]'::jsonb,
    TRUE,
    NOW()
  ),
  (
    'enterprise',
    'FOCUS Enterprise',
    899.00,
    9709.00,
    350,
    NULL,
    TRUE,
    4.00,
    '["focus_coins_standard","standard_rewards_catalog","basic_weekly_analytics","privacy_d308","localization_en_he_rtl","unlimited_teams_departments","full_analytics_center","csv_json_exports","customized_rewards_catalog","monthly_coin_budgets","multi_branch_hierarchy","enterprise_analytics","enterprise_sla_config","enterprise_department_budgets","enterprise_approval_workflows","enterprise_audit_logs","enterprise_seat_expansion"]'::jsonb,
    '["Up to 350 included seats + authorized paid expansion","Full multi-branch organizational hierarchy","Enterprise analytics & customized SLA configuration","Departmental budget controls & approval workflows","Audit logs, change history & EN / HE RTL"]'::jsonb,
    TRUE,
    NOW()
  )
ON CONFLICT (tier) DO UPDATE SET
  name = EXCLUDED.name,
  annual_price_usd = CASE
    WHEN public.platform_plans.tier = 'starter' AND public.platform_plans.monthly_price_usd = 199.00 THEN 2149.00
    WHEN public.platform_plans.tier = 'growth' AND public.platform_plans.monthly_price_usd = 449.00 THEN 4849.00
    WHEN public.platform_plans.tier = 'enterprise' AND public.platform_plans.monthly_price_usd = 899.00 THEN 9709.00
    ELSE ROUND(public.platform_plans.monthly_price_usd * 12 * 0.90)
  END,
  included_seats = EXCLUDED.included_seats,
  max_teams = EXCLUDED.max_teams,
  allows_additional_seats = EXCLUDED.allows_additional_seats,
  per_extra_seat_usd = CASE
    WHEN public.platform_plans.tier IN ('starter', 'growth') THEN 0.00
    ELSE COALESCE(NULLIF(public.platform_plans.per_extra_seat_usd, 0), 4.00)
  END,
  features = EXCLUDED.features,
  highlights = EXCLUDED.highlights,
  updated_at = NOW();

-- Reconcile any legacy/custom platform_plans rows to canonical subset before adding CHECK
UPDATE public.platform_plans
SET features = COALESCE(
  (
    SELECT jsonb_agg(elem)
    FROM jsonb_array_elements_text(features) AS elem
    WHERE elem = ANY(ARRAY[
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
  ),
  '[]'::jsonb
)
WHERE tier NOT IN ('starter', 'growth', 'enterprise')
  AND NOT public._canonical_plan_features_valid(tier, features);

ALTER TABLE public.platform_plans
  ADD CONSTRAINT platform_plans_canonical_features_check
    CHECK (public._canonical_plan_features_valid(tier, features));

-- Re-verify seat invariants defensively across all existing subscription/organization rows
UPDATE public.subscriptions s
SET
  included_seats = CASE
    WHEN s.plan_tier = 'starter' THEN 25
    WHEN s.plan_tier = 'growth' THEN 100
    ELSE 350
  END,
  additional_purchased_seats = CASE
    WHEN s.plan_tier IN ('enterprise', 'institutional', 'custom') THEN GREATEST(s.seat_limit - 350, 0)
    ELSE 0
  END,
  seat_limit = CASE
    WHEN s.plan_tier = 'starter' THEN LEAST(GREATEST(s.seat_limit, 1), 25)
    WHEN s.plan_tier = 'growth' THEN LEAST(GREATEST(s.seat_limit, 1), 100)
    ELSE GREATEST(s.seat_limit, 1)
  END
WHERE s.plan_tier IN ('starter', 'growth', 'enterprise', 'institutional', 'custom')
  AND (
    s.included_seats IS DISTINCT FROM (CASE WHEN s.plan_tier = 'starter' THEN 25 WHEN s.plan_tier = 'growth' THEN 100 ELSE 350 END)
    OR s.additional_purchased_seats IS DISTINCT FROM (CASE WHEN s.plan_tier IN ('enterprise', 'institutional', 'custom') THEN GREATEST(s.seat_limit - 350, 0) ELSE 0 END)
    OR s.seat_limit IS DISTINCT FROM (CASE WHEN s.plan_tier = 'starter' THEN LEAST(GREATEST(s.seat_limit, 1), 25) WHEN s.plan_tier = 'growth' THEN LEAST(GREATEST(s.seat_limit, 1), 100) ELSE GREATEST(s.seat_limit, 1) END)
  );

UPDATE public.organizations o
SET seat_limit = s.seat_limit
FROM public.subscriptions s
WHERE s.organization_id = o.id
  AND o.seat_limit IS DISTINCT FROM s.seat_limit;

ALTER TABLE public.platform_plans FORCE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions FORCE ROW LEVEL SECURITY;
ALTER TABLE public.organizations FORCE ROW LEVEL SECURITY;

-- ============================================================================
-- 2. Legacy Audit Archive, Webhook Outcome Idempotency & Audit Action Catalog
-- ============================================================================

-- 2.1 Immutable archive for pre-PostgreSQL JSON audit logs & bonusAuditEvents.
--     Preserves original sequence, hashes, timestamps, and raw JSON payloads verbatim
--     WITHOUT rewriting legacy hashes or claiming cryptographic continuity with `audit_logs`.
CREATE TABLE IF NOT EXISTS public.legacy_audit_archive (
  id TEXT PRIMARY KEY,
  source_collection TEXT NOT NULL CHECK (source_collection IN ('audit_logs_json', 'bonus_audit_events_json')),
  original_id TEXT NOT NULL,
  original_sequence_no BIGINT,
  organization_id TEXT NOT NULL,
  domain TEXT CHECK (domain IS NULL OR domain IN ('school', 'work', 'platform')),
  actor_id TEXT NOT NULL,
  actor_email TEXT,
  actor_name TEXT,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  resource_type TEXT,
  target_id TEXT,
  summary TEXT NOT NULL,
  audit_scope TEXT NOT NULL DEFAULT 'tenant_operational'
    CHECK (audit_scope IN ('platform_commercial', 'tenant_operational')),
  original_prev_hash TEXT,
  original_entry_hash TEXT,
  hash_format TEXT NOT NULL
    CHECK (hash_format IN ('legacy_array_v1', 'legacy_object_v1', 'bonus_object_v1', 'unhashed_legacy')),
  hash_verified_in_legacy_format BOOLEAN,
  raw_payload JSONB NOT NULL,
  original_created_at TIMESTAMPTZ NOT NULL,
  archived_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  archive_batch_id TEXT NOT NULL,
  integrity_note TEXT NOT NULL DEFAULT 'Archived verbatim from pre-PostgreSQL store; independent from live audit_logs hash chain.',
  UNIQUE (source_collection, original_id)
);

CREATE INDEX IF NOT EXISTS idx_legacy_audit_org_created
  ON public.legacy_audit_archive (organization_id, original_created_at DESC);
CREATE INDEX IF NOT EXISTS idx_legacy_audit_scope_created
  ON public.legacy_audit_archive (audit_scope, original_created_at DESC);
CREATE INDEX IF NOT EXISTS idx_legacy_audit_batch
  ON public.legacy_audit_archive (archive_batch_id);

CREATE OR REPLACE FUNCTION public.prevent_legacy_audit_archive_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  RAISE EXCEPTION 'legacy_audit_archive is immutable and cannot be modified or deleted.';
END;
$$;

DROP TRIGGER IF EXISTS trg_legacy_audit_archive_immutable ON public.legacy_audit_archive;
CREATE TRIGGER trg_legacy_audit_archive_immutable
  BEFORE UPDATE OR DELETE ON public.legacy_audit_archive
  FOR EACH ROW EXECUTE FUNCTION public.prevent_legacy_audit_archive_mutation();

ALTER TABLE public.legacy_audit_archive ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.legacy_audit_archive FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS legacy_audit_archive_isolation_policy ON public.legacy_audit_archive;
CREATE POLICY legacy_audit_archive_isolation_policy ON public.legacy_audit_archive
  USING (
    CURRENT_USER IN ('focus_definer', 'focus_migrator')
    OR (
      NOT public.app_is_platform_owner()
      AND organization_id = public.app_current_org_id()
    )
  )
  WITH CHECK (
    CURRENT_USER IN ('focus_definer', 'focus_migrator')
  );

-- 2.2 Track idempotent webhook outcome application directly on payment_webhook_events
ALTER TABLE IF EXISTS public.payment_webhook_events
  ADD COLUMN IF NOT EXISTS applied_outcome_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS outcome_status TEXT;

-- 2.2b Durable Checkout Intent Registry (Enforces Global Intent ID Uniqueness & 24h TTL)
--      Preserves full historical record of activated, expired, cancelled, and superseded IDs
--      so stale or replayed checkout IDs can never be reused or hijacked.
CREATE TABLE IF NOT EXISTS public.billing_checkout_intents (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  subscription_id TEXT NOT NULL REFERENCES public.subscriptions(id) ON DELETE CASCADE,
  intent_kind TEXT NOT NULL CHECK (intent_kind IN ('plan_upgrade', 'seat_expansion', 'renewal')),
  provider TEXT NOT NULL CHECK (provider IN ('stripe', 'paddle', 'tranzila')),
  target_plan_tier TEXT NOT NULL,
  billing_cycle TEXT NOT NULL CHECK (billing_cycle IN ('monthly', 'quarterly', 'annual')),
  requested_seat_limit INTEGER NOT NULL CHECK (requested_seat_limit >= 1),
  additional_seats INTEGER NOT NULL DEFAULT 0 CHECK (additional_seats >= 0),
  expected_amount_usd NUMERIC(12, 2) NOT NULL CHECK (expected_amount_usd >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL CHECK (status IN ('pending_payment', 'activated', 'expired', 'cancelled', 'superseded')),
  superseded_by_intent_id TEXT,
  activated_by_event_id TEXT,
  activated_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL,
  requested_by_id TEXT NOT NULL,
  requested_by_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_billing_checkout_intents_org_created
  ON public.billing_checkout_intents (organization_id, created_at DESC);

-- Guarantee at most one active pending upgrade/renewal intent per subscription at any instant
CREATE UNIQUE INDEX IF NOT EXISTS idx_billing_intents_one_active_upgrade_per_sub
  ON public.billing_checkout_intents (subscription_id)
  WHERE status = 'pending_payment' AND intent_kind IN ('plan_upgrade', 'renewal');

ALTER TABLE public.billing_checkout_intents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_checkout_intents FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS billing_checkout_intents_tenant_policy ON public.billing_checkout_intents;
CREATE POLICY billing_checkout_intents_tenant_policy ON public.billing_checkout_intents
  USING (
    CURRENT_USER = 'focus_definer'
    OR public.app_is_platform_owner()
    OR organization_id = public.app_current_org_id()
  )
  WITH CHECK (
    CURRENT_USER = 'focus_definer'
  );

-- 2.3 Extend audit_action_catalog with explicit delegable custom-permission allowlist
--     (NEVER broadens allowed_actor_roles to bypass users.custom_permissions)
ALTER TABLE public.audit_action_catalog NO FORCE ROW LEVEL SECURITY;

ALTER TABLE IF EXISTS public.audit_action_catalog
  ADD COLUMN IF NOT EXISTS delegable_custom_permissions TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

ALTER TABLE public.audit_action_catalog
  DROP CONSTRAINT IF EXISTS audit_action_catalog_emitter_class_check;

ALTER TABLE public.audit_action_catalog
  ADD CONSTRAINT audit_action_catalog_emitter_class_check CHECK (
    emitter_class IN (
      'internal_bootstrap',
      'internal_onboarding',
      'internal_auth',
      'internal_webhook',
      'internal_security',
      'authenticated',
      'authenticated_self',
      'authenticated_security'
    )
  );

INSERT INTO public.audit_action_catalog (
  action_code, audit_scope, emitter_class, allowed_actor_roles, require_matching_org, description, delegable_custom_permissions
) VALUES
  -- Legacy ETL archive marker (migrator / internal bootstrap only)
  ('PLATFORM_LEGACY_ARCHIVE_IMPORTED', 'platform_commercial', 'internal_bootstrap', ARRAY['platform:platform_admin'], TRUE, 'Pre-PostgreSQL legacy audit archive sealed', ARRAY[]::TEXT[]),

  -- Security & authentication lifecycle completions
  ('AUTH_LOGIN_LOCKED', 'platform_commercial', 'internal_auth', ARRAY['platform:platform_admin','school:student','school:teacher','school:branch_admin','school:admin','work:employee','work:customer','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Account temporarily locked after repeated invalid login attempts', ARRAY[]::TEXT[]),
  ('AUTH_PASSWORD_CHANGED', 'tenant_operational', 'authenticated_self', ARRAY['platform:platform_admin','school:student','school:teacher','school:branch_admin','school:admin','work:employee','work:customer','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Authenticated user changed own password', ARRAY[]::TEXT[]),

  -- Commercial checkout intent & scheduled downgrade lifecycle
  ('BUSINESS_CHECKOUT_INITIATED', 'platform_commercial', 'authenticated', ARRAY['work:owner','school:admin','platform:platform_admin'], FALSE, 'Checkout or seat-expansion payment intent initiated', ARRAY[]::TEXT[]),
  ('BUSINESS_SUBSCRIPTION_SCHEDULED_CHANGE', 'platform_commercial', 'authenticated', ARRAY['work:owner','school:admin','platform:platform_admin'], FALSE, 'Subscription plan downgrade scheduled for renewal boundary', ARRAY[]::TEXT[]),

  -- Webhook-only billing state transitions (focus_webhook_runtime ONLY)
  ('BILLING_WEBHOOK_SEATS_ACTIVATED', 'platform_commercial', 'internal_webhook', ARRAY['platform:platform_admin'], FALSE, 'Enterprise additional seat pack activated after verified webhook payment', ARRAY[]::TEXT[]),
  ('BILLING_WEBHOOK_UPGRADE_ACTIVATED', 'platform_commercial', 'internal_webhook', ARRAY['platform:platform_admin'], FALSE, 'Pending subscription upgrade activated after verified webhook payment', ARRAY[]::TEXT[]),
  ('BILLING_WEBHOOK_DOWNGRADE_APPLIED', 'platform_commercial', 'internal_webhook', ARRAY['platform:platform_admin'], FALSE, 'Scheduled subscription downgrade applied at verified renewal', ARRAY[]::TEXT[]),
  ('BILLING_WEBHOOK_SEATS_REVERSED', 'platform_commercial', 'internal_webhook', ARRAY['platform:platform_admin'], FALSE, 'Additional Enterprise seats reversed after verified refund webhook', ARRAY[]::TEXT[]),

  -- Internal-security entitlement violation audit transitions (focus_definer RPCs ONLY)
  ('ENTITLEMENT_VIOLATION_RECORDED', 'platform_commercial', 'internal_security', ARRAY['platform:platform_admin','school:student','school:teacher','school:branch_admin','school:admin','work:employee','work:customer','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Entitlement or capacity violation recorded by server guard', ARRAY[]::TEXT[]),
  ('ENTITLEMENT_VIOLATION_RESOLVED', 'platform_commercial', 'internal_security', ARRAY['platform:platform_admin'], FALSE, 'Entitlement violation resolved by active Platform Owner', ARRAY[]::TEXT[])
ON CONFLICT (action_code) DO UPDATE SET
  audit_scope = EXCLUDED.audit_scope,
  emitter_class = EXCLUDED.emitter_class,
  allowed_actor_roles = EXCLUDED.allowed_actor_roles,
  require_matching_org = EXCLUDED.require_matching_org,
  description = EXCLUDED.description,
  delegable_custom_permissions = EXCLUDED.delegable_custom_permissions;

-- Attach strict delegable_custom_permissions ONLY where granular delegation is supported by backend policy
UPDATE public.audit_action_catalog SET delegable_custom_permissions = ARRAY['bonus:manage_settings']
  WHERE action_code = 'bonus:settings_updated';
UPDATE public.audit_action_catalog SET delegable_custom_permissions = ARRAY['bonus:manage_budgets']
  WHERE action_code IN ('bonus:budget_created', 'bonus:budget_updated', 'bonus:budget_allocation_saved');
UPDATE public.audit_action_catalog SET delegable_custom_permissions = ARRAY['bonus:distribute']
  WHERE action_code IN ('bonus:distribution_status_updated', 'bonus:payroll_exported');
UPDATE public.audit_action_catalog SET delegable_custom_permissions = ARRAY['bonus:approve_final', 'bonus:review_hr', 'bonus:review_manager']
  WHERE action_code IN (
    'bonus:recommendation_approve',
    'bonus:recommendation_reject',
    'bonus:recommendation_return_for_revision',
    'bonus:recommendation_modify_amount',
    'bonus:recommendation_request_verification'
  );
UPDATE public.audit_action_catalog SET delegable_custom_permissions = ARRAY['org:edit_settings']
  WHERE action_code = 'ORG_CONFIG_UPDATE';
UPDATE public.audit_action_catalog SET delegable_custom_permissions = ARRAY['org:manage_teams', 'users:manage_teams']
  WHERE action_code IN ('STRUCTURE_CREATE', 'STRUCTURE_UPDATE');
UPDATE public.audit_action_catalog SET delegable_custom_permissions = ARRAY['rewards:create', 'rewards:edit', 'rewards:delete']
  WHERE action_code IN ('REWARD_CATEGORY_CREATE', 'REWARD_CATEGORY_UPDATE', 'REWARD_CATEGORY_DEACTIVATE', 'REWARD_CATEGORY_DELETE');
UPDATE public.audit_action_catalog SET delegable_custom_permissions = ARRAY['users:edit']
  WHERE action_code = 'ADMIN_USER_UPDATE';

ALTER TABLE public.audit_action_catalog FORCE ROW LEVEL SECURITY;

-- 2.4 Update RLS policies so focus_definer RPCs can enforce rules under FORCE RLS
--     without opening tenant isolation or Platform Owner privacy walls.
DROP POLICY IF EXISTS schema_migrations_migrator_policy ON public.schema_migrations;
CREATE POLICY schema_migrations_migrator_policy ON public.schema_migrations
  USING (CURRENT_USER IN ('focus_migrator', 'focus_definer'))
  WITH CHECK (CURRENT_USER = 'focus_migrator');

DROP POLICY IF EXISTS tenant_ops_isolation_policy ON public.structures;
CREATE POLICY tenant_ops_isolation_policy ON public.structures
  USING (
    CURRENT_USER = 'focus_definer'
    OR (
      NOT public.app_is_platform_owner()
      AND organization_id = public.app_current_org_id()
    )
  )
  WITH CHECK (
    NOT public.app_is_platform_owner()
    AND organization_id = public.app_current_org_id()
  );

-- Seat purchases: Platform Owner & owning tenant have SELECT visibility;
-- ALL writes are restricted exclusively to trusted focus_definer billing RPCs.
DROP POLICY IF EXISTS rls_seat_purchases_tenant ON public.additional_seat_purchases;
CREATE POLICY rls_seat_purchases_tenant ON public.additional_seat_purchases
  USING (
    CURRENT_USER = 'focus_definer'
    OR public.app_is_platform_owner()
    OR organization_id = public.app_current_org_id()
  )
  WITH CHECK (
    CURRENT_USER = 'focus_definer'
  );

-- Entitlement violations: owning tenant may SELECT own violations;
-- Platform Owner MUST read via redacted platform_list_entitlement_violations() RPC;
-- ALL writes are restricted exclusively to focus_definer security/resolution RPCs.
DROP POLICY IF EXISTS rls_entitlement_violations_tenant ON public.entitlement_violations;
CREATE POLICY rls_entitlement_violations_tenant ON public.entitlement_violations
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

-- ============================================================================
-- 3. Multi-Instance PostgreSQL Rate-Limit Table (Priority 4)
--    Protected by FORCE RLS (focus_definer ONLY; no direct runtime DML).
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.rate_limit_buckets (
  bucket_key TEXT PRIMARY KEY,
  window_started_at TIMESTAMPTZ NOT NULL,
  request_count INTEGER NOT NULL CHECK (request_count >= 0),
  expires_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_rate_limit_buckets_expires
  ON public.rate_limit_buckets (expires_at);

ALTER TABLE public.rate_limit_buckets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_limit_buckets FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS definer_private_only_policy ON public.rate_limit_buckets;
CREATE POLICY definer_private_only_policy ON public.rate_limit_buckets
  USING (CURRENT_USER = 'focus_definer')
  WITH CHECK (CURRENT_USER = 'focus_definer');

-- ============================================================================
-- 4. SECURITY DEFINER RPCs (Owned Exclusively by focus_definer)
-- ============================================================================
GRANT CREATE ON SCHEMA public TO focus_definer;
SET LOCAL ROLE focus_definer;

-- 4.1 Custom-permission-safe _audit_append_internal & audit_append_authenticated_event
CREATE OR REPLACE FUNCTION public._audit_append_internal(
  p_audit_id TEXT,
  p_organization_id TEXT,
  p_domain TEXT,
  p_actor_id TEXT,
  p_actor_email TEXT,
  p_actor_role TEXT,
  p_action TEXT,
  p_target_id TEXT,
  p_summary TEXT,
  p_resource_type TEXT DEFAULT NULL,
  p_security_context JSONB DEFAULT NULL
)
RETURNS TABLE (
  audit_id TEXT,
  sequence_no BIGINT,
  entry_hash TEXT,
  audit_scope TEXT,
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_cat public.audit_action_catalog%ROWTYPE;
  v_head public.audit_chain_head%ROWTYPE;
  v_actor_perms JSONB;
  v_delegated_ok BOOLEAN := FALSE;
  v_next_seq BIGINT;
  v_ts TIMESTAMPTZ;
  v_created_iso TEXT;
  v_payload TEXT;
  v_hash TEXT;
  v_clean_id TEXT;
  v_clean_org TEXT;
  v_clean_actor TEXT;
  v_clean_email TEXT;
  v_clean_role TEXT;
  v_clean_summary TEXT;
  v_effective_scope TEXT;
BEGIN
  v_clean_id := NULLIF(BTRIM(COALESCE(p_audit_id, '')), '');
  IF v_clean_id IS NULL THEN
    v_clean_id := 'aud-' || encode(public.gen_random_bytes(8), 'hex');
  END IF;

  v_clean_org := NULLIF(BTRIM(COALESCE(p_organization_id, '')), '');
  v_clean_actor := NULLIF(BTRIM(COALESCE(p_actor_id, '')), '');
  v_clean_email := COALESCE(BTRIM(p_actor_email), '');
  v_clean_role := NULLIF(BTRIM(COALESCE(p_actor_role, '')), '');
  v_clean_summary := COALESCE(p_summary, '');

  IF v_clean_org IS NULL OR v_clean_actor IS NULL OR v_clean_role IS NULL THEN
    RAISE EXCEPTION 'INVALID_AUDIT_METADATA' USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_cat
  FROM public.audit_action_catalog c
  WHERE c.action_code = p_action;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'UNAUTHORIZED_AUDIT_ACTION: %', COALESCE(p_action, '<null>') USING ERRCODE = '42501';
  END IF;

  IF NOT (v_clean_role = ANY(v_cat.allowed_actor_roles)) THEN
    -- Only check delegated custom permissions for supervisory tenant roles when explicitly configured on the catalog action
    IF COALESCE(array_length(v_cat.delegable_custom_permissions, 1), 0) > 0
       AND v_clean_role IN ('work:admin', 'work:branch_admin', 'work:manager', 'school:branch_admin', 'school:teacher') THEN
      SELECT u.custom_permissions
      INTO v_actor_perms
      FROM public.users u
      WHERE u.id = v_clean_actor
        AND u.organization_id = v_clean_org
        AND u.role = v_clean_role
        AND u.status = 'active';

      IF v_actor_perms IS NOT NULL THEN
        v_delegated_ok :=
          EXISTS (
            SELECT 1
            FROM jsonb_array_elements_text(COALESCE(v_actor_perms->'granted', '[]'::jsonb)) AS g(perm)
            WHERE g.perm = ANY(v_cat.delegable_custom_permissions)
          )
          AND NOT EXISTS (
            SELECT 1
            FROM jsonb_array_elements_text(COALESCE(v_actor_perms->'restricted', '[]'::jsonb)) AS r(perm)
            WHERE r.perm = ANY(v_cat.delegable_custom_permissions)
          );
      END IF;
    END IF;

    IF NOT v_delegated_ok THEN
      RAISE EXCEPTION 'UNAUTHORIZED_AUDIT_ACTOR_ROLE: % for action %', v_clean_role, p_action USING ERRCODE = '42501';
    END IF;
  END IF;

  v_effective_scope := CASE
    WHEN v_cat.emitter_class IN ('internal_auth', 'authenticated_self')
         AND v_clean_role = 'platform:platform_admin'
      THEN 'platform_commercial'
    ELSE v_cat.audit_scope
  END;

  -- Lock global chain head FOR UPDATE so concurrent transactions serialize gap-free
  SELECT *
  INTO v_head
  FROM public.audit_chain_head h
  WHERE h.id = 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'AUDIT_CHAIN_HEAD_NOT_INITIALIZED' USING ERRCODE = '55000';
  END IF;

  v_next_seq := v_head.last_sequence + 1;
  v_ts := date_trunc('milliseconds', clock_timestamp());
  v_created_iso := to_char(v_ts AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');

  v_payload := '['
    || v_next_seq::TEXT || ','
    || to_json(v_head.last_entry_hash)::TEXT || ','
    || to_json(v_clean_id)::TEXT || ','
    || to_json(v_clean_org)::TEXT || ','
    || to_json(v_clean_actor)::TEXT || ','
    || to_json(v_clean_role)::TEXT || ','
    || to_json(p_action)::TEXT || ','
    || to_json(COALESCE(p_target_id, ''))::TEXT || ','
    || to_json(v_clean_summary)::TEXT || ','
    || to_json(v_created_iso)::TEXT
    || ']';
  v_hash := encode(public.digest(convert_to(v_payload, 'UTF8'), 'sha256'), 'hex');

  INSERT INTO public.audit_logs (
    id, sequence_no, organization_id, domain, actor_id, actor_email, actor_role,
    action, resource_type, target_id, summary, security_context, audit_scope,
    prev_hash, entry_hash, created_at
  ) VALUES (
    v_clean_id, v_next_seq, v_clean_org, p_domain, v_clean_actor, v_clean_email, v_clean_role,
    p_action, NULLIF(BTRIM(COALESCE(p_resource_type, '')), ''), p_target_id, v_clean_summary,
    p_security_context, v_effective_scope, v_head.last_entry_hash, v_hash, v_ts
  );

  UPDATE public.audit_chain_head
  SET last_sequence = v_next_seq,
      last_entry_hash = v_hash,
      updated_at = v_ts
  WHERE id = 1;

  RETURN QUERY SELECT v_clean_id, v_next_seq, v_hash, v_effective_scope, v_ts;
END;
$$;

CREATE OR REPLACE FUNCTION public.audit_append_authenticated_event(
  p_action TEXT,
  p_target_organization_id TEXT DEFAULT NULL,
  p_target_id TEXT DEFAULT NULL,
  p_summary TEXT DEFAULT '',
  p_resource_type TEXT DEFAULT NULL,
  p_security_context JSONB DEFAULT NULL,
  p_audit_id TEXT DEFAULT NULL
)
RETURNS TABLE (
  audit_id TEXT,
  sequence_no BIGINT,
  entry_hash TEXT,
  audit_scope TEXT,
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_claim RECORD;
  v_actor public.users%ROWTYPE;
  v_cat public.audit_action_catalog%ROWTYPE;
  v_effective_org TEXT;
  v_effective_target TEXT;
  v_delegated_ok BOOLEAN := FALSE;
BEGIN
  SELECT * INTO v_claim FROM public._app_verified_claim() LIMIT 1;
  IF NOT FOUND OR v_claim.user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATED_CONTEXT_REQUIRED' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_actor
  FROM public.users u
  WHERE u.id = v_claim.user_id
    AND u.organization_id = v_claim.organization_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACTOR_NOT_FOUND' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_cat
  FROM public.audit_action_catalog c
  WHERE c.action_code = p_action;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'UNKNOWN_AUDIT_ACTION: %', COALESCE(p_action, '<null>') USING ERRCODE = '42501';
  END IF;

  IF v_cat.emitter_class NOT IN ('authenticated', 'authenticated_self', 'authenticated_security') THEN
    RAISE EXCEPTION 'ACTION_REQUIRES_INTERNAL_DEFINER_RPC: %', p_action USING ERRCODE = '42501';
  END IF;

  IF NOT (v_actor.role = ANY(v_cat.allowed_actor_roles)) THEN
    IF COALESCE(array_length(v_cat.delegable_custom_permissions, 1), 0) > 0
       AND v_actor.role IN ('work:admin', 'work:branch_admin', 'work:manager', 'school:branch_admin', 'school:teacher')
       AND v_actor.status = 'active'
       AND v_actor.custom_permissions IS NOT NULL THEN
      v_delegated_ok :=
        EXISTS (
          SELECT 1
          FROM jsonb_array_elements_text(COALESCE(v_actor.custom_permissions->'granted', '[]'::jsonb)) AS g(perm)
          WHERE g.perm = ANY(v_cat.delegable_custom_permissions)
        )
        AND NOT EXISTS (
          SELECT 1
          FROM jsonb_array_elements_text(COALESCE(v_actor.custom_permissions->'restricted', '[]'::jsonb)) AS r(perm)
          WHERE r.perm = ANY(v_cat.delegable_custom_permissions)
        );
    END IF;

    IF NOT v_delegated_ok THEN
      RAISE EXCEPTION 'ROLE_NOT_AUTHORIZED_FOR_AUDIT_ACTION: % / %', v_actor.role, p_action USING ERRCODE = '42501';
    END IF;
  END IF;

  IF v_cat.emitter_class IN ('authenticated_self', 'authenticated_security') OR v_cat.require_matching_org THEN
    IF p_target_organization_id IS NOT NULL AND BTRIM(p_target_organization_id) <> '' AND p_target_organization_id <> v_actor.organization_id THEN
      RAISE EXCEPTION 'AUDIT_ORG_BINDING_MISMATCH' USING ERRCODE = '42501';
    END IF;
    v_effective_org := v_actor.organization_id;
  ELSE
    v_effective_org := COALESCE(NULLIF(BTRIM(p_target_organization_id), ''), v_actor.organization_id);
  END IF;

  IF v_cat.emitter_class = 'authenticated_self' THEN
    v_effective_target := v_actor.id;
  ELSE
    v_effective_target := p_target_id;
  END IF;

  RETURN QUERY
  SELECT * FROM public._audit_append_internal(
    p_audit_id,
    v_effective_org,
    v_actor.domain,
    v_actor.id,
    v_actor.email,
    v_actor.role,
    p_action,
    v_effective_target,
    p_summary,
    CASE WHEN v_cat.emitter_class = 'authenticated_security' THEN COALESCE(p_resource_type, 'security') ELSE p_resource_type END,
    p_security_context
  );
END;
$$;

-- 4.2 Redacted Platform Owner view of archived pre-PG commercial records
CREATE OR REPLACE FUNCTION public.platform_list_legacy_audit_archive(
  p_limit INTEGER DEFAULT 200,
  p_offset INTEGER DEFAULT 0
)
RETURNS TABLE (
  id TEXT,
  source_collection TEXT,
  original_id TEXT,
  original_sequence_no BIGINT,
  organization_id TEXT,
  domain TEXT,
  actor_id TEXT,
  actor_email TEXT,
  actor_role TEXT,
  action TEXT,
  resource_type TEXT,
  target_id TEXT,
  summary TEXT,
  original_prev_hash TEXT,
  original_entry_hash TEXT,
  hash_format TEXT,
  hash_verified_in_legacy_format BOOLEAN,
  original_created_at TIMESTAMPTZ,
  archived_at TIMESTAMPTZ,
  archive_batch_id TEXT,
  integrity_note TEXT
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
    l.id,
    l.source_collection,
    l.original_id,
    l.original_sequence_no,
    l.organization_id,
    l.domain,
    CASE
      WHEN l.actor_role IN ('platform:platform_admin', 'work:owner') THEN l.actor_id
      ELSE '[redacted-tenant-member]'
    END AS actor_id,
    CASE
      WHEN l.actor_role IN ('platform:platform_admin', 'work:owner') THEN l.actor_email
      ELSE '[redacted-tenant-member]'
    END AS actor_email,
    l.actor_role,
    l.action,
    l.resource_type,
    CASE
      WHEN l.actor_role IN ('platform:platform_admin', 'work:owner')
        AND COALESCE(l.resource_type, '') IN ('platform', 'organization', 'subscription', 'plan', 'contract', 'payment', 'business_invite', 'security', '')
        THEN l.target_id
      ELSE NULL::TEXT
    END AS target_id,
    CASE
      WHEN l.actor_role IN ('platform:platform_admin', 'work:owner')
        THEN regexp_replace(COALESCE(l.summary, ''), '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '[redacted-email]', 'g')
      ELSE 'Archived tenant security event (' || l.action || ')'
    END AS summary,
    l.original_prev_hash,
    l.original_entry_hash,
    l.hash_format,
    l.hash_verified_in_legacy_format,
    l.original_created_at,
    l.archived_at,
    l.archive_batch_id,
    l.integrity_note
  FROM public.legacy_audit_archive l
  WHERE l.audit_scope = 'platform_commercial'
  ORDER BY l.original_created_at DESC, l.id DESC
  LIMIT v_limit
  OFFSET v_offset;
END;
$$;

-- 4.3 Public bootstrap catalog reader (returns active official plan tiers safely)
CREATE OR REPLACE FUNCTION public.public_get_bootstrap_plans()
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
  highlights JSONB,
  active BOOLEAN,
  updated_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT
    p.tier,
    p.name,
    p.monthly_price_usd,
    p.annual_price_usd,
    p.included_seats,
    p.max_teams,
    p.allows_additional_seats,
    p.per_extra_seat_usd,
    p.features,
    p.highlights,
    p.active,
    p.updated_at
  FROM public.platform_plans p
  WHERE p.active = TRUE
    AND p.tier IN ('starter', 'growth', 'enterprise')
  ORDER BY CASE p.tier
    WHEN 'starter' THEN 1
    WHEN 'growth' THEN 2
    WHEN 'enterprise' THEN 3
    ELSE 99
  END;
$$;

-- 4.4 Internal canonical plan pricing helper (server-authoritative; never trust client prices)
CREATE OR REPLACE FUNCTION public._billing_compute_canonical_pricing(
  p_plan_tier TEXT,
  p_seat_limit INTEGER,
  p_billing_cycle TEXT
)
RETURNS TABLE (
  official_plan TEXT,
  plan_name TEXT,
  included_seats INTEGER,
  max_teams INTEGER,
  allows_additional_seats BOOLEAN,
  per_extra_seat_usd NUMERIC(10, 2),
  seat_limit INTEGER,
  extra_seats INTEGER,
  monthly_price_usd NUMERIC(12, 2),
  contract_total_usd NUMERIC(12, 2)
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_official TEXT;
  v_cycle TEXT;
  v_plan public.platform_plans%ROWTYPE;
  v_norm_seats INTEGER;
  v_extra_seats INTEGER;
  v_extra_rate NUMERIC(10, 2);
  v_base_monthly NUMERIC(12, 2);
  v_annual_base NUMERIC(12, 2);
  v_annual_extra NUMERIC(12, 2);
  v_contract_total NUMERIC(12, 2);
  v_monthly_eff NUMERIC(12, 2);
BEGIN
  v_official := CASE LOWER(BTRIM(COALESCE(p_plan_tier, 'starter')))
    WHEN 'starter' THEN 'starter'
    WHEN 'growth' THEN 'growth'
    WHEN 'enterprise' THEN 'enterprise'
    WHEN 'institutional' THEN 'enterprise'
    WHEN 'custom' THEN 'enterprise'
    ELSE NULL
  END;

  IF v_official IS NULL THEN
    RAISE EXCEPTION 'INVALID_PLAN_TIER: %', COALESCE(p_plan_tier, '<null>') USING ERRCODE = '22023';
  END IF;

  v_cycle := LOWER(BTRIM(COALESCE(p_billing_cycle, 'monthly')));
  IF v_cycle NOT IN ('monthly', 'quarterly', 'annual') THEN
    RAISE EXCEPTION 'INVALID_BILLING_CYCLE: %', COALESCE(p_billing_cycle, '<null>') USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_plan FROM public.platform_plans p WHERE p.tier = v_official;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'PLATFORM_PLAN_NOT_FOUND: %', v_official USING ERRCODE = 'P0002';
  END IF;

  v_norm_seats := GREATEST(1, COALESCE(NULLIF(p_seat_limit, 0), v_plan.included_seats));
  IF NOT v_plan.allows_additional_seats THEN
    v_norm_seats := LEAST(v_norm_seats, v_plan.included_seats);
    v_extra_seats := 0;
    v_extra_rate := 0.00;
  ELSE
    v_norm_seats := LEAST(v_norm_seats, 25000);
    v_extra_seats := GREATEST(0, v_norm_seats - v_plan.included_seats);
    v_extra_rate := COALESCE(v_plan.per_extra_seat_usd, 4.00);
  END IF;

  v_base_monthly := ROUND(v_plan.monthly_price_usd + (v_extra_seats * v_extra_rate), 2);

  IF v_cycle = 'annual' THEN
    v_annual_base := COALESCE(NULLIF(v_plan.annual_price_usd, 0), ROUND(v_plan.monthly_price_usd * 12 * 0.90));
    v_annual_extra := ROUND(v_extra_seats * v_extra_rate * 12 * 0.90);
    v_contract_total := ROUND(v_annual_base + v_annual_extra, 2);
    v_monthly_eff := ROUND(v_contract_total / 12, 0);
  ELSIF v_cycle = 'quarterly' THEN
    v_monthly_eff := v_base_monthly;
    v_contract_total := ROUND(v_base_monthly * 3, 2);
  ELSE
    v_monthly_eff := v_base_monthly;
    v_contract_total := v_base_monthly;
  END IF;

  RETURN QUERY SELECT
    v_official,
    v_plan.name,
    v_plan.included_seats,
    v_plan.max_teams,
    v_plan.allows_additional_seats,
    v_extra_rate,
    v_norm_seats,
    v_extra_seats,
    v_monthly_eff,
    v_contract_total;
END;
$$;

-- 4.5 Checkout & Seat-Expansion Intent Creation (NEVER activates entitlements pre-payment)
--     Enforces durable global intent ID uniqueness across all lifecycle states and 24h TTL.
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
  UPDATE public.billing_checkout_intents
  SET status = 'expired',
      updated_at = v_now
  WHERE subscription_id = v_sub.id
    AND status = 'pending_payment'
    AND expires_at + c_late_grace <= v_now;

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
    UPDATE public.billing_checkout_intents
    SET status = 'superseded',
        superseded_by_intent_id = v_clean_intent_id,
        updated_at = v_now
    WHERE subscription_id = v_sub.id
      AND status = 'pending_payment'
      AND intent_kind IN ('plan_upgrade', 'renewal')
    RETURNING id INTO v_superseded_id;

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
    UPDATE public.subscriptions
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
    WHERE id = v_sub.id;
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

-- 4.6 Idempotent, Contract-Aware Atomic Webhook State Machine (v2)
--     24h Expiry & Late-Delivery Policy:
--       - Intent validity window: expires_at = created_at + 24 hours.
--       - Provider payment timestamp (v_event_ts := COALESCE(p_occurred_at, v_server_now))
--         must satisfy v_event_ts <= expires_at. Payments initiated after expiry ALWAYS fail closed.
--       - If payment occurred BEFORE/AT expiry (v_event_ts <= expires_at) but webhook arrives
--         after expires_at, a bounded 1-hour verified webhook delivery grace applies
--         (v_server_now <= expires_at + INTERVAL '1 hour'). Deliveries past 1h grace ALWAYS fail closed.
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
  v_whk public.payment_webhook_events%ROWTYPE;
  v_org public.organizations%ROWTYPE;
  v_sub public.subscriptions%ROWTYPE;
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
  c_late_delivery_grace CONSTANT INTERVAL := INTERVAL '1 hour';
BEGIN
  v_provider := LOWER(BTRIM(COALESCE(p_provider, '')));
  v_event_ts := COALESCE(p_occurred_at, v_server_now);
  v_now := v_event_ts;

  IF v_provider NOT IN ('stripe', 'paddle', 'tranzila') THEN
    RAISE EXCEPTION 'INVALID_WEBHOOK_PROVIDER' USING ERRCODE = '22023';
  END IF;

  IF v_event_ts > v_server_now + INTERVAL '5 minutes' THEN
    RAISE EXCEPTION 'INVALID_WEBHOOK_EVENT_TIMESTAMP' USING ERRCODE = '22023';
  END IF;

  -- Deterministic lock order:
  -- 1) payment_webhook_events -> 2) organizations -> 3) subscriptions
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

  SELECT * INTO v_org FROM public.organizations o WHERE o.id = p_organization_id FOR UPDATE;
  SELECT * INTO v_sub FROM public.subscriptions s WHERE s.organization_id = p_organization_id FOR UPDATE;
  IF v_org.id IS NULL OR v_sub.id IS NULL THEN
    RAISE EXCEPTION 'WEBHOOK_ORG_OR_SUB_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  -- True idempotency guard: if this external event already completed outcome application, return current state without re-applying side effects
  IF v_whk.applied_outcome_at IS NOT NULL THEN
    RETURN QUERY SELECT FALSE, v_sub.status, v_sub.payment_status, 0, v_sub.seat_limit, v_sub.plan_tier;
    RETURN;
  END IF;

  v_amt := ROUND(COALESCE(p_amount_usd, 0), 2);
  v_clean_currency := COALESCE(NULLIF(UPPER(BTRIM(p_currency)), ''), UPPER(COALESCE(NULLIF(BTRIM(v_sub.currency), ''), 'USD')));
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

        IF v_intent.id IS NOT NULL THEN
          IF v_intent.provider <> v_provider THEN
            RAISE EXCEPTION 'SEAT_PURCHASE_PROVIDER_MISMATCH: expected %, got %', v_intent.provider, v_provider USING ERRCODE = '42501';
          END IF;
          IF v_clean_currency <> v_intent.currency THEN
            RAISE EXCEPTION 'SEAT_PURCHASE_CURRENCY_MISMATCH: expected %, got %', v_intent.currency, v_clean_currency USING ERRCODE = '22023';
          END IF;
          IF v_intent.status = 'expired'
             OR v_event_ts > v_intent.expires_at
             OR v_server_now > v_intent.expires_at + c_late_delivery_grace THEN
            RAISE EXCEPTION 'SEAT_PURCHASE_INTENT_EXPIRED: %', v_req_seat_id USING ERRCODE = '42501';
          END IF;
          IF v_server_now > v_intent.expires_at THEN
            v_late_delivery := TRUE;
          END IF;
        END IF;

        IF v_amt < v_seat_purchase.total_amount_usd THEN
          RAISE EXCEPTION 'INSUFFICIENT_PAYMENT_AMOUNT: expected >= %, got %', v_seat_purchase.total_amount_usd, v_amt USING ERRCODE = '22023';
        END IF;

        v_seat_delta := v_seat_purchase.seat_delta;

        UPDATE public.additional_seat_purchases
        SET payment_status = 'paid',
            provider = v_provider,
            provider_transaction_id = COALESCE(NULLIF(BTRIM(p_provider_transaction_id), ''), provider_transaction_id),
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
        -- Provider-initiated direct seat add-on (requires valid transaction dedup & canonical Enterprise rate)
        IF NULLIF(BTRIM(COALESCE(p_provider_transaction_id, '')), '') IS NOT NULL AND EXISTS (
          SELECT 1 FROM public.additional_seat_purchases sp
          WHERE sp.provider = v_provider AND sp.provider_transaction_id = BTRIM(p_provider_transaction_id)
        ) THEN
          UPDATE public.payment_webhook_events
          SET applied_outcome_at = v_server_now,
              outcome_status = v_sub.status
          WHERE id = v_whk.id;
          RETURN QUERY SELECT FALSE, v_sub.status, v_sub.payment_status, 0, v_sub.seat_limit, v_sub.plan_tier;
          RETURN;
        END IF;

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
          v_sub.billing_cycle, 'paid', v_provider, NULLIF(BTRIM(p_provider_transaction_id), ''), v_now,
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

      IF NULLIF(BTRIM(COALESCE(p_provider_transaction_id, '')), '') IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.subscription_payments sp
        WHERE sp.provider = v_provider AND sp.provider_transaction_id = BTRIM(p_provider_transaction_id)
      ) THEN
        INSERT INTO public.subscription_payments (
          id, subscription_id, organization_id, amount_usd, currency, status,
          payment_method, method, provider, provider_transaction_id, invoice_number,
          receipt_url, notes, billing_period_start, billing_period_end, due_date, paid_at,
          recorded_by_id, recorded_by_name, created_at
        ) VALUES (
          v_pay_id,
          v_sub.id, v_org.id, v_amt, v_clean_currency, 'paid',
          'card', 'card', v_provider, NULLIF(BTRIM(p_provider_transaction_id), ''), v_invoice_no,
          p_receipt_url, format('Verified %s seat expansion +%s seats (%s)', v_provider, v_seat_delta, p_external_event_id),
          v_now, COALESCE(v_sub.end_date, v_next_end), v_now, v_now,
          'system-webhook', upper(v_provider) || ' Verified Webhook', v_now
        );
      END IF;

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
        -- Explicit checkout intent ID supplied: MUST resolve strictly to an active matching pending intent.
        -- Never falls through to normal renewal on mismatch, expiry, suppression, or duplicate.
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

      IF NULLIF(BTRIM(COALESCE(p_provider_transaction_id, '')), '') IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.subscription_payments sp
        WHERE sp.provider = v_provider AND sp.provider_transaction_id = BTRIM(p_provider_transaction_id)
      ) THEN
        INSERT INTO public.subscription_payments (
          id, subscription_id, organization_id, amount_usd, currency, status,
          payment_method, method, provider, provider_transaction_id, invoice_number,
          receipt_url, notes, billing_period_start, billing_period_end, due_date, paid_at,
          recorded_by_id, recorded_by_name, created_at
        ) VALUES (
          v_pay_id,
          v_sub.id, v_org.id, v_amt, v_clean_currency, 'paid',
          'card', 'card', v_provider, NULLIF(BTRIM(p_provider_transaction_id), ''), v_invoice_no,
          p_receipt_url, format('Verified %s webhook (%s)', v_provider, p_external_event_id),
          v_base_end, v_next_end, v_now, v_now,
          'system-webhook', upper(v_provider) || ' Verified Webhook', v_now
        );
      END IF;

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

    IF NULLIF(BTRIM(COALESCE(p_provider_transaction_id, '')), '') IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.subscription_payments sp
      WHERE sp.provider = v_provider AND sp.provider_transaction_id = BTRIM(p_provider_transaction_id)
    ) THEN
      INSERT INTO public.subscription_payments (
        id, subscription_id, organization_id, amount_usd, currency, status,
        payment_method, method, provider, provider_transaction_id, invoice_number,
        notes, billing_period_start, billing_period_end, due_date,
        recorded_by_id, recorded_by_name, created_at
      ) VALUES (
        v_pay_id,
        v_sub.id, v_org.id, v_amt, v_clean_currency, 'failed',
        'card', 'card', v_provider, NULLIF(BTRIM(p_provider_transaction_id), ''), v_invoice_no,
        COALESCE(p_failure_reason, format('Verified %s payment failure', v_provider)),
        v_sub.start_date, v_sub.end_date, v_now,
        'system-webhook', upper(v_provider) || ' Verified Webhook', v_now
      );
    END IF;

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

    IF NULLIF(BTRIM(COALESCE(p_provider_transaction_id, '')), '') IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.subscription_payments sp
      WHERE sp.provider = v_provider AND sp.provider_transaction_id = BTRIM(p_provider_transaction_id)
    ) THEN
      INSERT INTO public.subscription_payments (
        id, subscription_id, organization_id, amount_usd, currency, status,
        payment_method, method, provider, provider_transaction_id, invoice_number,
        notes, billing_period_start, billing_period_end, due_date, paid_at,
        recorded_by_id, recorded_by_name, created_at
      ) VALUES (
        v_pay_id,
        v_sub.id, v_org.id, v_amt, v_clean_currency, 'refunded',
        'card', 'card', v_provider, NULLIF(BTRIM(p_provider_transaction_id), ''), v_invoice_no,
        format('Verified %s refund (%s)', v_provider, p_external_event_id),
        v_sub.start_date, v_sub.end_date, v_now, v_now,
        'system-webhook', upper(v_provider) || ' Verified Webhook', v_now
      );
    END IF;

    -- Check if refund reverses an activated additional seat pack
    v_seat_purchase.id := NULL;
    IF v_req_seat_id IS NOT NULL THEN
      SELECT * INTO v_seat_purchase
      FROM public.additional_seat_purchases sp
      WHERE sp.id = v_req_seat_id
        AND sp.organization_id = v_org.id
        AND sp.payment_status = 'paid'
      FOR UPDATE;
    ELSIF NULLIF(BTRIM(COALESCE(p_provider_transaction_id, '')), '') IS NOT NULL THEN
      SELECT * INTO v_seat_purchase
      FROM public.additional_seat_purchases sp
      WHERE sp.organization_id = v_org.id
        AND sp.provider = v_provider
        AND sp.provider_transaction_id = BTRIM(p_provider_transaction_id)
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
      'eventType', p_event_type,
      'seatLimit', v_sub.seat_limit,
      'planTier', v_sub.plan_tier,
      'lateDeliveryAccepted', v_late_delivery
    )
  );

  RETURN QUERY SELECT TRUE, v_sub.status, v_sub.payment_status, v_revoked, v_sub.seat_limit, v_sub.plan_tier;
END;
$$;

-- Keep legacy 14-arg v1 signature delegating safely to v2 with NULL p_pending_upgrade_id
-- (NEVER activates pending_upgrade when no explicit intent ID is supplied)
CREATE OR REPLACE FUNCTION public.billing_apply_verified_webhook_outcome(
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
  p_occurred_at TIMESTAMPTZ DEFAULT NOW()
)
RETURNS TABLE (
  applied BOOLEAN,
  subscription_status TEXT,
  payment_status TEXT,
  revoked_sessions INTEGER
)
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT v2.applied, v2.subscription_status, v2.payment_status, v2.revoked_sessions
  FROM public.billing_apply_verified_webhook_outcome_v2(
    p_provider, p_external_event_id, p_event_type, p_organization_id,
    p_payment_id, p_amount_usd, p_currency, p_provider_transaction_id,
    p_invoice_number, p_receipt_url, p_provider_customer_id, p_provider_subscription_id,
    p_failure_reason, p_occurred_at, NULL, NULL, NULL, NULL, NULL, FALSE, FALSE
  ) AS v2;
$$;

-- 4.7 Platform Owner Aggregate Entitlement Usage & System Readiness RPCs
--     Strictly counts ONLY (zero employee names, emails, user IDs, or structure names)
CREATE OR REPLACE FUNCTION public.platform_get_entitlement_usage_aggregates()
RETURNS TABLE (
  organization_id TEXT,
  used_seats BIGINT,
  pending_invites_count BIGINT,
  used_teams BIGINT,
  used_departments BIGINT,
  used_branches BIGINT,
  active_sessions_count BIGINT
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
    o.id AS organization_id,
    COALESCE((
      SELECT COUNT(*)::BIGINT
      FROM public.users u
      WHERE u.organization_id = o.id
        AND u.status = 'active'
        AND u.role <> 'platform:platform_admin'
    ), 0) AS used_seats,
    COALESCE((
      SELECT COUNT(DISTINCT i.user_id)::BIGINT
      FROM public.invitations i
      JOIN public.users u ON u.id = i.user_id AND u.organization_id = i.organization_id
      WHERE i.organization_id = o.id
        AND i.status = 'pending'
        AND i.used_at IS NULL
        AND i.revoked_at IS NULL
        AND i.expires_at > NOW()
        AND u.status = 'invited'
        AND u.role <> 'platform:platform_admin'
    ), 0) AS pending_invites_count,
    COALESCE((
      SELECT COUNT(*)::BIGINT
      FROM public.structures s
      WHERE s.organization_id = o.id
        AND s.structure_type IN ('team', 'classroom')
    ), 0) AS used_teams,
    COALESCE((
      SELECT COUNT(*)::BIGINT
      FROM public.structures s
      WHERE s.organization_id = o.id
        AND s.structure_type = 'department'
    ), 0) AS used_departments,
    COALESCE((
      SELECT COUNT(*)::BIGINT
      FROM public.structures s
      WHERE s.organization_id = o.id
        AND s.structure_type = 'branch'
    ), 0) AS used_branches,
    COALESCE((
      SELECT COUNT(*)::BIGINT
      FROM public.user_sessions us
      WHERE us.organization_id = o.id
        AND us.revoked_at IS NULL
        AND us.expires_at > NOW()
        AND (us.absolute_expires_at IS NULL OR us.absolute_expires_at > NOW())
    ), 0) AS active_sessions_count
  FROM public.organizations o
  WHERE o.id <> 'org-platform-root'
    AND o.domain <> 'platform';
END;
$$;

CREATE OR REPLACE FUNCTION public.platform_get_readiness_metrics()
RETURNS TABLE (
  latest_migration_version INTEGER,
  latest_migration_name TEXT,
  active_sessions_count BIGINT,
  audit_logs_count BIGINT,
  legacy_audit_archive_count BIGINT,
  audit_chain_sequence BIGINT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_mig_ver INTEGER := 0;
  v_mig_name TEXT := '';
  v_active_sessions BIGINT := 0;
  v_audit_cnt BIGINT := 0;
  v_legacy_cnt BIGINT := 0;
  v_chain_seq BIGINT := 0;
BEGIN
  IF NOT public.app_is_platform_owner() THEN
    RAISE EXCEPTION 'Platform Owner role required.' USING ERRCODE = '42501';
  END IF;

  SELECT sm.version, sm.name
  INTO v_mig_ver, v_mig_name
  FROM public.schema_migrations sm
  ORDER BY sm.version DESC
  LIMIT 1;

  SELECT COUNT(*)::BIGINT INTO v_active_sessions
  FROM public.user_sessions us
  WHERE us.revoked_at IS NULL
    AND us.expires_at > NOW()
    AND (us.absolute_expires_at IS NULL OR us.absolute_expires_at > NOW());

  SELECT COUNT(*)::BIGINT INTO v_audit_cnt FROM public.audit_logs;
  SELECT COUNT(*)::BIGINT INTO v_legacy_cnt FROM public.legacy_audit_archive;
  SELECT COALESCE(h.last_sequence, 0) INTO v_chain_seq FROM public.audit_chain_head h WHERE h.id = 1;

  RETURN QUERY SELECT
    COALESCE(v_mig_ver, 0),
    COALESCE(v_mig_name, ''),
    COALESCE(v_active_sessions, 0),
    COALESCE(v_audit_cnt, 0),
    COALESCE(v_legacy_cnt, 0),
    COALESCE(v_chain_seq, 0);
END;
$$;

-- 4.8 Distributed Rate Limiter & Advisory-Locked Auth Maintenance Cleanup
CREATE OR REPLACE FUNCTION public.rate_limit_check_and_increment(
  p_bucket_key TEXT,
  p_window_ms BIGINT,
  p_max_requests INTEGER
)
RETURNS TABLE (
  allowed BOOLEAN,
  current_count INTEGER,
  retry_after_seconds INTEGER
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_key TEXT;
  v_window INTERVAL;
  v_max INTEGER;
  v_now TIMESTAMPTZ := clock_timestamp();
  v_row public.rate_limit_buckets%ROWTYPE;
BEGIN
  v_key := NULLIF(BTRIM(COALESCE(p_bucket_key, '')), '');
  IF v_key IS NULL OR COALESCE(p_window_ms, 0) < 1000 OR COALESCE(p_max_requests, 0) < 1 THEN
    RAISE EXCEPTION 'INVALID_RATE_LIMIT_INPUT' USING ERRCODE = '22023';
  END IF;

  v_window := make_interval(secs => GREATEST(1::DOUBLE PRECISION, CEIL(p_window_ms / 1000.0)::DOUBLE PRECISION));
  v_max := LEAST(p_max_requests, 100000);

  -- Opportunistic bounded purge of stale expired buckets (never unbounded)
  DELETE FROM public.rate_limit_buckets
  WHERE bucket_key IN (
    SELECT b.bucket_key
    FROM public.rate_limit_buckets b
    WHERE b.expires_at < v_now - INTERVAL '5 minutes'
    LIMIT 100
  );

  INSERT INTO public.rate_limit_buckets (
    bucket_key, window_started_at, request_count, expires_at, updated_at
  ) VALUES (
    v_key, v_now, 1, v_now + v_window, v_now
  )
  ON CONFLICT (bucket_key) DO UPDATE SET
    window_started_at = CASE
      WHEN public.rate_limit_buckets.expires_at <= v_now THEN v_now
      ELSE public.rate_limit_buckets.window_started_at
    END,
    request_count = CASE
      WHEN public.rate_limit_buckets.expires_at <= v_now THEN 1
      ELSE public.rate_limit_buckets.request_count + 1
    END,
    expires_at = CASE
      WHEN public.rate_limit_buckets.expires_at <= v_now THEN v_now + v_window
      ELSE public.rate_limit_buckets.expires_at
    END,
    updated_at = v_now
  RETURNING * INTO v_row;

  IF v_row.request_count > v_max THEN
    RETURN QUERY SELECT
      FALSE,
      v_row.request_count,
      GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_row.expires_at - v_now)))::INTEGER);
  ELSE
    RETURN QUERY SELECT TRUE, v_row.request_count, 0;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.auth_run_maintenance_cleanup(
  p_retention_days INTEGER DEFAULT 7
)
RETURNS TABLE (
  acquired_lock BOOLEAN,
  pruned_sessions INTEGER,
  pruned_password_resets INTEGER,
  pruned_email_verifications INTEGER,
  pruned_login_challenges INTEGER,
  pruned_context_claims INTEGER,
  pruned_rate_limits INTEGER
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_locked BOOLEAN;
  v_days INTEGER;
  v_cutoff TIMESTAMPTZ;
  v_now TIMESTAMPTZ := NOW();
  c_sess INTEGER := 0;
  c_rst INTEGER := 0;
  c_ev INTEGER := 0;
  c_chal INTEGER := 0;
  c_ctx INTEGER := 0;
  c_rl INTEGER := 0;
BEGIN
  v_locked := pg_try_advisory_xact_lock(hashtext('focus_auth_maintenance_cleanup')::BIGINT);
  IF NOT v_locked THEN
    RETURN QUERY SELECT FALSE, 0, 0, 0, 0, 0, 0;
    RETURN;
  END IF;

  v_days := LEAST(GREATEST(COALESCE(p_retention_days, 7), 1), 90);
  v_cutoff := v_now - make_interval(days => v_days);

  DELETE FROM public.user_sessions
  WHERE expires_at <= v_cutoff
     OR (revoked_at IS NOT NULL AND revoked_at <= v_cutoff);
  GET DIAGNOSTICS c_sess = ROW_COUNT;

  DELETE FROM public.password_resets
  WHERE expires_at <= v_now OR used = TRUE;
  GET DIAGNOSTICS c_rst = ROW_COUNT;

  DELETE FROM public.email_verifications
  WHERE expires_at <= v_now OR used = TRUE;
  GET DIAGNOSTICS c_ev = ROW_COUNT;

  DELETE FROM public._db_login_challenges
  WHERE expires_at <= v_now OR used = TRUE;
  GET DIAGNOSTICS c_chal = ROW_COUNT;

  DELETE FROM public._db_tx_context_claims
  WHERE issued_at < v_now - INTERVAL '1 day';
  GET DIAGNOSTICS c_ctx = ROW_COUNT;

  DELETE FROM public.rate_limit_buckets
  WHERE expires_at <= v_now;
  GET DIAGNOSTICS c_rl = ROW_COUNT;

  RETURN QUERY SELECT TRUE, c_sess, c_rst, c_ev, c_chal, c_ctx, c_rl;
END;
$$;

-- 4.9 Narrow SECURITY DEFINER RPCs for Entitlement Violation Recording, PII-Redacted Listing & Audited Resolution
CREATE OR REPLACE FUNCTION public.entitlement_record_violation(
  p_organization_id TEXT,
  p_affected_feature TEXT,
  p_expected_entitlement TEXT,
  p_actual_attempt_or_discrepancy TEXT,
  p_severity TEXT DEFAULT 'violation',
  p_detection_source TEXT DEFAULT 'api_guard'
)
RETURNS TABLE (
  violation_id TEXT,
  organization_id TEXT,
  severity TEXT,
  resolution_status TEXT,
  created_at TIMESTAMPTZ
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
  v_clean_org TEXT;
  v_clean_feature TEXT;
  v_clean_expected TEXT;
  v_clean_actual TEXT;
  v_clean_severity TEXT;
  v_clean_source TEXT;
  v_viol_id TEXT;
  v_now TIMESTAMPTZ := clock_timestamp();
BEGIN
  SELECT * INTO v_claim FROM public._app_verified_claim() LIMIT 1;
  IF NOT FOUND OR v_claim.user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATED_CONTEXT_REQUIRED' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_actor
  FROM public.users u
  WHERE u.id = v_claim.user_id
    AND u.organization_id = v_claim.organization_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACTOR_NOT_FOUND' USING ERRCODE = '42501';
  END IF;

  v_clean_org := NULLIF(BTRIM(COALESCE(p_organization_id, '')), '');
  IF v_clean_org IS DISTINCT FROM v_actor.organization_id THEN
    RAISE EXCEPTION 'CROSS_ORG_VIOLATION_WRITE_DENIED' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_org FROM public.organizations o WHERE o.id = v_clean_org;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORGANIZATION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  v_clean_feature := NULLIF(BTRIM(COALESCE(p_affected_feature, '')), '');
  v_clean_expected := NULLIF(BTRIM(COALESCE(p_expected_entitlement, '')), '');
  v_clean_actual := NULLIF(BTRIM(COALESCE(p_actual_attempt_or_discrepancy, '')), '');
  v_clean_severity := LOWER(BTRIM(COALESCE(p_severity, '')));
  v_clean_source := LOWER(BTRIM(COALESCE(p_detection_source, '')));

  IF v_clean_feature IS NULL OR v_clean_expected IS NULL OR v_clean_actual IS NULL THEN
    RAISE EXCEPTION 'INVALID_VIOLATION_PAYLOAD' USING ERRCODE = '22023';
  END IF;

  IF v_clean_severity NOT IN ('warning', 'violation', 'expired') THEN
    RAISE EXCEPTION 'INVALID_VIOLATION_SEVERITY: %', COALESCE(p_severity, '<null>') USING ERRCODE = '22023';
  END IF;

  IF v_clean_source NOT IN ('api_guard', 'seat_guard', 'team_guard', 'config_audit', 'webhook_reconcile', 'client_mismatch') THEN
    RAISE EXCEPTION 'INVALID_VIOLATION_SOURCE: %', COALESCE(p_detection_source, '<null>') USING ERRCODE = '22023';
  END IF;

  v_viol_id := 'viol-' || encode(public.gen_random_bytes(8), 'hex');

  INSERT INTO public.entitlement_violations (
    id, organization_id, organization_name, affected_feature, expected_entitlement,
    actual_attempt_or_discrepancy, severity, detection_source,
    actor_user_id, actor_role, created_at, resolution_status
  ) VALUES (
    v_viol_id, v_org.id, v_org.name, v_clean_feature, v_clean_expected,
    regexp_replace(v_clean_actual, '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '[redacted-email]', 'g'),
    v_clean_severity, v_clean_source,
    v_actor.id, v_actor.role, v_now, 'open'
  );

  PERFORM public._audit_append_internal(
    NULL,
    v_org.id,
    v_org.domain,
    v_actor.id,
    v_actor.email,
    v_actor.role,
    'ENTITLEMENT_VIOLATION_RECORDED',
    v_viol_id,
    format('Entitlement %s (%s) via %s', v_clean_severity, v_clean_feature, v_clean_source),
    'security',
    jsonb_build_object('affectedFeature', v_clean_feature, 'severity', v_clean_severity, 'detectionSource', v_clean_source)
  );

  RETURN QUERY SELECT v_viol_id, v_org.id, v_clean_severity, 'open'::TEXT, v_now;
END;
$$;

CREATE OR REPLACE FUNCTION public.platform_list_entitlement_violations(
  p_limit INTEGER DEFAULT 200,
  p_offset INTEGER DEFAULT 0,
  p_status TEXT DEFAULT NULL
)
RETURNS TABLE (
  id TEXT,
  organization_id TEXT,
  organization_name TEXT,
  affected_feature TEXT,
  expected_entitlement TEXT,
  actual_attempt_or_discrepancy TEXT,
  severity TEXT,
  detection_source TEXT,
  actor_user_id TEXT,
  actor_role TEXT,
  created_at TIMESTAMPTZ,
  resolution_status TEXT,
  resolved_by_id TEXT,
  resolved_by_name TEXT,
  resolved_at TIMESTAMPTZ,
  resolution_note TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_claim RECORD;
  v_limit INTEGER;
  v_offset INTEGER;
  v_status TEXT;
BEGIN
  IF NOT public.app_is_platform_owner() THEN
    RAISE EXCEPTION 'Platform Owner role required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_claim FROM public._app_verified_claim() LIMIT 1;
  IF NOT FOUND OR NOT EXISTS (
    SELECT 1
    FROM public.users u
    WHERE u.id = v_claim.user_id
      AND u.organization_id = v_claim.organization_id
      AND u.role = 'platform:platform_admin'
      AND u.status = 'active'
  ) THEN
    RAISE EXCEPTION 'ACTIVE_PLATFORM_ADMIN_REQUIRED' USING ERRCODE = '42501';
  END IF;

  v_status := NULLIF(LOWER(BTRIM(COALESCE(p_status, ''))), '');
  IF v_status IS NOT NULL AND v_status NOT IN ('open', 'resolved') THEN
    RAISE EXCEPTION 'INVALID_RESOLUTION_STATUS_FILTER: %', p_status USING ERRCODE = '22023';
  END IF;

  v_limit := LEAST(GREATEST(COALESCE(p_limit, 200), 1), 500);
  v_offset := GREATEST(COALESCE(p_offset, 0), 0);

  RETURN QUERY
  SELECT
    ev.id,
    ev.organization_id,
    ev.organization_name,
    ev.affected_feature,
    ev.expected_entitlement,
    regexp_replace(COALESCE(ev.actual_attempt_or_discrepancy, ''), '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '[redacted-email]', 'g') AS actual_attempt_or_discrepancy,
    ev.severity,
    ev.detection_source,
    CASE
      WHEN ev.actor_user_id IS NULL THEN NULL::TEXT
      WHEN COALESCE(ev.actor_role, '') IN ('platform:platform_admin', 'work:owner') THEN ev.actor_user_id
      ELSE '[redacted-tenant-member]'
    END AS actor_user_id,
    ev.actor_role,
    ev.created_at,
    ev.resolution_status,
    ev.resolved_by_id,
    ev.resolved_by_name,
    ev.resolved_at,
    ev.resolution_note
  FROM public.entitlement_violations ev
  WHERE (v_status IS NULL OR ev.resolution_status = v_status)
  ORDER BY ev.created_at DESC, ev.id DESC
  LIMIT v_limit
  OFFSET v_offset;
END;
$$;

CREATE OR REPLACE FUNCTION public.platform_resolve_entitlement_violation(
  p_violation_id TEXT,
  p_resolution_note TEXT
)
RETURNS TABLE (
  id TEXT,
  organization_id TEXT,
  resolution_status TEXT,
  resolved_by_id TEXT,
  resolved_by_name TEXT,
  resolved_at TIMESTAMPTZ,
  resolution_note TEXT
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_claim RECORD;
  v_admin public.users%ROWTYPE;
  v_viol public.entitlement_violations%ROWTYPE;
  v_org public.organizations%ROWTYPE;
  v_clean_id TEXT;
  v_clean_note TEXT;
  v_now TIMESTAMPTZ := clock_timestamp();
BEGIN
  IF NOT public.app_is_platform_owner() THEN
    RAISE EXCEPTION 'Platform Owner role required.' USING ERRCODE = '42501';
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

  v_clean_id := NULLIF(BTRIM(COALESCE(p_violation_id, '')), '');
  v_clean_note := NULLIF(BTRIM(COALESCE(p_resolution_note, '')), '');

  IF v_clean_id IS NULL THEN
    RAISE EXCEPTION 'VIOLATION_ID_REQUIRED' USING ERRCODE = '22023';
  END IF;

  IF v_clean_note IS NULL OR LENGTH(v_clean_note) < 3 THEN
    RAISE EXCEPTION 'NON_EMPTY_RESOLUTION_NOTE_REQUIRED' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_viol
  FROM public.entitlement_violations ev
  WHERE ev.id = v_clean_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ENTITLEMENT_VIOLATION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF v_viol.resolution_status = 'resolved' THEN
    RAISE EXCEPTION 'ENTITLEMENT_VIOLATION_ALREADY_RESOLVED' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_org FROM public.organizations o WHERE o.id = v_viol.organization_id;

  UPDATE public.entitlement_violations
  SET resolution_status = 'resolved',
      resolved_by_id = v_admin.id,
      resolved_by_name = v_admin.display_name,
      resolved_at = v_now,
      resolution_note = v_clean_note
  WHERE public.entitlement_violations.id = v_viol.id;

  PERFORM public._audit_append_internal(
    NULL,
    v_viol.organization_id,
    COALESCE(v_org.domain, 'work'),
    v_admin.id,
    v_admin.email,
    v_admin.role,
    'ENTITLEMENT_VIOLATION_RESOLVED',
    v_viol.id,
    format('Resolved entitlement violation %s (%s): %s', v_viol.id, v_viol.affected_feature, v_clean_note),
    'security',
    jsonb_build_object('violationId', v_viol.id, 'affectedFeature', v_viol.affected_feature, 'previousStatus', v_viol.resolution_status)
  );

  RETURN QUERY SELECT
    v_viol.id,
    v_viol.organization_id,
    'resolved'::TEXT,
    v_admin.id,
    v_admin.display_name,
    v_now,
    v_clean_note;
END;
$$;

-- ============================================================================
-- 5. Function Ownership, Schema Lockdown & Least-Privilege Grants
-- ============================================================================
ALTER FUNCTION public._audit_append_internal(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB) OWNER TO focus_definer;
ALTER FUNCTION public.audit_append_authenticated_event(TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.platform_list_legacy_audit_archive(INTEGER, INTEGER) OWNER TO focus_definer;
ALTER FUNCTION public.public_get_bootstrap_plans() OWNER TO focus_definer;
ALTER FUNCTION public._billing_compute_canonical_pricing(TEXT, INTEGER, TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.billing_create_checkout_intent(TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.billing_apply_verified_webhook_outcome_v2(TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT, INTEGER, TEXT, TEXT, BOOLEAN, BOOLEAN) OWNER TO focus_definer;
ALTER FUNCTION public.billing_apply_verified_webhook_outcome(TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ) OWNER TO focus_definer;
ALTER FUNCTION public.platform_get_entitlement_usage_aggregates() OWNER TO focus_definer;
ALTER FUNCTION public.platform_get_readiness_metrics() OWNER TO focus_definer;
ALTER FUNCTION public.rate_limit_check_and_increment(TEXT, BIGINT, INTEGER) OWNER TO focus_definer;
ALTER FUNCTION public.auth_run_maintenance_cleanup(INTEGER) OWNER TO focus_definer;
ALTER FUNCTION public.entitlement_record_violation(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.platform_list_entitlement_violations(INTEGER, INTEGER, TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.platform_resolve_entitlement_violation(TEXT, TEXT) OWNER TO focus_definer;

DO $$
DECLARE
  fn_sig TEXT;
BEGIN
  -- Internal-only focus_definer helpers: zero EXECUTE grants to any role
  FOREACH fn_sig IN ARRAY ARRAY[
    'public._audit_append_internal(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB)',
    'public._billing_compute_canonical_pricing(TEXT, INTEGER, TEXT)'
  ]
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, focus_app_runtime, focus_webhook_runtime, focus_migrator', fn_sig);
  END LOOP;

  -- Application-runtime SECURITY DEFINER functions (strictly excluded from PUBLIC & focus_webhook_runtime)
  FOREACH fn_sig IN ARRAY ARRAY[
    'public.audit_append_authenticated_event(TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, TEXT)',
    'public.platform_list_legacy_audit_archive(INTEGER, INTEGER)',
    'public.public_get_bootstrap_plans()',
    'public.billing_create_checkout_intent(TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT)',
    'public.platform_get_entitlement_usage_aggregates()',
    'public.platform_get_readiness_metrics()',
    'public.rate_limit_check_and_increment(TEXT, BIGINT, INTEGER)',
    'public.auth_run_maintenance_cleanup(INTEGER)',
    'public.entitlement_record_violation(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT)',
    'public.platform_list_entitlement_violations(INTEGER, INTEGER, TEXT)',
    'public.platform_resolve_entitlement_violation(TEXT, TEXT)'
  ]
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, focus_webhook_runtime', fn_sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO focus_app_runtime', fn_sig);
  END LOOP;

  -- Also allow focus_migrator to run advisory-locked maintenance cleanup during ops runs
  GRANT EXECUTE ON FUNCTION public.auth_run_maintenance_cleanup(INTEGER) TO focus_migrator;

  -- Webhook-runtime SECURITY DEFINER functions ONLY (strictly excluded from PUBLIC & focus_app_runtime)
  FOREACH fn_sig IN ARRAY ARRAY[
    'public.billing_apply_verified_webhook_outcome_v2(TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT, INTEGER, TEXT, TEXT, BOOLEAN, BOOLEAN)',
    'public.billing_apply_verified_webhook_outcome(TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ)'
  ]
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, focus_app_runtime', fn_sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO focus_webhook_runtime', fn_sig);
  END LOOP;
END $$;

SET LOCAL ROLE focus_migrator;
REVOKE CREATE ON SCHEMA public FROM focus_definer;

-- Pure IMMUTABLE CHECK helper & trigger function (owned by focus_migrator)
REVOKE ALL ON FUNCTION public._canonical_plan_features_valid(TEXT, JSONB) FROM PUBLIC, focus_webhook_runtime;
GRANT EXECUTE ON FUNCTION public._canonical_plan_features_valid(TEXT, JSONB) TO focus_migrator, focus_app_runtime, focus_definer;
REVOKE ALL ON FUNCTION public.prevent_legacy_audit_archive_mutation() FROM PUBLIC, focus_app_runtime, focus_webhook_runtime;

-- Table grants for Migration 010 entities & hardened privilege boundaries
REVOKE ALL ON TABLE public.legacy_audit_archive FROM PUBLIC, focus_app_runtime, focus_webhook_runtime, focus_definer;
REVOKE ALL ON TABLE public.rate_limit_buckets FROM PUBLIC, focus_app_runtime, focus_webhook_runtime, focus_definer;
REVOKE ALL ON TABLE public.billing_checkout_intents FROM PUBLIC, focus_app_runtime, focus_webhook_runtime, focus_definer;
REVOKE ALL ON TABLE public.additional_seat_purchases FROM PUBLIC, focus_app_runtime, focus_webhook_runtime, focus_definer;
REVOKE ALL ON TABLE public.entitlement_violations FROM PUBLIC, focus_app_runtime, focus_webhook_runtime, focus_definer;

-- Runtime receives strictly SELECT-only on legacy_audit_archive, billing_checkout_intents,
-- additional_seat_purchases, and entitlement_violations (ZERO INSERT/UPDATE/DELETE); zero access on rate_limit_buckets.
GRANT SELECT ON TABLE
  public.legacy_audit_archive,
  public.billing_checkout_intents,
  public.additional_seat_purchases,
  public.entitlement_violations
TO focus_app_runtime;

-- Minimal focus_definer table grants for Stage 2B RPCs (ZERO DELETE on seat purchases, violations, or intents)
GRANT SELECT ON TABLE
  public.platform_plans,
  public.structures,
  public.schema_migrations,
  public.legacy_audit_archive
TO focus_definer;

GRANT SELECT, UPDATE ON TABLE
  public.payment_webhook_events
TO focus_definer;

GRANT SELECT, INSERT, UPDATE ON TABLE
  public.billing_checkout_intents,
  public.additional_seat_purchases,
  public.entitlement_violations,
  public.subscription_contracts
TO focus_definer;

GRANT SELECT, INSERT ON TABLE
  public.subscription_history
TO focus_definer;

GRANT DELETE ON TABLE
  public.user_sessions,
  public.password_resets,
  public.email_verifications
TO focus_definer;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.rate_limit_buckets
TO focus_definer;

GRANT ALL ON TABLE
  public.legacy_audit_archive,
  public.rate_limit_buckets,
  public.billing_checkout_intents
TO focus_migrator;

-- ============================================================================
-- 6. Migration Record & Fail-Closed Post-Migration Assertions
-- ============================================================================
INSERT INTO public.schema_migrations (version, name)
VALUES (10, '010_stage2b_entitlement_and_webhook_parity')
ON CONFLICT (version) DO NOTHING;

DO $$
DECLARE
  v_missing_rls TEXT;
  v_invalid_plans TEXT;
  v_leftover_deploy_policies TEXT;
  v_bad_grants TEXT;
BEGIN
  -- Verify EVERY non-extension table in public has BOTH ENABLE and FORCE ROW LEVEL SECURITY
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

  -- Verify canonical 5 / 10 / 17 feature parity in platform_plans
  SELECT string_agg(p.tier, ', ')
  INTO v_invalid_plans
  FROM (VALUES ('starter'), ('growth'), ('enterprise')) AS req(tier)
  LEFT JOIN public.platform_plans p ON p.tier = req.tier
  WHERE p.tier IS NULL
     OR NOT public._canonical_plan_features_valid(p.tier, p.features);

  IF v_invalid_plans IS NOT NULL THEN
    RAISE EXCEPTION 'Post-migration check failed: canonical platform_plans feature parity failed for tiers: %', v_invalid_plans;
  END IF;

  -- Defensive check: zero temporary _deploy_% migration wrapper policies may remain
  SELECT string_agg(schemaname || '.' || tablename || '.' || policyname, ', ')
  INTO v_leftover_deploy_policies
  FROM pg_policies
  WHERE schemaname = 'public'
    AND policyname LIKE '\_deploy\_%' ESCAPE '\';

  IF v_leftover_deploy_policies IS NOT NULL THEN
    RAISE EXCEPTION 'Post-migration check failed: temporary deploy policies remain: %', v_leftover_deploy_policies;
  END IF;

  -- Verify focus_app_runtime holds zero INSERT/UPDATE/DELETE on locked commercial/security tables
  SELECT string_agg(tbl, ', ')
  INTO v_bad_grants
  FROM unnest(ARRAY[
    'public.additional_seat_purchases',
    'public.entitlement_violations',
    'public.billing_checkout_intents'
  ]) AS tbl
  WHERE has_table_privilege('focus_app_runtime', tbl, 'INSERT')
     OR has_table_privilege('focus_app_runtime', tbl, 'UPDATE')
     OR has_table_privilege('focus_app_runtime', tbl, 'DELETE');

  IF v_bad_grants IS NOT NULL THEN
    RAISE EXCEPTION 'Post-migration check failed: focus_app_runtime retained direct write privileges on: %', v_bad_grants;
  END IF;
END $$;

COMMIT;
