-- ============================================================================
-- FOCUS Rewards — PostgreSQL Migration 006: Schema Reconciliation & Missing Tables
-- Safe, idempotent DDL preserving all existing records, roles, and tenant isolation.
-- Reconciles:
--   1. Legacy duplicate platform_plan_configs (migrates & drops if present).
--   2. Missing columns & status/tier CHECK parity across 001-003 tables.
--   3. Missing collections from FocusDatabaseSchema:
--      invitations, focus_events, goals, challenges, notifications,
--      subscription_contracts, subscription_history,
--      class_timetables, live_lesson_sessions, school_gps_events.
--   4. Standardized session helpers + ENABLE & FORCE ROW LEVEL SECURITY across
--      all tenant-scoped and auth/audit tables.
-- ============================================================================

BEGIN;

-- 0. Ensure transaction-local session context helper includes user_id
CREATE OR REPLACE FUNCTION app_current_user_id() RETURNS TEXT LANGUAGE SQL STABLE AS $$
  SELECT NULLIF(current_setting('app.current_user_id', true), '');
$$;

-- 1. Reconcile platform_plans and eliminate legacy duplicate platform_plan_configs if present
ALTER TABLE IF EXISTS platform_plans
  ALTER COLUMN annual_price_usd DROP NOT NULL;

DO $$
DECLARE
  c_name TEXT;
BEGIN
  FOR c_name IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    WHERE rel.relname = 'platform_plans'
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) LIKE '%tier%'
  LOOP
    EXECUTE format('ALTER TABLE platform_plans DROP CONSTRAINT %I', c_name);
  END LOOP;
END $$;

ALTER TABLE platform_plans
  ADD CONSTRAINT platform_plans_tier_check
    CHECK (tier IN ('starter', 'growth', 'institutional', 'enterprise', 'custom'));

ALTER TABLE platform_plans
  ADD COLUMN IF NOT EXISTS max_teams INTEGER CHECK (max_teams IS NULL OR max_teams >= 1),
  ADD COLUMN IF NOT EXISTS allows_additional_seats BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS features JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS highlights JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS updated_by_id TEXT;

DO $$
BEGIN
  IF to_regclass('public.platform_plan_configs') IS NOT NULL THEN
    INSERT INTO platform_plans (
      tier, name, monthly_price_usd, annual_price_usd, included_seats,
      max_teams, allows_additional_seats, per_extra_seat_usd,
      features, highlights, active, updated_by_id, updated_at
    )
    SELECT
      tier, name, monthly_price_usd, annual_price_usd, included_seats,
      max_teams, allows_additional_seats, per_extra_seat_usd,
      features, highlights, active, updated_by_id, updated_at
    FROM platform_plan_configs
    ON CONFLICT (tier) DO UPDATE SET
      name = EXCLUDED.name,
      monthly_price_usd = EXCLUDED.monthly_price_usd,
      annual_price_usd = COALESCE(EXCLUDED.annual_price_usd, platform_plans.annual_price_usd),
      included_seats = EXCLUDED.included_seats,
      max_teams = EXCLUDED.max_teams,
      allows_additional_seats = EXCLUDED.allows_additional_seats,
      per_extra_seat_usd = EXCLUDED.per_extra_seat_usd,
      features = EXCLUDED.features,
      highlights = EXCLUDED.highlights,
      active = EXCLUDED.active,
      updated_by_id = EXCLUDED.updated_by_id,
      updated_at = EXCLUDED.updated_at;

    DROP TABLE platform_plan_configs;
  END IF;
END $$;

ALTER TABLE platform_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_plans FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS platform_plans_read_all ON platform_plans;
CREATE POLICY platform_plans_read_all ON platform_plans
  FOR SELECT
  USING (TRUE);
DROP POLICY IF EXISTS platform_plans_write_platform_owner ON platform_plans;
CREATE POLICY platform_plans_write_platform_owner ON platform_plans
  FOR ALL
  USING (app_is_platform_owner())
  WITH CHECK (app_is_platform_owner());

-- 2. Reconcile platform_settings columns
ALTER TABLE IF EXISTS platform_settings
  ADD COLUMN IF NOT EXISTS last_migrated_at TIMESTAMPTZ;

-- 3. Reconcile organizations constraints and missing columns
DO $$
DECLARE
  c_name TEXT;
BEGIN
  FOR c_name IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    WHERE rel.relname = 'organizations'
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) LIKE '%subscription_status%'
  LOOP
    EXECUTE format('ALTER TABLE organizations DROP CONSTRAINT %I', c_name);
  END LOOP;
END $$;

ALTER TABLE organizations
  ADD CONSTRAINT organizations_subscription_status_check
    CHECK (subscription_status IN ('active', 'trialing', 'past_due', 'suspended', 'expired', 'cancelled', 'pending_payment', 'grace_period'));

ALTER TABLE organizations
  ADD COLUMN IF NOT EXISTS age_group_tier TEXT NOT NULL DEFAULT 'university_adult'
    CHECK (age_group_tier IN ('elementary', 'secondary', 'university_adult')),
  ADD COLUMN IF NOT EXISTS tagline TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS logo_url TEXT,
  ADD COLUMN IF NOT EXISTS custom_subdomain TEXT,
  ADD COLUMN IF NOT EXISTS brand_accent TEXT NOT NULL DEFAULT '#1E3A5F',
  ADD COLUMN IF NOT EXISTS points_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS reward_budget JSONB,
  ADD COLUMN IF NOT EXISTS security_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS features_config JSONB,
  ADD COLUMN IF NOT EXISTS interruption_policy JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE UNIQUE INDEX IF NOT EXISTS idx_organizations_custom_subdomain_unique
  ON organizations (LOWER(custom_subdomain))
  WHERE custom_subdomain IS NOT NULL;

-- 4. Reconcile users columns
ALTER TABLE IF EXISTS users
  ADD COLUMN IF NOT EXISTS admin_permissions JSONB,
  ADD COLUMN IF NOT EXISTS phone_number TEXT,
  ADD COLUMN IF NOT EXISTS structure_id TEXT,
  ADD COLUMN IF NOT EXISTS invited_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS mfa_pending_secret_encrypted TEXT,
  ADD COLUMN IF NOT EXISTS today_focused_minutes INTEGER NOT NULL DEFAULT 0 CHECK (today_focused_minutes >= 0),
  ADD COLUMN IF NOT EXISTS weekly_focused_minutes INTEGER NOT NULL DEFAULT 0 CHECK (weekly_focused_minutes >= 0),
  ADD COLUMN IF NOT EXISTS monthly_focused_minutes INTEGER NOT NULL DEFAULT 0 CHECK (monthly_focused_minutes >= 0),
  ADD COLUMN IF NOT EXISTS xp_points INTEGER NOT NULL DEFAULT 0 CHECK (xp_points >= 0),
  ADD COLUMN IF NOT EXISTS level INTEGER NOT NULL DEFAULT 1 CHECK (level >= 1),
  ADD COLUMN IF NOT EXISTS loyalty_tier TEXT CHECK (loyalty_tier IS NULL OR loyalty_tier IN ('Silver', 'Gold', 'Platinum')),
  ADD COLUMN IF NOT EXISTS parental_consent_confirmed BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS last_gps_verification JSONB;

-- 5. Reconcile user_sessions, password_resets, email_verifications
ALTER TABLE IF EXISTS user_sessions
  ADD COLUMN IF NOT EXISTS domain TEXT,
  ADD COLUMN IF NOT EXISTS role TEXT;

ALTER TABLE IF EXISTS password_resets
  ADD COLUMN IF NOT EXISTS organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE;

ALTER TABLE IF EXISTS email_verifications
  ADD COLUMN IF NOT EXISTS organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE;

-- 6. Reconcile structures columns
ALTER TABLE IF EXISTS structures
  ADD COLUMN IF NOT EXISTS domain TEXT CHECK (domain IS NULL OR domain IN ('school', 'work')),
  ADD COLUMN IF NOT EXISTS grade_label TEXT,
  ADD COLUMN IF NOT EXISTS section_label TEXT,
  ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS participant_count INTEGER NOT NULL DEFAULT 0 CHECK (participant_count >= 0),
  ADD COLUMN IF NOT EXISTS weekly_aggregate_minutes INTEGER NOT NULL DEFAULT 0 CHECK (weekly_aggregate_minutes >= 0),
  ADD COLUMN IF NOT EXISTS goal_participation_rate NUMERIC(5, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS healthy_break_rate NUMERIC(5, 2) NOT NULL DEFAULT 0;

-- 7. Reconcile subscriptions & subscription_payments constraints and missing columns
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
      AND (
        pg_get_constraintdef(con.oid) LIKE '%status%'
        OR pg_get_constraintdef(con.oid) LIKE '%payment_status%'
      )
  LOOP
    EXECUTE format('ALTER TABLE subscriptions DROP CONSTRAINT %I', c_name);
  END LOOP;
END $$;

ALTER TABLE subscriptions
  ADD CONSTRAINT subscriptions_status_check
    CHECK (status IN ('active', 'trialing', 'past_due', 'suspended', 'expired', 'cancelled', 'pending_payment', 'grace_period')),
  ADD CONSTRAINT subscriptions_payment_status_check
    CHECK (payment_status IN ('paid', 'pending', 'unpaid', 'overdue', 'trial', 'failed'));

ALTER TABLE subscriptions
  ADD COLUMN IF NOT EXISTS organization_name TEXT,
  ADD COLUMN IF NOT EXISTS domain TEXT CHECK (domain IS NULL OR domain IN ('school', 'work')),
  ADD COLUMN IF NOT EXISTS admin_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS admin_name TEXT,
  ADD COLUMN IF NOT EXISTS contact_email TEXT,
  ADD COLUMN IF NOT EXISTS contact_phone TEXT,
  ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'USD',
  ADD COLUMN IF NOT EXISTS original_start_date TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS block_when_unpaid BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS manual_renewal_required BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS scheduled_cancellation_date TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS grace_period_days INTEGER NOT NULL DEFAULT 7 CHECK (grace_period_days >= 0),
  ADD COLUMN IF NOT EXISTS expiration_notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS notified_thresholds_days JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS suspension_reason TEXT,
  ADD COLUMN IF NOT EXISTS cancellation_reason TEXT,
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS trial_started_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS trial_ends_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS invited_by_platform_code_id TEXT;

DO $$
DECLARE
  c_name TEXT;
BEGIN
  FOR c_name IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    WHERE rel.relname = 'subscription_payments'
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) LIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE subscription_payments DROP CONSTRAINT %I', c_name);
  END LOOP;
END $$;

ALTER TABLE subscription_payments
  ADD CONSTRAINT subscription_payments_status_check
    CHECK (status IN ('paid', 'pending', 'overdue', 'failed', 'refunded'));

ALTER TABLE subscription_payments
  ADD COLUMN IF NOT EXISTS billing_period_start TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS billing_period_end TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS due_date TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS method TEXT,
  ADD COLUMN IF NOT EXISTS recorded_by_id TEXT,
  ADD COLUMN IF NOT EXISTS recorded_by_name TEXT;

-- 8. Reconcile onboarding invites, access codes, rewards, redemptions, focus_sessions, tasks, ledger, audit_logs
ALTER TABLE IF EXISTS business_onboarding_invites
  ADD COLUMN IF NOT EXISTS code_encrypted TEXT,
  ADD COLUMN IF NOT EXISTS token_encrypted TEXT,
  ADD COLUMN IF NOT EXISTS target_organization_name TEXT,
  ADD COLUMN IF NOT EXISTS redeemed_registrations JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS created_by_name TEXT,
  ADD COLUMN IF NOT EXISTS revoked_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS revoked_by_id TEXT,
  ADD COLUMN IF NOT EXISTS notes TEXT;

ALTER TABLE IF EXISTS org_access_codes
  ALTER COLUMN target_role DROP NOT NULL;

ALTER TABLE IF EXISTS org_access_codes
  ADD COLUMN IF NOT EXISTS code_type TEXT CHECK (code_type IS NULL OR code_type IN ('manager', 'employee')),
  ADD COLUMN IF NOT EXISTS code_encrypted TEXT,
  ADD COLUMN IF NOT EXISTS label TEXT,
  ADD COLUMN IF NOT EXISTS assigned_role TEXT CHECK (assigned_role IS NULL OR assigned_role IN ('work:manager', 'work:employee')),
  ADD COLUMN IF NOT EXISTS structure_id TEXT REFERENCES structures(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS preset_permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS delegation JSONB,
  ADD COLUMN IF NOT EXISTS permission_template_id TEXT,
  ADD COLUMN IF NOT EXISTS joined_users JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS created_by_name TEXT,
  ADD COLUMN IF NOT EXISTS revoked_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS revoked_by_id TEXT;

ALTER TABLE IF EXISTS reward_categories
  ADD COLUMN IF NOT EXISTS default_funding_type TEXT
    CHECK (default_funding_type IS NULL OR default_funding_type IN ('employer_funded', 'third_party_voucher', 'non_monetary_privilege')),
  ADD COLUMN IF NOT EXISTS requires_owner_approval BOOLEAN DEFAULT FALSE;

ALTER TABLE IF EXISTS rewards
  ADD COLUMN IF NOT EXISTS domain TEXT CHECK (domain IS NULL OR domain IN ('school', 'work')),
  ADD COLUMN IF NOT EXISTS category TEXT,
  ADD COLUMN IF NOT EXISTS image_url TEXT,
  ADD COLUMN IF NOT EXISTS featured BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS popular BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS is_new BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS limited_time_label TEXT,
  ADD COLUMN IF NOT EXISTS archived BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS available_from TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS per_user_limit INTEGER,
  ADD COLUMN IF NOT EXISTS target_audience TEXT NOT NULL DEFAULT 'all',
  ADD COLUMN IF NOT EXISTS allowed_structure_ids JSONB,
  ADD COLUMN IF NOT EXISTS fulfillment_type TEXT,
  ADD COLUMN IF NOT EXISTS provider_type TEXT,
  ADD COLUMN IF NOT EXISTS exclusive BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS redemption_terms TEXT,
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS custom_edited BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS replaced_from_id TEXT,
  ADD COLUMN IF NOT EXISTS replaced_by_id TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_by TEXT;

ALTER TABLE IF EXISTS redemptions
  ADD COLUMN IF NOT EXISTS domain TEXT CHECK (domain IS NULL OR domain IN ('school', 'work')),
  ADD COLUMN IF NOT EXISTS user_name TEXT,
  ADD COLUMN IF NOT EXISTS reward_title TEXT,
  ADD COLUMN IF NOT EXISTS reward_image_url TEXT,
  ADD COLUMN IF NOT EXISTS redemption_code TEXT,
  ADD COLUMN IF NOT EXISTS requested_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS resolved_by TEXT;

ALTER TABLE IF EXISTS focus_sessions
  ADD COLUMN IF NOT EXISTS domain TEXT CHECK (domain IS NULL OR domain IN ('school', 'work')),
  ADD COLUMN IF NOT EXISTS session_mode TEXT,
  ADD COLUMN IF NOT EXISTS goal_id TEXT,
  ADD COLUMN IF NOT EXISTS lesson_slot_id TEXT,
  ADD COLUMN IF NOT EXISTS lesson_subject TEXT,
  ADD COLUMN IF NOT EXISTS live_lesson_id TEXT,
  ADD COLUMN IF NOT EXISTS gps_verified_at_start BOOLEAN,
  ADD COLUMN IF NOT EXISTS gps_status TEXT,
  ADD COLUMN IF NOT EXISTS last_gps_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_distance_meters DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS gps_out_of_bounds_strikes INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS geofence_disconnect_reason TEXT,
  ADD COLUMN IF NOT EXISTS last_resumed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_interrupted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS validated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS interruption_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_interruption_seconds INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS unverified_seconds_excluded INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_synced_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reward_ledger_applied BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS interruptions JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE IF EXISTS tasks
  ADD COLUMN IF NOT EXISTS domain TEXT CHECK (domain IS NULL OR domain IN ('school', 'work')),
  ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS scope TEXT NOT NULL DEFAULT 'individual',
  ADD COLUMN IF NOT EXISTS assigned_to_user_name TEXT,
  ADD COLUMN IF NOT EXISTS goal_id TEXT,
  ADD COLUMN IF NOT EXISTS created_by_id TEXT,
  ADD COLUMN IF NOT EXISTS created_by_name TEXT,
  ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'medium',
  ADD COLUMN IF NOT EXISTS progress_pct NUMERIC(5, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS due_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS requires_approval BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS approved_by_id TEXT,
  ADD COLUMN IF NOT EXISTS approved_by_name TEXT,
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS coin_reward_applied BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS linked_focus_minutes INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE IF EXISTS coin_transactions
  ADD COLUMN IF NOT EXISTS domain TEXT CHECK (domain IS NULL OR domain IN ('school', 'work')),
  ADD COLUMN IF NOT EXISTS user_name TEXT,
  ADD COLUMN IF NOT EXISTS entry_type TEXT CHECK (entry_type IS NULL OR entry_type IN ('credit', 'debit')),
  ADD COLUMN IF NOT EXISTS source TEXT,
  ADD COLUMN IF NOT EXISTS actor_id TEXT,
  ADD COLUMN IF NOT EXISTS actor_name TEXT,
  ADD COLUMN IF NOT EXISTS balance_after INTEGER;

ALTER TABLE IF EXISTS audit_logs
  ADD COLUMN IF NOT EXISTS domain TEXT,
  ADD COLUMN IF NOT EXISTS resource_type TEXT,
  ADD COLUMN IF NOT EXISTS security_context JSONB;

ALTER TABLE IF EXISTS performance_goals
  ADD COLUMN IF NOT EXISTS assigned_user_name TEXT,
  ADD COLUMN IF NOT EXISTS assigned_structure_name TEXT,
  ADD COLUMN IF NOT EXISTS qualitative_reviewer_name TEXT;

ALTER TABLE IF EXISTS bonus_approvals
  ADD COLUMN IF NOT EXISTS previous_reward_type TEXT
    CHECK (previous_reward_type IS NULL OR previous_reward_type IN ('cash', 'gift_card', 'physical_reward', 'focus_coins')),
  ADD COLUMN IF NOT EXISTS new_reward_type TEXT
    CHECK (new_reward_type IS NULL OR new_reward_type IN ('cash', 'gift_card', 'physical_reward', 'focus_coins'));

-- 9. Missing Tables from FocusDatabaseSchema
CREATE TABLE IF NOT EXISTS invitations (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  role TEXT NOT NULL,
  structure_id TEXT REFERENCES structures(id) ON DELETE SET NULL,
  admin_permissions JSONB,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked')),
  created_by_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  revoked_by_id TEXT
);
CREATE INDEX IF NOT EXISTS idx_invitations_org_status ON invitations (organization_id, status, expires_at);

CREATE TABLE IF NOT EXISTS focus_events (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES focus_sessions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (
    event_type IN (
      'session_started',
      'session_paused',
      'session_resumed',
      'session_interrupted',
      'session_interruption_recovered',
      'break_taken',
      'session_completed',
      'session_cancelled'
    )
  ),
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  note TEXT
);
CREATE INDEX IF NOT EXISTS idx_focus_events_org_session ON focus_events (organization_id, session_id, occurred_at DESC);

CREATE TABLE IF NOT EXISTS goals (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  domain TEXT NOT NULL CHECK (domain IN ('school', 'work')),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  scope TEXT NOT NULL CHECK (scope IN ('personal', 'group', 'organization')),
  owner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  structure_id TEXT REFERENCES structures(id) ON DELETE SET NULL,
  target_value NUMERIC(14, 2) NOT NULL CHECK (target_value >= 0),
  current_value NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (current_value >= 0),
  unit TEXT NOT NULL CHECK (unit IN ('minutes', 'tasks', 'sessions')),
  due_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'archived')),
  created_by_id TEXT NOT NULL,
  created_by_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_goals_org_status ON goals (organization_id, status);

CREATE TABLE IF NOT EXISTS challenges (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  domain TEXT NOT NULL CHECK (domain IN ('school', 'work')),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  cadence TEXT NOT NULL CHECK (cadence IN ('daily', 'weekly', 'special')),
  target_minutes_or_count INTEGER NOT NULL CHECK (target_minutes_or_count > 0),
  unit TEXT NOT NULL CHECK (unit IN ('minutes', 'sessions', 'breaks')),
  coin_reward INTEGER NOT NULL DEFAULT 0 CHECK (coin_reward >= 0),
  created_by TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_challenges_org_active ON challenges (organization_id, active);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('points', 'achievement', 'reward', 'challenge', 'task', 'system')),
  read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notifications_org_user ON notifications (organization_id, user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS subscription_contracts (
  id TEXT PRIMARY KEY,
  subscription_id TEXT NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  version INTEGER NOT NULL CHECK (version >= 1),
  plan_name TEXT NOT NULL,
  billing_cycle TEXT NOT NULL CHECK (billing_cycle IN ('monthly', 'quarterly', 'annual')),
  price_monthly_usd NUMERIC(12, 2) NOT NULL CHECK (price_monthly_usd >= 0),
  contract_total_usd NUMERIC(12, 2) NOT NULL CHECK (contract_total_usd >= 0),
  seat_limit INTEGER NOT NULL CHECK (seat_limit > 0),
  start_date TIMESTAMPTZ NOT NULL,
  end_date TIMESTAMPTZ NOT NULL,
  auto_renew BOOLEAN NOT NULL DEFAULT TRUE,
  manual_renewal_required BOOLEAN NOT NULL DEFAULT FALSE,
  grace_period_days INTEGER NOT NULL DEFAULT 7 CHECK (grace_period_days >= 0),
  status TEXT NOT NULL CHECK (status IN ('active', 'renewed', 'extended', 'expired', 'cancelled', 'superseded')),
  terms_summary TEXT NOT NULL DEFAULT '',
  created_by_id TEXT NOT NULL,
  created_by_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (subscription_id, version)
);
CREATE INDEX IF NOT EXISTS idx_sub_contracts_org ON subscription_contracts (organization_id, subscription_id, version DESC);

CREATE TABLE IF NOT EXISTS subscription_history (
  id TEXT PRIMARY KEY,
  subscription_id TEXT NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  organization_name TEXT NOT NULL,
  action TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  previous_values JSONB,
  new_values JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_sub_history_org_created ON subscription_history (organization_id, created_at DESC);

CREATE TABLE IF NOT EXISTS class_timetables (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  class_structure_id TEXT NOT NULL REFERENCES structures(id) ON DELETE CASCADE,
  class_name TEXT NOT NULL,
  grade_label TEXT NOT NULL DEFAULT '',
  section_label TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  academic_term TEXT,
  slots JSONB NOT NULL DEFAULT '[]'::jsonb,
  temporary_overrides JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_by_id TEXT NOT NULL,
  updated_by_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_class_timetables_org_class ON class_timetables (organization_id, class_structure_id);

CREATE TABLE IF NOT EXISTS live_lesson_sessions (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  class_structure_id TEXT NOT NULL REFERENCES structures(id) ON DELETE CASCADE,
  class_name TEXT NOT NULL,
  timetable_id TEXT NOT NULL REFERENCES class_timetables(id) ON DELETE CASCADE,
  slot_id TEXT,
  subject TEXT NOT NULL,
  teacher_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  teacher_name TEXT NOT NULL,
  date_key TEXT NOT NULL,
  scheduled_start_time TEXT NOT NULL,
  scheduled_end_time TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'ended', 'cancelled')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ,
  attendance JSONB NOT NULL DEFAULT '[]'::jsonb,
  suspicious_notes JSONB NOT NULL DEFAULT '[]'::jsonb
);
CREATE INDEX IF NOT EXISTS idx_live_lessons_org_status ON live_lesson_sessions (organization_id, status, date_key DESC);

CREATE TABLE IF NOT EXISTS school_gps_events (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_name TEXT NOT NULL,
  class_structure_id TEXT REFERENCES structures(id) ON DELETE SET NULL,
  class_name TEXT,
  session_id TEXT REFERENCES focus_sessions(id) ON DELETE SET NULL,
  live_lesson_id TEXT REFERENCES live_lesson_sessions(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  reason TEXT NOT NULL,
  distance_meters DOUBLE PRECISION,
  accuracy_meters DOUBLE PRECISION,
  approved_radius_meters DOUBLE PRECISION,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_school_gps_events_org_time ON school_gps_events (organization_id, occurred_at DESC);

-- 10. Enable & FORCE Row-Level Security on all newly created tenant operational tables
-- Strictly isolated to owning tenant + Platform Owner privacy wall preserved
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'invitations',
    'focus_events',
    'goals',
    'challenges',
    'notifications',
    'class_timetables',
    'live_lesson_sessions',
    'school_gps_events'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_ops_isolation_policy ON %I', tbl);
    EXECUTE format(
      'CREATE POLICY tenant_ops_isolation_policy ON %I
       USING (
         NOT app_is_platform_owner()
         AND organization_id = app_current_org_id()
       )
       WITH CHECK (
         NOT app_is_platform_owner()
         AND organization_id = app_current_org_id()
       )',
      tbl
    );
  END LOOP;
END $$;

-- Commercial subscription history/contracts (visible to owning org + platform owner)
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'subscription_contracts',
    'subscription_history'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS commercial_tenant_policy ON %I', tbl);
    EXECUTE format(
      'CREATE POLICY commercial_tenant_policy ON %I
       USING (app_is_platform_owner() OR organization_id = app_current_org_id())
       WITH CHECK (app_is_platform_owner() OR organization_id = app_current_org_id())',
      tbl
    );
  END LOOP;
END $$;

-- 11. Close RLS gaps on previously unprotected auth/session & audit tables from 001
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'user_sessions',
    'password_resets',
    'email_verifications'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS session_org_isolation_policy ON %I', tbl);
    EXECUTE format(
      'CREATE POLICY session_org_isolation_policy ON %I
       USING (organization_id = app_current_org_id())
       WITH CHECK (organization_id = app_current_org_id())',
      tbl
    );
  END LOOP;
END $$;

ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS audit_logs_isolation_policy ON audit_logs;
CREATE POLICY audit_logs_isolation_policy ON audit_logs
  USING (app_is_platform_owner() OR organization_id = app_current_org_id())
  WITH CHECK (app_is_platform_owner() OR organization_id = app_current_org_id());

INSERT INTO schema_migrations (version, name)
VALUES (6, '006_schema_reconciliation_and_missing_tables')
ON CONFLICT (version) DO NOTHING;

COMMIT;
