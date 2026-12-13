-- FOCUS Rewards Migration 005: Full Bonus Management Module
-- Additive, non-destructive PostgreSQL migration preserving all existing tenant, user, catalog, and ledger records.

BEGIN;

CREATE TABLE IF NOT EXISTS bonus_settings (
  organization_id TEXT PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
  default_strategy TEXT NOT NULL DEFAULT 'goal_achievement'
    CHECK (default_strategy IN ('goal_achievement', 'individual_improvement', 'business_results', 'configured_combination')),
  combination_weights JSONB NOT NULL DEFAULT '{"goalAchievementPct":50,"individualImprovementPct":25,"businessResultsPct":25}'::jsonb,
  require_manager_review BOOLEAN NOT NULL DEFAULT TRUE,
  require_hr_review BOOLEAN NOT NULL DEFAULT FALSE,
  hr_reviewer_user_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  require_final_owner_approval BOOLEAN NOT NULL DEFAULT TRUE,
  significant_change_threshold_pct NUMERIC(5, 2) NOT NULL DEFAULT 15 CHECK (significant_change_threshold_pct BETWEEN 0 AND 100),
  max_achievement_cap_pct NUMERIC(5, 2) NOT NULL DEFAULT 150 CHECK (max_achievement_cap_pct BETWEEN 100 AND 300),
  require_qualitative_reviewer BOOLEAN NOT NULL DEFAULT TRUE,
  allow_focus_sessions_as_criterion BOOLEAN NOT NULL DEFAULT TRUE,
  retention_days INTEGER NOT NULL DEFAULT 2555 CHECK (retention_days >= 30),
  payroll_integration JSONB NOT NULL DEFAULT '{"configured":false,"webhookEndpointConfigured":false,"exportFormatDefault":"csv"}'::jsonb,
  updated_by_id TEXT NOT NULL,
  updated_by_name TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS bonus_budgets (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  period_month TEXT NOT NULL CHECK (period_month ~ '^\d{4}-\d{2}$'),
  fiscal_quarter TEXT NOT NULL,
  fiscal_year INTEGER NOT NULL CHECK (fiscal_year BETWEEN 2020 AND 2100),
  currency TEXT NOT NULL,
  monthly_limit NUMERIC(14, 2) NOT NULL CHECK (monthly_limit >= 0),
  quarterly_limit NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (quarterly_limit >= 0),
  annual_limit NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (annual_limit >= 0),
  pool_cash NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (pool_cash >= 0),
  pool_gift_cards NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (pool_gift_cards >= 0),
  pool_physical_rewards NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (pool_physical_rewards >= 0),
  pool_focus_coins INTEGER NOT NULL DEFAULT 0 CHECK (pool_focus_coins >= 0),
  employee_min_reward NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (employee_min_reward >= 0),
  employee_max_reward NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (employee_max_reward >= 0),
  employee_max_focus_coins INTEGER NOT NULL DEFAULT 0 CHECK (employee_max_focus_coins >= 0),
  rollover_policy TEXT NOT NULL DEFAULT 'none' CHECK (rollover_policy IN ('none', 'carry_unused_capped', 'carry_unused_full')),
  rollover_cap_amount NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (rollover_cap_amount >= 0),
  rolled_over_from_previous NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (rolled_over_from_previous >= 0),
  warning_threshold_pct INTEGER NOT NULL DEFAULT 80 CHECK (warning_threshold_pct BETWEEN 1 AND 100),
  critical_threshold_pct INTEGER NOT NULL DEFAULT 95 CHECK (critical_threshold_pct BETWEEN 1 AND 100),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'locked', 'closed')),
  notes TEXT,
  created_by_id TEXT NOT NULL,
  created_by_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, period_month)
);

CREATE TABLE IF NOT EXISTS bonus_budget_allocations (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  budget_id TEXT NOT NULL REFERENCES bonus_budgets(id) ON DELETE CASCADE,
  period_month TEXT NOT NULL,
  structure_id TEXT NOT NULL REFERENCES structures(id) ON DELETE CASCADE,
  structure_name TEXT NOT NULL,
  structure_type TEXT NOT NULL,
  cash_allocated NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (cash_allocated >= 0),
  gift_cards_allocated NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (gift_cards_allocated >= 0),
  physical_rewards_allocated NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (physical_rewards_allocated >= 0),
  focus_coins_allocated INTEGER NOT NULL DEFAULT 0 CHECK (focus_coins_allocated >= 0),
  employee_max_reward_override NUMERIC(14, 2) CHECK (employee_max_reward_override IS NULL OR employee_max_reward_override >= 0),
  updated_by_id TEXT NOT NULL,
  updated_by_name TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, budget_id, structure_id)
);

CREATE TABLE IF NOT EXISTS performance_goals (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL CHECK (
    category IN (
      'sales_revenue', 'productivity_output', 'work_quality', 'customer_satisfaction',
      'project_completion', 'reliability_deadlines', 'verified_focus_sessions',
      'personal_improvement', 'custom'
    )
  ),
  mode TEXT NOT NULL CHECK (mode IN ('quantitative', 'qualitative')),
  scope TEXT NOT NULL CHECK (scope IN ('individual', 'team', 'department', 'organization')),
  assigned_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  assigned_structure_id TEXT REFERENCES structures(id) ON DELETE SET NULL,
  role_baseline_group TEXT,
  measurement_type TEXT NOT NULL CHECK (
    measurement_type IN ('currency', 'percentage', 'count', 'score', 'focus_minutes', 'milestone', 'custom')
  ),
  unit_label TEXT,
  target_value NUMERIC(14, 2) NOT NULL CHECK (target_value > 0),
  current_value NUMERIC(14, 2) NOT NULL DEFAULT 0,
  baseline_value NUMERIC(14, 2),
  measurement_period TEXT NOT NULL,
  deadline TIMESTAMPTZ NOT NULL,
  weight NUMERIC(5, 2) NOT NULL CHECK (weight > 0 AND weight <= 100),
  max_achievement_pct NUMERIC(5, 2) CHECK (max_achievement_pct IS NULL OR (max_achievement_pct >= 100 AND max_achievement_pct <= 300)),
  data_source TEXT NOT NULL CHECK (data_source IN ('manual', 'focus_sessions', 'qualitative_review', 'external_verified')),
  qualitative_assessment_method TEXT,
  qualitative_reviewer_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (
    verification_status IN ('unverified', 'pending_verification', 'verified', 'rejected', 'needs_revision')
  ),
  status TEXT NOT NULL DEFAULT 'active' CHECK (
    status IN ('draft', 'active', 'completed', 'excused_leave', 'not_applicable', 'archived')
  ),
  excused_reason TEXT,
  manager_notes TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  created_by_id TEXT NOT NULL,
  created_by_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS goal_revisions (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  goal_id TEXT NOT NULL REFERENCES performance_goals(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  changed_by_id TEXT NOT NULL,
  changed_by_name TEXT NOT NULL,
  reason TEXT NOT NULL,
  previous_snapshot JSONB NOT NULL,
  new_snapshot JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS goal_measurements (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  goal_id TEXT NOT NULL REFERENCES performance_goals(id) ON DELETE CASCADE,
  employee_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  period_month TEXT NOT NULL,
  measured_value NUMERIC(14, 2) NOT NULL,
  unit_label TEXT,
  data_source TEXT NOT NULL CHECK (data_source IN ('manual', 'focus_sessions', 'qualitative_review', 'external_verified')),
  is_objective BOOLEAN NOT NULL DEFAULT TRUE,
  evidence_summary TEXT NOT NULL,
  rubric_assessment TEXT,
  submitted_by_id TEXT NOT NULL,
  submitted_by_name TEXT NOT NULL,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending', 'verified', 'rejected', 'needs_revision')),
  verified_by_id TEXT,
  verified_by_name TEXT,
  verified_at TIMESTAMPTZ,
  verification_note TEXT
);

CREATE TABLE IF NOT EXISTS bonus_cycles (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  period_month TEXT NOT NULL,
  name TEXT NOT NULL,
  budget_id TEXT NOT NULL REFERENCES bonus_budgets(id) ON DELETE RESTRICT,
  currency TEXT NOT NULL,
  strategy TEXT NOT NULL CHECK (
    strategy IN ('goal_achievement', 'individual_improvement', 'business_results', 'configured_combination')
  ),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (
    status IN ('draft', 'in_review', 'approved', 'partially_distributed', 'completed', 'closed')
  ),
  created_by_id TEXT NOT NULL,
  created_by_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS bonus_recommendations (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  cycle_id TEXT NOT NULL REFERENCES bonus_cycles(id) ON DELETE CASCADE,
  budget_id TEXT NOT NULL REFERENCES bonus_budgets(id) ON DELETE RESTRICT,
  period_month TEXT NOT NULL,
  employee_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  employee_name TEXT NOT NULL,
  employee_role TEXT NOT NULL,
  structure_id TEXT REFERENCES structures(id) ON DELETE SET NULL,
  structure_name TEXT,
  strategy_used TEXT NOT NULL,
  performance_snapshot JSONB NOT NULL,
  verified_data_sources JSONB NOT NULL DEFAULT '[]'::jsonb,
  reward_type TEXT NOT NULL CHECK (reward_type IN ('cash', 'gift_card', 'physical_reward', 'focus_coins')),
  currency TEXT NOT NULL,
  recommended_amount NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (recommended_amount >= 0),
  proposed_amount NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (proposed_amount >= 0),
  recommended_coins INTEGER NOT NULL DEFAULT 0 CHECK (recommended_coins >= 0),
  proposed_coins INTEGER NOT NULL DEFAULT 0 CHECK (proposed_coins >= 0),
  reward_store_item_id TEXT,
  reward_store_item_title TEXT,
  reward_quantity INTEGER CHECK (reward_quantity IS NULL OR reward_quantity >= 1),
  explanation TEXT NOT NULL,
  warnings JSONB NOT NULL DEFAULT '[]'::jsonb,
  fairness_checks JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL CHECK (
    status IN (
      'generated', 'manager_review', 'hr_review', 'final_approval', 'approved',
      'returned_for_revision', 'verification_requested', 'rejected', 'issued', 'completed'
    )
  ),
  current_stage TEXT NOT NULL CHECK (current_stage IN ('manager', 'hr', 'final', 'approved', 'closed')),
  requires_hr_review BOOLEAN NOT NULL DEFAULT FALSE,
  significant_modification_reason TEXT,
  internal_manager_notes TEXT,
  final_approved_by_id TEXT,
  final_approved_by_name TEXT,
  final_approved_at TIMESTAMPTZ,
  distribution_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (cycle_id, employee_user_id)
);

CREATE TABLE IF NOT EXISTS bonus_approvals (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  recommendation_id TEXT NOT NULL REFERENCES bonus_recommendations(id) ON DELETE CASCADE,
  cycle_id TEXT NOT NULL REFERENCES bonus_cycles(id) ON DELETE CASCADE,
  stage TEXT NOT NULL CHECK (stage IN ('manager', 'hr', 'final', 'revision', 'verification')),
  action TEXT NOT NULL CHECK (action IN ('approve', 'reject', 'return_for_revision', 'modify_amount', 'request_verification')),
  actor_id TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  previous_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  new_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  previous_coins INTEGER NOT NULL DEFAULT 0,
  new_coins INTEGER NOT NULL DEFAULT 0,
  comment TEXT NOT NULL,
  idempotency_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS bonus_distributions (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  recommendation_id TEXT NOT NULL UNIQUE REFERENCES bonus_recommendations(id) ON DELETE RESTRICT,
  cycle_id TEXT NOT NULL REFERENCES bonus_cycles(id) ON DELETE RESTRICT,
  budget_id TEXT NOT NULL REFERENCES bonus_budgets(id) ON DELETE RESTRICT,
  period_month TEXT NOT NULL,
  employee_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  employee_name TEXT NOT NULL,
  structure_id TEXT REFERENCES structures(id) ON DELETE SET NULL,
  structure_name TEXT,
  reward_type TEXT NOT NULL CHECK (reward_type IN ('cash', 'gift_card', 'physical_reward', 'focus_coins')),
  currency TEXT NOT NULL,
  monetary_amount NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (monetary_amount >= 0),
  focus_coins_amount INTEGER NOT NULL DEFAULT 0 CHECK (focus_coins_amount >= 0),
  reward_store_item_id TEXT,
  reward_store_item_title TEXT,
  reward_quantity INTEGER,
  redemption_id TEXT,
  redemption_code TEXT,
  reward_expires_at TIMESTAMPTZ,
  redemption_conditions TEXT,
  ledger_entry_id TEXT,
  payout_status TEXT NOT NULL CHECK (
    payout_status IN ('issued', 'payroll_exported', 'paid', 'fulfillment_pending', 'fulfilled', 'credited')
  ),
  payroll_export_batch_id TEXT,
  payroll_exported_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  payment_reference TEXT,
  eligibility_explanation TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  issued_by_id TEXT NOT NULL,
  issued_by_name TEXT NOT NULL,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS bonus_audit_events (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  actor_id TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  summary TEXT NOT NULL,
  before_state JSONB,
  after_state JSONB,
  sequence BIGINT NOT NULL,
  prev_hash TEXT NOT NULL,
  entry_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bonus_budgets_org_period ON bonus_budgets (organization_id, period_month);
CREATE INDEX IF NOT EXISTS idx_bonus_goals_org_period ON performance_goals (organization_id, measurement_period, status);
CREATE INDEX IF NOT EXISTS idx_bonus_measurements_goal ON goal_measurements (organization_id, goal_id, verification_status);
CREATE INDEX IF NOT EXISTS idx_bonus_recs_org_cycle ON bonus_recommendations (organization_id, cycle_id, status);
CREATE INDEX IF NOT EXISTS idx_bonus_dist_org_emp ON bonus_distributions (organization_id, employee_user_id, period_month);
CREATE INDEX IF NOT EXISTS idx_bonus_audit_org_seq ON bonus_audit_events (organization_id, sequence DESC);

-- Enable & FORCE Row-Level Security on all Bonus Management tenant tables
-- Strictly isolated to the owning tenant, preserving the Platform Owner privacy wall
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'bonus_settings',
    'bonus_budgets',
    'bonus_budget_allocations',
    'performance_goals',
    'goal_revisions',
    'goal_measurements',
    'bonus_cycles',
    'bonus_recommendations',
    'bonus_approvals',
    'bonus_distributions',
    'bonus_audit_events'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS rls_%s_tenant ON %I', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY rls_%s_tenant ON %I
       USING (
         NOT app_is_platform_owner()
         AND organization_id = app_current_org_id()
       )
       WITH CHECK (
         NOT app_is_platform_owner()
         AND organization_id = app_current_org_id()
       )',
      tbl,
      tbl
    );
  END LOOP;
END $$;

INSERT INTO schema_migrations (version, name)
VALUES (5, '005_bonus_management')
ON CONFLICT (version) DO NOTHING;

COMMIT;
