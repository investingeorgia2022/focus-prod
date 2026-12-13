-- ============================================================================
-- FOCUS Rewards — Migration 003: Persistent Login Sessions & Enterprise Benefits
-- Non-destructive, idempotent PostgreSQL migration preserving all existing rows.
-- Enforces strict tenant isolation + RLS blocking platform_admin on operational tables.
-- ============================================================================

BEGIN;

-- 1. Bounded Persistent Login ("Remember Me") columns on user_sessions
ALTER TABLE IF EXISTS user_sessions
  ADD COLUMN IF NOT EXISTS remember_me BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS absolute_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS renewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_user_sessions_user_active
  ON user_sessions (user_id, expires_at)
  WHERE revoked_at IS NULL;

-- 2. Configurable Organization Reward / Benefit Categories (tenant-isolated)
CREATE TABLE IF NOT EXISTS reward_categories (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  default_image_url TEXT,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 100,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_reward_categories_org_slug UNIQUE (organization_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_reward_categories_org_active
  ON reward_categories (organization_id, active, sort_order);

ALTER TABLE reward_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE reward_categories FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS reward_categories_tenant_isolation ON reward_categories;
CREATE POLICY reward_categories_tenant_isolation ON reward_categories
  USING (
    NOT app_is_platform_owner()
    AND organization_id = app_current_org_id()
  )
  WITH CHECK (
    NOT app_is_platform_owner()
    AND organization_id = app_current_org_id()
  );

-- 3. Enterprise Benefit Classification, Employer Approval & Eligibility on rewards
ALTER TABLE IF EXISTS rewards
  ADD COLUMN IF NOT EXISTS benefit_type TEXT NOT NULL DEFAULT 'non_monetary_privilege'
    CHECK (benefit_type IN ('employer_funded', 'third_party_voucher', 'non_monetary_privilege')),
  ADD COLUMN IF NOT EXISTS requires_approval BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS employer_approved BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS employer_approved_by_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS employer_approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS recorded_cost_usd NUMERIC(12, 2) CHECK (recorded_cost_usd IS NULL OR recorded_cost_usd >= 0),
  ADD COLUMN IF NOT EXISTS allowed_user_ids TEXT[];

-- 4. Enterprise Benefit Accounting & Department Snapshot on redemptions
ALTER TABLE IF EXISTS redemptions
  ADD COLUMN IF NOT EXISTS structure_id TEXT REFERENCES structures(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS structure_name TEXT,
  ADD COLUMN IF NOT EXISTS category TEXT,
  ADD COLUMN IF NOT EXISTS benefit_type TEXT
    CHECK (benefit_type IS NULL OR benefit_type IN ('employer_funded', 'third_party_voucher', 'non_monetary_privilege')),
  ADD COLUMN IF NOT EXISTS requires_approval BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS recorded_cost_usd NUMERIC(12, 2) CHECK (recorded_cost_usd IS NULL OR recorded_cost_usd >= 0);

CREATE INDEX IF NOT EXISTS idx_redemptions_org_structure_status
  ON redemptions (organization_id, structure_id, status);

INSERT INTO schema_migrations (version, name)
VALUES (3, '003_persistent_sessions_and_enterprise_benefits')
ON CONFLICT (version) DO NOTHING;

COMMIT;
