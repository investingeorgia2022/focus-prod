-- ============================================================================
-- FOCUS Rewards — PostgreSQL Migration 001: Initial Enterprise Multi-Tenant Schema
-- Safe, idempotent DDL (IF NOT EXISTS). Never drops or truncates existing data.
-- Target: Managed PostgreSQL 15+ (Cloud SQL / RDS / Neon / Supabase)
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1. Platform Governance & Plans (Global SaaS Layer)
CREATE TABLE IF NOT EXISTS platform_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  schema_version INTEGER NOT NULL DEFAULT 1,
  root_super_admin_user_id TEXT,
  official_root_owner_email TEXT NOT NULL DEFAULT 'noamiosefi@gmail.com',
  platform_name TEXT NOT NULL DEFAULT 'FOCUS Rewards',
  support_email TEXT NOT NULL DEFAULT 'support@focusrewards.com',
  allow_additional_super_admins BOOLEAN NOT NULL DEFAULT TRUE,
  require_step_up_for_sensitive_actions BOOLEAN NOT NULL DEFAULT TRUE,
  default_seat_limit INTEGER NOT NULL DEFAULT 100 CHECK (default_seat_limit > 0),
  session_ttl_days INTEGER NOT NULL DEFAULT 7 CHECK (session_ttl_days BETWEEN 1 AND 30),
  trial_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  default_trial_days INTEGER NOT NULL DEFAULT 14 CHECK (default_trial_days BETWEEN 1 AND 90),
  trial_default_plan_tier TEXT NOT NULL DEFAULT 'growth',
  trial_seat_limit INTEGER NOT NULL DEFAULT 25 CHECK (trial_seat_limit > 0),
  allow_manager_to_admin_promotion BOOLEAN NOT NULL DEFAULT TRUE,
  default_language TEXT NOT NULL DEFAULT 'en' CHECK (default_language IN ('en', 'he', 'ka')),
  global_notification_banner TEXT,
  allow_self_serve_signup BOOLEAN NOT NULL DEFAULT TRUE,
  require_email_verification BOOLEAN NOT NULL DEFAULT FALSE,
  mfa_policy TEXT NOT NULL DEFAULT 'required_for_admins' CHECK (mfa_policy IN ('optional', 'recommended', 'required_for_admins')),
  data_retention_days INTEGER NOT NULL DEFAULT 365 CHECK (data_retention_days >= 30),
  feature_controls JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS platform_plans (
  tier TEXT PRIMARY KEY CHECK (tier IN ('starter', 'growth', 'enterprise', 'custom')),
  name TEXT NOT NULL,
  monthly_price_usd NUMERIC(12, 2) NOT NULL CHECK (monthly_price_usd >= 0),
  annual_price_usd NUMERIC(12, 2) NOT NULL CHECK (annual_price_usd >= 0),
  included_seats INTEGER NOT NULL CHECK (included_seats > 0),
  per_extra_seat_usd NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (per_extra_seat_usd >= 0),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Organizations (Multi-Tenant Root Entity)
CREATE TABLE IF NOT EXISTS organizations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT UNIQUE,
  domain TEXT NOT NULL CHECK (domain IN ('school', 'work', 'platform')),
  country_code TEXT NOT NULL DEFAULT 'IL',
  currency TEXT NOT NULL DEFAULT 'USD',
  timezone TEXT NOT NULL DEFAULT 'Asia/Jerusalem',
  admin_name TEXT,
  admin_email TEXT,
  contact_phone TEXT,
  subscription_plan TEXT NOT NULL DEFAULT 'Growth',
  subscription_status TEXT NOT NULL DEFAULT 'active'
    CHECK (subscription_status IN ('active', 'trialing', 'past_due', 'suspended', 'expired', 'cancelled')),
  seat_limit INTEGER NOT NULL DEFAULT 50 CHECK (seat_limit > 0),
  monthly_price_estimate NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (monthly_price_estimate >= 0),
  access_blocked BOOLEAN NOT NULL DEFAULT FALSE,
  branding JSONB NOT NULL DEFAULT '{}'::jsonb,
  work_schedule JSONB NOT NULL DEFAULT '{}'::jsonb,
  geofence JSONB NOT NULL DEFAULT '{}'::jsonb,
  settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Users & Authentication
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  email TEXT NOT NULL,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL,
  domain TEXT NOT NULL CHECK (domain IN ('school', 'work', 'platform')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'invited', 'suspended')),
  password_hash TEXT NOT NULL,
  must_set_password BOOLEAN NOT NULL DEFAULT FALSE,
  is_root_super_admin BOOLEAN NOT NULL DEFAULT FALSE,
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  email_verified_at TIMESTAMPTZ,
  mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  mfa_secret_encrypted TEXT,
  mfa_backup_code_hashes JSONB NOT NULL DEFAULT '[]'::jsonb,
  mfa_last_used_step BIGINT,
  mfa_enrolled_at TIMESTAMPTZ,
  focus_coins INTEGER NOT NULL DEFAULT 0 CHECK (focus_coins >= 0),
  lifetime_coins INTEGER NOT NULL DEFAULT 0 CHECK (lifetime_coins >= 0),
  streak_days INTEGER NOT NULL DEFAULT 0 CHECK (streak_days >= 0),
  structure_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  custom_permissions JSONB,
  preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower_unique ON users (LOWER(email));
CREATE INDEX IF NOT EXISTS idx_users_org_role ON users (organization_id, role);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_single_root_owner ON users (is_root_super_admin) WHERE is_root_super_admin = TRUE;

CREATE TABLE IF NOT EXISTS user_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  revocation_reason TEXT,
  step_up_verified_until TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_active ON user_sessions (user_id, expires_at) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS password_resets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  used BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS email_verifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  used BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);

-- 4. Subscriptions, Payments, Invoices & Idempotent Webhooks (Commercial Layer)
CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL UNIQUE REFERENCES organizations(id) ON DELETE RESTRICT,
  plan_tier TEXT NOT NULL REFERENCES platform_plans(tier),
  plan_name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'trialing', 'past_due', 'suspended', 'expired', 'cancelled')),
  payment_status TEXT NOT NULL CHECK (payment_status IN ('paid', 'unpaid', 'overdue', 'trial', 'failed')),
  billing_cycle TEXT NOT NULL CHECK (billing_cycle IN ('monthly', 'quarterly', 'annual')),
  seat_limit INTEGER NOT NULL CHECK (seat_limit > 0),
  monthly_price_usd NUMERIC(12, 2) NOT NULL CHECK (monthly_price_usd >= 0),
  contract_price_usd NUMERIC(12, 2) NOT NULL CHECK (contract_price_usd >= 0),
  outstanding_balance_usd NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (outstanding_balance_usd >= 0),
  is_trial BOOLEAN NOT NULL DEFAULT FALSE,
  auto_renew BOOLEAN NOT NULL DEFAULT TRUE,
  access_blocked BOOLEAN NOT NULL DEFAULT FALSE,
  payment_provider TEXT CHECK (payment_provider IN ('stripe', 'paddle', 'tranzila', 'manual')),
  provider_customer_id TEXT,
  provider_subscription_id TEXT,
  failed_payment_retries INTEGER NOT NULL DEFAULT 0,
  next_payment_retry_at TIMESTAMPTZ,
  grace_period_ends_at TIMESTAMPTZ,
  start_date TIMESTAMPTZ NOT NULL,
  end_date TIMESTAMPTZ NOT NULL,
  next_billing_date TIMESTAMPTZ,
  last_payment_date TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS subscription_payments (
  id TEXT PRIMARY KEY,
  subscription_id TEXT NOT NULL REFERENCES subscriptions(id) ON DELETE RESTRICT,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  amount_usd NUMERIC(12, 2) NOT NULL CHECK (amount_usd >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL CHECK (status IN ('paid', 'failed', 'refunded', 'pending')),
  payment_method TEXT NOT NULL,
  provider TEXT CHECK (provider IN ('stripe', 'paddle', 'tranzila', 'manual')),
  provider_transaction_id TEXT,
  invoice_number TEXT UNIQUE,
  receipt_url TEXT,
  notes TEXT,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Prevents duplicate payment records for the same external gateway transaction
CREATE UNIQUE INDEX IF NOT EXISTS idx_sub_payments_provider_tx_unique
  ON subscription_payments (provider, provider_transaction_id)
  WHERE provider IS NOT NULL AND provider_transaction_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_sub_payments_org_created ON subscription_payments (organization_id, created_at DESC);

CREATE TABLE IF NOT EXISTS payment_webhook_events (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL CHECK (provider IN ('stripe', 'paddle', 'tranzila')),
  external_event_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  organization_id TEXT REFERENCES organizations(id) ON DELETE SET NULL,
  payload_sha256 TEXT NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (provider, external_event_id)
);

-- 5. Two-Level Cryptographic Invitation Codes & Duplicate-Redemption Guards
CREATE TABLE IF NOT EXISTS business_onboarding_invites (
  id TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL UNIQUE,
  token_hash TEXT NOT NULL UNIQUE,
  code_preview TEXT NOT NULL,
  target_organization_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT,
  intended_company_name TEXT,
  intended_email TEXT,
  plan_tier TEXT,
  seat_limit INTEGER,
  max_uses INTEGER NOT NULL DEFAULT 1 CHECK (max_uses > 0),
  used_count INTEGER NOT NULL DEFAULT 0 CHECK (used_count >= 0 AND used_count <= max_uses),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'expired', 'revoked')),
  expires_at TIMESTAMPTZ NOT NULL,
  created_by_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS business_invite_redemptions (
  id TEXT PRIMARY KEY,
  invite_id TEXT NOT NULL REFERENCES business_onboarding_invites(id) ON DELETE RESTRICT,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  redeemed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (invite_id, owner_user_id)
);

CREATE TABLE IF NOT EXISTS org_access_codes (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  code_hash TEXT NOT NULL UNIQUE,
  code_preview TEXT NOT NULL,
  target_role TEXT NOT NULL CHECK (target_role IN ('work:employee', 'work:manager', 'school:student', 'school:teacher')),
  team_id TEXT,
  max_uses INTEGER NOT NULL DEFAULT 1 CHECK (max_uses > 0),
  used_count INTEGER NOT NULL DEFAULT 0 CHECK (used_count >= 0 AND used_count <= max_uses),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'exhausted', 'expired', 'revoked')),
  expires_at TIMESTAMPTZ NOT NULL,
  created_by_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS org_access_code_redemptions (
  id TEXT PRIMARY KEY,
  access_code_id TEXT NOT NULL REFERENCES org_access_codes(id) ON DELETE RESTRICT,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  redeemed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (access_code_id, user_id)
);

-- 6. Tenant Operational Tables (Strictly Isolated & Protected from Platform Owner)
CREATE TABLE IF NOT EXISTS structures (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  structure_type TEXT NOT NULL,
  lead_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  parent_branch_id TEXT REFERENCES structures(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_structures_org ON structures (organization_id);

CREATE TABLE IF NOT EXISTS focus_sessions (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  structure_id TEXT REFERENCES structures(id) ON DELETE SET NULL,
  task_id TEXT,
  status TEXT NOT NULL,
  target_duration_seconds INTEGER NOT NULL CHECK (target_duration_seconds > 0),
  elapsed_seconds INTEGER NOT NULL DEFAULT 0 CHECK (elapsed_seconds >= 0),
  coins_earned INTEGER NOT NULL DEFAULT 0 CHECK (coins_earned >= 0),
  gps_verified BOOLEAN NOT NULL DEFAULT FALSE,
  started_at TIMESTAMPTZ NOT NULL,
  completed_at TIMESTAMPTZ,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS idx_focus_sessions_org_user ON focus_sessions (organization_id, user_id, started_at DESC);

CREATE TABLE IF NOT EXISTS rewards (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  description TEXT,
  cost_coins INTEGER NOT NULL CHECK (cost_coins >= 0),
  stock INTEGER,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_rewards_org ON rewards (organization_id);

CREATE TABLE IF NOT EXISTS redemptions (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  reward_id TEXT NOT NULL REFERENCES rewards(id) ON DELETE RESTRICT,
  cost_coins INTEGER NOT NULL CHECK (cost_coins >= 0),
  status TEXT NOT NULL,
  idempotency_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_redemptions_org_idempotency
  ON redemptions (organization_id, user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_redemptions_org_created ON redemptions (organization_id, created_at DESC);

CREATE TABLE IF NOT EXISTS coin_transactions (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  amount INTEGER NOT NULL,
  tx_type TEXT NOT NULL,
  reason TEXT NOT NULL,
  reference_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_coin_tx_org_user ON coin_transactions (organization_id, user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  assignee_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  structure_id TEXT REFERENCES structures(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL,
  coin_reward INTEGER NOT NULL DEFAULT 0 CHECK (coin_reward >= 0),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_tasks_org ON tasks (organization_id);

CREATE TABLE IF NOT EXISTS gps_attendance_logs (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  session_id TEXT REFERENCES focus_sessions(id) ON DELETE SET NULL,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  accuracy_meters DOUBLE PRECISION,
  inside_geofence BOOLEAN NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_gps_org_user ON gps_attendance_logs (organization_id, user_id, recorded_at DESC);

-- 7. Tamper-Evident Append-Only Audit Chain
CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  sequence_no BIGSERIAL UNIQUE NOT NULL,
  organization_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  actor_email TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  target_id TEXT,
  summary TEXT NOT NULL,
  prev_hash TEXT NOT NULL,
  entry_hash TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_org_created ON audit_logs (organization_id, created_at DESC);

INSERT INTO schema_migrations (version, name)
VALUES (1, '001_initial_enterprise_schema')
ON CONFLICT (version) DO NOTHING;

COMMIT;
