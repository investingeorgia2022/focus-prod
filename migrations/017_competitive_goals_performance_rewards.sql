-- ============================================================================
-- FOCUS Rewards — PostgreSQL Migration 017:
--   Competitive Goals, Performance-Based FocusCoins & Completion-Time Tracking
--
-- Strictly additive, non-destructive migration preserving migrations 001–016
-- untouched. Creates normalized relational tables with strict CHECK
-- constraints, UTC server timestamps, unique anti-duplicate reward guarantees,
-- ENABLE + FORCE ROW LEVEL SECURITY, Platform Owner privacy wall enforcement,
-- and audit_action_catalog registrations.
--
-- Execution role: focus_migrator (within a single atomic transaction).
-- ============================================================================

BEGIN;

DO $$
BEGIN
  IF CURRENT_USER <> 'focus_migrator' THEN
    RAISE EXCEPTION 'Migration 017 must execute as focus_migrator (run SET ROLE focus_migrator first). Current role: %', CURRENT_USER;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.schema_migrations WHERE version = 16) THEN
    RAISE EXCEPTION 'Migration 016 prerequisite missing from schema_migrations. Apply 001-016 first.';
  END IF;
END $$;

-- 1. Extend coin_transactions with explicit goal attribution columns
ALTER TABLE IF EXISTS public.coin_transactions
  ADD COLUMN IF NOT EXISTS goal_id TEXT,
  ADD COLUMN IF NOT EXISTS goal_title TEXT,
  ADD COLUMN IF NOT EXISTS goal_assignment_id TEXT;

CREATE INDEX IF NOT EXISTS idx_coin_tx_org_goal
  ON public.coin_transactions (organization_id, goal_id, created_at DESC)
  WHERE goal_id IS NOT NULL;

-- 2. Competitive Goals definition table
CREATE TABLE IF NOT EXISTS public.competitive_goals (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  domain TEXT NOT NULL CHECK (domain IN ('school', 'work')),
  title TEXT NOT NULL CHECK (LENGTH(BTRIM(title)) >= 2),
  description TEXT NOT NULL DEFAULT '',
  requirements TEXT NOT NULL DEFAULT '',
  quality_standards TEXT NOT NULL DEFAULT '',
  completion_criteria TEXT NOT NULL DEFAULT '',
  comparison_group_key TEXT,
  assignment_scope TEXT NOT NULL CHECK (assignment_scope IN ('individual', 'team', 'multi_employee')),
  structure_id TEXT REFERENCES public.structures(id) ON DELETE SET NULL,
  deadline_at TIMESTAMPTZ NOT NULL,
  distribution_mode TEXT NOT NULL CHECK (distribution_mode IN ('individual', 'competitive', 'hybrid')),
  quality_weight_pct NUMERIC(5, 2) NOT NULL CHECK (quality_weight_pct >= 0 AND quality_weight_pct <= 100),
  speed_weight_pct NUMERIC(5, 2) NOT NULL CHECK (speed_weight_pct >= 0 AND speed_weight_pct <= 100),
  deadline_weight_pct NUMERIC(5, 2) NOT NULL CHECK (deadline_weight_pct >= 0 AND deadline_weight_pct <= 100),
  base_coins INTEGER NOT NULL DEFAULT 0 CHECK (base_coins >= 0),
  max_quality_bonus_coins INTEGER NOT NULL DEFAULT 0 CHECK (max_quality_bonus_coins >= 0),
  max_speed_bonus_coins INTEGER NOT NULL DEFAULT 0 CHECK (max_speed_bonus_coins >= 0),
  deadline_bonus_coins INTEGER NOT NULL DEFAULT 0 CHECK (deadline_bonus_coins >= 0),
  rank_1_bonus_coins INTEGER NOT NULL DEFAULT 0 CHECK (rank_1_bonus_coins >= 0),
  rank_2_bonus_coins INTEGER NOT NULL DEFAULT 0 CHECK (rank_2_bonus_coins >= 0),
  rank_3_bonus_coins INTEGER NOT NULL DEFAULT 0 CHECK (rank_3_bonus_coins >= 0),
  min_quality_for_speed_bonus INTEGER NOT NULL DEFAULT 70 CHECK (min_quality_for_speed_bonus >= 0 AND min_quality_for_speed_bonus <= 100),
  expected_duration_seconds INTEGER CHECK (expected_duration_seconds IS NULL OR expected_duration_seconds > 0),
  allow_pause BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed', 'archived')),
  created_by_id TEXT NOT NULL,
  created_by_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_competitive_goals_weights_sum CHECK (
    ABS((quality_weight_pct + speed_weight_pct + deadline_weight_pct) - 100.00) < 0.01
  )
);

CREATE INDEX IF NOT EXISTS idx_comp_goals_org_status
  ON public.competitive_goals (organization_id, status, deadline_at ASC);
CREATE INDEX IF NOT EXISTS idx_comp_goals_org_comparison_group
  ON public.competitive_goals (organization_id, comparison_group_key)
  WHERE comparison_group_key IS NOT NULL;

-- 3. Per-employee goal assignments & server-authoritative completion-time tracking
CREATE TABLE IF NOT EXISTS public.competitive_goal_assignments (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  goal_id TEXT NOT NULL REFERENCES public.competitive_goals(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  user_name TEXT NOT NULL,
  structure_id TEXT REFERENCES public.structures(id) ON DELETE SET NULL,
  structure_name TEXT,
  status TEXT NOT NULL DEFAULT 'assigned' CHECK (
    status IN (
      'assigned',
      'in_progress',
      'paused',
      'pending_review',
      'corrections_requested',
      'approved',
      'rejected'
    )
  ),
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  started_at TIMESTAMPTZ,
  paused_at TIMESTAMPTZ,
  submitted_at TIMESTAMPTZ,
  reviewed_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  total_elapsed_seconds INTEGER NOT NULL DEFAULT 0 CHECK (total_elapsed_seconds >= 0),
  total_paused_seconds INTEGER NOT NULL DEFAULT 0 CHECK (total_paused_seconds >= 0),
  active_working_seconds INTEGER NOT NULL DEFAULT 0 CHECK (active_working_seconds >= 0),
  is_late BOOLEAN,
  submission_note TEXT,
  submission_count INTEGER NOT NULL DEFAULT 0 CHECK (submission_count >= 0),
  quality_score NUMERIC(5, 2) CHECK (quality_score IS NULL OR (quality_score >= 0 AND quality_score <= 100)),
  speed_score NUMERIC(5, 2) CHECK (speed_score IS NULL OR (speed_score >= 0 AND speed_score <= 100)),
  deadline_score NUMERIC(5, 2) CHECK (deadline_score IS NULL OR (deadline_score >= 0 AND deadline_score <= 100)),
  final_performance_score NUMERIC(5, 2) CHECK (final_performance_score IS NULL OR (final_performance_score >= 0 AND final_performance_score <= 100)),
  rank_position INTEGER CHECK (rank_position IS NULL OR rank_position >= 1),
  base_coins_awarded INTEGER NOT NULL DEFAULT 0 CHECK (base_coins_awarded >= 0),
  quality_bonus_awarded INTEGER NOT NULL DEFAULT 0 CHECK (quality_bonus_awarded >= 0),
  speed_bonus_awarded INTEGER NOT NULL DEFAULT 0 CHECK (speed_bonus_awarded >= 0),
  deadline_bonus_awarded INTEGER NOT NULL DEFAULT 0 CHECK (deadline_bonus_awarded >= 0),
  ranking_bonus_awarded INTEGER NOT NULL DEFAULT 0 CHECK (ranking_bonus_awarded >= 0),
  coins_awarded INTEGER NOT NULL DEFAULT 0 CHECK (coins_awarded >= 0),
  reward_issued BOOLEAN NOT NULL DEFAULT FALSE,
  reward_transaction_id TEXT,
  reviewed_by_id TEXT,
  reviewed_by_name TEXT,
  reviewer_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_comp_goal_assignment_user UNIQUE (organization_id, goal_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_comp_goal_assign_org_user
  ON public.competitive_goal_assignments (organization_id, user_id, status);
CREATE INDEX IF NOT EXISTS idx_comp_goal_assign_org_goal
  ON public.competitive_goal_assignments (organization_id, goal_id, final_performance_score DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_comp_goal_assign_review_queue
  ON public.competitive_goal_assignments (organization_id, status, submitted_at ASC)
  WHERE status = 'pending_review';

-- 4. Pause & resume interval log (supports active working time vs total elapsed time)
CREATE TABLE IF NOT EXISTS public.competitive_goal_pause_periods (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  assignment_id TEXT NOT NULL REFERENCES public.competitive_goal_assignments(id) ON DELETE CASCADE,
  goal_id TEXT NOT NULL REFERENCES public.competitive_goals(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  paused_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resumed_at TIMESTAMPTZ,
  duration_seconds INTEGER CHECK (duration_seconds IS NULL OR duration_seconds >= 0),
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_comp_goal_pauses_assignment
  ON public.competitive_goal_pause_periods (organization_id, assignment_id, paused_at ASC);

-- 5. Append-only submission & manager review history (supports corrections/resubmission)
CREATE TABLE IF NOT EXISTS public.competitive_goal_submissions (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  assignment_id TEXT NOT NULL REFERENCES public.competitive_goal_assignments(id) ON DELETE CASCADE,
  goal_id TEXT NOT NULL REFERENCES public.competitive_goals(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  attempt_number INTEGER NOT NULL CHECK (attempt_number >= 1),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  elapsed_seconds_at_submit INTEGER NOT NULL CHECK (elapsed_seconds_at_submit >= 0),
  active_seconds_at_submit INTEGER NOT NULL CHECK (active_seconds_at_submit >= 0),
  is_late BOOLEAN NOT NULL DEFAULT FALSE,
  note TEXT NOT NULL DEFAULT '',
  evidence_url TEXT,
  review_decision TEXT CHECK (review_decision IS NULL OR review_decision IN ('approved', 'rejected', 'corrections_requested')),
  quality_score NUMERIC(5, 2) CHECK (quality_score IS NULL OR (quality_score >= 0 AND quality_score <= 100)),
  reviewer_id TEXT,
  reviewer_name TEXT,
  reviewer_notes TEXT,
  reviewed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_comp_goal_submissions_assignment
  ON public.competitive_goal_submissions (organization_id, assignment_id, attempt_number DESC);

-- 6. Immutable reward payout ledger (UNIQUE constraint prevents duplicate FocusCoins awards)
CREATE TABLE IF NOT EXISTS public.competitive_goal_reward_awards (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  assignment_id TEXT NOT NULL REFERENCES public.competitive_goal_assignments(id) ON DELETE RESTRICT,
  goal_id TEXT NOT NULL REFERENCES public.competitive_goals(id) ON DELETE RESTRICT,
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  ledger_transaction_id TEXT NOT NULL REFERENCES public.coin_transactions(id) ON DELETE RESTRICT,
  base_coins INTEGER NOT NULL DEFAULT 0 CHECK (base_coins >= 0),
  quality_bonus_coins INTEGER NOT NULL DEFAULT 0 CHECK (quality_bonus_coins >= 0),
  speed_bonus_coins INTEGER NOT NULL DEFAULT 0 CHECK (speed_bonus_coins >= 0),
  deadline_bonus_coins INTEGER NOT NULL DEFAULT 0 CHECK (deadline_bonus_coins >= 0),
  ranking_bonus_coins INTEGER NOT NULL DEFAULT 0 CHECK (ranking_bonus_coins >= 0),
  total_coins INTEGER NOT NULL CHECK (total_coins >= 0),
  quality_score NUMERIC(5, 2) NOT NULL CHECK (quality_score >= 0 AND quality_score <= 100),
  speed_score NUMERIC(5, 2) NOT NULL CHECK (speed_score >= 0 AND speed_score <= 100),
  deadline_score NUMERIC(5, 2) NOT NULL CHECK (deadline_score >= 0 AND deadline_score <= 100),
  final_performance_score NUMERIC(5, 2) NOT NULL CHECK (final_performance_score >= 0 AND final_performance_score <= 100),
  rank_position INTEGER CHECK (rank_position IS NULL OR rank_position >= 1),
  award_kind TEXT NOT NULL DEFAULT 'initial' CHECK (award_kind IN ('initial', 'ranking_adjustment')),
  approved_by_id TEXT NOT NULL,
  approved_by_name TEXT NOT NULL,
  reason TEXT NOT NULL,
  awarded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_comp_goal_initial_reward UNIQUE (organization_id, assignment_id, award_kind)
);

CREATE INDEX IF NOT EXISTS idx_comp_goal_awards_org_user
  ON public.competitive_goal_reward_awards (organization_id, user_id, awarded_at DESC);

-- 7. Enable & FORCE Row-Level Security on all 5 new relational tables
--    Strictly isolated to owning tenant + Platform Owner privacy wall preserved
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'competitive_goals',
    'competitive_goal_assignments',
    'competitive_goal_pause_periods',
    'competitive_goal_submissions',
    'competitive_goal_reward_awards'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_ops_isolation_policy ON public.%I', tbl);
    EXECUTE format(
      'CREATE POLICY tenant_ops_isolation_policy ON public.%I
       USING (
         NOT public.app_is_platform_owner()
         AND organization_id = public.app_current_org_id()
       )
       WITH CHECK (
         NOT public.app_is_platform_owner()
         AND organization_id = public.app_current_org_id()
       )',
      tbl
    );
  END LOOP;
END $$;

-- 8. Least-privilege runtime role grants (append-only protection on submissions & awards)
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.competitive_goals,
  public.competitive_goal_assignments
TO focus_app_runtime;

GRANT SELECT, INSERT, UPDATE ON TABLE
  public.competitive_goal_pause_periods
TO focus_app_runtime;

GRANT SELECT, INSERT, UPDATE ON TABLE
  public.competitive_goal_submissions
TO focus_app_runtime;

GRANT SELECT, INSERT ON TABLE
  public.competitive_goal_reward_awards
TO focus_app_runtime;

-- 9. Register audit actions in audit_action_catalog
ALTER TABLE public.audit_action_catalog NO FORCE ROW LEVEL SECURITY;

INSERT INTO public.audit_action_catalog (
  action_code, audit_scope, emitter_class, allowed_actor_roles, require_matching_org, description, delegable_custom_permissions
) VALUES
  (
    'COMPETITIVE_GOAL_CREATED',
    'tenant_operational',
    'authenticated',
    ARRAY['work:owner','work:admin','work:branch_admin','work:manager','school:admin','school:branch_admin','school:teacher'],
    TRUE,
    'Competitive performance goal created and assigned',
    ARRAY['org:manage_tasks']::TEXT[]
  ),
  (
    'COMPETITIVE_GOAL_STARTED',
    'tenant_operational',
    'authenticated',
    ARRAY['work:employee','work:manager','work:branch_admin','work:admin','work:owner','school:student','school:teacher','school:branch_admin','school:admin'],
    TRUE,
    'Employee started assigned goal with server UTC timestamp',
    ARRAY[]::TEXT[]
  ),
  (
    'COMPETITIVE_GOAL_SUBMITTED',
    'tenant_operational',
    'authenticated',
    ARRAY['work:employee','work:manager','work:branch_admin','work:admin','work:owner','school:student','school:teacher','school:branch_admin','school:admin'],
    TRUE,
    'Employee submitted goal completion for manager quality review',
    ARRAY[]::TEXT[]
  ),
  (
    'COMPETITIVE_GOAL_REVIEWED',
    'tenant_operational',
    'authenticated',
    ARRAY['work:owner','work:admin','work:branch_admin','work:manager','school:admin','school:branch_admin','school:teacher'],
    TRUE,
    'Manager reviewed goal quality and issued approval, rejection, or correction request',
    ARRAY['org:manage_tasks']::TEXT[]
  ),
  (
    'COMPETITIVE_GOAL_REWARD_ISSUED',
    'tenant_operational',
    'authenticated',
    ARRAY['work:owner','work:admin','work:branch_admin','work:manager','school:admin','school:branch_admin','school:teacher'],
    TRUE,
    'Performance-based FocusCoins awarded for approved competitive goal',
    ARRAY['org:manage_tasks']::TEXT[]
  )
ON CONFLICT (action_code) DO UPDATE SET
  audit_scope = EXCLUDED.audit_scope,
  emitter_class = EXCLUDED.emitter_class,
  allowed_actor_roles = EXCLUDED.allowed_actor_roles,
  require_matching_org = EXCLUDED.require_matching_org,
  description = EXCLUDED.description,
  delegable_custom_permissions = EXCLUDED.delegable_custom_permissions;

ALTER TABLE public.audit_action_catalog FORCE ROW LEVEL SECURITY;

INSERT INTO public.schema_migrations (version, name)
VALUES (17, '017_competitive_goals_performance_rewards')
ON CONFLICT (version) DO NOTHING;

COMMIT;
