-- ============================================================================
-- FOCUS Rewards — PostgreSQL Migration 007 (Revised Stage 2A.4):
--   Trusted Database Context Claims, Least-Privilege Role Boundaries,
--   Login Challenge-Response, Atomic Password Reset, Explicit Audit Catalog,
--   Canonical Hash-Chain Integrity, Webhook Isolation & Platform Owner Privacy
--
-- PREREQUISITE:
--   Execute `scripts/db/bootstrap_roles.sql` once as `postgres`
--   (`cloudsqlsuperuser`) BEFORE running this migration as `focus_migrator`
--   (via `focus_migrate_service` -> `SET ROLE focus_migrator`).
--
-- CLOUD SQL POSTGRESQL 16 SECURITY GUARANTEES:
--   - Zero SUPERUSER or BYPASSRLS attributes on any role.
--   - Zero hardcoded database passwords or HMAC secrets.
--   - Transaction-bound private claim marker (`_db_tx_context_claims`) keyed by
--     `(pg_backend_pid(), pg_current_xact_id())` plus HMAC-signed GUCs (`_db_context_keys`):
--     write-once per transaction, impossible to bypass via GUC tampering or SAVEPOINTs.
--   - Zero direct DML for `focus_app_runtime` on auth secrets (`user_sessions`,
--     `password_resets`, `email_verifications`), audit internals (`audit_chain_head`,
--     `audit_action_catalog`, direct `audit_logs` INSERT), `payment_webhook_events`,
--     quarantine/migration metadata, and private context tables.
--   - Isolated `focus_webhook_runtime` role with zero direct table privileges.
--   - Existing audit history validated chronologically before initializing `audit_chain_head`.
-- ============================================================================

BEGIN;

-- ============================================================================
-- 0. Migration Executor & Prerequisite Verification
-- ============================================================================
DO $$
DECLARE
  r_name TEXT;
BEGIN
  IF CURRENT_USER <> 'focus_migrator' THEN
    RAISE EXCEPTION 'Migration 007 must execute as focus_migrator (run SET ROLE focus_migrator first). Current role: %', CURRENT_USER;
  END IF;

  FOREACH r_name IN ARRAY ARRAY['focus_migrator', 'focus_definer', 'focus_app_runtime', 'focus_webhook_runtime']
  LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r_name) THEN
      RAISE EXCEPTION 'Missing required role %. Execute scripts/db/bootstrap_roles.sql before Migration 007.', r_name;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r_name AND (rolsuper OR rolbypassrls)) THEN
      RAISE EXCEPTION 'Security violation: role % must remain NOSUPERUSER NOBYPASSRLS.', r_name;
    END IF;
  END LOOP;

  IF NOT pg_has_role('focus_migrator', 'focus_definer', 'SET') THEN
    RAISE EXCEPTION 'focus_migrator must hold SET membership on focus_definer (granted by scripts/db/bootstrap_roles.sql).';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname IN ('focus_app_runtime', 'focus_app_service', 'focus_webhook_runtime', 'focus_webhook_service')
      AND (pg_has_role(rolname, 'focus_definer', 'MEMBER') OR pg_has_role(rolname, 'focus_migrator', 'MEMBER'))
  ) THEN
    RAISE EXCEPTION 'Security violation: runtime/webhook roles must never inherit or hold membership in focus_definer or focus_migrator.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pgcrypto') THEN
    RAISE EXCEPTION 'pgcrypto extension is missing. Execute scripts/db/bootstrap_roles.sql first.';
  END IF;
END $$;

-- Temporarily allow ownership transfer of SECURITY DEFINER functions to `focus_definer` (revoked in Section 10)
GRANT CREATE ON SCHEMA public TO focus_definer;

-- ============================================================================
-- 1. Quarantine Table & Transactional NO FORCE RLS Auth/Session Backfill
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.auth_migration_orphan_quarantine (
  id TEXT PRIMARY KEY,
  source_table TEXT NOT NULL CHECK (source_table IN ('password_resets', 'email_verifications')),
  source_record_id TEXT NOT NULL,
  user_id TEXT,
  email TEXT,
  reason TEXT NOT NULL,
  quarantined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (source_table, source_record_id)
);

-- Temporarily lift FORCE RLS inside this single transaction ONLY for pre-existing tables being backfilled
ALTER TABLE IF EXISTS public.user_sessions NO FORCE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.password_resets NO FORCE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.email_verifications NO FORCE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.users NO FORCE ROW LEVEL SECURITY;

-- Add hashed session storage column and backfill legacy rows if present
ALTER TABLE IF EXISTS public.user_sessions
  ADD COLUMN IF NOT EXISTS session_hash TEXT;

UPDATE public.user_sessions
SET session_hash = encode(public.digest(convert_to(id, 'UTF8'), 'sha256'), 'hex')
WHERE session_hash IS NULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.user_sessions WHERE session_hash IS NULL) THEN
    RAISE EXCEPTION 'Cannot enforce NOT NULL on user_sessions.session_hash: NULL rows remain.';
  END IF;
END $$;

ALTER TABLE public.user_sessions
  ALTER COLUMN session_hash SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_sessions_session_hash_unique
  ON public.user_sessions (session_hash);

-- Backfill password_resets.organization_id and email_verifications.organization_id from owning users
UPDATE public.password_resets pr
SET organization_id = u.organization_id
FROM public.users u
WHERE pr.user_id = u.id
  AND pr.organization_id IS NULL;

UPDATE public.email_verifications ev
SET organization_id = u.organization_id
FROM public.users u
WHERE ev.user_id = u.id
  AND ev.organization_id IS NULL;

-- Quarantine & delete any orphaned auth rows missing a valid user or organization_id
WITH orphaned_resets AS (
  DELETE FROM public.password_resets pr
  WHERE pr.organization_id IS NULL
     OR NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = pr.user_id)
  RETURNING id, user_id, email
)
INSERT INTO public.auth_migration_orphan_quarantine (
  id, source_table, source_record_id, user_id, email, reason
)
SELECT
  'orq_pr_' || id,
  'password_resets',
  id,
  user_id,
  email,
  'Missing owning user or organization_id during migration 007 backfill'
FROM orphaned_resets
ON CONFLICT (source_table, source_record_id) DO NOTHING;

WITH orphaned_verifications AS (
  DELETE FROM public.email_verifications ev
  WHERE ev.organization_id IS NULL
     OR NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = ev.user_id)
  RETURNING id, user_id, email
)
INSERT INTO public.auth_migration_orphan_quarantine (
  id, source_table, source_record_id, user_id, email, reason
)
SELECT
  'orq_ev_' || id,
  'email_verifications',
  id,
  user_id,
  email,
  'Missing owning user or organization_id during migration 007 backfill'
FROM orphaned_verifications
ON CONFLICT (source_table, source_record_id) DO NOTHING;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.password_resets WHERE organization_id IS NULL) THEN
    RAISE EXCEPTION 'Cannot enforce NOT NULL on password_resets.organization_id: NULL rows remain.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.email_verifications WHERE organization_id IS NULL) THEN
    RAISE EXCEPTION 'Cannot enforce NOT NULL on email_verifications.organization_id: NULL rows remain.';
  END IF;
END $$;

ALTER TABLE public.password_resets
  ALTER COLUMN organization_id SET NOT NULL;

ALTER TABLE public.email_verifications
  ALTER COLUMN organization_id SET NOT NULL;

-- Immediately restore FORCE ROW LEVEL SECURITY on auth/user tables and enable/force on quarantine
ALTER TABLE public.user_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_sessions FORCE ROW LEVEL SECURITY;
ALTER TABLE public.password_resets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.password_resets FORCE ROW LEVEL SECURITY;
ALTER TABLE public.email_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_verifications FORCE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users FORCE ROW LEVEL SECURITY;
ALTER TABLE public.auth_migration_orphan_quarantine ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auth_migration_orphan_quarantine FORCE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_password_resets_email_active
  ON public.password_resets (LOWER(email), created_at DESC)
  WHERE used = FALSE;
CREATE INDEX IF NOT EXISTS idx_password_resets_email_recent
  ON public.password_resets (LOWER(email), created_at DESC);
CREATE INDEX IF NOT EXISTS idx_password_resets_org_user
  ON public.password_resets (organization_id, user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_email_verifications_active_token
  ON public.email_verifications (token_hash)
  WHERE used = FALSE;
CREATE INDEX IF NOT EXISTS idx_email_verifications_org_user
  ON public.email_verifications (organization_id, user_id, created_at DESC);

-- ============================================================================
-- 2. Database-Private Context Key, Transaction Claim & Login Challenge Tables
-- ============================================================================
CREATE TABLE IF NOT EXISTS public._db_context_keys (
  version INTEGER NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN ('context_mac', 'login_mint')),
  secret BYTEA NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'retiring', 'retired')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  rotated_at TIMESTAMPTZ,
  PRIMARY KEY (purpose, version)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_db_context_keys_single_active
  ON public._db_context_keys (purpose)
  WHERE status = 'active';

-- Seed random 256-bit DB-internal context MAC key if none active yet (zero hardcoded secret)
INSERT INTO public._db_context_keys (version, purpose, secret, status)
SELECT 1, 'context_mac', public.gen_random_bytes(32), 'active'
WHERE NOT EXISTS (
  SELECT 1 FROM public._db_context_keys WHERE purpose = 'context_mac'
);

CREATE TABLE IF NOT EXISTS public._db_tx_context_claims (
  backend_pid INTEGER NOT NULL,
  xact_id xid8 NOT NULL,
  session_hash TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  effective_role TEXT NOT NULL,
  claimed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (backend_pid, xact_id)
);

CREATE INDEX IF NOT EXISTS idx_db_tx_context_claims_claimed_at
  ON public._db_tx_context_claims (claimed_at);

CREATE TABLE IF NOT EXISTS public._db_login_challenges (
  nonce TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  organization_id TEXT NOT NULL,
  role TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_db_login_challenges_expires
  ON public._db_login_challenges (expires_at);

-- ============================================================================
-- 3. Audit Privacy Column, Action Catalog & Hash-Chain State Validation
-- ============================================================================
ALTER TABLE IF EXISTS public.audit_logs
  ADD COLUMN IF NOT EXISTS audit_scope TEXT NOT NULL DEFAULT 'tenant_operational'
    CHECK (audit_scope IN ('platform_commercial', 'tenant_operational'));

CREATE INDEX IF NOT EXISTS idx_audit_logs_scope_created
  ON public.audit_logs (audit_scope, created_at DESC);

-- Prevent sequence bypass on direct inserts (only _audit_append_internal assigns sequence_no)
ALTER TABLE public.audit_logs
  ALTER COLUMN sequence_no DROP DEFAULT;

CREATE TABLE IF NOT EXISTS public.audit_chain_head (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  last_sequence BIGINT NOT NULL CHECK (last_sequence >= 0),
  last_entry_hash TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.audit_action_catalog (
  action_code TEXT PRIMARY KEY,
  audit_scope TEXT NOT NULL CHECK (audit_scope IN ('platform_commercial', 'tenant_operational')),
  emitter_class TEXT NOT NULL CHECK (
    emitter_class IN (
      'internal_bootstrap',
      'internal_onboarding',
      'internal_auth',
      'internal_webhook',
      'authenticated',
      'authenticated_self',
      'authenticated_security'
    )
  ),
  allowed_actor_roles TEXT[] NOT NULL,
  require_matching_org BOOLEAN NOT NULL,
  description TEXT NOT NULL
);

-- Populate finite allowlist matching verified focusBackend.ts, bonusBackend.ts, and seedData.ts callsites
INSERT INTO public.audit_action_catalog (
  action_code, audit_scope, emitter_class, allowed_actor_roles, require_matching_org, description
) VALUES
  -- Internal platform bootstrap / root sync (never callable directly by runtime)
  ('PLATFORM_BOOTSTRAP_ADMIN', 'platform_commercial', 'internal_bootstrap', ARRAY['platform:platform_admin'], TRUE, 'Initial root platform setup'),
  ('PLATFORM_ROOT_OWNER_PROVISIONED', 'platform_commercial', 'internal_bootstrap', ARRAY['platform:platform_admin'], TRUE, 'Root platform owner initial provisioning'),
  ('PLATFORM_ROOT_OWNER_CREDENTIALS_SYNCED', 'platform_commercial', 'internal_bootstrap', ARRAY['platform:platform_admin'], TRUE, 'Root platform owner credential sync'),
  ('PLATFORM_ROOT_OWNER_VERIFIED', 'platform_commercial', 'internal_bootstrap', ARRAY['platform:platform_admin'], TRUE, 'Root platform owner startup verification'),

  -- Internal business onboarding events (never callable freely by arbitrary runtime)
  ('BUSINESS_OWNER_REGISTERED', 'platform_commercial', 'internal_onboarding', ARRAY['work:owner'], TRUE, 'Self-serve business workspace registered'),
  ('BUSINESS_TRIAL_STARTED', 'platform_commercial', 'internal_onboarding', ARRAY['work:owner'], TRUE, 'Free enterprise trial workspace started'),
  ('PLATFORM_BUSINESS_INVITE_REDEEMED', 'platform_commercial', 'internal_onboarding', ARRAY['work:owner'], TRUE, 'Business onboarding invite redeemed'),

  -- Internal pre-auth / self-service lifecycle events (emitted by focus_definer auth/onboarding RPCs)
  ('USER_REGISTERED', 'tenant_operational', 'internal_auth', ARRAY['school:student','school:teacher','school:branch_admin','school:admin','work:employee','work:customer','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Tenant member self-registration'),
  ('INVITATION_ACCEPTED', 'tenant_operational', 'internal_auth', ARRAY['school:student','school:teacher','school:branch_admin','school:admin','work:employee','work:customer','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Organization invitation accepted'),
  ('ORG_ACCESS_CODE_REDEEMED', 'tenant_operational', 'internal_auth', ARRAY['work:manager','work:employee','school:student','school:teacher'], TRUE, 'Organization access code redeemed'),
  ('PASSWORD_RESET', 'tenant_operational', 'internal_auth', ARRAY['platform:platform_admin','school:student','school:teacher','school:branch_admin','school:admin','work:employee','work:customer','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Password reset completed'),
  ('AUTH_EMAIL_VERIFIED', 'tenant_operational', 'internal_auth', ARRAY['platform:platform_admin','school:student','school:teacher','school:branch_admin','school:admin','work:employee','work:customer','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Email verification token consumed'),

  -- Internal webhook-only commercial events (focus_webhook_runtime ONLY)
  ('BILLING_WEBHOOK_PAYMENT_SUCCEEDED', 'platform_commercial', 'internal_webhook', ARRAY['platform:platform_admin'], FALSE, 'Verified payment gateway success webhook'),
  ('BILLING_WEBHOOK_PAYMENT_FAILED', 'platform_commercial', 'internal_webhook', ARRAY['platform:platform_admin'], FALSE, 'Verified payment gateway failure webhook'),
  ('BILLING_WEBHOOK_SUBSCRIPTION_CANCELLED', 'platform_commercial', 'internal_webhook', ARRAY['platform:platform_admin'], FALSE, 'Verified payment gateway cancellation webhook'),
  ('BILLING_WEBHOOK_REFUND_ISSUED', 'platform_commercial', 'internal_webhook', ARRAY['platform:platform_admin'], FALSE, 'Verified payment gateway refund webhook'),

  -- Authenticated Platform Owner commercial / governance actions
  ('PLATFORM_STEP_UP_VERIFIED', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], TRUE, 'Super Admin step-up verification succeeded'),
  ('PLATFORM_STEP_UP_FAILED', 'platform_commercial', 'authenticated_security', ARRAY['platform:platform_admin'], TRUE, 'Super Admin step-up verification failed'),
  ('PLATFORM_BUSINESS_INVITE_CREATED', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], FALSE, 'Platform onboarding invite created'),
  ('PLATFORM_BUSINESS_INVITE_REVOKED', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], FALSE, 'Platform onboarding invite revoked'),
  ('PLATFORM_BUSINESS_INVITE_REGENERATED', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], FALSE, 'Platform onboarding invite regenerated'),
  ('PLATFORM_ORG_CREATED', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], FALSE, 'Organization provisioned by Platform Owner'),
  ('PLATFORM_ORG_COMMERCIAL_UPDATED', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], FALSE, 'Organization commercial terms updated'),
  ('PLATFORM_BUSINESS_OWNER_SUSPENDED', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], FALSE, 'Business owner suspended by Platform Owner'),
  ('PLATFORM_BUSINESS_OWNER_REACTIVATED', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], FALSE, 'Business owner reactivated by Platform Owner'),
  ('PLATFORM_BUSINESS_OWNER_REASSIGNED', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], FALSE, 'Business owner reassigned by Platform Owner'),
  ('PLATFORM_SUPER_ADMIN_INVITED', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], TRUE, 'Additional Super Admin invited'),
  ('PLATFORM_SUPER_ADMIN_SUSPENDED', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], TRUE, 'Super Admin suspended'),
  ('PLATFORM_SUPER_ADMIN_REACTIVATED', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], TRUE, 'Super Admin reactivated'),
  ('PLATFORM_SUPER_ADMIN_REVOKED', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], TRUE, 'Super Admin revoked'),
  ('PLATFORM_ORG_ADMIN_REVOKED', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], FALSE, 'Organization admin revoked by Platform Owner'),
  ('PLATFORM_SETTINGS_UPDATED', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], TRUE, 'Global platform settings updated'),
  ('PLATFORM_PLAN_UPDATED', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], TRUE, 'Global subscription plan updated'),
  ('PLATFORM_BACKUP_CREATED', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], TRUE, 'Verified platform backup created'),
  ('BUSINESS_PERMANENTLY_DELETED', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], FALSE, 'Business workspace permanently deleted'),
  ('SUBSCRIPTION_CREATED', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], FALSE, 'Commercial subscription created'),
  ('SUBSCRIPTION_ACTIVATED', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], FALSE, 'Commercial subscription activated'),
  ('SUBSCRIPTION_SUSPENDED', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], FALSE, 'Commercial subscription suspended'),
  ('SUBSCRIPTION_ACCESS_BLOCKED', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], FALSE, 'Commercial subscription access blocked'),
  ('SUBSCRIPTION_ACCESS_UNBLOCKED', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], FALSE, 'Commercial subscription access unblocked'),
  ('SUBSCRIPTION_CANCELLED', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], FALSE, 'Commercial subscription cancelled'),
  ('SUBSCRIPTION_SCHEDULED_CANCELLATION', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], FALSE, 'Commercial subscription cancellation scheduled'),
  ('SUBSCRIPTION_CONTRACT_ENDED', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], FALSE, 'Commercial subscription contract ended'),
  ('SUBSCRIPTION_AUTO_RENEW_DISABLED', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], FALSE, 'Commercial subscription auto-renew disabled'),
  ('SUBSCRIPTION_AUTO_RENEW_ENABLED', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], FALSE, 'Commercial subscription auto-renew enabled'),
  ('SUBSCRIPTION_PLAN_CHANGED', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], FALSE, 'Commercial subscription plan changed'),
  ('SUBSCRIPTION_PRICE_CHANGED', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], FALSE, 'Commercial subscription price changed'),
  ('SUBSCRIPTION_CONTRACT_EXTENDED', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], FALSE, 'Commercial subscription contract extended'),
  ('SUBSCRIPTION_GRACE_PERIOD_GRANTED', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], FALSE, 'Commercial subscription grace period granted'),
  ('SUBSCRIPTION_REACTIVATED', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], FALSE, 'Commercial subscription reactivated'),
  ('SUBSCRIPTION_PAYMENT_RECORDED', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], FALSE, 'Commercial subscription payment recorded'),
  ('SUBSCRIPTION_PAYMENT_MARKED_UNPAID', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], FALSE, 'Commercial subscription payment marked unpaid'),
  ('SUBSCRIPTION_RENEWED', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], FALSE, 'Commercial subscription renewed'),

  -- Authenticated Business Owner / School Admin commercial self-service actions
  ('BUSINESS_SUBSCRIPTION_UPDATE', 'platform_commercial', 'authenticated', ARRAY['work:owner','school:admin','platform:platform_admin'], FALSE, 'Business subscription plan/seats updated'),
  ('BUSINESS_SUBSCRIPTION_SUSPENDED', 'platform_commercial', 'authenticated', ARRAY['work:owner','school:admin','platform:platform_admin'], FALSE, 'Business subscription suspended'),
  ('BUSINESS_SUBSCRIPTION_REACTIVATED', 'platform_commercial', 'authenticated', ARRAY['platform:platform_admin'], FALSE, 'Business subscription reactivated'),
  ('BUSINESS_SUBSCRIPTION_AUTO_RENEW_ENABLED', 'platform_commercial', 'authenticated', ARRAY['work:owner','school:admin','platform:platform_admin'], FALSE, 'Business subscription auto-renew enabled'),
  ('BUSINESS_SUBSCRIPTION_AUTO_RENEW_DISABLED', 'platform_commercial', 'authenticated', ARRAY['work:owner','school:admin','platform:platform_admin'], FALSE, 'Business subscription auto-renew disabled'),
  ('BUSINESS_SUBSCRIPTION_CANCELLED', 'platform_commercial', 'authenticated', ARRAY['work:owner','school:admin','platform:platform_admin'], FALSE, 'Business subscription cancelled'),
  ('BUSINESS_SUBSCRIPTION_RENEWED', 'platform_commercial', 'authenticated', ARRAY['work:owner','school:admin','platform:platform_admin'], FALSE, 'Business subscription renewed'),

  -- Authenticated self-security & MFA lifecycle actions
  ('AUTH_LOGOUT_ALL_SESSIONS', 'tenant_operational', 'authenticated_self', ARRAY['platform:platform_admin','school:student','school:teacher','school:branch_admin','school:admin','work:employee','work:customer','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Revoked all active sessions for own account'),
  ('AUTH_MFA_BACKUP_CODE_USED', 'tenant_operational', 'authenticated_self', ARRAY['platform:platform_admin','school:student','school:teacher','school:branch_admin','school:admin','work:employee','work:customer','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Single-use MFA backup recovery code consumed'),
  ('AUTH_MFA_SETUP_INITIATED', 'tenant_operational', 'authenticated_self', ARRAY['platform:platform_admin','school:student','school:teacher','school:branch_admin','school:admin','work:employee','work:customer','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'TOTP MFA setup initiated'),
  ('AUTH_MFA_ENABLED', 'tenant_operational', 'authenticated_self', ARRAY['platform:platform_admin','school:student','school:teacher','school:branch_admin','school:admin','work:employee','work:customer','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'TOTP MFA enabled'),
  ('AUTH_MFA_DISABLED', 'tenant_operational', 'authenticated_self', ARRAY['platform:platform_admin','school:student','school:teacher','school:branch_admin','school:admin','work:employee','work:customer','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'TOTP MFA disabled'),

  -- Authenticated security denials (platform_commercial scope for security monitoring, scrubbed for Platform Owner reads)
  ('SECURITY_BILLING_OWNER_ONLY', 'platform_commercial', 'authenticated_security', ARRAY['platform:platform_admin','school:student','school:teacher','school:branch_admin','school:admin','work:employee','work:customer','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Denied non-owner billing action'),
  ('SECURITY_CANNOT_DELETE_USER', 'platform_commercial', 'authenticated_security', ARRAY['platform:platform_admin','school:admin','school:branch_admin','work:owner','work:admin','work:branch_admin','work:manager'], TRUE, 'Denied protected user deletion'),
  ('SECURITY_CLASSROOM_SCOPE_DENIED', 'platform_commercial', 'authenticated_security', ARRAY['school:teacher','school:branch_admin','work:manager','work:branch_admin'], TRUE, 'Denied out-of-scope team/classroom access'),
  ('SECURITY_CROSS_DOMAIN_DENIED', 'platform_commercial', 'authenticated_security', ARRAY['platform:platform_admin','school:student','school:teacher','school:branch_admin','school:admin','work:employee','work:customer','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Denied cross-domain access'),
  ('SECURITY_CROSS_DOMAIN_ROLE', 'platform_commercial', 'authenticated_security', ARRAY['platform:platform_admin','school:admin','school:branch_admin','work:owner','work:admin','work:branch_admin','work:manager'], TRUE, 'Denied incompatible domain role assignment'),
  ('SECURITY_CROSS_ORG_DENIED', 'platform_commercial', 'authenticated_security', ARRAY['platform:platform_admin','school:student','school:teacher','school:branch_admin','school:admin','work:employee','work:customer','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Denied cross-organization access'),
  ('SECURITY_FORBIDDEN', 'platform_commercial', 'authenticated_security', ARRAY['platform:platform_admin','school:student','school:teacher','school:branch_admin','school:admin','work:employee','work:customer','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Denied unauthorized role operation'),
  ('SECURITY_GLOBAL_FINANCIALS_RESTRICTED', 'platform_commercial', 'authenticated_security', ARRAY['school:student','school:teacher','school:branch_admin','school:admin','work:employee','work:customer','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Denied access to global financials'),
  ('SECURITY_MANAGER_TO_ADMIN_DISABLED', 'platform_commercial', 'authenticated_security', ARRAY['work:owner','work:admin','work:manager','platform:platform_admin'], TRUE, 'Denied disabled manager-to-admin promotion'),
  ('SECURITY_OWNER_APPROVAL_REQUIRED', 'platform_commercial', 'authenticated_security', ARRAY['work:admin','work:branch_admin','work:manager'], TRUE, 'Denied employer-funded benefit without owner approval'),
  ('SECURITY_PAYMENT_STATUS_CLIENT_FORBIDDEN', 'platform_commercial', 'authenticated_security', ARRAY['platform:platform_admin','school:student','school:teacher','school:branch_admin','school:admin','work:employee','work:customer','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Denied client-supplied payment status'),
  ('SECURITY_PERMISSION_DENIED', 'platform_commercial', 'authenticated_security', ARRAY['platform:platform_admin','school:student','school:teacher','school:branch_admin','school:admin','work:employee','work:customer','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Denied missing granular permission'),
  ('SECURITY_PLATFORM_ADMIN_REQUIRED', 'platform_commercial', 'authenticated_security', ARRAY['school:student','school:teacher','school:branch_admin','school:admin','work:employee','work:customer','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Denied non-platform-admin call to platform control'),
  ('SECURITY_PLATFORM_PRIVACY_BOUNDARY_DENIED', 'platform_commercial', 'authenticated_security', ARRAY['platform:platform_admin'], TRUE, 'Blocked Platform Owner access to customer operational resource'),
  ('SECURITY_PLATFORM_PRIVACY_DENIED', 'platform_commercial', 'authenticated_security', ARRAY['platform:platform_admin'], TRUE, 'Blocked Platform Owner access to customer operational org'),
  ('SECURITY_PRIVILEGE_ESCALATION_DENIED', 'platform_commercial', 'authenticated_security', ARRAY['platform:platform_admin','school:student','school:teacher','school:branch_admin','school:admin','work:employee','work:customer','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Blocked privilege escalation attempt'),
  ('SECURITY_ROOT_SUPER_ADMIN_ONLY', 'platform_commercial', 'authenticated_security', ARRAY['platform:platform_admin'], TRUE, 'Denied non-root Super Admin operation'),
  ('SECURITY_ROOT_SUPER_ADMIN_PROTECTED', 'platform_commercial', 'authenticated_security', ARRAY['platform:platform_admin','school:admin','school:branch_admin','work:owner','work:admin','work:branch_admin','work:manager'], TRUE, 'Blocked modification of protected Root Super Admin'),
  ('SECURITY_SELF_PERMISSION_EDIT_DENIED', 'platform_commercial', 'authenticated_security', ARRAY['school:admin','work:owner','work:admin','work:branch_admin','work:manager'], TRUE, 'Blocked self permission edit'),
  ('SECURITY_SELF_ROLE_CHANGE_DENIED', 'platform_commercial', 'authenticated_security', ARRAY['school:admin','work:owner','work:admin','work:branch_admin','work:manager'], TRUE, 'Blocked self role change'),
  ('SECURITY_SUBSCRIPTION_OWNER_REQUIRED', 'platform_commercial', 'authenticated_security', ARRAY['work:admin','work:branch_admin','work:manager','work:employee','work:customer','school:teacher','school:branch_admin','school:student'], TRUE, 'Denied non-owner subscription access'),
  ('SECURITY_TASK_ACCESS_DENIED', 'platform_commercial', 'authenticated_security', ARRAY['school:student','school:teacher','school:branch_admin','school:admin','work:employee','work:customer','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Denied unauthorized task access'),

  -- Authenticated Tenant Operational events (strictly within own org, NEVER platform:platform_admin)
  ('POINTS_AWARD', 'tenant_operational', 'authenticated', ARRAY['school:teacher','school:branch_admin','school:admin','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Points awarded'),
  ('POINTS_DEDUCT', 'tenant_operational', 'authenticated', ARRAY['school:teacher','school:branch_admin','school:admin','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Points deducted'),
  ('STRUCTURE_CREATE', 'tenant_operational', 'authenticated', ARRAY['school:branch_admin','school:admin','work:branch_admin','work:owner','work:admin'], TRUE, 'Structure created'),
  ('STRUCTURE_UPDATE', 'tenant_operational', 'authenticated', ARRAY['school:branch_admin','school:admin','work:branch_admin','work:owner','work:admin'], TRUE, 'Structure updated'),
  ('STRUCTURE_DELETE', 'tenant_operational', 'authenticated', ARRAY['school:admin','work:owner','work:admin'], TRUE, 'Structure deleted'),
  ('CHALLENGE_CREATE', 'tenant_operational', 'authenticated', ARRAY['school:teacher','school:branch_admin','school:admin','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Challenge created'),
  ('STORE_ITEM_CREATE', 'tenant_operational', 'authenticated', ARRAY['school:branch_admin','school:admin','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Store item created'),
  ('STORE_ITEM_UPDATE', 'tenant_operational', 'authenticated', ARRAY['school:branch_admin','school:admin','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Store item updated'),
  ('STORE_ITEM_REPLACE', 'tenant_operational', 'authenticated', ARRAY['school:branch_admin','school:admin','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Store item replaced'),
  ('STORE_ITEM_ARCHIVE', 'tenant_operational', 'authenticated', ARRAY['school:branch_admin','school:admin','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Store item archived'),
  ('STORE_ITEM_DELETE', 'tenant_operational', 'authenticated', ARRAY['school:branch_admin','school:admin','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Store item deleted'),
  ('BENEFIT_OWNER_APPROVED', 'tenant_operational', 'authenticated', ARRAY['work:owner','school:admin'], TRUE, 'Employer-funded benefit approved'),
  ('BENEFIT_OWNER_APPROVAL_REVOKED', 'tenant_operational', 'authenticated', ARRAY['work:owner','school:admin'], TRUE, 'Employer-funded benefit approval revoked'),
  ('REWARD_CATEGORY_CREATE', 'tenant_operational', 'authenticated', ARRAY['school:admin','work:owner','work:admin'], TRUE, 'Reward category created'),
  ('REWARD_CATEGORY_UPDATE', 'tenant_operational', 'authenticated', ARRAY['school:admin','work:owner','work:admin'], TRUE, 'Reward category updated'),
  ('REWARD_CATEGORY_DEACTIVATE', 'tenant_operational', 'authenticated', ARRAY['school:admin','work:owner','work:admin'], TRUE, 'Reward category deactivated'),
  ('REWARD_CATEGORY_DELETE', 'tenant_operational', 'authenticated', ARRAY['school:admin','work:owner','work:admin'], TRUE, 'Reward category deleted'),
  ('REDEMPTION_APPROVED', 'tenant_operational', 'authenticated', ARRAY['school:teacher','school:branch_admin','school:admin','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Redemption order approved'),
  ('REDEMPTION_READY', 'tenant_operational', 'authenticated', ARRAY['school:teacher','school:branch_admin','school:admin','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Redemption order marked ready'),
  ('REDEMPTION_FULFILLED', 'tenant_operational', 'authenticated', ARRAY['school:teacher','school:branch_admin','school:admin','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Redemption order fulfilled'),
  ('REDEMPTION_REJECTED', 'tenant_operational', 'authenticated', ARRAY['school:teacher','school:branch_admin','school:admin','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Redemption order rejected'),
  ('REDEMPTION_CANCELLED', 'tenant_operational', 'authenticated', ARRAY['school:teacher','school:branch_admin','school:admin','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Redemption order cancelled'),
  ('ADMIN_USER_INVITE', 'tenant_operational', 'authenticated', ARRAY['school:branch_admin','school:admin','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Organization user invited'),
  ('ADMIN_USER_REINVITE', 'tenant_operational', 'authenticated', ARRAY['school:branch_admin','school:admin','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Organization invitation resent'),
  ('ADMIN_USER_UPDATE', 'tenant_operational', 'authenticated', ARRAY['school:branch_admin','school:admin','work:branch_admin','work:owner','work:admin'], TRUE, 'Organization user updated'),
  ('ADMIN_PERMISSIONS_UPDATE', 'tenant_operational', 'authenticated', ARRAY['school:admin','work:owner','work:admin'], TRUE, 'Admin permissions updated'),
  ('ADMIN_USER_DELETE', 'tenant_operational', 'authenticated', ARRAY['school:admin','work:owner','work:admin'], TRUE, 'Organization user deleted'),
  ('ADMIN_USER_ROLE_TRANSITION', 'tenant_operational', 'authenticated', ARRAY['work:owner','work:admin','work:manager','school:admin'], TRUE, 'User role transitioned'),
  ('ADMIN_CUSTOM_PERMISSIONS_UPDATED', 'tenant_operational', 'authenticated', ARRAY['work:owner','work:admin','work:manager','school:admin'], TRUE, 'Custom granular permissions updated'),
  ('INVITATION_REVOKED', 'tenant_operational', 'authenticated', ARRAY['school:branch_admin','school:admin','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Pending organization invitation revoked'),
  ('ORG_CONFIG_UPDATE', 'tenant_operational', 'authenticated', ARRAY['school:admin','work:owner','work:admin'], TRUE, 'Organization configuration updated'),
  ('TASK_CREATE', 'tenant_operational', 'authenticated', ARRAY['school:student','school:teacher','school:branch_admin','school:admin','work:employee','work:customer','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Task created'),
  ('TASK_APPROVED', 'tenant_operational', 'authenticated', ARRAY['school:teacher','school:branch_admin','school:admin','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Task approved'),
  ('TASK_RETURNED', 'tenant_operational', 'authenticated', ARRAY['school:teacher','school:branch_admin','school:admin','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Task returned'),
  ('TASK_DELETE', 'tenant_operational', 'authenticated', ARRAY['school:student','school:teacher','school:branch_admin','school:admin','work:employee','work:customer','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Task deleted'),
  ('GOAL_CREATE', 'tenant_operational', 'authenticated', ARRAY['school:student','school:teacher','school:branch_admin','school:admin','work:employee','work:customer','work:manager','work:branch_admin','work:owner','work:admin'], TRUE, 'Goal created'),
  ('ORG_ACCESS_CODE_CREATED', 'tenant_operational', 'authenticated', ARRAY['work:owner','work:admin','work:branch_admin','work:manager','school:admin'], TRUE, 'Organization access code created'),
  ('ORG_ACCESS_CODE_REVOKED', 'tenant_operational', 'authenticated', ARRAY['work:owner','work:admin','work:branch_admin','work:manager','school:admin'], TRUE, 'Organization access code revoked'),
  ('ORG_ACCESS_CODE_REGENERATED', 'tenant_operational', 'authenticated', ARRAY['work:owner','work:admin','work:branch_admin','work:manager','school:admin'], TRUE, 'Organization access code regenerated'),
  ('TIMETABLE_UPDATED', 'tenant_operational', 'authenticated', ARRAY['school:branch_admin','school:admin'], TRUE, 'Class timetable updated'),
  ('TIMETABLE_CREATED', 'tenant_operational', 'authenticated', ARRAY['school:branch_admin','school:admin'], TRUE, 'Class timetable created'),
  ('TIMETABLE_COPIED', 'tenant_operational', 'authenticated', ARRAY['school:branch_admin','school:admin'], TRUE, 'Class timetable copied'),
  ('STUDENT_CLASS_ASSIGNED', 'tenant_operational', 'authenticated', ARRAY['school:branch_admin','school:admin','school:teacher'], TRUE, 'Student assigned to class'),
  ('GEOFENCE_UPDATED', 'tenant_operational', 'authenticated', ARRAY['school:branch_admin','school:admin','work:owner','work:admin','work:branch_admin'], TRUE, 'Geofence configuration updated'),
  ('LIVE_LESSON_STARTED', 'tenant_operational', 'authenticated', ARRAY['school:teacher','school:branch_admin','school:admin'], TRUE, 'Live lesson started'),
  ('ATTENDANCE_VERIFIED', 'tenant_operational', 'authenticated', ARRAY['school:teacher','school:branch_admin','school:admin'], TRUE, 'Lesson attendance verified'),
  ('LIVE_LESSON_STOPPED', 'tenant_operational', 'authenticated', ARRAY['school:teacher','school:branch_admin','school:admin'], TRUE, 'Live lesson stopped'),
  ('TEACHER_SUSPICIOUS_REPORT', 'tenant_operational', 'authenticated', ARRAY['school:teacher','school:branch_admin','school:admin'], TRUE, 'Suspicious attendance/session reported'),

  -- Bonus Management unified mirror events (canonically hashed through audit_append_authenticated_event)
  ('bonus:settings_updated', 'tenant_operational', 'authenticated', ARRAY['work:owner','work:admin'], TRUE, 'Bonus policy settings updated'),
  ('bonus:budget_created', 'tenant_operational', 'authenticated', ARRAY['work:owner','work:admin'], TRUE, 'Bonus budget created'),
  ('bonus:budget_updated', 'tenant_operational', 'authenticated', ARRAY['work:owner','work:admin'], TRUE, 'Bonus budget updated'),
  ('bonus:budget_allocation_saved', 'tenant_operational', 'authenticated', ARRAY['work:owner','work:admin'], TRUE, 'Bonus budget allocation saved'),
  ('bonus:goal_created', 'tenant_operational', 'authenticated', ARRAY['work:owner','work:admin','work:branch_admin','work:manager'], TRUE, 'Performance bonus goal created'),
  ('bonus:goal_updated', 'tenant_operational', 'authenticated', ARRAY['work:owner','work:admin','work:branch_admin','work:manager'], TRUE, 'Performance bonus goal updated'),
  ('bonus:measurement_recorded', 'tenant_operational', 'authenticated', ARRAY['work:owner','work:admin','work:branch_admin','work:manager'], TRUE, 'Goal measurement recorded'),
  ('bonus:measurement_verified', 'tenant_operational', 'authenticated', ARRAY['work:owner','work:admin','work:branch_admin','work:manager'], TRUE, 'Goal measurement verified'),
  ('bonus:measurement_rejected', 'tenant_operational', 'authenticated', ARRAY['work:owner','work:admin','work:branch_admin','work:manager'], TRUE, 'Goal measurement rejected'),
  ('bonus:measurement_needs_revision', 'tenant_operational', 'authenticated', ARRAY['work:owner','work:admin','work:branch_admin','work:manager'], TRUE, 'Goal measurement returned for revision'),
  ('bonus:recommendations_generated', 'tenant_operational', 'authenticated', ARRAY['work:owner','work:admin','work:branch_admin','work:manager'], TRUE, 'Advisory bonus recommendations generated'),
  ('bonus:recommendation_approve', 'tenant_operational', 'authenticated', ARRAY['work:owner','work:admin','work:branch_admin','work:manager'], TRUE, 'Bonus recommendation approved'),
  ('bonus:recommendation_reject', 'tenant_operational', 'authenticated', ARRAY['work:owner','work:admin','work:branch_admin','work:manager'], TRUE, 'Bonus recommendation rejected'),
  ('bonus:recommendation_return_for_revision', 'tenant_operational', 'authenticated', ARRAY['work:owner','work:admin','work:branch_admin','work:manager'], TRUE, 'Bonus recommendation returned for revision'),
  ('bonus:recommendation_modify_amount', 'tenant_operational', 'authenticated', ARRAY['work:owner','work:admin','work:branch_admin','work:manager'], TRUE, 'Bonus recommendation amount modified'),
  ('bonus:recommendation_request_verification', 'tenant_operational', 'authenticated', ARRAY['work:owner','work:admin','work:branch_admin','work:manager'], TRUE, 'Bonus recommendation verification requested'),
  ('bonus:reward_distributed', 'tenant_operational', 'authenticated', ARRAY['work:owner','work:admin','work:branch_admin','work:manager'], TRUE, 'Approved bonus reward distributed'),
  ('bonus:distribution_status_updated', 'tenant_operational', 'authenticated', ARRAY['work:owner','work:admin'], TRUE, 'Bonus payout distribution status updated'),
  ('bonus:payroll_exported', 'tenant_operational', 'authenticated', ARRAY['work:owner','work:admin'], TRUE, 'Approved bonus payroll batch exported')
ON CONFLICT (action_code) DO UPDATE SET
  audit_scope = EXCLUDED.audit_scope,
  emitter_class = EXCLUDED.emitter_class,
  allowed_actor_roles = EXCLUDED.allowed_actor_roles,
  require_matching_org = EXCLUDED.require_matching_org,
  description = EXCLUDED.description;

-- Validate existing audit_logs hash-chain integrity BEFORE initializing audit_chain_head.
-- Preserves existing records strictly; aborts if existing history is broken or non-contiguous.
ALTER TABLE public.audit_logs NO FORCE ROW LEVEL SECURITY;

DO $$
DECLARE
  v_row RECORD;
  v_expected_seq BIGINT := 1;
  v_expected_prev TEXT := 'GENESIS';
  v_created_iso TEXT;
  v_payload TEXT;
  v_computed_hash TEXT;
  v_last_seq BIGINT := 0;
  v_last_hash TEXT := 'GENESIS';
  v_head RECORD;
BEGIN
  LOCK TABLE public.audit_logs IN SHARE ROW EXCLUSIVE MODE;

  FOR v_row IN
    SELECT
      id,
      sequence_no,
      organization_id,
      actor_id,
      actor_role,
      action,
      target_id,
      summary,
      prev_hash,
      entry_hash,
      created_at
    FROM public.audit_logs
    ORDER BY sequence_no ASC
  LOOP
    IF v_row.sequence_no <> v_expected_seq THEN
      RAISE EXCEPTION 'AUDIT_CHAIN_VALIDATION_FAILED: non-contiguous sequence_no % (expected %).', v_row.sequence_no, v_expected_seq;
    END IF;

    IF v_row.prev_hash <> v_expected_prev THEN
      RAISE EXCEPTION 'AUDIT_CHAIN_VALIDATION_FAILED: prev_hash mismatch at sequence_no %.', v_row.sequence_no;
    END IF;

    v_created_iso := to_char(date_trunc('milliseconds', v_row.created_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
    v_payload := '['
      || v_row.sequence_no::TEXT || ','
      || to_json(v_row.prev_hash)::TEXT || ','
      || to_json(v_row.id)::TEXT || ','
      || to_json(v_row.organization_id)::TEXT || ','
      || to_json(v_row.actor_id)::TEXT || ','
      || to_json(v_row.actor_role)::TEXT || ','
      || to_json(v_row.action)::TEXT || ','
      || to_json(COALESCE(v_row.target_id, ''))::TEXT || ','
      || to_json(v_row.summary)::TEXT || ','
      || to_json(v_created_iso)::TEXT
      || ']';
    v_computed_hash := encode(public.digest(convert_to(v_payload, 'UTF8'), 'sha256'), 'hex');

    IF v_computed_hash <> v_row.entry_hash THEN
      RAISE EXCEPTION 'AUDIT_CHAIN_VALIDATION_FAILED: hash mismatch at sequence_no % (id=%). Historical chain will not be rewritten.', v_row.sequence_no, v_row.id;
    END IF;

    v_expected_prev := v_row.entry_hash;
    v_last_seq := v_row.sequence_no;
    v_last_hash := v_row.entry_hash;
    v_expected_seq := v_expected_seq + 1;
  END LOOP;

  SELECT * INTO v_head FROM public.audit_chain_head WHERE id = 1;
  IF NOT FOUND THEN
    INSERT INTO public.audit_chain_head (id, last_sequence, last_entry_hash)
    VALUES (1, v_last_seq, v_last_hash);
  ELSIF v_head.last_sequence <> v_last_seq OR v_head.last_entry_hash <> v_last_hash THEN
    RAISE EXCEPTION 'AUDIT_CHAIN_HEAD_MISMATCH: audit_chain_head (seq=%) diverges from validated audit_logs (seq=%).', v_head.last_sequence, v_last_seq;
  END IF;
END $$;

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs FORCE ROW LEVEL SECURITY;

-- Enforce single-writer trigger on audit_logs (even focus_migrator cannot bypass _audit_append_internal at runtime)
CREATE OR REPLACE FUNCTION public.prevent_non_definer_audit_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF CURRENT_USER <> 'focus_definer' THEN
    RAISE EXCEPTION 'Direct INSERT into audit_logs is forbidden for role %. Use authorized audit RPCs.', CURRENT_USER
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_logs_definer_only ON public.audit_logs;
CREATE TRIGGER trg_audit_logs_definer_only
  BEFORE INSERT ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_non_definer_audit_insert();

-- ============================================================================
-- 4. Tamper-Resistant Context Helpers (Checks Both Signed MAC & Private Claim)
-- ============================================================================
CREATE OR REPLACE FUNCTION public._app_verified_claim()
RETURNS TABLE (
  organization_id TEXT,
  user_id TEXT,
  effective_role TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_mac TEXT;
  v_xid_guc TEXT;
  v_pid_guc TEXT;
  v_cur_xid xid8;
  v_cur_pid INTEGER;
  v_ver INTEGER;
  v_hex_mac TEXT;
  v_secret BYTEA;
  v_claim public._db_tx_context_claims%ROWTYPE;
  v_payload TEXT;
  v_expected_mac TEXT;
BEGIN
  v_mac := NULLIF(current_setting('app.current_ctx_mac', true), '');
  v_xid_guc := NULLIF(current_setting('app.current_xact_id', true), '');
  v_pid_guc := NULLIF(current_setting('app.current_backend_pid', true), '');

  IF v_mac IS NULL OR v_xid_guc IS NULL OR v_pid_guc IS NULL THEN
    RETURN;
  END IF;

  IF v_mac !~ '^v[0-9]+:[0-9a-f]{64}$' THEN
    RETURN;
  END IF;

  v_cur_xid := pg_current_xact_id_if_assigned();
  v_cur_pid := pg_backend_pid();
  IF v_cur_xid IS NULL OR v_cur_xid::TEXT <> v_xid_guc OR v_cur_pid::TEXT <> v_pid_guc THEN
    RETURN;
  END IF;

  SELECT *
  INTO v_claim
  FROM public._db_tx_context_claims c
  WHERE c.backend_pid = v_cur_pid
    AND c.xact_id = v_cur_xid;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  v_ver := substring(v_mac FROM '^v([0-9]+):')::INTEGER;
  v_hex_mac := substring(v_mac FROM ':([0-9a-f]{64})$');

  SELECT k.secret
  INTO v_secret
  FROM public._db_context_keys k
  WHERE k.purpose = 'context_mac'
    AND k.version = v_ver
    AND k.status IN ('active', 'retiring');

  IF v_secret IS NULL THEN
    RETURN;
  END IF;

  IF NULLIF(current_setting('app.current_org_id', true), '') IS DISTINCT FROM v_claim.organization_id
     OR NULLIF(current_setting('app.current_user_id', true), '') IS DISTINCT FROM v_claim.user_id
     OR NULLIF(current_setting('app.current_role', true), '') IS DISTINCT FROM v_claim.effective_role THEN
    RETURN;
  END IF;

  v_payload := format(
    '%s|%s|%s|%s|%s|%s',
    v_cur_pid,
    v_cur_xid::TEXT,
    v_claim.organization_id,
    v_claim.user_id,
    v_claim.effective_role,
    v_ver
  );
  v_expected_mac := encode(public.hmac(convert_to(v_payload, 'UTF8'), v_secret, 'sha256'), 'hex');

  IF length(v_expected_mac) <> length(v_hex_mac)
     OR public.digest(convert_to(v_expected_mac, 'UTF8'), 'sha256') <> public.digest(convert_to(v_hex_mac, 'UTF8'), 'sha256') THEN
    RETURN;
  END IF;

  RETURN QUERY SELECT v_claim.organization_id, v_claim.user_id, v_claim.effective_role;
END;
$$;

CREATE OR REPLACE FUNCTION public.app_current_org_id()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT organization_id FROM public._app_verified_claim() LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.app_current_user_id()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT user_id FROM public._app_verified_claim() LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.app_current_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT effective_role FROM public._app_verified_claim() LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.app_is_platform_owner()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT COALESCE((SELECT effective_role = 'platform:platform_admin' FROM public._app_verified_claim() LIMIT 1), FALSE);
$$;

-- ============================================================================
-- 5. Hardened RLS Policies Across Protected, Internal, Auth & Privacy Tables
-- ============================================================================

-- 5.1 Database-private internal security tables (focus_definer ONLY)
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    '_db_context_keys',
    '_db_tx_context_claims',
    '_db_login_challenges',
    'audit_chain_head',
    'audit_action_catalog'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS definer_private_only_policy ON public.%I', tbl);
    EXECUTE format(
      'CREATE POLICY definer_private_only_policy ON public.%I
       USING (CURRENT_USER = ''focus_definer'')
       WITH CHECK (CURRENT_USER = ''focus_definer'')',
      tbl
    );
  END LOOP;
END $$;

-- 5.2 Migration metadata & orphan quarantine tables
ALTER TABLE public.schema_migrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.schema_migrations FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS schema_migrations_migrator_policy ON public.schema_migrations;
CREATE POLICY schema_migrations_migrator_policy ON public.schema_migrations
  USING (CURRENT_USER = 'focus_migrator')
  WITH CHECK (CURRENT_USER = 'focus_migrator');

DROP POLICY IF EXISTS orphan_quarantine_platform_owner_policy ON public.auth_migration_orphan_quarantine;
CREATE POLICY orphan_quarantine_platform_owner_policy ON public.auth_migration_orphan_quarantine
  USING (public.app_is_platform_owner())
  WITH CHECK (FALSE);

-- 5.3 Protected auth-secret tables: NO runtime org fallback (focus_definer ONLY)
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['user_sessions', 'password_resets', 'email_verifications']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS session_org_isolation_policy ON public.%I', tbl);
    EXECUTE format(
      'CREATE POLICY session_org_isolation_policy ON public.%I
       USING (CURRENT_USER = ''focus_definer'')
       WITH CHECK (CURRENT_USER = ''focus_definer'')',
      tbl
    );
  END LOOP;
END $$;

-- 5.4 Audit logs: Option A privacy wall + definer-only writes
DROP POLICY IF EXISTS audit_logs_isolation_policy ON public.audit_logs;
CREATE POLICY audit_logs_isolation_policy ON public.audit_logs
  USING (
    CURRENT_USER = 'focus_definer'
    OR (
      public.app_is_platform_owner()
      AND audit_scope = 'platform_commercial'
    )
    OR (
      NOT public.app_is_platform_owner()
      AND organization_id = public.app_current_org_id()
    )
  )
  WITH CHECK (
    CURRENT_USER = 'focus_definer'
  );

-- 5.5 Notifications: Platform Owner sees ONLY own user_id & platform org (plus active platform_admin check)
DROP POLICY IF EXISTS tenant_ops_isolation_policy ON public.notifications;
DROP POLICY IF EXISTS notifications_isolation_policy ON public.notifications;
CREATE POLICY notifications_isolation_policy ON public.notifications
  USING (
    CURRENT_USER = 'focus_definer'
    OR (
      NOT public.app_is_platform_owner()
      AND organization_id = public.app_current_org_id()
    )
    OR (
      public.app_is_platform_owner()
      AND organization_id = public.app_current_org_id()
      AND user_id = public.app_current_user_id()
      AND EXISTS (
        SELECT 1
        FROM public.users u
        WHERE u.id = public.app_current_user_id()
          AND u.organization_id = notifications.organization_id
          AND u.role = 'platform:platform_admin'
          AND u.status = 'active'
      )
    )
  )
  WITH CHECK (
    CURRENT_USER = 'focus_definer'
    OR (
      NOT public.app_is_platform_owner()
      AND organization_id = public.app_current_org_id()
    )
    OR (
      public.app_is_platform_owner()
      AND organization_id = public.app_current_org_id()
      AND user_id = public.app_current_user_id()
      AND EXISTS (
        SELECT 1
        FROM public.users u
        WHERE u.id = public.app_current_user_id()
          AND u.organization_id = notifications.organization_id
          AND u.role = 'platform:platform_admin'
          AND u.status = 'active'
      )
    )
  );

-- 5.6 Users: tenant isolation + anti-escalation WITH CHECK + Platform Owner privacy wall
DROP POLICY IF EXISTS users_tenant_and_privacy_policy ON public.users;
CREATE POLICY users_tenant_and_privacy_policy ON public.users
  USING (
    CURRENT_USER = 'focus_definer'
    OR (
      NOT public.app_is_platform_owner()
      AND organization_id = public.app_current_org_id()
    )
    OR (
      public.app_is_platform_owner()
      AND role IN ('platform:platform_admin', 'work:owner', 'work:admin', 'school:admin')
    )
  )
  WITH CHECK (
    CURRENT_USER = 'focus_definer'
    OR (
      NOT public.app_is_platform_owner()
      AND organization_id = public.app_current_org_id()
      AND role <> 'platform:platform_admin'
      AND is_root_super_admin = FALSE
    )
    OR (
      public.app_is_platform_owner()
      AND role IN ('platform:platform_admin', 'work:owner', 'work:admin', 'school:admin')
    )
  );

-- 5.7 Invitations, access codes & code redemptions: Platform Owner privacy wall + definer onboarding access
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['invitations', 'org_access_codes', 'org_access_code_redemptions']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS tenant_ops_isolation_policy ON public.%I', tbl);
    EXECUTE format(
      'CREATE POLICY tenant_ops_isolation_policy ON public.%I
       USING (
         CURRENT_USER = ''focus_definer''
         OR (
           NOT public.app_is_platform_owner()
           AND organization_id = public.app_current_org_id()
         )
       )
       WITH CHECK (
         CURRENT_USER = ''focus_definer''
         OR (
           NOT public.app_is_platform_owner()
           AND organization_id = public.app_current_org_id()
         )
       )',
      tbl
    );
  END LOOP;
END $$;

-- 5.8 Commercial tables accessed by focus_definer (webhooks & onboarding)
DROP POLICY IF EXISTS organizations_commercial_policy ON public.organizations;
CREATE POLICY organizations_commercial_policy ON public.organizations
  USING (
    CURRENT_USER = 'focus_definer'
    OR public.app_is_platform_owner()
    OR id = public.app_current_org_id()
  )
  WITH CHECK (
    CURRENT_USER = 'focus_definer'
    OR public.app_is_platform_owner()
    OR id = public.app_current_org_id()
  );

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'subscriptions',
    'subscription_payments',
    'subscription_history',
    'subscription_contracts'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS commercial_tenant_policy ON public.%I', tbl);
    EXECUTE format(
      'CREATE POLICY commercial_tenant_policy ON public.%I
       USING (
         CURRENT_USER = ''focus_definer''
         OR public.app_is_platform_owner()
         OR organization_id = public.app_current_org_id()
       )
       WITH CHECK (
         CURRENT_USER = ''focus_definer''
         OR public.app_is_platform_owner()
         OR organization_id = public.app_current_org_id()
       )',
      tbl
    );
  END LOOP;
END $$;

-- 5.9 Platform-only tables & payment_webhook_events (definer-only write on webhooks)
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'platform_settings',
    'business_onboarding_invites',
    'business_invite_redemptions'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS platform_owner_only_policy ON public.%I', tbl);
    EXECUTE format(
      'CREATE POLICY platform_owner_only_policy ON public.%I
       USING (
         CURRENT_USER = ''focus_definer''
         OR public.app_is_platform_owner()
       )
       WITH CHECK (
         CURRENT_USER = ''focus_definer''
         OR public.app_is_platform_owner()
       )',
      tbl
    );
  END LOOP;
END $$;

DROP POLICY IF EXISTS platform_owner_only_policy ON public.payment_webhook_events;
CREATE POLICY platform_owner_only_policy ON public.payment_webhook_events
  USING (
    CURRENT_USER = 'focus_definer'
    OR public.app_is_platform_owner()
  )
  WITH CHECK (
    CURRENT_USER = 'focus_definer'
  );

-- 5.10 Tenant coin_transactions & notifications/users writeable during definer onboarding
-- Keep existing tenant_ops_isolation_policy on coin_transactions + allow focus_definer for welcome_bonus credits
DROP POLICY IF EXISTS tenant_ops_isolation_policy ON public.coin_transactions;
CREATE POLICY tenant_ops_isolation_policy ON public.coin_transactions
  USING (
    CURRENT_USER = 'focus_definer'
    OR (
      NOT public.app_is_platform_owner()
      AND organization_id = public.app_current_org_id()
    )
  )
  WITH CHECK (
    CURRENT_USER = 'focus_definer'
    OR (
      NOT public.app_is_platform_owner()
      AND organization_id = public.app_current_org_id()
    )
  );

-- ============================================================================
-- 6. Internal Audit Engine & Runtime/Platform Audit RPCs (focus_definer Owned)
-- ============================================================================

-- 6.1 Internal canonical audit writer (NEVER granted to runtime/webhook roles)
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
    RAISE EXCEPTION 'UNAUTHORIZED_AUDIT_ACTOR_ROLE: % for action %', v_clean_role, p_action USING ERRCODE = '42501';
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

  -- Matches computeAuditEntryHash JSON.stringify([seq, prevHash, id, orgId, actorId, actorRole, action, targetId ?? '', summary, createdAt])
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
    id,
    sequence_no,
    organization_id,
    domain,
    actor_id,
    actor_email,
    actor_role,
    action,
    resource_type,
    target_id,
    summary,
    security_context,
    audit_scope,
    prev_hash,
    entry_hash,
    created_at
  ) VALUES (
    v_clean_id,
    v_next_seq,
    v_clean_org,
    p_domain,
    v_clean_actor,
    v_clean_email,
    v_clean_role,
    p_action,
    NULLIF(BTRIM(COALESCE(p_resource_type, '')), ''),
    p_target_id,
    v_clean_summary,
    p_security_context,
    v_effective_scope,
    v_head.last_entry_hash,
    v_hash,
    v_ts
  );

  UPDATE public.audit_chain_head
  SET last_sequence = v_next_seq,
      last_entry_hash = v_hash,
      updated_at = v_ts
  WHERE id = 1;

  RETURN QUERY SELECT v_clean_id, v_next_seq, v_hash, v_effective_scope, v_ts;
END;
$$;

-- 6.2 Authenticated runtime audit append (derives actor strictly from verified _app_verified_claim)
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
    RAISE EXCEPTION 'ROLE_NOT_AUTHORIZED_FOR_AUDIT_ACTION: % / %', v_actor.role, p_action USING ERRCODE = '42501';
  END IF;

  -- Enforce strict organization & target bindings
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

-- 6.3 Authorized chain verification (admin/owner/platform_admin only; returns aggregate verdict only)
CREATE OR REPLACE FUNCTION public.audit_verify_chain()
RETURNS TABLE (
  valid BOOLEAN,
  total_checked BIGINT,
  broken_at_sequence BIGINT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_claim RECORD;
  v_row RECORD;
  v_expected_seq BIGINT := 1;
  v_expected_prev TEXT := 'GENESIS';
  v_count BIGINT := 0;
  v_created_iso TEXT;
  v_payload TEXT;
  v_computed_hash TEXT;
BEGIN
  SELECT * INTO v_claim FROM public._app_verified_claim() LIMIT 1;
  IF NOT FOUND OR v_claim.effective_role NOT IN ('platform:platform_admin', 'work:owner', 'work:admin', 'school:admin') THEN
    RAISE EXCEPTION 'AUDIT_VERIFICATION_FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  FOR v_row IN
    SELECT
      id, sequence_no, organization_id, actor_id, actor_role, action,
      target_id, summary, prev_hash, entry_hash, created_at
    FROM public.audit_logs
    ORDER BY sequence_no ASC
  LOOP
    v_count := v_count + 1;
    IF v_row.sequence_no <> v_expected_seq OR v_row.prev_hash <> v_expected_prev THEN
      RETURN QUERY SELECT FALSE, v_count, v_row.sequence_no;
      RETURN;
    END IF;

    v_created_iso := to_char(date_trunc('milliseconds', v_row.created_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
    v_payload := '['
      || v_row.sequence_no::TEXT || ','
      || to_json(v_row.prev_hash)::TEXT || ','
      || to_json(v_row.id)::TEXT || ','
      || to_json(v_row.organization_id)::TEXT || ','
      || to_json(v_row.actor_id)::TEXT || ','
      || to_json(v_row.actor_role)::TEXT || ','
      || to_json(v_row.action)::TEXT || ','
      || to_json(COALESCE(v_row.target_id, ''))::TEXT || ','
      || to_json(v_row.summary)::TEXT || ','
      || to_json(v_created_iso)::TEXT
      || ']';
    v_computed_hash := encode(public.digest(convert_to(v_payload, 'UTF8'), 'sha256'), 'hex');

    IF v_computed_hash <> v_row.entry_hash THEN
      RETURN QUERY SELECT FALSE, v_count, v_row.sequence_no;
      RETURN;
    END IF;

    v_expected_prev := v_row.entry_hash;
    v_expected_seq := v_expected_seq + 1;
  END LOOP;

  RETURN QUERY SELECT TRUE, v_count, NULL::BIGINT;
END;
$$;

-- 6.4 Platform Owner redacted commercial/security audit reader (never exposes tenant operational rows or member PII)
CREATE OR REPLACE FUNCTION public.platform_list_audit_logs(
  p_limit INTEGER DEFAULT 200,
  p_offset INTEGER DEFAULT 0,
  p_security_only BOOLEAN DEFAULT FALSE
)
RETURNS TABLE (
  id TEXT,
  sequence_no BIGINT,
  organization_id TEXT,
  domain TEXT,
  actor_id TEXT,
  actor_email TEXT,
  actor_role TEXT,
  action TEXT,
  resource_type TEXT,
  target_id TEXT,
  summary TEXT,
  prev_hash TEXT,
  entry_hash TEXT,
  created_at TIMESTAMPTZ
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
    a.id,
    a.sequence_no,
    a.organization_id,
    a.domain,
    CASE
      WHEN a.actor_role IN ('platform:platform_admin', 'work:owner', 'school:admin') THEN a.actor_id
      ELSE '[redacted-tenant-member]'
    END AS actor_id,
    CASE
      WHEN a.actor_role IN ('platform:platform_admin', 'work:owner', 'school:admin') THEN a.actor_email
      ELSE '[redacted-tenant-member]'
    END AS actor_email,
    a.actor_role,
    a.action,
    a.resource_type,
    CASE
      WHEN a.actor_role IN ('platform:platform_admin', 'work:owner', 'school:admin') THEN a.target_id
      ELSE NULL::TEXT
    END AS target_id,
    CASE
      WHEN a.actor_role IN ('platform:platform_admin', 'work:owner', 'school:admin')
        THEN regexp_replace(COALESCE(a.summary, ''), '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '[redacted-email]', 'g')
      ELSE 'Tenant security boundary denial (' || a.action || ')'
    END AS summary,
    a.prev_hash,
    a.entry_hash,
    a.created_at
  FROM public.audit_logs a
  WHERE a.audit_scope = 'platform_commercial'
    AND (
      NOT COALESCE(p_security_only, FALSE)
      OR a.action LIKE 'SECURITY_%'
      OR a.action = 'PLATFORM_STEP_UP_FAILED'
    )
  ORDER BY a.sequence_no DESC
  LIMIT v_limit
  OFFSET v_offset;
END;
$$;

-- ============================================================================
-- 7. Session Creation, Trusted Context Initialization, Login Challenge & Reset RPCs
-- ============================================================================

-- 7.1 Private session-insert helper (NEVER granted to runtime roles)
CREATE OR REPLACE FUNCTION public._auth_insert_session_internal(
  p_session_hash TEXT,
  p_user_id TEXT,
  p_organization_id TEXT,
  p_domain TEXT,
  p_role TEXT,
  p_remember_me BOOLEAN,
  p_expires_at TIMESTAMPTZ,
  p_absolute_expires_at TIMESTAMPTZ
)
RETURNS TEXT
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_hash TEXT;
  v_row_id TEXT;
BEGIN
  v_hash := LOWER(BTRIM(COALESCE(p_session_hash, '')));
  IF v_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'INVALID_SESSION_HASH' USING ERRCODE = '22023';
  END IF;
  IF p_expires_at <= NOW() THEN
    RAISE EXCEPTION 'INVALID_SESSION_EXPIRY' USING ERRCODE = '22023';
  END IF;

  -- Primary key uses an opaque hash-prefixed record id; raw cookie token is NEVER stored in PostgreSQL
  v_row_id := 'sh_' || v_hash;

  INSERT INTO public.user_sessions (
    id,
    session_hash,
    user_id,
    organization_id,
    domain,
    role,
    remember_me,
    created_at,
    expires_at,
    absolute_expires_at,
    renewed_at,
    last_seen_at
  ) VALUES (
    v_row_id,
    v_hash,
    p_user_id,
    p_organization_id,
    p_domain,
    p_role,
    COALESCE(p_remember_me, FALSE),
    NOW(),
    p_expires_at,
    COALESCE(p_absolute_expires_at, p_expires_at),
    NOW(),
    NOW()
  );

  RETURN v_row_id;
END;
$$;

-- 7.2 Register/rotate out-of-DB login mint HMAC key (focus_migrator ONLY; never runtime)
CREATE OR REPLACE FUNCTION public.auth_set_login_mint_key(
  p_secret BYTEA,
  p_rotate BOOLEAN DEFAULT TRUE
)
RETURNS INTEGER
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_next_ver INTEGER;
BEGIN
  IF p_secret IS NULL OR octet_length(p_secret) < 32 THEN
    RAISE EXCEPTION 'Login mint secret must be at least 32 bytes.' USING ERRCODE = '22023';
  END IF;

  IF COALESCE(p_rotate, TRUE) THEN
    UPDATE public._db_context_keys
    SET status = 'retiring',
        rotated_at = NOW()
    WHERE purpose = 'login_mint'
      AND status = 'active';
  END IF;

  SELECT COALESCE(MAX(version), 0) + 1
  INTO v_next_ver
  FROM public._db_context_keys
  WHERE purpose = 'login_mint';

  INSERT INTO public._db_context_keys (version, purpose, secret, status)
  VALUES (v_next_ver, 'login_mint', p_secret, 'active');

  RETURN v_next_ver;
END;
$$;

-- 7.3 Rotate DB-internal context MAC key (focus_migrator ONLY)
CREATE OR REPLACE FUNCTION public.auth_rotate_context_key(p_retire_older BOOLEAN DEFAULT FALSE)
RETURNS INTEGER
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_next_ver INTEGER;
BEGIN
  IF COALESCE(p_retire_older, FALSE) THEN
    UPDATE public._db_context_keys
    SET status = 'retired',
        rotated_at = COALESCE(rotated_at, NOW())
    WHERE purpose = 'context_mac'
      AND status IN ('active', 'retiring');
  ELSE
    UPDATE public._db_context_keys
    SET status = 'retired',
        rotated_at = NOW()
    WHERE purpose = 'context_mac'
      AND status = 'retiring';

    UPDATE public._db_context_keys
    SET status = 'retiring',
        rotated_at = NOW()
    WHERE purpose = 'context_mac'
      AND status = 'active';
  END IF;

  SELECT COALESCE(MAX(version), 0) + 1
  INTO v_next_ver
  FROM public._db_context_keys
  WHERE purpose = 'context_mac';

  INSERT INTO public._db_context_keys (version, purpose, secret, status)
  VALUES (v_next_ver, 'context_mac', public.gen_random_bytes(32), 'active');

  RETURN v_next_ver;
END;
$$;

-- 7.4 Prune stale transaction claims from exited backends (safe snapshot xmin bound)
CREATE OR REPLACE FUNCTION public.auth_prune_stale_tx_context_claims()
RETURNS INTEGER
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_deleted INTEGER;
BEGIN
  DELETE FROM public._db_tx_context_claims
  WHERE xact_id < pg_snapshot_xmin(pg_current_snapshot())
    AND claimed_at < NOW() - INTERVAL '15 minutes';

  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  DELETE FROM public._db_login_challenges
  WHERE expires_at < NOW() - INTERVAL '5 minutes';

  RETURN v_deleted;
END;
$$;

-- 7.5 Per-request write-once transaction context initializer
CREATE OR REPLACE FUNCTION public.auth_init_session_context(p_raw_session_token TEXT)
RETURNS TABLE (
  user_id TEXT,
  organization_id TEXT,
  role TEXT,
  domain TEXT,
  step_up_verified_until TIMESTAMPTZ
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_raw TEXT;
  v_sid_hash TEXT;
  v_sess RECORD;
  v_pid INTEGER;
  v_xid xid8;
  v_key RECORD;
  v_payload TEXT;
  v_mac TEXT;
BEGIN
  v_raw := NULLIF(BTRIM(COALESCE(p_raw_session_token, '')), '');
  IF v_raw IS NULL OR length(v_raw) < 16 THEN
    RAISE EXCEPTION 'INVALID_OR_EXPIRED_SESSION' USING ERRCODE = '42501';
  END IF;

  v_sid_hash := encode(public.digest(convert_to(v_raw, 'UTF8'), 'sha256'), 'hex');

  SELECT
    s.user_id,
    s.organization_id,
    COALESCE(NULLIF(s.role, ''), u.role) AS effective_role,
    u.domain AS user_domain,
    s.step_up_verified_until,
    s.last_seen_at
  INTO v_sess
  FROM public.user_sessions s
  JOIN public.users u
    ON u.id = s.user_id
   AND u.organization_id = s.organization_id
  WHERE s.session_hash = v_sid_hash
    AND s.revoked_at IS NULL
    AND s.expires_at > NOW()
    AND (s.absolute_expires_at IS NULL OR s.absolute_expires_at > NOW())
    AND u.status = 'active'
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_OR_EXPIRED_SESSION' USING ERRCODE = '42501';
  END IF;

  v_pid := pg_backend_pid();
  v_xid := pg_current_xact_id();

  -- Opportunistically prune prior committed markers on this pooled backend PID
  DELETE FROM public._db_tx_context_claims c
  WHERE c.backend_pid = v_pid
    AND c.xact_id <> v_xid;

  -- Enforce strictly write-once per transaction (cannot be bypassed by GUC edits or SAVEPOINTs)
  BEGIN
    INSERT INTO public._db_tx_context_claims (
      backend_pid, xact_id, session_hash, organization_id, user_id, effective_role
    ) VALUES (
      v_pid, v_xid, v_sid_hash, v_sess.organization_id, v_sess.user_id, v_sess.effective_role
    );
  EXCEPTION
    WHEN unique_violation THEN
      RAISE EXCEPTION 'CONTEXT_ALREADY_INITIALIZED' USING ERRCODE = '42501';
  END;

  SELECT k.version, k.secret
  INTO v_key
  FROM public._db_context_keys k
  WHERE k.purpose = 'context_mac'
    AND k.status = 'active'
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACTIVE_CONTEXT_KEY_MISSING' USING ERRCODE = '55000';
  END IF;

  v_payload := format(
    '%s|%s|%s|%s|%s|%s',
    v_pid,
    v_xid::TEXT,
    v_sess.organization_id,
    v_sess.user_id,
    v_sess.effective_role,
    v_key.version
  );
  v_mac := format(
    'v%s:%s',
    v_key.version,
    encode(public.hmac(convert_to(v_payload, 'UTF8'), v_key.secret, 'sha256'), 'hex')
  );

  PERFORM set_config('app.current_org_id', v_sess.organization_id, true);
  PERFORM set_config('app.current_user_id', v_sess.user_id, true);
  PERFORM set_config('app.current_role', v_sess.effective_role, true);
  PERFORM set_config('app.current_backend_pid', v_pid::TEXT, true);
  PERFORM set_config('app.current_xact_id', v_xid::TEXT, true);
  PERFORM set_config('app.current_ctx_mac', v_mac, true);

  IF v_sess.last_seen_at IS NULL OR v_sess.last_seen_at < NOW() - INTERVAL '1 minute' THEN
    UPDATE public.user_sessions
    SET last_seen_at = NOW()
    WHERE session_hash = v_sid_hash;
  END IF;

  RETURN QUERY
  SELECT
    v_sess.user_id,
    v_sess.organization_id,
    v_sess.effective_role,
    v_sess.user_domain,
    v_sess.step_up_verified_until;
END;
$$;

-- 7.6 Trusted Node-to-DB login verification snapshot (ONLY for trusted Node login service; never serialized directly to HTTP)
CREATE OR REPLACE FUNCTION public.auth_begin_login_verification(p_email TEXT)
RETURNS TABLE (
  challenge_nonce TEXT,
  user_id TEXT,
  organization_id TEXT,
  role TEXT,
  domain TEXT,
  status TEXT,
  must_set_password BOOLEAN,
  is_root_super_admin BOOLEAN,
  email_verified BOOLEAN,
  password_hash TEXT,
  mfa_enabled BOOLEAN,
  mfa_secret_encrypted TEXT,
  mfa_backup_code_hashes JSONB,
  mfa_last_used_step BIGINT,
  org_subscription_status TEXT,
  org_access_blocked BOOLEAN,
  require_email_verification BOOLEAN
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_email TEXT;
  v_user RECORD;
  v_nonce TEXT;
  v_require_verify BOOLEAN := FALSE;
BEGIN
  v_email := LOWER(BTRIM(COALESCE(p_email, '')));
  IF length(v_email) < 5 OR position('@' IN v_email) = 0 THEN
    RETURN;
  END IF;

  SELECT COALESCE(ps.require_email_verification, FALSE)
  INTO v_require_verify
  FROM public.platform_settings ps
  WHERE ps.id = 1;

  SELECT
    u.id,
    u.organization_id,
    u.role,
    u.domain,
    u.status,
    u.must_set_password,
    u.is_root_super_admin,
    u.email_verified,
    u.password_hash,
    u.mfa_enabled,
    u.mfa_secret_encrypted,
    u.mfa_backup_code_hashes,
    u.mfa_last_used_step,
    o.subscription_status,
    o.access_blocked
  INTO v_user
  FROM public.users u
  JOIN public.organizations o ON o.id = u.organization_id
  WHERE LOWER(u.email) = v_email
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  -- Prune expired challenges opportunistically and issue short-lived 128-bit single-use challenge
  DELETE FROM public._db_login_challenges WHERE expires_at <= NOW();
  v_nonce := encode(public.gen_random_bytes(16), 'hex');

  INSERT INTO public._db_login_challenges (
    nonce, user_id, organization_id, role, expires_at
  ) VALUES (
    v_nonce, v_user.id, v_user.organization_id, v_user.role, NOW() + INTERVAL '60 seconds'
  );

  RETURN QUERY SELECT
    v_nonce,
    v_user.id,
    v_user.organization_id,
    v_user.role,
    v_user.domain,
    v_user.status,
    v_user.must_set_password,
    v_user.is_root_super_admin,
    v_user.email_verified,
    v_user.password_hash,
    v_user.mfa_enabled,
    v_user.mfa_secret_encrypted,
    v_user.mfa_backup_code_hashes,
    v_user.mfa_last_used_step,
    v_user.subscription_status,
    v_user.access_blocked,
    COALESCE(v_require_verify, FALSE);
END;
$$;

-- 7.7 Login session finalization (verifies single-use challenge + out-of-DB AUTH_DB_MINT_SECRET HMAC; zero txid_current needed)
CREATE OR REPLACE FUNCTION public.auth_create_login_session(
  p_challenge_nonce TEXT,
  p_user_id TEXT,
  p_session_hash TEXT,
  p_mint_mac TEXT,
  p_remember_me BOOLEAN,
  p_expires_at TIMESTAMPTZ,
  p_absolute_expires_at TIMESTAMPTZ,
  p_matched_totp_step BIGINT DEFAULT NULL,
  p_consumed_backup_hash TEXT DEFAULT NULL
)
RETURNS TABLE (
  session_row_id TEXT,
  user_id TEXT,
  organization_id TEXT,
  role TEXT
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_nonce TEXT;
  v_hash TEXT;
  v_mac TEXT;
  v_challenge public._db_login_challenges%ROWTYPE;
  v_user public.users%ROWTYPE;
  v_key RECORD;
  v_payload TEXT;
  v_expected_mac TEXT;
  v_valid_mac BOOLEAN := FALSE;
  v_sess_row TEXT;
  v_remaining INTEGER;
BEGIN
  v_nonce := LOWER(BTRIM(COALESCE(p_challenge_nonce, '')));
  v_hash := LOWER(BTRIM(COALESCE(p_session_hash, '')));
  v_mac := LOWER(BTRIM(COALESCE(p_mint_mac, '')));

  IF v_nonce !~ '^[0-9a-f]{32}$' OR v_hash !~ '^[0-9a-f]{64}$' OR v_mac !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'INVALID_LOGIN_MINT_INPUT' USING ERRCODE = '42501';
  END IF;

  -- Consume single-use challenge atomically under row lock
  DELETE FROM public._db_login_challenges c
  WHERE c.nonce = v_nonce
    AND c.expires_at > NOW()
  RETURNING * INTO v_challenge;

  IF NOT FOUND OR v_challenge.user_id <> p_user_id THEN
    RAISE EXCEPTION 'INVALID_OR_EXPIRED_LOGIN_CHALLENGE' USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_user
  FROM public.users u
  WHERE u.id = v_challenge.user_id
    AND u.organization_id = v_challenge.organization_id
    AND u.status = 'active'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACCOUNT_INACTIVE_OR_MISSING' USING ERRCODE = '42501';
  END IF;

  v_payload := format(
    '%s|%s|%s|%s|%s',
    v_challenge.nonce,
    v_user.id,
    v_user.organization_id,
    v_user.role,
    v_hash
  );

  FOR v_key IN
    SELECT secret
    FROM public._db_context_keys
    WHERE purpose = 'login_mint'
      AND status IN ('active', 'retiring')
  LOOP
    v_expected_mac := encode(public.hmac(convert_to(v_payload, 'UTF8'), v_key.secret, 'sha256'), 'hex');
    IF public.digest(convert_to(v_expected_mac, 'UTF8'), 'sha256') = public.digest(convert_to(v_mac, 'UTF8'), 'sha256') THEN
      v_valid_mac := TRUE;
      EXIT;
    END IF;
  END LOOP;

  IF NOT v_valid_mac THEN
    RAISE EXCEPTION 'INVALID_LOGIN_MINT_SIGNATURE' USING ERRCODE = '42501';
  END IF;

  IF p_matched_totp_step IS NOT NULL THEN
    UPDATE public.users
    SET mfa_last_used_step = p_matched_totp_step,
        updated_at = NOW()
    WHERE id = v_user.id;
  END IF;

  IF NULLIF(BTRIM(COALESCE(p_consumed_backup_hash, '')), '') IS NOT NULL THEN
    UPDATE public.users
    SET mfa_backup_code_hashes = COALESCE((
          SELECT jsonb_agg(elem)
          FROM jsonb_array_elements_text(mfa_backup_code_hashes) AS elem
          WHERE elem <> p_consumed_backup_hash
        ), '[]'::jsonb),
        updated_at = NOW()
    WHERE id = v_user.id
    RETURNING jsonb_array_length(mfa_backup_code_hashes) INTO v_remaining;

    PERFORM public._audit_append_internal(
      NULL,
      v_user.organization_id,
      v_user.domain,
      v_user.id,
      v_user.email,
      v_user.role,
      'AUTH_MFA_BACKUP_CODE_USED',
      v_user.id,
      format('Used single-use MFA backup recovery code (%s remaining)', COALESCE(v_remaining, 0)),
      'security',
      NULL
    );
  END IF;

  v_sess_row := public._auth_insert_session_internal(
    v_hash,
    v_user.id,
    v_user.organization_id,
    v_user.domain,
    v_user.role,
    p_remember_me,
    p_expires_at,
    p_absolute_expires_at
  );

  RETURN QUERY SELECT v_sess_row, v_user.id, v_user.organization_id, v_user.role;
END;
$$;

-- 7.8 Single-session & own-session revocation (no runtime UPDATE on user_sessions)
CREATE OR REPLACE FUNCTION public.auth_revoke_session(
  p_raw_session_token TEXT,
  p_reason TEXT DEFAULT 'logout'
)
RETURNS BOOLEAN
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_raw TEXT;
  v_hash TEXT;
  v_updated INTEGER;
BEGIN
  v_raw := NULLIF(BTRIM(COALESCE(p_raw_session_token, '')), '');
  IF v_raw IS NULL THEN
    RETURN FALSE;
  END IF;
  v_hash := encode(public.digest(convert_to(v_raw, 'UTF8'), 'sha256'), 'hex');

  UPDATE public.user_sessions
  SET revoked_at = NOW(),
      revocation_reason = COALESCE(NULLIF(BTRIM(p_reason), ''), 'logout')
  WHERE session_hash = v_hash
    AND revoked_at IS NULL;

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated > 0;
END;
$$;

CREATE OR REPLACE FUNCTION public.auth_revoke_own_sessions(
  p_reason TEXT DEFAULT 'user_logout_all'
)
RETURNS INTEGER
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_claim RECORD;
  v_user public.users%ROWTYPE;
  v_revoked INTEGER;
BEGIN
  SELECT * INTO v_claim FROM public._app_verified_claim() LIMIT 1;
  IF NOT FOUND OR v_claim.user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATED_CONTEXT_REQUIRED' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_user FROM public.users u WHERE u.id = v_claim.user_id;

  UPDATE public.user_sessions
  SET revoked_at = NOW(),
      revocation_reason = COALESCE(NULLIF(BTRIM(p_reason), ''), 'user_logout_all')
  WHERE user_id = v_user.id
    AND organization_id = v_user.organization_id
    AND revoked_at IS NULL;

  GET DIAGNOSTICS v_revoked = ROW_COUNT;

  PERFORM public._audit_append_internal(
    NULL,
    v_user.organization_id,
    v_user.domain,
    v_user.id,
    v_user.email,
    v_user.role,
    'AUTH_LOGOUT_ALL_SESSIONS',
    v_user.id,
    format('Revoked %s active session(s) across all devices', v_revoked),
    'security',
    NULL
  );

  RETURN v_revoked;
END;
$$;

-- 7.9 Atomic password-reset issuance (DB hourly cap + HMAC secret stays out of PG)
CREATE OR REPLACE FUNCTION public.auth_issue_password_reset(
  p_email TEXT,
  p_reset_id TEXT,
  p_code_hmac TEXT,
  p_expires_at TIMESTAMPTZ,
  p_max_attempts INTEGER DEFAULT 5
)
RETURNS TABLE (
  issued BOOLEAN,
  rate_limited BOOLEAN
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_email TEXT;
  v_hmac TEXT;
  v_reset_id TEXT;
  v_user public.users%ROWTYPE;
  v_recent_count INTEGER;
  v_cap INTEGER;
BEGIN
  v_email := LOWER(BTRIM(COALESCE(p_email, '')));
  v_hmac := LOWER(BTRIM(COALESCE(p_code_hmac, '')));
  v_reset_id := NULLIF(BTRIM(COALESCE(p_reset_id, '')), '');
  v_cap := LEAST(GREATEST(COALESCE(p_max_attempts, 5), 1), 10);

  IF length(v_email) < 5 OR position('@' IN v_email) = 0 OR v_hmac !~ '^[0-9a-f]{64}$' OR v_reset_id IS NULL THEN
    RETURN QUERY SELECT FALSE, FALSE;
    RETURN;
  END IF;

  -- DB-enforced hourly rate limit per normalized email (independent of Node memory limiter)
  SELECT COUNT(*)
  INTO v_recent_count
  FROM public.password_resets pr
  WHERE LOWER(pr.email) = v_email
    AND pr.created_at >= NOW() - INTERVAL '1 hour';

  IF v_recent_count >= 5 THEN
    RETURN QUERY SELECT FALSE, TRUE;
    RETURN;
  END IF;

  SELECT *
  INTO v_user
  FROM public.users u
  WHERE LOWER(u.email) = v_email
  LIMIT 1;

  IF NOT FOUND OR v_user.status <> 'active' OR v_user.must_set_password THEN
    RETURN QUERY SELECT FALSE, FALSE;
    RETURN;
  END IF;

  UPDATE public.password_resets
  SET used = TRUE
  WHERE user_id = v_user.id
    AND used = FALSE;

  INSERT INTO public.password_resets (
    id, user_id, organization_id, email, code_hash, attempts, max_attempts, used, created_at, expires_at
  ) VALUES (
    v_reset_id, v_user.id, v_user.organization_id, v_user.email, v_hmac, 0, v_cap, FALSE, NOW(), p_expires_at
  );

  RETURN QUERY SELECT TRUE, FALSE;
END;
$$;

-- 7.10 Commit-safe atomic password-reset verification & consumption
-- NEVER raises on invalid code / exhausted attempts / missing or suspended user,
-- ensuring the calling transaction COMMITS `attempts := attempts + 1` and Node throws uniform 400.
CREATE OR REPLACE FUNCTION public.auth_verify_and_consume_password_reset(
  p_email TEXT,
  p_submitted_code_hmac TEXT,
  p_new_password_hash TEXT
)
RETURNS TABLE (
  reset_ok BOOLEAN
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_email TEXT;
  v_hmac TEXT;
  v_pw_hash TEXT;
  v_rec public.password_resets%ROWTYPE;
  v_user public.users%ROWTYPE;
  v_next_attempts INTEGER;
BEGIN
  v_email := LOWER(BTRIM(COALESCE(p_email, '')));
  v_hmac := LOWER(BTRIM(COALESCE(p_submitted_code_hmac, '')));
  v_pw_hash := NULLIF(BTRIM(COALESCE(p_new_password_hash, '')), '');

  IF length(v_email) < 5 OR position('@' IN v_email) = 0 OR v_hmac !~ '^[0-9a-f]{64}$' OR v_pw_hash IS NULL THEN
    RETURN QUERY SELECT FALSE;
    RETURN;
  END IF;

  SELECT *
  INTO v_rec
  FROM public.password_resets pr
  WHERE LOWER(pr.email) = v_email
    AND pr.expires_at > NOW()
    AND pr.used = FALSE
  ORDER BY pr.created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT FALSE;
    RETURN;
  END IF;

  IF v_rec.attempts >= v_rec.max_attempts THEN
    UPDATE public.password_resets
    SET used = TRUE
    WHERE id = v_rec.id;
    RETURN QUERY SELECT FALSE;
    RETURN;
  END IF;

  IF public.digest(convert_to(v_rec.code_hash, 'UTF8'), 'sha256')
     <> public.digest(convert_to(v_hmac, 'UTF8'), 'sha256') THEN
    v_next_attempts := v_rec.attempts + 1;
    UPDATE public.password_resets
    SET attempts = v_next_attempts,
        used = (v_next_attempts >= max_attempts)
    WHERE id = v_rec.id;
    RETURN QUERY SELECT FALSE;
    RETURN;
  END IF;

  SELECT *
  INTO v_user
  FROM public.users u
  WHERE u.id = v_rec.user_id
    AND u.organization_id = v_rec.organization_id
  FOR UPDATE;

  IF NOT FOUND OR v_user.status = 'suspended' THEN
    UPDATE public.password_resets
    SET used = TRUE
    WHERE id = v_rec.id;
    RETURN QUERY SELECT FALSE;
    RETURN;
  END IF;

  -- Atomic success: consume all user reset tokens, rotate password, revoke sessions, notify, and audit
  UPDATE public.password_resets
  SET used = TRUE
  WHERE user_id = v_user.id
    AND used = FALSE;

  UPDATE public.users
  SET password_hash = v_pw_hash,
      status = CASE WHEN status = 'invited' THEN 'active' ELSE status END,
      must_set_password = FALSE,
      updated_at = NOW()
  WHERE id = v_user.id;

  UPDATE public.user_sessions
  SET revoked_at = NOW(),
      revocation_reason = 'password_reset'
  WHERE user_id = v_user.id
    AND organization_id = v_user.organization_id
    AND revoked_at IS NULL;

  INSERT INTO public.notifications (
    id, user_id, organization_id, title, message, kind, read, created_at
  ) VALUES (
    'ntf-' || encode(public.gen_random_bytes(8), 'hex'),
    v_user.id,
    v_user.organization_id,
    'Password Updated',
    'Your FOCUS account password was updated and all prior sessions were signed out.',
    'system',
    FALSE,
    NOW()
  );

  PERFORM public._audit_append_internal(
    NULL,
    v_user.organization_id,
    v_user.domain,
    v_user.id,
    v_user.email,
    v_user.role,
    'PASSWORD_RESET',
    v_user.id,
    'Password updated via recovery code and active sessions revoked',
    'security',
    NULL
  );

  RETURN QUERY SELECT TRUE;
END;
$$;

-- 7.11 Email verification issuance & atomic consumption
CREATE OR REPLACE FUNCTION public.auth_issue_email_verification(
  p_user_id TEXT,
  p_verification_id TEXT,
  p_token_hash TEXT,
  p_expires_at TIMESTAMPTZ
)
RETURNS BOOLEAN
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_hash TEXT;
  v_user public.users%ROWTYPE;
BEGIN
  v_hash := LOWER(BTRIM(COALESCE(p_token_hash, '')));
  IF v_hash !~ '^[0-9a-f]{64}$' OR NULLIF(BTRIM(COALESCE(p_verification_id, '')), '') IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT * INTO v_user FROM public.users u WHERE u.id = p_user_id FOR UPDATE;
  IF NOT FOUND OR v_user.status = 'suspended' THEN
    RETURN FALSE;
  END IF;

  UPDATE public.email_verifications
  SET used = TRUE
  WHERE user_id = v_user.id AND used = FALSE;

  INSERT INTO public.email_verifications (
    id, user_id, organization_id, email, token_hash, used, created_at, expires_at
  ) VALUES (
    BTRIM(p_verification_id), v_user.id, v_user.organization_id, v_user.email, v_hash, FALSE, NOW(), p_expires_at
  );

  RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.auth_verify_and_consume_email_verification(p_token_hash TEXT)
RETURNS TABLE (
  verified BOOLEAN,
  user_id TEXT,
  organization_id TEXT
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_hash TEXT;
  v_ev public.email_verifications%ROWTYPE;
  v_user public.users%ROWTYPE;
BEGIN
  v_hash := LOWER(BTRIM(COALESCE(p_token_hash, '')));
  IF v_hash !~ '^[0-9a-f]{64}$' THEN
    RETURN QUERY SELECT FALSE, NULL::TEXT, NULL::TEXT;
    RETURN;
  END IF;

  SELECT *
  INTO v_ev
  FROM public.email_verifications ev
  WHERE ev.token_hash = v_hash
    AND ev.used = FALSE
    AND ev.expires_at > NOW()
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT FALSE, NULL::TEXT, NULL::TEXT;
    RETURN;
  END IF;

  SELECT * INTO v_user
  FROM public.users u
  WHERE u.id = v_ev.user_id
    AND u.organization_id = v_ev.organization_id
  FOR UPDATE;

  IF NOT FOUND OR v_user.status = 'suspended' THEN
    RETURN QUERY SELECT FALSE, NULL::TEXT, NULL::TEXT;
    RETURN;
  END IF;

  UPDATE public.email_verifications
  SET used = TRUE
  WHERE user_id = v_user.id AND used = FALSE;

  UPDATE public.users
  SET email_verified = TRUE,
      email_verified_at = NOW(),
      updated_at = NOW()
  WHERE id = v_user.id;

  PERFORM public._audit_append_internal(
    NULL,
    v_user.organization_id,
    v_user.domain,
    v_user.id,
    v_user.email,
    v_user.role,
    'AUTH_EMAIL_VERIFIED',
    v_user.id,
    'Verified email address ' || v_user.email,
    'security',
    NULL
  );

  RETURN QUERY SELECT TRUE, v_user.id, v_user.organization_id;
END;
$$;

-- 7.12 Invitation & Org Access Code resolvers (narrow read-only; no platform_admin escalation)
CREATE OR REPLACE FUNCTION public.auth_resolve_invitation_by_hash(p_token_hash TEXT)
RETURNS TABLE (
  invitation_id TEXT,
  user_id TEXT,
  organization_id TEXT,
  role TEXT,
  status TEXT,
  expires_at TIMESTAMPTZ,
  used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_hash TEXT;
BEGIN
  v_hash := LOWER(BTRIM(COALESCE(p_token_hash, '')));
  IF v_hash !~ '^[0-9a-f]{64}$' THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    i.id, i.user_id, i.organization_id, i.role, i.status, i.expires_at, i.used_at, i.revoked_at
  FROM public.invitations i
  WHERE i.token_hash = v_hash
    AND i.role <> 'platform:platform_admin'
  LIMIT 1;
END;
$$;

CREATE OR REPLACE FUNCTION public.auth_resolve_org_access_code_by_hash(p_code_hash TEXT)
RETURNS TABLE (
  access_code_id TEXT,
  organization_id TEXT,
  assigned_role TEXT,
  status TEXT,
  expires_at TIMESTAMPTZ,
  used_count INTEGER,
  max_uses INTEGER,
  revoked_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_hash TEXT;
BEGIN
  v_hash := LOWER(BTRIM(COALESCE(p_code_hash, '')));
  IF v_hash !~ '^[0-9a-f]{64}$' THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    c.id,
    c.organization_id,
    COALESCE(c.assigned_role, c.target_role),
    c.status,
    c.expires_at,
    c.used_count,
    c.max_uses,
    c.revoked_at
  FROM public.org_access_codes c
  WHERE c.code_hash = v_hash
    AND COALESCE(c.assigned_role, c.target_role) IN ('work:manager', 'work:employee', 'school:student', 'school:teacher')
  LIMIT 1;
END;
$$;

-- 7.13 Business onboarding invite resolution, claim & redemption (zero intended_email leak)
CREATE OR REPLACE FUNCTION public.auth_resolve_business_invite_by_hash(p_secret_hash TEXT)
RETURNS TABLE (
  invite_id TEXT,
  target_organization_id TEXT,
  plan_tier TEXT,
  seat_limit INTEGER,
  has_email_restriction BOOLEAN,
  status TEXT,
  expires_at TIMESTAMPTZ,
  used_count INTEGER,
  max_uses INTEGER,
  revoked_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_hash TEXT;
BEGIN
  v_hash := LOWER(BTRIM(COALESCE(p_secret_hash, '')));
  IF v_hash !~ '^[0-9a-f]{64}$' THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    b.id,
    b.target_organization_id,
    b.plan_tier,
    b.seat_limit,
    (b.intended_email IS NOT NULL AND BTRIM(b.intended_email) <> ''),
    b.status,
    b.expires_at,
    b.used_count,
    b.max_uses,
    b.revoked_at
  FROM public.business_onboarding_invites b
  WHERE b.code_hash = v_hash
     OR b.token_hash = v_hash
  LIMIT 1;
END;
$$;

CREATE OR REPLACE FUNCTION public.onboarding_claim_business_invite(
  p_secret_hash TEXT,
  p_email TEXT,
  p_requested_organization_id TEXT DEFAULT NULL
)
RETURNS TABLE (
  invite_id TEXT,
  target_organization_id TEXT,
  plan_tier TEXT,
  seat_limit INTEGER
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_hash TEXT;
  v_email TEXT;
  v_req_org TEXT;
  v_root_email TEXT;
  v_inv public.business_onboarding_invites%ROWTYPE;
BEGIN
  v_hash := LOWER(BTRIM(COALESCE(p_secret_hash, '')));
  v_email := LOWER(BTRIM(COALESCE(p_email, '')));
  v_req_org := NULLIF(BTRIM(COALESCE(p_requested_organization_id, '')), '');

  IF v_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'INVALID_BUSINESS_INVITE' USING ERRCODE = '22023';
  END IF;
  IF length(v_email) < 5 OR position('@' IN v_email) = 0 THEN
    RAISE EXCEPTION 'INVALID_EMAIL' USING ERRCODE = '22023';
  END IF;

  SELECT LOWER(BTRIM(ps.official_root_owner_email))
  INTO v_root_email
  FROM public.platform_settings ps
  WHERE ps.id = 1;

  IF v_root_email IS NOT NULL AND v_email = v_root_email THEN
    RAISE EXCEPTION 'RESERVED_ROOT_OWNER_EMAIL' USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_inv
  FROM public.business_onboarding_invites b
  WHERE b.code_hash = v_hash
     OR b.token_hash = v_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_BUSINESS_INVITE' USING ERRCODE = 'P0002';
  END IF;
  IF v_inv.status = 'revoked' OR v_inv.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'BUSINESS_INVITE_REVOKED' USING ERRCODE = '42501';
  END IF;
  IF v_inv.expires_at <= NOW() THEN
    RAISE EXCEPTION 'BUSINESS_INVITE_EXPIRED' USING ERRCODE = '42501';
  END IF;
  IF v_inv.used_count >= v_inv.max_uses THEN
    RAISE EXCEPTION 'BUSINESS_INVITE_EXHAUSTED' USING ERRCODE = '42501';
  END IF;
  IF v_inv.intended_email IS NOT NULL AND BTRIM(v_inv.intended_email) <> ''
     AND LOWER(BTRIM(v_inv.intended_email)) <> v_email THEN
    RAISE EXCEPTION 'INVITE_EMAIL_MISMATCH' USING ERRCODE = '42501';
  END IF;
  IF v_inv.target_organization_id IS NOT NULL THEN
    IF v_req_org IS NOT NULL AND v_req_org <> v_inv.target_organization_id THEN
      RAISE EXCEPTION 'ORG_BINDING_MISMATCH' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.organizations o WHERE o.id = v_inv.target_organization_id) THEN
      RAISE EXCEPTION 'ORG_NOT_FOUND' USING ERRCODE = 'P0002';
    END IF;
  END IF;
  IF EXISTS (SELECT 1 FROM public.users u WHERE LOWER(u.email) = v_email) THEN
    RAISE EXCEPTION 'EMAIL_EXISTS' USING ERRCODE = '23505';
  END IF;

  RETURN QUERY SELECT v_inv.id, v_inv.target_organization_id, v_inv.plan_tier, v_inv.seat_limit;
END;
$$;

CREATE OR REPLACE FUNCTION public.onboarding_record_business_invite_redemption(
  p_secret_hash TEXT,
  p_redemption_id TEXT,
  p_organization_id TEXT,
  p_organization_name TEXT,
  p_owner_user_id TEXT,
  p_owner_name TEXT,
  p_owner_email TEXT,
  p_session_hash TEXT DEFAULT NULL,
  p_session_expires_at TIMESTAMPTZ DEFAULT NULL
)
RETURNS TABLE (
  invite_id TEXT,
  used_count INTEGER,
  new_status TEXT
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_hash TEXT;
  v_org_id TEXT;
  v_user_id TEXT;
  v_email TEXT;
  v_inv public.business_onboarding_invites%ROWTYPE;
  v_next_count INTEGER;
  v_next_status TEXT;
BEGIN
  v_hash := LOWER(BTRIM(COALESCE(p_secret_hash, '')));
  v_org_id := NULLIF(BTRIM(COALESCE(p_organization_id, '')), '');
  v_user_id := NULLIF(BTRIM(COALESCE(p_owner_user_id, '')), '');
  v_email := LOWER(BTRIM(COALESCE(p_owner_email, '')));

  IF v_hash !~ '^[0-9a-f]{64}$'
     OR NULLIF(BTRIM(COALESCE(p_redemption_id, '')), '') IS NULL
     OR v_org_id IS NULL
     OR v_user_id IS NULL
     OR length(v_email) < 5 THEN
    RAISE EXCEPTION 'INVALID_REDEMPTION_INPUT' USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_inv
  FROM public.business_onboarding_invites b
  WHERE b.code_hash = v_hash
     OR b.token_hash = v_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_BUSINESS_INVITE' USING ERRCODE = 'P0002';
  END IF;
  IF v_inv.status = 'revoked' OR v_inv.revoked_at IS NOT NULL OR v_inv.expires_at <= NOW() OR v_inv.used_count >= v_inv.max_uses THEN
    RAISE EXCEPTION 'BUSINESS_INVITE_NOT_REDEEMABLE' USING ERRCODE = '42501';
  END IF;
  IF v_inv.target_organization_id IS NOT NULL AND v_inv.target_organization_id <> v_org_id THEN
    RAISE EXCEPTION 'ORG_BINDING_MISMATCH' USING ERRCODE = '42501';
  END IF;
  IF v_inv.intended_email IS NOT NULL AND BTRIM(v_inv.intended_email) <> ''
     AND LOWER(BTRIM(v_inv.intended_email)) <> v_email THEN
    RAISE EXCEPTION 'INVITE_EMAIL_MISMATCH' USING ERRCODE = '42501';
  END IF;

  -- Strictly require non-root work:owner record
  IF NOT EXISTS (
    SELECT 1
    FROM public.users u
    WHERE u.id = v_user_id
      AND u.organization_id = v_org_id
      AND LOWER(u.email) = v_email
      AND u.role = 'work:owner'
      AND u.is_root_super_admin = FALSE
  ) THEN
    RAISE EXCEPTION 'INVALID_INVITED_OWNER_RECORD' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.business_invite_redemptions (
    id, invite_id, organization_id, owner_user_id, redeemed_at
  ) VALUES (
    BTRIM(p_redemption_id), v_inv.id, v_org_id, v_user_id, NOW()
  );

  v_next_count := v_inv.used_count + 1;
  v_next_status := CASE WHEN v_next_count >= v_inv.max_uses THEN 'accepted' ELSE v_inv.status END;

  UPDATE public.business_onboarding_invites b
  SET used_count = v_next_count,
      status = v_next_status,
      redeemed_registrations = COALESCE(b.redeemed_registrations, '[]'::jsonb) || jsonb_build_array(
        jsonb_build_object(
          'organizationId', v_org_id,
          'organizationName', COALESCE(NULLIF(BTRIM(p_organization_name), ''), v_org_id),
          'ownerUserId', v_user_id,
          'ownerName', COALESCE(NULLIF(BTRIM(p_owner_name), ''), v_email),
          'ownerEmail', v_email,
          'redeemedAt', NOW()
        )
      )
  WHERE b.id = v_inv.id;

  IF p_session_hash IS NOT NULL AND p_session_expires_at IS NOT NULL THEN
    PERFORM public._auth_insert_session_internal(
      p_session_hash,
      v_user_id,
      v_org_id,
      'work',
      'work:owner',
      FALSE,
      p_session_expires_at,
      p_session_expires_at
    );
  END IF;

  PERFORM public._audit_append_internal(
    NULL,
    v_org_id,
    'work',
    v_user_id,
    v_email,
    'work:owner',
    'PLATFORM_BUSINESS_INVITE_REDEEMED',
    v_inv.id,
    format('%s (%s) redeemed Business Owner invite into %s (%s)', COALESCE(NULLIF(BTRIM(p_owner_name), ''), v_email), v_email, COALESCE(NULLIF(BTRIM(p_organization_name), ''), v_org_id), v_org_id),
    'business_invite',
    NULL
  );

  RETURN QUERY SELECT v_inv.id, v_next_count, v_next_status;
END;
$$;

-- 7.14 Sanitized public bootstrap config & Platform Owner aggregate seat counts
CREATE OR REPLACE FUNCTION public.public_get_bootstrap_config(
  p_subdomain_or_org_id TEXT DEFAULT NULL
)
RETURNS TABLE (
  setup_required BOOLEAN,
  trial_enabled BOOLEAN,
  default_trial_days INTEGER,
  trial_default_plan_tier TEXT,
  trial_seat_limit INTEGER,
  allow_self_serve_signup BOOLEAN,
  require_email_verification BOOLEAN,
  matched_organization_id TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_clean_slug TEXT;
  v_setup_required BOOLEAN;
  v_matched_org TEXT;
  v_trial_enabled BOOLEAN := TRUE;
  v_trial_days INTEGER := 14;
  v_trial_tier TEXT := 'growth';
  v_trial_seats INTEGER := 25;
  v_allow_signup BOOLEAN := TRUE;
  v_require_verify BOOLEAN := FALSE;
BEGIN
  v_clean_slug := NULLIF(LOWER(BTRIM(COALESCE(p_subdomain_or_org_id, ''))), '');

  SELECT NOT EXISTS (
    SELECT 1 FROM public.users u WHERE u.role = 'platform:platform_admin'
  ) INTO v_setup_required;

  SELECT
    ps.trial_enabled,
    ps.default_trial_days,
    ps.trial_default_plan_tier,
    ps.trial_seat_limit,
    ps.allow_self_serve_signup,
    ps.require_email_verification
  INTO
    v_trial_enabled,
    v_trial_days,
    v_trial_tier,
    v_trial_seats,
    v_allow_signup,
    v_require_verify
  FROM public.platform_settings ps
  WHERE ps.id = 1;

  IF v_clean_slug IS NOT NULL THEN
    SELECT o.id
    INTO v_matched_org
    FROM public.organizations o
    WHERE o.domain = 'work'
      AND (LOWER(COALESCE(o.custom_subdomain, '')) = v_clean_slug OR LOWER(o.id) = v_clean_slug)
    LIMIT 1;
  END IF;

  RETURN QUERY SELECT
    COALESCE(v_setup_required, TRUE),
    COALESCE(v_trial_enabled, TRUE),
    COALESCE(v_trial_days, 14),
    COALESCE(v_trial_tier, 'growth'),
    COALESCE(v_trial_seats, 25),
    COALESCE(v_allow_signup, TRUE),
    COALESCE(v_require_verify, FALSE),
    v_matched_org;
END;
$$;

CREATE OR REPLACE FUNCTION public.platform_get_org_seat_counts()
RETURNS TABLE (
  organization_id TEXT,
  active_user_count BIGINT,
  total_user_count BIGINT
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
    u.organization_id,
    COUNT(*) FILTER (WHERE u.status = 'active')::BIGINT AS active_user_count,
    COUNT(*)::BIGINT AS total_user_count
  FROM public.users u
  GROUP BY u.organization_id;
END;
$$;

-- ============================================================================
-- 8. Webhook-Only SECURITY DEFINER RPCs (focus_webhook_runtime ONLY)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.billing_claim_webhook_event(
  p_event_record_id TEXT,
  p_provider TEXT,
  p_external_event_id TEXT,
  p_event_type TEXT,
  p_organization_id TEXT,
  p_payload_sha256 TEXT
)
RETURNS TABLE (
  claimed BOOLEAN,
  duplicate BOOLEAN,
  organization_id TEXT,
  subscription_id TEXT
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_provider TEXT;
  v_ext_id TEXT;
  v_org_id TEXT;
  v_sub_id TEXT;
  v_hash TEXT;
  v_inserted TEXT;
BEGIN
  v_provider := LOWER(BTRIM(COALESCE(p_provider, '')));
  v_ext_id := NULLIF(BTRIM(COALESCE(p_external_event_id, '')), '');
  v_org_id := NULLIF(BTRIM(COALESCE(p_organization_id, '')), '');
  v_hash := LOWER(BTRIM(COALESCE(p_payload_sha256, '')));

  IF v_provider NOT IN ('stripe', 'paddle', 'tranzila')
     OR NULLIF(BTRIM(COALESCE(p_event_record_id, '')), '') IS NULL
     OR v_ext_id IS NULL
     OR NULLIF(BTRIM(COALESCE(p_event_type, '')), '') IS NULL
     OR v_org_id IS NULL
     OR v_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'INVALID_WEBHOOK_EVENT_INPUT' USING ERRCODE = '22023';
  END IF;

  SELECT s.id
  INTO v_sub_id
  FROM public.organizations o
  JOIN public.subscriptions s ON s.organization_id = o.id
  WHERE o.id = v_org_id
  LIMIT 1;

  IF v_sub_id IS NULL THEN
    RAISE EXCEPTION 'WEBHOOK_ORG_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.payment_webhook_events (
    id, provider, external_event_id, event_type, organization_id, payload_sha256, processed_at
  ) VALUES (
    BTRIM(p_event_record_id), v_provider, v_ext_id, BTRIM(p_event_type), v_org_id, v_hash, NOW()
  )
  ON CONFLICT (provider, external_event_id) DO NOTHING
  RETURNING id INTO v_inserted;

  IF v_inserted IS NULL THEN
    RETURN QUERY SELECT FALSE, TRUE, v_org_id, v_sub_id;
  ELSE
    RETURN QUERY SELECT TRUE, FALSE, v_org_id, v_sub_id;
  END IF;
END;
$$;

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
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_provider TEXT;
  v_org public.organizations%ROWTYPE;
  v_sub public.subscriptions%ROWTYPE;
  v_now TIMESTAMPTZ;
  v_next_end TIMESTAMPTZ;
  v_amt NUMERIC(12, 2);
  v_retries INTEGER;
  v_revoked INTEGER := 0;
  v_audit_action TEXT;
  v_audit_summary TEXT;
BEGIN
  v_provider := LOWER(BTRIM(COALESCE(p_provider, '')));
  v_now := COALESCE(p_occurred_at, NOW());

  IF v_provider NOT IN ('stripe', 'paddle', 'tranzila') THEN
    RAISE EXCEPTION 'INVALID_WEBHOOK_PROVIDER' USING ERRCODE = '22023';
  END IF;

  -- Confirm this external event was already claimed inside payment_webhook_events
  IF NOT EXISTS (
    SELECT 1
    FROM public.payment_webhook_events w
    WHERE w.provider = v_provider
      AND w.external_event_id = p_external_event_id
      AND w.organization_id = p_organization_id
  ) THEN
    RAISE EXCEPTION 'UNCLAIMED_WEBHOOK_EVENT' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_org FROM public.organizations WHERE id = p_organization_id FOR UPDATE;
  SELECT * INTO v_sub FROM public.subscriptions WHERE organization_id = p_organization_id FOR UPDATE;
  IF v_org.id IS NULL OR v_sub.id IS NULL THEN
    RAISE EXCEPTION 'WEBHOOK_ORG_OR_SUB_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  v_amt := CASE WHEN COALESCE(p_amount_usd, 0) > 0 THEN ROUND(p_amount_usd, 2) ELSE v_sub.monthly_price_usd END;

  IF p_event_type IN ('payment.succeeded', 'invoice.paid', 'subscription.renewed') THEN
    v_next_end := CASE
      WHEN v_sub.billing_cycle = 'annual' THEN v_now + INTERVAL '365 days'
      WHEN v_sub.billing_cycle = 'quarterly' THEN v_now + INTERVAL '90 days'
      ELSE v_now + INTERVAL '30 days'
    END;

    IF p_provider_transaction_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.subscription_payments sp
      WHERE sp.provider = v_provider AND sp.provider_transaction_id = p_provider_transaction_id
    ) THEN
      INSERT INTO public.subscription_payments (
        id, subscription_id, organization_id, amount_usd, currency, status,
        payment_method, method, provider, provider_transaction_id, invoice_number,
        receipt_url, notes, billing_period_start, billing_period_end, due_date, paid_at,
        recorded_by_id, recorded_by_name, created_at
      ) VALUES (
        COALESCE(NULLIF(BTRIM(p_payment_id), ''), 'pay-' || encode(public.gen_random_bytes(8), 'hex')),
        v_sub.id, v_org.id, v_amt, COALESCE(NULLIF(BTRIM(p_currency), ''), 'USD'), 'paid',
        'card', 'card', v_provider, p_provider_transaction_id, p_invoice_number,
        p_receipt_url, format('Verified %s webhook (%s)', v_provider, p_external_event_id),
        v_now, v_next_end, v_now, v_now,
        'system-webhook', upper(v_provider) || ' Verified Webhook', v_now
      );
    END IF;

    UPDATE public.subscriptions
    SET status = 'active',
        is_trial = FALSE,
        payment_status = 'paid',
        outstanding_balance_usd = 0,
        access_blocked = FALSE,
        failed_payment_retries = 0,
        next_payment_retry_at = NULL,
        grace_period_ends_at = NULL,
        last_payment_date = v_now,
        end_date = v_next_end,
        next_billing_date = v_next_end,
        payment_provider = v_provider,
        provider_customer_id = COALESCE(p_provider_customer_id, provider_customer_id),
        provider_subscription_id = COALESCE(p_provider_subscription_id, provider_subscription_id),
        updated_at = v_now
    WHERE id = v_sub.id;

    UPDATE public.organizations
    SET subscription_status = 'active',
        access_blocked = FALSE,
        updated_at = v_now
    WHERE id = v_org.id;

    v_audit_action := 'BILLING_WEBHOOK_PAYMENT_SUCCEEDED';
    v_audit_summary := format('Verified %s payment $%s for %s', v_provider, v_amt, v_org.name);

    SELECT status, payment_status INTO v_sub.status, v_sub.payment_status FROM public.subscriptions WHERE id = v_sub.id;

  ELSIF p_event_type IN ('payment.failed', 'subscription.past_due') THEN
    v_retries := COALESCE(v_sub.failed_payment_retries, 0) + 1;

    IF p_provider_transaction_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.subscription_payments sp
      WHERE sp.provider = v_provider AND sp.provider_transaction_id = p_provider_transaction_id
    ) THEN
      INSERT INTO public.subscription_payments (
        id, subscription_id, organization_id, amount_usd, currency, status,
        payment_method, method, provider, provider_transaction_id, invoice_number,
        notes, billing_period_start, billing_period_end, due_date,
        recorded_by_id, recorded_by_name, created_at
      ) VALUES (
        COALESCE(NULLIF(BTRIM(p_payment_id), ''), 'pay-' || encode(public.gen_random_bytes(8), 'hex')),
        v_sub.id, v_org.id, v_amt, COALESCE(NULLIF(BTRIM(p_currency), ''), 'USD'), 'failed',
        'card', 'card', v_provider, p_provider_transaction_id, p_invoice_number,
        COALESCE(p_failure_reason, format('Verified %s payment failure', v_provider)),
        v_sub.start_date, v_sub.end_date, v_now,
        'system-webhook', upper(v_provider) || ' Verified Webhook', v_now
      );
    END IF;

    UPDATE public.subscriptions
    SET failed_payment_retries = v_retries,
        payment_status = 'failed',
        outstanding_balance_usd = GREATEST(outstanding_balance_usd, v_amt),
        payment_provider = v_provider,
        status = CASE WHEN v_retries > 3 AND block_when_unpaid THEN 'suspended' ELSE status END,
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
    END IF;

    v_audit_action := 'BILLING_WEBHOOK_PAYMENT_FAILED';
    v_audit_summary := format('Verified %s payment failure #%s for %s ($%s)', v_provider, v_retries, v_org.name, v_amt);

    SELECT status, payment_status INTO v_sub.status, v_sub.payment_status FROM public.subscriptions WHERE id = v_sub.id;

  ELSIF p_event_type = 'subscription.cancelled' THEN
    UPDATE public.subscriptions
    SET status = 'cancelled',
        auto_renew = FALSE,
        access_blocked = TRUE,
        cancellation_reason = COALESCE(p_failure_reason, format('Cancelled via %s billing webhook.', v_provider)),
        updated_at = v_now
    WHERE id = v_sub.id;

    UPDATE public.organizations
    SET subscription_status = 'cancelled',
        access_blocked = TRUE,
        updated_at = v_now
    WHERE id = v_org.id;

    UPDATE public.user_sessions
    SET revoked_at = v_now,
        revocation_reason = 'webhook_subscription_cancelled'
    WHERE organization_id = v_org.id
      AND revoked_at IS NULL;
    GET DIAGNOSTICS v_revoked = ROW_COUNT;

    v_audit_action := 'BILLING_WEBHOOK_SUBSCRIPTION_CANCELLED';
    v_audit_summary := format('Subscription cancelled via %s webhook for %s', v_provider, v_org.name);

    SELECT status, payment_status INTO v_sub.status, v_sub.payment_status FROM public.subscriptions WHERE id = v_sub.id;

  ELSIF p_event_type = 'refund.issued' THEN
    IF p_provider_transaction_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.subscription_payments sp
      WHERE sp.provider = v_provider AND sp.provider_transaction_id = p_provider_transaction_id
    ) THEN
      INSERT INTO public.subscription_payments (
        id, subscription_id, organization_id, amount_usd, currency, status,
        payment_method, method, provider, provider_transaction_id, invoice_number,
        notes, billing_period_start, billing_period_end, due_date, paid_at,
        recorded_by_id, recorded_by_name, created_at
      ) VALUES (
        COALESCE(NULLIF(BTRIM(p_payment_id), ''), 'pay-' || encode(public.gen_random_bytes(8), 'hex')),
        v_sub.id, v_org.id, v_amt, COALESCE(NULLIF(BTRIM(p_currency), ''), 'USD'), 'refunded',
        'card', 'card', v_provider, p_provider_transaction_id, p_invoice_number,
        format('Verified %s refund (%s)', v_provider, p_external_event_id),
        v_sub.start_date, v_sub.end_date, v_now, v_now,
        'system-webhook', upper(v_provider) || ' Verified Webhook', v_now
      );
    END IF;

    v_audit_action := 'BILLING_WEBHOOK_REFUND_ISSUED';
    v_audit_summary := format('Verified %s refund $%s for %s', v_provider, v_amt, v_org.name);

  ELSE
    RAISE EXCEPTION 'UNSUPPORTED_WEBHOOK_EVENT_TYPE: %', p_event_type USING ERRCODE = '22023';
  END IF;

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
    jsonb_build_object('provider', v_provider, 'externalEventId', p_external_event_id)
  );

  RETURN QUERY SELECT TRUE, v_sub.status, v_sub.payment_status, v_revoked;
END;
$$;

-- ============================================================================
-- 9. Function Ownership & Explicit Least-Privilege Grants
-- ============================================================================

-- Assign ownership of all SECURITY DEFINER & trigger functions cleanly to `focus_definer`
ALTER FUNCTION public._app_verified_claim() OWNER TO focus_definer;
ALTER FUNCTION public.app_current_org_id() OWNER TO focus_definer;
ALTER FUNCTION public.app_current_user_id() OWNER TO focus_definer;
ALTER FUNCTION public.app_current_role() OWNER TO focus_definer;
ALTER FUNCTION public.app_is_platform_owner() OWNER TO focus_definer;
ALTER FUNCTION public._audit_append_internal(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB) OWNER TO focus_definer;
ALTER FUNCTION public.audit_append_authenticated_event(TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.audit_verify_chain() OWNER TO focus_definer;
ALTER FUNCTION public.platform_list_audit_logs(INTEGER, INTEGER, BOOLEAN) OWNER TO focus_definer;
ALTER FUNCTION public._auth_insert_session_internal(TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, TIMESTAMPTZ, TIMESTAMPTZ) OWNER TO focus_definer;
ALTER FUNCTION public.auth_set_login_mint_key(BYTEA, BOOLEAN) OWNER TO focus_definer;
ALTER FUNCTION public.auth_rotate_context_key(BOOLEAN) OWNER TO focus_definer;
ALTER FUNCTION public.auth_prune_stale_tx_context_claims() OWNER TO focus_definer;
ALTER FUNCTION public.auth_init_session_context(TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.auth_begin_login_verification(TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.auth_create_login_session(TEXT, TEXT, TEXT, TEXT, BOOLEAN, TIMESTAMPTZ, TIMESTAMPTZ, BIGINT, TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.auth_revoke_session(TEXT, TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.auth_revoke_own_sessions(TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.auth_issue_password_reset(TEXT, TEXT, TEXT, TIMESTAMPTZ, INTEGER) OWNER TO focus_definer;
ALTER FUNCTION public.auth_verify_and_consume_password_reset(TEXT, TEXT, TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.auth_issue_email_verification(TEXT, TEXT, TEXT, TIMESTAMPTZ) OWNER TO focus_definer;
ALTER FUNCTION public.auth_verify_and_consume_email_verification(TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.auth_resolve_invitation_by_hash(TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.auth_resolve_org_access_code_by_hash(TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.auth_resolve_business_invite_by_hash(TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.onboarding_claim_business_invite(TEXT, TEXT, TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.onboarding_record_business_invite_redemption(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ) OWNER TO focus_definer;
ALTER FUNCTION public.public_get_bootstrap_config(TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.platform_get_org_seat_counts() OWNER TO focus_definer;
ALTER FUNCTION public.billing_claim_webhook_event(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) OWNER TO focus_definer;
ALTER FUNCTION public.billing_apply_verified_webhook_outcome(TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ) OWNER TO focus_definer;

-- Lock down schema public CREATE for focus_definer immediately after ownership transfer
REVOKE CREATE ON SCHEMA public FROM focus_definer;

-- Revoke PUBLIC & grant explicit EXECUTE strictly per role
DO $$
DECLARE
  fn_sig TEXT;
BEGIN
  -- Internal-only functions: zero EXECUTE grants to any runtime role or PUBLIC
  FOREACH fn_sig IN ARRAY ARRAY[
    'public._app_verified_claim()',
    'public._audit_append_internal(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB)',
    'public._auth_insert_session_internal(TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, TIMESTAMPTZ, TIMESTAMPTZ)',
    'public.prevent_non_definer_audit_insert()'
  ]
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, focus_app_runtime, focus_webhook_runtime', fn_sig);
  END LOOP;

  -- Admin/migrator-only maintenance & key-management functions
  FOREACH fn_sig IN ARRAY ARRAY[
    'public.auth_set_login_mint_key(BYTEA, BOOLEAN)',
    'public.auth_rotate_context_key(BOOLEAN)',
    'public.auth_prune_stale_tx_context_claims()'
  ]
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, focus_app_runtime, focus_webhook_runtime', fn_sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO focus_migrator', fn_sig);
  END LOOP;

  -- Application-runtime functions (strictly excluded from focus_webhook_runtime)
  FOREACH fn_sig IN ARRAY ARRAY[
    'public.app_current_org_id()',
    'public.app_current_user_id()',
    'public.app_current_role()',
    'public.app_is_platform_owner()',
    'public.audit_append_authenticated_event(TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, TEXT)',
    'public.audit_verify_chain()',
    'public.platform_list_audit_logs(INTEGER, INTEGER, BOOLEAN)',
    'public.auth_init_session_context(TEXT)',
    'public.auth_begin_login_verification(TEXT)',
    'public.auth_create_login_session(TEXT, TEXT, TEXT, TEXT, BOOLEAN, TIMESTAMPTZ, TIMESTAMPTZ, BIGINT, TEXT)',
    'public.auth_revoke_session(TEXT, TEXT)',
    'public.auth_revoke_own_sessions(TEXT)',
    'public.auth_issue_password_reset(TEXT, TEXT, TEXT, TIMESTAMPTZ, INTEGER)',
    'public.auth_verify_and_consume_password_reset(TEXT, TEXT, TEXT)',
    'public.auth_issue_email_verification(TEXT, TEXT, TEXT, TIMESTAMPTZ)',
    'public.auth_verify_and_consume_email_verification(TEXT)',
    'public.auth_resolve_invitation_by_hash(TEXT)',
    'public.auth_resolve_org_access_code_by_hash(TEXT)',
    'public.auth_resolve_business_invite_by_hash(TEXT)',
    'public.onboarding_claim_business_invite(TEXT, TEXT, TEXT)',
    'public.onboarding_record_business_invite_redemption(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ)',
    'public.public_get_bootstrap_config(TEXT)',
    'public.platform_get_org_seat_counts()'
  ]
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, focus_webhook_runtime', fn_sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO focus_app_runtime', fn_sig);
  END LOOP;

  -- Webhook-runtime functions ONLY (strictly excluded from focus_app_runtime & PUBLIC)
  FOREACH fn_sig IN ARRAY ARRAY[
    'public.billing_claim_webhook_event(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT)',
    'public.billing_apply_verified_webhook_outcome(TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ)'
  ]
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, focus_app_runtime', fn_sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO focus_webhook_runtime', fn_sig);
  END LOOP;
END $$;

-- ============================================================================
-- 10. Least-Privilege Table & Sequence Grants Across All Roles
-- ============================================================================
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, focus_app_runtime, focus_webhook_runtime, focus_definer;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, focus_app_runtime, focus_webhook_runtime, focus_definer;

-- focus_app_runtime: operational & commercial tables ONLY (RLS strictly enforced)
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.platform_settings,
  public.platform_plans,
  public.organizations,
  public.users,
  public.subscriptions,
  public.subscription_payments,
  public.subscription_contracts,
  public.subscription_history,
  public.business_onboarding_invites,
  public.business_invite_redemptions,
  public.org_access_codes,
  public.org_access_code_redemptions,
  public.structures,
  public.focus_sessions,
  public.focus_events,
  public.rewards,
  public.reward_categories,
  public.redemptions,
  public.coin_transactions,
  public.tasks,
  public.goals,
  public.challenges,
  public.notifications,
  public.gps_attendance_logs,
  public.invitations,
  public.temporary_entitlement_grants,
  public.additional_seat_purchases,
  public.entitlement_violations,
  public.department_budget_allocations,
  public.enterprise_sla_configs,
  public.approval_workflow_configs,
  public.bonus_settings,
  public.bonus_budgets,
  public.bonus_budget_allocations,
  public.performance_goals,
  public.goal_revisions,
  public.goal_measurements,
  public.bonus_cycles,
  public.bonus_recommendations,
  public.bonus_approvals,
  public.bonus_distributions,
  public.bonus_audit_events,
  public.class_timetables,
  public.live_lesson_sessions,
  public.school_gps_events
TO focus_app_runtime;

-- focus_app_runtime has SELECT-only on audit_logs (via Option A RLS); ZERO grants on audit_logs_sequence_no_seq,
-- auth secrets (user_sessions, password_resets, email_verifications), webhook events, private context tables, or migrations.
GRANT SELECT ON TABLE public.audit_logs TO focus_app_runtime;

-- focus_webhook_runtime holds ZERO direct table or sequence privileges (operates solely via webhook SECURITY DEFINER RPCs)

-- focus_definer holds strictly minimal per-table privileges for its SECURITY DEFINER RPCs
GRANT SELECT ON TABLE
  public.audit_action_catalog,
  public.platform_settings,
  public.invitations,
  public.org_access_codes
TO focus_definer;

GRANT SELECT, INSERT, DELETE ON TABLE
  public._db_tx_context_claims,
  public._db_login_challenges
TO focus_definer;

GRANT SELECT, INSERT, UPDATE ON TABLE
  public._db_context_keys,
  public.users,
  public.user_sessions,
  public.password_resets,
  public.email_verifications,
  public.organizations,
  public.subscriptions
TO focus_definer;

GRANT SELECT, UPDATE ON TABLE
  public.audit_chain_head,
  public.business_onboarding_invites
TO focus_definer;

GRANT SELECT, INSERT ON TABLE
  public.audit_logs,
  public.payment_webhook_events,
  public.business_invite_redemptions,
  public.subscription_payments
TO focus_definer;

GRANT INSERT ON TABLE
  public.notifications
TO focus_definer;

-- focus_migrator retains full schema ownership privileges
GRANT ALL ON ALL TABLES IN SCHEMA public TO focus_migrator;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO focus_migrator;

-- ============================================================================
-- 11. Migration Record & Fail-Closed Post-Migration Sanity Verification
-- ============================================================================
INSERT INTO public.schema_migrations (version, name)
VALUES (7, '007_security_roles_preauth_and_privacy')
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
