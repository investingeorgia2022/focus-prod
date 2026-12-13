-- ============================================================================
-- FOCUS Rewards — PostgreSQL Migration 002: Row-Level Security (RLS)
-- Enforces BOTH:
--   1) Strict tenant isolation (Org A can NEVER query or mutate Org B).
--   2) Root Platform Owner Privacy Wall (platform:platform_admin CANNOT read
--      or write tenant operational tables: focus_sessions, gps_attendance_logs,
--      rewards, redemptions, coin_transactions, tasks, structures).
--
-- Application connections MUST set per-transaction session context via:
--   SELECT set_config('app.current_org_id', $1, true);
--   SELECT set_config('app.current_role',   $2, true);
--   SELECT set_config('app.current_user_id',$3, true);
-- ============================================================================

BEGIN;

-- Helper functions reading transaction-local session context safely
CREATE OR REPLACE FUNCTION app_current_org_id() RETURNS TEXT LANGUAGE SQL STABLE AS $$
  SELECT NULLIF(current_setting('app.current_org_id', true), '');
$$;

CREATE OR REPLACE FUNCTION app_current_role() RETURNS TEXT LANGUAGE SQL STABLE AS $$
  SELECT NULLIF(current_setting('app.current_role', true), '');
$$;

CREATE OR REPLACE FUNCTION app_is_platform_owner() RETURNS BOOLEAN LANGUAGE SQL STABLE AS $$
  SELECT COALESCE(current_setting('app.current_role', true), '') = 'platform:platform_admin';
$$;

-- ----------------------------------------------------------------------------
-- TENANT OPERATIONAL TABLES:
-- Strict org isolation + EXPLICITLY DENY platform:platform_admin!
-- ----------------------------------------------------------------------------

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'structures',
    'focus_sessions',
    'rewards',
    'redemptions',
    'coin_transactions',
    'tasks',
    'gps_attendance_logs',
    'org_access_codes',
    'org_access_code_redemptions'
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

-- ----------------------------------------------------------------------------
-- USERS TABLE:
--   - Tenant users see only their own organization.
--   - Platform Owner sees ONLY platform admins and Business Owners (work:owner / work:admin / school:admin),
--     NEVER regular employees or students.
-- ----------------------------------------------------------------------------
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE users FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS users_tenant_and_privacy_policy ON users;

CREATE POLICY users_tenant_and_privacy_policy ON users
  USING (
    (
      NOT app_is_platform_owner()
      AND organization_id = app_current_org_id()
    )
    OR (
      app_is_platform_owner()
      AND role IN ('platform:platform_admin', 'work:owner', 'work:admin', 'school:admin')
    )
  )
  WITH CHECK (
    (
      NOT app_is_platform_owner()
      AND organization_id = app_current_org_id()
    )
    OR (
      app_is_platform_owner()
      AND role IN ('platform:platform_admin', 'work:owner', 'work:admin', 'school:admin')
    )
  );

-- ----------------------------------------------------------------------------
-- COMMERCIAL TABLES (organizations, subscriptions, subscription_payments):
--   - Platform Owner has full commercial visibility across all organizations.
--   - Business Owners / Tenant members can access ONLY their own organization_id.
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['subscriptions', 'subscription_payments']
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

ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE organizations FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS organizations_commercial_policy ON organizations;
CREATE POLICY organizations_commercial_policy ON organizations
  USING (app_is_platform_owner() OR id = app_current_org_id())
  WITH CHECK (app_is_platform_owner() OR id = app_current_org_id());

-- ----------------------------------------------------------------------------
-- PLATFORM-ONLY TABLES (platform_settings, business_onboarding_invites, payment_webhook_events):
--   - Restricted to platform:platform_admin only.
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'platform_settings',
    'business_onboarding_invites',
    'business_invite_redemptions',
    'payment_webhook_events'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS platform_owner_only_policy ON %I', tbl);
    EXECUTE format(
      'CREATE POLICY platform_owner_only_policy ON %I
       USING (app_is_platform_owner())
       WITH CHECK (app_is_platform_owner())',
      tbl
    );
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- APPEND-ONLY IMMUTABILITY TRIGGER ON AUDIT LOGS
-- Prevents UPDATE or DELETE even from privileged application connections.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION prevent_audit_log_mutation() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only and cannot be modified or deleted.';
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON audit_logs;
CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_mutation();

INSERT INTO schema_migrations (version, name)
VALUES (2, '002_row_level_security')
ON CONFLICT (version) DO NOTHING;

COMMIT;
