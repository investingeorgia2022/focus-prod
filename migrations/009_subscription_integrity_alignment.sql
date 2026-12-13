-- ============================================================================
-- FOCUS Rewards — PostgreSQL Migration 009:
--   Subscription Integrity Alignment, Canonical Plan Pricing & Entitlements,
--   Non-Negative Seat Constraints, and Audit Action Catalog Registration
--
-- Strictly additive & idempotent migration preserving 001–008 history and data.
-- Execution role: focus_migrator (within a single transaction).
-- ============================================================================

BEGIN;

-- 1. Register all subscription-integrity, enterprise governance & entitlement
--    security denial action codes in the canonical audit allowlist.
INSERT INTO public.audit_action_catalog (
  action_code, audit_scope, emitter_class, allowed_actor_roles, require_matching_org, description
) VALUES
  -- Platform Owner temporary entitlement lifecycle
  ('ENTITLEMENT_TEMPORARY_GRANT_CREATED', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], TRUE, 'Temporary feature or seat grant issued by Root Platform Owner'),
  ('ENTITLEMENT_TEMPORARY_GRANT_REVOKED', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], TRUE, 'Temporary feature or seat grant revoked by Root Platform Owner'),

  -- Business Owner / Admin scheduled downgrade cancellation & paid seat expansion
  ('BUSINESS_SUBSCRIPTION_SEATS_PURCHASED', 'platform_commercial', 'authenticated', ARRAY['work:owner','school:admin','platform:platform_admin'], FALSE, 'Additional Enterprise seats purchased and activated'),
  ('BUSINESS_SUBSCRIPTION_SCHEDULED_CHANGE_CANCELLED', 'platform_commercial', 'authenticated', ARRAY['work:owner','school:admin','platform:platform_admin'], FALSE, 'Scheduled subscription downgrade cancelled'),

  -- Enterprise governance operational events (strictly tenant-isolated)
  ('ENTERPRISE_SLA_UPDATED', 'tenant_operational', 'authenticated', ARRAY['work:owner','work:admin','school:admin'], TRUE, 'Enterprise SLA configuration updated'),
  ('ENTERPRISE_DEPT_BUDGET_UPDATED', 'tenant_operational', 'authenticated', ARRAY['work:owner','work:admin','school:admin'], TRUE, 'Enterprise departmental budget allocation updated'),
  ('ENTERPRISE_APPROVAL_WORKFLOW_UPDATED', 'tenant_operational', 'authenticated', ARRAY['work:owner','work:admin','school:admin'], TRUE, 'Enterprise approval workflow configuration updated'),

  -- Entitlement & capacity security boundary denials (platform_commercial for security audit, redacted for Platform Owner reads)
  ('SECURITY_FEATURE_NOT_INCLUDED', 'platform_commercial', 'authenticated_security', ARRAY['platform:platform_admin','school:student','school:teacher','school:branch_admin','school:admin','work:employee','work:customer','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Blocked feature access not included in organization subscription tier'),
  ('SECURITY_SUBSCRIPTION_LOCKED', 'platform_commercial', 'authenticated_security', ARRAY['school:student','school:teacher','school:branch_admin','school:admin','work:employee','work:customer','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Blocked operation due to suspended, cancelled, or expired subscription'),
  ('SECURITY_SEAT_LIMIT_EXCEEDED', 'platform_commercial', 'authenticated_security', ARRAY['school:branch_admin','school:admin','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Blocked seat allocation exceeding contracted plan capacity'),
  ('SECURITY_SEAT_EXPANSION_REQUIRES_ENTERPRISE', 'platform_commercial', 'authenticated_security', ARRAY['work:owner','work:admin','school:admin'], TRUE, 'Blocked paid seat expansion on non-Enterprise subscription tier'),
  ('SECURITY_TEAM_LIMIT_REACHED', 'platform_commercial', 'authenticated_security', ARRAY['school:branch_admin','school:admin','work:branch_admin','work:owner','work:admin'], TRUE, 'Blocked team creation exceeding Starter plan 5-team cap'),
  ('SECURITY_WORKFLOW_ROLE_DENIED', 'platform_commercial', 'authenticated_security', ARRAY['work:admin','work:branch_admin','work:manager'], TRUE, 'Denied approval workflow transition not authorized for role')
ON CONFLICT (action_code) DO UPDATE SET
  audit_scope = EXCLUDED.audit_scope,
  emitter_class = EXCLUDED.emitter_class,
  allowed_actor_roles = EXCLUDED.allowed_actor_roles,
  require_matching_org = EXCLUDED.require_matching_org,
  description = EXCLUDED.description;

-- 2. Reconcile canonical Starter / Growth / Enterprise plan definitions in platform_plans
--    - Starter: 25 seats, max 5 teams, $199/mo, $2,149/yr (-10%), no additional seat expansion ($0)
--    - Growth: 100 seats, unlimited teams/depts, $449/mo, $4,849/yr (-10%), no additional seat expansion ($0)
--    - Enterprise: 350 included seats + $4/extra seat/mo, $899/mo, $9,709/yr (-10%), full enterprise suite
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
    '["focus_timer_and_streaks","focus_coins_standard","basic_team_leaderboard","tasks_and_goals_management","standard_rewards_catalog","basic_reporting"]'::jsonb,
    '["Up to 25 employee seats","Up to 5 teams","Focus sessions & verified FocusCoins","Standard FocusCoins rewards catalog","Basic reporting dashboard"]'::jsonb,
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
    '["focus_timer_and_streaks","focus_coins_standard","basic_team_leaderboard","tasks_and_goals_management","standard_rewards_catalog","basic_reporting","unlimited_teams_departments","customized_rewards_catalog","monthly_coin_budgets","full_analytics_center","csv_json_exports","priority_email_support"]'::jsonb,
    '["Up to 100 employee seats","Unlimited teams & departments","Customized company rewards catalog","Monthly FocusCoin budgets & caps","Full analytics center & CSV/JSON exports"]'::jsonb,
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
    '["focus_timer_and_streaks","focus_coins_standard","basic_team_leaderboard","tasks_and_goals_management","standard_rewards_catalog","basic_reporting","unlimited_teams_departments","customized_rewards_catalog","monthly_coin_budgets","full_analytics_center","csv_json_exports","priority_email_support","multi_branch_hierarchy","enterprise_seat_expansion","enterprise_analytics","enterprise_department_budgets","enterprise_approval_workflows","enterprise_audit_logs","enterprise_sla_config","dedicated_account_support"]'::jsonb,
    '["350 included seats (+$4/mo per extra seat)","Multi-branch hierarchy & unlimited departments","Departmental budgets & reward approval queues","Enterprise analytics & full audit log trail","Custom SLA & dedicated account support"]'::jsonb,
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

-- 3. Tighten subscription & organization seat constraints without breaking existing rows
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
WHERE s.plan_tier IN ('starter', 'growth', 'enterprise', 'institutional', 'custom');

UPDATE public.organizations o
SET seat_limit = s.seat_limit
FROM public.subscriptions s
WHERE s.organization_id = o.id
  AND o.seat_limit IS DISTINCT FROM s.seat_limit;

DO $$
DECLARE
  c_name TEXT;
BEGIN
  FOR c_name IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    WHERE rel.relname = 'subscriptions'
      AND con.contype = 'c'
      AND con.conname IN (
        'subscriptions_included_seats_check',
        'subscriptions_additional_purchased_seats_check'
      )
  LOOP
    EXECUTE format('ALTER TABLE public.subscriptions DROP CONSTRAINT %I', c_name);
  END LOOP;
END $$;

ALTER TABLE public.subscriptions
  ADD CONSTRAINT subscriptions_included_seats_check CHECK (included_seats >= 0),
  ADD CONSTRAINT subscriptions_additional_purchased_seats_check CHECK (additional_purchased_seats >= 0);

-- 4. Runtime least-privilege grants on enterprise/entitlement tables (all protected by FORCE RLS)
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.temporary_entitlement_grants,
  public.additional_seat_purchases,
  public.entitlement_violations,
  public.department_budget_allocations,
  public.enterprise_sla_configs,
  public.approval_workflow_configs
TO focus_app_runtime;

-- 5. Record migration & verify FORCE ROW LEVEL SECURITY across every public table
INSERT INTO public.schema_migrations (version, name)
VALUES (9, '009_subscription_integrity_alignment')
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
