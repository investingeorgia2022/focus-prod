-- ============================================================================
-- FOCUS Rewards — PostgreSQL Migration 018:
--   1. Business ROI Assumptions & Reporting
--   2. Smart Notifications & Per-User Preferences
--   3. Business Performance Forecast Targets
--
-- Strictly additive, non-destructive migration preserving migrations 001–017.
-- Enables + FORCES Row-Level Security on all new relational tables, enforces
-- strict tenant isolation, preserves the Root Platform Owner privacy wall,
-- and registers audit actions in public.audit_action_catalog.
--
-- Execution role: focus_migrator (within a single atomic transaction).
-- ============================================================================

BEGIN;

DO $$
BEGIN
  IF CURRENT_USER <> 'focus_migrator' THEN
    RAISE EXCEPTION 'Migration 018 must execute as focus_migrator (run SET ROLE focus_migrator first). Current role: %', CURRENT_USER;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.schema_migrations WHERE version = 17) THEN
    RAISE EXCEPTION 'Migration 017 prerequisite missing from schema_migrations. Apply 001-017 first.';
  END IF;
END $$;

-- 1. Business ROI Financial Assumptions (one configurable row per organization)
CREATE TABLE IF NOT EXISTS public.business_roi_assumptions (
  organization_id TEXT PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (LENGTH(BTRIM(currency)) >= 3 AND LENGTH(BTRIM(currency)) <= 8),
  estimated_value_per_completed_goal NUMERIC(14, 2) CHECK (estimated_value_per_completed_goal IS NULL OR estimated_value_per_completed_goal >= 0),
  hourly_labor_value NUMERIC(14, 2) CHECK (hourly_labor_value IS NULL OR hourly_labor_value >= 0),
  monthly_operational_cost NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (monthly_operational_cost >= 0),
  monthly_reward_cost_override NUMERIC(14, 2) CHECK (monthly_reward_cost_override IS NULL OR monthly_reward_cost_override >= 0),
  monthly_subscription_cost_override NUMERIC(14, 2) CHECK (monthly_subscription_cost_override IS NULL OR monthly_subscription_cost_override >= 0),
  notes TEXT NOT NULL DEFAULT '',
  updated_by_id TEXT NOT NULL,
  updated_by_name TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Per-User Smart Notification Preferences
CREATE TABLE IF NOT EXISTS public.notification_preferences (
  user_id TEXT PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  organization_id TEXT NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  in_app_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  email_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  push_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  quiet_hours_start TEXT CHECK (quiet_hours_start IS NULL OR quiet_hours_start ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  quiet_hours_end TEXT CHECK (quiet_hours_end IS NULL OR quiet_hours_end ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  disabled_event_types TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notif_prefs_org
  ON public.notification_preferences (organization_id);

-- 3. Smart Notifications (deduplicated, role-aware, multi-channel status tracking)
CREATE TABLE IF NOT EXISTS public.smart_notifications (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  recipient_role TEXT NOT NULL,
  event_type TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('employee', 'manager', 'owner', 'system')),
  severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'success', 'warning', 'critical')),
  title TEXT NOT NULL CHECK (LENGTH(BTRIM(title)) >= 1),
  message TEXT NOT NULL CHECK (LENGTH(BTRIM(message)) >= 1),
  action_route TEXT,
  entity_type TEXT,
  entity_id TEXT,
  essential BOOLEAN NOT NULL DEFAULT FALSE,
  dedup_key TEXT NOT NULL CHECK (LENGTH(BTRIM(dedup_key)) >= 1),
  channel_in_app BOOLEAN NOT NULL DEFAULT TRUE,
  channel_email_status TEXT NOT NULL DEFAULT 'disabled'
    CHECK (channel_email_status IN ('disabled', 'pending', 'sent', 'failed', 'skipped_unconfigured', 'suppressed_quiet_hours')),
  channel_push_status TEXT NOT NULL DEFAULT 'disabled'
    CHECK (channel_push_status IN ('disabled', 'pending', 'ready_client', 'suppressed_quiet_hours')),
  sender_id TEXT,
  sender_name TEXT,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_smart_notifications_dedup UNIQUE (organization_id, user_id, dedup_key)
);

CREATE INDEX IF NOT EXISTS idx_smart_notif_org_user_created
  ON public.smart_notifications (organization_id, user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_smart_notif_org_user_unread
  ON public.smart_notifications (organization_id, user_id, is_read)
  WHERE is_read = FALSE;

-- 4. Business Performance Forecast Targets (Monthly & Quarterly)
CREATE TABLE IF NOT EXISTS public.performance_targets (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  structure_id TEXT REFERENCES public.structures(id) ON DELETE CASCADE,
  period_type TEXT NOT NULL CHECK (period_type IN ('monthly', 'quarterly')),
  period_key TEXT NOT NULL CHECK (period_key ~ '^\d{4}-(0[1-9]|1[0-2]|Q[1-4])$'),
  target_completion_rate_pct NUMERIC(5, 2) NOT NULL CHECK (target_completion_rate_pct >= 0 AND target_completion_rate_pct <= 100),
  target_completed_goals INTEGER NOT NULL CHECK (target_completed_goals >= 0),
  updated_by_id TEXT NOT NULL,
  updated_by_name TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_perf_targets_scope
  ON public.performance_targets (
    organization_id,
    COALESCE(structure_id, '__ORG__'),
    period_type,
    period_key
  );

-- 5. Enable & FORCE Row-Level Security on all 4 new relational tables
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'business_roi_assumptions',
    'notification_preferences',
    'smart_notifications',
    'performance_targets'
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

-- 6. Least-privilege runtime role grants
GRANT SELECT, INSERT, UPDATE ON TABLE
  public.business_roi_assumptions,
  public.notification_preferences,
  public.performance_targets
TO focus_app_runtime;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.smart_notifications
TO focus_app_runtime;

-- 7. Register audit actions in audit_action_catalog
ALTER TABLE public.audit_action_catalog NO FORCE ROW LEVEL SECURITY;

INSERT INTO public.audit_action_catalog (
  action_code, audit_scope, emitter_class, allowed_actor_roles, require_matching_org, description, delegable_custom_permissions
) VALUES
  (
    'ROI_ASSUMPTIONS_UPDATED',
    'tenant_operational',
    'authenticated',
    ARRAY['work:owner','work:admin','school:admin'],
    TRUE,
    'Organization updated configurable Business ROI financial assumptions',
    ARRAY[]::TEXT[]
  ),
  (
    'ROI_REPORT_EXPORTED',
    'tenant_operational',
    'authenticated',
    ARRAY['work:owner','work:admin','work:branch_admin','work:manager','school:admin','school:branch_admin'],
    TRUE,
    'Authorized manager or owner exported Business ROI report',
    ARRAY['analytics:export_reports']::TEXT[]
  ),
  (
    'SMART_NOTIFICATION_DISPATCHED',
    'tenant_operational',
    'authenticated',
    ARRAY['work:owner','work:admin','work:branch_admin','work:manager','school:admin','school:branch_admin','school:teacher'],
    TRUE,
    'Smart operational notification dispatched to scoped team or organization members',
    ARRAY[]::TEXT[]
  ),
  (
    'NOTIFICATION_PREFERENCES_UPDATED',
    'tenant_operational',
    'authenticated',
    ARRAY['work:employee','work:manager','work:branch_admin','work:admin','work:owner','school:student','school:teacher','school:branch_admin','school:admin'],
    TRUE,
    'User updated personal smart notification channel preferences',
    ARRAY[]::TEXT[]
  ),
  (
    'FORECAST_TARGET_UPDATED',
    'tenant_operational',
    'authenticated',
    ARRAY['work:owner','work:admin','school:admin'],
    TRUE,
    'Organization updated monthly or quarterly performance forecast target',
    ARRAY[]::TEXT[]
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
VALUES (18, '018_roi_smart_notifications_forecast')
ON CONFLICT (version) DO NOTHING;

COMMIT;
