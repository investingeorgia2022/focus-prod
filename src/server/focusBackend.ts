import crypto from 'node:crypto';
import {
  buildTotpUri,
  decryptOpaqueSecret,
  encryptOpaqueSecret,
  generateId,
  generateMfaBackupCodes,
  generateNumericCode,
  generateOpaqueToken,
  generateReadableAccessCode,
  generateTotpSecret,
  hashOpaqueSecret,
  hashPassword,
  isDevPreviewAuthEnabled,
  normalizeAccessCode,
  signAuthToken,
  validatePasswordStrength,
  verifyOpaqueSecret,
  verifyPassword,
  verifyTotpCode,
} from './authCrypto.ts';
import {
  getEmailServiceStatus,
  sendTransactionalEmail,
  type EmailDeliveryResult,
  type TransactionalEmailType,
} from './emailService.ts';
import {
  ALL_ENTITLEMENT_FEATURES,
  buildFeatureEntitlementAuditBundle,
  computeCanonicalPlanPricing,
  ensureEntitlementCollections,
  evaluateOrganizationEntitlements,
  getConfirmedAdditionalSeats,
  getEffectivePlanMatrixList,
  getEffectivePlanMatrixMap,
  normalizeOfficialPlan,
  OFFICIAL_PLAN_MATRIX,
  PLAN_RANK,
  recordEntitlementViolationInDb,
  revalidateOrganizationEntitlementsInDb,
} from './entitlementEngine.ts';
import {
  computeNextRetryIso,
  getPaymentGatewayStatus,
  isPaymentGatewayStrictMode,
  PAYMENT_RETRY_SCHEDULE_DAYS,
  type VerifiedWebhookEvent,
} from './paymentGateway.ts';
import { inspectPostgresMigrationReadiness } from './pgMigrationReadiness.ts';
import type { PersistentStateStore } from './persistentStore.ts';
import {
  createDefaultSchoolGeofenceConfig,
  createInitialFocusDatabase,
} from './seedData.ts';
import {
  ALL_BUSINESS_ADMIN_PERMISSIONS,
  ALL_GRANULAR_PERMISSIONS,
  DEFAULT_BUSINESS_ADMIN_PERMISSIONS,
  DEFAULT_ENTERPRISE_BENEFIT_CATEGORIES,
  OWNER_APPROVAL_REQUIRED_CATEGORIES,
  PERMISSION_TEMPLATES,
  ROLE_DEFAULT_GRANULAR_PERMISSIONS,
  type AdditionalSeatPurchaseRecord,
  type AdminPermissionKey,
  type AdvancedAnalyticsPayload,
  type AgeGroupTier,
  type AnalyticsDateRangePreset,
  type AnalyticsFilterParams,
  type AnalyticsInsight,
  type AppRole,
  type ApprovalWorkflowConfigRecord,
  type AuditLogRecord,
  type BenefitFundingType,
  type BenefitsAnalyticsSummary,
  type BusinessOnboardingInviteRecord,
  type BusinessOnboardingInviteSummary,
  type BusinessPlanOption,
  type BusinessSubscriptionBundle,
  type ChallengeRecord,
  type ClassTimetableRecord,
  type CoinLedgerRecord,
  type DayOfWeekIndex,
  type DepartmentBudgetAllocationRecord,
  type EffectivePermissionResolution,
  type EnrichedSubscriptionItem,
  type EnterpriseSlaConfigRecord,
  type EntitlementFeatureKey,
  type FeatureEntitlementAuditBundle,
  type FocusDatabaseSchema,
  type FocusEventRecord,
  type FocusInterruptionReason,
  type FocusInterruptionRecord,
  type FocusSessionMode,
  type FocusSessionRecord,
  type GlobalFinancialDashboardPayload,
  type GoalRecord,
  type GranularPermissionKey,
  type InvitationRecord,
  type LessonAttendanceEntry,
  type LiveLessonSessionRecord,
  type ManagerDelegationFlags,
  type NotificationRecord,
  type OfficialPlanCode,
  type OrgAccessCodeRecord,
  type OrgAccessCodeSummary,
  type OrgAnalyticsSummary,
  type OrganizationEntitlementSnapshot,
  type OrganizationFeaturesConfig,
  type OrganizationInterruptionPolicy,
  type OrganizationRecord,
  type OrganizationRewardBudgetConfig,
  type PersonalAnalyticsSummary,
  type PlatformBusinessOwnerItem,
  type PlatformOrganizationCommercialSummary,
  type PlatformPlanConfigRecord,
  type PlatformSettingsRecord,
  type RedemptionRecord,
  type RedemptionStatus,
  type RevenueByPlanItem,
  type RevenuePerOrganizationItem,
  type RewardCategoryRecord,
  type RewardStoreItemRecord,
  type SchoolGeofenceConfig,
  type SchoolGpsEventRecord,
  type SchoolGpsEventType,
  type SchoolMonitoringReportBundle,
  type ServerSessionRecord,
  type StructureUnitRecord,
  type StudentSchoolScheduleContext,
  type SubscriptionBillingCycle,
  type SubscriptionContractRecord,
  type SubscriptionDashboardBundle,
  type SubscriptionHistoryAction,
  type SubscriptionHistoryRecord,
  type SubscriptionPaymentRecord,
  type SubscriptionPaymentStatus,
  type SubscriptionPlanTier,
  type SubscriptionReportMetrics,
  type SubscriptionStatus,
  type SupportedCurrency,
  type TaskPriority,
  type TaskRecord,
  type TaskScope,
  type TaskStatus,
  type TemporaryEntitlementGrantRecord,
  type TenantSubscriptionRecord,
  type TimetableOverrideRecord,
  type TimetableSlotRecord,
  type TimetableSlotType,
  type UserAccountRecord,
  type UserCustomPermissions,
  type UserPreferencesRecord,
  type WorkScheduleConfig,
} from './types.ts';

export const OFFICIAL_ROOT_PLATFORM_OWNER_EMAIL = 'noamiosefi@gmail.com';
export const OFFICIAL_ROOT_PLATFORM_OWNER_NAME = 'Noam Iosefi';
export const OFFICIAL_ROOT_PLATFORM_OWNER_IDENTIFICATION_CODE = 'ioni2010';

export function getOfficialRootOwnerEmail(): string {
  return (
    process.env.ROOT_PLATFORM_OWNER_EMAIL ||
    process.env.ROOT_SUPER_ADMIN_EMAIL ||
    OFFICIAL_ROOT_PLATFORM_OWNER_EMAIL
  )
    .trim()
    .toLowerCase();
}

function isReservedRootOwnerEmail(email: string): boolean {
  const clean = email.trim().toLowerCase();
  return clean === OFFICIAL_ROOT_PLATFORM_OWNER_EMAIL || clean === getOfficialRootOwnerEmail();
}

export function isVerifiedOfficialRootPlatformOwner(
  user: Pick<UserAccountRecord, 'email' | 'role' | 'isRootSuperAdmin' | 'emailVerified'>
): boolean {
  return (
    user.role === 'platform:platform_admin' &&
    user.isRootSuperAdmin === true &&
    user.emailVerified === true &&
    user.email.trim().toLowerCase() === OFFICIAL_ROOT_PLATFORM_OWNER_EMAIL
  );
}

const VALID_APP_ROLES = new Set<AppRole>([
  'school:student',
  'school:teacher',
  'school:branch_admin',
  'school:admin',
  'work:employee',
  'work:customer',
  'work:manager',
  'work:branch_admin',
  'work:owner',
  'work:admin',
  'platform:platform_admin',
]);

const STANDARD_SESSION_TTL_SECONDS = 60 * 60 * 8; // 8 hours when Remember Me is disabled
export const REMEMBER_ME_SLIDING_TTL_SECONDS = 60 * 60 * 24 * 14; // 14-day sliding window when Remember Me is enabled
export const REMEMBER_ME_MAX_ABSOLUTE_TTL_SECONDS = 60 * 60 * 24 * 30; // 30-day hard cap
export const ROOT_REMEMBER_ME_SLIDING_TTL_SECONDS = 60 * 60 * 24 * 7; // Stricter 7-day sliding window for Root Platform Owner
export const ROOT_REMEMBER_ME_MAX_ABSOLUTE_TTL_SECONDS = 60 * 60 * 24 * 14; // Stricter 14-day hard cap for Root Platform Owner
const SESSION_RENEWAL_MIN_INTERVAL_MS = 60 * 60 * 1000; // Refresh sliding expiry at most once per hour
const ONLINE_ACTIVITY_WINDOW_MS = 15 * 60 * 1000; // Active session heartbeat window for real-time online employee count
const SESSION_TOUCH_PERSIST_INTERVAL_MS = 60 * 1000; // Throttle disk lastSeenAt persistence to 1/min per session
const INVITATION_TTL_MS = 72 * 60 * 60 * 1000;
const PASSWORD_RESET_TTL_MS = 15 * 60 * 1000;
const PASSWORD_RESET_MAX_ATTEMPTS = 5;
const LOGIN_MAX_FAILURES = 5;
const LOGIN_FAILURE_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_LOCKOUT_MS = 15 * 60 * 1000;
const RESET_REQUEST_LIMIT_PER_HOUR = 5;

function sanitizeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const formulaPrefix = /^[\s\uFEFF\xA0]*[=+\-@\t\r]/;
  const neutralized = formulaPrefix.test(raw) ? `'${raw}` : raw;
  const escaped = neutralized.replace(/"/g, '""');
  return `"${escaped}"`;
}

function sanitizeExportFilenameSlug(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').slice(0, 64);
  return cleaned || 'organization';
}

const BUSINESS_PLAN_CATALOG: BusinessPlanOption[] = (['starter', 'growth', 'enterprise'] as const).map(
  (tier) => {
    const def = OFFICIAL_PLAN_MATRIX[tier];
    return {
      id: def.tier,
      tier: def.tier,
      name: def.name,
      monthlyPriceUsd: def.monthlyPriceUsd,
      annualPriceUsd: def.annualPriceUsd ?? Math.round(def.monthlyPriceUsd * 12 * 0.9),
      includedSeats: def.includedSeats,
      maxTeams: def.maxTeams,
      allowsAdditionalSeats: def.allowsAdditionalSeats,
      perExtraSeatUsd: def.perExtraSeatUsd,
      features: [...def.features],
      highlights: [...def.highlights],
    };
  }
);

const RESERVED_SUBDOMAIN_SLUGS = new Set([
  'app',
  'www',
  'api',
  'admin',
  'super-admin',
  'superadmin',
  'platform',
  'auth',
  'login',
  'signup',
  'static',
  'cdn',
  'assets',
  'mail',
  'support',
]);

const DEFAULT_PLATFORM_PLANS: PlatformPlanConfigRecord[] = (['starter', 'growth', 'enterprise'] as const).map(
  (tier) => {
    const def = OFFICIAL_PLAN_MATRIX[tier];
    return {
      tier: def.tier,
      name: def.name,
      monthlyPriceUsd: def.monthlyPriceUsd,
      annualPriceUsd: def.annualPriceUsd,
      includedSeats: def.includedSeats,
      maxTeams: def.maxTeams,
      allowsAdditionalSeats: def.allowsAdditionalSeats,
      perExtraSeatUsd: def.perExtraSeatUsd,
      features: [...def.features],
      active: true,
      highlights: [...def.highlights],
    };
  }
);

function getEffectivePlanCatalog(db?: FocusDatabaseSchema): BusinessPlanOption[] {
  return getEffectivePlanMatrixList(db)
    .filter((p) => p.active !== false)
    .map((p) => ({
      id: p.tier,
      tier: p.tier,
      name: p.name,
      monthlyPriceUsd: p.monthlyPriceUsd,
      annualPriceUsd: p.annualPriceUsd ?? Math.round(p.monthlyPriceUsd * 12 * 0.9),
      includedSeats: p.includedSeats,
      maxTeams: p.maxTeams,
      allowsAdditionalSeats: p.allowsAdditionalSeats,
      perExtraSeatUsd: p.perExtraSeatUsd,
      features: [...p.features],
      highlights: [...p.highlights],
    }));
}

function computeBusinessPlanPriceUsd(
  planTier: SubscriptionPlanTier,
  seatLimit: number,
  _fallbackPriceUsd = 449,
  db?: FocusDatabaseSchema
): { planName: string; monthlyPriceUsd: number } {
  const priced = computeCanonicalPlanPricing(planTier, seatLimit, 'monthly', db);
  return {
    planName: priced.planName,
    monthlyPriceUsd: priced.monthlyPriceUsd,
  };
}

function assertOrgEntitlementInDb(
  db: FocusDatabaseSchema,
  org: OrganizationRecord,
  featureKey: EntitlementFeatureKey,
  actor: Pick<UserAccountRecord, 'id' | 'role'> | null | undefined,
  detectionSource: 'api_guard' | 'seat_guard' | 'team_guard' = 'api_guard',
  customMessage?: string,
  nowMs: number = Date.now()
): OrganizationEntitlementSnapshot {
  const snap = evaluateOrganizationEntitlements(db, org, nowMs);
  if (!snap.featureMap[featureKey]) {
    const isLocked =
      snap.subscriptionStatus === 'suspended' ||
      snap.subscriptionStatus === 'cancelled' ||
      snap.subscriptionStatus === 'expired' ||
      snap.complianceStatus === 'EXPIRED' ||
      Boolean(org.accessBlocked);
    recordEntitlementViolationInDb(db, {
      org,
      affectedFeature: featureKey,
      expectedEntitlement: isLocked
        ? `Active paid subscription (status=${snap.subscriptionStatus})`
        : `Plan entitlement for ${featureKey}`,
      actualAttemptOrDiscrepancy: `Blocked attempt by ${actor?.role ?? 'unknown'} (${actor?.id ?? 'anonymous'}) on ${snap.planName} (${snap.subscriptionStatus})`,
      severity: isLocked ? 'expired' : 'violation',
      detectionSource,
      actor,
    });
    throw new ApiHttpError(
      403,
      isLocked ? 'SUBSCRIPTION_LOCKED' : 'FEATURE_NOT_INCLUDED',
      customMessage ??
        (isLocked
          ? `Your organization subscription is ${snap.subscriptionStatus}; this feature is locked until billing is restored.`
          : `This feature requires a higher VANTA plan than ${snap.planName}.`)
    );
  }
  return snap;
}

function assertSeatLimitWithinPlanInDb(
  db: FocusDatabaseSchema,
  planTier: SubscriptionPlanTier,
  requestedSeatLimit: number,
  org?: OrganizationRecord,
  nowMs: number = Date.now()
): { includedSeats: number; additionalSeats: number; allowsAdditionalSeats: boolean } {
  const matrix = getEffectivePlanMatrixMap(db);
  const officialPlan = normalizeOfficialPlan(planTier);
  const planDef = matrix[officialPlan];
  const tempExtraSeats = org
    ? (db.temporaryEntitlementGrants ?? [])
        .filter(
          (g) =>
            g.organizationId === org.id &&
            g.status === 'active' &&
            Date.parse(g.expiresAt) > nowMs
        )
        .reduce((sum, g) => sum + Math.max(0, Math.round(g.extraSeats ?? 0)), 0)
    : 0;
  const maxWithoutExpansion = planDef.includedSeats + tempExtraSeats;
  if (requestedSeatLimit > maxWithoutExpansion && !planDef.allowsAdditionalSeats) {
    if (org) {
      recordEntitlementViolationInDb(db, {
        org,
        affectedFeature: 'enterprise_seat_expansion',
        expectedEntitlement: `${planDef.name} max ${maxWithoutExpansion} seats`,
        actualAttemptOrDiscrepancy: `Requested seatLimit ${requestedSeatLimit} exceeds ${planDef.name} cap (${maxWithoutExpansion})`,
        severity: 'violation',
        detectionSource: 'seat_guard',
      });
    }
    throw new ApiHttpError(
      403,
      'SEAT_EXPANSION_REQUIRES_ENTERPRISE',
      `${planDef.name} supports up to ${maxWithoutExpansion} employee seats. Upgrade to VANTA Enterprise for 350+ seats and authorized paid seat expansion.`
    );
  }
  const additionalSeats = planDef.allowsAdditionalSeats
    ? Math.max(0, requestedSeatLimit - planDef.includedSeats)
    : 0;
  return {
    includedSeats: planDef.includedSeats,
    additionalSeats,
    allowsAdditionalSeats: planDef.allowsAdditionalSeats,
  };
}

function sanitizeOrgLogoUrl(rawUrl: string | undefined | null): string | undefined {
  const trimmed = (rawUrl ?? '').trim();
  if (!trimmed) return undefined;
  if (trimmed.length > 2_500_000) {
    throw new ApiHttpError(
      400,
      'INVALID_LOGO_URL',
      'Organization logo exceeds maximum size limit (2 MB).'
    );
  }
  if (/^\/[a-zA-Z0-9/_.-]+$/.test(trimmed)) {
    return trimmed;
  }
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  if (/^https:\/\/[^\s<>"{}|\\^`]+$/i.test(trimmed)) {
    return trimmed;
  }
  throw new ApiHttpError(
    400,
    'INVALID_LOGO_URL',
    'Logo URL must use HTTPS, an internal asset path, or a PNG/JPEG/WEBP/GIF data image.'
  );
}

function validateAndNormalizeSubdomain(raw: string | undefined | null): string | undefined {
  const trimmed = (raw ?? '').trim().toLowerCase();
  if (!trimmed) return undefined;
  if (!/^[a-z0-9]([a-z0-9-]{1,30}[a-z0-9])?$/.test(trimmed) || trimmed.includes('--')) {
    throw new ApiHttpError(
      400,
      'INVALID_SUBDOMAIN',
      'Subdomain must be 3-32 lowercase letters, numbers, or single hyphens.'
    );
  }
  if (RESERVED_SUBDOMAIN_SLUGS.has(trimmed)) {
    throw new ApiHttpError(
      400,
      'SUBDOMAIN_RESERVED',
      'This subdomain name is reserved by the platform.'
    );
  }
  return trimmed;
}

function sanitizeAdminPermissions(raw: unknown): AdminPermissionKey[] {
  if (!Array.isArray(raw)) return [];
  const valid = new Set<string>(ALL_BUSINESS_ADMIN_PERMISSIONS);
  const dedup = new Set<AdminPermissionKey>();
  for (const item of raw) {
    if (typeof item === 'string' && valid.has(item)) {
      dedup.add(item as AdminPermissionKey);
    }
  }
  return Array.from(dedup);
}

const VALID_GRANULAR_SET = new Set<string>(ALL_GRANULAR_PERMISSIONS);

function sanitizeGranularPermissions(raw: unknown): GranularPermissionKey[] {
  if (!Array.isArray(raw)) return [];
  const dedup = new Set<GranularPermissionKey>();
  for (const item of raw) {
    if (typeof item === 'string' && VALID_GRANULAR_SET.has(item)) {
      dedup.add(item as GranularPermissionKey);
    }
  }
  return Array.from(dedup);
}

function sanitizeDelegationFlags(raw: unknown): ManagerDelegationFlags | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const clean: ManagerDelegationFlags = {};
  if (typeof obj.canInviteEmployees === 'boolean') clean.canInviteEmployees = obj.canInviteEmployees;
  if (typeof obj.canGenerateEmployeeCodes === 'boolean') clean.canGenerateEmployeeCodes = obj.canGenerateEmployeeCodes;
  if (typeof obj.canPromoteToManager === 'boolean') clean.canPromoteToManager = obj.canPromoteToManager;
  if (typeof obj.canAssignPermissions === 'boolean') clean.canAssignPermissions = obj.canAssignPermissions;
  return Object.keys(clean).length > 0 ? clean : undefined;
}

const LEGACY_TO_GRANULAR_MAP: Record<AdminPermissionKey, readonly GranularPermissionKey[]> = {
  manage_users: ['users:view', 'users:invite', 'users:create', 'users:edit', 'users:suspend', 'users:manage_teams'],
  manage_teams: ['org:manage_teams', 'users:manage_teams'],
  manage_rewards: ['rewards:view', 'rewards:create', 'rewards:edit', 'rewards:delete', 'rewards:manage_inventory', 'rewards:manage_points'],
  manage_redemptions: ['rewards:view', 'rewards:approve_redemptions'],
  manage_settings: ['org:view_settings', 'org:edit_settings'],
  view_analytics: ['analytics:view_personal', 'analytics:view_team', 'analytics:view_org', 'analytics:export_reports'],
  view_audit: ['org:view_audit'],
  manage_tasks: ['focus:view_team_activity', 'focus:manage_team_sessions'],
};

const LEGACY_PRIMARY_GRANULAR: Record<AdminPermissionKey, readonly GranularPermissionKey[]> = {
  manage_users: ['users:invite', 'users:create', 'users:edit', 'users:suspend'],
  manage_teams: ['org:manage_teams'],
  manage_rewards: ['rewards:create', 'rewards:edit', 'rewards:delete', 'rewards:manage_inventory', 'rewards:manage_points'],
  manage_redemptions: ['rewards:approve_redemptions'],
  manage_settings: ['org:edit_settings'],
  view_analytics: ['analytics:view_org', 'analytics:view_team', 'analytics:export_reports'],
  view_audit: ['org:view_audit'],
  manage_tasks: ['focus:manage_team_sessions'],
};

function computeEffectiveUserPermissions(user: UserAccountRecord): EffectivePermissionResolution {
  let inherited: GranularPermissionKey[] = [];
  if (
    user.role === 'platform:platform_admin' ||
    user.role === 'work:owner' ||
    user.role === 'school:admin'
  ) {
    inherited = [...ALL_GRANULAR_PERMISSIONS];
  } else if (user.role === 'work:admin') {
    const inheritedSet = new Set<GranularPermissionKey>(['analytics:view_personal', 'rewards:view']);
    for (const legacyPerm of sanitizeAdminPermissions(user.adminPermissions ?? [])) {
      for (const g of LEGACY_TO_GRANULAR_MAP[legacyPerm]) {
        inheritedSet.add(g);
      }
    }
    inherited = Array.from(inheritedSet);
  } else {
    inherited = [...(ROLE_DEFAULT_GRANULAR_PERMISSIONS[user.role] ?? ['analytics:view_personal'])];
  }

  // Platform admins and Organization Owners retain full platform/org authority
  if (user.role === 'platform:platform_admin' || user.role === 'work:owner') {
    return {
      inherited,
      granted: [],
      restricted: [],
      effective: [...ALL_GRANULAR_PERMISSIONS],
      teamScopedOnly: false,
      delegation: {},
    };
  }

  const granted = sanitizeGranularPermissions(user.customPermissions?.granted);
  const restricted = sanitizeGranularPermissions(user.customPermissions?.restricted);
  const restrictedSet = new Set<GranularPermissionKey>(restricted);
  const effectiveSet = new Set<GranularPermissionKey>(inherited);
  for (const g of granted) effectiveSet.add(g);
  for (const r of restrictedSet) effectiveSet.delete(r);

  return {
    inherited,
    granted,
    restricted,
    effective: Array.from(effectiveSet),
    templateId: user.customPermissions?.templateId,
    teamScopedOnly: Boolean(user.customPermissions?.teamScopedOnly),
    delegation: user.customPermissions?.delegation ?? {},
  };
}

function hasGranularPermission(user: UserAccountRecord, permission: GranularPermissionKey): boolean {
  // Strict Privacy Wall: Platform Owner does NOT inherit customer organization operational permissions
  if (user.role === 'platform:platform_admin') {
    return false;
  }
  if (user.role === 'work:owner' || user.role === 'school:admin') {
    return true;
  }
  return computeEffectiveUserPermissions(user).effective.includes(permission);
}

function getEffectiveOrgAdminPermissions(user: UserAccountRecord): AdminPermissionKey[] {
  if (user.role === 'platform:platform_admin') {
    return [];
  }
  if (user.role === 'work:owner' || user.role === 'school:admin') {
    return [...ALL_BUSINESS_ADMIN_PERMISSIONS];
  }
  if (user.role === 'work:admin') {
    const resolved = computeEffectiveUserPermissions(user).effective;
    return sanitizeAdminPermissions(user.adminPermissions ?? []).filter((perm) =>
      LEGACY_PRIMARY_GRANULAR[perm].some((g) => resolved.includes(g))
    );
  }
  const resolved = computeEffectiveUserPermissions(user).effective;
  return ALL_BUSINESS_ADMIN_PERMISSIONS.filter((perm) =>
    LEGACY_PRIMARY_GRANULAR[perm].some((g) => resolved.includes(g))
  );
}

function hasOrgAdminPermission(user: UserAccountRecord, permission: AdminPermissionKey): boolean {
  // Strict Privacy Wall: Platform Owner does NOT hold customer organization operational permissions
  if (user.role === 'platform:platform_admin') {
    return false;
  }
  if (user.role === 'work:owner' || user.role === 'school:admin') {
    return true;
  }
  const resolved = computeEffectiveUserPermissions(user).effective;
  if (user.role === 'work:admin') {
    const baseAllowed = sanitizeAdminPermissions(user.adminPermissions ?? []).includes(permission);
    if (!baseAllowed) {
      // Allow only if explicitly granted via customPermissions.granted
      const grantedSet = new Set(sanitizeGranularPermissions(user.customPermissions?.granted));
      const restrictedSet = new Set(sanitizeGranularPermissions(user.customPermissions?.restricted));
      return LEGACY_PRIMARY_GRANULAR[permission].some(
        (g) => grantedSet.has(g) && !restrictedSet.has(g)
      );
    }
    return LEGACY_PRIMARY_GRANULAR[permission].some((g) => resolved.includes(g));
  }
  return false;
}

export class ApiHttpError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export interface SanitizedUser {
  id: string;
  email: string;
  displayName: string;
  phoneNumber?: string;
  domain: UserAccountRecord['domain'];
  organizationId: string;
  role: AppRole;
  isRootSuperAdmin?: boolean;
  identificationCode?: string;
  adminPermissions?: AdminPermissionKey[];
  customPermissions?: UserCustomPermissions;
  effectivePermissions: GranularPermissionKey[];
  inheritedPermissions: GranularPermissionKey[];
  structureId?: string;
  status: UserAccountRecord['status'];
  mustSetPassword?: boolean;
  emailVerified?: boolean;
  mfaEnabled?: boolean;
  coinsBalance: number;
  lifetimeCoinsEarned: number;
  streakDays: number;
  todayFocusedMinutes: number;
  weeklyFocusedMinutes: number;
  monthlyFocusedMinutes: number;
  xpPoints: number;
  level: number;
  loyaltyTier?: 'Silver' | 'Gold' | 'Platinum';
  parentalConsentConfirmed?: boolean;
  lastGpsVerification?: UserAccountRecord['lastGpsVerification'];
  preferences: UserPreferencesRecord;
  createdAt: string;
}

export function sanitizeUser(user: UserAccountRecord): SanitizedUser {
  const permRes = computeEffectiveUserPermissions(user);
  const effectivePerms =
    user.role === 'work:owner' || user.role === 'platform:platform_admin' || user.role === 'school:admin'
      ? [...ALL_BUSINESS_ADMIN_PERMISSIONS]
      : user.role === 'work:admin'
      ? getEffectiveOrgAdminPermissions(user)
      : undefined;
  const verifiedOfficialRoot = isVerifiedOfficialRootPlatformOwner(user);
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    phoneNumber: user.phoneNumber,
    domain: user.domain,
    organizationId: user.organizationId,
    role: user.role,
    isRootSuperAdmin: user.isRootSuperAdmin || undefined,
    identificationCode: verifiedOfficialRoot
      ? user.identificationCode === OFFICIAL_ROOT_PLATFORM_OWNER_IDENTIFICATION_CODE
        ? user.identificationCode
        : OFFICIAL_ROOT_PLATFORM_OWNER_IDENTIFICATION_CODE
      : undefined,
    adminPermissions: effectivePerms,
    customPermissions: user.customPermissions,
    effectivePermissions: permRes.effective,
    inheritedPermissions: permRes.inherited,
    structureId: user.structureId,
    status: user.status,
    mustSetPassword: user.mustSetPassword || undefined,
    emailVerified: Boolean(user.emailVerified),
    mfaEnabled: Boolean(user.mfaEnabled),
    coinsBalance: user.coinsBalance,
    lifetimeCoinsEarned: user.lifetimeCoinsEarned,
    streakDays: user.streakDays,
    todayFocusedMinutes: user.todayFocusedMinutes,
    weeklyFocusedMinutes: user.weeklyFocusedMinutes,
    monthlyFocusedMinutes: user.monthlyFocusedMinutes,
    xpPoints: user.xpPoints,
    level: user.level,
    loyaltyTier: user.loyaltyTier,
    parentalConsentConfirmed: user.parentalConsentConfirmed,
    lastGpsVerification: user.lastGpsVerification,
    preferences: user.preferences,
    createdAt: user.createdAt,
  };
}

function computeLoyaltyTier(lifetimeCoins: number): 'Silver' | 'Gold' | 'Platinum' {
  if (lifetimeCoins >= 1200) return 'Platinum';
  if (lifetimeCoins >= 500) return 'Gold';
  return 'Silver';
}

function computeLevel(xpPoints: number): number {
  return Math.max(1, Math.floor(xpPoints / 300) + 1);
}

const DEFAULT_REWARD_CATEGORY_IMAGES: Record<string, string> = {
  'Financial Incentives': '/src/assets/images/benefit_financial_incentive_1796228554208.jpg',
  'Food & Dining': '/src/assets/images/reward_fine_dining_experience_1796230423057.jpg',
  'Time & Flexibility': '/src/assets/images/benefit_time_flexibility_1796228555709.jpg',
  'Wellness & Lifestyle': '/src/assets/images/reward_wellness_spa_fitness_1796230424162.jpg',
  'Technology & Equipment': '/src/assets/images/reward_technology_audio_watch_1796230423666.jpg',
  'Professional Development': '/src/assets/images/benefit_prof_development_1796228556571.jpg',
  'Premium Experiences': '/src/assets/images/benefit_premium_experience_1796228556745.jpg',
  'Recognition & Team Benefits': '/src/assets/images/reward_gift_cards_premium_1796230420414.jpg',
  Products: '/src/assets/images/reward_tech_tablet_workspace_1796230427247.jpg',
  Services: '/src/assets/images/reward_wellness_spa_fitness_1796230424162.jpg',
  Discounts: '/src/assets/images/reward_gift_cards_premium_1796230420414.jpg',
  Vouchers: '/src/assets/images/reward_gift_cards_premium_1796230420414.jpg',
  Hardware: '/src/assets/images/reward_technology_audio_watch_1796230423666.jpg',
  Technology: '/src/assets/images/reward_technology_audio_watch_1796230423666.jpg',
  'Tech Accessories': '/src/assets/images/reward_technology_audio_watch_1796230423666.jpg',
  'Audio & Earbuds': '/src/assets/images/reward_technology_audio_watch_1796230423666.jpg',
  'Cafe & Dining': '/src/assets/images/reward_fine_dining_experience_1796230423057.jpg',
  'Food & Restaurants': '/src/assets/images/reward_fine_dining_experience_1796230423057.jpg',
  'Restaurants & Dining': '/src/assets/images/reward_fine_dining_experience_1796230423057.jpg',
  'Study Perks': '/src/assets/images/benefit_prof_development_1796228556571.jpg',
  'School Privileges': '/src/assets/images/benefit_time_flexibility_1796228555709.jpg',
  'School Events': '/src/assets/images/benefit_premium_experience_1796228556745.jpg',
  'Exclusive School Rewards': '/src/assets/images/benefit_time_flexibility_1796228555709.jpg',
  Workspace: '/src/assets/images/reward_tech_tablet_workspace_1796230427247.jpg',
  Wellness: '/src/assets/images/reward_wellness_spa_fitness_1796230424162.jpg',
  Experiences: '/src/assets/images/benefit_premium_experience_1796228556745.jpg',
  'Experiences & Activities': '/src/assets/images/benefit_premium_experience_1796228556745.jpg',
  'Gift Cards': '/src/assets/images/reward_gift_cards_premium_1796230420414.jpg',
  'Shopping Vouchers': '/src/assets/images/reward_gift_cards_premium_1796230420414.jpg',
  'Cinema & Entertainment': '/src/assets/images/benefit_premium_experience_1796228556745.jpg',
  'Gaming & Digital': '/src/assets/images/reward_technology_audio_watch_1796230423666.jpg',
  'Sports & Leisure': '/src/assets/images/reward_wellness_spa_fitness_1796230424162.jpg',
  'Sports & Football': '/src/assets/images/benefit_premium_experience_1796228556745.jpg',
  'Achievement Rewards': '/src/assets/images/benefit_financial_incentive_1796228554208.jpg',
};

function sanitizeBenefitFundingType(
  raw: unknown,
  category: string,
  providerType?: RewardStoreItemRecord['providerType']
): BenefitFundingType {
  if (
    raw === 'employer_funded' ||
    raw === 'third_party_voucher' ||
    raw === 'non_monetary_privilege'
  ) {
    return raw;
  }
  const tpl = DEFAULT_ENTERPRISE_BENEFIT_CATEGORIES.find(
    (c) => c.name.toLowerCase() === category.trim().toLowerCase()
  );
  if (tpl) return tpl.defaultBenefitType;
  if (providerType === 'external_partner' || providerType === 'demo_preview') {
    return 'third_party_voucher';
  }
  return 'non_monetary_privilege';
}

function itemRequiresOwnerApproval(item: Pick<RewardStoreItemRecord, 'benefitType' | 'category'>): boolean {
  return (
    item.benefitType === 'employer_funded' ||
    OWNER_APPROVAL_REQUIRED_CATEGORIES.has(item.category)
  );
}

function isBenefitOwnerApprovedForClaim(item: RewardStoreItemRecord): boolean {
  if (!itemRequiresOwnerApproval(item)) return true;
  return item.employerApproved !== false;
}

function slugifyCategoryName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u0590-\u05FF\u10A0-\u10FF]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || `category-${crypto.randomBytes(3).toString('hex')}`;
}

function buildDefaultCategoriesForOrg(organizationId: string, nowIso: string): RewardCategoryRecord[] {
  return DEFAULT_ENTERPRISE_BENEFIT_CATEGORIES.map((tpl) => ({
    id: `cat-${organizationId}-${tpl.slug}`,
    organizationId,
    slug: tpl.slug,
    name: tpl.name,
    description: tpl.description,
    defaultImageUrl: tpl.defaultImageUrl,
    isDefault: true,
    active: true,
    sortOrder: tpl.sortOrder,
    createdAt: nowIso,
    updatedAt: nowIso,
  }));
}

function getOrgRewardCategoriesView(
  db: FocusDatabaseSchema,
  organizationId: string
): RewardCategoryRecord[] {
  const existing = (db.rewardCategories ?? []).filter(
    (c) => c.organizationId === organizationId
  );
  if (existing.length > 0) {
    return [...existing].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  }
  return buildDefaultCategoriesForOrg(organizationId, new Date().toISOString());
}

function sanitizeRewardImageUrl(rawUrl: string | undefined, category: string): string {
  const trimmed = (rawUrl ?? '').trim();
  if (!trimmed) {
    return (
      DEFAULT_REWARD_CATEGORY_IMAGES[category] ??
      '/src/assets/images/reward_gift_cards_premium_1796230420414.jpg'
    );
  }
  if (trimmed.length > 3_500_000) {
    throw new ApiHttpError(
      400,
      'INVALID_IMAGE',
      'Uploaded image is too large. Please use a compressed photo under 2 MB.'
    );
  }
  if (trimmed.startsWith('/')) {
    return trimmed;
  }
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  if (/^https:\/\/[^\s<>"{}|\\^`]+$/i.test(trimmed)) {
    return trimmed;
  }
  throw new ApiHttpError(
    400,
    'INVALID_IMAGE',
    'Image must be a valid uploaded PNG/JPEG/WEBP/GIF file, HTTPS URL, or local asset path.'
  );
}

function isRewardExpired(item: RewardStoreItemRecord): boolean {
  if (!item.expiresAt) return false;
  const raw = item.expiresAt.trim();
  if (!raw) return false;
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T23:59:59.999Z` : raw;
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return false;
  return Date.now() > parsed;
}

function isRewardAudienceMatch(item: RewardStoreItemRecord, user: UserAccountRecord): boolean {
  if (item.targetAudience === 'all') return true;
  if (user.role === 'school:student') return item.targetAudience === 'students';
  if (user.role === 'work:employee') return item.targetAudience === 'employees';
  if (user.role === 'work:customer') return item.targetAudience === 'customers';
  return true;
}

function isRewardClassroomMatch(item: RewardStoreItemRecord, user: UserAccountRecord): boolean {
  if (!item.allowedStructureIds || item.allowedStructureIds.length === 0) return true;
  if (user.role === 'school:student' || user.role === 'work:employee' || user.role === 'work:customer') {
    return Boolean(user.structureId && item.allowedStructureIds.includes(user.structureId));
  }
  return true;
}

function isRewardUserMatch(item: RewardStoreItemRecord, user: UserAccountRecord): boolean {
  if (!item.allowedUserIds || item.allowedUserIds.length === 0) return true;
  if (user.role === 'school:student' || user.role === 'work:employee' || user.role === 'work:customer') {
    return item.allowedUserIds.includes(user.id);
  }
  return true;
}

function isRewardAvailableNow(item: RewardStoreItemRecord): boolean {
  if (!item.availableFrom) return true;
  const raw = item.availableFrom.trim();
  if (!raw) return true;
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T00:00:00.000Z` : raw;
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return true;
  return Date.now() >= parsed;
}

function isRewardVisibleToMember(item: RewardStoreItemRecord, user: UserAccountRecord): boolean {
  return (
    item.active &&
    !item.archived &&
    item.stock > 0 &&
    !isRewardExpired(item) &&
    isRewardAvailableNow(item) &&
    isRewardAudienceMatch(item, user) &&
    isRewardClassroomMatch(item, user) &&
    isRewardUserMatch(item, user) &&
    isBenefitOwnerApprovedForClaim(item)
  );
}

function computeAuditEntryHash(entry: Omit<AuditLogRecord, 'entryHash'>): string {
  const payload = JSON.stringify([
    entry.sequence ?? 0,
    entry.prevHash ?? 'GENESIS',
    entry.id,
    entry.organizationId,
    entry.actorId,
    entry.actorRole,
    entry.action,
    entry.targetId ?? '',
    entry.summary,
    entry.createdAt,
  ]);
  return crypto.createHash('sha256').update(payload).digest('hex');
}

function appendAudit(
  db: FocusDatabaseSchema,
  actor: UserAccountRecord,
  action: string,
  summary: string,
  organizationId: string,
  targetId?: string,
  options?: {
    resourceType?: string;
    securityContext?: Record<string, string | number | boolean>;
  }
): void {
  if (!Array.isArray(db.auditLogs)) db.auditLogs = [];
  const head = db.auditLogs[0];
  const prevSeq =
    typeof head?.sequence === 'number'
      ? head.sequence
      : db.auditLogs.reduce((mx, item) => Math.max(mx, item.sequence ?? 0), 0);
  const sequence = prevSeq + 1;
  const prevHash = head?.entryHash ?? 'GENESIS';
  const baseEntry: Omit<AuditLogRecord, 'entryHash'> = {
    id: generateId('aud'),
    organizationId,
    domain: actor.domain,
    actorId: actor.id,
    actorEmail: actor.email,
    actorRole: actor.role,
    action,
    resourceType: options?.resourceType,
    targetId,
    summary,
    securityContext: options?.securityContext,
    sequence,
    prevHash,
    createdAt: new Date().toISOString(),
  };
  const entryHash = computeAuditEntryHash(baseEntry);
  db.auditLogs.unshift({
    ...baseEntry,
    entryHash,
  });
  if (db.auditLogs.length > 500) {
    db.auditLogs.length = 500;
  }
}

function verifyAuditChain(logs: AuditLogRecord[]): {
  valid: boolean;
  totalChecked: number;
  brokenAtSequence?: number;
} {
  if (!Array.isArray(logs) || logs.length === 0) {
    return { valid: true, totalChecked: 0 };
  }
  const chronological = [...logs]
    .filter((l) => typeof l.sequence === 'number' && typeof l.entryHash === 'string')
    .sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0));

  for (let i = 0; i < chronological.length; i += 1) {
    const entry = chronological[i]!;
    const expectedHash = computeAuditEntryHash(entry);
    if (expectedHash !== entry.entryHash) {
      return { valid: false, totalChecked: i + 1, brokenAtSequence: entry.sequence };
    }
    if (i > 0) {
      const prev = chronological[i - 1]!;
      if (entry.sequence === (prev.sequence ?? 0) + 1 && entry.prevHash !== prev.entryHash) {
        return { valid: false, totalChecked: i + 1, brokenAtSequence: entry.sequence };
      }
    }
  }
  return { valid: true, totalChecked: chronological.length };
}

function pushNotification(
  db: FocusDatabaseSchema,
  userId: string,
  organizationId: string,
  title: string,
  message: string,
  kind: NotificationRecord['kind']
): void {
  db.notifications.unshift({
    id: generateId('ntf'),
    userId,
    organizationId,
    title,
    message,
    kind,
    read: false,
    createdAt: new Date().toISOString(),
  });
}

function appendLedger(
  db: FocusDatabaseSchema,
  entry: Omit<CoinLedgerRecord, 'id' | 'createdAt'>
): void {
  db.ledger.unshift({
    ...entry,
    id: generateId('ldg'),
    createdAt: new Date().toISOString(),
  });
}

function getEffectiveOrgId(actor: UserAccountRecord, requestedOrgId?: string): string {
  const cleanRequested = requestedOrgId?.trim();
  if (actor.role === 'platform:platform_admin') {
    // Strict Privacy Wall: Platform Owner cannot impersonate or browse customer tenant operational workspaces
    if (cleanRequested && cleanRequested !== actor.organizationId) {
      throw new ApiHttpError(
        403,
        'PLATFORM_PRIVACY_BOUNDARY_DENIED',
        'Platform Owner cannot access customer organization operational workspaces. Use commercial platform management endpoints instead.'
      );
    }
    return actor.organizationId;
  }
  if (cleanRequested && cleanRequested !== actor.organizationId) {
    throw new ApiHttpError(
      403,
      'CROSS_ORG_DENIED',
      'Cross-organization access or tenant spoofing is strictly prohibited.'
    );
  }
  return actor.organizationId;
}

function computeContractTotalUsd(monthlyPriceUsd: number, cycle: SubscriptionBillingCycle): number {
  const cleanMonthly = Math.max(0, Math.round(monthlyPriceUsd));
  if (cycle === 'annual') return cleanMonthly * 12;
  if (cycle === 'quarterly') return cleanMonthly * 3;
  return cleanMonthly;
}

function addBillingCycleIso(fromMs: number, cycle: SubscriptionBillingCycle): string {
  const days = cycle === 'annual' ? 365 : cycle === 'quarterly' ? 90 : 30;
  return new Date(fromMs + days * 86_400_000).toISOString();
}

function appendSubscriptionHistory(
  db: FocusDatabaseSchema,
  entry: Omit<SubscriptionHistoryRecord, 'id' | 'createdAt'> & { createdAt?: string }
): void {
  if (!Array.isArray(db.subscriptionHistory)) {
    db.subscriptionHistory = [];
  }
  db.subscriptionHistory.unshift({
    ...entry,
    id: generateId('shist'),
    createdAt: entry.createdAt ?? new Date().toISOString(),
  });
  if (db.subscriptionHistory.length > 500) {
    db.subscriptionHistory.length = 500;
  }
}

function syncStructureParticipantCounts(db: FocusDatabaseSchema, organizationId: string): void {
  const counts = new Map<string, number>();
  for (const u of db.users) {
    if (u.organizationId === organizationId && u.structureId) {
      counts.set(u.structureId, (counts.get(u.structureId) ?? 0) + 1);
    }
  }
  for (const s of db.structures) {
    if (s.organizationId === organizationId) {
      s.participantCount = counts.get(s.id) ?? 0;
    }
  }
}

function revokeOrgSessionsInDb(
  db: FocusDatabaseSchema,
  organizationId: string,
  reason: string
): void {
  if (!Array.isArray(db.sessions)) return;
  const nowIso = new Date().toISOString();
  const protectedUserIds = new Set(
    db.users.filter((u) => u.role === 'platform:platform_admin').map((u) => u.id)
  );
  for (const s of db.sessions) {
    if (s.organizationId === organizationId && !s.revokedAt && !protectedUserIds.has(s.userId)) {
      s.revokedAt = nowIso;
      s.revokedReason = reason;
    }
  }
}

function assertOrganizationAccessAllowed(
  db: FocusDatabaseSchema,
  actor: UserAccountRecord,
  nowMs: number = Date.now(),
  options?: { allowBillingRecovery?: boolean }
): void {
  if (actor.role === 'platform:platform_admin') {
    return;
  }
  const org = db.organizations.find((o) => o.id === actor.organizationId);
  if (!org) {
    throw new ApiHttpError(
      403,
      'ORG_ACCESS_BLOCKED',
      'Organization no longer exists or is unavailable.'
    );
  }
  const sub = (db.subscriptions ?? []).find((s) => s.organizationId === org.id);
  const status: SubscriptionStatus = sub?.status ?? org.subscriptionStatus ?? 'active';

  // Explicit platform-owner block while status is active locks out even org admins
  if (status === 'active' && (org.accessBlocked || sub?.accessBlocked)) {
    throw new ApiHttpError(
      403,
      'ORG_ACCESS_BLOCKED',
      'Access to this organization is currently blocked by the platform owner.'
    );
  }

  // Suspended and cancelled organizations CANNOT self-reactivate without platform-owner approval
  if (status === 'suspended') {
    throw new ApiHttpError(
      403,
      'ORG_SUBSCRIPTION_SUSPENDED',
      "This organization's subscription is suspended. Access requires platform-owner reactivation."
    );
  }
  if (status === 'cancelled') {
    throw new ApiHttpError(
      403,
      'ORG_SUBSCRIPTION_CANCELLED',
      "This organization's subscription has been cancelled. Access requires platform-owner approval."
    );
  }

  // Only expired / grace_period / pending_payment allow self-service billing recovery by org owner/admin
  const canRecoverBilling =
    Boolean(options?.allowBillingRecovery) &&
    (actor.role === 'work:owner' || actor.role === 'work:admin') &&
    (status === 'expired' || status === 'grace_period' || status === 'pending_payment');

  if (canRecoverBilling) {
    return;
  }

  if (status === 'expired') {
    throw new ApiHttpError(
      403,
      'ORG_SUBSCRIPTION_EXPIRED',
      "This organization's subscription contract has expired. Renewal is required."
    );
  }
  if (status === 'grace_period' && sub?.gracePeriodEndsAt && nowMs > Date.parse(sub.gracePeriodEndsAt)) {
    throw new ApiHttpError(
      403,
      'ORG_SUBSCRIPTION_EXPIRED',
      "This organization's subscription contract has expired. Renewal is required."
    );
  }
  if (
    status === 'pending_payment' ||
    (sub?.blockWhenUnpaid && (sub.paymentStatus === 'pending' || sub.paymentStatus === 'overdue'))
  ) {
    throw new ApiHttpError(
      403,
      'ORG_PAYMENT_REQUIRED',
      'Payment confirmation is required before accessing this organization.'
    );
  }
  if (org.accessBlocked || sub?.accessBlocked) {
    throw new ApiHttpError(
      403,
      'ORG_ACCESS_BLOCKED',
      'Access to this organization is currently blocked by the platform owner.'
    );
  }
}

function reconcileSubscriptionsInDb(
  db: FocusDatabaseSchema,
  nowMs: number = Date.now()
): boolean {
  let changed = false;
  if (!Array.isArray(db.subscriptions)) {
    db.subscriptions = [];
    changed = true;
  }
  if (!Array.isArray(db.subscriptionContracts)) {
    db.subscriptionContracts = [];
    changed = true;
  }
  if (!Array.isArray(db.subscriptionPayments)) {
    db.subscriptionPayments = [];
    changed = true;
  }
  if (!Array.isArray(db.subscriptionHistory)) {
    db.subscriptionHistory = [];
    changed = true;
  }

  const nowIso = new Date(nowMs).toISOString();
  const ownerUsers = db.users.filter((u) => u.role === 'platform:platform_admin');

  for (const sub of db.subscriptions) {
    const org = db.organizations.find((o) => o.id === sub.organizationId);
    if (!org) continue;

    // 1. Future scheduled cancellation check
    if (sub.scheduledCancellationDate && sub.status !== 'cancelled') {
      const schedMs = Date.parse(sub.scheduledCancellationDate);
      if (Number.isFinite(schedMs) && nowMs >= schedMs) {
        const prevStatus = sub.status;
        sub.status = 'cancelled';
        sub.autoRenew = false;
        sub.accessBlocked = true;
        sub.cancellationReason = sub.cancellationReason || 'Scheduled cancellation date reached';
        sub.updatedAt = nowIso;
        org.subscriptionStatus = 'cancelled';
        org.accessBlocked = true;
        revokeOrgSessionsInDb(db, sub.organizationId, 'org_subscription_cancelled');

        for (const ctr of db.subscriptionContracts) {
          if (ctr.organizationId === sub.organizationId && ctr.status === 'active') {
            ctr.status = 'cancelled';
          }
        }
        appendSubscriptionHistory(db, {
          subscriptionId: sub.id,
          organizationId: sub.organizationId,
          organizationName: sub.organizationName,
          action: 'cancelled',
          actorId: 'system-automation',
          actorName: 'FOCUS Lifecycle Automation',
          actorRole: 'platform:platform_admin',
          reason: 'Scheduled cancellation date reached; business access automatically locked.',
          previousValues: { status: prevStatus, accessBlocked: false },
          newValues: { status: 'cancelled', accessBlocked: true },
          createdAt: nowIso,
        });
        for (const owner of ownerUsers) {
          pushNotification(
            db,
            owner.id,
            sub.organizationId,
            'Scheduled Cancellation Executed',
            `${sub.organizationName} subscription reached its scheduled end date and was cancelled.`,
            'system'
          );
        }
        changed = true;
        continue;
      }
    }

    // 0. Check expired temporary grants & scheduled downgrades even if contract period hasn't lapsed yet
    const expiredGrantNow = (db.temporaryEntitlementGrants ?? []).some(
      (g) => g.organizationId === org.id && g.status === 'active' && Date.parse(g.expiresAt) <= nowMs
    );
    const hasDueScheduledDowngrade =
      Boolean(sub.scheduledPlanChange) &&
      Number.isFinite(Date.parse(sub.scheduledPlanChange!.effectiveAt)) &&
      nowMs >= Date.parse(sub.scheduledPlanChange!.effectiveAt);

    if (expiredGrantNow || hasDueScheduledDowngrade) {
      const prevPlanName = sub.planName;
      const prevSeatLimit = sub.seatLimit;
      const reval = revalidateOrganizationEntitlementsInDb(db, org, nowMs);
      if (hasDueScheduledDowngrade && reval.correctedFields.some((f) => f.startsWith('applied_scheduled_downgrade:'))) {
        appendSubscriptionHistory(db, {
          subscriptionId: sub.id,
          organizationId: org.id,
          organizationName: org.name,
          action: 'plan_changed',
          actorId: 'system-automation',
          actorName: 'FOCUS Lifecycle Automation',
          actorRole: 'platform:platform_admin',
          reason: `Scheduled downgrade applied to ${sub.planName} (${sub.seatLimit} seats).`,
          previousValues: { planName: prevPlanName, seatLimit: prevSeatLimit },
          newValues: { planName: sub.planName, seatLimit: sub.seatLimit, monthlyPriceUsd: sub.monthlyPriceUsd },
          createdAt: nowIso,
        });
      }
      if (reval.correctedFields.length > 0) {
        changed = true;
      }
    }

    const endMs = Date.parse(sub.endDate);
    if (!Number.isFinite(endMs)) continue;

    // 2. Expiration countdown notifications (30, 14, and 7 days prior)
    if (
      sub.expirationNotificationsEnabled &&
      (sub.status === 'active' || sub.status === 'trialing') &&
      endMs > nowMs
    ) {
      const daysRemaining = Math.ceil((endMs - nowMs) / 86_400_000);
      for (const threshold of [30, 14, 7]) {
        if (daysRemaining <= threshold && !sub.notifiedThresholdsDays.includes(threshold)) {
          sub.notifiedThresholdsDays.push(threshold);
          for (const owner of ownerUsers) {
            pushNotification(
              db,
              owner.id,
              sub.organizationId,
              'Subscription Expiring Soon',
              `${sub.organizationName} contract expires in ${daysRemaining} days (${sub.endDate.slice(0, 10)}).`,
              'system'
            );
          }
          if (sub.adminUserId) {
            pushNotification(
              db,
              sub.adminUserId,
              sub.organizationId,
              'Subscription Renewal Reminder',
              `Your organization's subscription expires in ${daysRemaining} days (${sub.endDate.slice(0, 10)}).`,
              'system'
            );
          }
          appendSubscriptionHistory(db, {
            subscriptionId: sub.id,
            organizationId: sub.organizationId,
            organizationName: sub.organizationName,
            action: 'expiration_notice_sent',
            actorId: 'system-automation',
            actorName: 'FOCUS Lifecycle Automation',
            actorRole: 'platform:platform_admin',
            reason: `${threshold}-day expiration reminder dispatched (${daysRemaining}d remaining).`,
            newValues: { daysRemaining, thresholdDays: threshold },
            createdAt: nowIso,
          });
          changed = true;
        }
      }
    }

    // 3. Automatic expiration / auto-renewal / grace-period handling when endDate passes
    // Critical: free trials (sub.isTrial || sub.status === 'trialing') MUST NEVER auto-renew or trigger charges.
    if (nowMs > endMs && (sub.status === 'active' || sub.status === 'trialing' || sub.status === 'grace_period')) {
      const canAutoRenew =
        sub.status === 'active' &&
        !sub.isTrial &&
        sub.autoRenew &&
        !sub.manualRenewalRequired &&
        !sub.scheduledCancellationDate &&
        sub.paymentStatus !== 'overdue';

      if (canAutoRenew) {
        if (sub.scheduledPlanChange) {
          const prevPlanName = sub.planName;
          const prevSeatLimit = sub.seatLimit;
          sub.scheduledPlanChange.effectiveAt = nowIso;
          revalidateOrganizationEntitlementsInDb(db, org, nowMs);
          appendSubscriptionHistory(db, {
            subscriptionId: sub.id,
            organizationId: org.id,
            organizationName: org.name,
            action: 'plan_changed',
            actorId: 'system-automation',
            actorName: 'FOCUS Lifecycle Automation',
            actorRole: 'platform:platform_admin',
            reason: `Scheduled end-of-cycle downgrade applied prior to renewal: ${sub.planName} (${sub.seatLimit} seats).`,
            previousValues: { planName: prevPlanName, seatLimit: prevSeatLimit },
            newValues: { planName: sub.planName, seatLimit: sub.seatLimit, monthlyPriceUsd: sub.monthlyPriceUsd },
            createdAt: nowIso,
          });
        }
        const nextEndIso = addBillingCycleIso(endMs, sub.billingCycle);
        const prevEnd = sub.endDate;
        const cycleAmount = sub.contractPriceUsd > 0 ? sub.contractPriceUsd : computeContractTotalUsd(sub.monthlyPriceUsd, sub.billingCycle);
        sub.startDate = prevEnd;
        sub.endDate = nextEndIso;
        sub.nextBillingDate = nextEndIso;
        sub.lastPaymentDate = nowIso;
        sub.notifiedThresholdsDays = [];
        sub.gracePeriodEndsAt = undefined;
        sub.updatedAt = nowIso;

        let maxVersion = 0;
        for (const ctr of db.subscriptionContracts) {
          if (ctr.organizationId === sub.organizationId) {
            maxVersion = Math.max(maxVersion, ctr.version);
            if (ctr.status === 'active') ctr.status = 'renewed';
          }
        }
        db.subscriptionContracts.unshift({
          id: generateId('ctr'),
          subscriptionId: sub.id,
          organizationId: sub.organizationId,
          version: maxVersion + 1,
          planName: sub.planName,
          billingCycle: sub.billingCycle,
          priceMonthlyUsd: sub.monthlyPriceUsd,
          contractTotalUsd: cycleAmount,
          seatLimit: sub.seatLimit,
          startDate: sub.startDate,
          endDate: sub.endDate,
          autoRenew: sub.autoRenew,
          manualRenewalRequired: sub.manualRenewalRequired,
          gracePeriodDays: sub.gracePeriodDays,
          status: 'active',
          termsSummary: `Automatic ${sub.billingCycle} renewal under existing commercial terms.`,
          createdById: 'system-automation',
          createdByName: 'FOCUS Lifecycle Automation',
          createdAt: nowIso,
        });
        db.subscriptionPayments.unshift({
          id: generateId('pay'),
          subscriptionId: sub.id,
          organizationId: sub.organizationId,
          amountUsd: cycleAmount,
          currency: 'USD',
          status: 'paid',
          billingPeriodStart: sub.startDate,
          billingPeriodEnd: sub.endDate,
          dueDate: sub.startDate,
          paidAt: nowIso,
          method: 'card',
          invoiceNumber: `INV-${nowIso.slice(0, 4)}-${Math.floor(1000 + Math.random() * 9000)}`,
          notes: 'Automatic subscription renewal billing.',
          recordedById: 'system-automation',
          recordedByName: 'FOCUS Lifecycle Automation',
          createdAt: nowIso,
        });
        appendSubscriptionHistory(db, {
          subscriptionId: sub.id,
          organizationId: sub.organizationId,
          organizationName: sub.organizationName,
          action: 'renewed',
          actorId: 'system-automation',
          actorName: 'FOCUS Lifecycle Automation',
          actorRole: 'platform:platform_admin',
          reason: `Automatic renewal executed cleanly until ${sub.endDate.slice(0, 10)}.`,
          previousValues: { endDate: prevEnd },
          newValues: { endDate: sub.endDate, amountUsd: cycleAmount },
          createdAt: nowIso,
        });
        changed = true;
      } else {
        const graceEndsMs =
          sub.gracePeriodEndsAt && Number.isFinite(Date.parse(sub.gracePeriodEndsAt))
            ? Date.parse(sub.gracePeriodEndsAt)
            : endMs + Math.max(0, sub.gracePeriodDays) * 86_400_000;

        if (sub.gracePeriodDays > 0 && nowMs <= graceEndsMs) {
          if (sub.status !== 'grace_period') {
            const prevStatus = sub.status;
            sub.status = 'grace_period';
            sub.gracePeriodEndsAt = new Date(graceEndsMs).toISOString();
            sub.updatedAt = nowIso;
            org.subscriptionStatus = 'grace_period';
            appendSubscriptionHistory(db, {
              subscriptionId: sub.id,
              organizationId: sub.organizationId,
              organizationName: sub.organizationName,
              action: 'grace_period_granted',
              actorId: 'system-automation',
              actorName: 'FOCUS Lifecycle Automation',
              actorRole: 'platform:platform_admin',
              reason: `Contract ended without renewal; active ${sub.gracePeriodDays}-day grace period until ${sub.gracePeriodEndsAt.slice(0, 10)}.`,
              previousValues: { status: prevStatus },
              newValues: { status: 'grace_period', gracePeriodEndsAt: sub.gracePeriodEndsAt },
              createdAt: nowIso,
            });
            changed = true;
          }
        } else {
          const prevStatus = sub.status;
          sub.status = 'expired';
          sub.accessBlocked = true;
          sub.updatedAt = nowIso;
          org.subscriptionStatus = 'expired';
          org.accessBlocked = true;
          revokeOrgSessionsInDb(db, sub.organizationId, 'org_subscription_expired');
          for (const ctr of db.subscriptionContracts) {
            if (ctr.organizationId === sub.organizationId && ctr.status === 'active') {
              ctr.status = 'expired';
            }
          }
          appendSubscriptionHistory(db, {
            subscriptionId: sub.id,
            organizationId: sub.organizationId,
            organizationName: sub.organizationName,
            action: 'auto_expired',
            actorId: 'system-automation',
            actorName: 'FOCUS Lifecycle Automation',
            actorRole: 'platform:platform_admin',
            reason: 'Contract expiration date passed without active renewal; access automatically locked.',
            previousValues: { status: prevStatus, accessBlocked: false },
            newValues: { status: 'expired', accessBlocked: true },
            createdAt: nowIso,
          });
          for (const owner of ownerUsers) {
            pushNotification(
              db,
              owner.id,
              sub.organizationId,
              'Subscription Expired',
              `${sub.organizationName} contract expired without renewal and tenant access is blocked.`,
              'system'
            );
          }
          changed = true;
        }
      }
    }
  }

  return changed;
}

function isPlatformAdmin(role: AppRole): boolean {
  return role === 'platform:platform_admin';
}

function isBusinessOwner(role: AppRole): boolean {
  return role === 'work:owner';
}

function isFullOrgAdmin(role: AppRole): boolean {
  return (
    role === 'school:admin' ||
    role === 'work:admin' ||
    role === 'work:owner'
  );
}

function isBranchAdmin(role: AppRole): boolean {
  return role === 'school:branch_admin' || role === 'work:branch_admin';
}

function isScopedLead(role: AppRole): boolean {
  return (
    role === 'school:teacher' ||
    role === 'work:manager' ||
    role === 'school:branch_admin' ||
    role === 'work:branch_admin'
  );
}

function isStaffOrAdmin(role: AppRole): boolean {
  return isFullOrgAdmin(role) || isScopedLead(role);
}

function expandStructureHierarchy(
  structures: StructureUnitRecord[],
  seedIds: string[]
): string[] {
  const result = new Set(seedIds);
  let added = true;
  while (added) {
    added = false;
    for (const s of structures) {
      if (!result.has(s.id) && s.parentBranchId && result.has(s.parentBranchId)) {
        result.add(s.id);
        added = true;
      }
    }
  }
  return Array.from(result);
}

function getAuthorizedStructureIds(
  db: FocusDatabaseSchema,
  actor: UserAccountRecord,
  orgId: string
): string[] {
  const orgStructures = db.structures.filter((s) => s.organizationId === orgId);
  const teamScopedFlag = Boolean(actor.customPermissions?.teamScopedOnly);
  if (isFullOrgAdmin(actor.role) && (!teamScopedFlag || isBusinessOwner(actor.role) || isPlatformAdmin(actor.role))) {
    return orgStructures.map((s) => s.id);
  }
  if (isBranchAdmin(actor.role) || teamScopedFlag) {
    const direct = orgStructures
      .filter(
        (s) =>
          s.leadUserId === actor.id || (Boolean(actor.structureId) && s.id === actor.structureId)
      )
      .map((s) => s.id);
    return expandStructureHierarchy(orgStructures, direct);
  }
  if (actor.role === 'school:teacher' || actor.role === 'work:manager') {
    const direct = orgStructures
      .filter(
        (s) =>
          s.leadUserId === actor.id || (Boolean(actor.structureId) && s.id === actor.structureId)
      )
      .map((s) => s.id);
    return expandStructureHierarchy(orgStructures, direct);
  }
  return actor.structureId ? [actor.structureId] : [];
}

function toUtcDayKey(isoOrMs: string | number): string {
  const ms = typeof isoOrMs === 'number' ? isoOrMs : Date.parse(isoOrMs);
  if (!Number.isFinite(ms)) return new Date().toISOString().slice(0, 10);
  return new Date(ms).toISOString().slice(0, 10);
}

function startOfUtcDayMs(ms: number): number {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0, 0, 0);
}

function endOfUtcDayMs(ms: number): number {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 23, 59, 59, 999);
}

function resolveAnalyticsDateRange(filters: AnalyticsFilterParams): {
  preset: AnalyticsDateRangePreset;
  startMs: number;
  endMs: number;
  daysCount: number;
} {
  const nowMs = Date.now();
  const preset: AnalyticsDateRangePreset =
    filters.preset === 'today' ||
    filters.preset === 'week' ||
    filters.preset === 'month' ||
    filters.preset === 'quarter' ||
    filters.preset === 'year' ||
    filters.preset === 'custom'
      ? filters.preset
      : 'week';

  if (preset === 'custom' && filters.startDate && filters.endDate) {
    const parsedStart = Date.parse(
      /^\d{4}-\d{2}-\d{2}$/.test(filters.startDate.trim())
        ? `${filters.startDate.trim()}T00:00:00.000Z`
        : filters.startDate
    );
    const parsedEnd = Date.parse(
      /^\d{4}-\d{2}-\d{2}$/.test(filters.endDate.trim())
        ? `${filters.endDate.trim()}T23:59:59.999Z`
        : filters.endDate
    );
    if (Number.isFinite(parsedStart) && Number.isFinite(parsedEnd) && parsedStart <= parsedEnd) {
      const startMs = startOfUtcDayMs(parsedStart);
      const endMs = endOfUtcDayMs(parsedEnd);
      const daysCount = Math.max(1, Math.min(730, Math.round((endMs - startMs) / 86_400_000) + 1));
      return { preset, startMs, endMs, daysCount };
    }
  }

  const daysByPreset: Record<Exclude<AnalyticsDateRangePreset, 'custom'>, number> = {
    today: 1,
    week: 7,
    month: 30,
    quarter: 90,
    year: 365,
  };
  const daysCount = daysByPreset[preset === 'custom' ? 'week' : preset];
  const endMs = endOfUtcDayMs(nowMs);
  const startMs = startOfUtcDayMs(nowMs - (daysCount - 1) * 86_400_000);
  return { preset, startMs, endMs, daysCount };
}

function computeElapsedSnapshot(session: FocusSessionRecord, nowMs: number): number {
  if (session.status !== 'active' || !session.lastResumedAt) {
    return session.elapsedFocusedSeconds;
  }
  const deltaSeconds = Math.max(0, Math.floor((nowMs - Date.parse(session.lastResumedAt)) / 1000));
  return Math.min(session.targetDurationSeconds, session.elapsedFocusedSeconds + deltaSeconds);
}

const WEEKDAY_MAP: Record<string, DayOfWeekIndex> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

function parseHHMMToMinutes(hhmm: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec((hhmm ?? '').trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

function getOrgLocalTimeParts(
  timeZone: string,
  nowMs: number = Date.now()
): {
  dayOfWeek: DayOfWeekIndex;
  dateKey: string;
  timeHHMM: string;
  minutesOfDay: number;
} {
  let tz = (timeZone ?? 'UTC').trim() || 'UTC';
  const formatWithTz = (zone: string) =>
    new Intl.DateTimeFormat('en-GB', {
      timeZone: zone,
      weekday: 'short',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date(nowMs));

  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = formatWithTz(tz);
  } catch {
    tz = 'UTC';
    parts = formatWithTz('UTC');
  }

  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const weekdayStr = (map.weekday ?? 'Mon').slice(0, 3);
  const dayOfWeek = WEEKDAY_MAP[weekdayStr] ?? 1;
  const year = map.year ?? '2026';
  const month = map.month ?? '01';
  const day = map.day ?? '01';
  let hourNum = Number(map.hour ?? '0');
  if (hourNum === 24) hourNum = 0;
  const minNum = Number(map.minute ?? '0');
  const hh = String(hourNum).padStart(2, '0');
  const mm = String(minNum).padStart(2, '0');
  return {
    dayOfWeek,
    dateKey: `${year}-${month}-${day}`,
    timeHHMM: `${hh}:${mm}`,
    minutesOfDay: hourNum * 60 + minNum,
  };
}

function calculateDistanceMeters(
  centerLat: number,
  centerLon: number,
  pointLat: number,
  pointLon: number
): {
  distanceMeters: number;
  offsetNorthMeters: number;
  offsetEastMeters: number;
} {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(pointLat - centerLat);
  const dLon = toRad(pointLon - centerLon);
  const lat1 = toRad(centerLat);
  const lat2 = toRad(pointLat);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const distanceMeters = Math.round(R * c);
  const offsetNorthMeters = Math.round((pointLat - centerLat) * 111_320);
  const offsetEastMeters = Math.round((pointLon - centerLon) * 111_320 * Math.cos(lat1));
  return { distanceMeters, offsetNorthMeters, offsetEastMeters };
}

function sanitizeTimetableSlots(rawSlots: unknown): TimetableSlotRecord[] {
  if (!Array.isArray(rawSlots)) return [];
  const validTypes = new Set<TimetableSlotType>([
    'lesson',
    'break',
    'free_period',
    'special_activity',
  ]);
  const sanitized: TimetableSlotRecord[] = [];
  for (const item of rawSlots) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Record<string, unknown>;
    const day = Number(raw.dayOfWeek);
    if (!Number.isInteger(day) || day < 0 || day > 6) continue;
    const startTime = typeof raw.startTime === 'string' ? raw.startTime.trim() : '';
    const endTime = typeof raw.endTime === 'string' ? raw.endTime.trim() : '';
    const startMin = parseHHMMToMinutes(startTime);
    const endMin = parseHHMMToMinutes(endTime);
    if (startMin === null || endMin === null || endMin <= startMin) {
      throw new ApiHttpError(
        400,
        'INVALID_TIMETABLE_SLOT',
        `Invalid lesson time range (${startTime || '?'} - ${endTime || '?'}). End time must be after start time in HH:MM format.`
      );
    }
    const slotType: TimetableSlotType = validTypes.has(raw.slotType as TimetableSlotType)
      ? (raw.slotType as TimetableSlotType)
      : 'lesson';
    const subject = typeof raw.subject === 'string' && raw.subject.trim() ? raw.subject.trim() : 'Class Period';
    const pointsEligible =
      slotType === 'break' || slotType === 'free_period'
        ? false
        : typeof raw.pointsEligible === 'boolean'
        ? raw.pointsEligible
        : true;
    sanitized.push({
      id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : generateId('slot'),
      dayOfWeek: day as DayOfWeekIndex,
      startTime,
      endTime,
      slotType,
      subject,
      teacherUserId:
        typeof raw.teacherUserId === 'string' && raw.teacherUserId.trim()
          ? raw.teacherUserId.trim()
          : undefined,
      teacherName:
        typeof raw.teacherName === 'string' && raw.teacherName.trim()
          ? raw.teacherName.trim()
          : undefined,
      room: typeof raw.room === 'string' && raw.room.trim() ? raw.room.trim() : undefined,
      pointsEligible,
    });
  }
  return sanitized.sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime));
}

function sanitizeTimetableOverrides(rawOverrides: unknown): TimetableOverrideRecord[] {
  if (!Array.isArray(rawOverrides)) return [];
  const result: TimetableOverrideRecord[] = [];
  for (const item of rawOverrides) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Record<string, unknown>;
    const date = typeof raw.date === 'string' ? raw.date.trim() : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new ApiHttpError(400, 'INVALID_OVERRIDE_DATE', 'Temporary override date must be YYYY-MM-DD.');
    }
    const mode =
      raw.mode === 'cancel_lessons' || raw.mode === 'add_special_lesson'
        ? raw.mode
        : 'replace_day';
    const slots = mode === 'cancel_lessons' ? [] : sanitizeTimetableSlots(raw.slots ?? []);
    result.push({
      id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : generateId('ovr'),
      date,
      mode,
      note: typeof raw.note === 'string' && raw.note.trim() ? raw.note.trim() : undefined,
      slots,
    });
  }
  return result.sort((a, b) => a.date.localeCompare(b.date));
}

function resolveEffectiveDaySlots(
  timetable: ClassTimetableRecord | null | undefined,
  dayOfWeek: DayOfWeekIndex,
  dateKey: string
): TimetableSlotRecord[] {
  if (!timetable || !timetable.active) return [];
  const baseSlots = timetable.slots
    .filter((s) => s.dayOfWeek === dayOfWeek)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
  const override = (timetable.temporaryOverrides ?? []).find((o) => o.date === dateKey);
  if (!override) return baseSlots;
  if (override.mode === 'cancel_lessons') return [];
  if (override.mode === 'replace_day') {
    return [...override.slots].sort((a, b) => a.startTime.localeCompare(b.startTime));
  }
  return [...baseSlots, ...override.slots].sort((a, b) => a.startTime.localeCompare(b.startTime));
}

function findSlotAtMinutes(slots: TimetableSlotRecord[], minutesOfDay: number): TimetableSlotRecord | null {
  for (const slot of slots) {
    const startMin = parseHHMMToMinutes(slot.startTime);
    const endMin = parseHHMMToMinutes(slot.endTime);
    if (startMin !== null && endMin !== null && minutesOfDay >= startMin && minutesOfDay < endMin) {
      return slot;
    }
  }
  return null;
}

function logSchoolGpsEvent(
  db: FocusDatabaseSchema,
  entry: Omit<SchoolGpsEventRecord, 'id' | 'occurredAt'> & { occurredAt?: string }
): void {
  if (!Array.isArray(db.schoolGpsEvents)) db.schoolGpsEvents = [];
  db.schoolGpsEvents.unshift({
    id: generateId('gps'),
    occurredAt: entry.occurredAt ?? new Date().toISOString(),
    ...entry,
  });
  if (db.schoolGpsEvents.length > 500) {
    db.schoolGpsEvents.length = 500;
  }
}

function pruneExpiredGpsSnapshots(
  db: FocusDatabaseSchema,
  org: OrganizationRecord,
  nowMs: number = Date.now()
): void {
  const retentionHours = org.geofenceConfig?.retentionHours ?? 24;
  const cutoffMs = nowMs - Math.max(1, retentionHours) * 3_600_000;
  for (const u of db.users) {
    if (u.organizationId === org.id && u.lastGpsVerification) {
      const checkedMs = Date.parse(u.lastGpsVerification.checkedAt);
      if (Number.isFinite(checkedMs) && checkedMs < cutoffMs) {
        delete u.lastGpsVerification;
      }
    }
  }
}

function buildStudentSchoolContext(
  db: FocusDatabaseSchema,
  org: OrganizationRecord,
  user: UserAccountRecord,
  nowMs: number = Date.now()
): StudentSchoolScheduleContext | null {
  if (org.domain !== 'school') return null;

  const geofence = org.geofenceConfig ?? createDefaultSchoolGeofenceConfig(org.name);
  const { dayOfWeek, dateKey, timeHHMM, minutesOfDay } = getOrgLocalTimeParts(org.timezone, nowMs);

  const orgTimetables = (db.timetables ?? []).filter((t) => t.organizationId === org.id);
  const orgLiveLessons = (db.liveLessonSessions ?? []).filter((l) => l.organizationId === org.id);

  const assignedClass =
    (user.structureId
      ? db.structures.find((s) => s.id === user.structureId && s.organizationId === org.id)
      : undefined) ?? null;

  const assignedTimetable =
    (user.structureId
      ? orgTimetables.find((t) => t.classStructureId === user.structureId && t.active) ??
        orgTimetables.find((t) => t.classStructureId === user.structureId)
      : undefined) ?? null;

  const todaySlots = resolveEffectiveDaySlots(assignedTimetable, dayOfWeek, dateKey);
  const currentSlot = findSlotAtMinutes(todaySlots, minutesOfDay);

  const activeLiveLesson =
    (user.structureId
      ? orgLiveLessons.find(
          (l) => l.classStructureId === user.structureId && l.status === 'active'
        )
      : undefined) ?? null;

  const myAttendanceEntry = activeLiveLesson?.attendance.find((a) => a.studentId === user.id);
  const myAttendanceStatus: StudentSchoolScheduleContext['myAttendanceStatus'] =
    myAttendanceEntry?.status ?? 'unverified';

  const retentionMs = Math.max(1, geofence.retentionHours ?? 24) * 3_600_000;
  const rawGps = user.lastGpsVerification;
  const freshGps =
    rawGps && Date.now() - Date.parse(rawGps.checkedAt) <= retentionMs ? rawGps : undefined;

  let eligibleToEarnNow = true;
  let eligibilityBlockReasonCode: string | undefined;

  if (user.role === 'school:student') {
    if (geofence.enforceLessonSchedule) {
      if (!assignedClass || !assignedTimetable || !assignedTimetable.active || !currentSlot) {
        eligibleToEarnNow = false;
        eligibilityBlockReasonCode = 'TIMETABLE_NO_LESSON';
      } else if (
        currentSlot.slotType === 'break' ||
        currentSlot.slotType === 'free_period' ||
        !currentSlot.pointsEligible
      ) {
        eligibleToEarnNow = false;
        eligibilityBlockReasonCode = 'TIMETABLE_BREAK_BLOCKED';
      }
    }
    if (eligibleToEarnNow && geofence.requireTeacherAuthorization) {
      if (!activeLiveLesson) {
        eligibleToEarnNow = false;
        eligibilityBlockReasonCode = 'TEACHER_AUTH_REQUIRED';
      } else if (
        myAttendanceStatus === 'absent' ||
        (activeLiveLesson.attendance.length > 0 && myAttendanceStatus !== 'present')
      ) {
        eligibleToEarnNow = false;
        eligibilityBlockReasonCode = 'ATTENDANCE_NOT_PRESENT';
      }
    }
    if (eligibleToEarnNow && geofence.enabled) {
      if (geofence.parentalConsentRequired && !user.parentalConsentConfirmed) {
        eligibleToEarnNow = false;
        eligibilityBlockReasonCode = 'PARENTAL_CONSENT_REQUIRED';
      } else if (!freshGps) {
        eligibleToEarnNow = false;
        eligibilityBlockReasonCode = 'GPS_VERIFICATION_REQUIRED';
      } else if (freshGps.status === 'permission_denied') {
        eligibleToEarnNow = false;
        eligibilityBlockReasonCode = 'GPS_PERMISSION_REQUIRED';
      } else if (freshGps.status === 'unavailable') {
        eligibleToEarnNow = false;
        eligibilityBlockReasonCode = 'GPS_UNAVAILABLE';
      } else if (freshGps.status === 'outside') {
        eligibleToEarnNow = false;
        eligibilityBlockReasonCode = 'GPS_OUTSIDE_RADIUS';
      } else if (
        nowMs - Date.parse(freshGps.checkedAt) >
        Math.max(30, geofence.staleLocationTimeoutSeconds ?? 120) * 1000
      ) {
        eligibleToEarnNow = false;
        eligibilityBlockReasonCode = 'GPS_VERIFICATION_REQUIRED';
      }
    }
  }

  const isStaff = isStaffOrAdmin(user.role);
  const authorizedIds = isStaff ? getAuthorizedStructureIds(db, user, org.id) : [];

  return {
    assignedClass,
    assignedTimetable,
    schoolDateKey: dateKey,
    schoolDayOfWeek: dayOfWeek,
    schoolTimeHHMM: timeHHMM,
    todaySlots,
    currentSlot,
    activeLiveLesson,
    myAttendanceStatus,
    eligibleToEarnNow,
    eligibilityBlockReasonCode,
    geofence,
    lastGpsVerification: freshGps
      ? {
          status: freshGps.status,
          distanceMeters: freshGps.distanceMeters,
          accuracyMeters: freshGps.accuracyMeters,
          checkedAt: freshGps.checkedAt,
        }
      : undefined,
    parentalConsentConfirmed: Boolean(user.parentalConsentConfirmed),
    timetables: isStaff ? orgTimetables : undefined,
    liveLessons: isStaff
      ? isFullOrgAdmin(user.role)
        ? orgLiveLessons
        : orgLiveLessons.filter((l) => authorizedIds.includes(l.classStructureId))
      : undefined,
    recentGpsEvents: isStaff
      ? (db.schoolGpsEvents ?? [])
          .filter(
            (ev) =>
              ev.organizationId === org.id &&
              (isFullOrgAdmin(user.role) ||
                !ev.classStructureId ||
                authorizedIds.includes(ev.classStructureId))
          )
          .slice(0, 60)
      : undefined,
  };
}

export interface OrganizationTenantIndex {
  organizationId: string;
  subdomain?: string;
  userIds: Set<string>;
  structureIds: Set<string>;
  storeItemIds: Set<string>;
  redemptionIds: Set<string>;
  taskIds: Set<string>;
  goalIds: Set<string>;
}

const STEP_UP_TTL_MS = 15 * 60 * 1000;

export class FocusBackendService {
  private readonly store: PersistentStateStore<FocusDatabaseSchema>;
  private readonly loginFailures = new Map<
    string,
    { count: number; firstAttemptMs: number; lockedUntilMs: number }
  >();
  private readonly resetRequestHistory = new Map<string, number[]>();
  private readonly tenantIndexes = new Map<string, OrganizationTenantIndex>();
  private readonly subdomainToOrgId = new Map<string, string>();
  private readonly sessionLastTouchMs = new Map<string, number>();

  private readonly emailDispatcher: (params: {
    to: string;
    type: TransactionalEmailType;
    variables: Record<string, string>;
  }) => Promise<EmailDeliveryResult>;

  constructor(
    store: PersistentStateStore<FocusDatabaseSchema>,
    options?: {
      emailDispatcher?: (params: {
        to: string;
        type: TransactionalEmailType;
        variables: Record<string, string>;
      }) => Promise<EmailDeliveryResult>;
      ephemeralRelationalMode?: boolean;
    }
  ) {
    this.store = store;
    this.emailDispatcher = options?.emailDispatcher ?? sendTransactionalEmail;
    const isRelationalStore =
      (store as { engine?: string; mode?: string }).engine === 'postgresql' &&
      (store as { engine?: string; mode?: string }).mode === 'relational';
    if (!options?.ephemeralRelationalMode && !isRelationalStore) {
      this.syncCuratedCatalogDefaults();
      this.migrateEnterpriseCollections();
    }
    this.rebuildTenantIndexes(this.store.read());
  }

  private ensureSecurityCollections(db: FocusDatabaseSchema): void {
    if (!Array.isArray(db.sessions)) db.sessions = [];
    if (!Array.isArray(db.invitations)) db.invitations = [];
    if (!Array.isArray(db.passwordResets)) db.passwordResets = [];
    if (!Array.isArray(db.emailVerifications)) db.emailVerifications = [];
    if (!Array.isArray(db.processedWebhookEvents)) db.processedWebhookEvents = [];
    if (!Array.isArray(db.auditLogs)) db.auditLogs = [];
    if (!Array.isArray(db.businessOnboardingInvites)) db.businessOnboardingInvites = [];
    if (!Array.isArray(db.orgAccessCodes)) db.orgAccessCodes = [];
  }

  private rebuildTenantIndexes(db: FocusDatabaseSchema): void {
    this.tenantIndexes.clear();
    this.subdomainToOrgId.clear();

    for (const org of db.organizations) {
      this.tenantIndexes.set(org.id, {
        organizationId: org.id,
        subdomain: org.customSubdomain,
        userIds: new Set(),
        structureIds: new Set(),
        storeItemIds: new Set(),
        redemptionIds: new Set(),
        taskIds: new Set(),
        goalIds: new Set(),
      });
      if (org.customSubdomain) {
        this.subdomainToOrgId.set(org.customSubdomain.toLowerCase(), org.id);
      }
    }

    for (const u of db.users) this.tenantIndexes.get(u.organizationId)?.userIds.add(u.id);
    for (const s of db.structures) this.tenantIndexes.get(s.organizationId)?.structureIds.add(s.id);
    for (const i of db.storeItems) this.tenantIndexes.get(i.organizationId)?.storeItemIds.add(i.id);
    for (const r of db.redemptions) this.tenantIndexes.get(r.organizationId)?.redemptionIds.add(r.id);
    for (const t of db.tasks ?? []) this.tenantIndexes.get(t.organizationId)?.taskIds.add(t.id);
    for (const g of db.goals ?? []) this.tenantIndexes.get(g.organizationId)?.goalIds.add(g.id);
  }

  private recordSecurityDenial(
    actorId: string,
    action: string,
    summary: string,
    targetId?: string,
    securityContext?: Record<string, string | number | boolean>
  ): void {
    try {
      this.store.update((draft) => {
        this.ensureSecurityCollections(draft);
        const actor = draft.users.find((u) => u.id === actorId);
        if (!actor) return;
        appendAudit(
          draft,
          actor,
          action,
          summary,
          actor.organizationId,
          targetId,
          { resourceType: 'security', securityContext }
        );
      });
    } catch {
      // Never mask original 403 error if secondary audit write encounters an issue
    }
  }

  private failAuthz(
    actorId: string,
    status: number,
    code: string,
    message: string,
    targetId?: string,
    securityContext?: Record<string, string | number | boolean>
  ): never {
    this.recordSecurityDenial(actorId, `SECURITY_${code}`, message, targetId, securityContext);
    throw new ApiHttpError(status, code, message);
  }

  private assertNotPlatformOwnerOnCustomerOps(
    actor: UserAccountRecord,
    resourceLabel: string,
    targetId?: string
  ): void {
    if (isPlatformAdmin(actor.role)) {
      this.failAuthz(
        actor.id,
        403,
        'PLATFORM_PRIVACY_BOUNDARY_DENIED',
        `Customer operational data privacy boundary: Platform Owner cannot access ${resourceLabel}.`,
        targetId,
        { resource: resourceLabel, boundary: 'platform_owner_privacy_wall' }
      );
    }
  }

  private resolveEffectiveOrgIdChecked(actor: UserAccountRecord, requestedOrgId?: string): string {
    try {
      return getEffectiveOrgId(actor, requestedOrgId);
    } catch (err) {
      if (err instanceof ApiHttpError && err.code === 'CROSS_ORG_DENIED') {
        this.recordSecurityDenial(
          actor.id,
          'SECURITY_CROSS_ORG_DENIED',
          `Blocked cross-organization access attempt toward ${requestedOrgId}`,
          requestedOrgId,
          { requestedOrgId: String(requestedOrgId ?? ''), actorOrgId: actor.organizationId }
        );
      } else if (err instanceof ApiHttpError && err.code === 'PLATFORM_PRIVACY_BOUNDARY_DENIED') {
        this.recordSecurityDenial(
          actor.id,
          'SECURITY_PLATFORM_PRIVACY_DENIED',
          `Blocked Platform Owner attempt to access customer operational org ${requestedOrgId}`,
          requestedOrgId,
          { requestedOrgId: String(requestedOrgId ?? ''), actorOrgId: actor.organizationId }
        );
      }
      throw err;
    }
  }

  private assertSuperAdminStepUp(
    db: FocusDatabaseSchema,
    actor: UserAccountRecord,
    sid?: string,
    stepUpPassword?: string
  ): void {
    const requireStepUp = db.platformSettings?.requireStepUpForSensitiveActions ?? true;
    if (!requireStepUp) return;

    const nowMs = Date.now();
    const session = sid ? (db.sessions ?? []).find((s) => s.id === sid && s.userId === actor.id && !s.revokedAt) : undefined;
    if (session?.stepUpVerifiedUntil && Date.parse(session.stepUpVerifiedUntil) > nowMs) {
      return;
    }
    if (typeof stepUpPassword === 'string' && stepUpPassword.length > 0 && actor.passwordHash) {
      if (verifyPassword(stepUpPassword, actor.passwordHash)) {
        if (session) {
          session.stepUpVerifiedUntil = new Date(nowMs + STEP_UP_TTL_MS).toISOString();
        }
        return;
      }
      throw new ApiHttpError(
        401,
        'STEP_UP_INVALID_PASSWORD',
        'Step-up password verification failed.'
      );
    }
    throw new ApiHttpError(
      403,
      'STEP_UP_REQUIRED',
      'Additional administrator password verification is required for this sensitive platform operation.'
    );
  }

  private getEffectiveSeatLimit(db: FocusDatabaseSchema, org: OrganizationRecord): number {
    return evaluateOrganizationEntitlements(db, org).effectiveSeatLimit;
  }

  private countActiveOrgSeats(
    db: FocusDatabaseSchema,
    organizationId: string,
    options?: { excludeUserId?: string }
  ): number {
    return db.users.filter(
      (u) =>
        u.organizationId === organizationId &&
        u.role !== 'platform:platform_admin' &&
        u.status === 'active' &&
        (!options?.excludeUserId || u.id !== options.excludeUserId)
    ).length;
  }

  private countPendingOrgInvitations(
    db: FocusDatabaseSchema,
    organizationId: string,
    nowMs: number = Date.now(),
    options?: { excludeUserId?: string }
  ): number {
    const userById = new Map<string, UserAccountRecord>();
    for (const u of db.users) {
      if (u.organizationId === organizationId) {
        userById.set(u.id, u);
      }
    }
    const countedUserIds = new Set<string>();
    const countedEmails = new Set<string>();
    let count = 0;

    for (const inv of db.invitations ?? []) {
      if (inv.organizationId !== organizationId) continue;
      if (inv.status !== 'pending' || inv.usedAt || inv.revokedAt) continue;
      const expMs = Date.parse(inv.expiresAt);
      if (Number.isFinite(expMs) && expMs <= nowMs) continue;
      if (options?.excludeUserId && inv.userId === options.excludeUserId) continue;

      const linkedUser = userById.get(inv.userId);
      if (linkedUser) {
        if (linkedUser.status !== 'invited' || linkedUser.role === 'platform:platform_admin') {
          continue;
        }
      }
      const normEmail = (inv.email ?? '').trim().toLowerCase();
      if (countedUserIds.has(inv.userId) || (normEmail && countedEmails.has(normEmail))) {
        continue;
      }
      countedUserIds.add(inv.userId);
      if (normEmail) countedEmails.add(normEmail);
      count += 1;
    }

    return count;
  }

  private countOccupiedSeats(
    db: FocusDatabaseSchema,
    organizationId: string,
    nowMs: number = Date.now(),
    options?: { excludeUserId?: string }
  ): number {
    return (
      this.countActiveOrgSeats(db, organizationId, options) +
      this.countPendingOrgInvitations(db, organizationId, nowMs, options)
    );
  }

  private countOnlineOrgUsers(
    db: FocusDatabaseSchema,
    organizationId: string,
    nowMs: number = Date.now()
  ): number {
    const activeMemberIds = new Set(
      db.users
        .filter(
          (u) =>
            u.organizationId === organizationId &&
            u.role !== 'platform:platform_admin' &&
            u.status === 'active'
        )
        .map((u) => u.id)
    );
    if (activeMemberIds.size === 0) return 0;

    const cutoffMs = nowMs - ONLINE_ACTIVITY_WINDOW_MS;
    const onlineUserIds = new Set<string>();
    for (const s of db.sessions ?? []) {
      if (s.organizationId !== organizationId) continue;
      if (s.revokedAt) continue;
      if (!activeMemberIds.has(s.userId)) continue;

      const expMs = Date.parse(s.expiresAt);
      const absMs = s.absoluteExpiresAt ? Date.parse(s.absoluteExpiresAt) : NaN;
      if (
        !Number.isFinite(expMs) ||
        expMs <= nowMs ||
        (Number.isFinite(absMs) && absMs <= nowMs)
      ) {
        continue;
      }

      const memTouchMs = this.sessionLastTouchMs.get(s.id) ?? 0;
      const persistedMs = Date.parse(s.lastSeenAt ?? s.renewedAt ?? s.createdAt);
      const lastActivityMs = Math.max(
        memTouchMs,
        Number.isFinite(persistedMs) ? persistedMs : 0
      );
      if (lastActivityMs >= cutoffMs) {
        onlineUserIds.add(s.userId);
      }
    }
    return onlineUserIds.size;
  }

  private touchSessionActivity(
    userId: string,
    sid: string,
    persistedLastSeenMs: number,
    nowMs: number
  ): void {
    this.sessionLastTouchMs.set(sid, nowMs);
    if (
      Number.isFinite(persistedLastSeenMs) &&
      nowMs - persistedLastSeenMs < SESSION_TOUCH_PERSIST_INTERVAL_MS
    ) {
      return;
    }
    const nowIso = new Date(nowMs).toISOString();
    void this.store
      .transact((draft) => {
        const s = (draft.sessions ?? []).find(
          (item) => item.id === sid && item.userId === userId && !item.revokedAt
        );
        if (s) {
          s.lastSeenAt = nowIso;
        }
      })
      .catch(() => {
        // Best-effort durable heartbeat persistence; live presence stays cached in sessionLastTouchMs
      });
  }

  private isPlatformVisibleCommercialActor(
    db: FocusDatabaseSchema,
    actorId?: string,
    actorRole?: AppRole
  ): boolean {
    if (actorId === 'system-automation' || actorId === 'system-webhook') return true;
    if (
      actorRole === 'platform:platform_admin' ||
      actorRole === 'work:owner' ||
      actorRole === 'school:admin'
    ) {
      return true;
    }
    if (actorId) {
      const user = db.users.find((u) => u.id === actorId);
      if (
        user &&
        (user.role === 'platform:platform_admin' ||
          user.role === 'work:owner' ||
          user.role === 'school:admin')
      ) {
        return true;
      }
    }
    return false;
  }

  private sanitizeCommercialActorName(
    db: FocusDatabaseSchema,
    actorId: string | undefined,
    actorName: string,
    actorRole?: AppRole
  ): string {
    return this.isPlatformVisibleCommercialActor(db, actorId, actorRole)
      ? actorName
      : '[redacted-tenant-member]';
  }

  private redactAuditEntriesForPlatformOwner(
    db: FocusDatabaseSchema,
    entries: AuditLogRecord[]
  ): AuditLogRecord[] {
    const nonOwnerUsers = db.users.filter(
      (u) =>
        u.role !== 'platform:platform_admin' &&
        u.role !== 'work:owner' &&
        u.role !== 'school:admin'
    );
    const nonOwnerEmails = new Set(nonOwnerUsers.map((u) => u.email.toLowerCase()));
    const nonOwnerNames = new Set(
      nonOwnerUsers
        .map((u) => (u.displayName ?? '').trim())
        .filter((name) => name.length >= 3)
    );
    const nonOwnerIds = new Set(nonOwnerUsers.map((u) => u.id));
    const commercialResourceTypes = new Set([
      'platform',
      'organization',
      'subscription',
      'plan',
      'contract',
      'payment',
      'business_invite',
      'security',
    ]);

    return entries.map((entry) => {
      const isNonOwnerActor =
        entry.actorRole !== 'platform:platform_admin' &&
        entry.actorRole !== 'work:owner' &&
        entry.actorRole !== 'school:admin';
      let sanitizedSummary = (entry.summary ?? '').replace(
        /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
        (match) => {
          const lower = match.toLowerCase();
          if (nonOwnerEmails.has(lower)) return '[redacted-tenant-member]';
          const matchedOwner = db.users.find(
            (u) =>
              u.email.toLowerCase() === lower &&
              (u.role === 'platform:platform_admin' ||
                u.role === 'work:owner' ||
                u.role === 'school:admin')
          );
          return matchedOwner ? match : '[redacted-email]';
        }
      );
      if (isNonOwnerActor) {
        for (const name of nonOwnerNames) {
          if (sanitizedSummary.includes(name)) {
            sanitizedSummary = sanitizedSummary.replace(
              new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'),
              '[redacted-tenant-member]'
            );
          }
        }
      }
      const safeTargetId =
        entry.targetId &&
        !nonOwnerIds.has(entry.targetId) &&
        (!entry.resourceType || commercialResourceTypes.has(entry.resourceType))
          ? entry.targetId
          : undefined;

      const { securityContext: _omittedSecCtx, ...rest } = entry;
      return {
        ...rest,
        actorId: isNonOwnerActor ? '[redacted-tenant-member]' : entry.actorId,
        actorEmail: isNonOwnerActor ? '[redacted-tenant-member]' : entry.actorEmail,
        targetId: safeTargetId,
        summary: isNonOwnerActor
          ? sanitizedSummary || `Tenant security event (${entry.action})`
          : sanitizedSummary,
      };
    });
  }

  private sanitizeInvitationSummary(db: FocusDatabaseSchema, inv: InvitationRecord) {
    const user = db.users.find((u) => u.id === inv.userId);
    const computedStatus: 'pending' | 'accepted' | 'revoked' | 'expired' =
      inv.status === 'revoked' || inv.revokedAt
        ? 'revoked'
        : inv.status === 'accepted' || inv.usedAt
        ? 'accepted'
        : Date.parse(inv.expiresAt) <= Date.now()
        ? 'expired'
        : 'pending';
    return {
      id: inv.id,
      userId: inv.userId,
      organizationId: inv.organizationId,
      email: inv.email,
      displayName: user?.displayName ?? inv.email,
      role: inv.role,
      structureId: inv.structureId ?? user?.structureId,
      adminPermissions: inv.adminPermissions ?? user?.adminPermissions,
      status: computedStatus,
      createdById: inv.createdById,
      createdAt: inv.createdAt,
      expiresAt: inv.expiresAt,
      usedAt: inv.usedAt,
      revokedAt: inv.revokedAt,
    };
  }

  private migrateEnterpriseCollections(): void {
    const db = this.store.read();
    const superAdmins = db.users
      .filter((u) => u.role === 'platform:platform_admin')
      .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));

    const configuredRootEmail = getOfficialRootOwnerEmail();
    const enforceOfficialEmail =
      process.env.ENFORCE_ROOT_OWNER_EMAIL === 'true' ||
      (process.env.NODE_ENV !== 'test' && !process.env.ALLOW_CUSTOM_ROOT_BOOTSTRAP_EMAIL);
    const configuredRootPassword = process.env.ROOT_PLATFORM_OWNER_PASSWORD?.trim();
    const configuredRootPasswordCheck = configuredRootPassword
      ? validatePasswordStrength(configuredRootPassword)
      : null;
    const hasValidEnvRootPassword =
      Boolean(configuredRootPassword) && Boolean(configuredRootPasswordCheck?.valid);
    if (configuredRootPassword && configuredRootPasswordCheck && !configuredRootPasswordCheck.valid) {
      console.warn(
        '[FOCUS Auth] ROOT_PLATFORM_OWNER_PASSWORD is set but does not meet minimum password strength requirements; root credential provisioning skipped.'
      );
    }
    const existingOfficialRoot = db.users.find(
      (u) => u.email.toLowerCase() === configuredRootEmail
    );
    const canSyncExistingRootRecord =
      Boolean(existingOfficialRoot) &&
      (hasValidEnvRootPassword || existingOfficialRoot!.role === 'platform:platform_admin');
    const unauthorizedRootUsers = db.users.some(
      (u) =>
        (enforceOfficialEmail && u.isRootSuperAdmin && u.email.toLowerCase() !== configuredRootEmail) ||
        (Boolean(u.identificationCode) &&
          (u.email.toLowerCase() !== OFFICIAL_ROOT_PLATFORM_OWNER_EMAIL ||
            u.role !== 'platform:platform_admin'))
    );
    const validRootExists = db.users.some(
      (u) =>
        u.role === 'platform:platform_admin' &&
        u.isRootSuperAdmin &&
        (!enforceOfficialEmail || u.email.toLowerCase() === configuredRootEmail)
    );
    const hasRootFlag = db.users.some((u) => u.role === 'platform:platform_admin' && u.isRootSuperAdmin);
    const needsEnvRootProvision =
      hasValidEnvRootPassword &&
      !existingOfficialRoot &&
      !validRootExists;
    const needsEnvRootSync =
      canSyncExistingRootRecord &&
      (existingOfficialRoot!.role !== 'platform:platform_admin' ||
        !existingOfficialRoot!.isRootSuperAdmin ||
        existingOfficialRoot!.status !== 'active' ||
        Boolean(existingOfficialRoot!.mustSetPassword) ||
        !existingOfficialRoot!.emailVerified ||
        (existingOfficialRoot!.email.toLowerCase() === OFFICIAL_ROOT_PLATFORM_OWNER_EMAIL &&
          (existingOfficialRoot!.identificationCode !== OFFICIAL_ROOT_PLATFORM_OWNER_IDENTIFICATION_CODE ||
            !existingOfficialRoot!.displayName?.trim() ||
            existingOfficialRoot!.displayName === 'Root Platform Owner')) ||
        (hasValidEnvRootPassword &&
          (!existingOfficialRoot!.passwordHash ||
            !verifyPassword(configuredRootPassword!, existingOfficialRoot!.passwordHash))));
    const needsRootAssign =
      unauthorizedRootUsers ||
      (superAdmins.length > 0 &&
        !hasRootFlag &&
        (!enforceOfficialEmail || superAdmins.some((u) => u.email.toLowerCase() === configuredRootEmail)));
    const needsAdminPermBackfill = db.users.some(
      (u) => u.role === 'work:admin' && !Array.isArray(u.adminPermissions)
    );
    const needsInviteStatus = (db.invitations ?? []).some((inv) => !inv.status);
    const needsPlatformConfig =
      !db.platformSettings ||
      !db.platformSettings.officialRootOwnerEmail ||
      !db.platformSettings.officialRootOwnerName ||
      !db.platformSettings.officialRootOwnerIdentificationCode ||
      db.platformSettings.trialEnabled === undefined ||
      db.platformSettings.allowManagerToAdminPromotion === undefined ||
      !Array.isArray(db.platformPlans) ||
      db.platformPlans.length === 0 ||
      db.platformPlans.some(
        (p) =>
          p.tier === 'growth' &&
          !p.updatedById &&
          Array.isArray(p.highlights) &&
          p.highlights.some((h) => h.includes('departments & branches'))
      );
    const needsAuditSeal = (db.auditLogs ?? []).some(
      (a) => typeof a.sequence !== 'number' || !a.entryHash
    );
    const needsWorkOrgDefaults = db.organizations.some(
      (o) => o.domain === 'work' && !o.workSchedule
    );

    if (
      !needsEnvRootProvision &&
      !needsEnvRootSync &&
      !needsRootAssign &&
      !needsAdminPermBackfill &&
      !needsInviteStatus &&
      !needsPlatformConfig &&
      !needsAuditSeal &&
      !needsWorkOrgDefaults
    ) {
      return;
    }

    this.store.update((draft) => {
      this.ensureSecurityCollections(draft);

      // 0. Strip any unauthorized ROOT flag or identificationCode outside verified platform admin identity
      for (const u of draft.users) {
        if (enforceOfficialEmail && u.isRootSuperAdmin && u.email.toLowerCase() !== configuredRootEmail) {
          u.isRootSuperAdmin = false;
        }
        if (
          u.identificationCode &&
          (u.email.toLowerCase() !== OFFICIAL_ROOT_PLATFORM_OWNER_EMAIL ||
            u.role !== 'platform:platform_admin')
        ) {
          delete u.identificationCode;
        }
      }

      // 0a. Preserve & verify existing official Root Platform Owner without creating duplicates.
      // Never promote a non-admin account solely by email unless ROOT_PLATFORM_OWNER_PASSWORD is set & verified.
      const existingDraftRoot = draft.users.find(
        (u) => u.email.toLowerCase() === configuredRootEmail
      );
      if (
        existingDraftRoot &&
        (hasValidEnvRootPassword || existingDraftRoot.role === 'platform:platform_admin')
      ) {
        let roleOrStatusFixed = false;
        let credentialsSynced = false;
        if (existingDraftRoot.role !== 'platform:platform_admin') {
          existingDraftRoot.role = 'platform:platform_admin';
          roleOrStatusFixed = true;
        }
        if (existingDraftRoot.domain !== 'platform') {
          existingDraftRoot.domain = 'platform';
          roleOrStatusFixed = true;
        }
        if (!existingDraftRoot.isRootSuperAdmin) {
          existingDraftRoot.isRootSuperAdmin = true;
          roleOrStatusFixed = true;
        }
        if (existingDraftRoot.status !== 'active') {
          existingDraftRoot.status = 'active';
          roleOrStatusFixed = true;
        }
        if (existingDraftRoot.mustSetPassword) {
          existingDraftRoot.mustSetPassword = false;
          roleOrStatusFixed = true;
        }
        if (!existingDraftRoot.emailVerified) {
          existingDraftRoot.emailVerified = true;
          roleOrStatusFixed = true;
        }
        if (existingDraftRoot.email.toLowerCase() === OFFICIAL_ROOT_PLATFORM_OWNER_EMAIL) {
          if (!existingDraftRoot.displayName?.trim() || existingDraftRoot.displayName === 'Root Platform Owner') {
            existingDraftRoot.displayName = OFFICIAL_ROOT_PLATFORM_OWNER_NAME;
            roleOrStatusFixed = true;
          }
          if (existingDraftRoot.identificationCode !== OFFICIAL_ROOT_PLATFORM_OWNER_IDENTIFICATION_CODE) {
            existingDraftRoot.identificationCode = OFFICIAL_ROOT_PLATFORM_OWNER_IDENTIFICATION_CODE;
            roleOrStatusFixed = true;
          }
        }
        if (
          hasValidEnvRootPassword &&
          (!existingDraftRoot.passwordHash ||
            !verifyPassword(configuredRootPassword!, existingDraftRoot.passwordHash))
        ) {
          existingDraftRoot.passwordHash = hashPassword(configuredRootPassword!);
          credentialsSynced = true;
        }
        if (roleOrStatusFixed || credentialsSynced) {
          appendAudit(
            draft,
            existingDraftRoot,
            credentialsSynced ? 'PLATFORM_ROOT_OWNER_CREDENTIALS_SYNCED' : 'PLATFORM_ROOT_OWNER_VERIFIED',
            credentialsSynced
              ? `Verified official Root Platform Owner (${configuredRootEmail}) identity and synced credentials from server environment secret`
              : `Verified official Root Platform Owner (${configuredRootEmail}) immutable role and active status`,
            existingDraftRoot.organizationId,
            existingDraftRoot.id,
            { resourceType: 'super_admin' }
          );
        }
      }

      // 0b. Server-side secure provisioning of official Root Platform Owner via env secret
      if (
        configuredRootPassword &&
        configuredRootPasswordCheck?.valid &&
        !draft.users.some((u) => u.role === 'platform:platform_admin' && u.isRootSuperAdmin) &&
        !draft.users.some((u) => u.email.toLowerCase() === configuredRootEmail)
      ) {
        const nowIso = new Date().toISOString();
        const rootOrgId = 'platform-root';
        const isOfficialRootEmail = configuredRootEmail === OFFICIAL_ROOT_PLATFORM_OWNER_EMAIL;
        const rootDisplayName = isOfficialRootEmail
          ? OFFICIAL_ROOT_PLATFORM_OWNER_NAME
          : 'Root Platform Owner';
        if (!draft.organizations.some((o) => o.id === rootOrgId)) {
          draft.organizations.push({
            id: rootOrgId,
            domain: 'work',
            ageGroupTier: 'university_adult',
            name: 'VANTA Platform Governance',
            tagline: 'Root Platform Administration Anchor',
            countryCode: 'US',
            currency: 'USD',
            timezone: 'UTC',
            brandAccent: '#D4AF37',
            subscriptionPlan: 'Platform Root',
            subscriptionStatus: 'active',
            accessBlocked: false,
            adminName: rootDisplayName,
            adminEmail: configuredRootEmail,
            contactPhone: '',
            monthlyPriceEstimate: 0,
            seatLimit: 10,
            pointsConfig: {
              pointsPerMinute: 1,
              dailyGoalBonus: 0,
              welcomeBonus: 0,
              requireReasonOnDeduct: true,
            },
            securityConfig: {
              allowSelfRegistration: false,
              sessionLockEnforced: true,
              strictPrivacyD308: true,
            },
            featuresConfig: {
              streaksEnabled: false,
              requireTaskApproval: false,
              allowGroupTasks: false,
            },
            interruptionPolicy: {
              mode: 'pause_and_register',
              gracePeriodSeconds: 5,
              maxInterruptionsPerSession: 3,
              autoCloseOnExceeded: false,
            },
            createdAt: nowIso,
          });
        }
        const rootAccount: UserAccountRecord = {
          id: generateId('usr'),
          email: configuredRootEmail,
          passwordHash: hashPassword(configuredRootPassword),
          displayName: rootDisplayName,
          domain: 'platform',
          organizationId: rootOrgId,
          role: 'platform:platform_admin',
          isRootSuperAdmin: true,
          identificationCode: isOfficialRootEmail
            ? OFFICIAL_ROOT_PLATFORM_OWNER_IDENTIFICATION_CODE
            : undefined,
          status: 'active',
          emailVerified: true,
          mustSetPassword: false,
          coinsBalance: 0,
          lifetimeCoinsEarned: 0,
          streakDays: 0,
          todayFocusedMinutes: 0,
          weeklyFocusedMinutes: 0,
          monthlyFocusedMinutes: 0,
          xpPoints: 0,
          level: 1,
          preferences: {
            dailyGoalMinutes: 60,
            weeklyGoalMinutes: 300,
            gentleBreakReminder: true,
            dailyGoalCelebration: false,
            weeklyDigestSummary: true,
            calmVisualDefault: false,
          },
          createdAt: nowIso,
        };
        draft.users.push(rootAccount);
        appendAudit(
          draft,
          rootAccount,
          'PLATFORM_ROOT_OWNER_PROVISIONED',
          `Provisioned official Root Platform Owner (${configuredRootEmail}) via secure server-side configuration`,
          rootOrgId,
          rootAccount.id,
          { resourceType: 'super_admin' }
        );
      }

      // 1. Identify and permanently anchor Original Root Super Admin without auto-promoting unauthorized accounts
      const draftSupers = draft.users
        .filter((u) => u.role === 'platform:platform_admin')
        .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
      let rootUser = draftSupers.find((u) => u.isRootSuperAdmin);
      if (!rootUser && draftSupers.length > 0) {
        const officialMatch = configuredRootEmail
          ? draftSupers.find((u) => u.email.toLowerCase() === configuredRootEmail)
          : undefined;
        rootUser = officialMatch ?? (!enforceOfficialEmail ? draftSupers[0] : undefined);
        if (rootUser) {
          rootUser.isRootSuperAdmin = true;
          if (rootUser.email.toLowerCase() === OFFICIAL_ROOT_PLATFORM_OWNER_EMAIL) {
            rootUser.emailVerified = true;
            rootUser.identificationCode = OFFICIAL_ROOT_PLATFORM_OWNER_IDENTIFICATION_CODE;
            if (!rootUser.displayName?.trim() || rootUser.displayName === 'Root Platform Owner') {
              rootUser.displayName = OFFICIAL_ROOT_PLATFORM_OWNER_NAME;
            }
          }
        }
      }

      // 2. Platform settings & configurable global plans
      if (!draft.platformSettings) {
        draft.platformSettings = {
          schemaVersion: 3,
          rootSuperAdminUserId: rootUser?.id,
          officialRootOwnerEmail: configuredRootEmail,
          officialRootOwnerName: OFFICIAL_ROOT_PLATFORM_OWNER_NAME,
          officialRootOwnerIdentificationCode: OFFICIAL_ROOT_PLATFORM_OWNER_IDENTIFICATION_CODE,
          platformName: 'VANTA Enterprise',
          supportEmail: rootUser?.email ?? configuredRootEmail,
          allowAdditionalSuperAdmins: true,
          requireStepUpForSensitiveActions: true,
          defaultSeatLimit: 100,
          sessionTtlDays: 7,
          trialEnabled: true,
          defaultTrialDays: 14,
          trialDefaultPlanTier: 'growth',
          trialSeatLimit: 25,
          allowManagerToAdminPromotion: true,
          defaultLanguage: 'en',
          allowSelfServeSignup: true,
          requireEmailVerification: false,
          mfaPolicy: 'recommended',
          dataRetentionDays: 365,
          featureControls: {
            freeTrialSignup: true,
            employeeSelfRewards: true,
            customBranding: true,
            apiWebhooks: false,
          },
          lastMigratedAt: new Date().toISOString(),
        };
      } else {
        if (!draft.platformSettings.officialRootOwnerEmail) {
          draft.platformSettings.officialRootOwnerEmail = configuredRootEmail;
        }
        if (!draft.platformSettings.officialRootOwnerName) {
          draft.platformSettings.officialRootOwnerName = OFFICIAL_ROOT_PLATFORM_OWNER_NAME;
        }
        if (!draft.platformSettings.officialRootOwnerIdentificationCode) {
          draft.platformSettings.officialRootOwnerIdentificationCode =
            OFFICIAL_ROOT_PLATFORM_OWNER_IDENTIFICATION_CODE;
        }
        if (!draft.platformSettings.rootSuperAdminUserId && rootUser?.id) {
          draft.platformSettings.rootSuperAdminUserId = rootUser.id;
        }
        if (!draft.platformSettings.schemaVersion || draft.platformSettings.schemaVersion < 3) {
          draft.platformSettings.schemaVersion = 3;
        }
        if (draft.platformSettings.trialEnabled === undefined) draft.platformSettings.trialEnabled = true;
        if (draft.platformSettings.defaultTrialDays === undefined) draft.platformSettings.defaultTrialDays = 14;
        if (draft.platformSettings.trialDefaultPlanTier === undefined) draft.platformSettings.trialDefaultPlanTier = 'growth';
        if (draft.platformSettings.trialSeatLimit === undefined) draft.platformSettings.trialSeatLimit = 25;
        if (draft.platformSettings.allowManagerToAdminPromotion === undefined) draft.platformSettings.allowManagerToAdminPromotion = true;
        if (!draft.platformSettings.defaultLanguage) draft.platformSettings.defaultLanguage = 'en';
        if (draft.platformSettings.allowSelfServeSignup === undefined) draft.platformSettings.allowSelfServeSignup = true;
        if (!draft.platformSettings.mfaPolicy) draft.platformSettings.mfaPolicy = 'recommended';
        if (!draft.platformSettings.dataRetentionDays) draft.platformSettings.dataRetentionDays = 365;
        if (!draft.platformSettings.featureControls) {
          draft.platformSettings.featureControls = {
            freeTrialSignup: true,
            employeeSelfRewards: true,
            customBranding: true,
            apiWebhooks: false,
          };
        }
        draft.platformSettings.lastMigratedAt = new Date().toISOString();
      }

      if (!Array.isArray(draft.platformPlans) || draft.platformPlans.length === 0) {
        draft.platformPlans = DEFAULT_PLATFORM_PLANS.map((p) => ({
          ...p,
          highlights: [...p.highlights],
        }));
      } else {
        for (const p of draft.platformPlans) {
          if (
            p.tier === 'growth' &&
            !p.updatedById &&
            Array.isArray(p.highlights) &&
            p.highlights.some((h) => h.includes('departments & branches'))
          ) {
            p.highlights = [...OFFICIAL_PLAN_MATRIX.growth.highlights];
          }
        }
      }

      // 3. Backfill Business Admin granular permissions safely (preserving legacy work:admin capabilities)
      for (const u of draft.users) {
        if (u.role === 'work:admin' && !Array.isArray(u.adminPermissions)) {
          u.adminPermissions = [...ALL_BUSINESS_ADMIN_PERMISSIONS];
        }
      }

      // 4. Backfill organization workSchedule safely
      for (const org of draft.organizations) {
        if (org.domain === 'work' && !org.workSchedule) {
          org.workSchedule = {
            workDays: [1, 2, 3, 4, 5],
            startTime: '08:30',
            endTime: '18:00',
            enforceSchedule: false,
          };
        }
      }

      // 5. Backfill invitation status
      for (const inv of draft.invitations ?? []) {
        if (!inv.status) {
          inv.status = inv.revokedAt ? 'revoked' : inv.usedAt ? 'accepted' : 'pending';
        }
      }

      // 6. Seal any legacy audit logs into an unbroken chronological SHA-256 hash chain
      if (draft.auditLogs.some((a) => typeof a.sequence !== 'number' || !a.entryHash)) {
        const chronological = [...draft.auditLogs].sort(
          (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)
        );
        let prevHash = 'GENESIS';
        let seq = 1;
        for (const item of chronological) {
          item.sequence = seq;
          item.prevHash = prevHash;
          item.entryHash = computeAuditEntryHash(item);
          prevHash = item.entryHash;
          seq += 1;
        }
        draft.auditLogs = chronological.reverse();
      }
    });
  }

  private issueServerSession(
    db: FocusDatabaseSchema,
    user: UserAccountRecord,
    options?: { rememberMe?: boolean }
  ): {
    sid: string;
    token: string;
    rememberMe: boolean;
    expiresAt: string;
    absoluteExpiresAt: string;
    cookieMaxAgeSeconds?: number;
  } {
    this.ensureSecurityCollections(db);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const rememberMe = Boolean(options?.rememberMe);
    const isRootPlatform = user.role === 'platform:platform_admin';

    const slidingTtlSeconds = rememberMe
      ? isRootPlatform
        ? ROOT_REMEMBER_ME_SLIDING_TTL_SECONDS
        : REMEMBER_ME_SLIDING_TTL_SECONDS
      : STANDARD_SESSION_TTL_SECONDS;
    const absoluteTtlSeconds = rememberMe
      ? isRootPlatform
        ? ROOT_REMEMBER_ME_MAX_ABSOLUTE_TTL_SECONDS
        : REMEMBER_ME_MAX_ABSOLUTE_TTL_SECONDS
      : STANDARD_SESSION_TTL_SECONDS;

    const expiresIso = new Date(nowMs + slidingTtlSeconds * 1000).toISOString();
    const absoluteExpiresIso = new Date(nowMs + absoluteTtlSeconds * 1000).toISOString();
    const sid = generateId('ses');

    // Prune expired or old revoked sessions to keep the store bounded
    if (db.sessions!.length > 500) {
      db.sessions = db.sessions!.filter(
        (s) => !s.revokedAt && Date.parse(s.expiresAt) > nowMs
      );
    }

    const sessionRecord: ServerSessionRecord = {
      id: sid,
      userId: user.id,
      organizationId: user.organizationId,
      domain: user.domain,
      role: user.role,
      rememberMe,
      createdAt: nowIso,
      expiresAt: expiresIso,
      absoluteExpiresAt: absoluteExpiresIso,
      renewedAt: nowIso,
      lastSeenAt: nowIso,
    };
    db.sessions!.unshift(sessionRecord);
    this.sessionLastTouchMs.set(sid, nowMs);

    const token = signAuthToken(
      {
        sid,
        userId: user.id,
        organizationId: user.organizationId,
        domain: user.domain,
        role: user.role,
      },
      slidingTtlSeconds
    );
    return {
      sid,
      token,
      rememberMe,
      expiresAt: expiresIso,
      absoluteExpiresAt: absoluteExpiresIso,
      cookieMaxAgeSeconds: rememberMe ? slidingTtlSeconds : undefined,
    };
  }

  private revokeUserSessions(db: FocusDatabaseSchema, userId: string, reason: string): void {
    this.ensureSecurityCollections(db);
    const nowIso = new Date().toISOString();
    for (const s of db.sessions!) {
      if (s.userId === userId && !s.revokedAt) {
        s.revokedAt = nowIso;
        s.revokedReason = reason;
        this.sessionLastTouchMs.delete(s.id);
      }
    }
  }

  private syncCuratedCatalogDefaults() {
    const db = this.store.read();
    const defaults = createInitialFocusDatabase();
    const defaultStoreById = new Map(defaults.storeItems.map((item) => [item.id, item]));
    const defaultOrgById = new Map(defaults.organizations.map((org) => [org.id, org]));
    const defaultStructById = new Map(defaults.structures.map((s) => [s.id, s]));

    const existingOrgs = db.organizations ?? [];
    const existingStructs = db.structures ?? [];
    const existingUsers = db.users ?? [];
    const existingFocusSessions = db.focusSessions ?? [];
    const existingStoreItems = db.storeItems ?? [];
    const existingRedemptions = db.redemptions ?? [];
    const existingLedger = db.ledger ?? [];
    const existingTasks = db.tasks ?? [];
    const existingGoals = db.goals ?? [];

    const needsSchemaArrays =
      !Array.isArray(db.tasks) ||
      !Array.isArray(db.goals) ||
      !Array.isArray(db.focusSessions) ||
      !Array.isArray(db.storeItems) ||
      !Array.isArray(db.sessions) ||
      !Array.isArray(db.invitations) ||
      !Array.isArray(db.passwordResets);
    const needsOrgBackfill = existingOrgs.some(
      (org) =>
        !org.interruptionPolicy ||
        !org.ageGroupTier ||
        !org.featuresConfig ||
        org.brandAccent === '#4F46E5' ||
        org.brandAccent === '#2563EB'
    );
    const needsStructBackfill =
      defaults.structures.some((s) => !existingStructs.some((ex) => ex.id === s.id)) ||
      existingStructs.some((ex) => {
        const seed = defaultStructById.get(ex.id);
        return Boolean(
          seed && ((seed.parentBranchId && !ex.parentBranchId) || (seed.leadUserId && !ex.leadUserId))
        );
      });
    const needsUserBackfill = defaults.users.some(
      (seedUser) => !existingUsers.some((u) => u.id === seedUser.id)
    );
    const needsSessionBackfill =
      defaults.focusSessions.some((s) => !existingFocusSessions.some((ex) => ex.id === s.id)) ||
      existingFocusSessions.some(
        (s) =>
          s.interruptionCount === undefined ||
          s.totalInterruptionSeconds === undefined ||
          s.unverifiedSecondsExcluded === undefined ||
          !Array.isArray(s.interruptions) ||
          !s.sessionMode
      );
    const needsTaskGoalBackfill =
      defaults.tasks.some((t) => !existingTasks.some((ex) => ex.id === t.id)) ||
      defaults.goals.some((g) => !existingGoals.some((ex) => ex.id === g.id)) ||
      defaults.redemptions.some((r) => !existingRedemptions.some((ex) => ex.id === r.id)) ||
      defaults.ledger.some((l) => !existingLedger.some((ex) => ex.id === l.id));
    const needsStoreUpdate =
      defaults.storeItems.some((item) => !existingStoreItems.some((existing) => existing.id === item.id)) ||
      existingStoreItems.some((existing) => {
        const seedMatch = defaultStoreById.get(existing.id);
        return Boolean(
          seedMatch &&
            (!existing.fulfillmentType ||
              !existing.providerType ||
              !existing.redemptionTerms ||
              existing.imageUrl !== seedMatch.imageUrl ||
              existing.category !== seedMatch.category)
        );
      });

    if (
      needsSchemaArrays ||
      needsOrgBackfill ||
      needsStructBackfill ||
      needsUserBackfill ||
      needsSessionBackfill ||
      needsTaskGoalBackfill ||
      needsStoreUpdate
    ) {
      this.store.update((draft) => {
        if (!Array.isArray(draft.organizations)) draft.organizations = [];
        if (!Array.isArray(draft.structures)) draft.structures = [];
        if (!Array.isArray(draft.users)) draft.users = [];
        if (!Array.isArray(draft.focusSessions)) draft.focusSessions = [];
        if (!Array.isArray(draft.storeItems)) draft.storeItems = [];
        if (!Array.isArray(draft.redemptions)) draft.redemptions = [];
        if (!Array.isArray(draft.ledger)) draft.ledger = [];
        if (!Array.isArray(draft.tasks)) draft.tasks = [];
        if (!Array.isArray(draft.goals)) draft.goals = [];
        this.ensureSecurityCollections(draft);

        for (const org of draft.organizations) {
          const seedOrg = defaultOrgById.get(org.id);
          if (!org.ageGroupTier) {
            org.ageGroupTier =
              seedOrg?.ageGroupTier ?? (org.domain === 'school' ? 'secondary' : 'university_adult');
          }
          if (org.brandAccent === '#4F46E5' || org.brandAccent === '#2563EB') {
            org.brandAccent = org.domain === 'school' ? '#065F46' : '#047857';
          }
          if (!org.featuresConfig) {
            org.featuresConfig = seedOrg?.featuresConfig ?? {
              streaksEnabled: true,
              requireTaskApproval: true,
              allowGroupTasks: true,
            };
          }
          if (!org.interruptionPolicy) {
            org.interruptionPolicy = seedOrg?.interruptionPolicy ?? {
              mode: 'pause_and_register',
              gracePeriodSeconds: 5,
              maxInterruptionsPerSession: 3,
              autoCloseOnExceeded: false,
            };
          }
        }

        const existingStructIds = new Set(draft.structures.map((s) => s.id));
        for (const seedStruct of defaults.structures) {
          if (!existingStructIds.has(seedStruct.id)) {
            draft.structures.push(seedStruct);
          }
        }
        for (const exStruct of draft.structures) {
          const seedStruct = defaultStructById.get(exStruct.id);
          if (seedStruct) {
            if (!exStruct.parentBranchId && seedStruct.parentBranchId) {
              exStruct.parentBranchId = seedStruct.parentBranchId;
            }
            if (!exStruct.leadUserId && seedStruct.leadUserId) {
              exStruct.leadUserId = seedStruct.leadUserId;
            }
          }
        }

        const existingUserIds = new Set(draft.users.map((u) => u.id));
        for (const seedUser of defaults.users) {
          if (!existingUserIds.has(seedUser.id)) {
            draft.users.push(seedUser);
          }
        }

        const existingSessionIds = new Set(draft.focusSessions.map((s) => s.id));
        for (const seedSess of defaults.focusSessions) {
          if (!existingSessionIds.has(seedSess.id)) {
            draft.focusSessions.push(seedSess);
          }
        }
        for (const sess of draft.focusSessions) {
          if (typeof sess.interruptionCount !== 'number') sess.interruptionCount = 0;
          if (typeof sess.totalInterruptionSeconds !== 'number') sess.totalInterruptionSeconds = 0;
          if (typeof sess.unverifiedSecondsExcluded !== 'number') sess.unverifiedSecondsExcluded = 0;
          if (!Array.isArray(sess.interruptions)) sess.interruptions = [];
          if (!sess.sessionMode) sess.sessionMode = 'focus';
        }

        const existingTaskIds = new Set(draft.tasks.map((t) => t.id));
        for (const seedTask of defaults.tasks) {
          if (!existingTaskIds.has(seedTask.id)) {
            draft.tasks.push(seedTask);
          }
        }

        const existingGoalIds = new Set(draft.goals.map((g) => g.id));
        for (const seedGoal of defaults.goals) {
          if (!existingGoalIds.has(seedGoal.id)) {
            draft.goals.push(seedGoal);
          }
        }

        const existingRedemptionIds = new Set(draft.redemptions.map((r) => r.id));
        for (const seedRed of defaults.redemptions) {
          if (!existingRedemptionIds.has(seedRed.id)) {
            draft.redemptions.push(seedRed);
          }
        }

        const existingLedgerIds = new Set(draft.ledger.map((l) => l.id));
        for (const seedLdg of defaults.ledger) {
          if (!existingLedgerIds.has(seedLdg.id)) {
            draft.ledger.push(seedLdg);
          }
        }

        for (const existing of draft.storeItems) {
          const seedMatch = defaultStoreById.get(existing.id);
          if (seedMatch && !existing.customEdited) {
            existing.fulfillmentType = existing.fulfillmentType ?? seedMatch.fulfillmentType;
            existing.providerType = existing.providerType ?? seedMatch.providerType;
            existing.redemptionTerms = existing.redemptionTerms ?? seedMatch.redemptionTerms;
            existing.expiresAt = existing.expiresAt ?? seedMatch.expiresAt;
            existing.exclusive = existing.exclusive ?? seedMatch.exclusive;
            existing.category = seedMatch.category;
            existing.imageUrl = seedMatch.imageUrl;
            existing.title = seedMatch.title;
            existing.description = seedMatch.description;
          }
        }

        const draftIds = new Set(draft.storeItems.map((i) => i.id));
        for (const item of defaults.storeItems) {
          if (!draftIds.has(item.id)) {
            draft.storeItems.push(item);
          }
        }
      });
    }

    // Non-destructive migration of subscription collections onto any pre-existing DB
    const subCheckDb = this.store.read();
    const defaultsForSubs = defaults;
    const needsSubscriptionMigration =
      !Array.isArray(subCheckDb.subscriptions) ||
      !Array.isArray(subCheckDb.subscriptionContracts) ||
      !Array.isArray(subCheckDb.subscriptionPayments) ||
      !Array.isArray(subCheckDb.subscriptionHistory) ||
      subCheckDb.organizations.some(
        (org) => !(subCheckDb.subscriptions ?? []).some((s) => s.organizationId === org.id)
      );

    if (needsSubscriptionMigration) {
      this.store.update((draft) => {
        if (!Array.isArray(draft.subscriptions)) draft.subscriptions = [];
        if (!Array.isArray(draft.subscriptionContracts)) draft.subscriptionContracts = [];
        if (!Array.isArray(draft.subscriptionPayments)) draft.subscriptionPayments = [];
        if (!Array.isArray(draft.subscriptionHistory)) draft.subscriptionHistory = [];

        const seedSubByOrg = new Map(
          (defaultsForSubs.subscriptions ?? []).map((s) => [s.organizationId, s])
        );
        const nowIso = new Date().toISOString();

        for (const org of draft.organizations) {
          if (org.accessBlocked === undefined) org.accessBlocked = false;
          const seedSub = seedSubByOrg.get(org.id);
          const primaryAdmin =
            draft.users.find(
              (u) =>
                u.organizationId === org.id &&
                (u.role === 'work:owner' || u.role === 'school:admin' || u.role === 'work:admin')
            ) ?? draft.users.find((u) => u.organizationId === org.id);

          if (!org.adminName) {
            org.adminName = seedSub?.adminName ?? primaryAdmin?.displayName ?? 'Organization Admin';
          }
          if (!org.adminEmail) {
            org.adminEmail = seedSub?.contactEmail ?? primaryAdmin?.email ?? 'admin@focusrewards.app';
          }
          if (!org.contactPhone) {
            org.contactPhone = seedSub?.contactPhone ?? '+1-555-0100';
          }

          if (!draft.subscriptions.some((s) => s.organizationId === org.id)) {
            const subRecord: TenantSubscriptionRecord = seedSub ?? {
              id: generateId('sub'),
              organizationId: org.id,
              organizationName: org.name,
              domain: org.domain,
              adminUserId: primaryAdmin?.id,
              adminName: org.adminName,
              contactEmail: org.adminEmail,
              contactPhone: org.contactPhone,
              planName: org.subscriptionPlan,
              planTier: org.domain === 'school' ? 'institutional' : 'enterprise',
              billingCycle: 'monthly',
              monthlyPriceUsd: org.monthlyPriceEstimate,
              contractPriceUsd: org.monthlyPriceEstimate,
              currency: org.currency,
              seatLimit: org.seatLimit,
              originalStartDate: org.createdAt,
              startDate: org.createdAt,
              endDate: addBillingCycleIso(Date.now(), 'monthly'),
              status: org.subscriptionStatus ?? 'active',
              accessBlocked: Boolean(org.accessBlocked),
              paymentStatus: 'paid',
              outstandingBalanceUsd: 0,
              blockWhenUnpaid: true,
              autoRenew: true,
              manualRenewalRequired: false,
              gracePeriodDays: 7,
              expirationNotificationsEnabled: true,
              notifiedThresholdsDays: [],
              lastPaymentDate: nowIso,
              nextBillingDate: addBillingCycleIso(Date.now(), 'monthly'),
              createdAt: org.createdAt,
              updatedAt: nowIso,
            };
            draft.subscriptions.push(subRecord);
          }
        }

        const existingContractIds = new Set(draft.subscriptionContracts.map((c) => c.id));
        for (const ctr of defaultsForSubs.subscriptionContracts ?? []) {
          if (
            !existingContractIds.has(ctr.id) &&
            !draft.subscriptionContracts.some((c) => c.organizationId === ctr.organizationId)
          ) {
            draft.subscriptionContracts.push(ctr);
          }
        }
        const existingPaymentIds = new Set(draft.subscriptionPayments.map((p) => p.id));
        for (const pay of defaultsForSubs.subscriptionPayments ?? []) {
          if (
            !existingPaymentIds.has(pay.id) &&
            !draft.subscriptionPayments.some((p) => p.organizationId === pay.organizationId)
          ) {
            draft.subscriptionPayments.push(pay);
          }
        }
        const existingHistIds = new Set(draft.subscriptionHistory.map((h) => h.id));
        for (const hist of defaultsForSubs.subscriptionHistory ?? []) {
          if (
            !existingHistIds.has(hist.id) &&
            !draft.subscriptionHistory.some((h) => h.organizationId === hist.organizationId)
          ) {
            draft.subscriptionHistory.push(hist);
          }
        }
      });
    }

    // Non-destructive migration of School Timetable & GPS Geofencing collections
    const schoolCheckDb = this.store.read();
    const needsSchoolTimetableGpsMigration =
      !Array.isArray(schoolCheckDb.timetables) ||
      !Array.isArray(schoolCheckDb.liveLessonSessions) ||
      !Array.isArray(schoolCheckDb.schoolGpsEvents) ||
      schoolCheckDb.organizations.some((org) => org.domain === 'school' && !org.geofenceConfig) ||
      schoolCheckDb.users.some(
        (u) => u.role === 'school:student' && u.parentalConsentConfirmed === undefined
      );

    if (needsSchoolTimetableGpsMigration) {
      this.store.update((draft) => {
        if (!Array.isArray(draft.timetables)) draft.timetables = [];
        if (!Array.isArray(draft.liveLessonSessions)) draft.liveLessonSessions = [];
        if (!Array.isArray(draft.schoolGpsEvents)) draft.schoolGpsEvents = [];

        const seedUserById = new Map(defaults.users.map((u) => [u.id, u]));

        for (const org of draft.organizations) {
          if (org.domain === 'school' && !org.geofenceConfig) {
            const seedOrg = defaultOrgById.get(org.id);
            org.geofenceConfig =
              seedOrg?.geofenceConfig ?? createDefaultSchoolGeofenceConfig(org.name);
          }
        }

        for (const exStruct of draft.structures) {
          const seedStruct = defaultStructById.get(exStruct.id);
          if (seedStruct) {
            if (!exStruct.gradeLabel && seedStruct.gradeLabel) {
              exStruct.gradeLabel = seedStruct.gradeLabel;
            }
            if (!exStruct.sectionLabel && seedStruct.sectionLabel) {
              exStruct.sectionLabel = seedStruct.sectionLabel;
            }
          }
        }

        for (const u of draft.users) {
          if (u.role === 'school:student') {
            const seedU = seedUserById.get(u.id);
            if (u.parentalConsentConfirmed === undefined) {
              u.parentalConsentConfirmed = seedU?.parentalConsentConfirmed ?? true;
            }
            if (!u.lastGpsVerification && seedU?.lastGpsVerification) {
              u.lastGpsVerification = seedU.lastGpsVerification;
            }
          }
        }

        if (draft.timetables.length === 0 && (defaults.timetables ?? []).length > 0) {
          draft.timetables.push(...(defaults.timetables ?? []));
        }
        if (draft.liveLessonSessions.length === 0 && (defaults.liveLessonSessions ?? []).length > 0) {
          draft.liveLessonSessions.push(...(defaults.liveLessonSessions ?? []));
        }
        if (draft.schoolGpsEvents.length === 0 && (defaults.schoolGpsEvents ?? []).length > 0) {
          draft.schoolGpsEvents.push(...(defaults.schoolGpsEvents ?? []));
        }
      });
    }
  }

  private syncSubscriptionsIfNeeded(nowMs: number = Date.now()): boolean {
    const db = this.store.read();
    const subs = db.subscriptions ?? [];
    const hasExpiredTempGrant = (db.temporaryEntitlementGrants ?? []).some(
      (g) => g.status === 'active' && Date.parse(g.expiresAt) <= nowMs
    );
    const needsWork =
      hasExpiredTempGrant ||
      subs.some((s) => {
        if (s.scheduledPlanChange) {
          const planEffMs = Date.parse(s.scheduledPlanChange.effectiveAt);
          if (Number.isFinite(planEffMs) && nowMs >= planEffMs) return true;
        }
        if (s.scheduledCancellationDate && s.status !== 'cancelled') {
          const schedMs = Date.parse(s.scheduledCancellationDate);
          if (Number.isFinite(schedMs) && nowMs >= schedMs) return true;
        }
        const endMs = Date.parse(s.endDate);
        if (!Number.isFinite(endMs)) return false;
        if (nowMs > endMs && (s.status === 'active' || s.status === 'trialing' || s.status === 'grace_period')) {
          return true;
        }
        if (s.expirationNotificationsEnabled && (s.status === 'active' || s.status === 'trialing') && endMs > nowMs) {
          const daysLeft = Math.ceil((endMs - nowMs) / 86_400_000);
          if ([30, 14, 7].some((t) => daysLeft <= t && !s.notifiedThresholdsDays.includes(t))) {
            return true;
          }
        }
        return false;
      });
    if (!needsWork) return false;
    return this.store.update((draft) => reconcileSubscriptionsInDb(draft, nowMs));
  }

  assertSessionPermitted(
    userId: string,
    sid?: string,
    options?: { allowBillingRecovery?: boolean }
  ): void {
    this.syncSubscriptionsIfNeeded();
    const db = this.store.read();
    if (!sid || sid.length < 8) {
      throw new ApiHttpError(
        401,
        'SESSION_REVOKED',
        'Session identifier is missing or invalidated. Please sign in again.'
      );
    }
    const session = (db.sessions ?? []).find((s) => s.id === sid && s.userId === userId);
    if (!session || session.revokedAt) {
      throw new ApiHttpError(
        401,
        'SESSION_REVOKED',
        'Your session has been revoked. Please sign in again.'
      );
    }
    const nowMs = Date.now();
    const expiresMs = Date.parse(session.expiresAt);
    const absMs = session.absoluteExpiresAt ? Date.parse(session.absoluteExpiresAt) : NaN;
    if (
      !Number.isFinite(expiresMs) ||
      expiresMs <= nowMs ||
      (Number.isFinite(absMs) && absMs <= nowMs)
    ) {
      throw new ApiHttpError(
        401,
        'SESSION_EXPIRED',
        'Your session has expired. Please sign in again.'
      );
    }
    const actor = db.users.find((u) => u.id === userId);
    if (!actor) {
      throw new ApiHttpError(401, 'USER_NOT_FOUND', 'Session account no longer exists.');
    }
    if (actor.status === 'suspended') {
      throw new ApiHttpError(403, 'ACCOUNT_SUSPENDED', 'Account suspended.');
    }
    if (actor.status === 'invited' || actor.mustSetPassword) {
      throw new ApiHttpError(
        403,
        'PASSWORD_SETUP_REQUIRED',
        'Please complete your account invitation setup before signing in.'
      );
    }
    if (session.role !== actor.role || session.organizationId !== actor.organizationId) {
      throw new ApiHttpError(
        401,
        'SESSION_INVALIDATED',
        'Account role or organization changed; please sign in again.'
      );
    }
    assertOrganizationAccessAllowed(db, actor, nowMs, options);
    const persistedLastSeenMs = Date.parse(
      session.lastSeenAt ?? session.renewedAt ?? session.createdAt
    );
    this.touchSessionActivity(userId, sid, persistedLastSeenMs, nowMs);
  }

  async restoreAndRenewSession(
    userId: string,
    sid: string,
    currentToken: string
  ): Promise<{
    token: string;
    renewed: boolean;
    rememberMe: boolean;
    expiresAt: string;
    cookieMaxAgeSeconds?: number;
    workspace: ReturnType<FocusBackendService['getWorkspaceForUser']>;
  }> {
    this.assertSessionPermitted(userId, sid, { allowBillingRecovery: true });

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    let finalToken = currentToken;
    let renewed = false;
    let rememberMe = false;
    let finalExpiresAt = nowIso;
    let cookieMaxAgeSeconds: number | undefined;

    await this.store.update((db) => {
      const session = (db.sessions ?? []).find((s) => s.id === sid && s.userId === userId);
      const actor = db.users.find((u) => u.id === userId);
      if (!session || !actor) return;
      session.lastSeenAt = nowIso;
      rememberMe = Boolean(session.rememberMe);
      finalExpiresAt = session.expiresAt;

      if (rememberMe) {
        const isRootPlatform = actor.role === 'platform:platform_admin';
        const slidingTtlSeconds = isRootPlatform
          ? ROOT_REMEMBER_ME_SLIDING_TTL_SECONDS
          : REMEMBER_ME_SLIDING_TTL_SECONDS;
        const absFallbackMs =
          Date.parse(session.createdAt) +
          (isRootPlatform
            ? ROOT_REMEMBER_ME_MAX_ABSOLUTE_TTL_SECONDS
            : REMEMBER_ME_MAX_ABSOLUTE_TTL_SECONDS) *
            1000;
        const absCapMs = session.absoluteExpiresAt
          ? Math.min(Date.parse(session.absoluteExpiresAt), absFallbackMs)
          : absFallbackMs;
        if (!session.absoluteExpiresAt) {
          session.absoluteExpiresAt = new Date(absCapMs).toISOString();
        }

        const lastRenewMs = Date.parse(session.renewedAt ?? session.createdAt);
        const remainingToCapSeconds = Math.floor((absCapMs - nowMs) / 1000);
        if (
          remainingToCapSeconds > 60 &&
          (!Number.isFinite(lastRenewMs) || nowMs - lastRenewMs >= SESSION_RENEWAL_MIN_INTERVAL_MS)
        ) {
          const nextTtlSeconds = Math.min(slidingTtlSeconds, remainingToCapSeconds);
          const nextExpiresIso = new Date(nowMs + nextTtlSeconds * 1000).toISOString();
          session.expiresAt = nextExpiresIso;
          session.renewedAt = nowIso;
          finalExpiresAt = nextExpiresIso;
          cookieMaxAgeSeconds = nextTtlSeconds;
          finalToken = signAuthToken(
            {
              sid: session.id,
              userId: actor.id,
              organizationId: actor.organizationId,
              domain: actor.domain,
              role: actor.role,
            },
            nextTtlSeconds
          );
          renewed = true;
        } else {
          cookieMaxAgeSeconds = Math.max(
            0,
            Math.floor((Date.parse(session.expiresAt) - nowMs) / 1000)
          );
        }
      }
    });

    const workspace = this.getWorkspaceForUser(userId, undefined, {
      allowBillingRecovery: true,
    });
    return {
      token: finalToken,
      renewed,
      rememberMe,
      expiresAt: finalExpiresAt,
      cookieMaxAgeSeconds,
      workspace,
    };
  }

  async logoutSession(sid: string, userId?: string): Promise<void> {
    if (!sid) return;
    this.sessionLastTouchMs.delete(sid);
    await this.store.update((db) => {
      this.ensureSecurityCollections(db);
      const nowIso = new Date().toISOString();
      for (const s of db.sessions!) {
        if (s.id === sid && (!userId || s.userId === userId) && !s.revokedAt) {
          s.revokedAt = nowIso;
          s.revokedReason = 'user_logout';
          this.sessionLastTouchMs.delete(s.id);
        }
      }
    });
  }

  async logoutAllSessions(userId: string): Promise<{ revokedCount: number }> {
    let revokedCount = 0;
    await this.store.update((db) => {
      this.ensureSecurityCollections(db);
      const nowIso = new Date().toISOString();
      for (const s of db.sessions!) {
        if (s.userId === userId && !s.revokedAt) {
          s.revokedAt = nowIso;
          s.revokedReason = 'user_logout_all';
          this.sessionLastTouchMs.delete(s.id);
          revokedCount += 1;
        }
      }
      const actor = db.users.find((u) => u.id === userId);
      if (actor) {
        appendAudit(
          db,
          actor,
          'AUTH_LOGOUT_ALL_SESSIONS',
          `Revoked ${revokedCount} active session(s) across all devices`,
          actor.organizationId,
          actor.id
        );
      }
    });
    return { revokedCount };
  }

  getPublicBootstrap(subdomainOrOrgSlug?: string) {
    const db = this.store.read();
    const businessOrgs = db.organizations.filter((o) => o.domain === 'work');
    const orgById = new Map(db.organizations.map((o) => [o.id, o]));
    const demoAuthEnabled = isDevPreviewAuthEnabled();
    const setupRequired = !db.users.some((u) => u.role === 'platform:platform_admin');

    const cleanSlug = (subdomainOrOrgSlug ?? '').trim().toLowerCase();
    const matchedOrg = cleanSlug
      ? businessOrgs.find(
          (o) =>
            o.customSubdomain?.toLowerCase() === cleanSlug ||
            o.id.toLowerCase() === cleanSlug
        )
      : undefined;

    const previewAccounts = demoAuthEnabled
      ? db.users
          .filter(
            (u) =>
              u.status === 'active' &&
              !u.mustSetPassword &&
              (u.domain === 'work' || u.domain === 'platform')
          )
          .slice(0, 8)
          .map((u) => ({
            id: u.id,
            role: u.role,
            domain: u.domain,
            displayName: u.displayName,
            organizationName:
              orgById.get(u.organizationId)?.name ??
              (u.domain === 'platform' ? 'Global VANTA Governance' : 'Business Workspace'),
            email: u.email,
          }))
      : [];

    const trialEnabled = db.platformSettings?.trialEnabled ?? true;

    return {
      setupRequired,
      demoAuthEnabled,
      matchedOrganizationId: matchedOrg?.id,
      trialEnabled,
      trialPolicy: {
        trialEnabled,
        defaultTrialDays: db.platformSettings?.defaultTrialDays ?? 14,
        trialDefaultPlanTier: db.platformSettings?.trialDefaultPlanTier ?? 'growth',
        trialSeatLimit: db.platformSettings?.trialSeatLimit ?? 25,
      },
      plans: getEffectivePlanCatalog(db),
      organizations: businessOrgs.map((o) => ({
        id: o.id,
        domain: o.domain,
        ageGroupTier: o.ageGroupTier ?? 'university_adult',
        name: o.name,
        tagline: o.tagline,
        logoUrl: o.logoUrl,
        customSubdomain: o.customSubdomain,
        currency: o.currency,
        timezone: o.timezone,
        brandAccent: o.brandAccent,
        subscriptionPlan: o.subscriptionPlan,
      })),
      previewAccounts,
    };
  }

  getUserById(userId: string): UserAccountRecord | undefined {
    return this.store.read().users.find((u) => u.id === userId);
  }

  async bootstrapInitialAdmin(input: {
    organizationName: string;
    displayName: string;
    email: string;
    password: string;
  }) {
    if (this.store.read().users.some((u) => u.role === 'platform:platform_admin')) {
      throw new ApiHttpError(
        409,
        'SETUP_ALREADY_COMPLETED',
        'Initial platform setup has already been completed.'
      );
    }

    const orgName = (input.organizationName ?? '').trim();
    const displayName = (input.displayName ?? '').trim();
    const email = (input.email ?? '').trim().toLowerCase();
    const passwordCheck = validatePasswordStrength(input.password);

    if (orgName.length < 2) {
      throw new ApiHttpError(400, 'INVALID_ORG_NAME', 'Company name must be at least 2 characters.');
    }
    if (displayName.length < 2) {
      throw new ApiHttpError(400, 'INVALID_NAME', 'Administrator name must be at least 2 characters.');
    }
    if (!email.includes('@') || email.length < 5) {
      throw new ApiHttpError(400, 'INVALID_EMAIL', 'Please enter a valid administrator email.');
    }
    const officialEmail = getOfficialRootOwnerEmail();
    const enforceOfficialEmail =
      process.env.ENFORCE_ROOT_OWNER_EMAIL === 'true' ||
      (process.env.NODE_ENV !== 'test' && !process.env.ALLOW_CUSTOM_ROOT_BOOTSTRAP_EMAIL);
    if (enforceOfficialEmail && email !== officialEmail) {
      throw new ApiHttpError(
        403,
        'UNAUTHORIZED_ROOT_OWNER_EMAIL',
        `Initial Root Platform Owner setup is restricted strictly to the official platform owner identity (${officialEmail}).`
      );
    }
    if (!passwordCheck.valid) {
      throw new ApiHttpError(400, 'WEAK_PASSWORD', passwordCheck.message ?? 'Password is too weak.');
    }

    const created = await this.store.update((db) => {
      this.ensureSecurityCollections(db);
      if (
        db.users.some((u) => u.role === 'platform:platform_admin') ||
        db.users.some((u) => u.email.toLowerCase() === email)
      ) {
        throw new ApiHttpError(
          409,
          'SETUP_ALREADY_COMPLETED',
          'Initial platform setup has already been completed.'
        );
      }

      const now = new Date().toISOString();
      const orgId = generateId('wrk');
      const structId = generateId('team');
      const adminId = generateId('usr');
      const subId = generateId('sub');
      const endIso = addBillingCycleIso(Date.now(), 'annual');

      const org: OrganizationRecord = {
        id: orgId,
        domain: 'work',
        ageGroupTier: 'university_adult',
        name: orgName,
        tagline: 'Enterprise productivity & rewards platform',
        countryCode: 'US',
        currency: 'USD',
        timezone: 'UTC',
        brandAccent: '#D4AF37',
        subscriptionPlan: 'Platform Root',
        subscriptionStatus: 'active',
        accessBlocked: false,
        adminName: displayName,
        adminEmail: email,
        contactPhone: '+1-555-0100',
        monthlyPriceEstimate: 0,
        seatLimit: 350,
        pointsConfig: {
          pointsPerMinute: 2,
          dailyGoalBonus: 40,
          welcomeBonus: 80,
          requireReasonOnDeduct: true,
        },
        securityConfig: {
          allowSelfRegistration: false,
          sessionLockEnforced: true,
          strictPrivacyD308: true,
        },
        featuresConfig: {
          streaksEnabled: true,
          requireTaskApproval: true,
          allowGroupTasks: true,
        },
        interruptionPolicy: {
          mode: 'pause_and_register',
          gracePeriodSeconds: 5,
          maxInterruptionsPerSession: 3,
          autoCloseOnExceeded: false,
        },
        createdAt: now,
      };
      db.organizations.push(org);

      db.structures.push({
        id: structId,
        organizationId: org.id,
        domain: 'work',
        structureType: 'department',
        name: 'Core Operations',
        leadUserId: adminId,
        active: true,
        participantCount: 1,
        weeklyAggregateMinutes: 0,
        goalParticipationRate: 100,
        healthyBreakRate: 100,
        createdAt: now,
      });

      const adminUser: UserAccountRecord = {
        id: adminId,
        email,
        passwordHash: hashPassword(input.password),
        displayName,
        domain: 'platform',
        organizationId: org.id,
        role: 'platform:platform_admin',
        isRootSuperAdmin: true,
        identificationCode:
          email === OFFICIAL_ROOT_PLATFORM_OWNER_EMAIL
            ? OFFICIAL_ROOT_PLATFORM_OWNER_IDENTIFICATION_CODE
            : undefined,
        structureId: structId,
        status: 'active',
        emailVerified: true,
        mustSetPassword: false,
        coinsBalance: 100,
        lifetimeCoinsEarned: 100,
        streakDays: 1,
        todayFocusedMinutes: 0,
        weeklyFocusedMinutes: 0,
        monthlyFocusedMinutes: 0,
        xpPoints: 200,
        level: 1,
        preferences: {
          dailyGoalMinutes: 90,
          weeklyGoalMinutes: 450,
          gentleBreakReminder: true,
          dailyGoalCelebration: true,
          weeklyDigestSummary: true,
          calmVisualDefault: false,
        },
        createdAt: now,
      };
      db.users.push(adminUser);

      if (!db.platformSettings) {
        db.platformSettings = {
          schemaVersion: 3,
          rootSuperAdminUserId: adminUser.id,
          officialRootOwnerEmail: officialEmail,
          officialRootOwnerName: OFFICIAL_ROOT_PLATFORM_OWNER_NAME,
          officialRootOwnerIdentificationCode: OFFICIAL_ROOT_PLATFORM_OWNER_IDENTIFICATION_CODE,
          platformName: 'VANTA Enterprise',
          supportEmail: adminUser.email,
          allowAdditionalSuperAdmins: true,
          requireStepUpForSensitiveActions: true,
          defaultSeatLimit: 100,
          sessionTtlDays: 7,
          trialEnabled: true,
          defaultTrialDays: 14,
          trialDefaultPlanTier: 'growth',
          trialSeatLimit: 25,
          allowManagerToAdminPromotion: true,
          defaultLanguage: 'en',
          allowSelfServeSignup: true,
          mfaPolicy: 'recommended',
          dataRetentionDays: 365,
          featureControls: {
            freeTrialSignup: true,
            employeeSelfRewards: true,
            customBranding: true,
            apiWebhooks: false,
          },
          lastMigratedAt: now,
        };
      } else {
        db.platformSettings.rootSuperAdminUserId = adminUser.id;
        db.platformSettings.officialRootOwnerEmail = officialEmail;
        db.platformSettings.officialRootOwnerName = OFFICIAL_ROOT_PLATFORM_OWNER_NAME;
        db.platformSettings.officialRootOwnerIdentificationCode =
          OFFICIAL_ROOT_PLATFORM_OWNER_IDENTIFICATION_CODE;
      }
      if (!Array.isArray(db.platformPlans) || db.platformPlans.length === 0) {
        db.platformPlans = DEFAULT_PLATFORM_PLANS.map((p) => ({
          ...p,
          highlights: [...p.highlights],
        }));
      }

      if (!Array.isArray(db.subscriptions)) db.subscriptions = [];
      db.subscriptions.push({
        id: subId,
        organizationId: org.id,
        organizationName: org.name,
        domain: 'work',
        adminUserId: adminUser.id,
        adminName: displayName,
        contactEmail: email,
        contactPhone: '+1-555-0100',
        planName: 'Platform Root Governance',
        planTier: 'enterprise',
        billingCycle: 'annual',
        monthlyPriceUsd: 0,
        contractPriceUsd: 0,
        currency: 'USD',
        seatLimit: 350,
        originalStartDate: now,
        startDate: now,
        endDate: endIso,
        status: 'active',
        accessBlocked: false,
        paymentStatus: 'paid',
        outstandingBalanceUsd: 0,
        blockWhenUnpaid: false,
        autoRenew: true,
        manualRenewalRequired: false,
        gracePeriodDays: 7,
        expirationNotificationsEnabled: false,
        notifiedThresholdsDays: [],
        lastPaymentDate: now,
        nextBillingDate: endIso,
        createdAt: now,
        updatedAt: now,
      });

      appendAudit(
        db,
        adminUser,
        'PLATFORM_BOOTSTRAP_ADMIN',
        `Completed initial platform setup for ${org.name} (${adminUser.email})`,
        org.id,
        adminUser.id
      );

      const { token } = this.issueServerSession(db, adminUser);
      return { userId: adminUser.id, token };
    });

    return {
      token: created.token,
      workspace: this.getWorkspaceForUser(created.userId, undefined, { allowBillingRecovery: true }),
    };
  }

  async login(
    emailRaw: string,
    password: string,
    mfaInput?: { totpCode?: string; recoveryCode?: string; rememberMe?: boolean }
  ) {
    this.syncSubscriptionsIfNeeded();
    const email = emailRaw.trim().toLowerCase();
    if (!email || !password) {
      throw new ApiHttpError(400, 'INVALID_INPUT', 'Email and password are required.');
    }

    const nowMs = Date.now();
    const failureState = this.loginFailures.get(email);
    if (failureState && failureState.lockedUntilMs > nowMs) {
      throw new ApiHttpError(
        429,
        'ACCOUNT_LOCKED',
        'Too many failed sign-in attempts. Please wait 15 minutes or reset your password.'
      );
    }

    const db = this.store.read();
    const user = db.users.find((u) => u.email.toLowerCase() === email);
    const passwordMatches =
      Boolean(user) &&
      user!.status !== 'invited' &&
      !user!.mustSetPassword &&
      Boolean(user!.passwordHash) &&
      verifyPassword(password, user!.passwordHash);

    if (!user || !passwordMatches) {
      const current =
        failureState && nowMs - failureState.firstAttemptMs <= LOGIN_FAILURE_WINDOW_MS
          ? failureState
          : { count: 0, firstAttemptMs: nowMs, lockedUntilMs: 0 };
      const nextCount = current.count + 1;
      const lockedUntilMs = nextCount >= LOGIN_MAX_FAILURES ? nowMs + LOGIN_LOCKOUT_MS : 0;
      this.loginFailures.set(email, {
        count: nextCount,
        firstAttemptMs: current.firstAttemptMs,
        lockedUntilMs,
      });

      if (user && (user.status === 'invited' || user.mustSetPassword)) {
        throw new ApiHttpError(
          403,
          'PASSWORD_SETUP_REQUIRED',
          'This account has not completed invitation password setup yet.'
        );
      }
      throw new ApiHttpError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    }

    if (user.status === 'suspended') {
      throw new ApiHttpError(
        403,
        'ACCOUNT_SUSPENDED',
        'This account has been suspended by your administrator.'
      );
    }
    assertOrganizationAccessAllowed(db, user, nowMs, { allowBillingRecovery: true });

    // Enforce platform email verification requirement when enabled (exempting protected Root Owner)
    if (
      db.platformSettings?.requireEmailVerification === true &&
      !user.emailVerified &&
      !user.isRootSuperAdmin
    ) {
      throw new ApiHttpError(
        403,
        'EMAIL_VERIFICATION_REQUIRED',
        'Email verification is required before signing in. Please verify your email address.'
      );
    }

    // Enforce TOTP MFA or single-use backup code when MFA is enabled on the account
    let matchedTotpStep: number | undefined;
    let consumedBackupHash: string | undefined;
    if (user.mfaEnabled) {
      const totpCandidate = (mfaInput?.totpCode ?? '').trim();
      const recoveryCandidate = (mfaInput?.recoveryCode ?? '').trim();
      if (!totpCandidate && !recoveryCandidate) {
        throw new ApiHttpError(
          403,
          'MFA_REQUIRED',
          'Multi-factor authentication code is required to complete sign-in.'
        );
      }

      let mfaValid = false;
      if (totpCandidate) {
        const decryptedSecret = decryptOpaqueSecret(user.mfaSecretEncrypted);
        if (decryptedSecret) {
          const check = verifyTotpCode(decryptedSecret, totpCandidate, {
            lastUsedStep: user.mfaLastUsedStep,
          });
          if (check.valid && typeof check.matchedStep === 'number') {
            mfaValid = true;
            matchedTotpStep = check.matchedStep;
          }
        }
      } else if (recoveryCandidate) {
        const normalizedRecovery = normalizeAccessCode(recoveryCandidate);
        const hashes = user.mfaBackupCodeHashes ?? [];
        const match = hashes.find((h) => verifyOpaqueSecret(normalizedRecovery, h));
        if (match) {
          mfaValid = true;
          consumedBackupHash = match;
        }
      }

      if (!mfaValid) {
        const current =
          failureState && nowMs - failureState.firstAttemptMs <= LOGIN_FAILURE_WINDOW_MS
            ? failureState
            : { count: 0, firstAttemptMs: nowMs, lockedUntilMs: 0 };
        const nextCount = current.count + 1;
        const lockedUntilMs = nextCount >= LOGIN_MAX_FAILURES ? nowMs + LOGIN_LOCKOUT_MS : 0;
        this.loginFailures.set(email, {
          count: nextCount,
          firstAttemptMs: current.firstAttemptMs,
          lockedUntilMs,
        });
        throw new ApiHttpError(
          401,
          'INVALID_MFA_CODE',
          'Invalid or already-used multi-factor authentication code.'
        );
      }
    }

    this.loginFailures.delete(email);

    const issued = await this.store.update((draft) => {
      const target = draft.users.find((u) => u.id === user.id)!;
      if (typeof matchedTotpStep === 'number') {
        target.mfaLastUsedStep = matchedTotpStep;
      }
      if (consumedBackupHash && Array.isArray(target.mfaBackupCodeHashes)) {
        target.mfaBackupCodeHashes = target.mfaBackupCodeHashes.filter(
          (h) => h !== consumedBackupHash
        );
        appendAudit(
          draft,
          target,
          'AUTH_MFA_BACKUP_CODE_USED',
          `Used single-use MFA backup recovery code (${target.mfaBackupCodeHashes.length} remaining)`,
          target.organizationId,
          target.id
        );
      }
      return this.issueServerSession(draft, target, {
        rememberMe: Boolean(mfaInput?.rememberMe),
      });
    });

    return {
      token: issued.token,
      rememberMe: issued.rememberMe,
      expiresAt: issued.expiresAt,
      cookieMaxAgeSeconds: issued.cookieMaxAgeSeconds,
      workspace: this.getWorkspaceForUser(user.id, undefined, { allowBillingRecovery: true }),
    };
  }

  async switchPreviewRole(role: AppRole) {
    if (!isDevPreviewAuthEnabled()) {
      throw new ApiHttpError(
        403,
        'DEMO_AUTH_DISABLED',
        'Preview role switching is disabled outside explicit development preview mode.'
      );
    }
    this.syncSubscriptionsIfNeeded();
    const db = this.store.read();
    const rolePriority: Record<AppRole, string> = {
      'school:student': 'usr-student-noa',
      'school:teacher': 'usr-teacher-daniel',
      'school:branch_admin': 'usr-school-branch-rina',
      'school:admin': 'usr-school-admin-maya',
      'work:employee': 'usr-work-emp-giorgi',
      'work:customer': 'usr-work-cust-elena',
      'work:manager': 'usr-work-mgr-tomer',
      'work:branch_admin': 'usr-work-owner-michal',
      'work:owner': 'usr-work-owner-michal',
      'work:admin': 'usr-work-admin-david',
      'platform:platform_admin': 'usr-super-admin-alex',
    };
    const preferredId = rolePriority[role];
    const target =
      db.users.find((u) => u.id === preferredId && u.status === 'active' && !u.mustSetPassword) ??
      db.users.find((u) => u.role === role && u.status === 'active' && !u.mustSetPassword);

    if (!target) {
      throw new ApiHttpError(
        404,
        'PREVIEW_ACCOUNT_NOT_FOUND',
        `No active account available for role ${role}.`
      );
    }
    assertOrganizationAccessAllowed(db, target, Date.now(), { allowBillingRecovery: true });

    const issued = await this.store.update((draft) => {
      const user = draft.users.find((u) => u.id === target.id)!;
      return this.issueServerSession(draft, user);
    });

    return {
      token: issued.token,
      workspace: this.getWorkspaceForUser(target.id, undefined, { allowBillingRecovery: true }),
    };
  }

  async register(input: {
    displayName: string;
    email: string;
    password: string;
    domain?: 'school' | 'work';
    role?: string;
    organizationId?: string;
  }) {
    this.syncSubscriptionsIfNeeded();
    const displayName = input.displayName.trim();
    const email = input.email.trim().toLowerCase();
    const passwordCheck = validatePasswordStrength(input.password);
    if (displayName.length < 2) {
      throw new ApiHttpError(400, 'INVALID_NAME', 'Display name must be at least 2 characters.');
    }
    if (!email.includes('@') || email.length < 5) {
      throw new ApiHttpError(400, 'INVALID_EMAIL', 'Please enter a valid email address.');
    }
    if (isReservedRootOwnerEmail(email)) {
      throw new ApiHttpError(
        403,
        'RESERVED_ROOT_OWNER_EMAIL',
        'This email is reserved for the verified Root Platform Owner and cannot be claimed via public registration.'
      );
    }
    if (!passwordCheck.valid) {
      throw new ApiHttpError(
        400,
        'WEAK_PASSWORD',
        passwordCheck.message ?? 'Password does not meet minimum strength requirements.'
      );
    }
    if (input.domain === 'school' || String(input.role ?? '').startsWith('school:')) {
      throw new ApiHttpError(
        403,
        'DOMAIN_UNAVAILABLE',
        'Active registration supports business and workplace organizations only.'
      );
    }
    if (
      input.role !== undefined &&
      input.role !== 'work:employee' &&
      input.role !== 'work:customer'
    ) {
      throw new ApiHttpError(
        403,
        'PRIVILEGE_ESCALATION_DENIED',
        'Self-registration cannot assign administrative, manager, owner, or platform roles.'
      );
    }
    const assignedRole: AppRole = input.role === 'work:customer' ? 'work:customer' : 'work:employee';

    const created = await this.store.update((db) => {
      this.ensureSecurityCollections(db);
      if (db.users.some((u) => u.email.toLowerCase() === email)) {
        throw new ApiHttpError(409, 'EMAIL_EXISTS', 'An account with this email already exists.');
      }
      const targetDomain: 'work' = 'work';
      const org =
        db.organizations.find(
          (o) => o.id === input.organizationId && o.domain === targetDomain
        ) ?? db.organizations.find((o) => o.domain === targetDomain);

      if (!org) {
        throw new ApiHttpError(404, 'ORG_NOT_FOUND', 'Business organization not found.');
      }
      const orgSub = (db.subscriptions ?? []).find((s) => s.organizationId === org.id);
      if (
        org.accessBlocked ||
        orgSub?.accessBlocked ||
        org.subscriptionStatus === 'suspended' ||
        org.subscriptionStatus === 'cancelled' ||
        org.subscriptionStatus === 'expired'
      ) {
        throw new ApiHttpError(
          403,
          'ORG_ACCESS_BLOCKED',
          'Registration is unavailable because this organization subscription is inactive or suspended.'
        );
      }
      if (!org.securityConfig.allowSelfRegistration) {
        throw new ApiHttpError(
          403,
          'SELF_REGISTRATION_DISABLED',
          'Self-registration is disabled for this organization.'
        );
      }
      const effectiveSeatLimit = this.getEffectiveSeatLimit(db, org);
      if (this.countOccupiedSeats(db, org.id) >= effectiveSeatLimit) {
        throw new ApiHttpError(
          403,
          'SEAT_LIMIT_EXCEEDED',
          'Organization seat limit has been reached. Contact your company administrator.'
        );
      }

      const defaultStructure =
        db.structures.find(
          (s) => s.organizationId === org.id && s.active && s.structureType !== 'storefront'
        ) ?? db.structures.find((s) => s.organizationId === org.id && s.active);
      const welcomeCoins = org.pointsConfig.welcomeBonus;
      const now = new Date().toISOString();
      const newUser: UserAccountRecord = {
        id: generateId('usr'),
        email,
        passwordHash: hashPassword(input.password),
        displayName,
        domain: targetDomain,
        organizationId: org.id,
        role: assignedRole,
        structureId: defaultStructure?.id,
        status: 'active',
        mustSetPassword: false,
        coinsBalance: welcomeCoins,
        lifetimeCoinsEarned: welcomeCoins,
        streakDays: 1,
        todayFocusedMinutes: 0,
        weeklyFocusedMinutes: 0,
        monthlyFocusedMinutes: 0,
        xpPoints: 100,
        level: 1,
        loyaltyTier: assignedRole === 'work:customer' ? 'Silver' : undefined,
        preferences: {
          dailyGoalMinutes: 90,
          weeklyGoalMinutes: 450,
          gentleBreakReminder: true,
          dailyGoalCelebration: true,
          weeklyDigestSummary: true,
          calmVisualDefault: false,
        },
        createdAt: now,
      };
      db.users.push(newUser);
      syncStructureParticipantCounts(db, org.id);
      this.rebuildTenantIndexes(db);
      appendLedger(db, {
        organizationId: org.id,
        domain: targetDomain,
        userId: newUser.id,
        userName: newUser.displayName,
        entryType: 'credit',
        source: 'welcome_bonus',
        amount: welcomeCoins,
        reason: `Welcome gift at ${org.name}`,
        actorId: newUser.id,
        actorName: newUser.displayName,
      });
      pushNotification(
        db,
        newUser.id,
        org.id,
        `Welcome to ${org.name}`,
        `Your account is ready with +${welcomeCoins} FocusCoins to explore the catalog.`,
        'system'
      );
      appendAudit(
        db,
        newUser,
        'USER_REGISTERED',
        `New ${newUser.role} registered: ${newUser.displayName}`,
        org.id,
        newUser.id
      );
      const { token } = this.issueServerSession(db, newUser);
      return { userId: newUser.id, token };
    });

    return {
      token: created.token,
      workspace: this.getWorkspaceForUser(created.userId),
    };
  }

  previewInvitation(rawToken: string) {
    const token = (rawToken ?? '').trim();
    if (!token || token.length < 12) {
      throw new ApiHttpError(400, 'INVALID_INVITATION', 'Invalid invitation link or token.');
    }
    const db = this.store.read();
    const tokenHash = hashOpaqueSecret(token);
    const nowMs = Date.now();
    const matched = (db.invitations ?? []).find(
      (i) => i.tokenHash === tokenHash && verifyOpaqueSecret(token, i.tokenHash)
    );
    if (!matched) {
      throw new ApiHttpError(404, 'INVALID_INVITATION', 'This invitation token is invalid or expired.');
    }
    if (matched.status === 'revoked' || matched.revokedAt) {
      throw new ApiHttpError(
        403,
        'INVITATION_REVOKED',
        'This invitation was revoked by an administrator and is no longer valid.'
      );
    }
    if (matched.usedAt || matched.status === 'accepted' || Date.parse(matched.expiresAt) <= nowMs) {
      throw new ApiHttpError(404, 'INVALID_INVITATION', 'This invitation token is invalid or expired.');
    }
    const user = db.users.find((u) => u.id === matched.userId);
    const org = db.organizations.find((o) => o.id === matched.organizationId);
    if (!user || !org || user.status === 'suspended') {
      throw new ApiHttpError(403, 'INVITATION_UNAVAILABLE', 'This invitation is no longer active.');
    }
    assertOrganizationAccessAllowed(db, user, nowMs, { allowBillingRecovery: isFullOrgAdmin(user.role) });
    return {
      valid: true,
      email: user.email,
      displayName: user.displayName,
      organizationName: org.name,
      role: user.role,
      expiresAt: matched.expiresAt,
    };
  }

  async acceptInvitation(rawToken: string, password: string) {
    const token = (rawToken ?? '').trim();
    if (!token || token.length < 12) {
      throw new ApiHttpError(400, 'INVALID_INVITATION', 'Invalid invitation link or token.');
    }
    const passwordCheck = validatePasswordStrength(password);
    if (!passwordCheck.valid) {
      throw new ApiHttpError(
        400,
        'WEAK_PASSWORD',
        passwordCheck.message ?? 'Password does not meet minimum strength requirements.'
      );
    }

    const result = await this.store.update((db) => {
      this.ensureSecurityCollections(db);
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const matched = db.invitations!.find((i) => verifyOpaqueSecret(token, i.tokenHash));
      if (!matched) {
        return {
          error: new ApiHttpError(
            404,
            'INVALID_INVITATION',
            'This invitation token is invalid or has already been used.'
          ),
        };
      }
      if (matched.status === 'revoked' || matched.revokedAt) {
        return {
          error: new ApiHttpError(
            403,
            'INVITATION_REVOKED',
            'This invitation was revoked by an administrator and cannot be accepted.'
          ),
        };
      }
      if (matched.usedAt || matched.status === 'accepted' || Date.parse(matched.expiresAt) <= nowMs) {
        return {
          error: new ApiHttpError(
            404,
            'INVALID_INVITATION',
            'This invitation token is invalid or has already been used.'
          ),
        };
      }
      const user = db.users.find((u) => u.id === matched.userId);
      const org = db.organizations.find((o) => o.id === matched.organizationId);
      if (!user || !org) {
        return {
          error: new ApiHttpError(404, 'USER_NOT_FOUND', 'Invited account no longer exists.'),
        };
      }
      if (user.status === 'suspended') {
        return {
          error: new ApiHttpError(403, 'ACCOUNT_SUSPENDED', 'This invited account was suspended.'),
        };
      }
      assertOrganizationAccessAllowed(db, user, nowMs, { allowBillingRecovery: isFullOrgAdmin(user.role) });

      const effectiveSeatLimit = this.getEffectiveSeatLimit(db, org);
      const activeSeatsBeforeAccept = this.countActiveOrgSeats(db, org.id, {
        excludeUserId: user.id,
      });
      if (activeSeatsBeforeAccept + 1 > effectiveSeatLimit) {
        return {
          error: new ApiHttpError(
            403,
            'SEAT_LIMIT_EXCEEDED',
            `Seat limit (${effectiveSeatLimit}) reached for ${org.name}. Ask your administrator to free a seat or expand the license before activating.`
          ),
        };
      }

      user.passwordHash = hashPassword(password);
      user.status = 'active';
      user.mustSetPassword = false;
      if (matched.structureId) {
        user.structureId = matched.structureId;
      }
      if (Array.isArray(matched.adminPermissions) && user.role === 'work:admin') {
        user.adminPermissions = sanitizeAdminPermissions(matched.adminPermissions);
      }
      matched.usedAt = nowIso;
      matched.status = 'accepted';
      for (const other of db.invitations!) {
        if (other.userId === user.id && !other.usedAt && !other.revokedAt) {
          other.usedAt = nowIso;
          other.status = 'accepted';
        }
      }

      this.loginFailures.delete(user.email.toLowerCase());
      this.revokeUserSessions(db, user.id, 'invitation_accepted');
      const { token: sessionToken } = this.issueServerSession(db, user);

      syncStructureParticipantCounts(db, org.id);
      this.rebuildTenantIndexes(db);

      pushNotification(
        db,
        user.id,
        org.id,
        `Welcome to ${org.name}`,
        'Your password has been configured and your account is now active.',
        'system'
      );
      appendAudit(
        db,
        user,
        'INVITATION_ACCEPTED',
        `Activated account via invitation (${user.email})`,
        org.id,
        user.id
      );

      return { userId: user.id, token: sessionToken };
    });

    if ('error' in result && result.error) {
      throw result.error;
    }

    return {
      token: result.token!,
      workspace: this.getWorkspaceForUser(result.userId!, undefined, { allowBillingRecovery: true }),
    };
  }

  listOrgInvitations(actorId: string, requestedOrgId?: string) {
    const db = this.store.read();
    const actor = db.users.find((u) => u.id === actorId);
    if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
    const canInvite =
      hasOrgAdminPermission(actor, 'manage_users') ||
      hasGranularPermission(actor, 'users:invite') ||
      Boolean(actor.customPermissions?.delegation?.canInviteEmployees);
    if (!canInvite) {
      this.failAuthz(
        actor.id,
        403,
        'PERMISSION_DENIED',
        'User and invitation management permission is required.'
      );
    }
    const orgId = this.resolveEffectiveOrgIdChecked(actor, requestedOrgId);
    return (db.invitations ?? [])
      .filter((inv) => inv.organizationId === orgId)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map((inv) => this.sanitizeInvitationSummary(db, inv));
  }

  async revokeInvitation(actorId: string, invitationId: string, requestedOrgId?: string) {
    const dbSnapshot = this.store.read();
    const actorSnap = dbSnapshot.users.find((u) => u.id === actorId);
    if (!actorSnap) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
    const canInvite =
      hasOrgAdminPermission(actorSnap, 'manage_users') ||
      hasGranularPermission(actorSnap, 'users:invite') ||
      Boolean(actorSnap.customPermissions?.delegation?.canInviteEmployees);
    if (!canInvite) {
      this.failAuthz(
        actorSnap.id,
        403,
        'PERMISSION_DENIED',
        'User and invitation management permission is required.'
      );
    }
    const orgId = this.resolveEffectiveOrgIdChecked(actorSnap, requestedOrgId);
    const invSnap = (dbSnapshot.invitations ?? []).find((i) => i.id === invitationId);
    if (!invSnap) {
      throw new ApiHttpError(404, 'INVITATION_NOT_FOUND', 'Invitation record not found.');
    }
    if (!isPlatformAdmin(actorSnap.role) && invSnap.organizationId !== orgId) {
      this.failAuthz(
        actorSnap.id,
        403,
        'CROSS_ORG_DENIED',
        'Cross-organization invitation revocation denied.',
        invitationId
      );
    }

    await this.store.update((db) => {
      this.ensureSecurityCollections(db);
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
      const inv = (db.invitations ?? []).find((i) => i.id === invitationId);
      if (!inv) throw new ApiHttpError(404, 'INVITATION_NOT_FOUND', 'Invitation record not found.');
      if (inv.usedAt || inv.status === 'accepted') {
        throw new ApiHttpError(409, 'INVITATION_ALREADY_ACCEPTED', 'This invitation was already accepted.');
      }
      const nowIso = new Date().toISOString();
      inv.status = 'revoked';
      inv.revokedAt = nowIso;
      inv.revokedById = actor.id;

      appendAudit(
        db,
        actor,
        'INVITATION_REVOKED',
        `Revoked pending invitation for ${inv.email}`,
        inv.organizationId,
        inv.id,
        { resourceType: 'invitation' }
      );
    });

    return {
      invitations: this.listOrgInvitations(actorId, requestedOrgId),
      workspace: this.getWorkspaceForUser(actorId, requestedOrgId),
    };
  }

  async requestPasswordReset(emailRaw: string) {
    const email = emailRaw.trim().toLowerCase();
    if (!email.includes('@') || email.length < 5) {
      throw new ApiHttpError(400, 'INVALID_EMAIL', 'Please enter a valid email address.');
    }

    const nowMs = Date.now();
    const recentTimestamps = (this.resetRequestHistory.get(email) ?? []).filter(
      (ts) => nowMs - ts < 60 * 60 * 1000
    );
    if (recentTimestamps.length >= RESET_REQUEST_LIMIT_PER_HOUR) {
      throw new ApiHttpError(
        429,
        'RESET_RATE_LIMITED',
        'Too many password recovery attempts. Please try again later.'
      );
    }
    recentTimestamps.push(nowMs);
    this.resetRequestHistory.set(email, recentTimestamps);

    let issuedCode: { email: string; displayName: string; code: string; platformName: string } | null = null;
    await this.store.update((db) => {
      this.ensureSecurityCollections(db);
      const user = db.users.find((u) => u.email.toLowerCase() === email);
      if (!user || user.status !== 'active' || user.mustSetPassword) {
        return;
      }

      // Invalidate any prior unused recovery codes for this user
      for (const existing of db.passwordResets) {
        if (existing.userId === user.id && !existing.used) {
          existing.used = true;
        }
      }

      const code = generateNumericCode();
      db.passwordResets.push({
        id: generateId('rst'),
        codeHash: hashOpaqueSecret(code),
        userId: user.id,
        email: user.email,
        createdAt: nowMs,
        expiresAt: nowMs + PASSWORD_RESET_TTL_MS,
        attempts: 0,
        maxAttempts: PASSWORD_RESET_MAX_ATTEMPTS,
        used: false,
      });
      issuedCode = {
        email: user.email,
        displayName: user.displayName,
        code,
        platformName: db.platformSettings?.platformName ?? 'VANTA',
      };
    });

    if (issuedCode) {
      const target = issuedCode as { email: string; displayName: string; code: string; platformName: string };
      void this.emailDispatcher({
        to: target.email,
        type: 'password_recovery',
        variables: {
          platformName: target.platformName,
          recipientName: target.displayName,
          recoveryCode: target.code,
        },
      });
    }

    return {
      accepted: true,
      message: 'If an eligible account exists for this email, a single-use recovery code has been issued.',
    };
  }

  async resetPassword(emailRaw: string, recoveryCode: string, newPassword: string) {
    const email = emailRaw.trim().toLowerCase();
    const cleanCode = recoveryCode.trim();
    if (!email.includes('@') || !cleanCode) {
      throw new ApiHttpError(400, 'INVALID_INPUT', 'Email and recovery code are required.');
    }
    const passwordCheck = validatePasswordStrength(newPassword);
    if (!passwordCheck.valid) {
      throw new ApiHttpError(
        400,
        'WEAK_PASSWORD',
        passwordCheck.message ?? 'New password does not meet minimum strength requirements.'
      );
    }

    const outcome = await this.store.update((db) => {
      this.ensureSecurityCollections(db);
      const now = Date.now();
      const record = db.passwordResets
        .filter(
          (r) =>
            r.email.toLowerCase() === email &&
            r.expiresAt > now &&
            (!r.used || r.attempts >= r.maxAttempts)
        )
        .sort((a, b) => b.createdAt - a.createdAt)[0];

      if (!record) {
        return {
          error: new ApiHttpError(400, 'INVALID_RESET_CODE', 'Invalid or expired recovery code.'),
        };
      }
      if (record.attempts >= record.maxAttempts) {
        record.used = true;
        return {
          error: new ApiHttpError(
            429,
            'RESET_ATTEMPTS_EXCEEDED',
            'Maximum recovery code verification attempts exceeded. Please request a new code.'
          ),
        };
      }
      if (!verifyOpaqueSecret(cleanCode, record.codeHash)) {
        record.attempts += 1;
        return {
          error: new ApiHttpError(400, 'INVALID_RESET_CODE', 'Invalid or expired recovery code.'),
        };
      }

      const user = db.users.find((u) => u.id === record.userId);
      if (!user) {
        return {
          error: new ApiHttpError(404, 'USER_NOT_FOUND', 'User not found.'),
        };
      }
      if (user.status === 'suspended') {
        return {
          error: new ApiHttpError(403, 'ACCOUNT_SUSPENDED', 'This account has been suspended.'),
        };
      }

      user.passwordHash = hashPassword(newPassword);
      if (user.status === 'invited') {
        user.status = 'active';
      }
      user.mustSetPassword = false;
      record.used = true;
      for (const r of db.passwordResets) {
        if (r.userId === user.id && !r.used) {
          r.used = true;
        }
      }

      this.loginFailures.delete(user.email.toLowerCase());
      this.revokeUserSessions(db, user.id, 'password_reset');

      pushNotification(
        db,
        user.id,
        user.organizationId,
        'Password Updated',
        'Your VANTA account password was updated and all prior sessions were signed out.',
        'system'
      );
      appendAudit(
        db,
        user,
        'PASSWORD_RESET',
        `Password updated via recovery code and active sessions revoked`,
        user.organizationId,
        user.id
      );

      return { ok: true };
    });

    if (outcome.error) {
      throw outcome.error;
    }
    return { reset: true };
  }

  getWorkspaceForUser(
    userId: string,
    selectedOrgIdForSuperAdmin?: string,
    options?: { allowBillingRecovery?: boolean }
  ) {
    this.syncSubscriptionsIfNeeded();
    const db = this.store.read();
    const actor = db.users.find((u) => u.id === userId);
    if (!actor) {
      throw new ApiHttpError(401, 'USER_NOT_FOUND', 'Session account no longer exists.');
    }
    if (actor.status === 'suspended') {
      throw new ApiHttpError(403, 'ACCOUNT_SUSPENDED', 'Account suspended.');
    }
    assertOrganizationAccessAllowed(db, actor, Date.now(), options);

    const effectiveOrgId = this.resolveEffectiveOrgIdChecked(actor, selectedOrgIdForSuperAdmin);
    const organization =
      db.organizations.find((o) => o.id === effectiveOrgId) ??
      db.organizations.find((o) => o.id === actor.organizationId);
    if (!organization) {
      throw new ApiHttpError(404, 'ORG_NOT_FOUND', 'Organization not found.');
    }

    const isSuperAdmin = isPlatformAdmin(actor.role);
    const isOrgAdmin = isFullOrgAdmin(actor.role) && !actor.customPermissions?.teamScopedOnly;
    const isLead = isScopedLead(actor.role) || Boolean(actor.customPermissions?.teamScopedOnly);
    const canManageRewards =
      hasOrgAdminPermission(actor, 'manage_rewards') ||
      hasGranularPermission(actor, 'rewards:create') ||
      hasGranularPermission(actor, 'rewards:edit') ||
      hasGranularPermission(actor, 'rewards:manage_inventory');
    const canManageUsers =
      hasOrgAdminPermission(actor, 'manage_users') ||
      hasGranularPermission(actor, 'users:view') ||
      hasGranularPermission(actor, 'users:invite') ||
      hasGranularPermission(actor, 'users:assign_roles') ||
      Boolean(
        actor.customPermissions?.delegation?.canInviteEmployees ||
          actor.customPermissions?.delegation?.canGenerateEmployeeCodes ||
          actor.customPermissions?.delegation?.canPromoteToManager ||
          actor.customPermissions?.delegation?.canAssignPermissions
      );
    const canManageTeams =
      hasOrgAdminPermission(actor, 'manage_teams') ||
      hasGranularPermission(actor, 'org:manage_teams');
    const canManageRedemptions =
      hasOrgAdminPermission(actor, 'manage_redemptions') ||
      hasGranularPermission(actor, 'rewards:approve_redemptions');
    const canManagePoints = hasGranularPermission(actor, 'rewards:manage_points');
    const canViewAnalytics =
      isSuperAdmin ||
      isBusinessOwner(actor.role) ||
      isLead ||
      hasOrgAdminPermission(actor, 'view_analytics') ||
      hasGranularPermission(actor, 'analytics:view_team') ||
      hasGranularPermission(actor, 'analytics:view_org');
    const canViewAudit =
      isSuperAdmin ||
      isBusinessOwner(actor.role) ||
      hasOrgAdminPermission(actor, 'view_audit') ||
      hasGranularPermission(actor, 'org:view_audit');
    const hasStaffView =
      isStaffOrAdmin(actor.role) ||
      canManageRewards ||
      canManageRedemptions ||
      canManagePoints ||
      canManageUsers ||
      canManageTeams;
    const scopedOnly = !isOrgAdmin && (isLead || hasStaffView);

    // Strict D-3.08 self-only focus sessions & events: NEVER expose other users' sessions!
    const mySessions = db.focusSessions
      .filter((s) => s.userId === actor.id)
      .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
    const activeSession =
      mySessions.find((s) => s.status === 'active' || s.status === 'paused') ?? null;
    const activeSessionEvents = activeSession
      ? db.focusEvents
          .filter((e) => e.sessionId === activeSession.id && e.userId === actor.id)
          .sort((a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt))
      : [];

    const authorizedStructureIds = getAuthorizedStructureIds(db, actor, organization.id);

    // Tenant-scoped structures
    const structures = db.structures.filter((s) => s.organizationId === organization.id);

    // Tenant-scoped store items (reward-admin or owner sees full org catalog; others see eligible active rewards)
    const orgStoreItems = db.storeItems.filter((item) => item.organizationId === organization.id);
    const storeItems = canManageRewards
      ? orgStoreItems
      : orgStoreItems.filter((item) => isRewardVisibleToMember(item, actor));

    // Redemptions: self vs staff management (leads strictly scoped to authorized branches/teams/classrooms)
    const myRedemptions = db.redemptions
      .filter((r) => r.userId === actor.id && r.organizationId === organization.id)
      .sort((a, b) => Date.parse(b.requestedAt) - Date.parse(a.requestedAt));

    const orgUsersAll = db.users.filter((u) => u.organizationId === organization.id);
    const leadScopedUserIds = new Set(
      orgUsersAll
        .filter(
          (u) =>
            (u.role === 'school:student' ||
              u.role === 'work:employee' ||
              u.role === 'work:customer') &&
            Boolean(u.structureId) &&
            authorizedStructureIds.includes(u.structureId!)
        )
        .map((u) => u.id)
    );

    const orgRedemptions = hasStaffView
      ? db.redemptions
          .filter(
            (r) =>
              r.organizationId === organization.id &&
              (!scopedOnly || leadScopedUserIds.has(r.userId))
          )
          .sort((a, b) => Date.parse(b.requestedAt) - Date.parse(a.requestedAt))
      : [];

    // Ledger: self vs staff activity
    const myLedger = db.ledger
      .filter((l) => l.userId === actor.id)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

    const orgLedger = hasStaffView
      ? db.ledger
          .filter(
            (l) =>
              l.organizationId === organization.id &&
              (!scopedOnly || leadScopedUserIds.has(l.userId))
          )
          .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      : [];

    // Tasks & Goals (strictly tenant + scope filtered)
    const orgTasksAll = (db.tasks ?? []).filter((t) => t.organizationId === organization.id);
    const tasks = orgTasksAll
      .filter((t) => {
        if (isOrgAdmin) return true;
        if (scopedOnly) {
          return (
            t.createdById === actor.id ||
            t.assignedToUserId === actor.id ||
            (Boolean(t.structureId) && authorizedStructureIds.includes(t.structureId!))
          );
        }
        return (
          t.assignedToUserId === actor.id ||
          t.createdById === actor.id ||
          (t.scope === 'group' && Boolean(actor.structureId) && t.structureId === actor.structureId)
        );
      })
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

    const orgGoalsAll = (db.goals ?? []).filter((g) => g.organizationId === organization.id);
    const goals = orgGoalsAll
      .filter((g) => {
        if (isOrgAdmin) return true;
        if (scopedOnly) {
          return (
            g.scope === 'organization' ||
            g.ownerUserId === actor.id ||
            g.createdById === actor.id ||
            (Boolean(g.structureId) && authorizedStructureIds.includes(g.structureId!))
          );
        }
        return (
          g.scope === 'organization' ||
          g.ownerUserId === actor.id ||
          g.createdById === actor.id ||
          (g.scope === 'group' && Boolean(actor.structureId) && g.structureId === actor.structureId)
        );
      })
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

    // Challenges (tenant-scoped)
    const challenges = db.challenges.filter((c) => c.organizationId === organization.id);

    // Notifications (strictly self-only)
    const notifications = db.notifications
      .filter((n) => n.userId === actor.id)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

    const leaderboard: Array<{
      userId: string;
      displayName: string;
      role: AppRole;
      streakDays: number;
      weeklyFocusedMinutes: number;
      level: number;
      coinsBalance?: number;
    }> = [];

    // Scoped Roster (Teachers, Team Managers, Branch Admins see scoped members; Org Admins see all org members)
    const teacherRoster = hasStaffView
      ? orgUsersAll
          .filter((u) => {
            const isMemberRole =
              organization.domain === 'school'
                ? u.role === 'school:student'
                : u.role === 'work:employee' || u.role === 'work:customer';
            if (!isMemberRole) return false;
            if (!scopedOnly) return true;
            return Boolean(u.structureId) && authorizedStructureIds.includes(u.structureId!);
          })
          .map((u) => ({
            id: u.id,
            displayName: u.displayName,
            email: u.email,
            role: u.role,
            structureId: u.structureId,
            coinsBalance: u.coinsBalance,
            streakDays: u.streakDays,
            weeklyFocusedMinutes: u.weeklyFocusedMinutes,
            level: u.level,
            loyaltyTier: u.loyaltyTier,
            status: u.status,
          }))
      : [];

    // Personal Analytics (Real persisted sessions, tasks, goals, ledger — zero fabricated baselines)
    const nowMs = Date.now();
    const todayStartMs = startOfUtcDayMs(nowMs);
    const weekStartMs = startOfUtcDayMs(nowMs - 6 * 86_400_000);
    const prevWeekStartMs = startOfUtcDayMs(nowMs - 13 * 86_400_000);
    const prevWeekEndMs = weekStartMs - 1;
    const monthStartMs = startOfUtcDayMs(nowMs - 29 * 86_400_000);

    const isFocusSession = (s: FocusSessionRecord) => (s.sessionMode ?? 'focus') === 'focus';
    const completedPersonalFocus = mySessions.filter(
      (s) => s.status === 'completed' && isFocusSession(s)
    );
    const sessionsInLast7d = completedPersonalFocus.filter(
      (s) => Date.parse(s.startedAt) >= weekStartMs
    );
    const sessionsInPrev7d = completedPersonalFocus.filter((s) => {
      const t = Date.parse(s.startedAt);
      return t >= prevWeekStartMs && t <= prevWeekEndMs;
    });
    const sessionsInLast30d = completedPersonalFocus.filter(
      (s) => Date.parse(s.startedAt) >= monthStartMs
    );

    const minutesLast7dFromSessions = Math.round(
      sessionsInLast7d.reduce((sum, s) => sum + s.elapsedFocusedSeconds / 60, 0)
    );
    const minutesPrev7dFromSessions = Math.round(
      sessionsInPrev7d.reduce((sum, s) => sum + s.elapsedFocusedSeconds / 60, 0)
    );
    const minutesLast30dFromSessions = Math.round(
      sessionsInLast30d.reduce((sum, s) => sum + s.elapsedFocusedSeconds / 60, 0)
    );

    const verifiedMinutesToday = actor.todayFocusedMinutes;
    const verifiedMinutesThisWeek = Math.max(actor.weeklyFocusedMinutes, minutesLast7dFromSessions);
    const verifiedMinutesThisMonth = Math.max(actor.monthlyFocusedMinutes, minutesLast30dFromSessions);
    const verifiedMinutesPreviousWeekBaseline = minutesPrev7dFromSessions;
    const selfComparisonDeltaPct =
      verifiedMinutesPreviousWeekBaseline > 0
        ? Math.round(
            ((minutesLast7dFromSessions - verifiedMinutesPreviousWeekBaseline) /
              verifiedMinutesPreviousWeekBaseline) *
              100
          )
        : 0;

    const avgSessionMinutes =
      completedPersonalFocus.length > 0
        ? Math.round(
            completedPersonalFocus.reduce((sum, s) => sum + s.elapsedFocusedSeconds / 60, 0) /
              completedPersonalFocus.length
          )
        : 0;
    const interruptionsThisWeek = mySessions
      .filter((s) => Date.parse(s.startedAt) >= weekStartMs)
      .reduce((sum, s) => sum + (s.interruptionCount ?? 0), 0);
    const totalAwaySecondsThisWeek = mySessions
      .filter((s) => Date.parse(s.startedAt) >= weekStartMs)
      .reduce((sum, s) => sum + (s.totalInterruptionSeconds ?? 0), 0);
    const dailyGoalCompletionPct = Math.min(
      100,
      Math.round((verifiedMinutesToday / Math.max(1, actor.preferences.dailyGoalMinutes)) * 100)
    );
    const weeklyGoalCompletionPct = Math.min(
      100,
      Math.round((verifiedMinutesThisWeek / Math.max(1, actor.preferences.weeklyGoalMinutes)) * 100)
    );
    const consistencyScorePct =
      completedPersonalFocus.length > 0 || actor.streakDays > 0
        ? Math.min(
            100,
            Math.round(Math.min(1, actor.streakDays / 7) * 50 + weeklyGoalCompletionPct * 0.5)
          )
        : 0;

    const myRelevantTasks = tasks.filter(
      (t) =>
        t.assignedToUserId === actor.id ||
        t.createdById === actor.id ||
        (t.scope === 'group' && Boolean(actor.structureId) && t.structureId === actor.structureId)
    );
    const tasksCompletedCount = myRelevantTasks.filter((t) => t.status === 'completed').length;
    const tasksPendingCount = myRelevantTasks.filter(
      (t) => t.status === 'todo' || t.status === 'in_progress' || t.status === 'pending_approval'
    ).length;
    const tasksOverdueCount = myRelevantTasks.filter(
      (t) =>
        Boolean(t.dueAt) &&
        Date.parse(t.dueAt!) < nowMs &&
        t.status !== 'completed' &&
        t.status !== 'cancelled'
    ).length;
    const taskCompletionRatePct =
      myRelevantTasks.length > 0
        ? Math.round((tasksCompletedCount / myRelevantTasks.length) * 100)
        : 0;

    const myTasksCompletedCurrWeek = myRelevantTasks.filter(
      (t) => t.status === 'completed' && t.completedAt && Date.parse(t.completedAt) >= weekStartMs
    ).length;
    const myTasksCompletedPrevWeek = myRelevantTasks.filter((t) => {
      if (t.status !== 'completed' || !t.completedAt) return false;
      const ms = Date.parse(t.completedAt);
      return ms >= prevWeekStartMs && ms <= prevWeekEndMs;
    }).length;

    const goalsAchievedCount = goals.filter((g) => g.status === 'completed').length;
    const coinsEarnedThisWeek = myLedger
      .filter((l) => l.entryType === 'credit' && Date.parse(l.createdAt) >= weekStartMs)
      .reduce((sum, l) => sum + l.amount, 0);
    const coinsSpentThisWeek = myLedger
      .filter((l) => l.entryType === 'debit' && Date.parse(l.createdAt) >= weekStartMs)
      .reduce((sum, l) => sum + l.amount, 0);

    const dailySeries: PersonalAnalyticsSummary['dailySeries'] = [];
    for (let offset = 6; offset >= 0; offset--) {
      const dayMs = todayStartMs - offset * 86_400_000;
      const dateStr = toUtcDayKey(dayMs);
      const daySessions = completedPersonalFocus.filter(
        (s) => toUtcDayKey(s.startedAt) === dateStr
      );
      const focusedMinutes = Math.round(
        daySessions.reduce((sum, s) => sum + s.elapsedFocusedSeconds / 60, 0)
      );
      const tasksCompletedOnDay = myRelevantTasks.filter(
        (t) => t.status === 'completed' && t.completedAt && toUtcDayKey(t.completedAt) === dateStr
      ).length;
      dailySeries.push({
        date: dateStr,
        dayIndex: 6 - offset,
        focusedMinutes,
        goalMinutes: actor.preferences.dailyGoalMinutes,
        tasksCompleted: tasksCompletedOnDay,
      });
    }

    const personalAnalytics: PersonalAnalyticsSummary = {
      verifiedMinutesToday,
      verifiedMinutesThisWeek,
      verifiedMinutesThisMonth,
      verifiedMinutesPreviousWeekBaseline,
      selfComparisonDeltaPct,
      avgSessionMinutes,
      completedSessionsThisWeek: sessionsInLast7d.length,
      completedSessionsThisMonth: sessionsInLast30d.length,
      interruptionsThisWeek,
      totalAwaySecondsThisWeek,
      dailyGoalCompletionPct,
      weeklyGoalCompletionPct,
      consistencyScorePct,
      recentRedemptionsCount: myRedemptions.length,
      tasksCompletedCount,
      tasksPendingCount,
      tasksOverdueCount,
      taskCompletionRatePct,
      goalsAchievedCount,
      goalsTotalCount: goals.length,
      coinsEarnedThisWeek,
      coinsSpentThisWeek,
      dailySeries,
      weeklyComparison: {
        currentMinutes: minutesLast7dFromSessions,
        previousMinutes: minutesPrev7dFromSessions,
        currentTasks: myTasksCompletedCurrWeek,
        previousTasks: myTasksCompletedPrevWeek,
      },
    };

    // Aggregate Org Analytics for Staff / Admins (Strictly scoped when scopedOnly)
    let orgAnalytics: OrgAnalyticsSummary | null = null;
    if (hasStaffView) {
      const scopedMembers = scopedOnly
        ? orgUsersAll.filter((u) => leadScopedUserIds.has(u.id))
        : orgUsersAll;
      const scopedStructures = scopedOnly
        ? structures.filter((s) => authorizedStructureIds.includes(s.id))
        : structures;
      const scopedSessions = db.focusSessions.filter(
        (s) =>
          s.organizationId === organization.id &&
          isFocusSession(s) &&
          (!scopedOnly || leadScopedUserIds.has(s.userId))
      );
      const totalInterruptionsCount = scopedSessions.reduce(
        (sum, s) => sum + (s.interruptionCount ?? 0),
        0
      );
      const totalAwaySec = scopedSessions.reduce(
        (sum, s) => sum + (s.totalInterruptionSeconds ?? 0),
        0
      );
      const storeItemById = new Map(orgStoreItems.map((i) => [i.id, i]));
      const catAgg = new Map<string, { count: number; coinsSpent: number }>();
      for (const r of orgRedemptions) {
        const category = storeItemById.get(r.rewardId)?.category ?? 'Other';
        const cur = catAgg.get(category) ?? { count: 0, coinsSpent: 0 };
        cur.count += 1;
        cur.coinsSpent += r.coinCost;
        catAgg.set(category, cur);
      }
      const totalCohortMinutesFromSessions = Math.round(
        scopedSessions
          .filter((s) => s.status === 'completed' && Date.parse(s.startedAt) >= weekStartMs)
          .reduce((sum, s) => sum + s.elapsedFocusedSeconds / 60, 0)
      );
      const totalCohortMinutes = Math.max(
        totalCohortMinutesFromSessions,
        scopedMembers.reduce((sum, m) => sum + m.weeklyFocusedMinutes, 0)
      );

      // Real 7-day trend from persisted focusSessions (no artificial weights!)
      const weeklyTrend: OrgAnalyticsSummary['weeklyTrend'] = [];
      for (let offset = 6; offset >= 0; offset--) {
        const dayMs = todayStartMs - offset * 86_400_000;
        const dateStr = toUtcDayKey(dayMs);
        const daySessions = scopedSessions.filter((s) => toUtcDayKey(s.startedAt) === dateStr);
        weeklyTrend.push({
          dayIndex: 6 - offset,
          date: dateStr,
          minutes: Math.round(
            daySessions
              .filter((s) => s.status === 'completed')
              .reduce((sum, s) => sum + s.elapsedFocusedSeconds / 60, 0)
          ),
          interruptions: daySessions.reduce((sum, s) => sum + (s.interruptionCount ?? 0), 0),
        });
      }

      orgAnalytics = {
        activeUsersCount: scopedMembers.filter((m) => m.status === 'active').length,
        totalMembersCount: scopedMembers.length,
        verifiedFocusHoursTotal: Number((totalCohortMinutes / 60).toFixed(1)),
        totalSessionsCompleted: scopedSessions.filter((s) => s.status === 'completed').length,
        totalInterruptionsCount,
        avgInterruptionSeconds:
          totalInterruptionsCount > 0 ? Math.round(totalAwaySec / totalInterruptionsCount) : 0,
        totalRedemptionsCount: orgRedemptions.length,
        fulfilledRedemptionsCount: orgRedemptions.filter((r) => r.status === 'fulfilled').length,
        pendingRedemptionsCount: orgRedemptions.filter(
          (r) => r.status === 'requested' || r.status === 'approved' || r.status === 'ready'
        ).length,
        participationRatePct:
          scopedStructures.length > 0
            ? Math.round(
                scopedStructures.reduce((sum, st) => sum + st.goalParticipationRate, 0) /
                  scopedStructures.length
              )
            : 0,
        categoryBreakdown: Array.from(catAgg.entries()).map(([category, stats]) => ({
          category,
          count: stats.count,
          coinsSpent: stats.coinsSpent,
        })),
        weeklyTrend,
      };
    }

    const entitlements = evaluateOrganizationEntitlements(db, organization, nowMs);

    const advancedAnalytics =
      hasStaffView && canViewAnalytics
        ? this.computeAdvancedAnalyticsFromDb(db, actor, {
            orgId: organization.id,
            preset: entitlements.featureMap.full_analytics_center ? 'month' : 'week',
          })
        : null;

    // Admin Users, Invitations, Access Codes & Audit Logs (Strictly permission-filtered)
    const adminUsers =
      canManageUsers || canManageTeams || isSuperAdmin
        ? (isSuperAdmin ? db.users : orgUsersAll).map(sanitizeUser)
        : [];

    const orgInvitations =
      canManageUsers || hasGranularPermission(actor, 'users:invite') || Boolean(actor.customPermissions?.delegation?.canInviteEmployees)
        ? (db.invitations ?? [])
            .filter((inv) => inv.organizationId === organization.id)
            .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
            .map((inv) => this.sanitizeInvitationSummary(db, inv))
        : [];

    const canViewAccessCodes =
      isSuperAdmin ||
      isBusinessOwner(actor.role) ||
      hasGranularPermission(actor, 'users:invite') ||
      Boolean(actor.customPermissions?.delegation?.canGenerateEmployeeCodes);
    const orgAccessCodes: OrgAccessCodeSummary[] = canViewAccessCodes
      ? (db.orgAccessCodes ?? [])
          .filter((c) => {
            if (c.organizationId !== organization.id) return false;
            if (isSuperAdmin || isBusinessOwner(actor.role) || isFullOrgAdmin(actor.role)) return true;
            return c.codeType === 'employee' && (!c.structureId || authorizedStructureIds.includes(c.structureId) || c.createdById === actor.id);
          })
          .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
          .map((c) => this.sanitizeOrgAccessCode(db, c, Date.now()))
      : [];

    const orgSub = (db.subscriptions ?? []).find((s) => s.organizationId === organization.id);
    const isTrialWorkspace = Boolean(
      orgSub?.isTrial || orgSub?.status === 'trialing' || organization.subscriptionStatus === 'trialing'
    );
    const resolvedSubStatus = orgSub?.status ?? organization.subscriptionStatus;
    const trialExpired = Boolean(
      isTrialWorkspace &&
        (resolvedSubStatus === 'expired' ||
          (orgSub?.endDate ? Date.parse(orgSub.endDate) <= nowMs : false))
    );
    const subscriptionSummary = {
      isTrial: isTrialWorkspace,
      trialExpired,
      status: resolvedSubStatus,
      planTier: orgSub?.planTier ?? ('growth' as SubscriptionPlanTier),
      planName: orgSub?.planName ?? organization.subscriptionPlan,
      endDate: orgSub?.endDate,
      trialEndsAt: orgSub?.trialEndsAt,
      daysRemaining: orgSub?.endDate
        ? Math.max(0, Math.ceil((Date.parse(orgSub.endDate) - nowMs) / 86_400_000))
        : undefined,
      scheduledPlanChange: orgSub?.scheduledPlanChange,
    };

    const auditLogs = isSuperAdmin
      ? db.auditLogs
      : canViewAudit && entitlements.featureMap.enterprise_audit_logs
      ? db.auditLogs.filter((a) => a.organizationId === organization.id)
      : isBranchAdmin(actor.role) && organization.domain === 'school'
      ? db.auditLogs.filter(
          (a) => a.organizationId === organization.id && a.action === 'GEOFENCE_UPDATED'
        )
      : [];

    // Strict Privacy Wall: Platform Owner receives ONLY platform-level commercial metadata and aggregate metrics.
    // Zero customer employee lists, focus session histories, GPS data, tasks, rewards, or internal org analytics.
    if (isSuperAdmin) {
      const platformAuditLogs = this.redactAuditEntriesForPlatformOwner(
        db,
        db.auditLogs
          .filter(
            (a) =>
              a.action.startsWith('PLATFORM_') ||
              a.action.startsWith('SECURITY_') ||
              a.action.startsWith('BUSINESS_') ||
              a.action.startsWith('SUBSCRIPTION_')
          )
          .slice(0, 200)
      );
      const secCount = db.auditLogs.filter(
        (a) => a.action.startsWith('SECURITY_') || a.action === 'PLATFORM_STEP_UP_FAILED'
      ).length;
      const customerOrgs = db.organizations.filter(
        (o) =>
          o.id !== actor.organizationId &&
          (o.domain as string) !== 'platform' &&
          o.id !== 'org-platform-root'
      );
      const customerSubs = (db.subscriptions ?? []).filter(
        (s) => s.organizationId !== actor.organizationId && s.organizationId !== 'org-platform-root'
      );
      const totalActiveEmployeeAccounts = customerOrgs.reduce(
        (sum, o) => sum + this.countActiveOrgSeats(db, o.id),
        0
      );
      const mrr = customerSubs
        .filter((s) => !s.isTrial && s.status !== 'trialing' && (s.status === 'active' || s.status === 'grace_period'))
        .reduce((sum, s) => sum + Math.max(0, s.monthlyPriceUsd || 0), 0);

      return {
        currentUser: sanitizeUser(actor),
        organization,
        subscriptionSummary: {
          isTrial: false,
          trialExpired: false,
          status: 'active' as SubscriptionStatus,
          planTier: 'enterprise' as SubscriptionPlanTier,
          planName: 'Platform Root Governance',
        },
        structures: [],
        storeItems: [],
        rewardCategories: [],
        mySessions: [],
        activeSession: null,
        activeSessionEvents: [],
        tasks: [],
        goals: [],
        myRedemptions: [],
        orgRedemptions: [],
        myLedger: [],
        orgLedger: [],
        challenges: [],
        notifications: db.notifications
          .filter((n) => n.userId === actor.id)
          .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
        leaderboard: [],
        teacherRoster: [],
        authorizedStructureIds: [],
        personalAnalytics: {
          verifiedMinutesToday: 0,
          verifiedMinutesThisWeek: 0,
          verifiedMinutesThisMonth: 0,
          verifiedMinutesPreviousWeekBaseline: 0,
          selfComparisonDeltaPct: 0,
          avgSessionMinutes: 0,
          completedSessionsThisWeek: 0,
          completedSessionsThisMonth: 0,
          interruptionsThisWeek: 0,
          totalAwaySecondsThisWeek: 0,
          dailyGoalCompletionPct: 0,
          weeklyGoalCompletionPct: 0,
          consistencyScorePct: 0,
          recentRedemptionsCount: 0,
          tasksCompletedCount: 0,
          tasksPendingCount: 0,
          tasksOverdueCount: 0,
          taskCompletionRatePct: 0,
          goalsAchievedCount: 0,
          goalsTotalCount: 0,
          coinsEarnedThisWeek: 0,
          coinsSpentThisWeek: 0,
          dailySeries: [],
          weeklyComparison: {
            currentMinutes: 0,
            previousMinutes: 0,
            currentTasks: 0,
            previousTasks: 0,
          },
        },
        orgAnalytics: null,
        advancedAnalytics: null,
        benefitsAnalytics: null,
        adminUsers: [],
        orgInvitations: [],
        orgAccessCodes: [],
        auditLogs: platformAuditLogs,
        platformOverview: {
          organizations: customerOrgs,
          totalUsers: totalActiveEmployeeAccounts,
          totalActiveRedemptions: 0,
          totalCoinsIssued: 0,
          totalMonthlyRecurringRevenue: Math.round(mrr),
          platformSettings: db.platformSettings,
          platformPlans: db.platformPlans ?? DEFAULT_PLATFORM_PLANS,
          superAdmins: db.users
            .filter((u) => u.role === 'platform:platform_admin')
            .map(sanitizeUser),
          auditIntegrity: verifyAuditChain(db.auditLogs),
          securityEventsCount: secCount,
        },
        schoolScheduleContext: null,
      };
    }

    const schoolScheduleContext = buildStudentSchoolContext(db, organization, actor, nowMs);
    const rewardCategories = getOrgRewardCategoriesView(db, organization.id);
    const benefitsAnalytics =
      hasStaffView && canViewAnalytics && entitlements.featureMap.full_analytics_center
        ? this.computeBenefitsAnalyticsFromDb(db, organization, scopedOnly ? leadScopedUserIds : undefined)
        : null;

    return {
      currentUser: sanitizeUser(actor),
      organization,
      subscriptionSummary,
      entitlements,
      structures,
      storeItems,
      rewardCategories,
      mySessions,
      activeSession,
      activeSessionEvents,
      tasks,
      goals,
      myRedemptions,
      orgRedemptions,
      myLedger,
      orgLedger,
      challenges,
      notifications,
      leaderboard,
      teacherRoster,
      authorizedStructureIds,
      personalAnalytics,
      orgAnalytics: canViewAnalytics ? orgAnalytics : null,
      advancedAnalytics,
      benefitsAnalytics,
      adminUsers,
      orgInvitations,
      orgAccessCodes,
      auditLogs,
      platformOverview: null,
      schoolScheduleContext,
    };
  }

  async updateProfilePreferences(
    userId: string,
    patch: Partial<UserPreferencesRecord> & {
      displayName?: string;
      clearAgeGroupOverride?: boolean;
      [key: string]: unknown;
    }
  ) {
    const forbiddenPrivilegeFields = [
      'role',
      'organizationId',
      'isRootSuperAdmin',
      'identificationCode',
      'rootOwnerIdentificationCode',
      'officialRootOwnerIdentificationCode',
      'emailVerified',
      'email',
      'adminPermissions',
      'coinsBalance',
      'lifetimeCoinsEarned',
      'status',
      'domain',
    ];
    if (forbiddenPrivilegeFields.some((key) => patch[key] !== undefined)) {
      this.failAuthz(
        userId,
        403,
        'PRIVILEGE_ESCALATION_DENIED',
        'Profile preferences cannot modify role, identity verification, permissions, organization membership, or coin balances.'
      );
    }

    await this.store.update((db) => {
      const user = db.users.find((u) => u.id === userId);
      if (!user) throw new ApiHttpError(404, 'USER_NOT_FOUND', 'User not found.');
      if (typeof patch.displayName === 'string' && patch.displayName.trim().length >= 2) {
        user.displayName = patch.displayName.trim();
      }
      if (typeof patch.dailyGoalMinutes === 'number') {
        user.preferences.dailyGoalMinutes = Math.max(10, Math.min(360, Math.round(patch.dailyGoalMinutes)));
      }
      if (typeof patch.weeklyGoalMinutes === 'number') {
        user.preferences.weeklyGoalMinutes = Math.max(30, Math.min(2000, Math.round(patch.weeklyGoalMinutes)));
      }
      if (typeof patch.gentleBreakReminder === 'boolean') {
        user.preferences.gentleBreakReminder = patch.gentleBreakReminder;
      }
      if (typeof patch.dailyGoalCelebration === 'boolean') {
        user.preferences.dailyGoalCelebration = patch.dailyGoalCelebration;
      }
      if (typeof patch.weeklyDigestSummary === 'boolean') {
        user.preferences.weeklyDigestSummary = patch.weeklyDigestSummary;
      }
      if (typeof patch.calmVisualDefault === 'boolean') {
        user.preferences.calmVisualDefault = patch.calmVisualDefault;
      }
      if (patch.clearAgeGroupOverride) {
        delete user.preferences.ageGroupTierOverride;
      } else if (
        patch.ageGroupTierOverride === 'elementary' ||
        patch.ageGroupTierOverride === 'secondary' ||
        patch.ageGroupTierOverride === 'university_adult'
      ) {
        user.preferences.ageGroupTierOverride = patch.ageGroupTierOverride;
      }
    });
    return this.getWorkspaceForUser(userId);
  }

  async markNotificationRead(userId: string, notificationId: string) {
    await this.store.update((db) => {
      if (notificationId === 'all') {
        for (const n of db.notifications) {
          if (n.userId === userId) n.read = true;
        }
        return;
      }
      const target = db.notifications.find((n) => n.id === notificationId && n.userId === userId);
      if (target) target.read = true;
    });
    return this.getWorkspaceForUser(userId);
  }

  async startFocusSession(
    userId: string,
    targetDurationSeconds: number,
    structureId?: string,
    sessionMode: FocusSessionMode = 'focus',
    taskId?: string,
    goalId?: string,
    gpsInput?: {
      latitude?: number;
      longitude?: number;
      accuracyMeters?: number;
      permissionStatus?: 'granted' | 'denied' | 'unavailable';
      parentalConsentConfirmed?: boolean;
    }
  ) {
    const safeDuration = Math.round(Number(targetDurationSeconds));
    if (!Number.isFinite(safeDuration) || safeDuration < 1 || safeDuration > 4 * 3600) {
      throw new ApiHttpError(
        400,
        'INVALID_DURATION',
        'Planned duration must be between 1 second and 4 hours.'
      );
    }
    const mode: FocusSessionMode =
      sessionMode === 'short_break' || sessionMode === 'long_break' ? sessionMode : 'focus';

    const outcome = await this.store.update((db) => {
      const user = db.users.find((u) => u.id === userId);
      if (!user) throw new ApiHttpError(404, 'USER_NOT_FOUND', 'User not found.');
      const existingActive = db.focusSessions.find(
        (s) => s.userId === userId && (s.status === 'active' || s.status === 'paused')
      );
      if (existingActive) {
        throw new ApiHttpError(
          409,
          'ACTIVE_SESSION_LOCK',
          'You already have an active or paused focus session.'
        );
      }

      const org = db.organizations.find((o) => o.id === user.organizationId) ?? db.organizations[0];
      const nowMs = Date.now();
      assertOrganizationAccessAllowed(db, user, nowMs);

      if (org.domain === 'work' && mode === 'focus' && org.workSchedule?.enforceSchedule) {
        const { dayOfWeek, minutesOfDay } = getOrgLocalTimeParts(org.timezone, nowMs);
        const startMin = parseHHMMToMinutes(org.workSchedule.startTime) ?? 0;
        const endMin = parseHHMMToMinutes(org.workSchedule.endTime) ?? 23 * 60 + 59;
        const validDay = org.workSchedule.workDays.includes(dayOfWeek);
        const withinHours = minutesOfDay >= startMin && minutesOfDay <= endMin;
        if (!validDay || !withinHours) {
          throw new ApiHttpError(
            403,
            'WORK_SCHEDULE_OUTSIDE_HOURS',
            `Focus sessions for ${org.name} are only permitted during configured working hours (${org.workSchedule.startTime}–${org.workSchedule.endTime}).`
          );
        }
      }
      const nowIso = new Date(nowMs).toISOString();

      let linkedLessonSlotId: string | undefined;
      let linkedLessonSubject: string | undefined;
      let linkedLiveLessonId: string | undefined;
      let gpsVerifiedAtStart = false;
      let gpsStatus: FocusSessionRecord['gpsStatus'] = 'not_required';
      let lastDistanceMeters: number | undefined;

      if (org.domain === 'school' && user.role === 'school:student' && mode === 'focus') {
        const geofence = org.geofenceConfig ?? createDefaultSchoolGeofenceConfig(org.name);
        pruneExpiredGpsSnapshots(db, org, nowMs);

        if (gpsInput?.parentalConsentConfirmed === true) {
          user.parentalConsentConfirmed = true;
        }

        const assignedClass = user.structureId
          ? db.structures.find((s) => s.id === user.structureId && s.organizationId === org.id)
          : undefined;
        const assignedTimetable = user.structureId
          ? (db.timetables ?? []).find(
              (t) => t.organizationId === org.id && t.classStructureId === user.structureId && t.active
            )
          : undefined;

        const { dayOfWeek, dateKey, minutesOfDay } = getOrgLocalTimeParts(org.timezone, nowMs);
        const todaySlots = resolveEffectiveDaySlots(assignedTimetable, dayOfWeek, dateKey);
        const currentSlot = findSlotAtMinutes(todaySlots, minutesOfDay);
        const activeLiveLesson = user.structureId
          ? (db.liveLessonSessions ?? []).find(
              (l) => l.organizationId === org.id && l.classStructureId === user.structureId && l.status === 'active'
            )
          : undefined;

        // 1. Timetable validation (breaks, free periods, unassigned, before/after school)
        if (geofence.enforceLessonSchedule) {
          if (!assignedClass || !assignedTimetable || !currentSlot) {
            logSchoolGpsEvent(db, {
              organizationId: org.id,
              userId: user.id,
              userName: user.displayName,
              classStructureId: user.structureId,
              className: assignedClass?.name,
              eventType: 'unauthorized_attempt_outside_schedule',
              reason: 'Attempted focus session outside scheduled class lesson hours.',
              approvedRadiusMeters: geofence.radiusMeters,
            });
            return {
              blocked: {
                status: 403,
                code: 'TIMETABLE_NO_LESSON',
                message: 'Points can only be earned during an active scheduled class lesson.',
              },
            };
          }
          if (
            currentSlot.slotType === 'break' ||
            currentSlot.slotType === 'free_period' ||
            !currentSlot.pointsEligible
          ) {
            logSchoolGpsEvent(db, {
              organizationId: org.id,
              userId: user.id,
              userName: user.displayName,
              classStructureId: user.structureId,
              className: assignedClass.name,
              eventType: 'unauthorized_attempt_break',
              reason: `Blocked point-earning attempt during ${currentSlot.slotType}: ${currentSlot.subject}`,
              approvedRadiusMeters: geofence.radiusMeters,
            });
            return {
              blocked: {
                status: 403,
                code: 'TIMETABLE_BREAK_BLOCKED',
                message: 'Point earning is blocked during breaks and free periods.',
              },
            };
          }
          linkedLessonSlotId = currentSlot.id;
          linkedLessonSubject = currentSlot.subject;
        } else if (currentSlot?.pointsEligible) {
          linkedLessonSlotId = currentSlot.id;
          linkedLessonSubject = currentSlot.subject;
        }

        // 2. Teacher Lesson Authorization & Attendance check
        if (geofence.requireTeacherAuthorization) {
          if (!activeLiveLesson) {
            logSchoolGpsEvent(db, {
              organizationId: org.id,
              userId: user.id,
              userName: user.displayName,
              classStructureId: user.structureId,
              className: assignedClass?.name,
              eventType: 'unauthorized_attempt_teacher_auth',
              reason: 'Teacher has not started and authorized a live lesson session.',
              approvedRadiusMeters: geofence.radiusMeters,
            });
            return {
              blocked: {
                status: 403,
                code: 'TEACHER_AUTH_REQUIRED',
                message: 'Waiting for your teacher to start and authorize the live lesson.',
              },
            };
          }
          const myAtt = activeLiveLesson.attendance.find((a) => a.studentId === user.id);
          if (
            myAtt?.status === 'absent' ||
            (activeLiveLesson.attendance.length > 0 && myAtt?.status !== 'present')
          ) {
            logSchoolGpsEvent(db, {
              organizationId: org.id,
              userId: user.id,
              userName: user.displayName,
              classStructureId: user.structureId,
              className: assignedClass?.name,
              liveLessonId: activeLiveLesson.id,
              eventType: 'unauthorized_attempt_teacher_auth',
              reason: 'Student attendance has not been verified as present by the teacher.',
              approvedRadiusMeters: geofence.radiusMeters,
            });
            return {
              blocked: {
                status: 403,
                code: 'ATTENDANCE_NOT_PRESENT',
                message: 'Your teacher must verify your lesson attendance as present before earning points.',
              },
            };
          }
          linkedLiveLessonId = activeLiveLesson.id;
          linkedLessonSubject = activeLiveLesson.subject;
        } else if (activeLiveLesson) {
          linkedLiveLessonId = activeLiveLesson.id;
        }

        // 3. GPS Geofence & Consent Verification
        if (geofence.enabled) {
          if (geofence.parentalConsentRequired && !user.parentalConsentConfirmed) {
            return {
              blocked: {
                status: 403,
                code: 'PARENTAL_CONSENT_REQUIRED',
                message: 'Location verification consent notice must be confirmed before starting a verified school session.',
              },
            };
          }

          // Evaluate inline GPS if provided in start request
          if (gpsInput) {
            if (gpsInput.permissionStatus === 'denied') {
              user.lastGpsVerification = { status: 'permission_denied', checkedAt: nowIso };
              logSchoolGpsEvent(db, {
                organizationId: org.id,
                userId: user.id,
                userName: user.displayName,
                classStructureId: user.structureId,
                className: assignedClass?.name,
                eventType: 'permission_denied',
                reason: 'Location permission denied at session start.',
                approvedRadiusMeters: geofence.radiusMeters,
              });
              return {
                blocked: {
                  status: 403,
                  code: 'GPS_PERMISSION_REQUIRED',
                  message: 'Location permission is required to verify you are inside school boundaries.',
                },
              };
            }
            if (gpsInput.permissionStatus === 'unavailable') {
              user.lastGpsVerification = { status: 'unavailable', checkedAt: nowIso };
              logSchoolGpsEvent(db, {
                organizationId: org.id,
                userId: user.id,
                userName: user.displayName,
                classStructureId: user.structureId,
                className: assignedClass?.name,
                eventType: 'gps_unavailable',
                reason: 'GPS signal unavailable at session start.',
                approvedRadiusMeters: geofence.radiusMeters,
              });
              return {
                blocked: {
                  status: 400,
                  code: 'GPS_UNAVAILABLE',
                  message: 'GPS signal is unavailable. Please enable device location services.',
                },
              };
            }
            if (typeof gpsInput.latitude === 'number' && typeof gpsInput.longitude === 'number') {
              if (
                !Number.isFinite(gpsInput.latitude) ||
                !Number.isFinite(gpsInput.longitude) ||
                Math.abs(gpsInput.latitude) > 90 ||
                Math.abs(gpsInput.longitude) > 180
              ) {
                return {
                  blocked: {
                    status: 400,
                    code: 'GPS_UNAVAILABLE',
                    message: 'Invalid GPS coordinates received.',
                  },
                };
              }
              const { distanceMeters, offsetNorthMeters, offsetEastMeters } = calculateDistanceMeters(
                geofence.latitude,
                geofence.longitude,
                gpsInput.latitude,
                gpsInput.longitude
              );
              const acc = Math.max(0, Math.round(gpsInput.accuracyMeters ?? 0));
              const effectiveThreshold =
                geofence.radiusMeters + Math.min(acc, geofence.accuracyToleranceMeters);

              // Velocity / coordinate jump anomaly check
              const prev = user.lastGpsVerification;
              if (
                prev &&
                typeof prev.offsetNorthMeters === 'number' &&
                typeof prev.offsetEastMeters === 'number'
              ) {
                const dtSec = Math.max(1, (nowMs - Date.parse(prev.checkedAt)) / 1000);
                if (dtSec <= 60) {
                  const jumpMeters = Math.hypot(
                    offsetNorthMeters - prev.offsetNorthMeters,
                    offsetEastMeters - prev.offsetEastMeters
                  );
                  if (jumpMeters > 2500) {
                    logSchoolGpsEvent(db, {
                      organizationId: org.id,
                      userId: user.id,
                      userName: user.displayName,
                      classStructureId: user.structureId,
                      className: assignedClass?.name,
                      eventType: 'suspicious_inconsistency',
                      reason: `Anomalous location jump (${Math.round(jumpMeters)}m in ${Math.round(dtSec)}s).`,
                      distanceMeters,
                      accuracyMeters: acc,
                      approvedRadiusMeters: geofence.radiusMeters,
                    });
                    return {
                      blocked: {
                        status: 403,
                        code: 'GPS_SUSPICIOUS_LOCATION',
                        message: 'Location reading rejected due to suspicious coordinate jump.',
                      },
                    };
                  }
                }
              }

              const isInside = distanceMeters <= effectiveThreshold;
              user.lastGpsVerification = {
                status: isInside ? 'inside' : 'outside',
                distanceMeters,
                accuracyMeters: acc,
                offsetNorthMeters,
                offsetEastMeters,
                checkedAt: nowIso,
              };
              if (!isInside) {
                logSchoolGpsEvent(db, {
                  organizationId: org.id,
                  userId: user.id,
                  userName: user.displayName,
                  classStructureId: user.structureId,
                  className: assignedClass?.name,
                  eventType: 'unauthorized_attempt_outside_radius',
                  reason: `Attempted focus session ${distanceMeters}m from campus (allowed ${geofence.radiusMeters}m).`,
                  distanceMeters,
                  accuracyMeters: acc,
                  approvedRadiusMeters: geofence.radiusMeters,
                });
                return {
                  blocked: {
                    status: 403,
                    code: 'GPS_OUTSIDE_RADIUS',
                    message: `You are outside the school approved GPS area (${distanceMeters}m away, limit ${geofence.radiusMeters}m).`,
                  },
                };
              }
            }
          }

          const ver = user.lastGpsVerification;
          if (!ver) {
            return {
              blocked: {
                status: 403,
                code: 'GPS_VERIFICATION_REQUIRED',
                message: 'Please verify your GPS location inside the school boundary before starting.',
              },
            };
          }
          if (ver.status === 'permission_denied') {
            return {
              blocked: {
                status: 403,
                code: 'GPS_PERMISSION_REQUIRED',
                message: 'Location permission is required to start a verified school session.',
              },
            };
          }
          if (ver.status === 'unavailable') {
            return {
              blocked: {
                status: 400,
                code: 'GPS_UNAVAILABLE',
                message: 'GPS signal is unavailable. Please enable location services.',
              },
            };
          }
          if (ver.status === 'outside') {
            logSchoolGpsEvent(db, {
              organizationId: org.id,
              userId: user.id,
              userName: user.displayName,
              classStructureId: user.structureId,
              className: assignedClass?.name,
              eventType: 'unauthorized_attempt_outside_radius',
              reason: `Outside school geofence (${ver.distanceMeters ?? 0}m > ${geofence.radiusMeters}m).`,
              distanceMeters: ver.distanceMeters,
              accuracyMeters: ver.accuracyMeters,
              approvedRadiusMeters: geofence.radiusMeters,
            });
            return {
              blocked: {
                status: 403,
                code: 'GPS_OUTSIDE_RADIUS',
                message: 'You must be physically inside the school boundary to earn points.',
              },
            };
          }
          if (
            nowMs - Date.parse(ver.checkedAt) >
            Math.max(30, geofence.staleLocationTimeoutSeconds ?? 120) * 1000
          ) {
            return {
              blocked: {
                status: 403,
                code: 'GPS_VERIFICATION_REQUIRED',
                message: 'Your GPS verification expired. Please re-verify inside the school boundary.',
              },
            };
          }

          gpsVerifiedAtStart = true;
          gpsStatus = 'verified_inside';
          lastDistanceMeters = ver.distanceMeters;
          logSchoolGpsEvent(db, {
            organizationId: org.id,
            userId: user.id,
            userName: user.displayName,
            classStructureId: user.structureId,
            className: assignedClass?.name,
            liveLessonId: linkedLiveLessonId,
            eventType: 'verified_checkin',
            reason: `Verified inside ${geofence.campusName} (${ver.distanceMeters ?? 0}m from center).`,
            distanceMeters: ver.distanceMeters,
            accuracyMeters: ver.accuracyMeters,
            approvedRadiusMeters: geofence.radiusMeters,
          });
        }
      }

      let validatedTaskId: string | undefined;
      if (taskId) {
        const matchedTask = (db.tasks ?? []).find(
          (t) => t.id === taskId && t.organizationId === org.id
        );
        if (matchedTask) {
          validatedTaskId = matchedTask.id;
        }
      }
      let validatedGoalId: string | undefined;
      if (goalId) {
        const matchedGoal = (db.goals ?? []).find(
          (g) => g.id === goalId && g.organizationId === org.id
        );
        if (matchedGoal) {
          validatedGoalId = matchedGoal.id;
        }
      }

      const sessionId = generateId('sess');
      const session: FocusSessionRecord = {
        id: sessionId,
        organizationId: org.id,
        domain: org.domain,
        userId: user.id,
        structureId: structureId ?? user.structureId,
        sessionMode: mode,
        taskId: mode === 'focus' ? validatedTaskId : undefined,
        goalId: mode === 'focus' ? validatedGoalId : undefined,
        lessonSlotId: linkedLessonSlotId,
        lessonSubject: linkedLessonSubject,
        liveLessonId: linkedLiveLessonId,
        gpsVerifiedAtStart,
        gpsStatus,
        lastGpsVerifiedAt: gpsVerifiedAtStart ? nowIso : undefined,
        lastDistanceMeters,
        gpsOutOfBoundsStrikes: 0,
        status: 'active',
        targetDurationSeconds: safeDuration,
        elapsedFocusedSeconds: 0,
        startedAt: nowIso,
        lastResumedAt: nowIso,
        coinsAwarded: 0,
        interruptionCount: 0,
        totalInterruptionSeconds: 0,
        unverifiedSecondsExcluded: 0,
        interruptions: [],
      };
      db.focusSessions.unshift(session);
      db.focusEvents.push({
        id: generateId('evt'),
        sessionId,
        userId: user.id,
        organizationId: org.id,
        eventType: mode === 'focus' ? 'session_started' : 'break_taken',
        occurredAt: nowIso,
        note:
          mode === 'focus'
            ? linkedLessonSubject
              ? `Planned ${Math.round(safeDuration / 60)}m focus block (${linkedLessonSubject})`
              : `Planned ${Math.round(safeDuration / 60)}m focus block`
            : `Planned ${Math.round(safeDuration / 60)}m restorative break`,
      });
      return { blocked: null };
    });

    if (outcome?.blocked) {
      throw new ApiHttpError(outcome.blocked.status, outcome.blocked.code, outcome.blocked.message);
    }

    return this.getWorkspaceForUser(userId);
  }

  async pauseFocusSession(userId: string, sessionId: string) {
    await this.store.update((db) => {
      const session = db.focusSessions.find((s) => s.id === sessionId);
      if (!session) throw new ApiHttpError(404, 'SESSION_NOT_FOUND', 'Focus session not found.');
      if (session.userId !== userId) {
        throw new ApiHttpError(403, 'SELF_ONLY_ACCESS', 'Only the session owner can modify this session.');
      }
      if (session.status !== 'active') {
        throw new ApiHttpError(409, 'INVALID_TRANSITION', 'Only an active session can be paused.');
      }
      const nowMs = Date.now();
      session.elapsedFocusedSeconds = computeElapsedSnapshot(session, nowMs);
      session.status = 'paused';
      session.lastResumedAt = undefined;
      db.focusEvents.push({
        id: generateId('evt'),
        sessionId: session.id,
        userId,
        organizationId: session.organizationId,
        eventType: 'session_paused',
        occurredAt: new Date(nowMs).toISOString(),
      });
    });
    return this.getWorkspaceForUser(userId);
  }

  async resumeFocusSession(userId: string, sessionId: string) {
    await this.store.update((db) => {
      const session = db.focusSessions.find((s) => s.id === sessionId);
      if (!session) throw new ApiHttpError(404, 'SESSION_NOT_FOUND', 'Focus session not found.');
      if (session.userId !== userId) {
        throw new ApiHttpError(403, 'SELF_ONLY_ACCESS', 'Only the session owner can resume this session.');
      }
      if (session.status !== 'paused') {
        throw new ApiHttpError(409, 'INVALID_TRANSITION', 'Only a paused session can be resumed.');
      }

      const user = db.users.find((u) => u.id === userId);
      const org = db.organizations.find((o) => o.id === session.organizationId);
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();

      // School students returning from pause must still satisfy GPS & lesson checks
      if (
        org?.domain === 'school' &&
        user?.role === 'school:student' &&
        (session.sessionMode ?? 'focus') === 'focus'
      ) {
        const ctx = buildStudentSchoolContext(db, org, user, nowMs);
        if (ctx && !ctx.eligibleToEarnNow) {
          throw new ApiHttpError(
            403,
            ctx.eligibilityBlockReasonCode ?? 'GPS_VERIFICATION_REQUIRED',
            'Fresh school GPS verification and active authorized lesson are required to resume.'
          );
        }
        session.gpsStatus = org.geofenceConfig?.enabled ? 'verified_inside' : 'not_required';
        session.gpsOutOfBoundsStrikes = 0;
        session.lastGpsVerifiedAt = nowIso;
      }

      const policy = org?.interruptionPolicy ?? {
        mode: 'pause_and_register',
        gracePeriodSeconds: 5,
        maxInterruptionsPerSession: 3,
        autoCloseOnExceeded: false,
      };

      // Close any open interruption before resuming so away duration never counts toward verified time
      const openInterruption = [...(session.interruptions ?? [])]
        .reverse()
        .find((entry) => !entry.returnedAt);
      if (openInterruption) {
        const awaySeconds = Math.max(
          0,
          Math.floor((nowMs - Date.parse(openInterruption.occurredAt)) / 1000)
        );
        openInterruption.returnedAt = nowIso;
        openInterruption.durationSeconds = awaySeconds;
        session.totalInterruptionSeconds = (session.totalInterruptionSeconds ?? 0) + awaySeconds;
        session.unverifiedSecondsExcluded = (session.unverifiedSecondsExcluded ?? 0) + awaySeconds;
        session.lastInterruptedAt = undefined;
      }

      if (
        policy.maxInterruptionsPerSession > 0 &&
        (session.interruptionCount ?? 0) > policy.maxInterruptionsPerSession &&
        policy.autoCloseOnExceeded
      ) {
        throw new ApiHttpError(
          409,
          'INTERRUPTION_LIMIT_EXCEEDED',
          'Maximum interruptions exceeded for this focus session.'
        );
      }

      session.status = 'active';
      session.lastResumedAt = nowIso;
      db.focusEvents.push({
        id: generateId('evt'),
        sessionId: session.id,
        userId,
        organizationId: session.organizationId,
        eventType: 'session_resumed',
        occurredAt: nowIso,
      });
    });
    return this.getWorkspaceForUser(userId);
  }

  async recordFocusInterruption(
    userId: string,
    sessionId: string,
    input: {
      reason?: FocusInterruptionReason;
      clientLeftAtMs?: number;
    } = {}
  ) {
    const interruptionResult = await this.store.update((db) => {
      const session = db.focusSessions.find((s) => s.id === sessionId);
      if (!session) throw new ApiHttpError(404, 'SESSION_NOT_FOUND', 'Focus session not found.');
      if (session.userId !== userId) {
        throw new ApiHttpError(403, 'SELF_ONLY_ACCESS', 'Only the session owner can update this session.');
      }
      if (session.status !== 'active' && session.status !== 'paused') {
        return null;
      }
      if (!Array.isArray(session.interruptions)) session.interruptions = [];

      // Prevent duplicate exit events firing back-to-back (e.g. visibilitychange + pagehide)
      const alreadyOpen = session.interruptions.find((i) => !i.returnedAt);
      if (alreadyOpen) {
        return alreadyOpen;
      }

      const org = db.organizations.find((o) => o.id === session.organizationId);
      const policy = org?.interruptionPolicy ?? {
        mode: 'pause_and_register',
        gracePeriodSeconds: 5,
        maxInterruptionsPerSession: 3,
        autoCloseOnExceeded: false,
      };

      const serverNowMs = Date.now();
      const anchorMs = Date.parse(session.lastResumedAt ?? session.startedAt);
      // Anti-manipulation clamp: client timestamp can never exceed serverNowMs or precede anchorMs
      const rawClientLeft =
        typeof input.clientLeftAtMs === 'number' && Number.isFinite(input.clientLeftAtMs)
          ? input.clientLeftAtMs
          : serverNowMs;
      const effectiveLeftMs = Math.max(anchorMs, Math.min(serverNowMs, rawClientLeft));
      const leftIso = new Date(effectiveLeftMs).toISOString();

      if (session.status === 'active' && session.lastResumedAt) {
        const verifiedDeltaBeforeExit = Math.max(0, Math.floor((effectiveLeftMs - anchorMs) / 1000));
        session.elapsedFocusedSeconds = Math.min(
          session.targetDurationSeconds,
          session.elapsedFocusedSeconds + verifiedDeltaBeforeExit
        );
      }

      // Immediately halt verified time accumulation regardless of policy mode
      const unverifiedGapAlreadyElapsed = Math.max(0, Math.floor((serverNowMs - effectiveLeftMs) / 1000));
      session.lastResumedAt = undefined;
      session.lastInterruptedAt = leftIso;
      if (policy.mode === 'pause_and_register' || policy.mode === 'pause_only') {
        session.status = 'paused';
      } else {
        // Even in register_only mode, freeze active counting while away until return reconciliation
        session.status = 'paused';
      }

      const countsAsStrike = policy.mode === 'pause_and_register' || policy.mode === 'register_only';
      if (countsAsStrike) {
        session.interruptionCount = (session.interruptionCount ?? 0) + 1;
      }

      const actionTaken: FocusInterruptionRecord['actionTaken'] =
        policy.mode === 'pause_only'
          ? 'paused_only'
          : policy.mode === 'register_only'
          ? 'registered_only'
          : 'paused_and_registered';

      const reason: FocusInterruptionReason =
        input.reason === 'page_hidden' ||
        input.reason === 'window_blur' ||
        input.reason === 'offline_disconnect'
          ? input.reason
          : 'visibility_hidden';

      const record: FocusInterruptionRecord = {
        id: generateId('intr'),
        occurredAt: leftIso,
        durationSeconds: unverifiedGapAlreadyElapsed,
        reason,
        sourcePlatform: 'web_pwa',
        withinGracePeriod: false,
        actionTaken,
      };
      session.interruptions.push(record);

      db.focusEvents.push({
        id: generateId('evt'),
        sessionId: session.id,
        userId,
        organizationId: session.organizationId,
        eventType: 'session_interrupted',
        occurredAt: leftIso,
        note: `App/tab switch detected (${reason})`,
      });

      return record;
    });

    return {
      interruption: interruptionResult,
      workspace: this.getWorkspaceForUser(userId),
    };
  }

  async reconcileFocusInterruptionReturn(
    userId: string,
    sessionId: string,
    input: {
      reason?: FocusInterruptionReason;
      clientLeftAtMs?: number;
      clientReturnedAtMs?: number;
    } = {}
  ) {
    const outcome = await this.store.update((db) => {
      const session = db.focusSessions.find((s) => s.id === sessionId);
      if (!session) throw new ApiHttpError(404, 'SESSION_NOT_FOUND', 'Focus session not found.');
      if (session.userId !== userId) {
        throw new ApiHttpError(403, 'SELF_ONLY_ACCESS', 'Only the session owner can access this session.');
      }
      if (session.status !== 'active' && session.status !== 'paused') {
        return {
          interruption: null as FocusInterruptionRecord | null,
          policyOutcome: 'already_closed' as const,
        };
      }

      if (!Array.isArray(session.interruptions)) session.interruptions = [];
      const org = db.organizations.find((o) => o.id === session.organizationId);
      const policy = org?.interruptionPolicy ?? {
        mode: 'pause_and_register',
        gracePeriodSeconds: 5,
        maxInterruptionsPerSession: 3,
        autoCloseOnExceeded: false,
      };

      const serverNowMs = Date.now();
      const nowIso = new Date(serverNowMs).toISOString();

      let openInterruption = [...session.interruptions].reverse().find((i) => !i.returnedAt);

      // Handle case where OS/browser suspended JS before /interrupt fired
      if (!openInterruption) {
        const anchorMs = Date.parse(session.lastResumedAt ?? session.startedAt);
        const clampedLeftMs =
          typeof input.clientLeftAtMs === 'number' && Number.isFinite(input.clientLeftAtMs)
            ? Math.max(anchorMs, Math.min(serverNowMs, input.clientLeftAtMs))
            : serverNowMs;

        if (session.status === 'active' && session.lastResumedAt) {
          const verifiedBeforeExit = Math.max(0, Math.floor((clampedLeftMs - anchorMs) / 1000));
          session.elapsedFocusedSeconds = Math.min(
            session.targetDurationSeconds,
            session.elapsedFocusedSeconds + verifiedBeforeExit
          );
        }

        const countsAsStrike = policy.mode !== 'pause_only';
        if (countsAsStrike) {
          session.interruptionCount = (session.interruptionCount ?? 0) + 1;
        }
        session.lastResumedAt = undefined;
        session.status = 'paused';

        openInterruption = {
          id: generateId('intr'),
          occurredAt: new Date(clampedLeftMs).toISOString(),
          durationSeconds: 0,
          reason: input.reason ?? 'visibility_hidden',
          sourcePlatform: 'web_pwa',
          withinGracePeriod: false,
          actionTaken:
            policy.mode === 'pause_only'
              ? 'paused_only'
              : policy.mode === 'register_only'
              ? 'registered_only'
              : 'paused_and_registered',
        };
        session.interruptions.push(openInterruption);
        db.focusEvents.push({
          id: generateId('evt'),
          sessionId: session.id,
          userId,
          organizationId: session.organizationId,
          eventType: 'session_interrupted',
          occurredAt: openInterruption.occurredAt,
          note: `App/tab switch detected (${openInterruption.reason})`,
        });
      }

      const leftMs = Date.parse(openInterruption.occurredAt);
      const awaySeconds = Math.max(1, Math.floor((serverNowMs - leftMs) / 1000));

      openInterruption.returnedAt = nowIso;
      openInterruption.durationSeconds = awaySeconds;
      session.totalInterruptionSeconds = (session.totalInterruptionSeconds ?? 0) + awaySeconds;
      session.unverifiedSecondsExcluded = (session.unverifiedSecondsExcluded ?? 0) + awaySeconds;
      session.lastInterruptedAt = undefined;

      const withinGrace =
        policy.gracePeriodSeconds > 0 && awaySeconds <= policy.gracePeriodSeconds;
      if (withinGrace) {
        openInterruption.withinGracePeriod = true;
        if (
          openInterruption.actionTaken === 'paused_and_registered' ||
          openInterruption.actionTaken === 'registered_only'
        ) {
          session.interruptionCount = Math.max(0, (session.interruptionCount ?? 1) - 1);
        }
        openInterruption.actionTaken = 'grace_ignored';
      }

      let policyOutcome: 'paused_for_review' | 'within_grace' | 'auto_resumed' | 'auto_closed' =
        'paused_for_review';

      if (
        !withinGrace &&
        policy.maxInterruptionsPerSession > 0 &&
        (session.interruptionCount ?? 0) > policy.maxInterruptionsPerSession &&
        policy.autoCloseOnExceeded
      ) {
        openInterruption.actionTaken = 'auto_closed';
        session.status = 'cancelled';
        session.endedAt = nowIso;
        session.lastResumedAt = undefined;
        session.coinsAwarded = 0;
        policyOutcome = 'auto_closed';
        db.focusEvents.push({
          id: generateId('evt'),
          sessionId: session.id,
          userId,
          organizationId: session.organizationId,
          eventType: 'session_cancelled',
          occurredAt: nowIso,
          note: 'Session ended: maximum allowed interruptions exceeded',
        });
      } else if (policy.mode === 'register_only' || withinGrace) {
        if (policy.mode === 'register_only') {
          session.status = 'active';
          session.lastResumedAt = nowIso;
          policyOutcome = 'auto_resumed';
        } else {
          // Within grace period: still notify user clearly while keeping session paused or ready for instant one-tap resume
          policyOutcome = 'within_grace';
        }
      }

      db.focusEvents.push({
        id: generateId('evt'),
        sessionId: session.id,
        userId,
        organizationId: session.organizationId,
        eventType: 'session_interruption_recovered',
        occurredAt: nowIso,
        note: `Returned after ${awaySeconds}s away (${withinGrace ? 'within grace period, time excluded' : 'unverified time excluded'})`,
      });

      return {
        interruption: openInterruption,
        policyOutcome,
      };
    });

    return {
      ...outcome,
      workspace: this.getWorkspaceForUser(userId),
    };
  }

  async logBreakTaken(userId: string, sessionId: string, breakNote = 'Hydration & stretch break') {
    await this.store.update((db) => {
      const session = db.focusSessions.find((s) => s.id === sessionId);
      if (!session) throw new ApiHttpError(404, 'SESSION_NOT_FOUND', 'Focus session not found.');
      if (session.userId !== userId) {
        throw new ApiHttpError(403, 'SELF_ONLY_ACCESS', 'Only the session owner can log breaks.');
      }
      if (session.status !== 'active' && session.status !== 'paused') {
        throw new ApiHttpError(409, 'SESSION_ENDED', 'Cannot log breaks after a session ends.');
      }
      db.focusEvents.push({
        id: generateId('evt'),
        sessionId: session.id,
        userId,
        organizationId: session.organizationId,
        eventType: 'break_taken',
        occurredAt: new Date().toISOString(),
        note: breakNote,
      });
    });
    return this.getWorkspaceForUser(userId);
  }

  async syncFocusSession(userId: string, sessionId: string) {
    await this.store.update((db) => {
      const session = db.focusSessions.find((s) => s.id === sessionId);
      if (!session) throw new ApiHttpError(404, 'SESSION_NOT_FOUND', 'Focus session not found.');
      if (session.userId !== userId) {
        throw new ApiHttpError(403, 'SELF_ONLY_ACCESS', 'Only the session owner can sync this session.');
      }
      if (session.status === 'active') {
        const nowMs = Date.now();
        const nowIso = new Date(nowMs).toISOString();
        session.elapsedFocusedSeconds = computeElapsedSnapshot(session, nowMs);
        session.lastResumedAt = nowIso;
        session.lastSyncedAt = nowIso;
      }
    });
    return this.getWorkspaceForUser(userId);
  }

  async completeFocusSession(userId: string, sessionId: string) {
    const completionResult = await this.store.update((db) => {
      const user = db.users.find((u) => u.id === userId);
      const session = db.focusSessions.find((s) => s.id === sessionId);
      if (!user || !session) throw new ApiHttpError(404, 'SESSION_NOT_FOUND', 'Session not found.');
      if (session.userId !== userId) {
        throw new ApiHttpError(403, 'SELF_ONLY_ACCESS', 'Only the session owner can complete this session.');
      }
      if (session.status !== 'active' && session.status !== 'paused') {
        throw new ApiHttpError(409, 'ALREADY_TERMINAL', 'This session has already ended.');
      }
      if (session.rewardLedgerApplied) {
        throw new ApiHttpError(409, 'ALREADY_REWARDED', 'Rewards for this focus session have already been applied.');
      }

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const elapsedSeconds = computeElapsedSnapshot(session, nowMs);
      const mode: FocusSessionMode = session.sessionMode ?? 'focus';
      const isBreak = mode === 'short_break' || mode === 'long_break';
      const org = db.organizations.find((o) => o.id === session.organizationId);

      // School verification gate on completion: disconnected or outside GPS cannot earn points
      if (!isBreak && org?.domain === 'school' && user.role === 'school:student') {
        const geofence = org.geofenceConfig ?? createDefaultSchoolGeofenceConfig(org.name);
        if (geofence.enabled) {
          const gpsOk =
            session.gpsVerifiedAtStart &&
            session.gpsStatus === 'verified_inside' &&
            user.lastGpsVerification?.status === 'inside';
          if (!gpsOk) {
            throw new ApiHttpError(
              403,
              'GPS_DISCONNECTED_EXIT',
              'Session cannot be rewarded because school GPS verification is no longer active inside the boundary.'
            );
          }
        }
        if (geofence.enforceLessonSchedule && !session.lessonSlotId) {
          throw new ApiHttpError(
            403,
            'TIMETABLE_NO_LESSON',
            'Session cannot be rewarded without an authorized school timetable lesson.'
          );
        }
      }

      session.elapsedFocusedSeconds = elapsedSeconds;
      session.status = 'completed';
      session.lastResumedAt = undefined;
      session.lastSyncedAt = nowIso;
      session.endedAt = nowIso;
      session.validatedAt = nowIso;
      session.rewardLedgerApplied = true;

      const completedMinutes = Math.floor(elapsedSeconds / 60);

      if (isBreak) {
        session.coinsAwarded = 0;
        db.focusEvents.push({
          id: generateId('evt'),
          sessionId: session.id,
          userId,
          organizationId: session.organizationId,
          eventType: 'break_taken',
          occurredAt: nowIso,
          note: `Completed ${completedMinutes}m ${mode === 'long_break' ? 'long break' : 'short break'} (0 coins)`,
        });
        return {
          session,
          validatedMinutes: completedMinutes,
          earnedCoins: 0,
          earnedXp: 0,
        };
      }

      const rate = org?.pointsConfig.pointsPerMinute ?? 1;
      const earnedCoins = completedMinutes * rate;
      const earnedXp = Math.max(10, completedMinutes * 15);

      session.coinsAwarded = earnedCoins;
      user.todayFocusedMinutes += completedMinutes;
      user.weeklyFocusedMinutes += completedMinutes;
      user.monthlyFocusedMinutes += completedMinutes;
      user.coinsBalance += earnedCoins;
      user.lifetimeCoinsEarned += earnedCoins;
      user.xpPoints += earnedXp;
      user.level = computeLevel(user.xpPoints);
      if (user.role === 'work:customer') {
        user.loyaltyTier = computeLoyaltyTier(user.lifetimeCoinsEarned);
      }

      if (session.structureId) {
        const struct = db.structures.find((st) => st.id === session.structureId);
        if (struct) struct.weeklyAggregateMinutes += completedMinutes;
      }

      if (session.taskId && completedMinutes > 0) {
        const linkedTask = (db.tasks ?? []).find(
          (t) => t.id === session.taskId && t.organizationId === session.organizationId
        );
        if (linkedTask) {
          linkedTask.linkedFocusMinutes = (linkedTask.linkedFocusMinutes ?? 0) + completedMinutes;
          if (linkedTask.status === 'todo') {
            linkedTask.status = 'in_progress';
          }
          linkedTask.updatedAt = nowIso;
        }
      }

      if (session.goalId) {
        const linkedGoal = (db.goals ?? []).find(
          (g) => g.id === session.goalId && g.organizationId === session.organizationId && g.status === 'active'
        );
        if (linkedGoal) {
          if (linkedGoal.unit === 'minutes') {
            linkedGoal.currentValue += completedMinutes;
          } else if (linkedGoal.unit === 'sessions') {
            linkedGoal.currentValue += 1;
          }
          if (linkedGoal.currentValue >= linkedGoal.targetValue) {
            linkedGoal.status = 'completed';
          }
          linkedGoal.updatedAt = nowIso;
        }
      }

      db.focusEvents.push({
        id: generateId('evt'),
        sessionId: session.id,
        userId,
        organizationId: session.organizationId,
        eventType: 'session_completed',
        occurredAt: nowIso,
        note: `${completedMinutes}m validated (+${earnedCoins} FocusCoins)`,
      });

      if (earnedCoins > 0) {
        appendLedger(db, {
          organizationId: session.organizationId,
          domain: session.domain,
          userId: user.id,
          userName: user.displayName,
          entryType: 'credit',
          source: 'focus_session',
          amount: earnedCoins,
          reason: `Completed ${completedMinutes}m focus block`,
          actorId: user.id,
          actorName: user.displayName,
        });
        pushNotification(
          db,
          user.id,
          session.organizationId,
          `+${earnedCoins} FocusCoins Earned`,
          `Validated ${completedMinutes}m focus session completed cleanly.`,
          'points'
        );
      }

      return {
        session,
        validatedMinutes: completedMinutes,
        earnedCoins,
        earnedXp,
      };
    });

    return {
      completion: completionResult,
      workspace: this.getWorkspaceForUser(userId),
    };
  }

  async abandonFocusSession(userId: string, sessionId: string) {
    const abandonResult = await this.store.update((db) => {
      const session = db.focusSessions.find((s) => s.id === sessionId);
      if (!session) throw new ApiHttpError(404, 'SESSION_NOT_FOUND', 'Session not found.');
      if (session.userId !== userId) {
        throw new ApiHttpError(403, 'SELF_ONLY_ACCESS', 'Only the session owner can abandon this session.');
      }
      if (session.status !== 'active' && session.status !== 'paused') {
        throw new ApiHttpError(409, 'ALREADY_TERMINAL', 'This session has already ended.');
      }
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      session.elapsedFocusedSeconds = computeElapsedSnapshot(session, nowMs);
      session.status = 'cancelled';
      session.lastResumedAt = undefined;
      session.endedAt = nowIso;
      session.coinsAwarded = 0;

      db.focusEvents.push({
        id: generateId('evt'),
        sessionId: session.id,
        userId,
        organizationId: session.organizationId,
        eventType: 'session_cancelled',
        occurredAt: nowIso,
      });

      return {
        session,
        validatedMinutes: Math.floor(session.elapsedFocusedSeconds / 60),
        earnedCoins: 0,
        isAbandoned: true,
      };
    });

    return {
      abandoned: abandonResult,
      workspace: this.getWorkspaceForUser(userId),
    };
  }

  async redeemReward(
    userId: string,
    rewardId: string,
    targetOrgIdForSuperAdmin?: string,
    idempotencyKey?: string
  ) {
    const cleanKey = typeof idempotencyKey === 'string' && idempotencyKey.trim() ? idempotencyKey.trim() : undefined;
    const redemption = await this.store.update((db) => {
      const user = db.users.find((u) => u.id === userId);
      if (!user) throw new ApiHttpError(404, 'USER_NOT_FOUND', 'User not found.');
      assertOrganizationAccessAllowed(db, user, Date.now());
      const orgId = this.resolveEffectiveOrgIdChecked(user, targetOrgIdForSuperAdmin);
      const item = db.storeItems.find((i) => i.id === rewardId && i.organizationId === orgId);
      if (!item || !item.active || item.archived) {
        throw new ApiHttpError(404, 'REWARD_NOT_AVAILABLE', 'Reward is not available in your catalog.');
      }
      if (!isRewardAvailableNow(item)) {
        throw new ApiHttpError(409, 'REWARD_NOT_YET_AVAILABLE', 'This reward is scheduled for a future date.');
      }
      if (isRewardExpired(item)) {
        throw new ApiHttpError(409, 'REWARD_EXPIRED', 'This reward offer has expired.');
      }
      if (!isRewardAudienceMatch(item, user)) {
        throw new ApiHttpError(403, 'AUDIENCE_RESTRICTED', 'This reward is restricted to a different member group.');
      }
      if (!isRewardClassroomMatch(item, user)) {
        throw new ApiHttpError(
          403,
          'CLASSROOM_SCOPE_DENIED',
          'This benefit is restricted to specific departments or teams.'
        );
      }
      if (!isRewardUserMatch(item, user)) {
        throw new ApiHttpError(
          403,
          'BENEFIT_USER_RESTRICTED',
          'This benefit is restricted to specific eligible employees.'
        );
      }
      if (!isBenefitOwnerApprovedForClaim(item)) {
        throw new ApiHttpError(
          403,
          'BENEFIT_OWNER_APPROVAL_REQUIRED',
          'Financial and employment-related benefits require explicit Business Owner approval before employees can claim them.'
        );
      }
      if (item.stock <= 0) {
        throw new ApiHttpError(409, 'OUT_OF_STOCK', 'This benefit is currently out of stock.');
      }
      if (item.perUserLimit && item.perUserLimit > 0) {
        const existingUserCount = db.redemptions.filter(
          (r) =>
            r.userId === user.id &&
            r.rewardId === item.id &&
            r.status !== 'rejected' &&
            r.status !== 'cancelled'
        ).length;
        if (existingUserCount >= item.perUserLimit) {
          throw new ApiHttpError(
            409,
            'PER_USER_LIMIT_REACHED',
            `Per-member claim limit (${item.perUserLimit}) reached for this benefit.`
          );
        }
      }
      if (
        cleanKey &&
        db.redemptions.some((r) => r.userId === user.id && r.idempotencyKey === cleanKey)
      ) {
        throw new ApiHttpError(409, 'DUPLICATE_REDEMPTION', 'This benefit claim was already processed.');
      }
      const nowMs = Date.now();
      const recentSameReward = db.redemptions.find(
        (r) =>
          r.userId === user.id &&
          r.rewardId === item.id &&
          nowMs - Date.parse(r.requestedAt) < 4000
      );
      if (recentSameReward) {
        throw new ApiHttpError(
          409,
          'DUPLICATE_REDEMPTION',
          'Please wait a moment before claiming the same benefit again.'
        );
      }
      if (user.coinsBalance < item.coinCost) {
        throw new ApiHttpError(
          400,
          'INSUFFICIENT_COINS',
          `You need ${item.coinCost} FocusCoins (balance: ${user.coinsBalance}).`
        );
      }

      user.coinsBalance -= item.coinCost;
      item.stock -= 1;

      const org = db.organizations.find((o) => o.id === orgId);
      if (org && org.domain === 'work') {
        assertOrgEntitlementInDb(
          db,
          org,
          'focus_coins_standard',
          user,
          'api_guard',
          'FocusCoins redemption requires an active VANTA subscription.'
        );
      }
      const entSnap = org ? evaluateOrganizationEntitlements(db, org, nowMs) : null;
      const activeWorkflow =
        entSnap?.featureMap.enterprise_approval_workflows
          ? (db.approvalWorkflowConfigs ?? []).find((w) => w.organizationId === orgId && w.enabled)
          : undefined;
      const autoApprovedByWorkflow = Boolean(
        activeWorkflow &&
          typeof activeWorkflow.autoApproveBelowCoins === 'number' &&
          item.coinCost < activeWorkflow.autoApproveBelowCoins &&
          !itemRequiresOwnerApproval(item)
      );
      const requiresHighValueOwnerApproval = Boolean(
        activeWorkflow &&
          typeof activeWorkflow.requireOwnerApprovalAboveCoins === 'number' &&
          item.coinCost >= activeWorkflow.requireOwnerApprovalAboveCoins
      );

      const userStructure = user.structureId
        ? db.structures.find((s) => s.id === user.structureId && s.organizationId === orgId)
        : undefined;
      const effectiveBenefitType = sanitizeBenefitFundingType(
        item.benefitType,
        item.category,
        item.providerType
      );
      const prefix = item.domain === 'school' ? 'AUR' : 'MRD';
      const code = `${prefix}-${crypto.randomInt(1000, 10000)}`;
      const nowIso = new Date().toISOString();
      const record: RedemptionRecord = {
        id: generateId('ord'),
        organizationId: item.organizationId,
        domain: item.domain,
        userId: user.id,
        userName: user.displayName,
        structureId: userStructure?.id ?? user.structureId,
        structureName: userStructure?.name,
        rewardId: item.id,
        rewardTitle: item.title,
        rewardImageUrl: item.imageUrl,
        category: item.category,
        benefitType: effectiveBenefitType,
        requiresApproval: Boolean(
          item.requiresApproval ||
            itemRequiresOwnerApproval(item) ||
            requiresHighValueOwnerApproval ||
            activeWorkflow?.requireManagerApproval
        ),
        recordedCostUsd:
          typeof item.recordedCostUsd === 'number' && Number.isFinite(item.recordedCostUsd)
            ? item.recordedCostUsd
            : undefined,
        coinCost: item.coinCost,
        status: autoApprovedByWorkflow ? 'approved' : 'requested',
        redemptionCode: code,
        idempotencyKey: cleanKey,
        requestedAt: nowIso,
        resolvedAt: autoApprovedByWorkflow ? nowIso : undefined,
        resolvedBy: autoApprovedByWorkflow ? 'Auto-Approved (Enterprise Workflow)' : undefined,
      };
      db.redemptions.unshift(record);

      appendLedger(db, {
        organizationId: item.organizationId,
        domain: item.domain,
        userId: user.id,
        userName: user.displayName,
        entryType: 'debit',
        source: 'reward_redemption',
        amount: item.coinCost,
        reason: `Claimed benefit: ${item.title} (${code})`,
        actorId: user.id,
        actorName: user.displayName,
      });

      pushNotification(
        db,
        user.id,
        item.organizationId,
        'Benefit Claim Submitted',
        `Your claim ${code} for "${item.title}" is pending employer fulfillment.`,
        'reward'
      );
      this.rebuildTenantIndexes(db);
      return record;
    });

    return {
      redemption,
      workspace: this.getWorkspaceForUser(userId, targetOrgIdForSuperAdmin),
    };
  }

  async customerLoyaltyCheckin(userId: string) {
    await this.store.update((db) => {
      const user = db.users.find((u) => u.id === userId);
      if (!user) throw new ApiHttpError(404, 'USER_NOT_FOUND', 'User not found.');
      if (user.domain !== 'work' && user.role !== 'platform:platform_admin') {
        throw new ApiHttpError(403, 'WORK_ONLY', 'Customer loyalty check-in is exclusive to VANTA.');
      }
      const bonus = 20;
      user.coinsBalance += bonus;
      user.lifetimeCoinsEarned += bonus;
      user.streakDays += 1;
      user.xpPoints += 40;
      user.level = computeLevel(user.xpPoints);
      user.loyaltyTier = computeLoyaltyTier(user.lifetimeCoinsEarned);

      appendLedger(db, {
        organizationId: user.organizationId,
        domain: 'work',
        userId: user.id,
        userName: user.displayName,
        entryType: 'credit',
        source: 'customer_visit',
        amount: bonus,
        reason: 'Flagship Loyalty Visit Check-in',
        actorId: user.id,
        actorName: user.displayName,
      });
      pushNotification(
        db,
        user.id,
        user.organizationId,
        `+${bonus} Loyalty Coins`,
        `Visit recorded! Current tier: ${user.loyaltyTier}.`,
        'reward'
      );
    });
    return this.getWorkspaceForUser(userId);
  }

  async adjustMemberPoints(
    actorId: string,
    input: { targetUserId: string; mode: 'award' | 'deduct'; amount: number; reason: string }
  ) {
    const amount = Math.round(Number(input.amount));
    const reason = (input.reason ?? '').trim();
    if (!Number.isFinite(amount) || amount < 1 || amount > 1000) {
      throw new ApiHttpError(400, 'INVALID_AMOUNT', 'Amount must be between 1 and 1000 FocusCoins.');
    }

    await this.store.update((db) => {
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
      const allowedByPerm = hasGranularPermission(actor, 'rewards:manage_points');
      if (!isStaffOrAdmin(actor.role) && !allowedByPerm) {
        this.failAuthz(
          actor.id,
          403,
          'FORBIDDEN',
          'Only teachers, managers, and administrators can adjust points.',
          input.targetUserId
        );
      }
      if (!allowedByPerm) {
        this.failAuthz(
          actor.id,
          403,
          'PERMISSION_DENIED',
          'Reward management permission is required to adjust member points.',
          input.targetUserId
        );
      }

      const target = db.users.find((u) => u.id === input.targetUserId);
      if (!target) throw new ApiHttpError(404, 'TARGET_NOT_FOUND', 'Recipient user not found.');

      if (actor.role !== 'platform:platform_admin' && target.organizationId !== actor.organizationId) {
        this.failAuthz(
          actor.id,
          403,
          'CROSS_ORG_DENIED',
          'Cross-organization access is strictly prohibited.',
          input.targetUserId
        );
      }

      const isOrgWideActor = isFullOrgAdmin(actor.role) && !actor.customPermissions?.teamScopedOnly;
      if (!isOrgWideActor) {
        const authorizedIds = getAuthorizedStructureIds(db, actor, target.organizationId);
        const targetIsMember =
          target.role === 'school:student' ||
          target.role === 'work:employee' ||
          target.role === 'work:customer';
        if (
          !targetIsMember ||
          !target.structureId ||
          !authorizedIds.includes(target.structureId)
        ) {
          this.failAuthz(
            actor.id,
            403,
            'CLASSROOM_SCOPE_DENIED',
            'Managers and teachers can only adjust points for members in their assigned groups or branches.',
            input.targetUserId
          );
        }
      }

      const org = db.organizations.find((o) => o.id === target.organizationId);
      if (input.mode === 'deduct' && (org?.pointsConfig.requireReasonOnDeduct ?? true) && reason.length < 3) {
        throw new ApiHttpError(
          400,
          'REASON_REQUIRED',
          'A clear written explanation (at least 3 characters) is required when deducting points.'
        );
      }

      const finalReason =
        reason.length >= 2
          ? reason
          : input.mode === 'award'
          ? 'Teacher positive recognition'
          : 'Policy point adjustment';

      if (input.mode === 'award') {
        target.coinsBalance += amount;
        target.lifetimeCoinsEarned += amount;
        target.xpPoints += amount * 2;
        target.level = computeLevel(target.xpPoints);
        if (target.role === 'work:customer') {
          target.loyaltyTier = computeLoyaltyTier(target.lifetimeCoinsEarned);
        }
      } else {
        target.coinsBalance = Math.max(0, target.coinsBalance - amount);
      }

      appendLedger(db, {
        organizationId: target.organizationId,
        domain: target.domain === 'platform' ? 'school' : target.domain,
        userId: target.id,
        userName: target.displayName,
        entryType: input.mode === 'award' ? 'credit' : 'debit',
        source: input.mode === 'award' ? 'teacher_award' : 'teacher_deduct',
        amount,
        reason: finalReason,
        actorId: actor.id,
        actorName: actor.displayName,
      });

      pushNotification(
        db,
        target.id,
        target.organizationId,
        input.mode === 'award' ? `+${amount} FocusCoins Awarded` : `-${amount} FocusCoins Adjusted`,
        `${actor.displayName}: ${finalReason}`,
        'points'
      );

      appendAudit(
        db,
        actor,
        input.mode === 'award' ? 'POINTS_AWARD' : 'POINTS_DEDUCT',
        `${input.mode === 'award' ? '+' : '-'}${amount} coins for ${target.displayName} (${finalReason})`,
        target.organizationId,
        target.id
      );
    });

    return this.getWorkspaceForUser(actorId);
  }

  async createStructure(
    actorId: string,
    input: {
      name: string;
      structureType: StructureUnitRecord['structureType'];
      leadUserId?: string;
      parentBranchId?: string;
      targetOrgId?: string;
    }
  ) {
    const name = input.name.trim();
    if (name.length < 2) {
      throw new ApiHttpError(400, 'INVALID_NAME', 'Team or department name must be at least 2 characters.');
    }

    await this.store.update((db) => {
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'User not found.');
      if (isFullOrgAdmin(actor.role)) {
        if (!hasOrgAdminPermission(actor, 'manage_teams') && !hasGranularPermission(actor, 'org:manage_teams')) {
          this.failAuthz(
            actor.id,
            403,
            'PERMISSION_DENIED',
            'Team and department management permission is required.'
          );
        }
      } else if (!isScopedLead(actor.role) && !hasGranularPermission(actor, 'org:manage_teams')) {
        this.failAuthz(actor.id, 403, 'FORBIDDEN', 'Insufficient role permissions.');
      } else if (isScopedLead(actor.role) && !hasGranularPermission(actor, 'org:manage_teams')) {
        this.failAuthz(
          actor.id,
          403,
          'PERMISSION_DENIED',
          'Team and department management permission is required.'
        );
      }

      const orgId = this.resolveEffectiveOrgIdChecked(actor, input.targetOrgId);
      const org = db.organizations.find((o) => o.id === orgId);
      if (!org) throw new ApiHttpError(404, 'ORG_NOT_FOUND', 'Organization not found.');

      if (org.domain === 'work') {
        if (input.structureType === 'branch' || input.structureType === 'storefront') {
          assertOrgEntitlementInDb(
            db,
            org,
            'multi_branch_hierarchy',
            actor,
            'team_guard',
            'Multi-branch hierarchy structures require VANTA Enterprise.'
          );
        } else if (input.structureType === 'department') {
          assertOrgEntitlementInDb(
            db,
            org,
            'unlimited_teams_departments',
            actor,
            'team_guard',
            'Department hierarchy structures require VANTA Growth or Enterprise.'
          );
        }
        const entSnap = assertOrgEntitlementInDb(db, org, 'focus_coins_standard', actor, 'team_guard');
        if (entSnap.maxTeams !== null && !entSnap.featureMap.unlimited_teams_departments) {
          const existingCount = db.structures.filter((s) => s.organizationId === org.id).length;
          if (existingCount >= entSnap.maxTeams) {
            recordEntitlementViolationInDb(db, {
              org,
              affectedFeature: 'unlimited_teams_departments',
              expectedEntitlement: `${entSnap.planName} max ${entSnap.maxTeams} teams`,
              actualAttemptOrDiscrepancy: `Attempted to create structure #${existingCount + 1} (${input.structureType}) exceeding ${entSnap.planName} cap of ${entSnap.maxTeams}.`,
              severity: 'violation',
              detectionSource: 'team_guard',
              actor,
            });
            throw new ApiHttpError(
              403,
              'TEAM_LIMIT_REACHED',
              `${entSnap.planName} supports up to ${entSnap.maxTeams} teams. Upgrade to VANTA Growth or Enterprise for unlimited teams and departments.`
            );
          }
        }
      }

      if (!isFullOrgAdmin(actor.role)) {
        const authorizedIds = getAuthorizedStructureIds(db, actor, org.id);
        if (input.parentBranchId && !authorizedIds.includes(input.parentBranchId)) {
          this.failAuthz(
            actor.id,
            403,
            'CLASSROOM_SCOPE_DENIED',
            'Managers can only create sub-teams inside their authorized branch or team.'
          );
        }
      }

      let leadId = actor.id;
      if (input.leadUserId) {
        const leadUser = db.users.find((u) => u.id === input.leadUserId && u.organizationId === org.id);
        if (!leadUser) {
          throw new ApiHttpError(400, 'INVALID_LEAD', 'Assigned manager must belong to your organization.');
        }
        leadId = leadUser.id;
      }

      let parentBranchId = isBranchAdmin(actor.role) && actor.structureId ? actor.structureId : undefined;
      if (input.parentBranchId) {
        const parentUnit = db.structures.find(
          (s) => s.id === input.parentBranchId && s.organizationId === org.id
        );
        if (!parentUnit) {
          throw new ApiHttpError(
            400,
            'INVALID_PARENT_STRUCTURE',
            'Parent branch or department must belong to your organization.'
          );
        }
        parentBranchId = parentUnit.id;
      }

      const unit: StructureUnitRecord = {
        id: generateId(org.domain === 'school' ? 'cls' : 'team'),
        organizationId: org.id,
        domain: org.domain,
        structureType: input.structureType,
        parentBranchId,
        name,
        leadUserId: leadId,
        active: true,
        participantCount: 0,
        weeklyAggregateMinutes: 0,
        goalParticipationRate: 100,
        healthyBreakRate: 100,
        createdAt: new Date().toISOString(),
      };
      db.structures.push(unit);
      syncStructureParticipantCounts(db, org.id);
      this.rebuildTenantIndexes(db);
      appendAudit(db, actor, 'STRUCTURE_CREATE', `Created ${unit.structureType}: ${unit.name}`, org.id, unit.id);
    });

    return this.getWorkspaceForUser(actorId, input.targetOrgId);
  }

  async updateStructure(
    actorId: string,
    structureId: string,
    patch: {
      name?: string;
      structureType?: StructureUnitRecord['structureType'];
      leadUserId?: string | null;
      active?: boolean;
      targetOrgId?: string;
    }
  ) {
    await this.store.update((db) => {
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'User not found.');
      if (!hasOrgAdminPermission(actor, 'manage_teams') && !hasGranularPermission(actor, 'org:manage_teams')) {
        this.failAuthz(
          actor.id,
          403,
          'PERMISSION_DENIED',
          'Team and department management permission is required.',
          structureId
        );
      }
      this.resolveEffectiveOrgIdChecked(actor, patch.targetOrgId);
      const unit = db.structures.find((s) => s.id === structureId);
      if (!unit) throw new ApiHttpError(404, 'STRUCTURE_NOT_FOUND', 'Team or department not found.');
      if (actor.role !== 'platform:platform_admin' && unit.organizationId !== actor.organizationId) {
        this.failAuthz(actor.id, 403, 'CROSS_ORG_DENIED', 'Cross-organization team edit denied.', structureId);
      }
      const org = db.organizations.find((o) => o.id === unit.organizationId);
      if (org && org.domain === 'work') {
        assertOrgEntitlementInDb(db, org, 'focus_coins_standard', actor, 'team_guard');
        if (patch.structureType === 'branch' || patch.structureType === 'storefront') {
          assertOrgEntitlementInDb(
            db,
            org,
            'multi_branch_hierarchy',
            actor,
            'team_guard',
            'Multi-branch hierarchy structures require VANTA Enterprise.'
          );
        } else if (patch.structureType === 'department') {
          assertOrgEntitlementInDb(
            db,
            org,
            'unlimited_teams_departments',
            actor,
            'team_guard',
            'Department hierarchy structures require VANTA Growth or Enterprise.'
          );
        }
      }
      if (typeof patch.name === 'string') {
        const clean = patch.name.trim();
        if (clean.length < 2) {
          throw new ApiHttpError(400, 'INVALID_NAME', 'Team or department name must be at least 2 characters.');
        }
        unit.name = clean;
      }
      if (
        patch.structureType === 'department' ||
        patch.structureType === 'team' ||
        patch.structureType === 'branch' ||
        patch.structureType === 'storefront' ||
        patch.structureType === 'classroom' ||
        patch.structureType === 'grade'
      ) {
        unit.structureType = patch.structureType;
      }
      if (patch.leadUserId !== undefined) {
        if (!patch.leadUserId) {
          unit.leadUserId = undefined;
        } else {
          const lead = db.users.find(
            (u) => u.id === patch.leadUserId && u.organizationId === unit.organizationId
          );
          if (!lead) {
            throw new ApiHttpError(400, 'INVALID_LEAD', 'Team manager must belong to your organization.');
          }
          unit.leadUserId = lead.id;
        }
      }
      if (typeof patch.active === 'boolean') {
        unit.active = patch.active;
      }
      syncStructureParticipantCounts(db, unit.organizationId);
      appendAudit(
        db,
        actor,
        'STRUCTURE_UPDATE',
        `Updated ${unit.structureType} "${unit.name}" (active=${unit.active})`,
        unit.organizationId,
        unit.id
      );
    });

    return this.getWorkspaceForUser(actorId, patch.targetOrgId);
  }

  async deleteStructure(actorId: string, structureId: string, targetOrgId?: string) {
    await this.store.update((db) => {
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'User not found.');
      if (!hasOrgAdminPermission(actor, 'manage_teams') && !hasGranularPermission(actor, 'org:manage_teams')) {
        this.failAuthz(
          actor.id,
          403,
          'PERMISSION_DENIED',
          'Team and department management permission is required.',
          structureId
        );
      }
      this.resolveEffectiveOrgIdChecked(actor, targetOrgId);
      const idx = db.structures.findIndex((s) => s.id === structureId);
      if (idx === -1) throw new ApiHttpError(404, 'STRUCTURE_NOT_FOUND', 'Team or department not found.');
      const unit = db.structures[idx];
      if (actor.role !== 'platform:platform_admin' && unit.organizationId !== actor.organizationId) {
        this.failAuthz(actor.id, 403, 'CROSS_ORG_DENIED', 'Cross-organization deletion denied.', structureId);
      }

      db.structures.splice(idx, 1);
      for (const u of db.users) {
        if (u.organizationId === unit.organizationId && u.structureId === unit.id) {
          u.structureId = undefined;
        }
      }
      syncStructureParticipantCounts(db, unit.organizationId);
      this.rebuildTenantIndexes(db);
      appendAudit(
        db,
        actor,
        'STRUCTURE_DELETE',
        `Removed ${unit.structureType} "${unit.name}"`,
        unit.organizationId,
        unit.id
      );
    });

    return this.getWorkspaceForUser(actorId, targetOrgId);
  }

  async createChallenge(
    actorId: string,
    input: {
      title: string;
      description: string;
      cadence: ChallengeRecord['cadence'];
      targetMinutesOrCount: number;
      unit: ChallengeRecord['unit'];
      coinReward: number;
      targetOrgId?: string;
    }
  ) {
    const title = input.title.trim();
    if (title.length < 3) {
      throw new ApiHttpError(400, 'INVALID_TITLE', 'Challenge title must be at least 3 characters.');
    }

    await this.store.update((db) => {
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'User not found.');
      if (!isStaffOrAdmin(actor.role)) {
        throw new ApiHttpError(403, 'FORBIDDEN', 'Only teachers, managers, or administrators can create challenges.');
      }
      const orgId = getEffectiveOrgId(actor, input.targetOrgId);
      const org = db.organizations.find((o) => o.id === orgId);
      if (!org) throw new ApiHttpError(404, 'ORG_NOT_FOUND', 'Organization not found.');

      const chg: ChallengeRecord = {
        id: generateId('chg'),
        organizationId: org.id,
        domain: org.domain,
        title,
        description: input.description.trim() || 'Build steady, balanced focus consistency together.',
        cadence: input.cadence,
        targetMinutesOrCount: Math.max(1, Math.round(input.targetMinutesOrCount)),
        unit: input.unit,
        coinReward: Math.max(5, Math.min(500, Math.round(input.coinReward))),
        createdBy: actor.displayName,
        active: true,
        createdAt: new Date().toISOString(),
      };
      db.challenges.unshift(chg);
      appendAudit(db, actor, 'CHALLENGE_CREATE', `Created challenge "${chg.title}" (+${chg.coinReward} coins)`, org.id, chg.id);
    });

    return this.getWorkspaceForUser(actorId, input.targetOrgId);
  }

  async createStoreItem(
    actorId: string,
    input: {
      title: string;
      description: string;
      category: string;
      coinCost: number;
      stock: number;
      imageUrl?: string;
      featured?: boolean;
      popular?: boolean;
      isNew?: boolean;
      active?: boolean;
      archived?: boolean;
      availableFrom?: string;
      perUserLimit?: number;
      limitedTimeLabel?: string;
      targetAudience?: RewardStoreItemRecord['targetAudience'];
      allowedStructureIds?: string[];
      allowedUserIds?: string[];
      benefitType?: BenefitFundingType;
      requiresApproval?: boolean;
      employerApproved?: boolean;
      recordedCostUsd?: number | null;
      fulfillmentType?: RewardStoreItemRecord['fulfillmentType'];
      providerType?: RewardStoreItemRecord['providerType'];
      exclusive?: boolean;
      redemptionTerms?: string;
      expiresAt?: string;
      targetOrgId?: string;
    }
  ) {
    const title = (input.title ?? '').trim();
    if (title.length < 2) {
      throw new ApiHttpError(400, 'INVALID_TITLE', 'Benefit title is required.');
    }
    const rawCost = Number(input.coinCost);
    if (!Number.isFinite(rawCost) || rawCost < 1) {
      throw new ApiHttpError(400, 'INVALID_PRICE', 'FocusCoins cost must be at least 1 FocusCoin.');
    }
    const rawStock = Number(input.stock);
    if (!Number.isFinite(rawStock) || rawStock < 0) {
      throw new ApiHttpError(400, 'INVALID_STOCK', 'Stock quantity cannot be negative.');
    }
    let cleanRecordedCostUsd: number | undefined;
    if (input.recordedCostUsd !== undefined && input.recordedCostUsd !== null) {
      const parsedUsd = Number(input.recordedCostUsd);
      if (!Number.isFinite(parsedUsd) || parsedUsd < 0 || parsedUsd > 1_000_000) {
        throw new ApiHttpError(400, 'INVALID_RECORDED_COST', 'Recorded employer cost must be a valid non-negative amount.');
      }
      cleanRecordedCostUsd = Math.round(parsedUsd * 100) / 100;
    }

    await this.store.update((db) => {
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'User not found.');
      this.assertNotPlatformOwnerOnCustomerOps(actor, 'organization benefits catalog creation', input.targetOrgId);
      if (!hasGranularPermission(actor, 'rewards:create')) {
        this.failAuthz(
          actor.id,
          403,
          'PERMISSION_DENIED',
          'Benefits catalog management permission is required.'
        );
      }
      const orgId = this.resolveEffectiveOrgIdChecked(actor, input.targetOrgId);
      const org = db.organizations.find((o) => o.id === orgId);
      if (!org) throw new ApiHttpError(404, 'ORG_NOT_FOUND', 'Organization not found.');
      if (org.domain === 'work') {
        assertOrgEntitlementInDb(
          db,
          org,
          'customized_rewards_catalog',
          actor,
          'api_guard',
          'Creating custom rewards or employer benefits requires VANTA Growth or Enterprise.'
        );
      }

      const category =
        (input.category ?? '').trim() ||
        (org.domain === 'work' ? 'Recognition & Team Benefits' : 'School Privileges');
      const imageUrl = sanitizeRewardImageUrl(input.imageUrl, category);
      const providerType =
        input.providerType ??
        (input.fulfillmentType === 'preview' ? 'external_partner' : 'organization');
      const benefitType = sanitizeBenefitFundingType(input.benefitType, category, providerType);

      const validOrgStructureIds = new Set(
        db.structures.filter((s) => s.organizationId === org.id).map((s) => s.id)
      );
      const cleanStructures = Array.isArray(input.allowedStructureIds)
        ? Array.from(new Set(input.allowedStructureIds.filter((id) => validOrgStructureIds.has(id))))
        : [];

      const validOrgUserIds = new Set(
        db.users.filter((u) => u.organizationId === org.id).map((u) => u.id)
      );
      const cleanUserIds = Array.isArray(input.allowedUserIds)
        ? Array.from(new Set(input.allowedUserIds.filter((id) => validOrgUserIds.has(id))))
        : [];

      const actorIsOwner = isBusinessOwner(actor.role) || actor.role === 'school:admin';
      const mustRequireOwnerApproval = itemRequiresOwnerApproval({
        category,
        benefitType,
      });
      const requiresApproval = mustRequireOwnerApproval || Boolean(input.requiresApproval);
      const employerApproved = mustRequireOwnerApproval
        ? actorIsOwner
          ? input.employerApproved !== false
          : false
        : actorIsOwner
        ? input.employerApproved ?? true
        : undefined;

      const nowIso = new Date().toISOString();
      const newItem: RewardStoreItemRecord = {
        id: generateId('rew'),
        organizationId: org.id,
        domain: org.domain,
        title,
        description: (input.description ?? '').trim() || 'Curated benefit inside the organization Employee Benefits Center.',
        category,
        coinCost: Math.min(1_000_000, Math.max(1, Math.round(rawCost))),
        imageUrl,
        featured: Boolean(input.featured),
        popular: Boolean(input.popular),
        isNew: input.isNew ?? true,
        limitedTimeLabel: input.limitedTimeLabel?.trim() || undefined,
        stock: Math.max(0, Math.round(rawStock)),
        active: input.active ?? true,
        archived: Boolean(input.archived),
        availableFrom: input.availableFrom?.trim() || undefined,
        perUserLimit:
          typeof input.perUserLimit === 'number' &&
          Number.isFinite(input.perUserLimit) &&
          input.perUserLimit >= 1
            ? Math.min(100, Math.round(input.perUserLimit))
            : undefined,
        targetAudience: input.targetAudience ?? 'all',
        allowedStructureIds: cleanStructures.length > 0 ? cleanStructures : undefined,
        allowedUserIds: cleanUserIds.length > 0 ? cleanUserIds : undefined,
        benefitType,
        requiresApproval,
        employerApproved,
        employerApprovedById: employerApproved ? actor.id : undefined,
        employerApprovedAt: employerApproved ? nowIso : undefined,
        recordedCostUsd: cleanRecordedCostUsd,
        fulfillmentType:
          input.fulfillmentType ?? (providerType === 'organization' ? 'live' : 'preview'),
        providerType,
        exclusive: Boolean(input.exclusive),
        redemptionTerms:
          input.redemptionTerms?.trim() ||
          (benefitType === 'employer_funded'
            ? 'Employer-funded corporate benefit. Subject to Business Owner authorization and internal HR/finance fulfillment.'
            : providerType === 'organization'
            ? 'Fulfilled by your organization People & Operations team upon verification.'
            : 'Third-party partner voucher. Fulfillment subject to partner issuance terms.'),
        expiresAt: input.expiresAt?.trim() || undefined,
        customEdited: true,
        updatedAt: nowIso,
        updatedBy: actor.id,
        createdAt: nowIso,
      };
      db.storeItems.unshift(newItem);
      this.rebuildTenantIndexes(db);
      appendAudit(
        db,
        actor,
        'STORE_ITEM_CREATE',
        `Added benefit "${newItem.title}" (${newItem.coinCost} FocusCoins, type=${benefitType}, stock=${newItem.stock}, ownerApproved=${Boolean(employerApproved)})`,
        org.id,
        newItem.id
      );
    });

    return this.getWorkspaceForUser(actorId, input.targetOrgId);
  }

  async updateStoreItem(
    actorId: string,
    itemId: string,
    patch: Partial<
      Pick<
        RewardStoreItemRecord,
        | 'title'
        | 'description'
        | 'category'
        | 'coinCost'
        | 'stock'
        | 'imageUrl'
        | 'active'
        | 'archived'
        | 'availableFrom'
        | 'perUserLimit'
        | 'featured'
        | 'popular'
        | 'isNew'
        | 'exclusive'
        | 'targetAudience'
        | 'allowedStructureIds'
        | 'allowedUserIds'
        | 'benefitType'
        | 'requiresApproval'
        | 'employerApproved'
        | 'providerType'
        | 'fulfillmentType'
        | 'redemptionTerms'
        | 'limitedTimeLabel'
        | 'expiresAt'
      >
    > & { recordedCostUsd?: number | null },
    targetOrgIdForSuperAdmin?: string
  ) {
    await this.store.update((db) => {
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'User not found.');
      this.assertNotPlatformOwnerOnCustomerOps(actor, 'organization benefits catalog update', targetOrgIdForSuperAdmin);
      if (!hasGranularPermission(actor, 'rewards:edit')) {
        this.failAuthz(
          actor.id,
          403,
          'PERMISSION_DENIED',
          'Benefits catalog management permission is required.',
          itemId
        );
      }
      this.resolveEffectiveOrgIdChecked(actor, targetOrgIdForSuperAdmin);
      const item = db.storeItems.find((i) => i.id === itemId);
      if (!item) throw new ApiHttpError(404, 'ITEM_NOT_FOUND', 'Benefit item not found.');
      if (actor.role !== 'platform:platform_admin' && item.organizationId !== actor.organizationId) {
        this.failAuthz(actor.id, 403, 'CROSS_ORG_DENIED', 'Cross-organization mutation denied.', itemId);
      }
      const org = db.organizations.find((o) => o.id === item.organizationId);
      if (org && org.domain === 'work') {
        assertOrgEntitlementInDb(
          db,
          org,
          'customized_rewards_catalog',
          actor,
          'api_guard',
          'Customizing store rewards or employer benefits requires VANTA Growth or Enterprise.'
        );
      }

      const actorIsOwner = isBusinessOwner(actor.role) || actor.role === 'school:admin';
      const prevCost = item.coinCost;
      const prevStock = item.stock;
      const prevCategory = item.category;
      const prevBenefitType = item.benefitType;
      let textEdited = false;

      if (typeof patch.category === 'string' && patch.category.trim().length >= 2) {
        item.category = patch.category.trim();
      }
      if (typeof patch.title === 'string') {
        const trimmed = patch.title.trim();
        if (trimmed.length < 2) {
          throw new ApiHttpError(400, 'INVALID_TITLE', 'Benefit title is required.');
        }
        if (trimmed !== item.title) textEdited = true;
        item.title = trimmed;
      }
      if (typeof patch.description === 'string') {
        const trimmed = patch.description.trim();
        if (trimmed.length >= 2) {
          if (trimmed !== item.description) textEdited = true;
          item.description = trimmed;
        }
      }
      if (typeof patch.imageUrl === 'string') {
        item.imageUrl = sanitizeRewardImageUrl(patch.imageUrl, item.category);
      }
      if (typeof patch.coinCost === 'number') {
        if (!Number.isFinite(patch.coinCost) || patch.coinCost < 1) {
          throw new ApiHttpError(400, 'INVALID_PRICE', 'FocusCoins cost must be at least 1 FocusCoin.');
        }
        item.coinCost = Math.min(1_000_000, Math.max(1, Math.round(patch.coinCost)));
      }
      if (typeof patch.stock === 'number') {
        if (!Number.isFinite(patch.stock) || patch.stock < 0) {
          throw new ApiHttpError(400, 'INVALID_STOCK', 'Stock quantity cannot be negative.');
        }
        item.stock = Math.max(0, Math.round(patch.stock));
      }
      if (typeof patch.active === 'boolean') {
        item.active = patch.active;
      }
      if (typeof patch.featured === 'boolean') {
        item.featured = patch.featured;
      }
      if (typeof patch.popular === 'boolean') {
        item.popular = patch.popular;
      }
      if (typeof patch.isNew === 'boolean') {
        item.isNew = patch.isNew;
      }
      if (typeof patch.exclusive === 'boolean') {
        item.exclusive = patch.exclusive;
      }
      if (
        patch.targetAudience === 'all' ||
        patch.targetAudience === 'students' ||
        patch.targetAudience === 'employees' ||
        patch.targetAudience === 'customers'
      ) {
        item.targetAudience = patch.targetAudience;
      }
      if (Array.isArray(patch.allowedStructureIds)) {
        const validOrgStructureIds = new Set(
          db.structures.filter((s) => s.organizationId === item.organizationId).map((s) => s.id)
        );
        const clean = Array.from(
          new Set(patch.allowedStructureIds.filter((id) => validOrgStructureIds.has(id)))
        );
        item.allowedStructureIds = clean.length > 0 ? clean : undefined;
      }
      if (Array.isArray(patch.allowedUserIds)) {
        const validOrgUserIds = new Set(
          db.users.filter((u) => u.organizationId === item.organizationId).map((u) => u.id)
        );
        const cleanUsers = Array.from(
          new Set(patch.allowedUserIds.filter((id) => validOrgUserIds.has(id)))
        );
        item.allowedUserIds = cleanUsers.length > 0 ? cleanUsers : undefined;
      }
      if (patch.providerType) {
        item.providerType = patch.providerType;
        item.fulfillmentType = patch.providerType === 'organization' ? 'live' : 'preview';
      } else if (patch.fulfillmentType) {
        item.fulfillmentType = patch.fulfillmentType;
      }
      if (patch.benefitType !== undefined) {
        item.benefitType = sanitizeBenefitFundingType(
          patch.benefitType,
          item.category,
          item.providerType
        );
      }
      if (patch.recordedCostUsd !== undefined) {
        if (patch.recordedCostUsd === null) {
          item.recordedCostUsd = undefined;
        } else {
          const parsedUsd = Number(patch.recordedCostUsd);
          if (!Number.isFinite(parsedUsd) || parsedUsd < 0 || parsedUsd > 1_000_000) {
            throw new ApiHttpError(
              400,
              'INVALID_RECORDED_COST',
              'Recorded employer cost must be a valid non-negative amount.'
            );
          }
          item.recordedCostUsd = Math.round(parsedUsd * 100) / 100;
        }
      }
      if (typeof patch.requiresApproval === 'boolean') {
        item.requiresApproval = patch.requiresApproval;
      }
      const nowRequiresOwnerApproval = itemRequiresOwnerApproval(item);
      if (nowRequiresOwnerApproval) {
        item.requiresApproval = true;
      }
      if (typeof patch.employerApproved === 'boolean') {
        if (!actorIsOwner) {
          this.failAuthz(
            actor.id,
            403,
            'OWNER_APPROVAL_REQUIRED',
            'Only the Business Owner can approve or revoke employer-funded benefits.',
            itemId
          );
        }
        item.employerApproved = patch.employerApproved;
        item.employerApprovedById = patch.employerApproved ? actor.id : undefined;
        item.employerApprovedAt = patch.employerApproved ? new Date().toISOString() : undefined;
      } else if (
        nowRequiresOwnerApproval &&
        !actorIsOwner &&
        (item.category !== prevCategory || item.benefitType !== prevBenefitType || patch.recordedCostUsd !== undefined)
      ) {
        // Non-owner modified financial/HR classification or cost — require fresh Business Owner approval
        item.employerApproved = false;
        item.employerApprovedById = undefined;
        item.employerApprovedAt = undefined;
      }
      if (typeof patch.redemptionTerms === 'string') {
        const nextTerms = patch.redemptionTerms.trim() || undefined;
        if (nextTerms !== item.redemptionTerms) textEdited = true;
        item.redemptionTerms = nextTerms;
      }
      if (typeof patch.limitedTimeLabel === 'string') {
        const nextLabel = patch.limitedTimeLabel.trim() || undefined;
        if (nextLabel !== item.limitedTimeLabel) textEdited = true;
        item.limitedTimeLabel = nextLabel;
      }
      if (typeof patch.expiresAt === 'string') {
        item.expiresAt = patch.expiresAt.trim() || undefined;
      }
      if (typeof patch.archived === 'boolean') {
        item.archived = patch.archived;
        if (patch.archived) {
          item.active = false;
        }
      }
      if (typeof patch.availableFrom === 'string') {
        item.availableFrom = patch.availableFrom.trim() || undefined;
      }
      if (patch.perUserLimit !== undefined) {
        item.perUserLimit =
          typeof patch.perUserLimit === 'number' &&
          Number.isFinite(patch.perUserLimit) &&
          patch.perUserLimit >= 1
            ? Math.min(100, Math.round(patch.perUserLimit))
            : undefined;
      }
      if (textEdited) {
        item.customEdited = true;
      }
      item.updatedAt = new Date().toISOString();
      item.updatedBy = actor.id;

      const deltaParts: string[] = [];
      if (prevCost !== item.coinCost) deltaParts.push(`price ${prevCost}->${item.coinCost}`);
      if (prevStock !== item.stock) deltaParts.push(`stock ${prevStock}->${item.stock}`);
      if (typeof patch.active === 'boolean') deltaParts.push(item.active ? 'activated' : 'disabled');
      const deltaNote = deltaParts.length > 0 ? ` (${deltaParts.join(', ')})` : ` (${item.coinCost} FocusCoins, stock=${item.stock})`;
      appendAudit(
        db,
        actor,
        'STORE_ITEM_UPDATE',
        `Updated benefit "${item.title}"${deltaNote}`,
        item.organizationId,
        item.id
      );
    });
    return this.getWorkspaceForUser(actorId, targetOrgIdForSuperAdmin);
  }

  async replaceStoreItem(
    actorId: string,
    oldItemId: string,
    input: {
      title: string;
      description?: string;
      category?: string;
      coinCost: number;
      stock: number;
      imageUrl?: string;
      featured?: boolean;
      popular?: boolean;
      isNew?: boolean;
      limitedTimeLabel?: string;
      targetAudience?: RewardStoreItemRecord['targetAudience'];
      allowedStructureIds?: string[];
      fulfillmentType?: RewardStoreItemRecord['fulfillmentType'];
      providerType?: RewardStoreItemRecord['providerType'];
      exclusive?: boolean;
      redemptionTerms?: string;
      expiresAt?: string;
      targetOrgId?: string;
    }
  ) {
    const title = (input.title ?? '').trim();
    if (title.length < 2) {
      throw new ApiHttpError(400, 'INVALID_TITLE', 'Replacement reward title is required.');
    }
    const rawCost = Number(input.coinCost);
    if (!Number.isFinite(rawCost) || rawCost < 1) {
      throw new ApiHttpError(400, 'INVALID_PRICE', 'Reward point price must be at least 1 FocusCoin.');
    }
    const rawStock = Number(input.stock);
    if (!Number.isFinite(rawStock) || rawStock < 0) {
      throw new ApiHttpError(400, 'INVALID_STOCK', 'Stock quantity cannot be negative.');
    }

    await this.store.update((db) => {
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'User not found.');
      if (!hasGranularPermission(actor, 'rewards:edit')) {
        this.failAuthz(
          actor.id,
          403,
          'PERMISSION_DENIED',
          'Reward catalog management permission is required.',
          oldItemId
        );
      }
      this.resolveEffectiveOrgIdChecked(actor, input.targetOrgId);
      const oldIdx = db.storeItems.findIndex((i) => i.id === oldItemId);
      if (oldIdx === -1) throw new ApiHttpError(404, 'ITEM_NOT_FOUND', 'Original reward not found.');
      const oldItem = db.storeItems[oldIdx];
      if (actor.role !== 'platform:platform_admin' && oldItem.organizationId !== actor.organizationId) {
        this.failAuthz(actor.id, 403, 'CROSS_ORG_DENIED', 'Cross-organization mutation denied.', oldItemId);
      }
      const org = db.organizations.find((o) => o.id === oldItem.organizationId);
      if (org && org.domain === 'work') {
        assertOrgEntitlementInDb(
          db,
          org,
          'customized_rewards_catalog',
          actor,
          'api_guard',
          'Replacing catalog rewards requires VANTA Growth or Enterprise.'
        );
      }

      const category = (input.category ?? '').trim() || oldItem.category;
      const imageUrl = sanitizeRewardImageUrl(input.imageUrl, category);
      const providerType = input.providerType ?? oldItem.providerType ?? 'organization';
      const validOrgStructureIds = new Set(
        db.structures.filter((s) => s.organizationId === oldItem.organizationId).map((s) => s.id)
      );
      const cleanStructures = Array.isArray(input.allowedStructureIds)
        ? Array.from(new Set(input.allowedStructureIds.filter((id) => validOrgStructureIds.has(id))))
        : oldItem.allowedStructureIds;

      const nowIso = new Date().toISOString();
      const newItem: RewardStoreItemRecord = {
        id: generateId('rew'),
        organizationId: oldItem.organizationId,
        domain: oldItem.domain,
        title,
        description:
          (input.description ?? '').trim() || 'Replacement reward inside the organization catalog.',
        category,
        coinCost: Math.min(1_000_000, Math.max(1, Math.round(rawCost))),
        imageUrl,
        featured: input.featured ?? oldItem.featured,
        popular: input.popular ?? false,
        isNew: input.isNew ?? true,
        limitedTimeLabel: input.limitedTimeLabel?.trim() || undefined,
        stock: Math.max(0, Math.round(rawStock)),
        active: true,
        targetAudience: input.targetAudience ?? oldItem.targetAudience,
        allowedStructureIds:
          cleanStructures && cleanStructures.length > 0 ? cleanStructures : undefined,
        fulfillmentType:
          input.fulfillmentType ?? (providerType === 'organization' ? 'live' : 'preview'),
        providerType,
        exclusive: input.exclusive ?? oldItem.exclusive,
        redemptionTerms:
          input.redemptionTerms?.trim() ||
          oldItem.redemptionTerms ||
          'Collected from your organization desk once staff confirms your voucher.',
        expiresAt: input.expiresAt?.trim() || undefined,
        customEdited: true,
        replacedFromId: oldItem.id,
        updatedAt: nowIso,
        updatedBy: actor.id,
        createdAt: nowIso,
      };

      // Archive previous item (preserving redemption audit integrity) & insert replacement in same catalog position
      oldItem.active = false;
      oldItem.replacedById = newItem.id;
      oldItem.updatedAt = nowIso;
      oldItem.updatedBy = actor.id;
      db.storeItems.splice(oldIdx, 0, newItem);
      this.rebuildTenantIndexes(db);

      appendAudit(
        db,
        actor,
        'STORE_ITEM_REPLACE',
        `Replaced reward "${oldItem.title}" with "${newItem.title}" (${newItem.coinCost} coins, stock=${newItem.stock})`,
        oldItem.organizationId,
        newItem.id
      );
    });

    return this.getWorkspaceForUser(actorId, input.targetOrgId);
  }

  async bulkUpdateStoreItems(
    actorId: string,
    input: {
      itemIds: string[];
      action: 'activate' | 'deactivate' | 'delete';
      targetOrgId?: string;
    }
  ) {
    const cleanIds = Array.from(new Set((input.itemIds ?? []).filter((id) => typeof id === 'string' && id.trim())));
    if (cleanIds.length === 0) {
      throw new ApiHttpError(400, 'INVALID_SELECTION', 'Select at least one reward.');
    }
    await this.store.update((db) => {
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'User not found.');
      const reqBulkPerm: GranularPermissionKey = input.action === 'delete' ? 'rewards:delete' : 'rewards:edit';
      if (!hasGranularPermission(actor, reqBulkPerm)) {
        this.failAuthz(
          actor.id,
          403,
          'PERMISSION_DENIED',
          'Reward catalog management permission is required.'
        );
      }
      const orgId = this.resolveEffectiveOrgIdChecked(actor, input.targetOrgId);
      const org = db.organizations.find((o) => o.id === orgId);
      if (org && org.domain === 'work') {
        assertOrgEntitlementInDb(
          db,
          org,
          'customized_rewards_catalog',
          actor,
          'api_guard',
          'Bulk store catalog management requires VANTA Growth or Enterprise.'
        );
      }
      const targets = db.storeItems.filter((item) => cleanIds.includes(item.id));
      for (const item of targets) {
        if (actor.role !== 'platform:platform_admin' && item.organizationId !== orgId) {
          this.failAuthz(
            actor.id,
            403,
            'CROSS_ORG_DENIED',
            'Cross-organization bulk action denied.',
            item.id
          );
        }
      }
      const nowIso = new Date().toISOString();
      if (input.action === 'delete') {
        db.storeItems = db.storeItems.filter(
          (item) => !(cleanIds.includes(item.id) && item.organizationId === orgId)
        );
        this.rebuildTenantIndexes(db);
        appendAudit(
          db,
          actor,
          'STORE_ITEM_DELETE',
          `Bulk removed ${targets.length} catalog rewards`,
          orgId
        );
      } else {
        const nextActive = input.action === 'activate';
        for (const item of targets) {
          item.active = nextActive;
          item.updatedAt = nowIso;
          item.updatedBy = actor.id;
        }
        appendAudit(
          db,
          actor,
          'STORE_ITEM_UPDATE',
          `Bulk ${nextActive ? 'activated' : 'deactivated'} ${targets.length} catalog rewards`,
          orgId
        );
      }
    });
    return this.getWorkspaceForUser(actorId, input.targetOrgId);
  }

  async deleteStoreItem(actorId: string, itemId: string, targetOrgIdForSuperAdmin?: string) {
    await this.store.update((db) => {
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'User not found.');
      this.assertNotPlatformOwnerOnCustomerOps(actor, 'organization benefits catalog deletion', targetOrgIdForSuperAdmin);
      if (!hasGranularPermission(actor, 'rewards:delete')) {
        this.failAuthz(
          actor.id,
          403,
          'PERMISSION_DENIED',
          'Benefits catalog management permission is required.',
          itemId
        );
      }
      this.resolveEffectiveOrgIdChecked(actor, targetOrgIdForSuperAdmin);
      const idx = db.storeItems.findIndex((i) => i.id === itemId);
      if (idx === -1) throw new ApiHttpError(404, 'ITEM_NOT_FOUND', 'Benefit item not found.');
      const item = db.storeItems[idx];
      if (actor.role !== 'platform:platform_admin' && item.organizationId !== actor.organizationId) {
        this.failAuthz(actor.id, 403, 'CROSS_ORG_DENIED', 'Cross-organization deletion denied.', itemId);
      }
      const org = db.organizations.find((o) => o.id === item.organizationId);
      if (org && org.domain === 'work') {
        assertOrgEntitlementInDb(
          db,
          org,
          'customized_rewards_catalog',
          actor,
          'api_guard',
          'Removing store catalog items requires VANTA Growth or Enterprise.'
        );
      }
      const hasHistoricalRedemptions = db.redemptions.some(
        (r) => r.rewardId === item.id && r.organizationId === item.organizationId
      );
      if (hasHistoricalRedemptions) {
        // Non-destructive archival: preserve historical claim & accounting records
        item.active = false;
        item.archived = true;
        item.updatedAt = new Date().toISOString();
        item.updatedBy = actor.id;
        appendAudit(
          db,
          actor,
          'STORE_ITEM_ARCHIVE',
          `Archived benefit "${item.title}" to preserve historical redemption records`,
          item.organizationId,
          item.id
        );
      } else {
        db.storeItems.splice(idx, 1);
        appendAudit(db, actor, 'STORE_ITEM_DELETE', `Removed benefit "${item.title}"`, item.organizationId, item.id);
      }
      this.rebuildTenantIndexes(db);
    });
    return this.getWorkspaceForUser(actorId, targetOrgIdForSuperAdmin);
  }

  async setBenefitOwnerApproval(
    actorId: string,
    itemId: string,
    approved: boolean,
    targetOrgId?: string
  ) {
    await this.store.update((db) => {
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'User not found.');
      this.assertNotPlatformOwnerOnCustomerOps(actor, 'employer benefit authorization', targetOrgId);
      const actorIsOwner = isBusinessOwner(actor.role) || actor.role === 'school:admin';
      if (!actorIsOwner) {
        this.failAuthz(
          actor.id,
          403,
          'OWNER_APPROVAL_REQUIRED',
          'Only the Business Owner can approve or revoke financial and employment-related benefits.',
          itemId
        );
      }
      const item = db.storeItems.find((i) => i.id === itemId);
      if (!item) throw new ApiHttpError(404, 'ITEM_NOT_FOUND', 'Benefit item not found.');
      if (item.organizationId !== actor.organizationId) {
        this.failAuthz(actor.id, 403, 'CROSS_ORG_DENIED', 'Cross-organization benefit approval denied.', itemId);
      }
      const org = db.organizations.find((o) => o.id === item.organizationId);
      if (org && org.domain === 'work') {
        assertOrgEntitlementInDb(
          db,
          org,
          'customized_rewards_catalog',
          actor,
          'api_guard',
          'Approving custom employer benefits requires VANTA Growth or Enterprise.'
        );
      }
      const nowIso = new Date().toISOString();
      item.employerApproved = Boolean(approved);
      item.employerApprovedById = approved ? actor.id : undefined;
      item.employerApprovedAt = approved ? nowIso : undefined;
      item.updatedAt = nowIso;
      item.updatedBy = actor.id;
      appendAudit(
        db,
        actor,
        approved ? 'BENEFIT_OWNER_APPROVED' : 'BENEFIT_OWNER_APPROVAL_REVOKED',
        `${approved ? 'Approved' : 'Revoked approval for'} employer benefit "${item.title}"`,
        item.organizationId,
        item.id
      );
    });
    return this.getWorkspaceForUser(actorId, targetOrgId);
  }

  private ensureOrgRewardCategoriesInDb(db: FocusDatabaseSchema, organizationId: string): RewardCategoryRecord[] {
    if (!Array.isArray(db.rewardCategories)) {
      db.rewardCategories = [];
    }
    const existing = db.rewardCategories.filter((c) => c.organizationId === organizationId);
    if (existing.length === 0) {
      const seeded = buildDefaultCategoriesForOrg(organizationId, new Date().toISOString());
      db.rewardCategories.push(...seeded);
      return seeded;
    }
    return existing;
  }

  listRewardCategories(actorId: string, targetOrgId?: string): RewardCategoryRecord[] {
    const db = this.store.read();
    const actor = db.users.find((u) => u.id === actorId);
    if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'User not found.');
    this.assertNotPlatformOwnerOnCustomerOps(actor, 'organization benefit categories', targetOrgId);
    const orgId = this.resolveEffectiveOrgIdChecked(actor, targetOrgId);
    return getOrgRewardCategoriesView(db, orgId);
  }

  async createRewardCategory(
    actorId: string,
    input: {
      name: string;
      description?: string;
      defaultImageUrl?: string;
      defaultFundingType?: BenefitFundingType;
      requiresOwnerApproval?: boolean;
      active?: boolean;
      sortOrder?: number;
      targetOrgId?: string;
    }
  ) {
    const name = (input.name ?? '').trim();
    if (name.length < 2 || name.length > 80) {
      throw new ApiHttpError(400, 'INVALID_CATEGORY_NAME', 'Category name must be between 2 and 80 characters.');
    }
    await this.store.update((db) => {
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'User not found.');
      this.assertNotPlatformOwnerOnCustomerOps(actor, 'organization benefit category creation', input.targetOrgId);
      if (!hasGranularPermission(actor, 'rewards:create')) {
        this.failAuthz(actor.id, 403, 'PERMISSION_DENIED', 'Benefits catalog permission is required.');
      }
      const orgId = this.resolveEffectiveOrgIdChecked(actor, input.targetOrgId);
      const org = db.organizations.find((o) => o.id === orgId);
      if (org && org.domain === 'work') {
        assertOrgEntitlementInDb(
          db,
          org,
          'customized_rewards_catalog',
          actor,
          'api_guard',
          'Custom reward categories require VANTA Growth or Enterprise.'
        );
      }
      const existing = this.ensureOrgRewardCategoriesInDb(db, orgId);
      const slug = slugifyCategoryName(name);
      if (existing.some((c) => c.slug === slug || c.name.toLowerCase() === name.toLowerCase())) {
        throw new ApiHttpError(409, 'DUPLICATE_CATEGORY', 'A benefit category with this name already exists.');
      }
      const nowIso = new Date().toISOString();
      const validFunding =
        input.defaultFundingType === 'employer_funded' ||
        input.defaultFundingType === 'third_party_voucher' ||
        input.defaultFundingType === 'non_monetary_privilege'
          ? input.defaultFundingType
          : undefined;
      const created: RewardCategoryRecord = {
        id: generateId('cat'),
        organizationId: orgId,
        slug,
        name,
        description: (input.description ?? '').trim() || 'Custom organization benefit category.',
        defaultImageUrl: input.defaultImageUrl
          ? sanitizeRewardImageUrl(input.defaultImageUrl, name)
          : undefined,
        defaultFundingType: validFunding,
        requiresOwnerApproval:
          input.requiresOwnerApproval !== undefined
            ? Boolean(input.requiresOwnerApproval) || validFunding === 'employer_funded'
            : validFunding === 'employer_funded',
        isDefault: false,
        active: input.active ?? true,
        sortOrder:
          typeof input.sortOrder === 'number' && Number.isFinite(input.sortOrder)
            ? Math.max(1, Math.min(999, Math.round(input.sortOrder)))
            : existing.length + 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.rewardCategories!.push(created);
      appendAudit(
        db,
        actor,
        'REWARD_CATEGORY_CREATE',
        `Created benefit category "${created.name}"`,
        orgId,
        created.id
      );
    });
    return this.getWorkspaceForUser(actorId, input.targetOrgId);
  }

  async updateRewardCategory(
    actorId: string,
    categoryId: string,
    patch: {
      name?: string;
      description?: string;
      defaultImageUrl?: string;
      active?: boolean;
      sortOrder?: number;
      targetOrgId?: string;
    }
  ) {
    await this.store.update((db) => {
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'User not found.');
      this.assertNotPlatformOwnerOnCustomerOps(actor, 'organization benefit category update', patch.targetOrgId);
      if (!hasGranularPermission(actor, 'rewards:edit')) {
        this.failAuthz(actor.id, 403, 'PERMISSION_DENIED', 'Benefits catalog permission is required.', categoryId);
      }
      const orgId = this.resolveEffectiveOrgIdChecked(actor, patch.targetOrgId);
      this.ensureOrgRewardCategoriesInDb(db, orgId);
      const cat = db.rewardCategories!.find((c) => c.id === categoryId);
      if (!cat) throw new ApiHttpError(404, 'CATEGORY_NOT_FOUND', 'Benefit category not found.');
      if (cat.organizationId !== actor.organizationId) {
        this.failAuthz(actor.id, 403, 'CROSS_ORG_DENIED', 'Cross-organization category update denied.', categoryId);
      }
      const org = db.organizations.find((o) => o.id === orgId);
      if (org && org.domain === 'work') {
        assertOrgEntitlementInDb(
          db,
          org,
          'customized_rewards_catalog',
          actor,
          'api_guard',
          'Updating custom reward categories requires VANTA Growth or Enterprise.'
        );
      }
      const oldName = cat.name;
      if (typeof patch.name === 'string') {
        const clean = patch.name.trim();
        if (clean.length < 2 || clean.length > 80) {
          throw new ApiHttpError(400, 'INVALID_CATEGORY_NAME', 'Category name must be between 2 and 80 characters.');
        }
        cat.name = clean;
        if (!cat.isDefault) {
          cat.slug = slugifyCategoryName(clean);
        }
        if (clean !== oldName) {
          for (const item of db.storeItems) {
            if (item.organizationId === orgId && item.category === oldName) {
              item.category = clean;
            }
          }
        }
      }
      if (typeof patch.description === 'string') {
        cat.description = patch.description.trim();
      }
      if (typeof patch.defaultImageUrl === 'string' && patch.defaultImageUrl.trim()) {
        cat.defaultImageUrl = sanitizeRewardImageUrl(patch.defaultImageUrl, cat.name);
      }
      if (typeof patch.active === 'boolean') {
        cat.active = patch.active;
      }
      if (typeof patch.sortOrder === 'number' && Number.isFinite(patch.sortOrder)) {
        cat.sortOrder = Math.max(1, Math.min(999, Math.round(patch.sortOrder)));
      }
      cat.updatedAt = new Date().toISOString();
      appendAudit(
        db,
        actor,
        'REWARD_CATEGORY_UPDATE',
        `Updated benefit category "${cat.name}" (active=${cat.active})`,
        orgId,
        cat.id
      );
    });
    return this.getWorkspaceForUser(actorId, patch.targetOrgId);
  }

  async deleteRewardCategory(actorId: string, categoryId: string, targetOrgId?: string) {
    await this.store.update((db) => {
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'User not found.');
      this.assertNotPlatformOwnerOnCustomerOps(actor, 'organization benefit category deletion', targetOrgId);
      if (!hasGranularPermission(actor, 'rewards:delete')) {
        this.failAuthz(actor.id, 403, 'PERMISSION_DENIED', 'Benefits catalog permission is required.', categoryId);
      }
      const orgId = this.resolveEffectiveOrgIdChecked(actor, targetOrgId);
      this.ensureOrgRewardCategoriesInDb(db, orgId);
      const idx = db.rewardCategories!.findIndex((c) => c.id === categoryId);
      if (idx === -1) throw new ApiHttpError(404, 'CATEGORY_NOT_FOUND', 'Benefit category not found.');
      const cat = db.rewardCategories![idx];
      if (cat.organizationId !== actor.organizationId) {
        this.failAuthz(actor.id, 403, 'CROSS_ORG_DENIED', 'Cross-organization category deletion denied.', categoryId);
      }
      const org = db.organizations.find((o) => o.id === orgId);
      if (org && org.domain === 'work') {
        assertOrgEntitlementInDb(
          db,
          org,
          'customized_rewards_catalog',
          actor,
          'api_guard',
          'Deleting custom reward categories requires VANTA Growth or Enterprise.'
        );
      }
      const referenced = db.storeItems.some(
        (i) => i.organizationId === orgId && i.category === cat.name
      );
      if (referenced || cat.isDefault) {
        cat.active = false;
        cat.updatedAt = new Date().toISOString();
        appendAudit(
          db,
          actor,
          'REWARD_CATEGORY_DEACTIVATE',
          `Deactivated benefit category "${cat.name}" while preserving catalog history`,
          orgId,
          cat.id
        );
      } else {
        db.rewardCategories!.splice(idx, 1);
        appendAudit(
          db,
          actor,
          'REWARD_CATEGORY_DELETE',
          `Removed custom benefit category "${cat.name}"`,
          orgId,
          cat.id
        );
      }
    });
    return this.getWorkspaceForUser(actorId, targetOrgId);
  }

  private computeBenefitsAnalyticsFromDb(
    db: FocusDatabaseSchema,
    organization: OrganizationRecord,
    scopedUserIds?: Set<string>
  ): BenefitsAnalyticsSummary {
    const orgItems = db.storeItems.filter((i) => i.organizationId === organization.id);
    const itemById = new Map(orgItems.map((i) => [i.id, i]));
    const userById = new Map(
      db.users.filter((u) => u.organizationId === organization.id).map((u) => [u.id, u])
    );
    const structureById = new Map(
      db.structures.filter((s) => s.organizationId === organization.id).map((s) => [s.id, s])
    );

    const orgRedemptions = db.redemptions.filter(
      (r) =>
        r.organizationId === organization.id &&
        (!scopedUserIds || scopedUserIds.has(r.userId))
    );

    const activeClaims = orgRedemptions.filter(
      (r) => r.status !== 'rejected' && r.status !== 'cancelled'
    );
    const pendingClaims = orgRedemptions.filter(
      (r) => r.status === 'requested' || r.status === 'approved' || r.status === 'ready'
    );
    const fulfilledClaims = orgRedemptions.filter((r) => r.status === 'fulfilled');
    const cancelledOrRejectedCount = orgRedemptions.filter(
      (r) => r.status === 'rejected' || r.status === 'cancelled'
    ).length;

    const resolveCostUsd = (r: RedemptionRecord): number => {
      if (typeof r.recordedCostUsd === 'number' && Number.isFinite(r.recordedCostUsd) && r.recordedCostUsd > 0) {
        return r.recordedCostUsd;
      }
      const itemCost = itemById.get(r.rewardId)?.recordedCostUsd;
      if (typeof itemCost === 'number' && Number.isFinite(itemCost) && itemCost > 0) {
        return itemCost;
      }
      return 0;
    };

    const hasRecordedFinancialCosts =
      orgItems.some((i) => typeof i.recordedCostUsd === 'number' && i.recordedCostUsd > 0) ||
      orgRedemptions.some((r) => typeof r.recordedCostUsd === 'number' && r.recordedCostUsd > 0);

    const outstandingLiabilitiesUsd =
      Math.round(pendingClaims.reduce((sum, r) => sum + resolveCostUsd(r), 0) * 100) / 100;
    const fulfilledSpendUsd =
      Math.round(fulfilledClaims.reduce((sum, r) => sum + resolveCostUsd(r), 0) * 100) / 100;

    const monthlyCashBudgetUsd =
      typeof organization.rewardBudget?.monthlyCashBudgetUsd === 'number' &&
      organization.rewardBudget.monthlyCashBudgetUsd > 0
        ? organization.rewardBudget.monthlyCashBudgetUsd
        : null;

    const monthStartMs = startOfUtcDayMs(Date.now() - 29 * 86_400_000);
    const spendLast30dUsd = activeClaims
      .filter((r) => Date.parse(r.requestedAt) >= monthStartMs)
      .reduce((sum, r) => sum + resolveCostUsd(r), 0);

    const budgetUtilizationPct =
      monthlyCashBudgetUsd && hasRecordedFinancialCosts
        ? Math.min(999, Math.round((spendLast30dUsd / monthlyCashBudgetUsd) * 100))
        : null;

    // Most popular benefits
    const popularMap = new Map<
      string,
      {
        rewardId: string;
        title: string;
        category: string;
        benefitType: BenefitFundingType;
        claimCount: number;
        coinsSpent: number;
        recordedCostUsd: number;
      }
    >();
    for (const r of activeClaims) {
      const item = itemById.get(r.rewardId);
      const bType = sanitizeBenefitFundingType(
        r.benefitType ?? item?.benefitType,
        r.category ?? item?.category ?? 'Recognition & Team Benefits',
        item?.providerType
      );
      const cur = popularMap.get(r.rewardId) ?? {
        rewardId: r.rewardId,
        title: r.rewardTitle,
        category: r.category ?? item?.category ?? 'Recognition & Team Benefits',
        benefitType: bType,
        claimCount: 0,
        coinsSpent: 0,
        recordedCostUsd: 0,
      };
      cur.claimCount += 1;
      cur.coinsSpent += r.coinCost;
      cur.recordedCostUsd = Math.round((cur.recordedCostUsd + resolveCostUsd(r)) * 100) / 100;
      popularMap.set(r.rewardId, cur);
    }

    // Department participation
    const deptMap = new Map<
      string,
      { structureId: string; structureName: string; claimCount: number; claimants: Set<string>; coinsSpent: number }
    >();
    for (const r of activeClaims) {
      const sid = r.structureId ?? userById.get(r.userId)?.structureId ?? 'unassigned';
      const sName = r.structureName ?? structureById.get(sid)?.name ?? 'General Organization';
      const cur = deptMap.get(sid) ?? {
        structureId: sid,
        structureName: sName,
        claimCount: 0,
        claimants: new Set<string>(),
        coinsSpent: 0,
      };
      cur.claimCount += 1;
      cur.claimants.add(r.userId);
      cur.coinsSpent += r.coinCost;
      deptMap.set(sid, cur);
    }

    // 14-day engagement trend
    const todayStartMs = startOfUtcDayMs(Date.now());
    const engagementTrend: BenefitsAnalyticsSummary['engagementTrend'] = [];
    for (let offset = 13; offset >= 0; offset--) {
      const dayKey = toUtcDayKey(todayStartMs - offset * 86_400_000);
      const dayClaims = activeClaims.filter((r) => toUtcDayKey(r.requestedAt) === dayKey);
      engagementTrend.push({
        date: dayKey,
        claims: dayClaims.length,
        coinsSpent: dayClaims.reduce((sum, r) => sum + r.coinCost, 0),
        activeClaimants: new Set(dayClaims.map((r) => r.userId)).size,
      });
    }

    // Funding type breakdown
    const fundingOrder: BenefitFundingType[] = [
      'employer_funded',
      'third_party_voucher',
      'non_monetary_privilege',
    ];
    const fundingMap = new Map<
      BenefitFundingType,
      { benefitType: BenefitFundingType; count: number; coinsSpent: number; recordedCostUsd: number }
    >(
      fundingOrder.map((bt) => [bt, { benefitType: bt, count: 0, coinsSpent: 0, recordedCostUsd: 0 }])
    );
    for (const r of activeClaims) {
      const item = itemById.get(r.rewardId);
      const bt = sanitizeBenefitFundingType(
        r.benefitType ?? item?.benefitType,
        r.category ?? item?.category ?? 'Recognition & Team Benefits',
        item?.providerType
      );
      const cur = fundingMap.get(bt)!;
      cur.count += 1;
      cur.coinsSpent += r.coinCost;
      cur.recordedCostUsd = Math.round((cur.recordedCostUsd + resolveCostUsd(r)) * 100) / 100;
    }

    return {
      organizationId: organization.id,
      totalRedemptions: activeClaims.length,
      pendingApprovalCount: pendingClaims.length,
      fulfilledCount: fulfilledClaims.length,
      cancelledOrRejectedCount,
      totalCoinsRedeemed: activeClaims.reduce((sum, r) => sum + r.coinCost, 0),
      hasRecordedFinancialCosts,
      outstandingLiabilitiesUsd,
      fulfilledSpendUsd,
      monthlyCashBudgetUsd,
      budgetUtilizationPct,
      mostPopularBenefits: Array.from(popularMap.values())
        .sort((a, b) => b.claimCount - a.claimCount || b.coinsSpent - a.coinsSpent)
        .slice(0, 8),
      departmentParticipation: Array.from(deptMap.values())
        .map((d) => ({
          structureId: d.structureId,
          structureName: d.structureName,
          claimCount: d.claimCount,
          uniqueClaimants: d.claimants.size,
          coinsSpent: d.coinsSpent,
        }))
        .sort((a, b) => b.claimCount - a.claimCount),
      engagementTrend,
      fundingTypeBreakdown: Array.from(fundingMap.values()),
    };
  }

  getBenefitsAnalytics(actorId: string, targetOrgId?: string): BenefitsAnalyticsSummary {
    const db = this.store.read();
    const actor = db.users.find((u) => u.id === actorId);
    if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'User not found.');
    this.assertNotPlatformOwnerOnCustomerOps(actor, 'organization benefits analytics', targetOrgId);
    const canView =
      isBusinessOwner(actor.role) ||
      isFullOrgAdmin(actor.role) ||
      isScopedLead(actor.role) ||
      hasOrgAdminPermission(actor, 'view_analytics') ||
      hasGranularPermission(actor, 'analytics:view_org') ||
      hasGranularPermission(actor, 'analytics:view_team');
    if (!canView) {
      this.failAuthz(
        actor.id,
        403,
        'PERMISSION_DENIED',
        'Analytics permission is required to view corporate benefits analytics.'
      );
    }
    const orgId = this.resolveEffectiveOrgIdChecked(actor, targetOrgId);
    const organization = db.organizations.find((o) => o.id === orgId);
    if (!organization) throw new ApiHttpError(404, 'ORG_NOT_FOUND', 'Organization not found.');
    if (organization.domain === 'work') {
      assertOrgEntitlementInDb(
        db,
        organization,
        'full_analytics_center',
        actor,
        'api_guard',
        'Corporate benefits analytics requires VANTA Growth or Enterprise.'
      );
    }

    const isOrgWide = isFullOrgAdmin(actor.role) && !actor.customPermissions?.teamScopedOnly;
    if (isOrgWide) {
      return this.computeBenefitsAnalyticsFromDb(db, organization);
    }
    const authorizedIds = getAuthorizedStructureIds(db, actor, organization.id);
    const scopedUserIds = new Set(
      db.users
        .filter(
          (u) =>
            u.organizationId === organization.id &&
            Boolean(u.structureId) &&
            authorizedIds.includes(u.structureId!)
        )
        .map((u) => u.id)
    );
    return this.computeBenefitsAnalyticsFromDb(db, organization, scopedUserIds);
  }

  async resolveRedemption(
    actorId: string,
    redemptionId: string,
    action: Exclude<RedemptionStatus, 'requested'>,
    targetOrgIdForSuperAdmin?: string
  ) {
    await this.store.update((db) => {
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'User not found.');
      const canApproveRedemptions = hasGranularPermission(actor, 'rewards:approve_redemptions');
      if (!isStaffOrAdmin(actor.role) && !canApproveRedemptions) {
        this.failAuthz(
          actor.id,
          403,
          'FORBIDDEN',
          'Only staff, managers, or administrators can process redemptions.',
          redemptionId
        );
      }
      if (!canApproveRedemptions) {
        this.failAuthz(
          actor.id,
          403,
          'PERMISSION_DENIED',
          'Redemption management permission is required to process reward orders.',
          redemptionId
        );
      }
      this.resolveEffectiveOrgIdChecked(actor, targetOrgIdForSuperAdmin);
      const ord = db.redemptions.find((r) => r.id === redemptionId);
      if (!ord) throw new ApiHttpError(404, 'ORDER_NOT_FOUND', 'Redemption order not found.');
      if (actor.role !== 'platform:platform_admin' && ord.organizationId !== actor.organizationId) {
        this.failAuthz(actor.id, 403, 'CROSS_ORG_DENIED', 'Cross-organization mutation denied.', redemptionId);
      }
      if (isScopedLead(actor.role) && !isFullOrgAdmin(actor.role)) {
        const authorizedIds = getAuthorizedStructureIds(db, actor, ord.organizationId);
        const owner = db.users.find((u) => u.id === ord.userId);
        if (!owner?.structureId || !authorizedIds.includes(owner.structureId)) {
          this.failAuthz(
            actor.id,
            403,
            'CLASSROOM_SCOPE_DENIED',
            'Scoped leaders can only process redemptions for members in their assigned groups or branches.',
            redemptionId
          );
        }
      }
      if (ord.status === 'rejected' || ord.status === 'cancelled' || ord.status === 'fulfilled') {
        throw new ApiHttpError(409, 'ORDER_FINALIZED', 'Order has already been finalized.');
      }

      const ordOrg = db.organizations.find((o) => o.id === ord.organizationId);
      const ordEnt = ordOrg ? evaluateOrganizationEntitlements(db, ordOrg) : null;
      const activeWorkflow =
        ordEnt?.featureMap.enterprise_approval_workflows
          ? (db.approvalWorkflowConfigs ?? []).find((w) => w.organizationId === ord.organizationId && w.enabled)
          : undefined;
      if (activeWorkflow && (action === 'approved' || action === 'ready' || action === 'fulfilled')) {
        if (
          typeof activeWorkflow.requireOwnerApprovalAboveCoins === 'number' &&
          ord.coinCost >= activeWorkflow.requireOwnerApprovalAboveCoins &&
          !isBusinessOwner(actor.role) &&
          actor.role !== 'school:admin'
        ) {
          this.failAuthz(
            actor.id,
            403,
            'OWNER_APPROVAL_REQUIRED',
            `Redemptions of ${activeWorkflow.requireOwnerApprovalAboveCoins}+ FocusCoins require Business Owner approval under your Enterprise workflow policy.`,
            redemptionId
          );
        }
        if (
          Array.isArray(activeWorkflow.approverRoles) &&
          activeWorkflow.approverRoles.length > 0 &&
          !activeWorkflow.approverRoles.includes(actor.role) &&
          !isBusinessOwner(actor.role) &&
          actor.role !== 'school:admin'
        ) {
          this.failAuthz(
            actor.id,
            403,
            'WORKFLOW_ROLE_DENIED',
            'Your role is not authorized to approve reward redemptions under the Enterprise approval workflow.',
            redemptionId
          );
        }
      }

      ord.status = action;
      ord.resolvedAt = new Date().toISOString();
      ord.resolvedBy = actor.displayName;

      if (action === 'rejected' || action === 'cancelled') {
        const recipient = db.users.find((u) => u.id === ord.userId);
        if (recipient) {
          recipient.coinsBalance += ord.coinCost;
          appendLedger(db, {
            organizationId: ord.organizationId,
            domain: ord.domain,
            userId: recipient.id,
            userName: recipient.displayName,
            entryType: 'credit',
            source: 'redemption_refund',
            amount: ord.coinCost,
            reason: `Refund: ${ord.rewardTitle} (${ord.redemptionCode})`,
            actorId: actor.id,
            actorName: actor.displayName,
          });
          pushNotification(
            db,
            recipient.id,
            ord.organizationId,
            'Redemption Refunded',
            `Your order ${ord.redemptionCode} was ${action} and ${ord.coinCost} FocusCoins were refunded.`,
            'reward'
          );
        }
        const item = db.storeItems.find((i) => i.id === ord.rewardId);
        if (item) item.stock += 1;
      } else {
        const statusTitle =
          action === 'fulfilled'
            ? 'Reward Delivered'
            : action === 'ready'
            ? 'Reward Ready for Pickup'
            : 'Reward Approved';
        pushNotification(
          db,
          ord.userId,
          ord.organizationId,
          statusTitle,
          `Your voucher ${ord.redemptionCode} for "${ord.rewardTitle}" is now ${action}.`,
          'reward'
        );
      }

      appendAudit(
        db,
        actor,
        `REDEMPTION_${action.toUpperCase()}`,
        `Marked order ${ord.redemptionCode} (${ord.rewardTitle}) as ${action}`,
        ord.organizationId,
        ord.id
      );
    });

    return this.getWorkspaceForUser(actorId, targetOrgIdForSuperAdmin);
  }

  async adminCreateUser(
    actorId: string,
    input: {
      displayName: string;
      email: string;
      role: AppRole;
      structureId?: string;
      adminPermissions?: AdminPermissionKey[];
      dailyGoalMinutes?: number;
      weeklyGoalMinutes?: number;
      targetOrgId?: string;
    }
  ) {
    const email = (input.email ?? '').trim().toLowerCase();
    const displayName = (input.displayName ?? '').trim();
    if (!email.includes('@') || email.length < 5 || displayName.length < 2) {
      throw new ApiHttpError(400, 'INVALID_INPUT', 'Valid display name and email are required.');
    }
    if (isReservedRootOwnerEmail(email)) {
      throw new ApiHttpError(
        403,
        'RESERVED_ROOT_OWNER_EMAIL',
        'The official Root Platform Owner email cannot be created inside a customer organization.'
      );
    }
    if (!VALID_APP_ROLES.has(input.role)) {
      throw new ApiHttpError(400, 'INVALID_ROLE', 'Specified role is not recognized.');
    }

    const createdInvite = await this.store.update((db) => {
      this.ensureSecurityCollections(db);
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
      this.assertNotPlatformOwnerOnCustomerOps(actor, 'organization employee creation');
      const canInviteByDelegation =
        Boolean(actor.customPermissions?.delegation?.canInviteEmployees) &&
        (input.role === 'work:employee' || input.role === 'work:customer');
      const canCreateUser =
        hasOrgAdminPermission(actor, 'manage_users') ||
        hasGranularPermission(actor, 'users:create') ||
        hasGranularPermission(actor, 'users:invite') ||
        canInviteByDelegation;
      if (!canCreateUser) {
        this.failAuthz(
          actor.id,
          403,
          'PERMISSION_DENIED',
          'User and invitation management permission is required.'
        );
      }
      if (input.role === 'platform:platform_admin' && (!isPlatformAdmin(actor.role) || !actor.isRootSuperAdmin)) {
        this.failAuthz(
          actor.id,
          403,
          'PRIVILEGE_ESCALATION_DENIED',
          'Only the original Root Super Admin can provision Super Admin accounts.'
        );
      }
      if (
        (input.role === 'work:owner' ||
          input.role === 'work:admin' ||
          (Array.isArray(input.adminPermissions) && input.adminPermissions.length > 0)) &&
        !isBusinessOwner(actor.role) &&
        !isPlatformAdmin(actor.role)
      ) {
        this.failAuthz(
          actor.id,
          403,
          'PRIVILEGE_ESCALATION_DENIED',
          'Only a company owner or platform owner can provision Business Owner or Business Admin roles.'
        );
      }
      if (actor.role === 'work:manager' && input.role !== 'work:employee' && input.role !== 'work:customer') {
        this.failAuthz(
          actor.id,
          403,
          'PRIVILEGE_ESCALATION_DENIED',
          'Managers can only invite employee or customer accounts within their assigned teams.'
        );
      }
      if (db.users.some((u) => u.email.toLowerCase() === email)) {
        throw new ApiHttpError(409, 'EMAIL_EXISTS', 'A user with that email already exists.');
      }
      const orgId = this.resolveEffectiveOrgIdChecked(actor, input.targetOrgId);
      const org = db.organizations.find((o) => o.id === orgId);
      if (!org) throw new ApiHttpError(404, 'ORG_NOT_FOUND', 'Organization not found.');

      if (!isPlatformAdmin(actor.role)) {
        assertOrganizationAccessAllowed(db, actor, Date.now());
        const expectedPrefix = org.domain === 'school' ? 'school:' : 'work:';
        if (!input.role.startsWith(expectedPrefix)) {
          this.failAuthz(
            actor.id,
            403,
            'CROSS_DOMAIN_ROLE',
            'Cannot assign a role outside your domain.'
          );
        }
      }

      const effectiveSeatLimit = this.getEffectiveSeatLimit(db, org);
      if (this.countOccupiedSeats(db, org.id) >= effectiveSeatLimit) {
        throw new ApiHttpError(
          403,
          'SEAT_LIMIT_EXCEEDED',
          `Seat limit (${effectiveSeatLimit}) reached for ${org.name}. Upgrade your plan seats before inviting additional members.`
        );
      }

      let validStructureId: string | undefined;
      if (input.structureId) {
        const unit = db.structures.find(
          (s) => s.id === input.structureId && s.organizationId === org.id
        );
        if (!unit) {
          throw new ApiHttpError(
            400,
            'INVALID_STRUCTURE',
            'Assigned team or department does not belong to this organization.'
          );
        }
        if (actor.role === 'work:manager' || actor.customPermissions?.teamScopedOnly) {
          const authorizedIds = getAuthorizedStructureIds(db, actor, org.id);
          if (!authorizedIds.includes(unit.id)) {
            this.failAuthz(
              actor.id,
              403,
              'CLASSROOM_SCOPE_DENIED',
              'Managers can only invite employees into their own assigned teams.'
            );
          }
        }
        validStructureId = unit.id;
      } else if (actor.role === 'work:manager') {
        const authorizedIds = getAuthorizedStructureIds(db, actor, org.id);
        validStructureId = actor.structureId ?? authorizedIds[0];
      }

      const assignedAdminPerms =
        input.role === 'work:admin'
          ? input.adminPermissions !== undefined
            ? sanitizeAdminPermissions(input.adminPermissions)
            : [...DEFAULT_BUSINESS_ADMIN_PERMISSIONS]
          : undefined;

      const dailyGoalMinutes =
        typeof input.dailyGoalMinutes === 'number' && Number.isFinite(input.dailyGoalMinutes)
          ? Math.max(15, Math.min(480, Math.round(input.dailyGoalMinutes)))
          : org.domain === 'school'
          ? 60
          : 90;
      const weeklyGoalMinutes =
        typeof input.weeklyGoalMinutes === 'number' && Number.isFinite(input.weeklyGoalMinutes)
          ? Math.max(60, Math.min(2400, Math.round(input.weeklyGoalMinutes)))
          : dailyGoalMinutes * 5;

      const nowIso = new Date().toISOString();
      const newUser: UserAccountRecord = {
        id: generateId('usr'),
        email,
        passwordHash: '',
        displayName,
        domain: input.role.startsWith('school:')
          ? 'school'
          : input.role.startsWith('work:')
          ? 'work'
          : 'platform',
        organizationId: org.id,
        role: input.role,
        isRootSuperAdmin: false,
        adminPermissions: assignedAdminPerms,
        structureId: validStructureId,
        status: 'invited',
        mustSetPassword: true,
        invitedAt: nowIso,
        coinsBalance: org.pointsConfig.welcomeBonus,
        lifetimeCoinsEarned: org.pointsConfig.welcomeBonus,
        streakDays: 0,
        todayFocusedMinutes: 0,
        weeklyFocusedMinutes: 0,
        monthlyFocusedMinutes: 0,
        xpPoints: 0,
        level: 1,
        loyaltyTier: input.role === 'work:customer' ? 'Silver' : undefined,
        preferences: {
          dailyGoalMinutes,
          weeklyGoalMinutes,
          gentleBreakReminder: true,
          dailyGoalCelebration: true,
          weeklyDigestSummary: true,
          calmVisualDefault: false,
        },
        createdAt: nowIso,
      };
      db.users.push(newUser);

      const rawToken = generateOpaqueToken(24);
      const expiresAt = new Date(Date.now() + INVITATION_TTL_MS).toISOString();
      const invRecord: InvitationRecord = {
        id: generateId('inv'),
        tokenHash: hashOpaqueSecret(rawToken),
        userId: newUser.id,
        organizationId: org.id,
        email: newUser.email,
        role: newUser.role,
        structureId: validStructureId,
        adminPermissions: assignedAdminPerms,
        status: 'pending',
        createdById: actor.id,
        createdAt: nowIso,
        expiresAt,
      };
      db.invitations!.unshift(invRecord);

      syncStructureParticipantCounts(db, org.id);
      this.rebuildTenantIndexes(db);
      appendAudit(
        db,
        actor,
        'ADMIN_USER_INVITE',
        `Invited ${newUser.role}: ${newUser.displayName} (${newUser.email})`,
        org.id,
        newUser.id,
        { resourceType: 'invitation' }
      );

      return {
        invitationId: invRecord.id,
        userId: newUser.id,
        email: newUser.email,
        token: rawToken,
        expiresAt,
      };
    });

    return {
      workspace: this.getWorkspaceForUser(actorId, input.targetOrgId),
      invitation: createdInvite,
    };
  }

  async adminReinviteUser(actorId: string, targetUserId: string, targetOrgId?: string) {
    const createdInvite = await this.store.update((db) => {
      this.ensureSecurityCollections(db);
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
      if (
        !hasOrgAdminPermission(actor, 'manage_users') &&
        !hasGranularPermission(actor, 'users:invite') &&
        !actor.customPermissions?.delegation?.canInviteEmployees
      ) {
        this.failAuthz(
          actor.id,
          403,
          'PERMISSION_DENIED',
          'User and invitation management permission is required.',
          targetUserId
        );
      }
      this.resolveEffectiveOrgIdChecked(actor, targetOrgId);
      const target = db.users.find((u) => u.id === targetUserId);
      if (!target) throw new ApiHttpError(404, 'USER_NOT_FOUND', 'Target user not found.');
      if (!isPlatformAdmin(actor.role) && target.organizationId !== actor.organizationId) {
        this.failAuthz(actor.id, 403, 'CROSS_ORG_DENIED', 'Cross-organization user actions denied.', targetUserId);
      }
      if (target.isRootSuperAdmin && !actor.isRootSuperAdmin) {
        this.failAuthz(actor.id, 403, 'ROOT_SUPER_ADMIN_PROTECTED', 'Root Super Admin cannot be modified.', targetUserId);
      }
      if (!isPlatformAdmin(actor.role)) {
        assertOrganizationAccessAllowed(db, actor, Date.now());
      }
      if (target.status === 'suspended') {
        throw new ApiHttpError(400, 'ACCOUNT_SUSPENDED', 'Unsuspend the account before issuing a new invitation.');
      }
      if (target.status !== 'invited' && !target.mustSetPassword) {
        throw new ApiHttpError(400, 'ALREADY_ACTIVE', 'This account has already completed password setup.');
      }
      const targetOrg = db.organizations.find((o) => o.id === target.organizationId);
      if (targetOrg) {
        const effectiveSeatLimit = this.getEffectiveSeatLimit(db, targetOrg);
        if (
          this.countOccupiedSeats(db, targetOrg.id, Date.now(), {
            excludeUserId: target.id,
          }) >= effectiveSeatLimit
        ) {
          throw new ApiHttpError(
            403,
            'SEAT_LIMIT_EXCEEDED',
            `Seat limit (${effectiveSeatLimit}) reached for ${targetOrg.name}. Upgrade your plan seats before re-inviting.`
          );
        }
      }

      const nowIso = new Date().toISOString();
      for (const existing of db.invitations!) {
        if (existing.userId === target.id && !existing.usedAt && !existing.revokedAt) {
          existing.status = 'revoked';
          existing.revokedAt = nowIso;
          existing.revokedById = actor.id;
        }
      }

      const rawToken = generateOpaqueToken(24);
      const expiresAt = new Date(Date.now() + INVITATION_TTL_MS).toISOString();
      const invRecord: InvitationRecord = {
        id: generateId('inv'),
        tokenHash: hashOpaqueSecret(rawToken),
        userId: target.id,
        organizationId: target.organizationId,
        email: target.email,
        role: target.role,
        structureId: target.structureId,
        adminPermissions: target.adminPermissions,
        status: 'pending',
        createdById: actor.id,
        createdAt: nowIso,
        expiresAt,
      };
      db.invitations!.unshift(invRecord);
      target.invitedAt = nowIso;

      appendAudit(
        db,
        actor,
        'ADMIN_USER_REINVITE',
        `Issued new onboarding invitation for ${target.displayName} (${target.email})`,
        target.organizationId,
        target.id,
        { resourceType: 'invitation' }
      );

      return {
        invitationId: invRecord.id,
        userId: target.id,
        email: target.email,
        token: rawToken,
        expiresAt,
      };
    });

    return {
      workspace: this.getWorkspaceForUser(actorId, targetOrgId),
      invitation: createdInvite,
    };
  }

  async adminUpdateUser(
    actorId: string,
    targetUserId: string,
    patch: {
      displayName?: string;
      role?: AppRole;
      adminPermissions?: AdminPermissionKey[];
      status?: 'active' | 'suspended';
      structureId?: string | null;
      dailyGoalMinutes?: number;
      weeklyGoalMinutes?: number;
    },
    targetOrgIdForSuperAdmin?: string
  ) {
    await this.store.update((db) => {
      this.ensureSecurityCollections(db);
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
      this.assertNotPlatformOwnerOnCustomerOps(actor, 'organization employee directory', targetUserId);
      if (targetUserId === actor.id && patch.role && patch.role !== actor.role) {
        this.failAuthz(
          actor.id,
          403,
          'SELF_ROLE_CHANGE_DENIED',
          'Users cannot modify or escalate their own role.',
          targetUserId
        );
      }
      const canEditUser =
        hasOrgAdminPermission(actor, 'manage_users') ||
        hasGranularPermission(actor, 'users:edit') ||
        hasGranularPermission(actor, 'users:suspend');
      if (!canEditUser) {
        this.failAuthz(
          actor.id,
          403,
          'PERMISSION_DENIED',
          'User management permission is required.',
          targetUserId
        );
      }
      this.resolveEffectiveOrgIdChecked(actor, targetOrgIdForSuperAdmin);
      const target = db.users.find((u) => u.id === targetUserId);
      if (!target) throw new ApiHttpError(404, 'USER_NOT_FOUND', 'Target user not found.');
      if (actor.role !== 'platform:platform_admin' && target.organizationId !== actor.organizationId) {
        this.failAuthz(actor.id, 403, 'CROSS_ORG_DENIED', 'Cross-organization user edits denied.', targetUserId);
      }
      if (target.isRootSuperAdmin && (actor.id !== target.id || patch.role || patch.status || patch.adminPermissions)) {
        this.failAuthz(
          actor.id,
          403,
          'ROOT_SUPER_ADMIN_PROTECTED',
          'The original Root Super Admin account is permanently protected and cannot be modified, demoted, or suspended.',
          targetUserId
        );
      }
      if (target.role === 'platform:platform_admin' && !actor.isRootSuperAdmin) {
        this.failAuthz(
          actor.id,
          403,
          'ROOT_SUPER_ADMIN_ONLY',
          'Only the original Root Super Admin can modify Super Admin accounts.',
          targetUserId
        );
      }
      if (
        (target.role === 'work:owner' || target.role === 'work:admin') &&
        !isBusinessOwner(actor.role) &&
        !isPlatformAdmin(actor.role)
      ) {
        this.failAuthz(
          actor.id,
          403,
          'PRIVILEGE_ESCALATION_DENIED',
          'Only a company owner or platform owner can modify owner or business admin accounts.',
          targetUserId
        );
      }

      if (typeof patch.displayName === 'string') {
        const clean = patch.displayName.trim();
        if (clean.length < 2) {
          throw new ApiHttpError(400, 'INVALID_NAME', 'Employee name must be at least 2 characters.');
        }
        target.displayName = clean;
      }

      let revokeReason: string | null = null;
      if (patch.role) {
        if (!VALID_APP_ROLES.has(patch.role)) {
          throw new ApiHttpError(400, 'INVALID_ROLE', 'Specified role is not recognized.');
        }
        if (patch.role === 'platform:platform_admin' && (!isPlatformAdmin(actor.role) || !actor.isRootSuperAdmin)) {
          this.failAuthz(
            actor.id,
            403,
            'PRIVILEGE_ESCALATION_DENIED',
            'Only the original Root Super Admin can assign Super Admin roles.',
            targetUserId
          );
        }
        if (
          (patch.role === 'work:owner' || patch.role === 'work:admin') &&
          !isBusinessOwner(actor.role) &&
          !isPlatformAdmin(actor.role)
        ) {
          this.failAuthz(
            actor.id,
            403,
            'PRIVILEGE_ESCALATION_DENIED',
            'Only a company owner or platform owner can assign owner or business admin roles.',
            targetUserId
          );
        }
        if (actor.role !== 'platform:platform_admin') {
          const expectedPrefix = actor.domain === 'school' ? 'school:' : 'work:';
          if (!patch.role.startsWith(expectedPrefix)) {
            this.failAuthz(actor.id, 403, 'CROSS_DOMAIN_DENIED', 'Cross-domain role changes denied.', targetUserId);
          }
        }
        if (patch.role !== target.role) {
          target.role = patch.role;
          if (patch.role === 'work:admin' && !Array.isArray(target.adminPermissions)) {
            target.adminPermissions = [...DEFAULT_BUSINESS_ADMIN_PERMISSIONS];
          }
          if (patch.role !== 'work:admin') {
            delete target.adminPermissions;
          }
          revokeReason = 'role_changed';
        }
      }

      if (patch.adminPermissions !== undefined) {
        if (!isBusinessOwner(actor.role) && !isPlatformAdmin(actor.role)) {
          this.failAuthz(
            actor.id,
            403,
            'PRIVILEGE_ESCALATION_DENIED',
            'Only a company owner or platform owner can configure Business Admin permissions.',
            targetUserId
          );
        }
        if (target.role === 'work:admin') {
          target.adminPermissions = sanitizeAdminPermissions(patch.adminPermissions);
        }
      }

      if (patch.status) {
        if (target.id === actor.id && patch.status === 'suspended') {
          throw new ApiHttpError(400, 'SELF_SUSPEND', 'You cannot suspend your own active admin session.');
        }
        if (patch.status === 'active' && (target.mustSetPassword || !target.passwordHash)) {
          throw new ApiHttpError(
            400,
            'PASSWORD_SETUP_REQUIRED',
            'Cannot activate an invited account before the user sets their password.'
          );
        }
        if (patch.status === 'active' && target.status === 'suspended') {
          const org = db.organizations.find((o) => o.id === target.organizationId);
          if (org) {
            const effectiveSeatLimit = this.getEffectiveSeatLimit(db, org);
            if (
              this.countOccupiedSeats(db, org.id, Date.now(), {
                excludeUserId: target.id,
              }) >= effectiveSeatLimit
            ) {
              throw new ApiHttpError(
                403,
                'SEAT_LIMIT_EXCEEDED',
                `Seat limit (${effectiveSeatLimit}) reached. Free a seat or upgrade before reactivating this member.`
              );
            }
          }
        }
        if (patch.status === 'suspended') {
          revokeReason = 'account_suspended';
        }
        target.status = patch.status;
      }
      if (patch.structureId !== undefined) {
        if (patch.structureId) {
          const unit = db.structures.find(
            (s) => s.id === patch.structureId && s.organizationId === target.organizationId
          );
          if (!unit) {
            throw new ApiHttpError(
              400,
              'INVALID_STRUCTURE',
              'Assigned team or department does not belong to this organization.'
            );
          }
          target.structureId = unit.id;
        } else {
          target.structureId = undefined;
        }
      }
      if (typeof patch.dailyGoalMinutes === 'number' && Number.isFinite(patch.dailyGoalMinutes)) {
        target.preferences.dailyGoalMinutes = Math.max(
          15,
          Math.min(480, Math.round(patch.dailyGoalMinutes))
        );
      }
      if (typeof patch.weeklyGoalMinutes === 'number' && Number.isFinite(patch.weeklyGoalMinutes)) {
        target.preferences.weeklyGoalMinutes = Math.max(
          60,
          Math.min(2400, Math.round(patch.weeklyGoalMinutes))
        );
      }

      if (revokeReason) {
        this.revokeUserSessions(db, target.id, revokeReason);
      }

      syncStructureParticipantCounts(db, target.organizationId);
      appendAudit(
        db,
        actor,
        patch.adminPermissions !== undefined ? 'ADMIN_PERMISSIONS_UPDATE' : 'ADMIN_USER_UPDATE',
        `Updated user ${target.displayName} (role=${target.role}, status=${target.status}${target.role === 'work:admin' ? `, perms=${(target.adminPermissions ?? []).join('|')}` : ''})`,
        target.organizationId,
        target.id,
        { resourceType: 'user' }
      );
    });
    return this.getWorkspaceForUser(actorId, targetOrgIdForSuperAdmin);
  }

  async adminDeleteUser(
    actorId: string,
    targetUserId: string,
    targetOrgIdForSuperAdmin?: string
  ) {
    await this.store.update((db) => {
      this.ensureSecurityCollections(db);
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
      this.assertNotPlatformOwnerOnCustomerOps(actor, 'organization employee deletion', targetUserId);
      if (!hasOrgAdminPermission(actor, 'manage_users') && !hasGranularPermission(actor, 'users:suspend')) {
        this.failAuthz(
          actor.id,
          403,
          'PERMISSION_DENIED',
          'User management permission is required.',
          targetUserId
        );
      }
      this.resolveEffectiveOrgIdChecked(actor, targetOrgIdForSuperAdmin);
      const idx = db.users.findIndex((u) => u.id === targetUserId);
      if (idx === -1) throw new ApiHttpError(404, 'USER_NOT_FOUND', 'Target user not found.');
      const target = db.users[idx];
      if (actor.role !== 'platform:platform_admin' && target.organizationId !== actor.organizationId) {
        this.failAuthz(actor.id, 403, 'CROSS_ORG_DENIED', 'Cross-organization user deletion denied.', targetUserId);
      }
      if (target.isRootSuperAdmin) {
        this.failAuthz(
          actor.id,
          403,
          'ROOT_SUPER_ADMIN_PROTECTED',
          'The original Root Super Admin account cannot be deleted.',
          targetUserId
        );
      }
      if (target.id === actor.id || target.role === 'platform:platform_admin') {
        this.failAuthz(
          actor.id,
          403,
          'CANNOT_DELETE_USER',
          'Cannot delete active administrator or Super Admin accounts from organization console.',
          targetUserId
        );
      }
      if (target.role === 'work:owner' || target.role === 'work:admin') {
        if (!isBusinessOwner(actor.role) && !isPlatformAdmin(actor.role)) {
          this.failAuthz(
            actor.id,
            403,
            'PRIVILEGE_ESCALATION_DENIED',
            'Only a company owner or platform owner can remove owner or admin accounts.',
            targetUserId
          );
        }
        if (target.role === 'work:owner') {
          const otherOwners = db.users.filter(
            (u) =>
              u.organizationId === target.organizationId &&
              u.id !== target.id &&
              u.role === 'work:owner' &&
              u.status === 'active'
          );
          if (otherOwners.length === 0) {
            throw new ApiHttpError(
              400,
              'SOLE_OWNER_PROTECTED',
              'Cannot remove the sole active organization owner.'
            );
          }
        }
      }

      this.revokeUserSessions(db, target.id, 'user_deleted');
      db.invitations = (db.invitations ?? []).filter((i) => i.userId !== target.id);
      db.users.splice(idx, 1);
      syncStructureParticipantCounts(db, target.organizationId);
      this.rebuildTenantIndexes(db);
      appendAudit(
        db,
        actor,
        'ADMIN_USER_DELETE',
        `Removed account ${target.displayName} (${target.email})`,
        target.organizationId,
        target.id
      );
    });
    return this.getWorkspaceForUser(actorId, targetOrgIdForSuperAdmin);
  }

  async adminUpdateOrganization(
    actorId: string,
    patch: {
      organizationId?: string;
      name?: string;
      tagline?: string;
      logoUrl?: string | null;
      customSubdomain?: string | null;
      ageGroupTier?: AgeGroupTier;
      currency?: SupportedCurrency;
      timezone?: string;
      brandAccent?: string;
      workSchedule?: Partial<WorkScheduleConfig>;
      pointsConfig?: Partial<OrganizationRecord['pointsConfig']>;
      rewardBudget?: Partial<OrganizationRewardBudgetConfig>;
      securityConfig?: Partial<OrganizationRecord['securityConfig']>;
      featuresConfig?: Partial<OrganizationFeaturesConfig>;
      interruptionPolicy?: Partial<OrganizationInterruptionPolicy>;
      [key: string]: unknown;
    }
  ) {
    await this.store.update((db) => {
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
      this.assertNotPlatformOwnerOnCustomerOps(actor, 'customer internal organization settings', patch.organizationId);
      if (!hasOrgAdminPermission(actor, 'manage_settings') && !hasGranularPermission(actor, 'org:edit_settings')) {
        this.failAuthz(
          actor.id,
          403,
          'PERMISSION_DENIED',
          'Organization settings management permission is required.'
        );
      }
      const forbiddenSubKeys = [
        'subscriptionPlan',
        'subscriptionStatus',
        'accessBlocked',
        'monthlyPriceEstimate',
        'monthlyPriceUsd',
        'seatLimit',
        'startDate',
        'endDate',
        'autoRenew',
        'gracePeriodDays',
        'paymentStatus',
      ];
      if (!isPlatformAdmin(actor.role) && forbiddenSubKeys.some((k) => patch[k] !== undefined)) {
        throw new ApiHttpError(
          403,
          'SUBSCRIPTION_OWNER_ONLY',
          'Use the dedicated Business Subscription portal to modify plan tiers, billing, or seats.'
        );
      }
      const orgId = this.resolveEffectiveOrgIdChecked(actor, patch.organizationId);
      const org = db.organizations.find((o) => o.id === orgId);
      if (!org) throw new ApiHttpError(404, 'ORG_NOT_FOUND', 'Organization not found.');

      if (patch.name && patch.name.trim().length >= 2) org.name = patch.name.trim();
      if (patch.tagline !== undefined) org.tagline = patch.tagline.trim();
      if (patch.logoUrl !== undefined) {
        org.logoUrl = sanitizeOrgLogoUrl(patch.logoUrl);
      }
      if (patch.customSubdomain !== undefined) {
        const normalizedSlug = validateAndNormalizeSubdomain(patch.customSubdomain);
        if (
          normalizedSlug &&
          db.organizations.some(
            (o) => o.id !== org.id && o.customSubdomain?.toLowerCase() === normalizedSlug
          )
        ) {
          throw new ApiHttpError(
            409,
            'SUBDOMAIN_TAKEN',
            `The subdomain "${normalizedSlug}" is already assigned to another organization.`
          );
        }
        org.customSubdomain = normalizedSlug;
      }
      if (
        patch.ageGroupTier === 'elementary' ||
        patch.ageGroupTier === 'secondary' ||
        patch.ageGroupTier === 'university_adult'
      ) {
        org.ageGroupTier = patch.ageGroupTier;
      }
      if (patch.currency) org.currency = patch.currency;
      if (patch.timezone && patch.timezone.trim().length >= 3) org.timezone = patch.timezone.trim();
      if (patch.brandAccent) org.brandAccent = patch.brandAccent;
      if (patch.workSchedule) {
        const curWs: WorkScheduleConfig = org.workSchedule ?? {
          workDays: [1, 2, 3, 4, 5],
          startTime: '08:30',
          endTime: '18:00',
          enforceSchedule: false,
        };
        if (Array.isArray(patch.workSchedule.workDays)) {
          const cleanDays = Array.from(
            new Set(
              patch.workSchedule.workDays
                .map((d) => Math.round(Number(d)))
                .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
            )
          ) as DayOfWeekIndex[];
          if (cleanDays.length > 0) {
            curWs.workDays = cleanDays.sort((a, b) => a - b);
          }
        }
        if (typeof patch.workSchedule.startTime === 'string') {
          const parsedStart = parseHHMMToMinutes(patch.workSchedule.startTime);
          if (parsedStart === null) {
            throw new ApiHttpError(400, 'INVALID_TIME', 'Work start time must use HH:MM format.');
          }
          curWs.startTime = patch.workSchedule.startTime.trim();
        }
        if (typeof patch.workSchedule.endTime === 'string') {
          const parsedEnd = parseHHMMToMinutes(patch.workSchedule.endTime);
          if (parsedEnd === null) {
            throw new ApiHttpError(400, 'INVALID_TIME', 'Work end time must use HH:MM format.');
          }
          curWs.endTime = patch.workSchedule.endTime.trim();
        }
        const sMin = parseHHMMToMinutes(curWs.startTime);
        const eMin = parseHHMMToMinutes(curWs.endTime);
        if (sMin !== null && eMin !== null && sMin >= eMin) {
          throw new ApiHttpError(400, 'INVALID_TIME_RANGE', 'Work end time must be after work start time.');
        }
        if (typeof patch.workSchedule.enforceSchedule === 'boolean') {
          curWs.enforceSchedule = patch.workSchedule.enforceSchedule;
        }
        org.workSchedule = curWs;
      }
      if (patch.pointsConfig) {
        if (typeof patch.pointsConfig.pointsPerMinute === 'number') {
          org.pointsConfig.pointsPerMinute = Math.max(1, Math.min(10, Math.round(patch.pointsConfig.pointsPerMinute)));
        }
        if (typeof patch.pointsConfig.dailyGoalBonus === 'number') {
          org.pointsConfig.dailyGoalBonus = Math.max(0, Math.min(500, Math.round(patch.pointsConfig.dailyGoalBonus)));
        }
        if (typeof patch.pointsConfig.welcomeBonus === 'number') {
          org.pointsConfig.welcomeBonus = Math.max(0, Math.min(500, Math.round(patch.pointsConfig.welcomeBonus)));
        }
        if (typeof patch.pointsConfig.requireReasonOnDeduct === 'boolean') {
          org.pointsConfig.requireReasonOnDeduct = patch.pointsConfig.requireReasonOnDeduct;
        }
      }
      if (patch.rewardBudget) {
        if (org.domain === 'work') {
          assertOrgEntitlementInDb(
            db,
            org,
            'monthly_coin_budgets',
            actor,
            'api_guard',
            'Monthly coin and reward budgets require VANTA Growth or Enterprise.'
          );
        }
        const curBudget = org.rewardBudget ?? {
          monthlyCoinBudget: 15000,
          monthlyCashBudgetUsd: 1500,
          alertThresholdPct: 80,
        };
        if (typeof patch.rewardBudget.monthlyCoinBudget === 'number' && Number.isFinite(patch.rewardBudget.monthlyCoinBudget)) {
          curBudget.monthlyCoinBudget = Math.max(100, Math.min(10_000_000, Math.round(patch.rewardBudget.monthlyCoinBudget)));
        }
        if (typeof patch.rewardBudget.monthlyCashBudgetUsd === 'number' && Number.isFinite(patch.rewardBudget.monthlyCashBudgetUsd)) {
          curBudget.monthlyCashBudgetUsd = Math.max(50, Math.min(1_000_000, Math.round(patch.rewardBudget.monthlyCashBudgetUsd)));
        }
        if (typeof patch.rewardBudget.alertThresholdPct === 'number' && Number.isFinite(patch.rewardBudget.alertThresholdPct)) {
          curBudget.alertThresholdPct = Math.max(10, Math.min(100, Math.round(patch.rewardBudget.alertThresholdPct)));
        }
        org.rewardBudget = curBudget;
      }
      if (patch.securityConfig) {
        if (typeof patch.securityConfig.allowSelfRegistration === 'boolean') {
          org.securityConfig.allowSelfRegistration = patch.securityConfig.allowSelfRegistration;
        }
        if (typeof patch.securityConfig.sessionLockEnforced === 'boolean') {
          org.securityConfig.sessionLockEnforced = patch.securityConfig.sessionLockEnforced;
        }
        if (typeof patch.securityConfig.strictPrivacyD308 === 'boolean') {
          org.securityConfig.strictPrivacyD308 = patch.securityConfig.strictPrivacyD308;
        }
      }
      if (patch.featuresConfig) {
        const curFeatures = org.featuresConfig ?? {
          streaksEnabled: true,
          requireTaskApproval: true,
          allowGroupTasks: true,
        };
        if (typeof patch.featuresConfig.streaksEnabled === 'boolean') {
          curFeatures.streaksEnabled = patch.featuresConfig.streaksEnabled;
        }
        if (typeof patch.featuresConfig.requireTaskApproval === 'boolean') {
          curFeatures.requireTaskApproval = patch.featuresConfig.requireTaskApproval;
        }
        if (typeof patch.featuresConfig.allowGroupTasks === 'boolean') {
          curFeatures.allowGroupTasks = patch.featuresConfig.allowGroupTasks;
        }
        org.featuresConfig = curFeatures;
      }
      if (patch.interruptionPolicy) {
        const current = org.interruptionPolicy ?? {
          mode: 'pause_and_register',
          gracePeriodSeconds: 5,
          maxInterruptionsPerSession: 3,
          autoCloseOnExceeded: false,
        };
        const mode = patch.interruptionPolicy.mode;
        if (mode === 'pause_and_register' || mode === 'pause_only' || mode === 'register_only') {
          current.mode = mode;
        }
        if (typeof patch.interruptionPolicy.gracePeriodSeconds === 'number') {
          current.gracePeriodSeconds = Math.max(
            0,
            Math.min(30, Math.round(patch.interruptionPolicy.gracePeriodSeconds))
          );
        }
        if (typeof patch.interruptionPolicy.maxInterruptionsPerSession === 'number') {
          current.maxInterruptionsPerSession = Math.max(
            0,
            Math.min(20, Math.round(patch.interruptionPolicy.maxInterruptionsPerSession))
          );
        }
        if (typeof patch.interruptionPolicy.autoCloseOnExceeded === 'boolean') {
          current.autoCloseOnExceeded = patch.interruptionPolicy.autoCloseOnExceeded;
        }
        org.interruptionPolicy = current;
      }

      this.rebuildTenantIndexes(db);
      appendAudit(
        db,
        actor,
        'ORG_CONFIG_UPDATE',
        `Updated settings for ${org.name} (currency=${org.currency}, tz=${org.timezone}, subdomain=${org.customSubdomain ?? 'none'}, streaks=${org.featuresConfig?.streaksEnabled ?? true})`,
        org.id,
        org.id
      );
    });
    return this.getWorkspaceForUser(actorId, patch.organizationId);
  }

  // === TASKS & GOALS WORKFLOW ===

  private applyTaskCompletionReward(db: FocusDatabaseSchema, actor: UserAccountRecord, task: TaskRecord): void {
    if (task.status !== 'completed' || task.coinRewardApplied || task.coinReward <= 0) {
      return;
    }
    const recipient =
      db.users.find((u) => u.id === task.assignedToUserId && u.organizationId === task.organizationId) ??
      db.users.find((u) => u.id === task.createdById && u.organizationId === task.organizationId);

    task.coinRewardApplied = true;
    if (recipient) {
      recipient.coinsBalance += task.coinReward;
      recipient.lifetimeCoinsEarned += task.coinReward;
      recipient.xpPoints += task.coinReward * 2;
      recipient.level = computeLevel(recipient.xpPoints);
      if (recipient.role === 'work:customer') {
        recipient.loyaltyTier = computeLoyaltyTier(recipient.lifetimeCoinsEarned);
      }
      appendLedger(db, {
        organizationId: task.organizationId,
        domain: task.domain,
        userId: recipient.id,
        userName: recipient.displayName,
        entryType: 'credit',
        source: 'task_completion',
        amount: task.coinReward,
        reason: `Completed task: ${task.title}`,
        actorId: actor.id,
        actorName: actor.displayName,
      });
      pushNotification(
        db,
        recipient.id,
        task.organizationId,
        `+${task.coinReward} FocusCoins Earned`,
        `Task "${task.title}" completed and verified.`,
        'task'
      );
    }

    if (task.goalId) {
      const linkedGoal = (db.goals ?? []).find(
        (g) => g.id === task.goalId && g.organizationId === task.organizationId && g.status === 'active'
      );
      if (linkedGoal && linkedGoal.unit === 'tasks') {
        linkedGoal.currentValue += 1;
        if (linkedGoal.currentValue >= linkedGoal.targetValue) {
          linkedGoal.status = 'completed';
        }
        linkedGoal.updatedAt = new Date().toISOString();
      }
    }
  }

  listTasks(actorId: string, requestedOrgId?: string) {
    const db = this.store.read();
    const actor = db.users.find((u) => u.id === actorId);
    if (actor) {
      this.assertNotPlatformOwnerOnCustomerOps(actor, 'customer operational tasks');
    }
    const workspace = this.getWorkspaceForUser(actorId, requestedOrgId);
    return { tasks: workspace.tasks, goals: workspace.goals };
  }

  async createTask(
    actorId: string,
    input: {
      title: string;
      description?: string;
      scope?: TaskScope;
      assignedToUserId?: string;
      structureId?: string;
      goalId?: string;
      priority?: TaskPriority;
      dueAt?: string;
      requiresApproval?: boolean;
      coinReward?: number;
      targetOrgId?: string;
    }
  ) {
    const title = (input.title ?? '').trim();
    if (title.length < 2) {
      throw new ApiHttpError(400, 'INVALID_TITLE', 'Task title must be at least 2 characters.');
    }

    await this.store.update((db) => {
      if (!Array.isArray(db.tasks)) db.tasks = [];
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'User not found.');
      this.assertNotPlatformOwnerOnCustomerOps(actor, 'customer operational tasks');
      const orgId = this.resolveEffectiveOrgIdChecked(actor, input.targetOrgId);
      const org = db.organizations.find((o) => o.id === orgId);
      if (!org) throw new ApiHttpError(404, 'ORG_NOT_FOUND', 'Organization not found.');

      const canManageOrgTasks =
        isPlatformAdmin(actor.role) ||
        isBusinessOwner(actor.role) ||
        actor.role === 'school:admin' ||
        hasOrgAdminPermission(actor, 'manage_tasks') ||
        hasGranularPermission(actor, 'focus:manage_team_sessions');
      const isAdmin = (isFullOrgAdmin(actor.role) && !actor.customPermissions?.teamScopedOnly) && canManageOrgTasks;
      const staff = (isStaffOrAdmin(actor.role) || canManageOrgTasks) && (!isFullOrgAdmin(actor.role) || canManageOrgTasks);
      const authorizedIds = getAuthorizedStructureIds(db, actor, org.id);
      const requestedScope: TaskScope = input.scope === 'group' ? 'group' : 'individual';

      if (requestedScope === 'group') {
        if (!staff) {
          this.failAuthz(
            actor.id,
            403,
            isFullOrgAdmin(actor.role) ? 'PERMISSION_DENIED' : 'FORBIDDEN',
            'Task management permission is required to create group tasks.'
          );
        }
        if (org.featuresConfig && org.featuresConfig.allowGroupTasks === false) {
          throw new ApiHttpError(403, 'GROUP_TASKS_DISABLED', 'Group tasks are disabled in organization settings.');
        }
      }

      let assignedUser: UserAccountRecord | undefined;
      if (requestedScope === 'individual') {
        if (input.assignedToUserId && input.assignedToUserId !== actor.id) {
          if (!staff) {
            this.failAuthz(
              actor.id,
              403,
              isFullOrgAdmin(actor.role) ? 'PERMISSION_DENIED' : 'FORBIDDEN',
              'Members can only create personal tasks for themselves.'
            );
          }
          assignedUser = db.users.find(
            (u) => u.id === input.assignedToUserId && u.organizationId === org.id
          );
          if (!assignedUser) {
            throw new ApiHttpError(404, 'ASSIGNEE_NOT_FOUND', 'Assigned member not found.');
          }
          if (
            !isAdmin &&
            (!assignedUser.structureId || !authorizedIds.includes(assignedUser.structureId))
          ) {
            this.failAuthz(
              actor.id,
              403,
              'CLASSROOM_SCOPE_DENIED',
              'You can only assign tasks to members inside your authorized branch or group.'
            );
          }
        } else {
          assignedUser = actor;
        }
      }

      let targetStructureId =
        input.structureId || assignedUser?.structureId || actor.structureId || undefined;
      if (targetStructureId) {
        const struct = db.structures.find(
          (s) => s.id === targetStructureId && s.organizationId === org.id
        );
        if (!struct) {
          throw new ApiHttpError(404, 'STRUCTURE_NOT_FOUND', 'Selected class/team/branch not found.');
        }
        if (!isAdmin && !authorizedIds.includes(struct.id)) {
          this.failAuthz(
            actor.id,
            403,
            'CLASSROOM_SCOPE_DENIED',
            'You cannot assign tasks to groups outside your scope.'
          );
        }
      }

      let validGoalId: string | undefined;
      if (input.goalId) {
        const linkedGoal = (db.goals ?? []).find(
          (g) => g.id === input.goalId && g.organizationId === org.id
        );
        if (!linkedGoal) {
          throw new ApiHttpError(404, 'GOAL_NOT_FOUND', 'Linked goal does not exist in this organization.');
        }
        validGoalId = linkedGoal.id;
      }

      const priority: TaskPriority =
        input.priority === 'low' ||
        input.priority === 'medium' ||
        input.priority === 'high' ||
        input.priority === 'urgent'
          ? input.priority
          : 'medium';

      const coinReward = staff
        ? Math.max(0, Math.min(500, Math.round(Number(input.coinReward ?? 20))))
        : 0;
      const orgRequireApproval = org.featuresConfig?.requireTaskApproval ?? true;
      const requiresApproval = staff
        ? (input.requiresApproval ?? orgRequireApproval) && orgRequireApproval
        : false;

      const nowIso = new Date().toISOString();
      const task: TaskRecord = {
        id: generateId('tsk'),
        organizationId: org.id,
        domain: org.domain,
        title,
        description: (input.description ?? '').trim(),
        scope: requestedScope,
        assignedToUserId: requestedScope === 'individual' ? assignedUser?.id : undefined,
        assignedToUserName: requestedScope === 'individual' ? assignedUser?.displayName : undefined,
        structureId: targetStructureId,
        goalId: validGoalId,
        createdById: actor.id,
        createdByName: actor.displayName,
        status: 'todo',
        priority,
        progressPct: 0,
        dueAt: input.dueAt?.trim() || undefined,
        requiresApproval,
        coinReward,
        coinRewardApplied: false,
        linkedFocusMinutes: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.tasks.unshift(task);
      this.rebuildTenantIndexes(db);

      if (assignedUser && assignedUser.id !== actor.id) {
        pushNotification(
          db,
          assignedUser.id,
          org.id,
          'New Task Assigned',
          `${actor.displayName} assigned "${task.title}"`,
          'task'
        );
      }
      if (staff) {
        appendAudit(
          db,
          actor,
          'TASK_CREATE',
          `Created ${task.scope} task "${task.title}" (reward=${task.coinReward})`,
          org.id,
          task.id
        );
      }
    });

    return this.getWorkspaceForUser(actorId, input.targetOrgId);
  }

  async updateTask(
    actorId: string,
    taskId: string,
    patch: {
      title?: string;
      description?: string;
      status?: TaskStatus;
      priority?: TaskPriority;
      progressPct?: number;
      dueAt?: string;
      coinReward?: number;
      targetOrgId?: string;
    }
  ) {
    await this.store.update((db) => {
      if (!Array.isArray(db.tasks)) db.tasks = [];
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'User not found.');
      this.resolveEffectiveOrgIdChecked(actor, patch.targetOrgId);
      const task = db.tasks.find((t) => t.id === taskId);
      if (!task) throw new ApiHttpError(404, 'TASK_NOT_FOUND', 'Task not found.');
      if (!isPlatformAdmin(actor.role) && task.organizationId !== actor.organizationId) {
        this.failAuthz(actor.id, 403, 'CROSS_ORG_DENIED', 'Cross-organization task mutation denied.', taskId);
      }

      const canManageOrgTasks =
        isPlatformAdmin(actor.role) ||
        isBusinessOwner(actor.role) ||
        actor.role === 'school:admin' ||
        hasOrgAdminPermission(actor, 'manage_tasks') ||
        hasGranularPermission(actor, 'focus:manage_team_sessions');
      const isAdmin = (isFullOrgAdmin(actor.role) && !actor.customPermissions?.teamScopedOnly) && canManageOrgTasks;
      const staff = (isStaffOrAdmin(actor.role) || canManageOrgTasks) && (!isFullOrgAdmin(actor.role) || canManageOrgTasks);
      const authorizedIds = getAuthorizedStructureIds(db, actor, task.organizationId);
      const isAssigneeOrOwner =
        task.assignedToUserId === actor.id ||
        task.createdById === actor.id ||
        (task.scope === 'group' && Boolean(actor.structureId) && task.structureId === actor.structureId);
      const isScopedManager =
        staff &&
        (isAdmin ||
          task.createdById === actor.id ||
          (Boolean(task.structureId) && authorizedIds.includes(task.structureId!)));

      if (!isAssigneeOrOwner && !isScopedManager) {
        this.failAuthz(actor.id, 403, 'TASK_ACCESS_DENIED', 'You do not have permission to update this task.', taskId);
      }

      const org = db.organizations.find((o) => o.id === task.organizationId);
      const nowIso = new Date().toISOString();

      if (typeof patch.title === 'string' && patch.title.trim().length >= 2) {
        task.title = patch.title.trim();
      }
      if (typeof patch.description === 'string') {
        task.description = patch.description.trim();
      }
      if (
        patch.priority === 'low' ||
        patch.priority === 'medium' ||
        patch.priority === 'high' ||
        patch.priority === 'urgent'
      ) {
        task.priority = patch.priority;
      }
      if (typeof patch.dueAt === 'string') {
        task.dueAt = patch.dueAt.trim() || undefined;
      }
      if (staff && typeof patch.coinReward === 'number' && !task.coinRewardApplied) {
        task.coinReward = Math.max(0, Math.min(500, Math.round(patch.coinReward)));
      }
      if (typeof patch.progressPct === 'number' && Number.isFinite(patch.progressPct)) {
        task.progressPct = Math.max(0, Math.min(100, Math.round(patch.progressPct)));
      }

      if (patch.status) {
        if (patch.status === 'completed' || (patch.progressPct === 100 && task.status !== 'completed')) {
          const needsApproval =
            !isScopedManager &&
            task.requiresApproval &&
            (org?.featuresConfig?.requireTaskApproval ?? true);
          if (needsApproval) {
            task.status = 'pending_approval';
            task.progressPct = 100;
            if (task.createdById !== actor.id) {
              pushNotification(
                db,
                task.createdById,
                task.organizationId,
                'Task Pending Approval',
                `${actor.displayName} submitted "${task.title}" for approval.`,
                'task'
              );
            }
          } else {
            task.status = 'completed';
            task.progressPct = 100;
            task.completedAt = task.completedAt ?? nowIso;
            this.applyTaskCompletionReward(db, actor, task);
          }
        } else if (patch.status === 'cancelled' || patch.status === 'todo' || patch.status === 'in_progress' || patch.status === 'pending_approval') {
          if (task.status === 'completed' && !isScopedManager) {
            throw new ApiHttpError(409, 'TASK_ALREADY_COMPLETED', 'Completed tasks can only be reopened by staff or administrators.');
          }
          task.status = patch.status;
          if (patch.status === 'todo') task.progressPct = 0;
        }
      } else if (task.progressPct === 100 && task.status !== 'completed' && task.status !== 'pending_approval') {
        const needsApproval =
          !isScopedManager &&
          task.requiresApproval &&
          (org?.featuresConfig?.requireTaskApproval ?? true);
        if (needsApproval) {
          task.status = 'pending_approval';
        } else {
          task.status = 'completed';
          task.completedAt = task.completedAt ?? nowIso;
          this.applyTaskCompletionReward(db, actor, task);
        }
      } else if (task.progressPct > 0 && task.status === 'todo') {
        task.status = 'in_progress';
      }

      task.updatedAt = nowIso;
    });

    return this.getWorkspaceForUser(actorId, patch.targetOrgId);
  }

  async approveTask(
    actorId: string,
    taskId: string,
    decision: 'approve' | 'reject',
    targetOrgId?: string
  ) {
    await this.store.update((db) => {
      if (!Array.isArray(db.tasks)) db.tasks = [];
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'User not found.');
      const canReviewTasks = hasGranularPermission(actor, 'focus:manage_team_sessions');
      if (!isStaffOrAdmin(actor.role) && !canReviewTasks) {
        this.failAuthz(actor.id, 403, 'FORBIDDEN', 'Only teachers, managers, or administrators can review tasks.', taskId);
      }
      if (isFullOrgAdmin(actor.role) && !hasOrgAdminPermission(actor, 'manage_tasks') && !canReviewTasks) {
        this.failAuthz(actor.id, 403, 'PERMISSION_DENIED', 'Task management permission is required to review tasks.', taskId);
      }
      this.resolveEffectiveOrgIdChecked(actor, targetOrgId);
      const task = db.tasks.find((t) => t.id === taskId);
      if (!task) throw new ApiHttpError(404, 'TASK_NOT_FOUND', 'Task not found.');
      if (!isPlatformAdmin(actor.role) && task.organizationId !== actor.organizationId) {
        this.failAuthz(actor.id, 403, 'CROSS_ORG_DENIED', 'Cross-organization mutation denied.', taskId);
      }
      if (!isFullOrgAdmin(actor.role)) {
        const authorizedIds = getAuthorizedStructureIds(db, actor, task.organizationId);
        if (
          task.createdById !== actor.id &&
          (!task.structureId || !authorizedIds.includes(task.structureId))
        ) {
          this.failAuthz(
            actor.id,
            403,
            'CLASSROOM_SCOPE_DENIED',
            'You can only review tasks belonging to your assigned classrooms or teams.',
            taskId
          );
        }
      }

      const nowIso = new Date().toISOString();
      if (decision === 'approve') {
        task.status = 'completed';
        task.progressPct = 100;
        task.approvedById = actor.id;
        task.approvedByName = actor.displayName;
        task.approvedAt = nowIso;
        task.completedAt = task.completedAt ?? nowIso;
        task.updatedAt = nowIso;
        this.applyTaskCompletionReward(db, actor, task);
      } else {
        if (task.status === 'completed') {
          throw new ApiHttpError(409, 'TASK_ALREADY_COMPLETED', 'Already approved and completed.');
        }
        task.status = 'in_progress';
        task.progressPct = 80;
        task.updatedAt = nowIso;
        if (task.assignedToUserId) {
          pushNotification(
            db,
            task.assignedToUserId,
            task.organizationId,
            'Task Returned for Revision',
            `${actor.displayName} requested updates on "${task.title}".`,
            'task'
          );
        }
      }

      appendAudit(
        db,
        actor,
        decision === 'approve' ? 'TASK_APPROVED' : 'TASK_RETURNED',
        `${decision === 'approve' ? 'Approved' : 'Returned'} task "${task.title}"`,
        task.organizationId,
        task.id
      );
    });

    return this.getWorkspaceForUser(actorId, targetOrgId);
  }

  async deleteTask(actorId: string, taskId: string, targetOrgId?: string) {
    await this.store.update((db) => {
      if (!Array.isArray(db.tasks)) db.tasks = [];
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'User not found.');
      this.resolveEffectiveOrgIdChecked(actor, targetOrgId);
      const idx = db.tasks.findIndex((t) => t.id === taskId);
      if (idx === -1) throw new ApiHttpError(404, 'TASK_NOT_FOUND', 'Task not found.');
      const task = db.tasks[idx];
      if (!isPlatformAdmin(actor.role) && task.organizationId !== actor.organizationId) {
        this.failAuthz(actor.id, 403, 'CROSS_ORG_DENIED', 'Cross-organization deletion denied.', taskId);
      }
      const isCreator = task.createdById === actor.id;
      const canManageOrgTasks = !isFullOrgAdmin(actor.role) || hasOrgAdminPermission(actor, 'manage_tasks');
      const isScopedStaff =
        isStaffOrAdmin(actor.role) &&
        canManageOrgTasks &&
        (isFullOrgAdmin(actor.role) ||
          (Boolean(task.structureId) &&
            getAuthorizedStructureIds(db, actor, task.organizationId).includes(task.structureId!)));
      if (!isCreator && !isScopedStaff) {
        this.failAuthz(actor.id, 403, 'FORBIDDEN', 'You cannot delete this task.', taskId);
      }
      db.tasks.splice(idx, 1);
      this.rebuildTenantIndexes(db);
      appendAudit(db, actor, 'TASK_DELETE', `Deleted task "${task.title}"`, task.organizationId, task.id);
    });
    return this.getWorkspaceForUser(actorId, targetOrgId);
  }

  async createGoal(
    actorId: string,
    input: {
      title: string;
      description?: string;
      scope?: GoalRecord['scope'];
      structureId?: string;
      targetValue: number;
      unit: GoalRecord['unit'];
      dueAt?: string;
      targetOrgId?: string;
    }
  ) {
    const title = (input.title ?? '').trim();
    if (title.length < 2) {
      throw new ApiHttpError(400, 'INVALID_TITLE', 'Goal title must be at least 2 characters.');
    }
    const rawTarget = Math.round(Number(input.targetValue));
    if (!Number.isFinite(rawTarget) || rawTarget < 1 || rawTarget > 100_000) {
      throw new ApiHttpError(400, 'INVALID_TARGET', 'Goal target must be between 1 and 100,000.');
    }

    await this.store.update((db) => {
      if (!Array.isArray(db.goals)) db.goals = [];
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'User not found.');
      const orgId = this.resolveEffectiveOrgIdChecked(actor, input.targetOrgId);
      const org = db.organizations.find((o) => o.id === orgId);
      if (!org) throw new ApiHttpError(404, 'ORG_NOT_FOUND', 'Organization not found.');

      const scope: GoalRecord['scope'] =
        input.scope === 'organization' || input.scope === 'group' ? input.scope : 'personal';
      const canManageOrgTasks =
        hasOrgAdminPermission(actor, 'manage_tasks') ||
        hasGranularPermission(actor, 'focus:manage_team_sessions');
      if (scope === 'organization' && !canManageOrgTasks) {
        this.failAuthz(
          actor.id,
          403,
          isFullOrgAdmin(actor.role) ? 'PERMISSION_DENIED' : 'FORBIDDEN',
          'Task and goal management permission is required for organization-wide goals.'
        );
      }
      if (scope === 'group' && ((!isStaffOrAdmin(actor.role) && !canManageOrgTasks) || (isFullOrgAdmin(actor.role) && !canManageOrgTasks))) {
        this.failAuthz(
          actor.id,
          403,
          isFullOrgAdmin(actor.role) ? 'PERMISSION_DENIED' : 'FORBIDDEN',
          'Only teachers, managers, or authorized administrators can set group goals.'
        );
      }

      let goalStructureId = scope !== 'organization' ? input.structureId || actor.structureId : input.structureId;
      if (goalStructureId) {
        const struct = db.structures.find(
          (s) => s.id === goalStructureId && s.organizationId === org.id
        );
        if (!struct) {
          throw new ApiHttpError(404, 'STRUCTURE_NOT_FOUND', 'Selected team or department not found.');
        }
        if (isScopedLead(actor.role) && !isFullOrgAdmin(actor.role)) {
          const authorizedIds = getAuthorizedStructureIds(db, actor, org.id);
          if (!authorizedIds.includes(struct.id)) {
            this.failAuthz(actor.id, 403, 'CLASSROOM_SCOPE_DENIED', 'Cannot create goals outside your scope.');
          }
        }
        goalStructureId = struct.id;
      }

      const nowIso = new Date().toISOString();
      const goal: GoalRecord = {
        id: generateId('gol'),
        organizationId: org.id,
        domain: org.domain,
        title,
        description: (input.description ?? '').trim(),
        scope,
        ownerUserId: scope === 'personal' ? actor.id : undefined,
        structureId: goalStructureId,
        targetValue: rawTarget,
        currentValue: 0,
        unit:
          input.unit === 'tasks' || input.unit === 'sessions' ? input.unit : 'minutes',
        dueAt: input.dueAt?.trim() || undefined,
        status: 'active',
        createdById: actor.id,
        createdByName: actor.displayName,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.goals.unshift(goal);
      this.rebuildTenantIndexes(db);
      appendAudit(db, actor, 'GOAL_CREATE', `Created ${goal.scope} goal "${goal.title}" (${goal.targetValue} ${goal.unit})`, org.id, goal.id);
    });

    return this.getWorkspaceForUser(actorId, input.targetOrgId);
  }

  async updateGoal(
    actorId: string,
    goalId: string,
    patch: {
      title?: string;
      description?: string;
      currentValue?: number;
      targetValue?: number;
      status?: GoalRecord['status'];
      targetOrgId?: string;
    }
  ) {
    await this.store.update((db) => {
      if (!Array.isArray(db.goals)) db.goals = [];
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'User not found.');
      const goal = db.goals.find((g) => g.id === goalId);
      if (!goal) throw new ApiHttpError(404, 'GOAL_NOT_FOUND', 'Goal not found.');
      if (!isPlatformAdmin(actor.role) && goal.organizationId !== actor.organizationId) {
        throw new ApiHttpError(403, 'CROSS_ORG_DENIED', 'Cross-organization mutation denied.');
      }
      const isOwner = goal.ownerUserId === actor.id || goal.createdById === actor.id;
      const isAllowedStaff =
        isStaffOrAdmin(actor.role) &&
        (isFullOrgAdmin(actor.role) ||
          (Boolean(goal.structureId) &&
            getAuthorizedStructureIds(db, actor, goal.organizationId).includes(goal.structureId!)));
      if (!isOwner && !isAllowedStaff) {
        throw new ApiHttpError(403, 'FORBIDDEN', 'You do not have permission to update this goal.');
      }

      if (typeof patch.title === 'string' && patch.title.trim().length >= 2) {
        goal.title = patch.title.trim();
      }
      if (typeof patch.description === 'string') {
        goal.description = patch.description.trim();
      }
      if (typeof patch.targetValue === 'number' && Number.isFinite(patch.targetValue) && patch.targetValue >= 1) {
        goal.targetValue = Math.min(100_000, Math.round(patch.targetValue));
      }
      if (typeof patch.currentValue === 'number' && Number.isFinite(patch.currentValue) && patch.currentValue >= 0) {
        goal.currentValue = Math.min(1_000_000, Math.round(patch.currentValue));
      }
      if (patch.status === 'active' || patch.status === 'completed' || patch.status === 'archived') {
        goal.status = patch.status;
      } else if (goal.currentValue >= goal.targetValue && goal.status === 'active') {
        goal.status = 'completed';
      }
      goal.updatedAt = new Date().toISOString();
    });

    return this.getWorkspaceForUser(actorId, patch.targetOrgId);
  }

  async deleteGoal(actorId: string, goalId: string, targetOrgId?: string) {
    await this.store.update((db) => {
      if (!Array.isArray(db.goals)) db.goals = [];
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'User not found.');
      const idx = db.goals.findIndex((g) => g.id === goalId);
      if (idx === -1) throw new ApiHttpError(404, 'GOAL_NOT_FOUND', 'Goal not found.');
      const goal = db.goals[idx];
      if (!isPlatformAdmin(actor.role) && goal.organizationId !== actor.organizationId) {
        throw new ApiHttpError(403, 'CROSS_ORG_DENIED', 'Cross-organization deletion denied.');
      }
      const isOwner = goal.ownerUserId === actor.id || goal.createdById === actor.id;
      const isAllowedStaff =
        isStaffOrAdmin(actor.role) &&
        (isFullOrgAdmin(actor.role) ||
          (Boolean(goal.structureId) &&
            getAuthorizedStructureIds(db, actor, goal.organizationId).includes(goal.structureId!)));
      if (!isOwner && !isAllowedStaff) {
        throw new ApiHttpError(403, 'FORBIDDEN', 'You cannot delete this goal.');
      }
      db.goals.splice(idx, 1);
    });
    return this.getWorkspaceForUser(actorId, targetOrgId);
  }

  // === ADVANCED MULTI-FILTER REAL ANALYTICS & RULE-BASED INSIGHTS ===

  private computeAdvancedAnalyticsFromDb(
    db: FocusDatabaseSchema,
    actor: UserAccountRecord,
    filters: AnalyticsFilterParams
  ): AdvancedAnalyticsPayload {
    const orgId = this.resolveEffectiveOrgIdChecked(actor, filters.orgId);
    const org = db.organizations.find((o) => o.id === orgId);
    let hasEnterpriseAnalytics = !org || org.domain !== 'work' || isPlatformAdmin(actor.role);
    if (org && org.domain === 'work' && !isPlatformAdmin(actor.role)) {
      const entSnap = assertOrgEntitlementInDb(db, org, 'basic_weekly_analytics', actor, 'api_guard');
      hasEnterpriseAnalytics = Boolean(entSnap.featureMap.enterprise_analytics);
      if (!entSnap.featureMap.full_analytics_center) {
        if (
          (filters.preset && filters.preset !== 'today' && filters.preset !== 'week') ||
          Boolean(filters.startDate) ||
          Boolean(filters.endDate)
        ) {
          recordEntitlementViolationInDb(db, {
            org,
            affectedFeature: 'full_analytics_center',
            expectedEntitlement: 'VANTA Growth or Enterprise for monthly/quarterly/custom analytics ranges',
            actualAttemptOrDiscrepancy: `Blocked analytics range "${filters.preset ?? 'custom'}" on ${entSnap.planName}`,
            severity: 'violation',
            detectionSource: 'api_guard',
            actor,
          });
          throw new ApiHttpError(
            403,
            'FEATURE_NOT_INCLUDED',
            'Extended monthly, quarterly, and custom date-range analytics require VANTA Growth or Enterprise.'
          );
        }
        if (filters.memberUserId && filters.memberUserId !== 'all') {
          recordEntitlementViolationInDb(db, {
            org,
            affectedFeature: 'full_analytics_center',
            expectedEntitlement: 'VANTA Growth or Enterprise for per-employee analytics filtering',
            actualAttemptOrDiscrepancy: `Blocked memberUserId analytics filter on ${entSnap.planName}`,
            severity: 'violation',
            detectionSource: 'api_guard',
            actor,
          });
          throw new ApiHttpError(
            403,
            'FEATURE_NOT_INCLUDED',
            'Per-employee analytics filtering requires VANTA Growth or Enterprise.'
          );
        }
      }
      if (filters.structureId && filters.structureId !== 'all') {
        const targetStruct = db.structures.find(
          (s) => s.id === filters.structureId && s.organizationId === org.id
        );
        if (
          targetStruct &&
          (targetStruct.structureType === 'branch' || targetStruct.structureType === 'storefront') &&
          !entSnap.featureMap.multi_branch_hierarchy
        ) {
          assertOrgEntitlementInDb(
            db,
            org,
            'multi_branch_hierarchy',
            actor,
            'api_guard',
            'Multi-branch analytics filtering requires VANTA Enterprise.'
          );
        }
      }
    }
    const { preset, startMs, endMs, daysCount } = resolveAnalyticsDateRange(filters);
    const periodSpanMs = endMs - startMs + 1;
    const prevStartMs = startMs - periodSpanMs;
    const prevEndMs = startMs - 1;
    const nowMs = Date.now();

    const orgStructures = db.structures.filter((s) => s.organizationId === orgId);
    const authorizedIds = getAuthorizedStructureIds(db, actor, orgId);
    const hasOrgAnalyticsGrant =
      isPlatformAdmin(actor.role) ||
      isBusinessOwner(actor.role) ||
      actor.role === 'school:admin' ||
      (isFullOrgAdmin(actor.role) && !actor.customPermissions?.teamScopedOnly && hasGranularPermission(actor, 'analytics:view_org')) ||
      (!isFullOrgAdmin(actor.role) && !actor.customPermissions?.teamScopedOnly && hasGranularPermission(actor, 'analytics:view_org'));
    const scopedOnly = !hasOrgAnalyticsGrant;

    let effectiveStructureIds = authorizedIds;
    if (filters.structureId && filters.structureId !== 'all') {
      if (scopedOnly && !authorizedIds.includes(filters.structureId)) {
        this.failAuthz(
          actor.id,
          403,
          'CLASSROOM_SCOPE_DENIED',
          'You cannot query analytics for a branch, team, or classroom outside your scope.',
          filters.structureId
        );
      }
      if (!orgStructures.some((s) => s.id === filters.structureId)) {
        effectiveStructureIds = [];
      } else {
        effectiveStructureIds = expandStructureHierarchy(orgStructures, [filters.structureId]);
      }
    }
    const effectiveStructSet = new Set(effectiveStructureIds);
    const hasStructFilter = scopedOnly || (Boolean(filters.structureId) && filters.structureId !== 'all');

    let orgUsers = db.users.filter((u) => u.organizationId === orgId);
    if (hasStructFilter) {
      orgUsers = orgUsers.filter(
        (u) => Boolean(u.structureId) && effectiveStructSet.has(u.structureId!)
      );
    }
    if (filters.memberUserId && filters.memberUserId !== 'all') {
      const targetUser = db.users.find(
        (u) => u.id === filters.memberUserId && u.organizationId === orgId
      );
      if (!targetUser) {
        throw new ApiHttpError(404, 'USER_NOT_FOUND', 'Filtered member not found.');
      }
      if (
        hasStructFilter &&
        (!targetUser.structureId || !effectiveStructSet.has(targetUser.structureId))
      ) {
        throw new ApiHttpError(
          403,
          'CLASSROOM_SCOPE_DENIED',
          'You cannot query analytics for a member outside your scope.'
        );
      }
      orgUsers = [targetUser];
    }

    const cohortUserIds = new Set(orgUsers.map((u) => u.id));
    const userMatchesFilter = (userId?: string, structId?: string) => {
      if (filters.memberUserId && filters.memberUserId !== 'all') {
        return userId === filters.memberUserId;
      }
      if (hasStructFilter) {
        if (structId && effectiveStructSet.has(structId)) return true;
        if (userId && cohortUserIds.has(userId)) return true;
        return false;
      }
      return true;
    };

    // DAU / WAU / MAU over last 1d / 7d / 30d in cohort scope
    const orgSessionsAll = db.focusSessions.filter(
      (s) => s.organizationId === orgId && userMatchesFilter(s.userId, s.structureId)
    );
    const orgTasksAll = (db.tasks ?? []).filter(
      (t) =>
        t.organizationId === orgId &&
        userMatchesFilter(t.assignedToUserId ?? t.createdById, t.structureId)
    );
    const orgGoalsAll = (db.goals ?? []).filter(
      (g) =>
        g.organizationId === orgId &&
        (g.scope === 'organization' && !hasStructFilter && (!filters.memberUserId || filters.memberUserId === 'all')
          ? true
          : userMatchesFilter(g.ownerUserId, g.structureId))
    );
    const orgRedemptionsAll = db.redemptions.filter(
      (r) => r.organizationId === orgId && cohortUserIds.has(r.userId)
    );
    const orgLedgerAll = db.ledger.filter(
      (l) => l.organizationId === orgId && cohortUserIds.has(l.userId)
    );

    const activeUsersInWindow = (windowStartMs: number, windowEndMs: number) => {
      const active = new Set<string>();
      for (const s of orgSessionsAll) {
        const ms = Date.parse(s.startedAt);
        if (ms >= windowStartMs && ms <= windowEndMs) active.add(s.userId);
      }
      for (const t of orgTasksAll) {
        const ms = Date.parse(t.updatedAt);
        if (ms >= windowStartMs && ms <= windowEndMs && t.assignedToUserId) {
          active.add(t.assignedToUserId);
        }
      }
      return active;
    };

    const dauCount = activeUsersInWindow(startOfUtcDayMs(nowMs), nowMs).size;
    const wauCount = activeUsersInWindow(startOfUtcDayMs(nowMs - 6 * 86_400_000), nowMs).size;
    const mauCount = activeUsersInWindow(startOfUtcDayMs(nowMs - 29 * 86_400_000), nowMs).size;

    const inPeriod = (iso?: string) => {
      if (!iso) return false;
      const ms = Date.parse(iso);
      return Number.isFinite(ms) && ms >= startMs && ms <= endMs;
    };
    const inPrevPeriod = (iso?: string) => {
      if (!iso) return false;
      const ms = Date.parse(iso);
      return Number.isFinite(ms) && ms >= prevStartMs && ms <= prevEndMs;
    };

    const periodSessions = orgSessionsAll.filter((s) => inPeriod(s.startedAt));
    const prevPeriodSessions = orgSessionsAll.filter((s) => inPrevPeriod(s.startedAt));
    const isFocus = (s: FocusSessionRecord) => (s.sessionMode ?? 'focus') === 'focus';
    const isBreak = (s: FocusSessionRecord) =>
      s.sessionMode === 'short_break' || s.sessionMode === 'long_break';

    const focusSessions = periodSessions.filter(isFocus);
    const breakSessions = periodSessions.filter(isBreak);
    const completedFocusSessions = focusSessions.filter((s) => s.status === 'completed');
    const interruptedOrCancelledSessions = focusSessions.filter(
      (s) => s.status === 'cancelled' || (s.interruptionCount ?? 0) > 0
    );

    const activeMembersSet = activeUsersInWindow(startMs, endMs);
    const activeMembersInPeriod = orgUsers.filter((u) => activeMembersSet.has(u.id)).length;
    const inactiveMembersInPeriod = Math.max(0, orgUsers.length - activeMembersInPeriod);

    const totalFocusMinutes = Math.round(
      completedFocusSessions.reduce((sum, s) => sum + s.elapsedFocusedSeconds / 60, 0)
    );
    const avgSessionMinutes =
      completedFocusSessions.length > 0
        ? Math.round(totalFocusMinutes / completedFocusSessions.length)
        : 0;

    const periodTasks = orgTasksAll.filter(
      (t) =>
        inPeriod(t.createdAt) ||
        inPeriod(t.completedAt) ||
        inPeriod(t.updatedAt) ||
        (Boolean(t.dueAt) && inPeriod(t.dueAt))
    );
    const tasksCreatedInPeriod = orgTasksAll.filter((t) => inPeriod(t.createdAt));
    const tasksCompletedInPeriod = orgTasksAll.filter(
      (t) => t.status === 'completed' && inPeriod(t.completedAt ?? t.updatedAt)
    );
    const overdueTasksInPeriod = orgTasksAll.filter(
      (t) =>
        Boolean(t.dueAt) &&
        Date.parse(t.dueAt!) < nowMs &&
        Date.parse(t.dueAt!) <= endMs &&
        t.status !== 'completed' &&
        t.status !== 'cancelled'
    );
    const prevOverdueTasksCount = orgTasksAll.filter(
      (t) =>
        Boolean(t.dueAt) &&
        Date.parse(t.dueAt!) >= prevStartMs &&
        Date.parse(t.dueAt!) <= prevEndMs &&
        t.status !== 'completed' &&
        t.status !== 'cancelled'
    ).length;

    const taskDenominator = Math.max(periodTasks.length, tasksCreatedInPeriod.length);
    const taskCompletionRatePct =
      taskDenominator > 0 ? Math.round((tasksCompletedInPeriod.length / taskDenominator) * 100) : 0;

    const goalsInPeriod = orgGoalsAll.filter(
      (g) => inPeriod(g.createdAt) || inPeriod(g.updatedAt)
    );
    const goalsAchievedCount = goalsInPeriod.filter((g) => g.status === 'completed').length;

    const periodLedger = orgLedgerAll.filter((l) => inPeriod(l.createdAt));
    const coinsEarnedTotal = periodLedger
      .filter((l) => l.entryType === 'credit')
      .reduce((sum, l) => sum + l.amount, 0);
    const coinsSpentTotal = periodLedger
      .filter((l) => l.entryType === 'debit')
      .reduce((sum, l) => sum + l.amount, 0);

    const periodRedemptions = orgRedemptionsAll.filter((r) => inPeriod(r.requestedAt));
    const redemptionsFulfilledCount = periodRedemptions.filter((r) => r.status === 'fulfilled').length;
    const redemptionsPendingCount = periodRedemptions.filter(
      (r) => r.status === 'requested' || r.status === 'approved' || r.status === 'ready'
    ).length;
    const redemptionsCancelledCount = periodRedemptions.filter(
      (r) => r.status === 'rejected' || r.status === 'cancelled'
    ).length;

    const completedBreaksCount = breakSessions.filter((s) => s.status === 'completed').length;
    const avgBreakCompliancePct =
      completedFocusSessions.length > 0
        ? Math.min(100, Math.round((completedBreaksCount / completedFocusSessions.length) * 100))
        : 0;

    // Build chronological buckets (daily for <= 45d, weekly for > 45d)
    const useWeeklyBuckets = daysCount > 45;
    const bucketKeys: Array<{ key: string; startMs: number; endMs: number }> = [];
    if (!useWeeklyBuckets) {
      for (let t = startOfUtcDayMs(startMs); t <= endMs; t += 86_400_000) {
        bucketKeys.push({
          key: toUtcDayKey(t),
          startMs: t,
          endMs: endOfUtcDayMs(t),
        });
      }
    } else {
      for (let t = startOfUtcDayMs(startMs); t <= endMs; t += 7 * 86_400_000) {
        const wEnd = Math.min(endMs, endOfUtcDayMs(t + 6 * 86_400_000));
        bucketKeys.push({
          key: toUtcDayKey(t),
          startMs: t,
          endMs: wEnd,
        });
      }
    }

    const focusMinutesOverTime = bucketKeys.map((b) => {
      const f = completedFocusSessions.filter((s) => {
        const ms = Date.parse(s.startedAt);
        return ms >= b.startMs && ms <= b.endMs;
      });
      const intr = focusSessions
        .filter((s) => {
          const ms = Date.parse(s.startedAt);
          return ms >= b.startMs && ms <= b.endMs;
        })
        .reduce((sum, s) => sum + (s.interruptionCount ?? 0), 0);
      return {
        date: b.key,
        minutes: Math.round(f.reduce((sum, s) => sum + s.elapsedFocusedSeconds / 60, 0)),
        sessions: f.length,
        interruptions: intr,
      };
    });

    const activeUsersOverTime = bucketKeys.map((b) => ({
      date: b.key,
      activeUsers: activeUsersInWindow(b.startMs, b.endMs).size,
    }));

    const tasksCreatedVsCompleted = bucketKeys.map((b) => ({
      date: b.key,
      created: tasksCreatedInPeriod.filter((t) => {
        const ms = Date.parse(t.createdAt);
        return ms >= b.startMs && ms <= b.endMs;
      }).length,
      completed: tasksCompletedInPeriod.filter((t) => {
        const ms = Date.parse(t.completedAt ?? t.updatedAt);
        return ms >= b.startMs && ms <= b.endMs;
      }).length,
    }));

    const taskStatuses: TaskStatus[] = ['todo', 'in_progress', 'pending_approval', 'completed', 'cancelled'];
    const taskStatusDistribution = taskStatuses
      .map((status) => ({
        status,
        count: periodTasks.filter((t) => t.status === status).length,
      }))
      .filter((row) => row.count > 0);

    const visibleStructures = orgStructures.filter(
      (s) => !hasStructFilter || effectiveStructSet.has(s.id)
    );
    const focusSessionsByGroup = visibleStructures
      .map((s) => {
        const childAndSelf = new Set(expandStructureHierarchy(orgStructures, [s.id]));
        const matching = completedFocusSessions.filter(
          (sess) => sess.structureId && childAndSelf.has(sess.structureId)
        );
        return {
          structureId: s.id,
          name: s.name,
          minutes: Math.round(
            matching.reduce((sum, sess) => sum + sess.elapsedFocusedSeconds / 60, 0)
          ),
          sessions: matching.length,
        };
      })
      .filter((g) => g.minutes > 0 || g.sessions > 0)
      .sort((a, b) => b.minutes - a.minutes);

    const taskCompletionByGroup = visibleStructures
      .map((s) => {
        const childAndSelf = new Set(expandStructureHierarchy(orgStructures, [s.id]));
        const groupTasks = periodTasks.filter(
          (t) => t.structureId && childAndSelf.has(t.structureId)
        );
        const completed = groupTasks.filter((t) => t.status === 'completed').length;
        return {
          structureId: s.id,
          name: s.name,
          total: groupTasks.length,
          completed,
          ratePct: groupTasks.length > 0 ? Math.round((completed / groupTasks.length) * 100) : 0,
        };
      })
      .filter((g) => g.total > 0)
      .sort((a, b) => b.ratePct - a.ratePct);

    const coinsEarnedVsSpent = bucketKeys.map((b) => {
      const entries = periodLedger.filter((l) => {
        const ms = Date.parse(l.createdAt);
        return ms >= b.startMs && ms <= b.endMs;
      });
      return {
        date: b.key,
        earned: entries.filter((l) => l.entryType === 'credit').reduce((sum, l) => sum + l.amount, 0),
        spent: entries.filter((l) => l.entryType === 'debit').reduce((sum, l) => sum + l.amount, 0),
      };
    });

    const popMap = new Map<string, { rewardId: string; title: string; count: number; coinsSpent: number }>();
    for (const r of periodRedemptions.filter((o) => o.status !== 'rejected' && o.status !== 'cancelled')) {
      const cur = popMap.get(r.rewardId) ?? {
        rewardId: r.rewardId,
        title: r.rewardTitle,
        count: 0,
        coinsSpent: 0,
      };
      cur.count += 1;
      cur.coinsSpent += r.coinCost;
      popMap.set(r.rewardId, cur);
    }
    const popularRewards = Array.from(popMap.values())
      .sort((a, b) => b.count - a.count || b.coinsSpent - a.coinsSpent)
      .slice(0, 6);

    const redemptionStatuses: RedemptionStatus[] = [
      'requested',
      'approved',
      'ready',
      'fulfilled',
      'rejected',
      'cancelled',
    ];
    const redemptionStatusBreakdown = redemptionStatuses
      .map((status) => ({
        status,
        count: periodRedemptions.filter((r) => r.status === status).length,
      }))
      .filter((row) => row.count > 0);

    const durationBuckets = [
      { label: '<15m', min: 0, max: 14 },
      { label: '15–29m', min: 15, max: 29 },
      { label: '30–44m', min: 30, max: 44 },
      { label: '45–59m', min: 45, max: 59 },
      { label: '60m+', min: 60, max: 9999 },
    ];
    const focusDurationDistribution = durationBuckets.map((b) => ({
      bucket: b.label,
      count: completedFocusSessions.filter((s) => {
        const mins = Math.round(s.elapsedFocusedSeconds / 60);
        return mins >= b.min && mins <= b.max;
      }).length,
    }));

    const breakActivityOverTime = bucketKeys.map((b) => {
      const brks = breakSessions.filter((s) => {
        const ms = Date.parse(s.startedAt);
        return ms >= b.startMs && ms <= b.endMs && s.status === 'completed';
      });
      return {
        date: b.key,
        breakSessions: brks.length,
        breakMinutes: Math.round(brks.reduce((sum, s) => sum + s.elapsedFocusedSeconds / 60, 0)),
      };
    });

    const weekdayActivityHeatmap = Array.from({ length: 7 }, (_, dayOfWeek) => {
      const dayFocus = completedFocusSessions.filter(
        (s) => new Date(s.startedAt).getUTCDay() === dayOfWeek
      );
      const dayTasks = tasksCompletedInPeriod.filter(
        (t) => new Date(t.completedAt ?? t.updatedAt).getUTCDay() === dayOfWeek
      );
      return {
        dayOfWeek,
        minutes: Math.round(dayFocus.reduce((sum, s) => sum + s.elapsedFocusedSeconds / 60, 0)),
        sessions: dayFocus.length,
        tasksCompleted: dayTasks.length,
      };
    });

    // Members Needing Assistance (strictly member roles in scope with overdue tasks or zero focus minutes in period)
    const memberAssistance = orgUsers
      .filter(
        (u) =>
          u.role === 'school:student' || u.role === 'work:employee' || u.role === 'work:customer'
      )
      .map((u) => {
        const memberOverdue = orgTasksAll.filter(
          (t) =>
            t.assignedToUserId === u.id &&
            Boolean(t.dueAt) &&
            Date.parse(t.dueAt!) < nowMs &&
            t.status !== 'completed' &&
            t.status !== 'cancelled'
        ).length;
        const memberSessions = completedFocusSessions.filter((s) => s.userId === u.id);
        const recentFocusMinutes = Math.round(
          memberSessions.reduce((sum, s) => sum + s.elapsedFocusedSeconds / 60, 0)
        );
        return {
          userId: u.id,
          displayName: u.displayName,
          role: u.role,
          structureId: u.structureId,
          overdueTasksCount: memberOverdue,
          recentFocusMinutes,
          completedSessionsCount: memberSessions.length,
        };
      })
      .filter((m) => m.overdueTasksCount > 0 || m.recentFocusMinutes === 0)
      .sort((a, b) => b.overdueTasksCount - a.overdueTasksCount || a.recentFocusMinutes - b.recentFocusMinutes);

    // Deterministic, traceable rule-based insights (never fabricated!)
    const insights: AnalyticsInsight[] = [];
    if (overdueTasksInPeriod.length > prevOverdueTasksCount && overdueTasksInPeriod.length > 0) {
      insights.push({
        id: 'ins-overdue',
        severity: 'attention',
        code: 'overdue_tasks_rise',
        metricLabel: `${overdueTasksInPeriod.length}`,
        metricValue: `${overdueTasksInPeriod.length} (${prevOverdueTasksCount})`,
        params: {
          current: overdueTasksInPeriod.length,
          previous: prevOverdueTasksCount,
        },
      });
    }

    const prevFocusMinutes = Math.round(
      prevPeriodSessions
        .filter((s) => isFocus(s) && s.status === 'completed')
        .reduce((sum, s) => sum + s.elapsedFocusedSeconds / 60, 0)
    );
    if (prevFocusMinutes > 0 && totalFocusMinutes > prevFocusMinutes) {
      const growthPct = Math.round(((totalFocusMinutes - prevFocusMinutes) / prevFocusMinutes) * 100);
      if (growthPct >= 10) {
        insights.push({
          id: 'ins-growth',
          severity: 'positive',
          code: 'group_focus_growth',
          metricLabel: `+${growthPct}%`,
          metricValue: `${totalFocusMinutes}m`,
          params: { growthPct, currentMinutes: totalFocusMinutes, previousMinutes: prevFocusMinutes },
        });
      }
    }

    if (popularRewards.length > 0) {
      const top = popularRewards[0];
      insights.push({
        id: 'ins-reward',
        severity: 'info',
        code: 'popular_reward',
        metricLabel: top.title,
        metricValue: `${top.count}`,
        params: { title: top.title, count: top.count, coinsSpent: top.coinsSpent },
      });
    }

    if (taskCompletionByGroup.length > 0 && taskCompletionByGroup[0].completed > 0) {
      const topGroup = taskCompletionByGroup[0];
      insights.push({
        id: 'ins-group',
        severity: 'positive',
        code: 'high_completion_group',
        metricLabel: topGroup.name,
        metricValue: `${topGroup.ratePct}%`,
        params: {
          groupName: topGroup.name,
          ratePct: topGroup.ratePct,
          completed: topGroup.completed,
        },
      });
    }

    if (inactiveMembersInPeriod > 0) {
      insights.push({
        id: 'ins-inactive',
        severity: 'attention',
        code: 'low_engagement_members',
        metricLabel: `${inactiveMembersInPeriod}`,
        metricValue: `${inactiveMembersInPeriod}/${orgUsers.length}`,
        params: { count: inactiveMembersInPeriod, total: orgUsers.length },
      });
    }

    const totalInterruptions = focusSessions.reduce(
      (sum, s) => sum + (s.interruptionCount ?? 0),
      0
    );
    if (focusSessions.length > 0 && totalInterruptions >= Math.max(2, Math.ceil(focusSessions.length * 0.5))) {
      insights.push({
        id: 'ins-interruptions',
        severity: 'attention',
        code: 'interruption_spike',
        metricLabel: `${totalInterruptions}`,
        metricValue: `${totalInterruptions}`,
        params: { interruptions: totalInterruptions, sessions: focusSessions.length },
      });
    }

    if (completedBreaksCount > 0 && avgBreakCompliancePct >= 25) {
      insights.push({
        id: 'ins-breaks',
        severity: 'positive',
        code: 'break_balance',
        metricLabel: `${completedBreaksCount}`,
        metricValue: `${avgBreakCompliancePct}%`,
        params: { breakCount: completedBreaksCount, ratioPct: avgBreakCompliancePct },
      });
    }

    let enterpriseAnalyticsSummary: AdvancedAnalyticsPayload['enterpriseAnalyticsSummary'];
    if (hasEnterpriseAnalytics && org) {
      const deptBudgets = (db.departmentBudgets ?? []).filter((b) => b.organizationId === orgId);
      const slaConfig = (db.enterpriseSlaConfigs ?? []).find((s) => s.organizationId === orgId) ?? null;
      const monthPrefix = new Date(nowMs).toISOString().slice(0, 7);
      const currentMonthCoinsForStruct = (structIds: Set<string>) =>
        db.ledger
          .filter(
            (l) =>
              l.organizationId === orgId &&
              l.entryType === 'credit' &&
              l.createdAt.startsWith(monthPrefix) &&
              orgUsers.some((u) => u.id === l.userId && u.structureId && structIds.has(u.structureId))
          )
          .reduce((sum, l) => sum + l.amount, 0);

      const branchComparison = visibleStructures.map((st) => {
        const subTreeIds = new Set(expandStructureHierarchy(orgStructures, [st.id]));
        const stMembers = orgUsers.filter((u) => u.structureId && subTreeIds.has(u.structureId));
        const stMemberIds = new Set(stMembers.map((u) => u.id));
        const stCompletedSessions = completedFocusSessions.filter((s) => stMemberIds.has(s.userId));
        const stFocusMinutes = Math.round(
          stCompletedSessions.reduce((sum, s) => sum + s.elapsedFocusedSeconds / 60, 0)
        );
        const stTasks = periodTasks.filter(
          (t) =>
            (t.structureId && subTreeIds.has(t.structureId)) ||
            (t.assignedToUserId && stMemberIds.has(t.assignedToUserId))
        );
        const stTasksDone = stTasks.filter((t) => t.status === 'completed').length;
        const stCoinsEarned = periodLedger
          .filter((l) => l.entryType === 'credit' && stMemberIds.has(l.userId))
          .reduce((sum, l) => sum + l.amount, 0);
        const budgetRec = deptBudgets.find((b) => b.structureId === st.id);
        const monthCoins = budgetRec ? currentMonthCoinsForStruct(subTreeIds) : 0;
        const utilPct =
          budgetRec && budgetRec.monthlyCoinBudget > 0
            ? Math.round((monthCoins / budgetRec.monthlyCoinBudget) * 100)
            : undefined;
        return {
          structureId: st.id,
          name: st.name,
          structureType: st.structureType,
          activeMembersCount: stMembers.filter((u) => activeMembersSet.has(u.id)).length,
          focusMinutes: stFocusMinutes,
          completedSessionsCount: stCompletedSessions.length,
          taskCompletionRatePct: stTasks.length > 0 ? Math.round((stTasksDone / stTasks.length) * 100) : 0,
          coinsEarned: stCoinsEarned,
          monthlyCoinBudget: budgetRec?.monthlyCoinBudget,
          monthlyCashBudgetUsd: budgetRec?.monthlyCashBudgetUsd,
          budgetUtilizationPct: utilPct,
        };
      });

      const departmentBudgets = deptBudgets.map((b) => {
        const subTreeIds = new Set(expandStructureHierarchy(orgStructures, [b.structureId]));
        const currentMonthCoinsUsed = currentMonthCoinsForStruct(subTreeIds);
        const utilizationPct =
          b.monthlyCoinBudget > 0 ? Math.round((currentMonthCoinsUsed / b.monthlyCoinBudget) * 100) : 0;
        return {
          ...b,
          currentMonthCoinsUsed,
          utilizationPct,
        };
      });

      enterpriseAnalyticsSummary = {
        branchComparison,
        slaConfig,
        departmentBudgets,
      };
    }

    return {
      appliedRange: {
        preset,
        startIso: new Date(startMs).toISOString(),
        endIso: new Date(endMs).toISOString(),
        daysCount,
      },
      kpis: {
        dauCount,
        wauCount,
        mauCount,
        activeMembersInPeriod,
        inactiveMembersInPeriod,
        totalMembersCount: orgUsers.length,
        totalFocusMinutes,
        totalFocusHours: Number((totalFocusMinutes / 60).toFixed(1)),
        completedSessionsCount: completedFocusSessions.length,
        interruptedOrCancelledSessionsCount: interruptedOrCancelledSessions.length,
        avgSessionMinutes,
        tasksCreatedCount: tasksCreatedInPeriod.length,
        tasksCompletedCount: tasksCompletedInPeriod.length,
        taskCompletionRatePct,
        overdueTasksCount: overdueTasksInPeriod.length,
        goalsAchievedCount,
        totalGoalsCount: goalsInPeriod.length,
        coinsEarnedTotal,
        coinsSpentTotal,
        redemptionsTotal: periodRedemptions.length,
        redemptionsFulfilledCount,
        redemptionsPendingCount,
        redemptionsCancelledCount,
        avgBreakCompliancePct,
      },
      charts: {
        focusMinutesOverTime,
        activeUsersOverTime,
        tasksCreatedVsCompleted,
        taskStatusDistribution,
        focusSessionsByGroup,
        taskCompletionByGroup,
        coinsEarnedVsSpent,
        popularRewards,
        redemptionStatusBreakdown,
        focusDurationDistribution,
        breakActivityOverTime,
        weekdayActivityHeatmap,
      },
      memberAssistance,
      insights,
      ...(enterpriseAnalyticsSummary ? { enterpriseAnalyticsSummary } : {}),
    };
  }

  getAdvancedAnalytics(actorId: string, filters: AnalyticsFilterParams = {}): AdvancedAnalyticsPayload {
    const db = this.store.read();
    const actor = db.users.find((u) => u.id === actorId);
    if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
    this.assertNotPlatformOwnerOnCustomerOps(actor, 'organization employee performance analytics', filters.orgId);
    const canViewAnalyticsPerm =
      hasGranularPermission(actor, 'analytics:view_team') ||
      hasGranularPermission(actor, 'analytics:view_org');
    if (!isStaffOrAdmin(actor.role) && !canViewAnalyticsPerm) {
      this.failAuthz(
        actor.id,
        403,
        'FORBIDDEN',
        'Organization and group analytics are restricted to teachers, managers, and administrators.'
      );
    }
    if (!canViewAnalyticsPerm && !hasOrgAdminPermission(actor, 'view_analytics')) {
      this.failAuthz(
        actor.id,
        403,
        'PERMISSION_DENIED',
        'Analytics and reporting permission is required.'
      );
    }
    return this.computeAdvancedAnalyticsFromDb(db, actor, filters);
  }

  exportOrganizationReport(
    actorId: string,
    format: 'csv' | 'json',
    requestedOrgId?: string,
    filters: Omit<AnalyticsFilterParams, 'orgId'> = {}
  ) {
    const db = this.store.read();
    const actor = db.users.find((u) => u.id === actorId);
    if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
    this.assertNotPlatformOwnerOnCustomerOps(actor, 'organization operational analytics export', requestedOrgId);
    const canExportPerm = hasGranularPermission(actor, 'analytics:export_reports');
    if (!isStaffOrAdmin(actor.role) && !canExportPerm) {
      this.failAuthz(
        actor.id,
        403,
        'FORBIDDEN',
        'Only teachers, managers, or administrators can export reports.'
      );
    }
    if (!canExportPerm && !hasOrgAdminPermission(actor, 'view_analytics')) {
      this.failAuthz(
        actor.id,
        403,
        'PERMISSION_DENIED',
        'Analytics and reporting permission is required to export data.'
      );
    }

    const orgId = this.resolveEffectiveOrgIdChecked(actor, requestedOrgId);
    const org = db.organizations.find((o) => o.id === orgId);
    if (!org) throw new ApiHttpError(404, 'ORG_NOT_FOUND', 'Organization not found.');
    if (org.domain === 'work' && !isPlatformAdmin(actor.role)) {
      assertOrgEntitlementInDb(
        db,
        org,
        'csv_json_exports',
        actor,
        'api_guard',
        'CSV and JSON operational report exports require VANTA Growth or Enterprise.'
      );
    }

    const scopedOnly = isScopedLead(actor.role) && !isFullOrgAdmin(actor.role);
    const authorizedIds = getAuthorizedStructureIds(db, actor, org.id);
    const analytics = this.computeAdvancedAnalyticsFromDb(db, actor, { ...filters, orgId: org.id });
    const structures = db.structures.filter(
      (s) => s.organizationId === org.id && (!scopedOnly || authorizedIds.includes(s.id))
    );

    if (format === 'json') {
      return {
        contentType: 'application/json; charset=utf-8',
        filename: `${org.id}-analytics-export.json`,
        body: JSON.stringify(
          {
            exportedAt: new Date().toISOString(),
            privacyStandard: 'Aggregate Only — zero individual focus timelines exported',
            organization: {
              id: org.id,
              name: org.name,
              domain: org.domain,
              ageGroupTier: org.ageGroupTier,
              currency: org.currency,
              timezone: org.timezone,
            },
            appliedRange: analytics.appliedRange,
            kpis: analytics.kpis,
            aggregateUnits: structures,
            insights: analytics.insights,
          },
          null,
          2
        ),
      };
    }

    const safeSlug = sanitizeExportFilenameSlug(org.id);
    const header =
      'unit_id,unit_name,type,participants,weekly_aggregate_minutes,goal_participation_pct,healthy_break_pct';
    const rows = structures.map((s) =>
      [
        sanitizeCsvCell(s.id),
        sanitizeCsvCell(s.name),
        sanitizeCsvCell(s.structureType),
        s.participantCount,
        s.weeklyAggregateMinutes,
        s.goalParticipationRate,
        s.healthyBreakRate,
      ].join(',')
    );

    return {
      contentType: 'text/csv; charset=utf-8',
      filename: `${safeSlug}-analytics-export.csv`,
      body: [header, ...rows].join('\n'),
    };
  }

  // === MAIN COMPANY OWNER: SUBSCRIPTION LIFECYCLE & ANALYTICS ===

  private assertMainCompanyOwner(db: FocusDatabaseSchema, actorId: string): UserAccountRecord {
    const actor = db.users.find((u) => u.id === actorId);
    if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
    if (actor.status === 'suspended') {
      throw new ApiHttpError(403, 'ACCOUNT_SUSPENDED', 'Account suspended.');
    }
    if (!isPlatformAdmin(actor.role)) {
      throw new ApiHttpError(
        403,
        'SUBSCRIPTION_OWNER_ONLY',
        'Only the Main Company Owner can access or manage customer subscriptions.'
      );
    }
    return actor;
  }

  private computeSubscriptionAnalytics(
    db: FocusDatabaseSchema,
    period: 'monthly' | 'quarterly' | 'yearly' = 'monthly',
    nowMs: number = Date.now()
  ): SubscriptionReportMetrics {
    const rootPlatformOrgIds = new Set(
      db.users.filter((u) => u.role === 'platform:platform_admin').map((u) => u.organizationId)
    );
    const allSubs = db.subscriptions ?? [];
    const subs = allSubs.filter((s) => !(rootPlatformOrgIds.has(s.organizationId) && s.monthlyPriceUsd === 0));
    const payments = db.subscriptionPayments ?? [];
    const history = db.subscriptionHistory ?? [];
    const nowDate = new Date(nowMs);

    const activeBusinesses = subs.filter(
      (s) => s.status === 'active' || s.status === 'trialing'
    ).length;
    const trialSubscriptions = subs.filter((s) => Boolean(s.isTrial) || s.status === 'trialing').length;
    const suspendedSubscriptions = subs.filter((s) => s.status === 'suspended').length;
    const expiredSubscriptions = subs.filter((s) => s.status === 'expired').length;
    const cancelledSubscriptions = subs.filter((s) => s.status === 'cancelled').length;
    const pendingPaymentCount = subs.filter(
      (s) => s.status === 'pending_payment' || s.paymentStatus === 'pending' || s.paymentStatus === 'overdue'
    ).length;
    const gracePeriodCount = subs.filter((s) => s.status === 'grace_period').length;
    const endingSoonCount = subs.filter((s) => {
      if (s.status !== 'active' && s.status !== 'trialing' && s.status !== 'grace_period') return false;
      const days = Math.ceil((Date.parse(s.endDate) - nowMs) / 86_400_000);
      return days >= 0 && days <= 30;
    }).length;

    const periodWindowDays = period === 'yearly' ? 365 : period === 'quarterly' ? 90 : 30;
    const periodStartMs = nowMs - periodWindowDays * 86_400_000;
    const newSubscriptionsInPeriod = subs.filter(
      (s) => Date.parse(s.originalStartDate || s.createdAt) >= periodStartMs
    ).length;

    const renewedEvents = history.filter((h) => h.action === 'renewed').length;
    const churnedTotal = expiredSubscriptions + cancelledSubscriptions;
    const renewalRatePct =
      renewedEvents + churnedTotal > 0
        ? Math.round((renewedEvents / (renewedEvents + churnedTotal)) * 100)
        : activeBusinesses > 0
        ? 100
        : 0;
    const cancellationRatePct =
      subs.length > 0 ? Math.round((cancelledSubscriptions / subs.length) * 100) : 0;

    const monthStartMs = nowMs - 30 * 86_400_000;
    const yearStartMs = nowMs - 365 * 86_400_000;
    const totalRevenueUsd = Math.round(
      payments.filter((p) => p.status === 'paid').reduce((sum, p) => sum + p.amountUsd, 0)
    );
    const monthlyRevenueUsd = Math.round(
      payments
        .filter((p) => p.status === 'paid' && Date.parse(p.paidAt || p.createdAt) >= monthStartMs)
        .reduce((sum, p) => sum + p.amountUsd, 0)
    );
    const annualRevenueUsd = Math.round(
      payments
        .filter((p) => p.status === 'paid' && Date.parse(p.paidAt || p.createdAt) >= yearStartMs)
        .reduce((sum, p) => sum + p.amountUsd, 0)
    );

    // MRR includes strictly paying active/grace subscriptions (NEVER trials or $0 root anchor)
    const mrrUsd = Math.round(
      subs
        .filter(
          (s) =>
            !s.isTrial &&
            s.status !== 'trialing' &&
            (s.status === 'active' || s.status === 'grace_period') &&
            s.monthlyPriceUsd > 0
        )
        .reduce((sum, s) => sum + s.monthlyPriceUsd, 0)
    );
    const arrUsd = Math.round(mrrUsd * 12);
    const outstandingPaymentsUsd = Math.round(
      subs.reduce((sum, s) => sum + Math.max(0, s.outstandingBalanceUsd || 0), 0)
    );
    const payingOrganizationsCount = subs.filter(
      (s) =>
        !s.isTrial &&
        s.status !== 'trialing' &&
        (s.status === 'active' || s.status === 'grace_period') &&
        s.paymentStatus === 'paid'
    ).length;
    const unpaidOrganizationsCount = subs.filter(
      (s) =>
        !s.isTrial &&
        (s.paymentStatus === 'overdue' ||
          s.paymentStatus === 'failed' ||
          s.paymentStatus === 'pending' ||
          s.outstandingBalanceUsd > 0)
    ).length;
    const failedPayments = payments.filter((p) => p.status === 'failed');
    const failedPaymentsCount = failedPayments.length;
    const failedPaymentsUsd = Math.round(failedPayments.reduce((sum, p) => sum + p.amountUsd, 0));
    const totalBusinessOwnersCount = db.users.filter(
      (u) => u.role === 'work:owner' || u.role === 'school:admin'
    ).length;

    const buckets: Array<{ label: string; startMs: number; endMs: number }> = [];
    if (period === 'yearly') {
      const y = nowDate.getUTCFullYear();
      for (let i = 2; i >= 0; i--) {
        const yr = y - i;
        buckets.push({
          label: String(yr),
          startMs: Date.UTC(yr, 0, 1, 0, 0, 0),
          endMs: Date.UTC(yr, 11, 31, 23, 59, 59, 999),
        });
      }
    } else if (period === 'quarterly') {
      const curQ = Math.floor(nowDate.getUTCMonth() / 3);
      const curY = nowDate.getUTCFullYear();
      for (let i = 3; i >= 0; i--) {
        const totalQ = curY * 4 + curQ - i;
        const yr = Math.floor(totalQ / 4);
        const q = totalQ % 4;
        buckets.push({
          label: `${yr}-Q${q + 1}`,
          startMs: Date.UTC(yr, q * 3, 1, 0, 0, 0),
          endMs: Date.UTC(yr, q * 3 + 3, 0, 23, 59, 59, 999),
        });
      }
    } else {
      const curM = nowDate.getUTCMonth();
      const curY = nowDate.getUTCFullYear();
      for (let i = 5; i >= 0; i--) {
        const d = new Date(Date.UTC(curY, curM - i, 1));
        const yr = d.getUTCFullYear();
        const mo = d.getUTCMonth();
        buckets.push({
          label: `${yr}-${String(mo + 1).padStart(2, '0')}`,
          startMs: Date.UTC(yr, mo, 1, 0, 0, 0),
          endMs: Date.UTC(yr, mo + 1, 0, 23, 59, 59, 999),
        });
      }
    }

    const customerGrowthOverTime = buckets.map((b) => {
      const newCount = subs.filter((s) => {
        const t = Date.parse(s.originalStartDate || s.createdAt);
        return t >= b.startMs && t <= b.endMs;
      }).length;
      const churnCount = history.filter((h) => {
        const t = Date.parse(h.createdAt);
        return (
          t >= b.startMs &&
          t <= b.endMs &&
          (h.action === 'cancelled' || h.action === 'suspended' || h.action === 'auto_expired')
        );
      }).length;
      const activeAtEnd = subs.filter((s) => {
        const created = Date.parse(s.originalStartDate || s.createdAt);
        const endedAfter =
          s.status === 'active' || s.status === 'trialing' || s.status === 'grace_period';
        return created <= b.endMs && (endedAfter || Date.parse(s.updatedAt) > b.endMs);
      }).length;
      return {
        label: b.label,
        activeBusinesses: activeAtEnd,
        newSubscriptions: newCount,
        cancelledOrSuspended: churnCount,
      };
    });

    const revenueOverTime = buckets.map((b) => {
      const collected = Math.round(
        payments
          .filter((p) => {
            if (p.status !== 'paid') return false;
            const t = Date.parse(p.paidAt || p.createdAt);
            return t >= b.startMs && t <= b.endMs;
          })
          .reduce((sum, p) => sum + p.amountUsd, 0)
      );
      const bucketMrr = Math.round(
        subs
          .filter((s) => {
            const created = Date.parse(s.originalStartDate || s.createdAt);
            return (
              created <= b.endMs &&
              !s.isTrial &&
              s.status !== 'trialing' &&
              (s.status === 'active' || s.status === 'grace_period') &&
              s.monthlyPriceUsd > 0
            );
          })
          .reduce((sum, s) => sum + s.monthlyPriceUsd, 0)
      );
      return {
        label: b.label,
        collectedRevenueUsd: collected,
        mrrUsd: bucketMrr,
      };
    });

    const statusCounts = new Map<string, number>();
    for (const s of subs) {
      statusCounts.set(s.status, (statusCounts.get(s.status) ?? 0) + 1);
    }
    const statusBreakdown = Array.from(statusCounts.entries()).map(([status, count]) => ({
      status,
      count,
    }));

    return {
      period,
      kpis: {
        totalBusinesses: subs.length,
        activeBusinesses,
        suspendedSubscriptions,
        expiredSubscriptions,
        cancelledSubscriptions,
        pendingPaymentCount,
        gracePeriodCount,
        endingSoonCount,
        newSubscriptionsInPeriod,
        renewalRatePct,
        cancellationRatePct,
        monthlyRevenueUsd,
        annualRevenueUsd,
        totalRevenueUsd,
        mrrUsd,
        arrUsd,
        outstandingPaymentsUsd,
        trialSubscriptions,
        payingOrganizationsCount,
        unpaidOrganizationsCount,
        failedPaymentsCount,
        failedPaymentsUsd,
        totalBusinessOwnersCount,
      },
      charts: {
        customerGrowthOverTime,
        revenueOverTime,
        statusBreakdown,
      },
    };
  }

  getSubscriptionDashboard(
    actorId: string,
    filters: {
      status?: string;
      search?: string;
      period?: 'monthly' | 'quarterly' | 'yearly';
    } = {},
    asOfMs?: number
  ): SubscriptionDashboardBundle {
    const nowMs = asOfMs ?? Date.now();
    this.syncSubscriptionsIfNeeded(nowMs);
    const db = this.store.read();
    this.assertMainCompanyOwner(db, actorId);

    const period: 'monthly' | 'quarterly' | 'yearly' =
      filters.period === 'quarterly' || filters.period === 'yearly' ? filters.period : 'monthly';
    const analytics = this.computeSubscriptionAnalytics(db, period, nowMs);

    const statusFilter = (filters.status ?? 'all').trim();
    const search = (filters.search ?? '').trim().toLowerCase();

    const items = (db.subscriptions ?? [])
      .map((sub) => {
        const org = db.organizations.find((o) => o.id === sub.organizationId);
        if (!org || (org.domain as string) === 'platform' || org.id === 'org-platform-root') return null;
        const orgUsers = db.users.filter(
          (u) => u.organizationId === org.id && u.role !== 'platform:platform_admin'
        );
        const activeUsers = this.countActiveOrgSeats(db, org.id);
        const onlineEmployeeCount = this.countOnlineOrgUsers(db, org.id, nowMs);
        const pendingInvitationCount = this.countPendingOrgInvitations(db, org.id, nowMs);
        const occupiedSeats = activeUsers + pendingInvitationCount;
        const seatLimit = Math.max(1, sub.seatLimit || org.seatLimit || 1);
        const remainingSeats = Math.max(0, seatLimit - occupiedSeats);
        const seatUtilizationPct = Math.round((activeUsers / seatLimit) * 1000) / 10;
        const overLimit = activeUsers > seatLimit || occupiedSeats > seatLimit;
        const approachingLimit = !overLimit && occupiedSeats / seatLimit >= 0.85;
        const daysUntilExpiration = Math.ceil((Date.parse(sub.endDate) - nowMs) / 86_400_000);
        const endingSoon =
          (sub.status === 'active' || sub.status === 'trialing' || sub.status === 'grace_period') &&
          daysUntilExpiration >= 0 &&
          daysUntilExpiration <= 30;
        const payments = (db.subscriptionPayments ?? [])
          .filter((p) => p.organizationId === org.id)
          .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
          .map((p) => ({
            ...p,
            recordedByName: this.sanitizeCommercialActorName(db, p.recordedById, p.recordedByName),
          }));
        const contracts = (db.subscriptionContracts ?? [])
          .filter((c) => c.organizationId === org.id)
          .sort((a, b) => b.version - a.version)
          .map((c) => ({
            ...c,
            createdByName: this.sanitizeCommercialActorName(db, c.createdById, c.createdByName),
          }));
        const history = (db.subscriptionHistory ?? [])
          .filter((h) => h.organizationId === org.id)
          .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
          .map((h) => ({
            ...h,
            actorName: this.sanitizeCommercialActorName(db, h.actorId, h.actorName, h.actorRole),
          }));

        return {
          subscription: sub,
          organization: org,
          activeUserCount: activeUsers,
          totalUserCount: orgUsers.length,
          onlineEmployeeCount,
          pendingInvitationCount,
          occupiedSeats,
          remainingSeats,
          seatUtilizationPct,
          overLimit,
          approachingLimit,
          daysUntilExpiration,
          endingSoon,
          payments,
          contracts,
          history,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .filter((item) => {
        if (statusFilter && statusFilter !== 'all') {
          if (statusFilter === 'ending_soon') {
            if (!item.endingSoon) return false;
          } else if (statusFilter === 'pending_payment') {
            if (
              item.subscription.status !== 'pending_payment' &&
              item.subscription.paymentStatus !== 'pending' &&
              item.subscription.paymentStatus !== 'overdue'
            ) {
              return false;
            }
          } else if (item.subscription.status !== statusFilter) {
            return false;
          }
        }
        if (search) {
          const hay = [
            item.subscription.organizationName,
            item.subscription.adminName,
            item.subscription.contactEmail,
            item.subscription.contactPhone,
            item.subscription.planName,
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      })
      .sort((a, b) => Date.parse(b.subscription.updatedAt) - Date.parse(a.subscription.updatedAt));

    const globalHistory = [...(db.subscriptionHistory ?? [])]
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .slice(0, 80)
      .map((h) => ({
        ...h,
        actorName: this.sanitizeCommercialActorName(db, h.actorId, h.actorName, h.actorRole),
      }));

    return {
      items,
      analytics,
      globalHistory,
    };
  }

  async runScheduledSubscriptionChecks(actorId: string, asOfIso?: string) {
    const asOfMs = asOfIso && Number.isFinite(Date.parse(asOfIso)) ? Date.parse(asOfIso) : Date.now();
    await this.store.update((db) => {
      this.assertMainCompanyOwner(db, actorId);
      reconcileSubscriptionsInDb(db, asOfMs);
    });
    return this.getSubscriptionDashboard(actorId, {}, asOfMs);
  }

  async createBusinessSubscription(
    actorId: string,
    input: {
      organizationName: string;
      domain: 'school' | 'work';
      ageGroupTier?: AgeGroupTier;
      adminName: string;
      adminEmail: string;
      adminPassword?: string;
      contactPhone?: string;
      countryCode?: string;
      currency?: SupportedCurrency;
      timezone?: string;
      logoUrl?: string;
      customSubdomain?: string;
      planName: string;
      planTier?: SubscriptionPlanTier;
      billingCycle: SubscriptionBillingCycle;
      monthlyPriceUsd: number;
      seatLimit: number;
      startDate?: string;
      endDate?: string;
      status?: SubscriptionStatus;
      paymentStatus?: 'paid' | 'pending' | 'overdue';
      blockWhenUnpaid?: boolean;
      autoRenew?: boolean;
      manualRenewalRequired?: boolean;
      gracePeriodDays?: number;
      termsSummary?: string;
      notes?: string;
    }
  ) {
    const orgName = (input.organizationName ?? '').trim();
    const adminName = (input.adminName ?? '').trim();
    const adminEmail = (input.adminEmail ?? '').trim().toLowerCase();
    const planName = (input.planName ?? '').trim() || (input.domain === 'school' ? 'VANTA Institutional' : 'VANTA Enterprise');
    const monthlyPriceUsd = Math.max(0, Math.round(Number(input.monthlyPriceUsd) || 0));
    const seatLimit = Math.max(1, Math.min(25_000, Math.round(Number(input.seatLimit) || 50)));
    const safeLogoUrl = sanitizeOrgLogoUrl(input.logoUrl);
    const normalizedSubdomain = validateAndNormalizeSubdomain(input.customSubdomain);

    if (orgName.length < 2) {
      throw new ApiHttpError(400, 'INVALID_ORG_NAME', 'Business or school name must be at least 2 characters.');
    }
    if (adminName.length < 2) {
      throw new ApiHttpError(400, 'INVALID_NAME', 'Administrator display name must be at least 2 characters.');
    }
    if (!adminEmail.includes('@') || adminEmail.length < 5) {
      throw new ApiHttpError(400, 'INVALID_EMAIL', 'Please enter a valid administrator email address.');
    }

    const rawAdminPassword = (input.adminPassword ?? '').trim();
    if (rawAdminPassword) {
      const pwCheck = validatePasswordStrength(rawAdminPassword);
      if (!pwCheck.valid) {
        throw new ApiHttpError(
          400,
          'WEAK_PASSWORD',
          pwCheck.message ?? 'Administrator password does not meet strength requirements.'
        );
      }
    }

    const creationResult = await this.store.update((db) => {
      this.ensureSecurityCollections(db);
      const actor = this.assertMainCompanyOwner(db, actorId);
      if (isReservedRootOwnerEmail(adminEmail)) {
        throw new ApiHttpError(
          403,
          'RESERVED_ROOT_OWNER_EMAIL',
          'The official Root Platform Owner email is reserved for platform governance and cannot be assigned to a customer organization.'
        );
      }
      if (db.users.some((u) => u.email.toLowerCase() === adminEmail)) {
        throw new ApiHttpError(409, 'EMAIL_EXISTS', 'An account with this administrator email already exists.');
      }
      if (
        normalizedSubdomain &&
        db.organizations.some((o) => o.customSubdomain?.toLowerCase() === normalizedSubdomain)
      ) {
        throw new ApiHttpError(
          409,
          'SUBDOMAIN_TAKEN',
          `The subdomain "${normalizedSubdomain}" is already assigned to another organization.`
        );
      }

      const now = new Date().toISOString();
      const startIso =
        input.startDate && Number.isFinite(Date.parse(input.startDate))
          ? new Date(input.startDate).toISOString()
          : now;
      const cycle: SubscriptionBillingCycle =
        input.billingCycle === 'annual' || input.billingCycle === 'quarterly'
          ? input.billingCycle
          : 'monthly';
      const endIso =
        input.endDate && Number.isFinite(Date.parse(input.endDate))
          ? new Date(input.endDate).toISOString()
          : addBillingCycleIso(Date.parse(startIso), cycle);

      const initialStatus: SubscriptionStatus = input.status ?? 'active';
      const paymentStatus: 'paid' | 'pending' | 'overdue' =
        input.paymentStatus ?? (initialStatus === 'pending_payment' ? 'pending' : 'paid');
      const blockWhenUnpaid = input.blockWhenUnpaid ?? true;
      const isBlocked =
        initialStatus === 'suspended' ||
        initialStatus === 'cancelled' ||
        initialStatus === 'expired' ||
        initialStatus === 'pending_payment' ||
        (blockWhenUnpaid && (paymentStatus === 'pending' || paymentStatus === 'overdue'));

      const orgId = generateId(input.domain === 'school' ? 'sch' : 'wrk');
      const structureId = generateId(input.domain === 'school' ? 'cls' : 'team');
      const adminUserId = generateId('usr');
      const subId = generateId('sub');
      const contractTotalUsd = computeContractTotalUsd(monthlyPriceUsd, cycle);

      const org: OrganizationRecord = {
        id: orgId,
        domain: input.domain === 'work' ? 'work' : 'school',
        ageGroupTier:
          input.ageGroupTier ?? (input.domain === 'school' ? 'secondary' : 'university_adult'),
        name: orgName,
        tagline:
          input.domain === 'school'
            ? 'Institutional focus & student reward program'
            : 'Enterprise productivity & rewards platform',
        logoUrl: safeLogoUrl,
        customSubdomain: normalizedSubdomain,
        countryCode: input.countryCode ?? 'US',
        currency: input.currency ?? 'USD',
        timezone: input.timezone ?? 'UTC',
        brandAccent: input.domain === 'school' ? '#065F46' : '#047857',
        workSchedule:
          input.domain === 'work'
            ? { workDays: [1, 2, 3, 4, 5], startTime: '08:30', endTime: '18:00', enforceSchedule: false }
            : undefined,
        subscriptionPlan: planName,
        subscriptionStatus: initialStatus,
        accessBlocked: isBlocked,
        adminName,
        adminEmail,
        contactPhone: (input.contactPhone ?? '').trim() || '+1-555-0100',
        monthlyPriceEstimate: monthlyPriceUsd,
        seatLimit,
        pointsConfig: {
          pointsPerMinute: input.domain === 'work' ? 2 : 1,
          dailyGoalBonus: 25,
          welcomeBonus: 50,
          requireReasonOnDeduct: true,
        },
        securityConfig: {
          allowSelfRegistration: false,
          sessionLockEnforced: true,
          strictPrivacyD308: true,
        },
        featuresConfig: {
          streaksEnabled: true,
          requireTaskApproval: true,
          allowGroupTasks: true,
        },
        interruptionPolicy: {
          mode: 'pause_and_register',
          gracePeriodSeconds: 5,
          maxInterruptionsPerSession: 3,
          autoCloseOnExceeded: false,
        },
        createdAt: now,
      };
      db.organizations.push(org);

      db.structures.push({
        id: structureId,
        organizationId: org.id,
        domain: org.domain,
        structureType: org.domain === 'school' ? 'classroom' : 'department',
        name: org.domain === 'school' ? 'Main Campus' : 'Core Operations',
        leadUserId: adminUserId,
        active: true,
        participantCount: 1,
        weeklyAggregateMinutes: 0,
        goalParticipationRate: 100,
        healthyBreakRate: 100,
        createdAt: now,
      });

      const adminRole: AppRole = org.domain === 'school' ? 'school:admin' : 'work:owner';
      const hasExplicitPassword = Boolean(rawAdminPassword);
      db.users.push({
        id: adminUserId,
        email: adminEmail,
        passwordHash: hasExplicitPassword ? hashPassword(rawAdminPassword) : '',
        displayName: adminName,
        domain: org.domain,
        organizationId: org.id,
        role: adminRole,
        structureId,
        status: hasExplicitPassword ? 'active' : 'invited',
        mustSetPassword: !hasExplicitPassword,
        invitedAt: hasExplicitPassword ? undefined : now,
        coinsBalance: 100,
        lifetimeCoinsEarned: 100,
        streakDays: 1,
        todayFocusedMinutes: 0,
        weeklyFocusedMinutes: 0,
        monthlyFocusedMinutes: 0,
        xpPoints: 200,
        level: 1,
        preferences: {
          dailyGoalMinutes: 60,
          weeklyGoalMinutes: 300,
          gentleBreakReminder: true,
          dailyGoalCelebration: true,
          weeklyDigestSummary: true,
          calmVisualDefault: false,
        },
        createdAt: now,
      });

      let invitation: { userId: string; email: string; token: string; expiresAt: string } | undefined;
      if (!hasExplicitPassword) {
        const rawInviteToken = generateOpaqueToken(24);
        const expiresAt = new Date(Date.now() + INVITATION_TTL_MS).toISOString();
        db.invitations!.unshift({
          id: generateId('inv'),
          tokenHash: hashOpaqueSecret(rawInviteToken),
          userId: adminUserId,
          organizationId: org.id,
          email: adminEmail,
          role: adminRole,
          createdById: actor.id,
          createdAt: now,
          expiresAt,
        });
        invitation = {
          userId: adminUserId,
          email: adminEmail,
          token: rawInviteToken,
          expiresAt,
        };
      }

      const planTierEffective = input.planTier ?? (org.domain === 'school' ? 'institutional' : 'enterprise');
      const subPlanDef = getEffectivePlanMatrixMap(db)[normalizeOfficialPlan(planTierEffective)];
      const subscription: TenantSubscriptionRecord = {
        id: subId,
        organizationId: org.id,
        organizationName: org.name,
        domain: org.domain,
        adminUserId,
        adminName,
        contactEmail: adminEmail,
        contactPhone: org.contactPhone!,
        planName,
        planTier: planTierEffective,
        billingCycle: cycle,
        monthlyPriceUsd,
        contractPriceUsd: contractTotalUsd,
        currency: org.currency,
        seatLimit,
        includedSeats: subPlanDef.includedSeats,
        additionalPurchasedSeats: subPlanDef.allowsAdditionalSeats
          ? Math.max(0, seatLimit - subPlanDef.includedSeats)
          : 0,
        originalStartDate: startIso,
        startDate: startIso,
        endDate: endIso,
        status: initialStatus,
        accessBlocked: isBlocked,
        paymentStatus,
        outstandingBalanceUsd: paymentStatus === 'paid' ? 0 : contractTotalUsd,
        blockWhenUnpaid,
        autoRenew: input.autoRenew ?? true,
        manualRenewalRequired: input.manualRenewalRequired ?? false,
        gracePeriodDays: Math.max(0, Math.min(60, Math.round(input.gracePeriodDays ?? 7))),
        expirationNotificationsEnabled: true,
        notifiedThresholdsDays: [],
        lastPaymentDate: paymentStatus === 'paid' ? now : undefined,
        nextBillingDate: endIso,
        notes: input.notes?.trim() || undefined,
        createdAt: now,
        updatedAt: now,
      };
      if (!Array.isArray(db.subscriptions)) db.subscriptions = [];
      db.subscriptions.unshift(subscription);

      if (!Array.isArray(db.subscriptionContracts)) db.subscriptionContracts = [];
      db.subscriptionContracts.unshift({
        id: generateId('ctr'),
        subscriptionId: subId,
        organizationId: org.id,
        version: 1,
        planName,
        billingCycle: cycle,
        priceMonthlyUsd: monthlyPriceUsd,
        contractTotalUsd,
        seatLimit,
        startDate: startIso,
        endDate: endIso,
        autoRenew: subscription.autoRenew,
        manualRenewalRequired: subscription.manualRenewalRequired,
        gracePeriodDays: subscription.gracePeriodDays,
        status: initialStatus === 'cancelled' ? 'cancelled' : initialStatus === 'expired' ? 'expired' : 'active',
        termsSummary:
          input.termsSummary?.trim() ||
          `Initial ${cycle} license for ${seatLimit} users at $${monthlyPriceUsd}/mo.`,
        createdById: actor.id,
        createdByName: actor.displayName,
        createdAt: now,
      });

      if (!Array.isArray(db.subscriptionPayments)) db.subscriptionPayments = [];
      db.subscriptionPayments.unshift({
        id: generateId('pay'),
        subscriptionId: subId,
        organizationId: org.id,
        amountUsd: contractTotalUsd,
        currency: 'USD',
        status: paymentStatus === 'paid' ? 'paid' : paymentStatus === 'overdue' ? 'overdue' : 'pending',
        billingPeriodStart: startIso,
        billingPeriodEnd: endIso,
        dueDate: startIso,
        paidAt: paymentStatus === 'paid' ? now : undefined,
        method: paymentStatus === 'paid' ? 'card' : 'invoice_net30',
        invoiceNumber: `INV-${now.slice(0, 4)}-${crypto.randomInt(1000, 10000)}`,
        notes: paymentStatus === 'paid' ? 'Initial subscription invoice settled.' : 'Awaiting initial payment confirmation.',
        recordedById: actor.id,
        recordedByName: actor.displayName,
        createdAt: now,
      });

      appendSubscriptionHistory(db, {
        subscriptionId: subId,
        organizationId: org.id,
        organizationName: org.name,
        action: 'created',
        actorId: actor.id,
        actorName: actor.displayName,
        actorRole: actor.role,
        reason: input.notes?.trim() || `Created ${planName} subscription (${cycle}, $${monthlyPriceUsd}/mo).`,
        newValues: {
          planName,
          monthlyPriceUsd,
          status: initialStatus,
          paymentStatus,
          seatLimit,
        },
        createdAt: now,
      });

      appendAudit(
        db,
        actor,
        'SUBSCRIPTION_CREATED',
        `Created subscription for ${org.name} (${planName}, $${monthlyPriceUsd}/mo, status=${initialStatus})`,
        org.id,
        subId
      );
      this.rebuildTenantIndexes(db);

      return { createdOrganizationId: org.id, invitation };
    });

    return {
      createdOrganizationId: creationResult.createdOrganizationId,
      invitation: creationResult.invitation,
      dashboard: this.getSubscriptionDashboard(actorId),
    };
  }

  async performSubscriptionAction(
    actorId: string,
    targetOrgId: string,
    payload: {
      action:
        | 'activate'
        | 'suspend'
        | 'block_access'
        | 'unblock_access'
        | 'cancel'
        | 'schedule_cancellation'
        | 'end_contract'
        | 'disable_auto_renew'
        | 'enable_auto_renew'
        | 'change_plan_price'
        | 'extend_contract'
        | 'grant_grace_period'
        | 'reactivate'
        | 'record_payment'
        | 'record_failed_payment'
        | 'mark_unpaid'
        | 'update_settings';
      reason?: string;
      stepUpPassword?: string;
      planName?: string;
      planTier?: SubscriptionPlanTier;
      billingCycle?: SubscriptionBillingCycle;
      monthlyPriceUsd?: number;
      seatLimit?: number;
      newEndDate?: string;
      extendDays?: number;
      scheduledCancellationDate?: string;
      gracePeriodDays?: number;
      paymentAmountUsd?: number;
      paymentMethod?: 'card' | 'wire_transfer' | 'invoice_net30' | 'manual_entry';
      blockWhenUnpaid?: boolean;
      manualRenewalRequired?: boolean;
      expirationNotificationsEnabled?: boolean;
    },
    sid?: string
  ) {
    const preSnap = this.store.read();
    const preActor = preSnap.users.find((u) => u.id === actorId);
    if (!preActor) {
      throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
    }
    if (!isPlatformAdmin(preActor.role)) {
      this.failAuthz(
        preActor.id,
        403,
        'SUBSCRIPTION_OWNER_REQUIRED',
        'Only the Root Platform Owner can modify customer subscriptions.'
      );
    }

    const cleanReason = (payload.reason ?? '').trim();
    const requiresReasonActions = new Set([
      'suspend',
      'block_access',
      'cancel',
      'end_contract',
      'mark_unpaid',
    ]);
    if (requiresReasonActions.has(payload.action) && cleanReason.length < 3) {
      throw new ApiHttpError(
        400,
        'REASON_REQUIRED',
        'A clear written explanation (at least 3 characters) is required for this subscription action.'
      );
    }

    const stepUpActions = new Set([
      'suspend',
      'block_access',
      'cancel',
      'end_contract',
      'reactivate',
    ]);

    await this.store.update((db) => {
      const actor = this.assertMainCompanyOwner(db, actorId);
      if (stepUpActions.has(payload.action)) {
        this.assertSuperAdminStepUp(db, actor, sid, payload.stepUpPassword);
      }
      const org = db.organizations.find((o) => o.id === targetOrgId);
      const sub = (db.subscriptions ?? []).find((s) => s.organizationId === targetOrgId);
      if (!org || !sub) {
        throw new ApiHttpError(404, 'SUBSCRIPTION_NOT_FOUND', 'Subscription record not found.');
      }

      const now = new Date().toISOString();
      const nowMs = Date.now();
      const prevStatus = sub.status;
      const prevBlocked = sub.accessBlocked;
      const prevPrice = sub.monthlyPriceUsd;
      const prevPlan = sub.planName;
      const prevEnd = sub.endDate;

      let historyAction: SubscriptionHistoryAction = 'reactivated';
      let defaultReason = cleanReason;

      switch (payload.action) {
        case 'activate': {
          sub.status = 'active';
          sub.accessBlocked = false;
          sub.paymentStatus = 'paid';
          sub.outstandingBalanceUsd = 0;
          sub.suspensionReason = undefined;
          sub.cancellationReason = undefined;
          org.subscriptionStatus = 'active';
          org.accessBlocked = false;
          historyAction = 'activated';
          defaultReason = defaultReason || 'Subscription activated by Main Company Owner.';
          break;
        }
        case 'suspend': {
          sub.status = 'suspended';
          sub.accessBlocked = true;
          sub.suspensionReason = cleanReason;
          org.subscriptionStatus = 'suspended';
          org.accessBlocked = true;
          revokeOrgSessionsInDb(db, org.id, 'org_suspended_by_platform');
          historyAction = 'suspended';
          break;
        }
        case 'block_access': {
          sub.accessBlocked = true;
          org.accessBlocked = true;
          revokeOrgSessionsInDb(db, org.id, 'org_blocked_by_platform');
          historyAction = 'access_blocked';
          break;
        }
        case 'unblock_access': {
          sub.accessBlocked = false;
          org.accessBlocked = false;
          if (sub.status === 'suspended') {
            sub.status = 'active';
            org.subscriptionStatus = 'active';
          }
          historyAction = 'access_unblocked';
          defaultReason = defaultReason || 'Platform owner lifted manual access block.';
          break;
        }
        case 'cancel': {
          sub.status = 'cancelled';
          sub.autoRenew = false;
          sub.accessBlocked = true;
          sub.cancellationReason = cleanReason;
          org.subscriptionStatus = 'cancelled';
          org.accessBlocked = true;
          revokeOrgSessionsInDb(db, org.id, 'org_cancelled_by_platform');
          for (const c of db.subscriptionContracts ?? []) {
            if (c.organizationId === org.id && c.status === 'active') c.status = 'cancelled';
          }
          historyAction = 'cancelled';
          break;
        }
        case 'schedule_cancellation': {
          const sched = payload.scheduledCancellationDate?.trim();
          if (!sched || !Number.isFinite(Date.parse(sched))) {
            throw new ApiHttpError(400, 'INVALID_DATE', 'A valid future cancellation date is required.');
          }
          sub.scheduledCancellationDate = new Date(sched).toISOString();
          sub.autoRenew = false;
          historyAction = 'scheduled_cancellation';
          defaultReason =
            defaultReason || `Cancellation scheduled for ${sub.scheduledCancellationDate.slice(0, 10)}.`;
          break;
        }
        case 'end_contract': {
          sub.status = 'expired';
          sub.autoRenew = false;
          sub.accessBlocked = true;
          sub.endDate = now;
          org.subscriptionStatus = 'expired';
          org.accessBlocked = true;
          revokeOrgSessionsInDb(db, org.id, 'org_contract_ended');
          for (const c of db.subscriptionContracts ?? []) {
            if (c.organizationId === org.id && c.status === 'active') c.status = 'expired';
          }
          historyAction = 'contract_ended';
          break;
        }
        case 'disable_auto_renew': {
          sub.autoRenew = false;
          sub.manualRenewalRequired = true;
          historyAction = 'auto_renew_disabled';
          defaultReason = defaultReason || 'Automatic renewal disabled by Main Company Owner.';
          break;
        }
        case 'enable_auto_renew': {
          sub.autoRenew = true;
          sub.manualRenewalRequired = false;
          sub.scheduledCancellationDate = undefined;
          historyAction = 'auto_renew_enabled';
          defaultReason = defaultReason || 'Automatic renewal enabled.';
          break;
        }
        case 'change_plan_price': {
          if (payload.planName && payload.planName.trim().length >= 2) {
            sub.planName = payload.planName.trim();
            org.subscriptionPlan = sub.planName;
          }
          if (payload.planTier) sub.planTier = payload.planTier;
          if (payload.billingCycle) sub.billingCycle = payload.billingCycle;
          if (typeof payload.monthlyPriceUsd === 'number' && payload.monthlyPriceUsd >= 0) {
            sub.monthlyPriceUsd = Math.round(payload.monthlyPriceUsd);
            org.monthlyPriceEstimate = sub.monthlyPriceUsd;
          }
          if (typeof payload.seatLimit === 'number' && payload.seatLimit >= 1) {
            sub.seatLimit = Math.min(25_000, Math.round(payload.seatLimit));
            org.seatLimit = sub.seatLimit;
          }
          {
            const changedPlanDef = getEffectivePlanMatrixMap(db)[normalizeOfficialPlan(sub.planTier)];
            sub.includedSeats = changedPlanDef.includedSeats;
            sub.additionalPurchasedSeats = changedPlanDef.allowsAdditionalSeats
              ? Math.max(0, sub.seatLimit - changedPlanDef.includedSeats)
              : 0;
          }
          sub.contractPriceUsd = computeContractTotalUsd(sub.monthlyPriceUsd, sub.billingCycle);
          const activeCtr = (db.subscriptionContracts ?? []).find(
            (c) => c.organizationId === org.id && c.status === 'active'
          );
          if (activeCtr) {
            activeCtr.planName = sub.planName;
            activeCtr.billingCycle = sub.billingCycle;
            activeCtr.priceMonthlyUsd = sub.monthlyPriceUsd;
            activeCtr.contractTotalUsd = sub.contractPriceUsd;
            activeCtr.seatLimit = sub.seatLimit;
          }
          historyAction = prevPrice !== sub.monthlyPriceUsd ? 'price_changed' : 'plan_changed';
          defaultReason =
            defaultReason ||
            `Updated plan to ${sub.planName} ($${sub.monthlyPriceUsd}/mo, ${sub.seatLimit} seats).`;
          break;
        }
        case 'extend_contract': {
          const baseMs = Math.max(nowMs, Date.parse(sub.endDate) || nowMs);
          if (payload.newEndDate && Number.isFinite(Date.parse(payload.newEndDate))) {
            sub.endDate = new Date(payload.newEndDate).toISOString();
          } else {
            const addDays = Math.max(1, Math.round(payload.extendDays ?? 30));
            sub.endDate = new Date(baseMs + addDays * 86_400_000).toISOString();
          }
          sub.nextBillingDate = sub.endDate;
          sub.notifiedThresholdsDays = [];
          if (sub.status === 'expired' || sub.status === 'grace_period') {
            sub.status = 'active';
            sub.accessBlocked = false;
            org.subscriptionStatus = 'active';
            org.accessBlocked = false;
          }
          const latestCtr = (db.subscriptionContracts ?? []).find(
            (c) => c.organizationId === org.id && (c.status === 'active' || c.status === 'expired')
          );
          if (latestCtr) {
            latestCtr.endDate = sub.endDate;
            latestCtr.status = 'extended';
          }
          historyAction = 'contract_extended';
          defaultReason = defaultReason || `Extended contract end date to ${sub.endDate.slice(0, 10)}.`;
          break;
        }
        case 'grant_grace_period': {
          const days = Math.max(1, Math.min(90, Math.round(payload.gracePeriodDays ?? 14)));
          const graceEnd = new Date(Math.max(nowMs, Date.parse(sub.endDate) || nowMs) + days * 86_400_000);
          sub.gracePeriodDays = days;
          sub.gracePeriodEndsAt = graceEnd.toISOString();
          sub.status = 'grace_period';
          sub.accessBlocked = false;
          org.subscriptionStatus = 'grace_period';
          org.accessBlocked = false;
          historyAction = 'grace_period_granted';
          defaultReason =
            defaultReason || `Granted ${days}-day grace period until ${sub.gracePeriodEndsAt.slice(0, 10)}.`;
          break;
        }
        case 'reactivate': {
          sub.status = 'active';
          sub.accessBlocked = false;
          sub.suspensionReason = undefined;
          sub.cancellationReason = undefined;
          sub.scheduledCancellationDate = undefined;
          if (Date.parse(sub.endDate) <= nowMs) {
            sub.endDate = addBillingCycleIso(nowMs, sub.billingCycle);
            sub.nextBillingDate = sub.endDate;
          }
          if (sub.paymentStatus === 'overdue') {
            sub.paymentStatus = 'paid';
            sub.outstandingBalanceUsd = 0;
            sub.lastPaymentDate = now;
          }
          org.subscriptionStatus = 'active';
          org.accessBlocked = false;
          historyAction = 'reactivated';
          defaultReason = defaultReason || 'Business subscription reactivated and access restored cleanly.';
          break;
        }
        case 'record_payment': {
          const amt = Math.max(
            1,
            Math.round(payload.paymentAmountUsd ?? (sub.outstandingBalanceUsd || sub.contractPriceUsd))
          );
          if (!Array.isArray(db.subscriptionPayments)) db.subscriptionPayments = [];
          db.subscriptionPayments.unshift({
            id: generateId('pay'),
            subscriptionId: sub.id,
            organizationId: org.id,
            amountUsd: amt,
            currency: 'USD',
            status: 'paid',
            billingPeriodStart: sub.startDate,
            billingPeriodEnd: sub.endDate,
            dueDate: now,
            paidAt: now,
            method: payload.paymentMethod ?? 'wire_transfer',
            invoiceNumber: `INV-${now.slice(0, 4)}-${Math.floor(1000 + Math.random() * 9000)}`,
            notes: defaultReason || 'Payment confirmed by platform owner.',
            recordedById: actor.id,
            recordedByName: actor.displayName,
            createdAt: now,
          });
          sub.paymentStatus = 'paid';
          sub.outstandingBalanceUsd = Math.max(0, sub.outstandingBalanceUsd - amt);
          sub.lastPaymentDate = now;
          if (sub.status === 'pending_payment') {
            sub.status = 'active';
            sub.accessBlocked = false;
            org.subscriptionStatus = 'active';
            org.accessBlocked = false;
          }
          historyAction = 'payment_recorded';
          defaultReason = defaultReason || `Confirmed payment of $${amt}.`;
          break;
        }
        case 'mark_unpaid': {
          const dueAmt = Math.max(1, Math.round(payload.paymentAmountUsd ?? sub.contractPriceUsd));
          sub.paymentStatus = 'overdue';
          sub.outstandingBalanceUsd += dueAmt;
          if (typeof payload.blockWhenUnpaid === 'boolean') {
            sub.blockWhenUnpaid = payload.blockWhenUnpaid;
          }
          if (sub.blockWhenUnpaid) {
            sub.status = 'pending_payment';
            sub.accessBlocked = true;
            org.subscriptionStatus = 'pending_payment';
            org.accessBlocked = true;
            revokeOrgSessionsInDb(db, org.id, 'org_payment_overdue');
          }
          if (!Array.isArray(db.subscriptionPayments)) db.subscriptionPayments = [];
          db.subscriptionPayments.unshift({
            id: generateId('pay'),
            subscriptionId: sub.id,
            organizationId: org.id,
            amountUsd: dueAmt,
            currency: 'USD',
            status: 'overdue',
            billingPeriodStart: sub.startDate,
            billingPeriodEnd: sub.endDate,
            dueDate: now,
            method: 'invoice_net30',
            invoiceNumber: `INV-${now.slice(0, 4)}-${Math.floor(1000 + Math.random() * 9000)}`,
            notes: cleanReason,
            recordedById: actor.id,
            recordedByName: actor.displayName,
            createdAt: now,
          });
          historyAction = 'payment_marked_unpaid';
          break;
        }
        case 'record_failed_payment': {
          const failedAmt = Math.max(1, Math.round(payload.paymentAmountUsd ?? sub.contractPriceUsd));
          sub.paymentStatus = 'failed';
          sub.outstandingBalanceUsd += failedAmt;
          if (!Array.isArray(db.subscriptionPayments)) db.subscriptionPayments = [];
          db.subscriptionPayments.unshift({
            id: generateId('pay'),
            subscriptionId: sub.id,
            organizationId: org.id,
            amountUsd: failedAmt,
            currency: 'USD',
            status: 'failed',
            billingPeriodStart: sub.startDate,
            billingPeriodEnd: sub.endDate,
            dueDate: now,
            method: payload.paymentMethod ?? 'card',
            invoiceNumber: `INV-${now.slice(0, 4)}-${Math.floor(1000 + Math.random() * 9000)}`,
            notes: defaultReason || 'Recorded failed payment attempt.',
            recordedById: actor.id,
            recordedByName: actor.displayName,
            createdAt: now,
          });
          historyAction = 'payment_marked_unpaid';
          defaultReason = defaultReason || `Recorded failed payment of $${failedAmt}.`;
          break;
        }
        case 'update_settings': {
          if (typeof payload.blockWhenUnpaid === 'boolean') sub.blockWhenUnpaid = payload.blockWhenUnpaid;
          if (typeof payload.manualRenewalRequired === 'boolean') {
            sub.manualRenewalRequired = payload.manualRenewalRequired;
          }
          if (typeof payload.expirationNotificationsEnabled === 'boolean') {
            sub.expirationNotificationsEnabled = payload.expirationNotificationsEnabled;
          }
          if (typeof payload.gracePeriodDays === 'number') {
            sub.gracePeriodDays = Math.max(0, Math.min(90, Math.round(payload.gracePeriodDays)));
          }
          historyAction = 'plan_changed';
          defaultReason = defaultReason || 'Updated subscription lifecycle policy settings.';
          break;
        }
      }

      sub.updatedAt = now;

      appendSubscriptionHistory(db, {
        subscriptionId: sub.id,
        organizationId: org.id,
        organizationName: org.name,
        action: historyAction,
        actorId: actor.id,
        actorName: actor.displayName,
        actorRole: actor.role,
        reason: defaultReason || payload.action,
        previousValues: {
          status: prevStatus,
          accessBlocked: prevBlocked,
          monthlyPriceUsd: prevPrice,
          planName: prevPlan,
          endDate: prevEnd.slice(0, 10),
        },
        newValues: {
          status: sub.status,
          accessBlocked: sub.accessBlocked,
          monthlyPriceUsd: sub.monthlyPriceUsd,
          planName: sub.planName,
          endDate: sub.endDate.slice(0, 10),
          paymentStatus: sub.paymentStatus,
        },
        createdAt: now,
      });

      appendAudit(
        db,
        actor,
        `SUBSCRIPTION_${historyAction.toUpperCase()}`,
        `${org.name}: ${defaultReason}`,
        org.id,
        sub.id
      );

      if (sub.adminUserId) {
        pushNotification(
          db,
          sub.adminUserId,
          org.id,
          'Subscription Status Updated',
          `${org.name} subscription updated (${sub.status}): ${defaultReason}`,
          'system'
        );
      }
    });

    return this.getSubscriptionDashboard(actorId);
  }

  async renewBusinessSubscription(
    actorId: string,
    targetOrgId: string,
    input: {
      startDate: string;
      endDate: string;
      planName: string;
      planTier?: SubscriptionPlanTier;
      billingCycle: SubscriptionBillingCycle;
      monthlyPriceUsd: number;
      seatLimit: number;
      paymentConfirmed: boolean;
      paymentMethod?: 'card' | 'wire_transfer' | 'invoice_net30' | 'manual_entry';
      autoRenew?: boolean;
      manualRenewalRequired?: boolean;
      gracePeriodDays?: number;
      termsSummary?: string;
      reason?: string;
    }
  ) {
    if (!Number.isFinite(Date.parse(input.startDate)) || !Number.isFinite(Date.parse(input.endDate))) {
      throw new ApiHttpError(400, 'INVALID_DATE', 'Valid contract start and end dates are required.');
    }
    if (Date.parse(input.endDate) <= Date.parse(input.startDate)) {
      throw new ApiHttpError(400, 'INVALID_DATE_RANGE', 'Contract end date must be after start date.');
    }

    await this.store.update((db) => {
      const actor = this.assertMainCompanyOwner(db, actorId);
      const org = db.organizations.find((o) => o.id === targetOrgId);
      const sub = (db.subscriptions ?? []).find((s) => s.organizationId === targetOrgId);
      if (!org || !sub) {
        throw new ApiHttpError(404, 'SUBSCRIPTION_NOT_FOUND', 'Subscription record not found.');
      }

      const now = new Date().toISOString();
      const prevStatus = sub.status;
      const prevEnd = sub.endDate;
      const prevPlan = sub.planName;
      const prevPrice = sub.monthlyPriceUsd;

      const cycle =
        input.billingCycle === 'annual' || input.billingCycle === 'quarterly'
          ? input.billingCycle
          : 'monthly';
      const monthlyPriceUsd = Math.max(0, Math.round(Number(input.monthlyPriceUsd) || 0));
      const seatLimit = Math.max(5, Math.round(Number(input.seatLimit) || sub.seatLimit));
      const planName = input.planName.trim() || sub.planName;
      const contractTotalUsd = computeContractTotalUsd(monthlyPriceUsd, cycle);
      const startIso = new Date(input.startDate).toISOString();
      const endIso = new Date(input.endDate).toISOString();

      // Update subscription & org strictly preserving ALL users, balances, tasks, store items, and history!
      sub.planName = planName;
      if (input.planTier) sub.planTier = input.planTier;
      const renewPlanDef = getEffectivePlanMatrixMap(db)[normalizeOfficialPlan(sub.planTier)];
      sub.billingCycle = cycle;
      sub.monthlyPriceUsd = monthlyPriceUsd;
      sub.contractPriceUsd = contractTotalUsd;
      sub.seatLimit = seatLimit;
      sub.includedSeats = renewPlanDef.includedSeats;
      sub.additionalPurchasedSeats = renewPlanDef.allowsAdditionalSeats
        ? Math.max(0, seatLimit - renewPlanDef.includedSeats)
        : 0;
      sub.scheduledPlanChange = undefined;
      sub.startDate = startIso;
      sub.endDate = endIso;
      sub.nextBillingDate = endIso;
      sub.scheduledCancellationDate = undefined;
      sub.cancellationReason = undefined;
      sub.suspensionReason = undefined;
      sub.gracePeriodEndsAt = undefined;
      sub.notifiedThresholdsDays = [];
      sub.autoRenew = input.autoRenew ?? sub.autoRenew;
      sub.manualRenewalRequired = input.manualRenewalRequired ?? sub.manualRenewalRequired;
      if (typeof input.gracePeriodDays === 'number') {
        sub.gracePeriodDays = Math.max(0, Math.min(90, Math.round(input.gracePeriodDays)));
      }

      if (input.paymentConfirmed) {
        sub.status = 'active';
        sub.accessBlocked = false;
        sub.paymentStatus = 'paid';
        sub.outstandingBalanceUsd = 0;
        sub.lastPaymentDate = now;
      } else {
        sub.status = 'pending_payment';
        sub.paymentStatus = 'pending';
        sub.outstandingBalanceUsd = contractTotalUsd;
        sub.accessBlocked = sub.blockWhenUnpaid;
      }
      sub.updatedAt = now;

      org.subscriptionPlan = planName;
      org.monthlyPriceEstimate = monthlyPriceUsd;
      org.seatLimit = seatLimit;
      org.subscriptionStatus = sub.status;
      org.accessBlocked = sub.accessBlocked;

      let maxVersion = 0;
      for (const ctr of db.subscriptionContracts ?? []) {
        if (ctr.organizationId === org.id) {
          maxVersion = Math.max(maxVersion, ctr.version);
          if (ctr.status === 'active' || ctr.status === 'extended') {
            ctr.status = 'superseded';
          }
        }
      }
      if (!Array.isArray(db.subscriptionContracts)) db.subscriptionContracts = [];
      db.subscriptionContracts.unshift({
        id: generateId('ctr'),
        subscriptionId: sub.id,
        organizationId: org.id,
        version: maxVersion + 1,
        planName,
        billingCycle: cycle,
        priceMonthlyUsd: monthlyPriceUsd,
        contractTotalUsd,
        seatLimit,
        startDate: startIso,
        endDate: endIso,
        autoRenew: sub.autoRenew,
        manualRenewalRequired: sub.manualRenewalRequired,
        gracePeriodDays: sub.gracePeriodDays,
        status: 'active',
        termsSummary:
          input.termsSummary?.trim() ||
          `Renewed ${cycle} contract (${planName}) preserving all workspace history and accounts.`,
        createdById: actor.id,
        createdByName: actor.displayName,
        createdAt: now,
      });

      if (!Array.isArray(db.subscriptionPayments)) db.subscriptionPayments = [];
      db.subscriptionPayments.unshift({
        id: generateId('pay'),
        subscriptionId: sub.id,
        organizationId: org.id,
        amountUsd: contractTotalUsd,
        currency: 'USD',
        status: input.paymentConfirmed ? 'paid' : 'pending',
        billingPeriodStart: startIso,
        billingPeriodEnd: endIso,
        dueDate: startIso,
        paidAt: input.paymentConfirmed ? now : undefined,
        method: input.paymentMethod ?? (input.paymentConfirmed ? 'card' : 'invoice_net30'),
        invoiceNumber: `INV-${now.slice(0, 4)}-${Math.floor(1000 + Math.random() * 9000)}`,
        notes:
          input.reason?.trim() ||
          (input.paymentConfirmed ? 'Renewal payment confirmed; access restored.' : 'Renewal invoice pending payment.'),
        recordedById: actor.id,
        recordedByName: actor.displayName,
        createdAt: now,
      });

      const reasonSummary =
        input.reason?.trim() ||
        `Renewed ${planName} until ${endIso.slice(0, 10)} (payment=${input.paymentConfirmed ? 'confirmed' : 'pending'}).`;

      appendSubscriptionHistory(db, {
        subscriptionId: sub.id,
        organizationId: org.id,
        organizationName: org.name,
        action: 'renewed',
        actorId: actor.id,
        actorName: actor.displayName,
        actorRole: actor.role,
        reason: reasonSummary,
        previousValues: {
          status: prevStatus,
          planName: prevPlan,
          monthlyPriceUsd: prevPrice,
          endDate: prevEnd.slice(0, 10),
        },
        newValues: {
          status: sub.status,
          planName: sub.planName,
          monthlyPriceUsd: sub.monthlyPriceUsd,
          endDate: sub.endDate.slice(0, 10),
          accessBlocked: sub.accessBlocked,
        },
        createdAt: now,
      });

      appendAudit(
        db,
        actor,
        'SUBSCRIPTION_RENEWED',
        `${org.name}: ${reasonSummary}`,
        org.id,
        sub.id
      );

      if (sub.adminUserId) {
        pushNotification(
          db,
          sub.adminUserId,
          org.id,
          'Subscription Renewed',
          `${org.name} subscription renewed through ${endIso.slice(0, 10)}.`,
          'system'
        );
      }
    });

    return this.getSubscriptionDashboard(actorId);
  }

  async permanentlyDeleteBusiness(
    actorId: string,
    targetOrgId: string,
    confirmOrgName: string,
    reason: string,
    sid?: string,
    stepUpPassword?: string
  ) {
    const cleanReason = (reason ?? '').trim();
    if (cleanReason.length < 5) {
      throw new ApiHttpError(
        400,
        'REASON_REQUIRED',
        'A detailed written reason (at least 5 characters) is required before permanently deleting a business.'
      );
    }

    await this.store.update((db) => {
      const actor = this.assertMainCompanyOwner(db, actorId);
      this.assertSuperAdminStepUp(db, actor, sid, stepUpPassword);
      const org = db.organizations.find((o) => o.id === targetOrgId);
      const sub = (db.subscriptions ?? []).find((s) => s.organizationId === targetOrgId);
      if (!org) {
        throw new ApiHttpError(404, 'ORG_NOT_FOUND', 'Business organization not found.');
      }
      if (actor.organizationId === org.id) {
        throw new ApiHttpError(
          400,
          'CANNOT_DELETE_HOME_ORG',
          'Cannot delete the primary platform governance anchor organization.'
        );
      }
      if (confirmOrgName.trim().toLowerCase() !== org.name.trim().toLowerCase()) {
        throw new ApiHttpError(
          400,
          'CONFIRMATION_NAME_MISMATCH',
          'Typed confirmation business name must exactly match to permanently delete this organization.'
        );
      }

      const now = new Date().toISOString();
      const deletedName = org.name;
      const subId = sub?.id ?? org.id;

      // Remove isolated tenant operational records cleanly (strictly preserving platform admins & Root Super Admin)
      db.organizations = db.organizations.filter((o) => o.id !== targetOrgId);
      db.users = db.users.filter(
        (u) => u.organizationId !== targetOrgId || u.role === 'platform:platform_admin' || u.isRootSuperAdmin
      );
      db.structures = db.structures.filter((s) => s.organizationId !== targetOrgId);
      db.focusSessions = db.focusSessions.filter((s) => s.organizationId !== targetOrgId);
      db.focusEvents = db.focusEvents.filter((e) => e.organizationId !== targetOrgId);
      db.tasks = (db.tasks ?? []).filter((t) => t.organizationId !== targetOrgId);
      db.goals = (db.goals ?? []).filter((g) => g.organizationId !== targetOrgId);
      db.storeItems = db.storeItems.filter((i) => i.organizationId !== targetOrgId);
      db.rewardCategories = (db.rewardCategories ?? []).filter((c) => c.organizationId !== targetOrgId);
      db.redemptions = db.redemptions.filter((r) => r.organizationId !== targetOrgId);
      db.ledger = db.ledger.filter((l) => l.organizationId !== targetOrgId);
      db.challenges = db.challenges.filter((c) => c.organizationId !== targetOrgId);
      db.notifications = db.notifications.filter((n) => n.organizationId !== targetOrgId);
      db.invitations = (db.invitations ?? []).filter((inv) => inv.organizationId !== targetOrgId);
      db.orgAccessCodes = (db.orgAccessCodes ?? []).filter((c) => c.organizationId !== targetOrgId);
      db.subscriptions = (db.subscriptions ?? []).filter((s) => s.organizationId !== targetOrgId);
      db.subscriptionContracts = (db.subscriptionContracts ?? []).filter(
        (c) => c.organizationId !== targetOrgId
      );
      db.subscriptionPayments = (db.subscriptionPayments ?? []).filter(
        (p) => p.organizationId !== targetOrgId
      );
      db.temporaryEntitlementGrants = (db.temporaryEntitlementGrants ?? []).filter(
        (g) => g.organizationId !== targetOrgId
      );
      db.additionalSeatPurchases = (db.additionalSeatPurchases ?? []).filter(
        (p) => p.organizationId !== targetOrgId
      );
      db.entitlementViolations = (db.entitlementViolations ?? []).filter(
        (v) => v.organizationId !== targetOrgId
      );
      db.departmentBudgets = (db.departmentBudgets ?? []).filter((b) => b.organizationId !== targetOrgId);
      db.enterpriseSlaConfigs = (db.enterpriseSlaConfigs ?? []).filter((s) => s.organizationId !== targetOrgId);
      db.approvalWorkflowConfigs = (db.approvalWorkflowConfigs ?? []).filter(
        (w) => w.organizationId !== targetOrgId
      );
      db.bonusSettings = (db.bonusSettings ?? []).filter((b) => b.organizationId !== targetOrgId);
      db.bonusBudgets = (db.bonusBudgets ?? []).filter((b) => b.organizationId !== targetOrgId);
      db.bonusBudgetAllocations = (db.bonusBudgetAllocations ?? []).filter(
        (a) => a.organizationId !== targetOrgId
      );
      db.bonusGoals = (db.bonusGoals ?? []).filter((g) => g.organizationId !== targetOrgId);
      db.bonusGoalMeasurements = (db.bonusGoalMeasurements ?? []).filter(
        (m) => m.organizationId !== targetOrgId
      );
      db.bonusGoalRevisions = (db.bonusGoalRevisions ?? []).filter((r) => r.organizationId !== targetOrgId);
      db.bonusCycles = (db.bonusCycles ?? []).filter((c) => c.organizationId !== targetOrgId);
      db.bonusRecommendations = (db.bonusRecommendations ?? []).filter(
        (r) => r.organizationId !== targetOrgId
      );
      db.bonusApprovals = (db.bonusApprovals ?? []).filter((a) => a.organizationId !== targetOrgId);
      db.bonusDistributions = (db.bonusDistributions ?? []).filter(
        (d) => d.organizationId !== targetOrgId
      );
      db.bonusAuditEvents = (db.bonusAuditEvents ?? []).filter((e) => e.organizationId !== targetOrgId);

      this.rebuildTenantIndexes(db);

      appendSubscriptionHistory(db, {
        subscriptionId: subId,
        organizationId: targetOrgId,
        organizationName: deletedName,
        action: 'permanently_deleted',
        actorId: actor.id,
        actorName: actor.displayName,
        actorRole: actor.role,
        reason: cleanReason,
        previousValues: { organizationName: deletedName, status: sub?.status ?? org.subscriptionStatus },
        newValues: { deleted: true },
        createdAt: now,
      });

      appendAudit(
        db,
        actor,
        'BUSINESS_PERMANENTLY_DELETED',
        `Permanently deleted ${deletedName} (${targetOrgId}): ${cleanReason}`,
        actor.organizationId,
        targetOrgId
      );
    });

    return this.getSubscriptionDashboard(actorId);
  }

  // === BUSINESS ADMIN SELF-SERVICE SUBSCRIPTION MANAGEMENT (SCOPED TO OWN BUSINESS) ===

  private buildEnrichedOrgSubscription(
    db: FocusDatabaseSchema,
    org: OrganizationRecord,
    nowMs: number = Date.now()
  ): EnrichedSubscriptionItem {
    let sub = (db.subscriptions ?? []).find((s) => s.organizationId === org.id);
    if (!sub) {
      const nowIso = new Date(nowMs).toISOString();
      const endIso = addBillingCycleIso(nowMs, 'annual');
      sub = {
        id: generateId('sub'),
        organizationId: org.id,
        organizationName: org.name,
        domain: org.domain,
        adminName: org.adminName ?? 'Organization Administrator',
        contactEmail: org.adminEmail ?? 'admin@business.io',
        contactPhone: org.contactPhone ?? '+1-555-0100',
        planName: org.subscriptionPlan || 'VANTA Enterprise',
        planTier: 'enterprise',
        billingCycle: 'annual',
        monthlyPriceUsd: org.monthlyPriceEstimate || 899,
        contractPriceUsd: computeContractTotalUsd(org.monthlyPriceEstimate || 899, 'annual'),
        currency: org.currency,
        seatLimit: org.seatLimit || 350,
        originalStartDate: org.createdAt || nowIso,
        startDate: nowIso,
        endDate: endIso,
        status: org.subscriptionStatus || 'active',
        accessBlocked: Boolean(org.accessBlocked),
        paymentStatus: 'paid',
        outstandingBalanceUsd: 0,
        blockWhenUnpaid: true,
        autoRenew: true,
        manualRenewalRequired: false,
        gracePeriodDays: 7,
        expirationNotificationsEnabled: true,
        notifiedThresholdsDays: [],
        lastPaymentDate: nowIso,
        nextBillingDate: endIso,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    }

    const orgUsers = db.users.filter(
      (u) => u.organizationId === org.id && u.role !== 'platform:platform_admin'
    );
    const activeUserCount = this.countActiveOrgSeats(db, org.id);
    const onlineEmployeeCount = this.countOnlineOrgUsers(db, org.id, nowMs);
    const pendingInvitationCount = this.countPendingOrgInvitations(db, org.id, nowMs);
    const occupiedSeats = activeUserCount + pendingInvitationCount;
    const seatLimit = Math.max(1, sub.seatLimit || org.seatLimit || 1);
    const remainingSeats = Math.max(0, seatLimit - occupiedSeats);
    const seatUtilizationPct = Math.round((activeUserCount / seatLimit) * 1000) / 10;
    const overLimit = activeUserCount > seatLimit || occupiedSeats > seatLimit;
    const approachingLimit = !overLimit && occupiedSeats / seatLimit >= 0.85;
    const daysUntilExpiration = Math.ceil((Date.parse(sub.endDate) - nowMs) / 86_400_000);
    const endingSoon =
      (sub.status === 'active' || sub.status === 'trialing' || sub.status === 'grace_period') &&
      daysUntilExpiration >= 0 &&
      daysUntilExpiration <= 30;
    const payments = (db.subscriptionPayments ?? [])
      .filter((p) => p.organizationId === org.id)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map((p) => ({
        ...p,
        recordedByName: this.sanitizeCommercialActorName(db, p.recordedById, p.recordedByName),
      }));
    const contracts = (db.subscriptionContracts ?? [])
      .filter((c) => c.organizationId === org.id)
      .sort((a, b) => b.version - a.version)
      .map((c) => ({
        ...c,
        createdByName: this.sanitizeCommercialActorName(db, c.createdById, c.createdByName),
      }));
    const history = (db.subscriptionHistory ?? [])
      .filter((h) => h.organizationId === org.id)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map((h) => ({
        ...h,
        actorName: this.sanitizeCommercialActorName(db, h.actorId, h.actorName, h.actorRole),
      }));

    return {
      subscription: sub,
      organization: org,
      activeUserCount,
      totalUserCount: orgUsers.length,
      onlineEmployeeCount,
      pendingInvitationCount,
      occupiedSeats,
      remainingSeats,
      seatUtilizationPct,
      overLimit,
      approachingLimit,
      daysUntilExpiration,
      endingSoon,
      payments,
      contracts,
      history,
    };
  }

  getBusinessSubscription(actorId: string, requestedOrgId?: string): BusinessSubscriptionBundle {
    const nowMs = Date.now();
    this.syncSubscriptionsIfNeeded(nowMs);
    const db = this.store.read();
    const actor = db.users.find((u) => u.id === actorId);
    if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
    if (!isBusinessOwner(actor.role) && !isPlatformAdmin(actor.role) && actor.role !== 'school:admin') {
      this.failAuthz(
        actor.id,
        403,
        'BILLING_OWNER_ONLY',
        'Only the Business Owner or platform administrator can view billing and subscription details.'
      );
    }
    const orgId = this.resolveEffectiveOrgIdChecked(actor, requestedOrgId);
    const org = db.organizations.find((o) => o.id === orgId);
    if (!org) throw new ApiHttpError(404, 'ORG_NOT_FOUND', 'Organization not found.');

    const item = this.buildEnrichedOrgSubscription(db, org, nowMs);
    const entitlements = evaluateOrganizationEntitlements(db, org, nowMs);
    const planMatrix = getEffectivePlanMatrixList(db);
    const seatPurchases = (db.additionalSeatPurchases ?? [])
      .filter((p) => p.organizationId === org.id)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    const temporaryGrants = (db.temporaryEntitlementGrants ?? [])
      .filter((g) => g.organizationId === org.id)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    return {
      item,
      availablePlans: getEffectivePlanCatalog(db),
      monthlyPlanEstimateUsd: item.subscription.monthlyPriceUsd,
      entitlements,
      planMatrix,
      seatPurchases,
      temporaryGrants,
    };
  }

  async updateBusinessSubscription(
    actorId: string,
    patch: {
      targetOrgId?: string;
      planTier?: SubscriptionPlanTier;
      billingCycle?: SubscriptionBillingCycle;
      seatLimit?: number;
      autoRenew?: boolean;
      adminName?: string;
      contactEmail?: string;
      contactPhone?: string;
      reason?: string;
    }
  ): Promise<BusinessSubscriptionBundle> {
    let resolvedOrgId = '';
    await this.store.update((db) => {
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
      const rawPatch = patch as Record<string, unknown>;
      if (
        rawPatch.paymentStatus !== undefined ||
        rawPatch.status !== undefined ||
        rawPatch.amountPaidUsd !== undefined ||
        rawPatch.providerTransactionId !== undefined
      ) {
        this.failAuthz(
          actor.id,
          403,
          'PAYMENT_STATUS_CLIENT_FORBIDDEN',
          'Payment and subscription status cannot be asserted directly by the client; verified payment webhooks or platform governance are required.'
        );
      }
      if (!isBusinessOwner(actor.role) && !isPlatformAdmin(actor.role) && actor.role !== 'school:admin') {
        this.failAuthz(
          actor.id,
          403,
          'BILLING_OWNER_ONLY',
          'Only the Business Owner or platform administrator can update subscription settings.'
        );
      }
      const orgId = this.resolveEffectiveOrgIdChecked(actor, patch.targetOrgId);
      resolvedOrgId = orgId;
      const org = db.organizations.find((o) => o.id === orgId);
      if (!org) throw new ApiHttpError(404, 'ORG_NOT_FOUND', 'Organization not found.');
      const sub = (db.subscriptions ?? []).find((s) => s.organizationId === org.id);
      if (!sub) throw new ApiHttpError(404, 'SUBSCRIPTION_NOT_FOUND', 'Subscription record not found.');

      if (!isPlatformAdmin(actor.role)) {
        if (
          sub.status === 'suspended' ||
          org.subscriptionStatus === 'suspended' ||
          sub.status === 'cancelled' ||
          org.subscriptionStatus === 'cancelled'
        ) {
          throw new ApiHttpError(
            403,
            'ORG_SUSPENDED_PLATFORM_APPROVAL_REQUIRED',
            'Suspended or cancelled organizations require platform-owner approval before modifying billing.'
          );
        }
        if (sub.status === 'active' && (org.accessBlocked || sub.accessBlocked)) {
          throw new ApiHttpError(
            403,
            'ORG_ACCESS_BLOCKED',
            'Account access is restricted by platform governance.'
          );
        }
      }

      const now = new Date().toISOString();
      const prevPlan = sub.planName;
      const prevPrice = sub.monthlyPriceUsd;
      const prevSeats = sub.seatLimit;

      if (typeof patch.adminName === 'string' && patch.adminName.trim().length >= 2) {
        sub.adminName = patch.adminName.trim();
        org.adminName = sub.adminName;
      }
      if (typeof patch.contactEmail === 'string' && patch.contactEmail.includes('@')) {
        sub.contactEmail = patch.contactEmail.trim().toLowerCase();
        org.adminEmail = sub.contactEmail;
      }
      if (typeof patch.contactPhone === 'string' && patch.contactPhone.trim().length >= 4) {
        sub.contactPhone = patch.contactPhone.trim();
        org.contactPhone = sub.contactPhone;
      }
      if (typeof patch.autoRenew === 'boolean') {
        sub.autoRenew = patch.autoRenew;
        sub.manualRenewalRequired = !patch.autoRenew;
      }

      const nextTier: SubscriptionPlanTier = patch.planTier ?? sub.planTier;
      const nextOfficial = normalizeOfficialPlan(nextTier);
      const curOfficial = normalizeOfficialPlan(sub.planTier);
      const nextPlanDef = getEffectivePlanMatrixMap(db)[nextOfficial];
      const nextCycle: SubscriptionBillingCycle =
        patch.billingCycle === 'monthly' ||
        patch.billingCycle === 'quarterly' ||
        patch.billingCycle === 'annual'
          ? patch.billingCycle
          : sub.billingCycle;

      const requestedSeats =
        typeof patch.seatLimit === 'number' && Number.isFinite(patch.seatLimit)
          ? Math.max(1, Math.min(25_000, Math.round(patch.seatLimit)))
          : patch.planTier !== undefined && nextOfficial !== curOfficial
          ? Math.min(Math.max(sub.seatLimit, nextPlanDef.includedSeats), nextPlanDef.allowsAdditionalSeats ? 25_000 : nextPlanDef.includedSeats)
          : sub.seatLimit;

      const nowMs = Date.now();
      const occupiedSeats = this.countOccupiedSeats(db, org.id, nowMs);
      const isTierDowngrade = PLAN_RANK[nextOfficial] < PLAN_RANK[curOfficial];
      const shouldScheduleDowngrade =
        isTierDowngrade &&
        !isPlatformAdmin(actor.role) &&
        !sub.isTrial &&
        sub.status === 'active' &&
        Date.parse(sub.endDate) > nowMs &&
        rawPatch.applyImmediately !== true;

      if (!isPlatformAdmin(actor.role)) {
        assertSeatLimitWithinPlanInDb(db, nextTier, requestedSeats, org, nowMs);
        if (!shouldScheduleDowngrade && requestedSeats < occupiedSeats) {
          throw new ApiHttpError(
            409,
            'SEATS_IN_USE',
            `Cannot reduce seats to ${requestedSeats} because ${occupiedSeats} employee seats or active invitations are currently in use.`
          );
        }
      }

      if (patch.planTier !== undefined || patch.seatLimit !== undefined || patch.billingCycle !== undefined) {
        if (shouldScheduleDowngrade) {
          const targetSeats = Math.min(
            Math.max(occupiedSeats, requestedSeats),
            nextPlanDef.includedSeats
          );
          if (requestedSeats < occupiedSeats) {
            throw new ApiHttpError(
              409,
              'SEATS_IN_USE',
              `Cannot schedule downgrade to ${requestedSeats} seats while ${occupiedSeats} employee seats are occupied. Deactivate unused seats first.`
            );
          }
          sub.scheduledPlanChange = {
            targetPlanTier: nextOfficial,
            targetBillingCycle: nextCycle,
            targetSeatLimit: targetSeats,
            effectiveAt: sub.endDate,
            requestedById: actor.id,
            requestedByName: actor.displayName,
            requestedAt: now,
            reason: patch.reason?.trim() || `Scheduled downgrade to ${nextPlanDef.name} at billing cycle end.`,
          };
          sub.updatedAt = now;
          appendSubscriptionHistory(db, {
            subscriptionId: sub.id,
            organizationId: org.id,
            organizationName: org.name,
            action: 'plan_changed',
            actorId: actor.id,
            actorName: actor.displayName,
            actorRole: actor.role,
            reason: `Scheduled downgrade to ${nextPlanDef.name} (${targetSeats} seats) effective ${sub.endDate.slice(0, 10)}.`,
            previousValues: { planName: prevPlan, seatLimit: prevSeats },
            newValues: { scheduledPlanTier: nextOfficial, targetSeatLimit: targetSeats, effectiveAt: sub.endDate },
            createdAt: now,
          });
          appendAudit(
            db,
            actor,
            'BUSINESS_SUBSCRIPTION_UPDATE',
            `Scheduled downgrade to ${nextPlanDef.name} (${targetSeats} seats) effective ${sub.endDate.slice(0, 10)}`,
            org.id,
            sub.id
          );
          return;
        }

        const priced = computeCanonicalPlanPricing(nextTier, requestedSeats, nextCycle, db);
        sub.planTier = nextTier;
        sub.planName = sub.isTrial ? `${priced.planName} (Trial)` : priced.planName;
        sub.seatLimit = priced.seatLimit;
        sub.includedSeats = priced.includedSeats;
        sub.additionalPurchasedSeats = priced.allowsAdditionalSeats ? priced.extraSeats : 0;
        sub.billingCycle = nextCycle;
        sub.monthlyPriceUsd = sub.isTrial ? 0 : priced.monthlyPriceUsd;
        sub.contractPriceUsd = sub.isTrial ? 0 : priced.contractTotalUsd;
        if (PLAN_RANK[nextOfficial] >= PLAN_RANK[curOfficial]) {
          sub.scheduledPlanChange = undefined;
        }

        org.subscriptionPlan = sub.planName;
        org.seatLimit = sub.seatLimit;
        org.monthlyPriceEstimate = sub.monthlyPriceUsd;

        const activeCtr = (db.subscriptionContracts ?? []).find(
          (c) => c.organizationId === org.id && (c.status === 'active' || c.status === 'extended')
        );
        if (activeCtr) {
          activeCtr.planName = sub.planName;
          activeCtr.billingCycle = sub.billingCycle;
          activeCtr.priceMonthlyUsd = sub.monthlyPriceUsd;
          activeCtr.contractTotalUsd = sub.contractPriceUsd;
          activeCtr.seatLimit = sub.seatLimit;
        }
      }
      sub.updatedAt = now;

      appendSubscriptionHistory(db, {
        subscriptionId: sub.id,
        organizationId: org.id,
        organizationName: org.name,
        action: prevPlan !== sub.planName || prevSeats !== sub.seatLimit ? 'plan_changed' : 'price_changed',
        actorId: actor.id,
        actorName: actor.displayName,
        actorRole: actor.role,
        reason:
          patch.reason?.trim() ||
          `Updated business plan settings (${sub.planName}, ${sub.seatLimit} seats, ${sub.billingCycle}, $${sub.monthlyPriceUsd}/mo).`,
        previousValues: { planName: prevPlan, monthlyPriceUsd: prevPrice, seatLimit: prevSeats },
        newValues: { planName: sub.planName, monthlyPriceUsd: sub.monthlyPriceUsd, seatLimit: sub.seatLimit },
        createdAt: now,
      });

      appendAudit(
        db,
        actor,
        'BUSINESS_SUBSCRIPTION_UPDATE',
        `Updated plan (${sub.planName}, ${sub.seatLimit} seats, $${sub.monthlyPriceUsd}/mo)`,
        org.id,
        sub.id
      );
    });

    return this.getBusinessSubscription(actorId, resolvedOrgId);
  }

  async performBusinessSubscriptionAction(
    actorId: string,
    payload: {
      action: 'suspend' | 'reactivate' | 'enable_auto_renew' | 'disable_auto_renew' | 'cancel';
      reason?: string;
      targetOrgId?: string;
    }
  ): Promise<BusinessSubscriptionBundle> {
    const cleanReason = (payload.reason ?? '').trim();
    if ((payload.action === 'suspend' || payload.action === 'cancel') && cleanReason.length < 3) {
      throw new ApiHttpError(
        400,
        'REASON_REQUIRED',
        'Please provide a brief reason (at least 3 characters) before changing subscription status.'
      );
    }

    let resolvedOrgId = '';
    await this.store.update((db) => {
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
      if (!isBusinessOwner(actor.role) && !isPlatformAdmin(actor.role) && actor.role !== 'school:admin') {
        this.failAuthz(
          actor.id,
          403,
          'BILLING_OWNER_ONLY',
          'Only the Business Owner or platform administrator can control subscription status.'
        );
      }
      const orgId = this.resolveEffectiveOrgIdChecked(actor, payload.targetOrgId);
      resolvedOrgId = orgId;
      const org = db.organizations.find((o) => o.id === orgId);
      const sub = (db.subscriptions ?? []).find((s) => s.organizationId === orgId);
      if (!org || !sub) {
        throw new ApiHttpError(404, 'SUBSCRIPTION_NOT_FOUND', 'Subscription record not found.');
      }

      if (!isPlatformAdmin(actor.role)) {
        if (
          sub.status === 'suspended' ||
          org.subscriptionStatus === 'suspended' ||
          sub.status === 'cancelled' ||
          org.subscriptionStatus === 'cancelled'
        ) {
          throw new ApiHttpError(
            403,
            'ORG_SUSPENDED_PLATFORM_APPROVAL_REQUIRED',
            'Suspended or cancelled organizations cannot reactivate themselves without platform-owner approval.'
          );
        }
        if (sub.status === 'active' && (org.accessBlocked || sub.accessBlocked)) {
          throw new ApiHttpError(
            403,
            'ORG_ACCESS_BLOCKED',
            'Account access is locked by platform governance.'
          );
        }
      }

      const now = new Date().toISOString();
      const nowMs = Date.now();
      const prevStatus = sub.status;
      let historyAction: SubscriptionHistoryAction = 'reactivated';
      let reason = cleanReason;

      switch (payload.action) {
        case 'suspend':
          sub.status = 'suspended';
          sub.accessBlocked = true;
          sub.suspensionReason = cleanReason;
          org.subscriptionStatus = 'suspended';
          org.accessBlocked = true;
          revokeOrgSessionsInDb(db, org.id, 'org_suspended');
          historyAction = 'suspended';
          break;
        case 'reactivate':
          if (!isPlatformAdmin(actor.role)) {
            throw new ApiHttpError(
              403,
              'ORG_SUSPENDED_PLATFORM_APPROVAL_REQUIRED',
              'Subscription reactivation requires platform-owner approval or a verified paid renewal.'
            );
          }
          sub.status = 'active';
          sub.accessBlocked = false;
          sub.suspensionReason = undefined;
          sub.cancellationReason = undefined;
          sub.scheduledCancellationDate = undefined;
          if (Date.parse(sub.endDate) <= nowMs) {
            sub.endDate = addBillingCycleIso(nowMs, sub.billingCycle);
            sub.nextBillingDate = sub.endDate;
          }
          org.subscriptionStatus = 'active';
          org.accessBlocked = false;
          historyAction = 'reactivated';
          reason = reason || 'Subscription reactivated by platform administrator.';
          break;
        case 'enable_auto_renew':
          sub.autoRenew = true;
          sub.manualRenewalRequired = false;
          sub.scheduledCancellationDate = undefined;
          historyAction = 'auto_renew_enabled';
          reason = reason || 'Automatic renewal enabled.';
          break;
        case 'disable_auto_renew':
          sub.autoRenew = false;
          sub.manualRenewalRequired = true;
          historyAction = 'auto_renew_disabled';
          reason = reason || 'Automatic renewal disabled.';
          break;
        case 'cancel':
          sub.status = 'cancelled';
          sub.autoRenew = false;
          sub.accessBlocked = true;
          sub.cancellationReason = cleanReason;
          org.subscriptionStatus = 'cancelled';
          org.accessBlocked = true;
          revokeOrgSessionsInDb(db, org.id, 'org_cancelled');
          for (const c of db.subscriptionContracts ?? []) {
            if (c.organizationId === org.id && c.status === 'active') c.status = 'cancelled';
          }
          historyAction = 'cancelled';
          break;
      }

      sub.updatedAt = now;
      appendSubscriptionHistory(db, {
        subscriptionId: sub.id,
        organizationId: org.id,
        organizationName: org.name,
        action: historyAction,
        actorId: actor.id,
        actorName: actor.displayName,
        actorRole: actor.role,
        reason,
        previousValues: { status: prevStatus },
        newValues: { status: sub.status, autoRenew: sub.autoRenew },
        createdAt: now,
      });

      appendAudit(
        db,
        actor,
        `BUSINESS_SUBSCRIPTION_${historyAction.toUpperCase()}`,
        `${org.name}: ${reason}`,
        org.id,
        sub.id
      );
    });

    return this.getBusinessSubscription(actorId, resolvedOrgId);
  }

  async renewBusinessSubscriptionSelfService(
    actorId: string,
    input: {
      planTier?: SubscriptionPlanTier;
      billingCycle?: SubscriptionBillingCycle;
      seatLimit?: number;
      paymentMethod?: 'card' | 'wire_transfer' | 'invoice_net30';
      autoRenew?: boolean;
      targetOrgId?: string;
    }
  ): Promise<BusinessSubscriptionBundle> {
    let resolvedOrgId = '';
    await this.store.update((db) => {
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
      const rawInput = input as Record<string, unknown>;
      if (
        rawInput.paymentStatus !== undefined ||
        rawInput.status !== undefined ||
        rawInput.amountPaidUsd !== undefined ||
        rawInput.providerTransactionId !== undefined
      ) {
        this.failAuthz(
          actor.id,
          403,
          'PAYMENT_STATUS_CLIENT_FORBIDDEN',
          'Payment settlement status cannot be supplied by the client.'
        );
      }
      if (!isBusinessOwner(actor.role) && !isPlatformAdmin(actor.role) && actor.role !== 'school:admin') {
        this.failAuthz(
          actor.id,
          403,
          'BILLING_OWNER_ONLY',
          'Only the Business Owner or platform administrator can renew subscriptions.'
        );
      }
      if (!isPlatformAdmin(actor.role) && isPaymentGatewayStrictMode()) {
        throw new ApiHttpError(
          402,
          'PAYMENT_GATEWAY_VERIFICATION_REQUIRED',
          'Live subscription renewals must be confirmed through a cryptographically verified payment gateway webhook.'
        );
      }
      const orgId = this.resolveEffectiveOrgIdChecked(actor, input.targetOrgId);
      resolvedOrgId = orgId;
      const org = db.organizations.find((o) => o.id === orgId);
      const sub = (db.subscriptions ?? []).find((s) => s.organizationId === orgId);
      if (!org || !sub) {
        throw new ApiHttpError(404, 'SUBSCRIPTION_NOT_FOUND', 'Subscription record not found.');
      }

      if (!isPlatformAdmin(actor.role)) {
        if (
          sub.status === 'suspended' ||
          org.subscriptionStatus === 'suspended' ||
          sub.status === 'cancelled' ||
          org.subscriptionStatus === 'cancelled' ||
          (sub.status === 'active' && (org.accessBlocked || sub.accessBlocked))
        ) {
          throw new ApiHttpError(
            403,
            'ORG_SUSPENDED_PLATFORM_APPROVAL_REQUIRED',
            'Suspended, cancelled, or platform-blocked organizations cannot reactivate themselves without platform-owner approval.'
          );
        }
      }

      const nowMs = Date.now();
      const now = new Date(nowMs).toISOString();
      const prevEnd = sub.endDate;
      const scheduled = !input.planTier ? sub.scheduledPlanChange : undefined;
      const cycle: SubscriptionBillingCycle =
        input.billingCycle === 'monthly' ||
        input.billingCycle === 'quarterly' ||
        input.billingCycle === 'annual'
          ? input.billingCycle
          : scheduled?.targetBillingCycle ?? sub.billingCycle;
      const nextTier: SubscriptionPlanTier = input.planTier ?? scheduled?.targetPlanTier ?? sub.planTier;
      const nextPlanDef = getEffectivePlanMatrixMap(db)[normalizeOfficialPlan(nextTier)];
      const nextSeats =
        typeof input.seatLimit === 'number' && Number.isFinite(input.seatLimit)
          ? Math.max(1, Math.min(25_000, Math.round(input.seatLimit)))
          : scheduled?.targetSeatLimit ?? Math.min(sub.seatLimit, nextPlanDef.allowsAdditionalSeats ? 25_000 : nextPlanDef.includedSeats);

      if (!isPlatformAdmin(actor.role)) {
        assertSeatLimitWithinPlanInDb(db, nextTier, nextSeats, org, nowMs);
        const occupiedSeats = this.countOccupiedSeats(db, org.id, nowMs);
        if (nextSeats < occupiedSeats) {
          throw new ApiHttpError(
            409,
            'SEATS_IN_USE',
            `Cannot renew with ${nextSeats} seats because ${occupiedSeats} employee seats are currently occupied.`
          );
        }
      }

      const priced = computeCanonicalPlanPricing(nextTier, nextSeats, cycle, db);
      const discountedMonthly = priced.monthlyPriceUsd;
      const contractTotalUsd = priced.contractTotalUsd;

      const baseStartMs = Math.max(nowMs, Date.parse(sub.endDate) || nowMs);
      const isAlreadyExpiredOrStopped =
        sub.isTrial ||
        sub.status === 'trialing' ||
        sub.status === 'expired' ||
        sub.status === 'suspended' ||
        sub.status === 'cancelled' ||
        Date.parse(sub.endDate) <= nowMs;
      const startIso = isAlreadyExpiredOrStopped ? now : sub.startDate;
      const endIso = addBillingCycleIso(isAlreadyExpiredOrStopped ? nowMs : baseStartMs, cycle);

      sub.planTier = nextTier;
      sub.planName = priced.planName;
      sub.billingCycle = cycle;
      sub.seatLimit = priced.seatLimit;
      sub.includedSeats = priced.includedSeats;
      sub.additionalPurchasedSeats = priced.allowsAdditionalSeats ? priced.extraSeats : 0;
      sub.scheduledPlanChange = undefined;
      sub.monthlyPriceUsd = discountedMonthly;
      sub.contractPriceUsd = contractTotalUsd;
      sub.startDate = startIso;
      sub.endDate = endIso;
      sub.nextBillingDate = endIso;
      sub.status = 'active';
      sub.isTrial = false;
      sub.blockWhenUnpaid = true;
      sub.gracePeriodDays = sub.gracePeriodDays || 7;
      sub.accessBlocked = false;
      sub.paymentStatus = 'paid';
      sub.outstandingBalanceUsd = 0;
      sub.lastPaymentDate = now;
      sub.suspensionReason = undefined;
      sub.cancellationReason = undefined;
      sub.scheduledCancellationDate = undefined;
      sub.gracePeriodEndsAt = undefined;
      sub.notifiedThresholdsDays = [];
      sub.autoRenew = input.autoRenew ?? true;
      sub.manualRenewalRequired = !sub.autoRenew;
      sub.updatedAt = now;

      org.subscriptionPlan = sub.planName;
      org.seatLimit = sub.seatLimit;
      org.monthlyPriceEstimate = sub.monthlyPriceUsd;
      org.subscriptionStatus = 'active';
      org.accessBlocked = false;

      if (priced.allowsAdditionalSeats && priced.extraSeats > 0) {
        if (!Array.isArray(db.additionalSeatPurchases)) db.additionalSeatPurchases = [];
        const recordedExtra = (db.additionalSeatPurchases ?? [])
          .filter((p) => p.organizationId === org.id && p.paymentStatus === 'paid' && Boolean(p.activatedAt))
          .reduce((sum, p) => sum + Math.max(0, p.seatDelta), 0);
        if (priced.extraSeats > recordedExtra) {
          const delta = priced.extraSeats - recordedExtra;
          db.additionalSeatPurchases.unshift({
            id: generateId('seat'),
            organizationId: org.id,
            subscriptionId: sub.id,
            seatDelta: delta,
            unitPriceUsd: priced.perExtraSeatUsd,
            totalAmountUsd: delta * priced.perExtraSeatUsd,
            billingCycle: cycle,
            paymentStatus: 'paid',
            provider: 'manual',
            activatedAt: now,
            authorizedById: actor.id,
            authorizedByName: actor.displayName,
            reason: 'Included in Enterprise subscription renewal',
            createdAt: now,
          });
        }
      }

      let maxVersion = 0;
      for (const ctr of db.subscriptionContracts ?? []) {
        if (ctr.organizationId === org.id) {
          maxVersion = Math.max(maxVersion, ctr.version);
          if (ctr.status === 'active' || ctr.status === 'extended') ctr.status = 'superseded';
        }
      }
      if (!Array.isArray(db.subscriptionContracts)) db.subscriptionContracts = [];
      db.subscriptionContracts.unshift({
        id: generateId('ctr'),
        subscriptionId: sub.id,
        organizationId: org.id,
        version: maxVersion + 1,
        planName: sub.planName,
        billingCycle: sub.billingCycle,
        priceMonthlyUsd: sub.monthlyPriceUsd,
        contractTotalUsd,
        seatLimit: sub.seatLimit,
        startDate: startIso,
        endDate: endIso,
        autoRenew: sub.autoRenew,
        manualRenewalRequired: sub.manualRenewalRequired,
        gracePeriodDays: sub.gracePeriodDays,
        status: 'active',
        termsSummary: `Self-service ${sub.billingCycle} renewal (${sub.planName}, ${sub.seatLimit} seats).`,
        createdById: actor.id,
        createdByName: actor.displayName,
        createdAt: now,
      });

      if (!Array.isArray(db.subscriptionPayments)) db.subscriptionPayments = [];
      db.subscriptionPayments.unshift({
        id: generateId('pay'),
        subscriptionId: sub.id,
        organizationId: org.id,
        amountUsd: contractTotalUsd,
        currency: 'USD',
        status: 'paid',
        billingPeriodStart: startIso,
        billingPeriodEnd: endIso,
        dueDate: now,
        paidAt: now,
        method: input.paymentMethod ?? 'card',
        invoiceNumber: `INV-${now.slice(0, 4)}-${Math.floor(1000 + Math.random() * 9000)}`,
        notes: `Self-service subscription renewal (${sub.planName}).`,
        recordedById: actor.id,
        recordedByName: actor.displayName,
        createdAt: now,
      });

      appendSubscriptionHistory(db, {
        subscriptionId: sub.id,
        organizationId: org.id,
        organizationName: org.name,
        action: 'renewed',
        actorId: actor.id,
        actorName: actor.displayName,
        actorRole: actor.role,
        reason: `Business subscription renewed (${sub.planName}, ${sub.seatLimit} seats) through ${endIso.slice(0, 10)}.`,
        previousValues: { endDate: prevEnd.slice(0, 10) },
        newValues: { status: 'active', planName: sub.planName, endDate: endIso.slice(0, 10) },
        createdAt: now,
      });

      appendAudit(
        db,
        actor,
        'BUSINESS_SUBSCRIPTION_RENEWED',
        `Renewed ${org.name} (${sub.planName}, ${sub.seatLimit} seats) through ${endIso.slice(0, 10)}`,
        org.id,
        sub.id
      );
    });

    return this.getBusinessSubscription(actorId, resolvedOrgId);
  }

  // === SCHOOL TIMETABLE, CLASS MANAGEMENT & GPS GEOFENCING ===

  getSchoolTimetables(actorId: string, targetOrgId?: string) {
    const db = this.store.read();
    const actor = db.users.find((u) => u.id === actorId);
    if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
    this.assertNotPlatformOwnerOnCustomerOps(actor, 'customer schedules and timetables', targetOrgId);
    const orgId = getEffectiveOrgId(actor, targetOrgId);
    const org = db.organizations.find((o) => o.id === orgId);
    if (!org || org.domain !== 'school') {
      throw new ApiHttpError(400, 'SCHOOL_ORG_REQUIRED', 'Timetables are only available for school organizations.');
    }
    const all = (db.timetables ?? []).filter((t) => t.organizationId === org.id);
    return {
      organizationId: org.id,
      timezone: org.timezone,
      timetables: all,
      classes: db.structures.filter((s) => s.organizationId === org.id),
      geofence: org.geofenceConfig ?? createDefaultSchoolGeofenceConfig(org.name),
    };
  }

  async upsertSchoolClassTimetable(
    actorId: string,
    input: {
      timetableId?: string;
      classStructureId?: string;
      className?: string;
      gradeLabel?: string;
      sectionLabel?: string;
      name?: string;
      active?: boolean;
      academicTerm?: string;
      slots?: unknown;
      temporaryOverrides?: unknown;
      targetOrgId?: string;
    }
  ) {
    await this.store.update((db) => {
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
      if (!isFullOrgAdmin(actor.role) && !isBranchAdmin(actor.role)) {
        throw new ApiHttpError(
          403,
          'TIMETABLE_ADMIN_ONLY',
          'Only school administrators can edit or configure class timetables.'
        );
      }
      const orgId = getEffectiveOrgId(actor, input.targetOrgId);
      const org = db.organizations.find((o) => o.id === orgId);
      if (!org || org.domain !== 'school') {
        throw new ApiHttpError(400, 'SCHOOL_ORG_REQUIRED', 'Timetables apply to school organizations only.');
      }

      if (!Array.isArray(db.timetables)) db.timetables = [];

      const existingTimetable = input.timetableId
        ? db.timetables.find((t) => t.id === input.timetableId && t.organizationId === org.id)
        : undefined;
      if (input.timetableId && !existingTimetable) {
        throw new ApiHttpError(404, 'TIMETABLE_NOT_FOUND', 'Timetable not found.');
      }

      const targetClassId = input.classStructureId ?? existingTimetable?.classStructureId;
      let classStruct = targetClassId
        ? db.structures.find((s) => s.id === targetClassId && s.organizationId === org.id)
        : undefined;

      if (!classStruct) {
        const cleanClassName = (input.className ?? '').trim();
        if (cleanClassName.length < 2) {
          throw new ApiHttpError(400, 'INVALID_CLASS_NAME', 'Class name is required when creating a new class.');
        }
        const newStructId = generateId('cls');
        classStruct = {
          id: newStructId,
          organizationId: org.id,
          domain: 'school',
          structureType: 'classroom',
          name: cleanClassName,
          gradeLabel: input.gradeLabel?.trim() || undefined,
          sectionLabel: input.sectionLabel?.trim() || undefined,
          active: true,
          participantCount: 0,
          weeklyAggregateMinutes: 0,
          goalParticipationRate: 0,
          healthyBreakRate: 0,
          createdAt: new Date().toISOString(),
        };
        db.structures.push(classStruct);
      } else {
        if (input.className && input.className.trim().length >= 2) {
          classStruct.name = input.className.trim();
        }
        if (input.gradeLabel !== undefined) {
          classStruct.gradeLabel = input.gradeLabel.trim() || undefined;
        }
        if (input.sectionLabel !== undefined) {
          classStruct.sectionLabel = input.sectionLabel.trim() || undefined;
        }
      }

      const nowIso = new Date().toISOString();
      const nextSlots =
        input.slots !== undefined
          ? sanitizeTimetableSlots(input.slots)
          : existingTimetable?.slots ?? [];
      const nextOverrides =
        input.temporaryOverrides !== undefined
          ? sanitizeTimetableOverrides(input.temporaryOverrides)
          : existingTimetable?.temporaryOverrides ?? [];

      if (existingTimetable) {
        if (input.name && input.name.trim().length >= 2) {
          existingTimetable.name = input.name.trim();
        }
        if (typeof input.active === 'boolean') {
          existingTimetable.active = input.active;
        }
        if (input.academicTerm !== undefined) {
          existingTimetable.academicTerm = input.academicTerm.trim() || undefined;
        }
        existingTimetable.classStructureId = classStruct.id;
        existingTimetable.className = classStruct.name;
        existingTimetable.gradeLabel = classStruct.gradeLabel ?? '';
        existingTimetable.sectionLabel = classStruct.sectionLabel ?? '';
        existingTimetable.slots = nextSlots;
        existingTimetable.temporaryOverrides = nextOverrides;
        existingTimetable.updatedById = actor.id;
        existingTimetable.updatedByName = actor.displayName;
        existingTimetable.updatedAt = nowIso;

        appendAudit(
          db,
          actor,
          'TIMETABLE_UPDATED',
          `Updated timetable "${existingTimetable.name}" (${classStruct.name}, ${nextSlots.length} periods, active=${existingTimetable.active})`,
          org.id,
          existingTimetable.id
        );
      } else {
        // Deactivate prior active timetable for this class if new timetable is active
        const activateNew = typeof input.active === 'boolean' ? input.active : true;
        if (activateNew) {
          for (const tb of db.timetables) {
            if (tb.organizationId === org.id && tb.classStructureId === classStruct.id) {
              tb.active = false;
            }
          }
        }
        const created: ClassTimetableRecord = {
          id: generateId('tb'),
          organizationId: org.id,
          classStructureId: classStruct.id,
          className: classStruct.name,
          gradeLabel: classStruct.gradeLabel ?? '',
          sectionLabel: classStruct.sectionLabel ?? '',
          name: input.name?.trim() || `${classStruct.name} Timetable`,
          active: activateNew,
          academicTerm: input.academicTerm?.trim() || '2026-2027',
          slots: nextSlots,
          temporaryOverrides: nextOverrides,
          updatedById: actor.id,
          updatedByName: actor.displayName,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        db.timetables.unshift(created);
        appendAudit(
          db,
          actor,
          'TIMETABLE_CREATED',
          `Created timetable "${created.name}" for ${classStruct.name}`,
          org.id,
          created.id
        );
      }
    });

    return this.getWorkspaceForUser(actorId, input.targetOrgId);
  }

  async copySchoolTimetable(
    actorId: string,
    input: {
      sourceTimetableId: string;
      targetClassStructureId?: string;
      targetClassName?: string;
      targetGradeLabel?: string;
      targetSectionLabel?: string;
      newTimetableName?: string;
      includeOverrides?: boolean;
      targetOrgId?: string;
    }
  ) {
    await this.store.update((db) => {
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
      if (!isFullOrgAdmin(actor.role) && !isBranchAdmin(actor.role)) {
        throw new ApiHttpError(
          403,
          'TIMETABLE_ADMIN_ONLY',
          'Only school administrators can copy class timetables.'
        );
      }
      const orgId = getEffectiveOrgId(actor, input.targetOrgId);
      const org = db.organizations.find((o) => o.id === orgId);
      if (!org || org.domain !== 'school') {
        throw new ApiHttpError(400, 'SCHOOL_ORG_REQUIRED', 'School organization required.');
      }
      const source = (db.timetables ?? []).find(
        (t) => t.id === input.sourceTimetableId && t.organizationId === org.id
      );
      if (!source) {
        throw new ApiHttpError(404, 'TIMETABLE_NOT_FOUND', 'Source timetable not found.');
      }

      let targetClass = input.targetClassStructureId
        ? db.structures.find(
            (s) => s.id === input.targetClassStructureId && s.organizationId === org.id
          )
        : undefined;

      if (!targetClass) {
        const cleanName = (input.targetClassName ?? '').trim();
        if (cleanName.length < 2) {
          throw new ApiHttpError(
            400,
            'INVALID_CLASS_NAME',
            'Select a destination class or enter a valid new class name.'
          );
        }
        targetClass = {
          id: generateId('cls'),
          organizationId: org.id,
          domain: 'school',
          structureType: 'classroom',
          name: cleanName,
          gradeLabel: input.targetGradeLabel?.trim() || undefined,
          sectionLabel: input.targetSectionLabel?.trim() || undefined,
          active: true,
          participantCount: 0,
          weeklyAggregateMinutes: 0,
          goalParticipationRate: 0,
          healthyBreakRate: 0,
          createdAt: new Date().toISOString(),
        };
        db.structures.push(targetClass);
      }

      if (!Array.isArray(db.timetables)) db.timetables = [];
      for (const tb of db.timetables) {
        if (tb.organizationId === org.id && tb.classStructureId === targetClass.id) {
          tb.active = false;
        }
      }

      const nowIso = new Date().toISOString();
      const copiedSlots: TimetableSlotRecord[] = source.slots.map((slot) => ({
        ...slot,
        id: generateId('slot'),
      }));
      const copiedOverrides: TimetableOverrideRecord[] = input.includeOverrides
        ? (source.temporaryOverrides ?? []).map((ovr) => ({
            ...ovr,
            id: generateId('ovr'),
            slots: ovr.slots.map((s) => ({ ...s, id: generateId('slot') })),
          }))
        : [];

      const created: ClassTimetableRecord = {
        id: generateId('tb'),
        organizationId: org.id,
        classStructureId: targetClass.id,
        className: targetClass.name,
        gradeLabel: targetClass.gradeLabel ?? '',
        sectionLabel: targetClass.sectionLabel ?? '',
        name: input.newTimetableName?.trim() || `${targetClass.name} Timetable`,
        active: true,
        academicTerm: source.academicTerm,
        slots: copiedSlots,
        temporaryOverrides: copiedOverrides,
        updatedById: actor.id,
        updatedByName: actor.displayName,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.timetables.unshift(created);
      appendAudit(
        db,
        actor,
        'TIMETABLE_COPIED',
        `Copied timetable from ${source.className} to ${targetClass.name}`,
        org.id,
        created.id
      );
    });

    return this.getWorkspaceForUser(actorId, input.targetOrgId);
  }

  async assignStudentToClass(
    actorId: string,
    studentId: string,
    classStructureId: string,
    targetOrgId?: string
  ) {
    await this.store.update((db) => {
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
      if (!isStaffOrAdmin(actor.role)) {
        throw new ApiHttpError(
          403,
          'CLASS_ASSIGN_DENIED',
          'Students cannot alter class or timetable assignments.'
        );
      }

      const orgId = getEffectiveOrgId(actor, targetOrgId);
      const org = db.organizations.find((o) => o.id === orgId);
      if (!org || org.domain !== 'school') {
        throw new ApiHttpError(400, 'SCHOOL_ORG_REQUIRED', 'School organization required.');
      }

      const student = db.users.find(
        (u) => u.id === studentId && u.organizationId === org.id && u.role === 'school:student'
      );
      if (!student) {
        throw new ApiHttpError(404, 'USER_NOT_FOUND', 'Student account not found in this school.');
      }

      const cls = db.structures.find(
        (s) => s.id === classStructureId && s.organizationId === org.id
      );
      if (!cls) {
        throw new ApiHttpError(404, 'STRUCTURE_NOT_FOUND', 'Target classroom not found.');
      }

      const prevStructId = student.structureId;
      student.structureId = cls.id;

      // Update participant counts cleanly
      for (const s of db.structures) {
        if (s.organizationId === org.id) {
          s.participantCount = db.users.filter(
            (u) => u.organizationId === org.id && u.structureId === s.id
          ).length;
        }
      }

      appendAudit(
        db,
        actor,
        'STUDENT_CLASS_ASSIGNED',
        `Assigned ${student.displayName} to ${cls.name}${prevStructId ? ` (from ${prevStructId})` : ''}`,
        org.id,
        student.id
      );
      pushNotification(
        db,
        student.id,
        org.id,
        'Class Timetable Updated',
        `You have been assigned to ${cls.name}. Your active school timetable updated automatically.`,
        'system'
      );
    });

    return this.getWorkspaceForUser(actorId, targetOrgId);
  }

  async updateSchoolGeofence(
    actorId: string,
    patch: Partial<SchoolGeofenceConfig>,
    targetOrgId?: string
  ) {
    await this.store.update((db) => {
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
      if (!isFullOrgAdmin(actor.role) && !isBranchAdmin(actor.role)) {
        throw new ApiHttpError(
          403,
          'GEOFENCE_ADMIN_ONLY',
          'Only school administrators can modify campus GPS boundaries.'
        );
      }

      const orgId = getEffectiveOrgId(actor, targetOrgId);
      const org = db.organizations.find((o) => o.id === orgId);
      if (!org || org.domain !== 'school') {
        throw new ApiHttpError(400, 'SCHOOL_ORG_REQUIRED', 'GPS geofence settings apply only to school campuses.');
      }

      const current = org.geofenceConfig ?? createDefaultSchoolGeofenceConfig(org.name);
      const beforeSnapshot = {
        enabled: current.enabled,
        campusName: current.campusName,
        addressText: current.addressText ?? '',
        latitude: current.latitude,
        longitude: current.longitude,
        radiusMeters: current.radiusMeters,
        accuracyToleranceMeters: current.accuracyToleranceMeters,
        staleLocationTimeoutSeconds: current.staleLocationTimeoutSeconds,
      };

      if (typeof patch.enabled === 'boolean') current.enabled = patch.enabled;
      if (typeof patch.enforceLessonSchedule === 'boolean') {
        current.enforceLessonSchedule = patch.enforceLessonSchedule;
      }
      if (typeof patch.requireTeacherAuthorization === 'boolean') {
        current.requireTeacherAuthorization = patch.requireTeacherAuthorization;
      }
      if (typeof patch.campusName === 'string' && patch.campusName.trim().length >= 2) {
        current.campusName = patch.campusName.trim();
      }
      if (typeof patch.addressText === 'string') {
        current.addressText = patch.addressText.trim().slice(0, 240);
      }
      if (typeof patch.latitude === 'number') {
        if (!Number.isFinite(patch.latitude) || patch.latitude < -90 || patch.latitude > 90) {
          throw new ApiHttpError(400, 'INVALID_COORDINATES', 'Latitude must be between -90 and 90.');
        }
        current.latitude = Number(patch.latitude.toFixed(6));
      }
      if (typeof patch.longitude === 'number') {
        if (!Number.isFinite(patch.longitude) || patch.longitude < -180 || patch.longitude > 180) {
          throw new ApiHttpError(400, 'INVALID_COORDINATES', 'Longitude must be between -180 and 180.');
        }
        current.longitude = Number(patch.longitude.toFixed(6));
      }
      if (typeof patch.radiusMeters === 'number') {
        if (!Number.isFinite(patch.radiusMeters) || patch.radiusMeters < 15 || patch.radiusMeters > 5000) {
          throw new ApiHttpError(400, 'INVALID_RADIUS', 'Geofence radius must be between 15 and 5,000 meters.');
        }
        current.radiusMeters = Math.round(patch.radiusMeters);
      }
      if (typeof patch.accuracyToleranceMeters === 'number') {
        current.accuracyToleranceMeters = Math.max(0, Math.min(150, Math.round(patch.accuracyToleranceMeters)));
      }
      if (typeof patch.staleLocationTimeoutSeconds === 'number') {
        current.staleLocationTimeoutSeconds = Math.max(
          30,
          Math.min(1800, Math.round(patch.staleLocationTimeoutSeconds))
        );
      }
      if (typeof patch.retentionHours === 'number') {
        current.retentionHours = Math.max(1, Math.min(168, Math.round(patch.retentionHours)));
      }
      if (typeof patch.parentalConsentRequired === 'boolean') {
        current.parentalConsentRequired = patch.parentalConsentRequired;
      }
      if (typeof patch.consentNoticeText === 'string') {
        current.consentNoticeText = patch.consentNoticeText.trim();
      }
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      current.updatedAt = nowIso;
      current.updatedBy = actor.displayName;
      org.geofenceConfig = current;

      // Immediately apply updated GPS rules to active/paused student sessions in this school
      const centerChanged =
        beforeSnapshot.latitude !== current.latitude || beforeSnapshot.longitude !== current.longitude;
      const effectiveRadius = current.radiusMeters + current.accuracyToleranceMeters;

      for (const member of db.users) {
        if (member.organizationId === org.id && member.role === 'school:student') {
          if (centerChanged) {
            member.lastGpsVerification = undefined;
          } else if (
            current.enabled &&
            member.lastGpsVerification &&
            typeof member.lastGpsVerification.distanceMeters === 'number'
          ) {
            const accBuf = Math.min(
              member.lastGpsVerification.accuracyMeters ?? 0,
              current.accuracyToleranceMeters
            );
            member.lastGpsVerification.status =
              member.lastGpsVerification.distanceMeters <= current.radiusMeters + accBuf
                ? 'inside'
                : 'outside';
          }
        }
      }

      for (const s of db.focusSessions) {
        if (
          s.organizationId !== org.id ||
          (s.sessionMode ?? 'focus') !== 'focus' ||
          (s.status !== 'active' && s.status !== 'paused')
        ) {
          continue;
        }
        const sessionUser = db.users.find((u) => u.id === s.userId);
        if (!sessionUser || sessionUser.role !== 'school:student') continue;

        if (!current.enabled) {
          s.gpsStatus = 'not_required';
          continue;
        }

        if (
          !centerChanged &&
          typeof s.lastDistanceMeters === 'number' &&
          s.lastDistanceMeters > effectiveRadius
        ) {
          if (s.status === 'active' && s.lastResumedAt) {
            s.elapsedFocusedSeconds = computeElapsedSnapshot(s, nowMs);
          }
          s.status = 'cancelled';
          s.endedAt = nowIso;
          s.lastResumedAt = undefined;
          s.coinsAwarded = 0;
          s.gpsStatus = 'disconnected_left_radius';
          s.geofenceDisconnectReason = 'GPS_OUTSIDE_RADIUS';
          logSchoolGpsEvent(db, {
            organizationId: org.id,
            userId: sessionUser.id,
            userName: sessionUser.displayName,
            classStructureId: sessionUser.structureId,
            sessionId: s.id,
            liveLessonId: s.liveLessonId,
            eventType: 'left_radius_disconnected',
            reason: `School boundary updated to ${current.radiusMeters}m; student location (${s.lastDistanceMeters}m) is outside the new radius.`,
            distanceMeters: s.lastDistanceMeters,
            approvedRadiusMeters: current.radiusMeters,
          });
          pushNotification(
            db,
            sessionUser.id,
            org.id,
            'Study Session Disconnected',
            'Your school updated its GPS boundary and your current location is outside the new campus radius.',
            'system'
          );
          continue;
        }

        if (centerChanged || !beforeSnapshot.enabled || s.gpsStatus === 'not_required') {
          if (s.status === 'active' && s.lastResumedAt) {
            s.elapsedFocusedSeconds = computeElapsedSnapshot(s, nowMs);
            s.status = 'paused';
            s.lastResumedAt = undefined;
          }
          s.gpsStatus = 'paused_unverified';
          s.gpsVerifiedAtStart = false;
          s.lastGpsVerifiedAt = undefined;
        }
      }

      const prevParts = [
        `enabled=${beforeSnapshot.enabled}`,
        `center=(${beforeSnapshot.latitude}, ${beforeSnapshot.longitude})`,
        `radius=${beforeSnapshot.radiusMeters}m`,
        `campus="${beforeSnapshot.campusName}"`,
        ...(beforeSnapshot.addressText ? [`address="${beforeSnapshot.addressText}"`] : []),
      ].join(', ');
      const nextParts = [
        `enabled=${current.enabled}`,
        `center=(${current.latitude}, ${current.longitude})`,
        `radius=${current.radiusMeters}m`,
        `campus="${current.campusName}"`,
        ...(current.addressText ? [`address="${current.addressText}"`] : []),
      ].join(', ');

      appendAudit(
        db,
        actor,
        'GEOFENCE_UPDATED',
        `Updated GPS Settings for ${org.name} — Previous: [${prevParts}] -> New: [${nextParts}]`,
        org.id,
        org.id
      );
    });

    return this.getWorkspaceForUser(actorId, targetOrgId);
  }

  async verifyStudentGps(
    userId: string,
    input: {
      latitude?: number;
      longitude?: number;
      accuracyMeters?: number;
      permissionStatus?: 'granted' | 'denied' | 'unavailable';
      parentalConsentConfirmed?: boolean;
    }
  ) {
    const verification = await this.store.update((db) => {
      const user = db.users.find((u) => u.id === userId);
      if (!user) throw new ApiHttpError(404, 'USER_NOT_FOUND', 'User not found.');
      const org = db.organizations.find((o) => o.id === user.organizationId);
      if (!org || org.domain !== 'school') {
        throw new ApiHttpError(400, 'SCHOOL_ORG_REQUIRED', 'School GPS verification only applies to school members.');
      }

      const geofence = org.geofenceConfig ?? createDefaultSchoolGeofenceConfig(org.name);
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      pruneExpiredGpsSnapshots(db, org, nowMs);

      if (input.parentalConsentConfirmed === true) {
        user.parentalConsentConfirmed = true;
      }

      const assignedClass = user.structureId
        ? db.structures.find((s) => s.id === user.structureId && s.organizationId === org.id)
        : undefined;

      if (input.permissionStatus === 'denied') {
        user.lastGpsVerification = { status: 'permission_denied', checkedAt: nowIso };
        logSchoolGpsEvent(db, {
          organizationId: org.id,
          userId: user.id,
          userName: user.displayName,
          classStructureId: user.structureId,
          className: assignedClass?.name,
          eventType: 'permission_denied',
          reason: 'Browser/device location permission denied.',
          approvedRadiusMeters: geofence.radiusMeters,
        });
        return {
          verified: false,
          status: 'permission_denied' as const,
          approvedRadiusMeters: geofence.radiusMeters,
        };
      }

      if (input.permissionStatus === 'unavailable') {
        user.lastGpsVerification = { status: 'unavailable', checkedAt: nowIso };
        logSchoolGpsEvent(db, {
          organizationId: org.id,
          userId: user.id,
          userName: user.displayName,
          classStructureId: user.structureId,
          className: assignedClass?.name,
          eventType: 'gps_unavailable',
          reason: 'Device GPS signal unavailable.',
          approvedRadiusMeters: geofence.radiusMeters,
        });
        return {
          verified: false,
          status: 'unavailable' as const,
          approvedRadiusMeters: geofence.radiusMeters,
        };
      }

      if (
        typeof input.latitude !== 'number' ||
        typeof input.longitude !== 'number' ||
        !Number.isFinite(input.latitude) ||
        !Number.isFinite(input.longitude) ||
        Math.abs(input.latitude) > 90 ||
        Math.abs(input.longitude) > 180
      ) {
        throw new ApiHttpError(400, 'INVALID_COORDINATES', 'Valid latitude and longitude are required.');
      }

      const acc = Math.max(0, Math.round(input.accuracyMeters ?? 0));
      const { distanceMeters, offsetNorthMeters, offsetEastMeters } = calculateDistanceMeters(
        geofence.latitude,
        geofence.longitude,
        input.latitude,
        input.longitude
      );

      // Velocity / coordinate spoofing jump check against recent verification
      const prev = user.lastGpsVerification;
      if (
        prev &&
        typeof prev.offsetNorthMeters === 'number' &&
        typeof prev.offsetEastMeters === 'number'
      ) {
        const dtSec = Math.max(1, (nowMs - Date.parse(prev.checkedAt)) / 1000);
        if (dtSec <= 60) {
          const jumpMeters = Math.hypot(
            offsetNorthMeters - prev.offsetNorthMeters,
            offsetEastMeters - prev.offsetEastMeters
          );
          if (jumpMeters > 2500) {
            logSchoolGpsEvent(db, {
              organizationId: org.id,
              userId: user.id,
              userName: user.displayName,
              classStructureId: user.structureId,
              className: assignedClass?.name,
              eventType: 'suspicious_inconsistency',
              reason: `Anomalous coordinate jump (${Math.round(jumpMeters)}m in ${Math.round(dtSec)}s).`,
              distanceMeters,
              accuracyMeters: acc,
              approvedRadiusMeters: geofence.radiusMeters,
            });
            throw new ApiHttpError(
              403,
              'GPS_SUSPICIOUS_LOCATION',
              'Location update flagged as inconsistent. Please wait a moment and verify again.'
            );
          }
        }
      }

      const effectiveThreshold =
        geofence.radiusMeters + Math.min(acc, geofence.accuracyToleranceMeters);
      const isInside = distanceMeters <= effectiveThreshold;

      user.lastGpsVerification = {
        status: isInside ? 'inside' : 'outside',
        distanceMeters,
        accuracyMeters: acc,
        offsetNorthMeters,
        offsetEastMeters,
        checkedAt: nowIso,
      };

      logSchoolGpsEvent(db, {
        organizationId: org.id,
        userId: user.id,
        userName: user.displayName,
        classStructureId: user.structureId,
        className: assignedClass?.name,
        eventType: isInside ? 'verified_checkin' : 'unauthorized_attempt_outside_radius',
        reason: isInside
          ? `GPS verified inside ${geofence.campusName} (${distanceMeters}m <= ${geofence.radiusMeters}m).`
          : `Outside ${geofence.campusName} boundary (${distanceMeters}m > ${geofence.radiusMeters}m).`,
        distanceMeters,
        accuracyMeters: acc,
        approvedRadiusMeters: geofence.radiusMeters,
      });

      return {
        verified: isInside,
        status: isInside ? ('inside' as const) : ('outside' as const),
        distanceMeters,
        accuracyMeters: acc,
        approvedRadiusMeters: geofence.radiusMeters,
      };
    });

    return {
      verification,
      workspace: this.getWorkspaceForUser(userId),
    };
  }

  async heartbeatSessionGps(
    userId: string,
    sessionId: string,
    input: {
      latitude?: number;
      longitude?: number;
      accuracyMeters?: number;
      permissionStatus?: 'granted' | 'denied' | 'unavailable';
      confirmExit?: boolean;
    }
  ) {
    const outcome = await this.store.update((db) => {
      const user = db.users.find((u) => u.id === userId);
      const session = db.focusSessions.find((s) => s.id === sessionId);
      if (!user || !session) throw new ApiHttpError(404, 'SESSION_NOT_FOUND', 'Focus session not found.');
      if (session.userId !== userId) {
        throw new ApiHttpError(403, 'SELF_ONLY_ACCESS', 'Only the session owner can report session GPS.');
      }
      if (session.status !== 'active' && session.status !== 'paused') {
        return { action: 'already_terminal' as const, reasonCode: undefined, distanceMeters: session.lastDistanceMeters };
      }

      const org = db.organizations.find((o) => o.id === session.organizationId);
      if (!org || org.domain !== 'school' || user.role !== 'school:student' || (session.sessionMode ?? 'focus') !== 'focus') {
        return { action: 'ok' as const, reasonCode: undefined, distanceMeters: undefined };
      }

      const geofence = org.geofenceConfig ?? createDefaultSchoolGeofenceConfig(org.name);
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const assignedClass = user.structureId
        ? db.structures.find((s) => s.id === user.structureId && s.organizationId === org.id)
        : undefined;

      const terminateForGeofence = (
        reasonCode: string,
        interruptionReason: FocusInterruptionReason,
        gpsEventType: SchoolGpsEventType,
        gpsStatus: FocusSessionRecord['gpsStatus'],
        message: string,
        distanceMeters?: number,
        accuracyMeters?: number
      ) => {
        if (session.status === 'active' && session.lastResumedAt) {
          session.elapsedFocusedSeconds = computeElapsedSnapshot(session, nowMs);
        }
        session.status = 'cancelled';
        session.endedAt = nowIso;
        session.lastResumedAt = undefined;
        session.coinsAwarded = 0;
        session.gpsStatus = gpsStatus;
        session.geofenceDisconnectReason = reasonCode;
        session.lastDistanceMeters = distanceMeters;

        if (!Array.isArray(session.interruptions)) session.interruptions = [];
        session.interruptions.push({
          id: generateId('intr'),
          occurredAt: nowIso,
          durationSeconds: 0,
          reason: interruptionReason,
          sourcePlatform: 'web_pwa',
          withinGracePeriod: false,
          actionTaken: 'auto_closed',
        });

        db.focusEvents.push({
          id: generateId('evt'),
          sessionId: session.id,
          userId: user.id,
          organizationId: org.id,
          eventType: 'session_cancelled',
          occurredAt: nowIso,
          note: message,
        });

        logSchoolGpsEvent(db, {
          organizationId: org.id,
          userId: user.id,
          userName: user.displayName,
          classStructureId: user.structureId,
          className: assignedClass?.name,
          sessionId: session.id,
          liveLessonId: session.liveLessonId,
          eventType: gpsEventType,
          reason: message,
          distanceMeters,
          accuracyMeters,
          approvedRadiusMeters: geofence.radiusMeters,
        });

        pushNotification(
          db,
          user.id,
          org.id,
          'Study Session Disconnected',
          message,
          'system'
        );

        return { action: 'disconnected' as const, reasonCode, distanceMeters };
      };

      // Check timetable / teacher live status continuously too
      if (geofence.enforceLessonSchedule) {
        const assignedTimetable = user.structureId
          ? (db.timetables ?? []).find(
              (t) => t.organizationId === org.id && t.classStructureId === user.structureId && t.active
            )
          : undefined;
        const { dayOfWeek, dateKey, minutesOfDay } = getOrgLocalTimeParts(org.timezone, nowMs);
        const todaySlots = resolveEffectiveDaySlots(assignedTimetable, dayOfWeek, dateKey);
        const currentSlot = findSlotAtMinutes(todaySlots, minutesOfDay);
        if (!currentSlot || !currentSlot.pointsEligible) {
          return terminateForGeofence(
            'TIMETABLE_NO_LESSON',
            'lesson_ended',
            'unauthorized_attempt_outside_schedule',
            'disconnected_left_radius',
            'Scheduled lesson period ended; focus session closed automatically.'
          );
        }
      }

      if (geofence.requireTeacherAuthorization && session.liveLessonId) {
        const live = (db.liveLessonSessions ?? []).find((l) => l.id === session.liveLessonId);
        if (!live || live.status !== 'active') {
          return terminateForGeofence(
            'TEACHER_STOPPED_LESSON',
            'teacher_stopped_lesson',
            'teacher_stopped_lesson',
            'disconnected_permission',
            'Teacher ended the live lesson session.'
          );
        }
      }

      if (!geofence.enabled) {
        return { action: 'ok' as const, reasonCode: undefined, distanceMeters: session.lastDistanceMeters };
      }

      if (input.permissionStatus === 'denied') {
        user.lastGpsVerification = { status: 'permission_denied', checkedAt: nowIso };
        return terminateForGeofence(
          'GPS_PERMISSION_REQUIRED',
          'gps_permission_denied',
          'permission_denied',
          'disconnected_permission',
          'Location permission revoked; study session paused and disconnected with 0 points.'
        );
      }

      if (input.permissionStatus === 'unavailable') {
        user.lastGpsVerification = { status: 'unavailable', checkedAt: nowIso };
        session.gpsOutOfBoundsStrikes = (session.gpsOutOfBoundsStrikes ?? 0) + 1;
        if (session.gpsOutOfBoundsStrikes >= 2 || input.confirmExit) {
          return terminateForGeofence(
            'GPS_UNAVAILABLE',
            'gps_unavailable',
            'gps_unavailable',
            'disconnected_permission',
            'GPS unavailable continuously; focus session terminated safely.'
          );
        }
        if (session.status === 'active') {
          session.elapsedFocusedSeconds = computeElapsedSnapshot(session, nowMs);
          session.status = 'paused';
          session.lastResumedAt = undefined;
          session.gpsStatus = 'paused_unverified';
        }
        return { action: 'pending_recheck' as const, reasonCode: 'GPS_UNAVAILABLE', distanceMeters: undefined };
      }

      if (
        typeof input.latitude !== 'number' ||
        typeof input.longitude !== 'number' ||
        !Number.isFinite(input.latitude) ||
        !Number.isFinite(input.longitude) ||
        Math.abs(input.latitude) > 90 ||
        Math.abs(input.longitude) > 180
      ) {
        return { action: 'ok' as const, reasonCode: undefined, distanceMeters: session.lastDistanceMeters };
      }

      const acc = Math.max(0, Math.round(input.accuracyMeters ?? 0));
      const { distanceMeters, offsetNorthMeters, offsetEastMeters } = calculateDistanceMeters(
        geofence.latitude,
        geofence.longitude,
        input.latitude,
        input.longitude
      );

      // Velocity anomaly protection
      const prev = user.lastGpsVerification;
      if (
        prev &&
        typeof prev.offsetNorthMeters === 'number' &&
        typeof prev.offsetEastMeters === 'number'
      ) {
        const dtSec = Math.max(1, (nowMs - Date.parse(prev.checkedAt)) / 1000);
        if (dtSec <= 60) {
          const jumpMeters = Math.hypot(
            offsetNorthMeters - prev.offsetNorthMeters,
            offsetEastMeters - prev.offsetEastMeters
          );
          if (jumpMeters > 2500) {
            user.lastGpsVerification = {
              status: 'outside',
              distanceMeters,
              accuracyMeters: acc,
              offsetNorthMeters,
              offsetEastMeters,
              checkedAt: nowIso,
            };
            return terminateForGeofence(
              'GPS_SUSPICIOUS_LOCATION',
              'gps_suspicious_location',
              'suspicious_inconsistency',
              'disconnected_left_radius',
              `Anomalous GPS jump detected (${Math.round(jumpMeters)}m in ${Math.round(dtSec)}s). Session stopped.`,
              distanceMeters,
              acc
            );
          }
        }
      }

      const effectiveThreshold =
        geofence.radiusMeters + Math.min(acc, geofence.accuracyToleranceMeters);
      const isInside = distanceMeters <= effectiveThreshold;

      user.lastGpsVerification = {
        status: isInside ? 'inside' : 'outside',
        distanceMeters,
        accuracyMeters: acc,
        offsetNorthMeters,
        offsetEastMeters,
        checkedAt: nowIso,
      };

      if (isInside) {
        session.gpsOutOfBoundsStrikes = 0;
        session.gpsStatus = 'verified_inside';
        session.lastGpsVerifiedAt = nowIso;
        session.lastDistanceMeters = distanceMeters;
        return { action: 'ok' as const, reasonCode: undefined, distanceMeters };
      }

      // Outside boundary: confirm carefully vs. jitter before disconnecting unless confirmed/far outside
      session.gpsOutOfBoundsStrikes = (session.gpsOutOfBoundsStrikes ?? 0) + 1;
      const farOutside = distanceMeters > geofence.radiusMeters * 1.5 + geofence.accuracyToleranceMeters;
      if (input.confirmExit || farOutside || session.gpsOutOfBoundsStrikes >= 2) {
        return terminateForGeofence(
          'GPS_DISCONNECTED_EXIT',
          'gps_left_radius',
          'left_radius_disconnected',
          'disconnected_left_radius',
          `Student left approved school GPS radius (${distanceMeters}m > ${geofence.radiusMeters}m). Session stopped with 0 pending points.`,
          distanceMeters,
          acc
        );
      }

      // First minor drift check: freeze focus accumulation immediately until next confirmation ping
      if (session.status === 'active') {
        session.elapsedFocusedSeconds = computeElapsedSnapshot(session, nowMs);
        session.status = 'paused';
        session.lastResumedAt = undefined;
      }
      session.gpsStatus = 'paused_unverified';
      session.lastDistanceMeters = distanceMeters;
      return { action: 'pending_recheck' as const, reasonCode: 'GPS_OUTSIDE_RADIUS', distanceMeters };
    });

    return {
      heartbeat: outcome,
      workspace: this.getWorkspaceForUser(userId),
    };
  }

  async teacherStartLesson(
    actorId: string,
    input: {
      classStructureId: string;
      timetableId?: string;
      slotId?: string;
      subject?: string;
      presentStudentIds?: string[];
      targetOrgId?: string;
    }
  ) {
    const lesson = await this.store.update((db) => {
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
      if (!isStaffOrAdmin(actor.role)) {
        throw new ApiHttpError(403, 'TEACHER_OR_ADMIN_REQUIRED', 'Teacher or administrator access required.');
      }
      const orgId = getEffectiveOrgId(actor, input.targetOrgId);
      const org = db.organizations.find((o) => o.id === orgId);
      if (!org || org.domain !== 'school') {
        throw new ApiHttpError(400, 'SCHOOL_ORG_REQUIRED', 'School organization required.');
      }

      const cls = db.structures.find(
        (s) => s.id === input.classStructureId && s.organizationId === org.id
      );
      if (!cls) throw new ApiHttpError(404, 'STRUCTURE_NOT_FOUND', 'Classroom not found.');

      const timetable = input.timetableId
        ? (db.timetables ?? []).find((t) => t.id === input.timetableId && t.organizationId === org.id)
        : (db.timetables ?? []).find(
            (t) => t.organizationId === org.id && t.classStructureId === cls.id && t.active
          );

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const { dayOfWeek, dateKey, timeHHMM, minutesOfDay } = getOrgLocalTimeParts(org.timezone, nowMs);
      const todaySlots = resolveEffectiveDaySlots(timetable, dayOfWeek, dateKey);
      const matchedSlot = input.slotId
        ? todaySlots.find((s) => s.id === input.slotId)
        : findSlotAtMinutes(todaySlots, minutesOfDay);

      if (!Array.isArray(db.liveLessonSessions)) db.liveLessonSessions = [];

      // Close any existing active live lesson for this classroom first
      for (const existing of db.liveLessonSessions) {
        if (
          existing.organizationId === org.id &&
          existing.classStructureId === cls.id &&
          existing.status === 'active'
        ) {
          existing.status = 'ended';
          existing.endedAt = nowIso;
        }
      }

      const classStudents = db.users.filter(
        (u) =>
          u.organizationId === org.id &&
          u.role === 'school:student' &&
          u.structureId === cls.id &&
          u.status === 'active'
      );
      const presentSet = Array.isArray(input.presentStudentIds)
        ? new Set(input.presentStudentIds)
        : new Set(classStudents.map((s) => s.id));

      const attendance: LessonAttendanceEntry[] = classStudents.map((st) => ({
        studentId: st.id,
        studentName: st.displayName,
        status: presentSet.has(st.id) ? 'present' : 'absent',
        verifiedAt: nowIso,
        verifiedByName: actor.displayName,
      }));

      const created: LiveLessonSessionRecord = {
        id: generateId('les'),
        organizationId: org.id,
        classStructureId: cls.id,
        className: cls.name,
        timetableId: timetable?.id ?? '',
        slotId: matchedSlot?.id,
        subject: input.subject?.trim() || matchedSlot?.subject || `${cls.name} Live Lesson`,
        teacherUserId: actor.id,
        teacherName: actor.displayName,
        dateKey,
        scheduledStartTime: matchedSlot?.startTime ?? timeHHMM,
        scheduledEndTime: matchedSlot?.endTime ?? timeHHMM,
        status: 'active',
        startedAt: nowIso,
        attendance,
        suspiciousNotes: [],
      };
      db.liveLessonSessions.unshift(created);

      appendAudit(
        db,
        actor,
        'LIVE_LESSON_STARTED',
        `Started & authorized lesson "${created.subject}" for ${cls.name} (${attendance.filter((a) => a.status === 'present').length}/${attendance.length} present)`,
        org.id,
        created.id
      );

      return created;
    });

    return {
      liveLesson: lesson,
      workspace: this.getWorkspaceForUser(actorId, input.targetOrgId),
    };
  }

  async teacherVerifyAttendance(
    actorId: string,
    lessonId: string,
    updates: Array<{ studentId: string; status: 'present' | 'absent' | 'excused' }>,
    targetOrgId?: string
  ) {
    await this.store.update((db) => {
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
      if (!isStaffOrAdmin(actor.role)) {
        throw new ApiHttpError(403, 'TEACHER_OR_ADMIN_REQUIRED', 'Teacher or administrator access required.');
      }
      const orgId = getEffectiveOrgId(actor, targetOrgId);
      const lesson = (db.liveLessonSessions ?? []).find(
        (l) => l.id === lessonId && l.organizationId === orgId
      );
      if (!lesson) throw new ApiHttpError(404, 'LESSON_NOT_FOUND', 'Live lesson session not found.');

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();

      for (const upd of updates) {
        const st = db.users.find(
          (u) => u.id === upd.studentId && u.organizationId === orgId && u.role === 'school:student'
        );
        if (!st) continue;
        const entry = lesson.attendance.find((a) => a.studentId === upd.studentId);
        if (entry) {
          entry.status = upd.status;
          entry.verifiedAt = nowIso;
          entry.verifiedByName = actor.displayName;
        } else {
          lesson.attendance.push({
            studentId: st.id,
            studentName: st.displayName,
            status: upd.status,
            verifiedAt: nowIso,
            verifiedByName: actor.displayName,
          });
        }

        // If marked absent or excused while running an active session for this lesson, immediately stop it
        if (upd.status !== 'present') {
          for (const sess of db.focusSessions) {
            if (
              sess.userId === st.id &&
              sess.organizationId === orgId &&
              (sess.status === 'active' || sess.status === 'paused') &&
              (sess.liveLessonId === lesson.id || sess.structureId === lesson.classStructureId)
            ) {
              sess.elapsedFocusedSeconds = computeElapsedSnapshot(sess, nowMs);
              sess.status = 'cancelled';
              sess.endedAt = nowIso;
              sess.lastResumedAt = undefined;
              sess.coinsAwarded = 0;
              sess.gpsStatus = 'disconnected_permission';
              sess.geofenceDisconnectReason = 'ATTENDANCE_NOT_PRESENT';
              db.focusEvents.push({
                id: generateId('evt'),
                sessionId: sess.id,
                userId: st.id,
                organizationId: orgId,
                eventType: 'session_cancelled',
                occurredAt: nowIso,
                note: `Attendance marked ${upd.status} by ${actor.displayName}`,
              });
            }
          }
        }
      }

      appendAudit(
        db,
        actor,
        'ATTENDANCE_VERIFIED',
        `Updated attendance for ${lesson.className} (${lesson.subject})`,
        orgId,
        lesson.id
      );
    });

    return this.getWorkspaceForUser(actorId, targetOrgId);
  }

  async teacherStopLesson(
    actorId: string,
    lessonId: string,
    status: 'ended' | 'cancelled' = 'ended',
    reason?: string,
    targetOrgId?: string
  ) {
    await this.store.update((db) => {
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
      if (!isStaffOrAdmin(actor.role)) {
        throw new ApiHttpError(403, 'TEACHER_OR_ADMIN_REQUIRED', 'Teacher or administrator access required.');
      }
      const orgId = getEffectiveOrgId(actor, targetOrgId);
      const lesson = (db.liveLessonSessions ?? []).find(
        (l) => l.id === lessonId && l.organizationId === orgId
      );
      if (!lesson) throw new ApiHttpError(404, 'LESSON_NOT_FOUND', 'Live lesson session not found.');

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      lesson.status = status;
      lesson.endedAt = nowIso;

      let disconnectedCount = 0;
      for (const sess of db.focusSessions) {
        if (
          sess.organizationId === orgId &&
          (sess.status === 'active' || sess.status === 'paused') &&
          (sess.liveLessonId === lesson.id || sess.structureId === lesson.classStructureId)
        ) {
          sess.elapsedFocusedSeconds = computeElapsedSnapshot(sess, nowMs);
          sess.status = 'cancelled';
          sess.endedAt = nowIso;
          sess.lastResumedAt = undefined;
          sess.coinsAwarded = 0;
          sess.gpsStatus = 'disconnected_permission';
          sess.geofenceDisconnectReason = 'TEACHER_STOPPED_LESSON';
          disconnectedCount += 1;

          const student = db.users.find((u) => u.id === sess.userId);
          logSchoolGpsEvent(db, {
            organizationId: orgId,
            userId: sess.userId,
            userName: student?.displayName ?? sess.userId,
            classStructureId: lesson.classStructureId,
            className: lesson.className,
            sessionId: sess.id,
            liveLessonId: lesson.id,
            eventType: 'teacher_stopped_lesson',
            reason: reason?.trim() || `Lesson ${status} by ${actor.displayName}`,
          });
          db.focusEvents.push({
            id: generateId('evt'),
            sessionId: sess.id,
            userId: sess.userId,
            organizationId: orgId,
            eventType: 'session_cancelled',
            occurredAt: nowIso,
            note: reason?.trim() || `Teacher ${status} live lesson (${lesson.subject})`,
          });
        }
      }

      appendAudit(
        db,
        actor,
        'LIVE_LESSON_STOPPED',
        `${status === 'cancelled' ? 'Cancelled' : 'Ended'} lesson "${lesson.subject}" (${lesson.className}); halted ${disconnectedCount} active sessions`,
        orgId,
        lesson.id
      );
    });

    return this.getWorkspaceForUser(actorId, targetOrgId);
  }

  async teacherReportSuspiciousActivity(
    actorId: string,
    input: {
      classStructureId?: string;
      lessonId?: string;
      studentId?: string;
      reason: string;
      targetOrgId?: string;
    }
  ) {
    const cleanReason = (input.reason ?? '').trim();
    if (cleanReason.length < 4) {
      throw new ApiHttpError(400, 'REASON_REQUIRED', 'Please provide details about the suspicious activity.');
    }

    await this.store.update((db) => {
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
      if (!isStaffOrAdmin(actor.role)) {
        throw new ApiHttpError(403, 'TEACHER_OR_ADMIN_REQUIRED', 'Teacher or administrator access required.');
      }
      const orgId = getEffectiveOrgId(actor, input.targetOrgId);
      const student = input.studentId
        ? db.users.find((u) => u.id === input.studentId && u.organizationId === orgId)
        : undefined;
      const cls = input.classStructureId
        ? db.structures.find((s) => s.id === input.classStructureId && s.organizationId === orgId)
        : student?.structureId
        ? db.structures.find((s) => s.id === student.structureId && s.organizationId === orgId)
        : undefined;

      const nowIso = new Date().toISOString();
      if (input.lessonId) {
        const lesson = (db.liveLessonSessions ?? []).find(
          (l) => l.id === input.lessonId && l.organizationId === orgId
        );
        if (lesson) {
          lesson.suspiciousNotes.unshift({
            id: generateId('susp'),
            studentId: student?.id,
            studentName: student?.displayName,
            reason: cleanReason,
            createdAt: nowIso,
            createdByName: actor.displayName,
          });
        }
      }

      logSchoolGpsEvent(db, {
        organizationId: orgId,
        userId: student?.id ?? actor.id,
        userName: student?.displayName ?? actor.displayName,
        classStructureId: cls?.id,
        className: cls?.name,
        liveLessonId: input.lessonId,
        eventType: 'teacher_suspicious_report',
        reason: `[${actor.displayName}] ${cleanReason}`,
      });

      appendAudit(
        db,
        actor,
        'TEACHER_SUSPICIOUS_REPORT',
        `Reported suspicious activity${student ? ` (${student.displayName})` : ''}: ${cleanReason}`,
        orgId,
        student?.id ?? input.lessonId
      );
    });

    return this.getWorkspaceForUser(actorId, input.targetOrgId);
  }

  getSchoolMonitoringDashboard(
    actorId: string,
    filters: { period?: 'daily' | 'weekly'; classId?: string } = {},
    targetOrgId?: string
  ): SchoolMonitoringReportBundle {
    const db = this.store.read();
    const actor = db.users.find((u) => u.id === actorId);
    if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
    this.assertNotPlatformOwnerOnCustomerOps(actor, 'employee/student GPS monitoring and attendance', targetOrgId);
    if (!isStaffOrAdmin(actor.role)) {
      throw new ApiHttpError(403, 'STAFF_REQUIRED', 'Staff or school administrator access required.');
    }

    const orgId = getEffectiveOrgId(actor, targetOrgId);
    const org = db.organizations.find((o) => o.id === orgId);
    if (!org || org.domain !== 'school') {
      throw new ApiHttpError(400, 'SCHOOL_ORG_REQUIRED', 'Monitoring dashboard is available for school campuses.');
    }

    const geofence = org.geofenceConfig ?? createDefaultSchoolGeofenceConfig(org.name);
    const nowMs = Date.now();
    const { dateKey } = getOrgLocalTimeParts(org.timezone, nowMs);
    const period: 'daily' | 'weekly' = filters.period === 'weekly' ? 'weekly' : 'daily';
    const windowMs = period === 'weekly' ? 7 * 86_400_000 : 86_400_000;
    const cutoffMs = nowMs - windowMs;

    const authorizedIds = isFullOrgAdmin(actor.role)
      ? db.structures.filter((s) => s.organizationId === org.id).map((s) => s.id)
      : getAuthorizedStructureIds(db, actor, org.id);

    const allowedClassFilter =
      filters.classId && authorizedIds.includes(filters.classId) ? filters.classId : undefined;

    const students = db.users.filter(
      (u) =>
        u.organizationId === org.id &&
        u.role === 'school:student' &&
        (!u.structureId || authorizedIds.includes(u.structureId)) &&
        (!allowedClassFilter || u.structureId === allowedClassFilter)
    );
    const studentById = new Map(students.map((s) => [s.id, s]));
    const classById = new Map(
      db.structures.filter((s) => s.organizationId === org.id).map((s) => [s.id, s])
    );

    const orgSessions = db.focusSessions.filter(
      (s) =>
        s.organizationId === org.id &&
        (s.sessionMode ?? 'focus') === 'focus' &&
        studentById.has(s.userId)
    );

    const activeSessions = orgSessions
      .filter((s) => s.status === 'active' || s.status === 'paused')
      .map((s) => {
        const st = studentById.get(s.userId)!;
        const cls = s.structureId ? classById.get(s.structureId) : undefined;
        return {
          sessionId: s.id,
          studentId: st.id,
          studentName: st.displayName,
          classId: cls?.id,
          className: cls?.name,
          lessonSubject: s.lessonSubject,
          gpsStatus: s.gpsStatus ?? 'not_required',
          distanceMeters: s.lastDistanceMeters,
          elapsedMinutes: Math.round(computeElapsedSnapshot(s, nowMs) / 60),
          startedAt: s.startedAt,
          lastGpsVerifiedAt: s.lastGpsVerifiedAt,
        };
      });

    const retentionMs = Math.max(1, geofence.retentionHours ?? 24) * 3_600_000;
    const verifiedLocations = students
      .filter(
        (st) =>
          st.lastGpsVerification &&
          nowMs - Date.parse(st.lastGpsVerification.checkedAt) <= retentionMs
      )
      .map((st) => {
        const v = st.lastGpsVerification!;
        const cls = st.structureId ? classById.get(st.structureId) : undefined;
        return {
          studentId: st.id,
          studentName: st.displayName,
          classId: cls?.id,
          className: cls?.name,
          status: v.status,
          distanceMeters: v.distanceMeters,
          accuracyMeters: v.accuracyMeters,
          checkedAt: v.checkedAt,
          offsetNorthMeters: v.offsetNorthMeters,
          offsetEastMeters: v.offsetEastMeters,
        };
      });

    const gpsEvents = (db.schoolGpsEvents ?? [])
      .filter(
        (ev) =>
          ev.organizationId === org.id &&
          Date.parse(ev.occurredAt) >= cutoffMs &&
          (!ev.classStructureId || authorizedIds.includes(ev.classStructureId)) &&
          (!allowedClassFilter || ev.classStructureId === allowedClassFilter)
      )
      .slice(0, 100);

    const periodSessions = orgSessions.filter((s) => Date.parse(s.startedAt) >= cutoffMs);
    const completedPeriodSessions = periodSessions.filter((s) => s.status === 'completed');

    const leftRadiusEvents = gpsEvents.filter(
      (ev) => ev.eventType === 'left_radius_disconnected'
    );
    const unauthorizedEvents = gpsEvents.filter((ev) =>
      ev.eventType.startsWith('unauthorized_attempt_')
    );
    const gpsFailureEvents = gpsEvents.filter(
      (ev) =>
        ev.eventType === 'permission_denied' ||
        ev.eventType === 'gps_unavailable' ||
        ev.eventType === 'suspicious_inconsistency'
    );

    const liveLessons = (db.liveLessonSessions ?? []).filter(
      (l) =>
        l.organizationId === org.id &&
        Date.parse(l.startedAt) >= cutoffMs &&
        authorizedIds.includes(l.classStructureId) &&
        (!allowedClassFilter || l.classStructureId === allowedClassFilter)
    );

    const attendanceRecords = liveLessons.map((l) => ({
      lessonId: l.id,
      dateKey: l.dateKey,
      className: l.className,
      subject: l.subject,
      teacherName: l.teacherName,
      status: l.status,
      presentCount: l.attendance.filter((a) => a.status === 'present').length,
      totalStudents: l.attendance.length,
      attendance: l.attendance,
    }));

    const targetClasses = db.structures.filter(
      (s) =>
        s.organizationId === org.id &&
        s.structureType === 'classroom' &&
        authorizedIds.includes(s.id) &&
        (!allowedClassFilter || s.id === allowedClassFilter)
    );

    const classStats = targetClasses.map((cls) => {
      const clsStudents = students.filter((st) => st.structureId === cls.id);
      const clsStudentIds = new Set(clsStudents.map((st) => st.id));
      const clsCompleted = completedPeriodSessions.filter(
        (s) => s.structureId === cls.id || clsStudentIds.has(s.userId)
      );
      const clsEvents = gpsEvents.filter(
        (ev) => ev.classStructureId === cls.id || clsStudentIds.has(ev.userId)
      );
      return {
        classId: cls.id,
        className: cls.name,
        gradeLabel: cls.gradeLabel ?? '',
        studentCount: clsStudents.length,
        verifiedMinutes: Math.round(
          clsCompleted.reduce((sum, s) => sum + s.elapsedFocusedSeconds / 60, 0)
        ),
        pointsAwarded: clsCompleted.reduce((sum, s) => sum + s.coinsAwarded, 0),
        disconnectedCount: clsEvents.filter((e) => e.eventType === 'left_radius_disconnected').length,
        unauthorizedCount: clsEvents.filter((e) =>
          e.eventType.startsWith('unauthorized_attempt_')
        ).length,
      };
    });

    return {
      period,
      schoolDateKey: dateKey,
      geofence,
      kpis: {
        activeSessionsCount: activeSessions.length,
        verifiedInsideCount: verifiedLocations.filter((v) => v.status === 'inside').length,
        leftRadiusStudentsCount: verifiedLocations.filter((v) => v.status === 'outside').length,
        autoDisconnectedCount: leftRadiusEvents.length,
        unauthorizedAttemptsCount: unauthorizedEvents.length,
        gpsFailuresCount: gpsFailureEvents.length,
        totalVerifiedMinutes: Math.round(
          completedPeriodSessions.reduce((sum, s) => sum + s.elapsedFocusedSeconds / 60, 0)
        ),
        totalPointsAwarded: completedPeriodSessions.reduce((sum, s) => sum + s.coinsAwarded, 0),
        attendanceVerifiedCount: liveLessons.reduce(
          (sum, l) => sum + l.attendance.filter((a) => a.status === 'present').length,
          0
        ),
      },
      activeSessions,
      verifiedLocations,
      classStats,
      attendanceRecords,
      gpsEvents,
    };
  }

  // === PLATFORM CONTROL CENTER & ROOT SUPER ADMIN GOVERNANCE ===

  async verifySuperAdminStepUp(actorId: string, sid: string, password: string) {
    if (!password) {
      throw new ApiHttpError(400, 'PASSWORD_REQUIRED', 'Administrator password is required for verification.');
    }
    const snap = this.store.read();
    const snapActor = snap.users.find((u) => u.id === actorId);
    if (!snapActor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
    if (!isPlatformAdmin(snapActor.role)) {
      this.failAuthz(actorId, 403, 'PLATFORM_ADMIN_REQUIRED', 'Super Admin access required.');
    }
    if (!snapActor.passwordHash || !verifyPassword(password, snapActor.passwordHash)) {
      this.recordSecurityDenial(
        actorId,
        'PLATFORM_STEP_UP_FAILED',
        'Failed Super Admin step-up password verification attempt',
        actorId
      );
      throw new ApiHttpError(401, 'STEP_UP_INVALID_PASSWORD', 'Incorrect administrator password.');
    }

    const verifiedUntil = new Date(Date.now() + STEP_UP_TTL_MS).toISOString();
    await this.store.update((db) => {
      this.ensureSecurityCollections(db);
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) return;
      const session = db.sessions!.find((s) => s.id === sid && s.userId === actor.id && !s.revokedAt);
      if (session) {
        session.stepUpVerifiedUntil = verifiedUntil;
      }
      appendAudit(
        db,
        actor,
        'PLATFORM_STEP_UP_VERIFIED',
        `Super Admin step-up password verified until ${verifiedUntil}`,
        actor.organizationId,
        actor.id,
        { resourceType: 'security' }
      );
    });

    return {
      verified: true,
      stepUpVerifiedUntil: verifiedUntil,
    };
  }

  getPlatformControlOverview(actorId: string) {
    const nowMs = Date.now();
    this.syncSubscriptionsIfNeeded(nowMs);
    const db = this.store.read();
    const actor = db.users.find((u) => u.id === actorId);
    if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
    if (actor.status === 'suspended') {
      throw new ApiHttpError(403, 'ACCOUNT_SUSPENDED', 'Account suspended.');
    }
    if (!isPlatformAdmin(actor.role)) {
      this.failAuthz(
        actor.id,
        403,
        'PLATFORM_ADMIN_REQUIRED',
        'Platform Control Center is restricted to authorized Root Platform Owners.'
      );
    }

    const superAdmins = db.users
      .filter((u) => u.role === 'platform:platform_admin')
      .sort((a, b) => Number(Boolean(b.isRootSuperAdmin)) - Number(Boolean(a.isRootSuperAdmin)))
      .map(sanitizeUser);

    const pendingSuperAdminInvites = (db.invitations ?? [])
      .filter((inv) => inv.role === 'platform:platform_admin')
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map((inv) => this.sanitizeInvitationSummary(db, inv));

    // Strictly commercial organization view — NEVER expose employee directories, operational stats, or GPS/focus metrics
    const customerOrgs = db.organizations.filter(
      (o) =>
        o.id !== actor.organizationId &&
        (o.domain as string) !== 'platform' &&
        o.id !== 'org-platform-root'
    );
    const customerOrgIds = new Set(customerOrgs.map((o) => o.id));
    const organizations = customerOrgs.map((org) => {
      const orgUsers = db.users.filter(
        (u) => u.organizationId === org.id && u.role !== 'platform:platform_admin'
      );
      const sub = (db.subscriptions ?? []).find((s) => s.organizationId === org.id) ?? null;
      const activeEmployeeCount = this.countActiveOrgSeats(db, org.id);
      const onlineEmployeeCount = this.countOnlineOrgUsers(db, org.id, nowMs);
      const pendingInvitationCount = this.countPendingOrgInvitations(db, org.id, nowMs);
      const occupiedSeats = activeEmployeeCount + pendingInvitationCount;
      const seatLimit = Math.max(1, sub?.seatLimit ?? org.seatLimit ?? 1);
      const remainingSeats = Math.max(0, seatLimit - occupiedSeats);
      const seatUtilizationPct = Math.round((activeEmployeeCount / seatLimit) * 1000) / 10;
      const committedUtilizationPct = Math.round((occupiedSeats / seatLimit) * 1000) / 10;
      const overLimit = activeEmployeeCount > seatLimit || occupiedSeats > seatLimit;
      const approachingLimit = !overLimit && occupiedSeats / seatLimit >= 0.85;

      const contracts = (db.subscriptionContracts ?? [])
        .filter((c) => c.organizationId === org.id)
        .sort((a, b) => b.version - a.version)
        .map((c) => ({
          ...c,
          createdByName: this.sanitizeCommercialActorName(db, c.createdById, c.createdByName),
        }));
      const orgPayments = (db.subscriptionPayments ?? [])
        .filter((p) => p.organizationId === org.id)
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
        .map((p) => ({
          ...p,
          recordedByName: this.sanitizeCommercialActorName(db, p.recordedById, p.recordedByName),
        }));
      const recentBillingHistory = (db.subscriptionHistory ?? [])
        .filter((h) => h.organizationId === org.id)
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
        .slice(0, 12)
        .map((h) => ({
          ...h,
          actorName: this.sanitizeCommercialActorName(db, h.actorId, h.actorName, h.actorRole),
        }));

      const activeContract = contracts.find((c) => c.status === 'active') ?? contracts[0];
      const totalPaidUsd = Math.round(
        orgPayments
          .filter((p) => p.status === 'paid')
          .reduce((sum, p) => sum + Math.max(0, p.amountUsd || 0), 0)
      );
      const paidInvoicesCount = orgPayments.filter((p) => p.status === 'paid').length;
      const failedPaymentsCount = orgPayments.filter((p) => p.status === 'failed').length;
      const effectiveStatus = sub?.status ?? org.subscriptionStatus;
      const commercialSummary: PlatformOrganizationCommercialSummary = {
        planName: sub?.planName ?? org.subscriptionPlan,
        planTier: sub?.planTier ?? 'growth',
        billingCycle: sub?.billingCycle ?? activeContract?.billingCycle ?? 'monthly',
        subscriptionStatus: effectiveStatus,
        paymentStatus: sub?.paymentStatus ?? 'pending',
        isTrial: Boolean(sub?.isTrial || effectiveStatus === 'trialing'),
        monthlyPriceUsd: sub?.monthlyPriceUsd ?? org.monthlyPriceEstimate ?? 0,
        contractPriceUsd:
          sub?.contractPriceUsd ??
          activeContract?.contractTotalUsd ??
          sub?.monthlyPriceUsd ??
          org.monthlyPriceEstimate ??
          0,
        outstandingBalanceUsd: Math.max(0, sub?.outstandingBalanceUsd ?? 0),
        totalPaidUsd,
        paidInvoicesCount,
        failedPaymentsCount,
        startDate: sub?.startDate ?? activeContract?.startDate,
        endDate: sub?.endDate ?? activeContract?.endDate,
        lastPaymentDate: sub?.lastPaymentDate,
        nextBillingDate: sub?.nextBillingDate,
        autoRenew: sub?.autoRenew ?? activeContract?.autoRenew ?? true,
        manualRenewalRequired:
          sub?.manualRenewalRequired ?? activeContract?.manualRenewalRequired ?? false,
        gracePeriodDays: sub?.gracePeriodDays ?? activeContract?.gracePeriodDays ?? 7,
        termsSummary: activeContract?.termsSummary,
        negotiatedCustomTerms: sub?.notes,
      };

      // Only commercial Business Owner contacts (NEVER regular employees or team managers)
      const ownersAndAdmins = orgUsers
        .filter((u) => u.role === 'work:owner' || u.role === 'school:admin')
        .map(sanitizeUser);
      return {
        organization: org,
        subscription: sub,
        totalUsers: orgUsers.length,
        activeUsers: activeEmployeeCount,
        activeEmployeeCount,
        onlineEmployeeCount,
        pendingInvitationCount,
        occupiedSeats,
        seatLimit,
        remainingSeats,
        seatUtilizationPct,
        committedUtilizationPct,
        overLimit,
        approachingLimit,
        commercialSummary,
        contracts,
        recentPayments: orgPayments.slice(0, 10),
        recentBillingHistory,
        ownersAndAdmins,
      };
    });

    const platformAuditLogs = this.redactAuditEntriesForPlatformOwner(
      db,
      db.auditLogs
        .filter(
          (a) =>
            a.action.startsWith('PLATFORM_') ||
            a.action.startsWith('SECURITY_') ||
            a.action.startsWith('BUSINESS_') ||
            a.action.startsWith('SUBSCRIPTION_')
        )
        .slice(0, 200)
    );
    const recentSecurityEvents = this.redactAuditEntriesForPlatformOwner(
      db,
      db.auditLogs
        .filter((a) => a.action.startsWith('SECURITY_') || a.action === 'PLATFORM_STEP_UP_FAILED')
        .slice(0, 100)
    );

    const businessOnboardingInvites = (db.businessOnboardingInvites ?? [])
      .slice()
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map((inv) => this.sanitizeBusinessOnboardingInvite(db, inv, nowMs));

    const subMetrics = this.computeSubscriptionAnalytics(db, 'monthly', nowMs);
    const businessOwners = this.buildPlatformBusinessOwnersList(db);

    let activeOrganizations = 0;
    let trialingOrganizations = 0;
    let suspendedOrganizations = 0;
    let cancelledOrganizations = 0;
    let expiredOrganizations = 0;
    let pastDueOrGraceOrganizations = 0;
    let pendingPaymentOrganizations = 0;
    let totalActiveEmployeeAccounts = 0;
    let totalOnlineEmployees = 0;
    let totalPendingInvitations = 0;
    let organizationsOverLimit = 0;
    let organizationsApproachingLimit = 0;

    for (const item of organizations) {
      const st = item.commercialSummary.subscriptionStatus;
      const blocked = Boolean(item.subscription?.accessBlocked ?? item.organization.accessBlocked);
      if (st === 'cancelled') {
        cancelledOrganizations += 1;
      } else if (st === 'expired') {
        expiredOrganizations += 1;
      } else if (st === 'suspended' || blocked) {
        suspendedOrganizations += 1;
      } else if (st === 'trialing' || item.commercialSummary.isTrial) {
        trialingOrganizations += 1;
      } else if (st === 'active') {
        activeOrganizations += 1;
      } else {
        pastDueOrGraceOrganizations += 1;
      }

      if (
        st === 'pending_payment' ||
        item.commercialSummary.paymentStatus === 'pending' ||
        item.commercialSummary.paymentStatus === 'overdue'
      ) {
        pendingPaymentOrganizations += 1;
      }

      totalActiveEmployeeAccounts += item.activeEmployeeCount;
      totalOnlineEmployees += item.onlineEmployeeCount;
      totalPendingInvitations += item.pendingInvitationCount;
      if (item.overLimit) organizationsOverLimit += 1;
      else if (item.approachingLimit) organizationsApproachingLimit += 1;
    }

    const verifiedRevenueUsd = Math.round(
      (db.subscriptionPayments ?? [])
        .filter((p) => p.status === 'paid' && customerOrgIds.has(p.organizationId))
        .reduce((sum, p) => sum + Math.max(0, p.amountUsd || 0), 0)
    );
    const verifiedMrrUsd = Math.round(
      organizations
        .filter(
          (item) =>
            !item.commercialSummary.isTrial &&
            (item.commercialSummary.subscriptionStatus === 'active' ||
              item.commercialSummary.subscriptionStatus === 'grace_period') &&
            item.commercialSummary.paymentStatus === 'paid'
        )
        .reduce((sum, item) => sum + Math.max(0, item.commercialSummary.monthlyPriceUsd || 0), 0)
    );
    const verifiedArrUsd = Math.round(verifiedMrrUsd * 12);

    return {
      isRootSuperAdmin: Boolean(actor.isRootSuperAdmin),
      officialRootOwnerEmail: db.platformSettings?.officialRootOwnerEmail ?? getOfficialRootOwnerEmail(),
      officialRootOwnerName: db.platformSettings?.officialRootOwnerName ?? OFFICIAL_ROOT_PLATFORM_OWNER_NAME,
      officialRootOwnerIdentificationCode: isVerifiedOfficialRootPlatformOwner(actor)
        ? db.platformSettings?.officialRootOwnerIdentificationCode ??
          OFFICIAL_ROOT_PLATFORM_OWNER_IDENTIFICATION_CODE
        : undefined,
      platformSettings: db.platformSettings,
      platformPlans: db.platformPlans ?? DEFAULT_PLATFORM_PLANS,
      superAdmins,
      pendingSuperAdminInvites,
      businessOnboardingInvites,
      organizations,
      businessOwners,
      auditChain: verifyAuditChain(db.auditLogs),
      recentSecurityEvents,
      recentAuditLogs: platformAuditLogs,
      metrics: {
        totalOrganizations: organizations.length,
        activeOrganizations,
        trialingOrganizations,
        suspendedOrganizations,
        cancelledOrganizations,
        expiredOrganizations,
        pastDueOrGraceOrganizations,
        pendingPaymentOrganizations,
        totalActiveEmployeeAccounts,
        totalOnlineEmployees,
        totalPendingInvitations,
        organizationsOverLimit,
        organizationsApproachingLimit,
        totalUsers: totalActiveEmployeeAccounts,
        totalBusinessOwners: businessOwners.length,
        activeSubscriptions: subMetrics.kpis.activeBusinesses,
        trialSubscriptions: subMetrics.kpis.trialSubscriptions ?? 0,
        expiredSubscriptions: subMetrics.kpis.expiredSubscriptions,
        cancelledSubscriptions: subMetrics.kpis.cancelledSubscriptions,
        payingOrganizations: subMetrics.kpis.payingOrganizationsCount ?? 0,
        unpaidOrganizations: subMetrics.kpis.unpaidOrganizationsCount ?? 0,
        mrrUsd: subMetrics.kpis.mrrUsd,
        arrUsd: subMetrics.kpis.arrUsd,
        totalRevenueUsd: subMetrics.kpis.totalRevenueUsd ?? 0,
        verifiedRevenueUsd,
        verifiedMrrUsd,
        verifiedArrUsd,
        totalFocusMinutes: 0,
        totalSecurityDenials: recentSecurityEvents.length,
      },
    };
  }

  private buildPlatformBusinessOwnersList(db: FocusDatabaseSchema): PlatformBusinessOwnerItem[] {
    const owners = db.users
      .filter((u) => u.role === 'work:owner' || u.role === 'school:admin')
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

    return owners.map((owner) => {
      const org = db.organizations.find((o) => o.id === owner.organizationId);
      const sub = (db.subscriptions ?? []).find((s) => s.organizationId === owner.organizationId);
      const securityEvents = this.redactAuditEntriesForPlatformOwner(
        db,
        db.auditLogs
          .filter(
            (a) =>
              (a.actorId === owner.id || a.targetId === owner.id) &&
              (a.action.startsWith('SECURITY_') ||
                a.action.startsWith('PLATFORM_') ||
                a.action === 'AUTH_LOGIN_LOCKED' ||
                a.action === 'AUTH_PASSWORD_CHANGED')
          )
          .slice(0, 10)
      );
      return {
        user: sanitizeUser(owner),
        organizationId: owner.organizationId,
        organizationName: org?.name ?? 'Unassigned Organization',
        organizationStatus: org?.subscriptionStatus ?? 'active',
        organizationAccessBlocked: Boolean(org?.accessBlocked),
        subscriptionPlan: sub?.planName ?? org?.subscriptionPlan ?? 'Standard',
        subscriptionStatus: sub?.status ?? org?.subscriptionStatus ?? 'active',
        paymentStatus: sub?.paymentStatus ?? 'pending',
        monthlyPriceUsd: sub?.monthlyPriceUsd ?? org?.monthlyPriceEstimate ?? 0,
        recentSecurityEvents: securityEvents,
      };
    });
  }

  listPlatformBusinessOwners(actorId: string): PlatformBusinessOwnerItem[] {
    const db = this.store.read();
    const actor = db.users.find((u) => u.id === actorId);
    if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
    if (!isPlatformAdmin(actor.role)) {
      this.failAuthz(
        actor.id,
        403,
        'PLATFORM_ADMIN_REQUIRED',
        'Business Owner directory is restricted strictly to the Root Platform Owner.'
      );
    }
    return this.buildPlatformBusinessOwnersList(db);
  }

  async createPlatformOrganization(
    actorId: string,
    input: {
      name: string;
      tagline?: string;
      countryCode?: string;
      currency?: SupportedCurrency;
      timezone?: string;
      planTier?: SubscriptionPlanTier;
      billingCycle?: SubscriptionBillingCycle;
      monthlyPriceUsd?: number;
      seatLimit?: number;
      isTrial?: boolean;
      startTrial?: boolean;
      trialDays?: number;
      contactName?: string;
      contactEmail?: string;
      contactPhone?: string;
      generateBusinessOwnerInvite?: boolean;
      generateOwnerInvite?: boolean;
      intendedOwnerEmail?: string;
      inviteExpiresInDays?: number;
      recordInitialPayment?: boolean;
      initialPaymentAmountUsd?: number;
      stepUpPassword?: string;
    },
    sid?: string
  ) {
    const snap = this.store.read();
    const snapActor = snap.users.find((u) => u.id === actorId);
    if (!snapActor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
    if (!isPlatformAdmin(snapActor.role) || !snapActor.isRootSuperAdmin) {
      this.failAuthz(
        actorId,
        403,
        'ROOT_SUPER_ADMIN_ONLY',
        'Only the verified Root Platform Owner can create customer organizations.'
      );
    }

    const orgName = (input.name ?? '').trim();
    if (orgName.length < 2) {
      throw new ApiHttpError(400, 'INVALID_ORG_NAME', 'Organization name must be at least 2 characters.');
    }
    const contactEmail = input.contactEmail?.trim().toLowerCase() || '';
    if (contactEmail && (!contactEmail.includes('@') || contactEmail.length < 5)) {
      throw new ApiHttpError(400, 'INVALID_EMAIL', 'Please provide a valid commercial contact email.');
    }

    const result = await this.store.update((db) => {
      this.ensureSecurityCollections(db);
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor || !isPlatformAdmin(actor.role) || !actor.isRootSuperAdmin) {
        throw new ApiHttpError(403, 'ROOT_SUPER_ADMIN_ONLY', 'Root Platform Owner required.');
      }
      this.assertSuperAdminStepUp(db, actor, sid, input.stepUpPassword);

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const plans = db.platformPlans && db.platformPlans.length > 0 ? db.platformPlans : DEFAULT_PLATFORM_PLANS;
      const planTier: SubscriptionPlanTier =
        input.planTier === 'starter' || input.planTier === 'growth' || input.planTier === 'enterprise'
          ? input.planTier
          : 'growth';
      const selectedPlan = plans.find((p) => p.tier === planTier) ?? plans[0]!;
      const billingCycle: SubscriptionBillingCycle =
        input.billingCycle === 'annual' || input.billingCycle === 'quarterly' ? input.billingCycle : 'monthly';
      const isTrial = Boolean(input.isTrial ?? input.startTrial);
      const trialDays = Math.max(1, Math.min(90, Math.round(input.trialDays ?? db.platformSettings?.defaultTrialDays ?? 14)));
      const seatLimit = Math.max(
        5,
        Math.min(25_000, Math.round(input.seatLimit ?? selectedPlan.includedSeats))
      );
      const monthlyPriceUsd =
        typeof input.monthlyPriceUsd === 'number' && Number.isFinite(input.monthlyPriceUsd)
          ? Math.max(0, Math.round(input.monthlyPriceUsd))
          : selectedPlan.monthlyPriceUsd;
      const contractPriceUsd = isTrial ? 0 : computeContractTotalUsd(monthlyPriceUsd, billingCycle);
      const endIso = isTrial
        ? new Date(nowMs + trialDays * 86_400_000).toISOString()
        : addBillingCycleIso(nowMs, billingCycle);

      const orgId = generateId('wrk');
      const org: OrganizationRecord = {
        id: orgId,
        domain: 'work',
        ageGroupTier: 'university_adult',
        name: orgName,
        tagline: (input.tagline ?? '').trim() || 'Enterprise VANTA Organization',
        countryCode: (input.countryCode ?? 'US').trim().toUpperCase().slice(0, 3) || 'US',
        currency: input.currency ?? 'USD',
        timezone: (input.timezone ?? 'UTC').trim() || 'UTC',
        brandAccent: '#D4AF37',
        subscriptionPlan: selectedPlan.name,
        subscriptionStatus: isTrial ? 'trialing' : input.recordInitialPayment ? 'active' : 'pending_payment',
        accessBlocked: false,
        adminName: (input.contactName ?? '').trim() || 'Pending Business Owner',
        adminEmail: contactEmail || `pending-${orgId}@unassigned.local`,
        contactPhone: (input.contactPhone ?? '').trim(),
        monthlyPriceEstimate: monthlyPriceUsd,
        seatLimit,
        workSchedule: {
          enforceSchedule: false,
          startTime: '09:00',
          endTime: '18:00',
          workDays: [1, 2, 3, 4, 5],
        },
        pointsConfig: {
          pointsPerMinute: 1,
          dailyGoalBonus: 25,
          welcomeBonus: 50,
          requireReasonOnDeduct: true,
        },
        securityConfig: {
          allowSelfRegistration: false,
          sessionLockEnforced: true,
          strictPrivacyD308: true,
        },
        featuresConfig: {
          streaksEnabled: true,
          requireTaskApproval: true,
          allowGroupTasks: true,
        },
        interruptionPolicy: {
          mode: 'pause_and_register',
          gracePeriodSeconds: 5,
          maxInterruptionsPerSession: 3,
          autoCloseOnExceeded: false,
        },
        createdAt: nowIso,
      };
      db.organizations.push(org);

      // Default team structure inside the newly provisioned isolated workspace
      db.structures.push({
        id: generateId('team'),
        organizationId: org.id,
        domain: 'work',
        structureType: 'department',
        name: 'General Operations',
        active: true,
        participantCount: 0,
        weeklyAggregateMinutes: 0,
        goalParticipationRate: 0,
        healthyBreakRate: 100,
        createdAt: nowIso,
      });

      const subId = generateId('sub');
      const paidNow = Boolean(!isTrial && input.recordInitialPayment);
      const paidAmount = paidNow
        ? Math.max(1, Math.round(input.initialPaymentAmountUsd ?? contractPriceUsd))
        : 0;

      if (!Array.isArray(db.subscriptions)) db.subscriptions = [];
      if (!Array.isArray(db.subscriptionContracts)) db.subscriptionContracts = [];
      if (!Array.isArray(db.subscriptionPayments)) db.subscriptionPayments = [];

      const sub: TenantSubscriptionRecord = {
        id: subId,
        organizationId: org.id,
        organizationName: org.name,
        domain: 'work',
        adminName: org.adminName ?? 'Pending Business Owner',
        contactEmail: contactEmail || org.adminEmail || '',
        contactPhone: org.contactPhone ?? '',
        planName: selectedPlan.name,
        planTier,
        billingCycle,
        monthlyPriceUsd,
        contractPriceUsd,
        currency: org.currency,
        seatLimit,
        includedSeats: selectedPlan.includedSeats,
        additionalPurchasedSeats: selectedPlan.allowsAdditionalSeats
          ? Math.max(0, seatLimit - selectedPlan.includedSeats)
          : 0,
        originalStartDate: nowIso,
        startDate: nowIso,
        endDate: endIso,
        status: isTrial ? 'trialing' : paidNow ? 'active' : 'pending_payment',
        accessBlocked: false,
        paymentStatus: isTrial ? 'pending' : paidNow ? 'paid' : 'pending',
        outstandingBalanceUsd: isTrial ? 0 : paidNow ? 0 : contractPriceUsd,
        blockWhenUnpaid: !isTrial,
        autoRenew: !isTrial,
        manualRenewalRequired: isTrial,
        gracePeriodDays: isTrial ? 0 : 7,
        expirationNotificationsEnabled: true,
        notifiedThresholdsDays: [],
        lastPaymentDate: paidNow ? nowIso : undefined,
        nextBillingDate: endIso,
        isTrial,
        trialStartedAt: isTrial ? nowIso : undefined,
        trialEndsAt: isTrial ? endIso : undefined,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.subscriptions.push(sub);

      db.subscriptionContracts.unshift({
        id: generateId('ctr'),
        subscriptionId: sub.id,
        organizationId: org.id,
        version: 1,
        planName: selectedPlan.name,
        billingCycle,
        priceMonthlyUsd: monthlyPriceUsd,
        contractTotalUsd: contractPriceUsd,
        seatLimit,
        startDate: nowIso,
        endDate: endIso,
        autoRenew: sub.autoRenew,
        manualRenewalRequired: sub.manualRenewalRequired,
        gracePeriodDays: sub.gracePeriodDays,
        status: 'active',
        termsSummary: `Initial ${billingCycle} commercial agreement for ${seatLimit} seats at $${monthlyPriceUsd}/mo.`,
        createdById: actor.id,
        createdByName: actor.displayName,
        createdAt: nowIso,
      });

      if (paidNow && paidAmount > 0) {
        db.subscriptionPayments.unshift({
          id: generateId('pay'),
          subscriptionId: sub.id,
          organizationId: org.id,
          amountUsd: paidAmount,
          currency: 'USD',
          status: 'paid',
          billingPeriodStart: nowIso,
          billingPeriodEnd: endIso,
          dueDate: nowIso,
          paidAt: nowIso,
          method: 'wire_transfer',
          invoiceNumber: `INV-${nowIso.slice(0, 4)}-${Math.floor(1000 + Math.random() * 9000)}`,
          notes: 'Initial subscription payment recorded by Root Platform Owner.',
          recordedById: actor.id,
          recordedByName: actor.displayName,
          createdAt: nowIso,
        });
      }

      appendSubscriptionHistory(db, {
        subscriptionId: sub.id,
        organizationId: org.id,
        organizationName: org.name,
        action: 'created',
        actorId: actor.id,
        actorName: actor.displayName,
        actorRole: actor.role,
        reason: `Customer organization "${org.name}" created by Root Platform Owner (${selectedPlan.name}, ${isTrial ? `trial ${trialDays}d` : `$${monthlyPriceUsd}/mo`}).`,
        newValues: {
          planName: selectedPlan.name,
          monthlyPriceUsd,
          seatLimit,
          status: sub.status,
        },
        createdAt: nowIso,
      });

      let generatedInvite: { invite: BusinessOnboardingInviteSummary; code: string; token: string } | null = null;
      if (input.generateBusinessOwnerInvite ?? input.generateOwnerInvite) {
        const rawCode = generateReadableAccessCode('BIZ');
        const rawToken = generateOpaqueToken(24);
        const expDays = Math.max(1, Math.min(365, Math.round(input.inviteExpiresInDays ?? 14)));
        const inviteIntendedEmail = (input.intendedOwnerEmail ?? contactEmail ?? '').trim().toLowerCase() || undefined;
        const invRec: BusinessOnboardingInviteRecord = {
          id: generateId('binv'),
          codeHash: hashOpaqueSecret(normalizeAccessCode(rawCode)),
          tokenHash: hashOpaqueSecret(rawToken),
          codeEncrypted: encryptOpaqueSecret(rawCode),
          tokenEncrypted: encryptOpaqueSecret(rawToken),
          codePreview: `${rawCode.slice(0, 8)}-••••`,
          targetOrganizationId: org.id,
          targetOrganizationName: org.name,
          intendedCompanyName: org.name,
          intendedEmail: inviteIntendedEmail,
          planTier,
          seatLimit,
          maxUses: 1,
          usedCount: 0,
          redeemedRegistrations: [],
          status: 'pending',
          expiresAt: new Date(nowMs + expDays * 86_400_000).toISOString(),
          createdById: actor.id,
          createdByName: actor.displayName,
          createdAt: nowIso,
          notes: `Organization-bound Business Owner invitation for ${org.name}`,
        };
        db.businessOnboardingInvites!.unshift(invRec);
        generatedInvite = {
          invite: this.sanitizeBusinessOnboardingInvite(db, invRec, nowMs),
          code: rawCode,
          token: rawToken,
        };
        appendAudit(
          db,
          actor,
          'PLATFORM_BUSINESS_INVITE_CREATED',
          `Issued org-bound Business Owner invite ${invRec.codePreview} for ${org.name} (${org.id})`,
          actor.organizationId,
          invRec.id,
          { resourceType: 'business_invite' }
        );
      }

      appendAudit(
        db,
        actor,
        'PLATFORM_ORG_CREATED',
        `Created customer organization "${org.name}" (${org.id}, plan=${selectedPlan.name}, seats=${seatLimit})`,
        actor.organizationId,
        org.id,
        { resourceType: 'organization' }
      );
      this.rebuildTenantIndexes(db);

      return { organization: org, subscription: sub, businessOwnerInvite: generatedInvite };
    });

    return {
      ...result,
      overview: this.getPlatformControlOverview(actorId),
    };
  }

  async updatePlatformOrganizationCommercial(
    actorId: string,
    orgId: string,
    patch: {
      name?: string;
      tagline?: string;
      adminName?: string;
      adminEmail?: string;
      contactPhone?: string;
      countryCode?: string;
      currency?: SupportedCurrency;
      timezone?: string;
      customSubdomain?: string | null;
      seatLimit?: number;
      stepUpPassword?: string;
    },
    sid?: string
  ) {
    const snap = this.store.read();
    const snapActor = snap.users.find((u) => u.id === actorId);
    if (!snapActor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
    if (!isPlatformAdmin(snapActor.role) || !snapActor.isRootSuperAdmin) {
      this.failAuthz(
        actorId,
        403,
        'ROOT_SUPER_ADMIN_ONLY',
        'Only the Root Platform Owner can edit commercial organization records.'
      );
    }

    await this.store.update((db) => {
      this.ensureSecurityCollections(db);
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor || !isPlatformAdmin(actor.role) || !actor.isRootSuperAdmin) {
        throw new ApiHttpError(403, 'ROOT_SUPER_ADMIN_ONLY', 'Root Platform Owner required.');
      }
      this.assertSuperAdminStepUp(db, actor, sid, patch.stepUpPassword);
      const org = db.organizations.find((o) => o.id === orgId);
      if (!org) throw new ApiHttpError(404, 'ORG_NOT_FOUND', 'Organization not found.');

      if (typeof patch.name === 'string' && patch.name.trim().length >= 2) {
        org.name = patch.name.trim();
      }
      if (typeof patch.tagline === 'string') {
        org.tagline = patch.tagline.trim();
      }
      if (typeof patch.adminName === 'string' && patch.adminName.trim().length >= 2) {
        org.adminName = patch.adminName.trim();
      }
      if (typeof patch.adminEmail === 'string' && patch.adminEmail.includes('@')) {
        org.adminEmail = patch.adminEmail.trim().toLowerCase();
      }
      if (typeof patch.contactPhone === 'string') {
        org.contactPhone = patch.contactPhone.trim();
      }
      if (typeof patch.countryCode === 'string' && patch.countryCode.trim().length >= 2) {
        org.countryCode = patch.countryCode.trim().toUpperCase().slice(0, 3);
      }
      if (patch.currency) {
        org.currency = patch.currency;
      }
      if (typeof patch.timezone === 'string' && patch.timezone.trim()) {
        org.timezone = patch.timezone.trim();
      }
      if (patch.customSubdomain !== undefined) {
        org.customSubdomain = patch.customSubdomain?.trim().toLowerCase() || undefined;
      }
      if (typeof patch.seatLimit === 'number' && Number.isFinite(patch.seatLimit)) {
        org.seatLimit = Math.max(1, Math.min(25_000, Math.round(patch.seatLimit)));
      }

      const sub = (db.subscriptions ?? []).find((s) => s.organizationId === org.id);
      if (sub) {
        const subPlanDef = getEffectivePlanMatrixMap(db)[normalizeOfficialPlan(sub.planTier)];
        sub.organizationName = org.name;
        sub.adminName = org.adminName ?? sub.adminName;
        sub.contactEmail = org.adminEmail ?? sub.contactEmail;
        sub.contactPhone = org.contactPhone ?? sub.contactPhone;
        sub.seatLimit = org.seatLimit ?? sub.seatLimit;
        sub.includedSeats = subPlanDef.includedSeats;
        sub.additionalPurchasedSeats = subPlanDef.allowsAdditionalSeats
          ? Math.max(0, sub.seatLimit - subPlanDef.includedSeats)
          : 0;
        sub.updatedAt = new Date().toISOString();
      }

      appendAudit(
        db,
        actor,
        'PLATFORM_ORG_COMMERCIAL_UPDATED',
        `Updated commercial details for organization "${org.name}" (${org.id})`,
        actor.organizationId,
        org.id,
        { resourceType: 'organization' }
      );
    });

    return this.getPlatformControlOverview(actorId);
  }

  async updatePlatformBusinessOwner(
    actorId: string,
    targetUserId: string,
    input: {
      action: 'suspend' | 'reactivate' | 'reassign_org';
      targetOrganizationId?: string;
      reason?: string;
      stepUpPassword?: string;
    },
    sid?: string
  ) {
    const snap = this.store.read();
    const snapActor = snap.users.find((u) => u.id === actorId);
    if (!snapActor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
    if (!isPlatformAdmin(snapActor.role) || !snapActor.isRootSuperAdmin) {
      this.failAuthz(
        actorId,
        403,
        'ROOT_SUPER_ADMIN_ONLY',
        'Only the Root Platform Owner can manage Business Owner accounts.'
      );
    }

    await this.store.update((db) => {
      this.ensureSecurityCollections(db);
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor || !isPlatformAdmin(actor.role) || !actor.isRootSuperAdmin) {
        throw new ApiHttpError(403, 'ROOT_SUPER_ADMIN_ONLY', 'Root Platform Owner required.');
      }
      this.assertSuperAdminStepUp(db, actor, sid, input.stepUpPassword);

      const target = db.users.find((u) => u.id === targetUserId);
      if (!target) throw new ApiHttpError(404, 'USER_NOT_FOUND', 'Business Owner account not found.');
      if (target.isRootSuperAdmin || target.role === 'platform:platform_admin') {
        throw new ApiHttpError(
          403,
          'ROOT_SUPER_ADMIN_PROTECTED',
          'Root Platform Owner accounts cannot be modified through Business Owner management.'
        );
      }
      if (target.role !== 'work:owner' && target.role !== 'school:admin') {
        throw new ApiHttpError(
          403,
          'PLATFORM_PRIVACY_BOUNDARY_DENIED',
          'Platform Owner can only manage Business Owner accounts, never customer employees or internal staff.'
        );
      }

      const reason = (input.reason ?? '').trim() || `Business Owner ${input.action} by Root Platform Owner`;
      if (input.action === 'suspend') {
        target.status = 'suspended';
        this.revokeUserSessions(db, target.id, 'business_owner_suspended_by_platform');
        appendAudit(
          db,
          actor,
          'PLATFORM_BUSINESS_OWNER_SUSPENDED',
          `Suspended Business Owner ${target.email}: ${reason}`,
          actor.organizationId,
          target.id,
          { resourceType: 'business_owner' }
        );
      } else if (input.action === 'reactivate') {
        target.status = 'active';
        appendAudit(
          db,
          actor,
          'PLATFORM_BUSINESS_OWNER_REACTIVATED',
          `Reactivated Business Owner ${target.email}: ${reason}`,
          actor.organizationId,
          target.id,
          { resourceType: 'business_owner' }
        );
      } else if (input.action === 'reassign_org') {
        const destOrg = db.organizations.find((o) => o.id === input.targetOrganizationId);
        if (!destOrg || destOrg.id === actor.organizationId) {
          throw new ApiHttpError(404, 'ORG_NOT_FOUND', 'Target customer organization not found.');
        }
        const prevOrgId = target.organizationId;
        target.organizationId = destOrg.id;
        target.structureId = db.structures.find((s) => s.organizationId === destOrg.id)?.id;
        destOrg.adminName = target.displayName;
        destOrg.adminEmail = target.email;
        const sub = (db.subscriptions ?? []).find((s) => s.organizationId === destOrg.id);
        if (sub) {
          sub.adminUserId = target.id;
          sub.adminName = target.displayName;
          sub.contactEmail = target.email;
          sub.updatedAt = new Date().toISOString();
        }
        this.revokeUserSessions(db, target.id, 'business_owner_reassigned');
        this.rebuildTenantIndexes(db);
        appendAudit(
          db,
          actor,
          'PLATFORM_BUSINESS_OWNER_REASSIGNED',
          `Reassigned Business Owner ${target.email} from ${prevOrgId} to ${destOrg.name} (${destOrg.id}): ${reason}`,
          actor.organizationId,
          target.id,
          { resourceType: 'business_owner' }
        );
      }
    });

    return {
      businessOwners: this.listPlatformBusinessOwners(actorId),
      overview: this.getPlatformControlOverview(actorId),
    };
  }

  getGlobalFinancialDashboard(actorId: string): GlobalFinancialDashboardPayload {
    this.syncSubscriptionsIfNeeded();
    const db = this.store.read();
    const actor = db.users.find((u) => u.id === actorId);
    if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
    if (actor.status === 'suspended') {
      throw new ApiHttpError(403, 'ACCOUNT_SUSPENDED', 'Account suspended.');
    }
    if (!isPlatformAdmin(actor.role)) {
      this.failAuthz(
        actor.id,
        403,
        'GLOBAL_FINANCIALS_RESTRICTED',
        'Global platform financial dashboards and revenue reports are restricted strictly to the Root Platform Owner.'
      );
    }

    const nowMs = Date.now();
    const nowDate = new Date(nowMs);
    const rootPlatformOrgIds = new Set(
      db.users.filter((u) => u.role === 'platform:platform_admin').map((u) => u.organizationId)
    );
    const customerSubs = (db.subscriptions ?? []).filter(
      (s) => !(rootPlatformOrgIds.has(s.organizationId) && s.monthlyPriceUsd === 0)
    );
    const payments = (db.subscriptionPayments ?? []).filter(
      (p) => !rootPlatformOrgIds.has(p.organizationId) || p.amountUsd > 0
    );
    const history = db.subscriptionHistory ?? [];
    const orgById = new Map(db.organizations.map((o) => [o.id, o]));

    const monthStartMs = nowMs - 30 * 86_400_000;
    const yearStartMs = nowMs - 365 * 86_400_000;

    const paidPayments = payments.filter((p) => p.status === 'paid');
    const failedPayments = payments.filter((p) => p.status === 'failed');

    const totalRevenueUsd = Math.round(paidPayments.reduce((sum, p) => sum + p.amountUsd, 0));
    const monthlyRevenueUsd = Math.round(
      paidPayments
        .filter((p) => Date.parse(p.paidAt || p.createdAt) >= monthStartMs)
        .reduce((sum, p) => sum + p.amountUsd, 0)
    );
    const annualRevenueUsd = Math.round(
      paidPayments
        .filter((p) => Date.parse(p.paidAt || p.createdAt) >= yearStartMs)
        .reduce((sum, p) => sum + p.amountUsd, 0)
    );

    const payingActiveSubs = customerSubs.filter(
      (s) =>
        !s.isTrial &&
        s.status !== 'trialing' &&
        (s.status === 'active' || s.status === 'grace_period') &&
        s.monthlyPriceUsd > 0
    );
    const mrrUsd = Math.round(payingActiveSubs.reduce((sum, s) => sum + s.monthlyPriceUsd, 0));
    const arrUsd = Math.round(mrrUsd * 12);

    const payingOrganizationsCount = customerSubs.filter(
      (s) =>
        !s.isTrial &&
        s.status !== 'trialing' &&
        (s.status === 'active' || s.status === 'grace_period') &&
        s.paymentStatus === 'paid'
    ).length;
    const unpaidOrganizationsCount = customerSubs.filter(
      (s) =>
        !s.isTrial &&
        (s.paymentStatus === 'overdue' ||
          s.paymentStatus === 'failed' ||
          s.paymentStatus === 'pending' ||
          s.outstandingBalanceUsd > 0)
    ).length;
    const trialOrganizationsCount = customerSubs.filter(
      (s) => Boolean(s.isTrial) || s.status === 'trialing'
    ).length;

    const planMap = new Map<SubscriptionPlanTier, RevenueByPlanItem>();
    const plans = db.platformPlans && db.platformPlans.length > 0 ? db.platformPlans : DEFAULT_PLATFORM_PLANS;
    for (const p of plans) {
      planMap.set(p.tier, {
        planTier: p.tier,
        planName: p.name,
        organizationsCount: 0,
        payingOrganizationsCount: 0,
        mrrUsd: 0,
        collectedRevenueUsd: 0,
      });
    }
    for (const s of customerSubs) {
      const entry = planMap.get(s.planTier) ?? {
        planTier: s.planTier,
        planName: s.planName,
        organizationsCount: 0,
        payingOrganizationsCount: 0,
        mrrUsd: 0,
        collectedRevenueUsd: 0,
      };
      entry.organizationsCount += 1;
      const isPaying =
        !s.isTrial &&
        s.status !== 'trialing' &&
        (s.status === 'active' || s.status === 'grace_period') &&
        s.monthlyPriceUsd > 0;
      if (isPaying) {
        entry.payingOrganizationsCount += 1;
        entry.mrrUsd += Math.round(s.monthlyPriceUsd);
      }
      const orgCollected = paidPayments
        .filter((p) => p.organizationId === s.organizationId)
        .reduce((sum, p) => sum + p.amountUsd, 0);
      entry.collectedRevenueUsd += Math.round(orgCollected);
      planMap.set(s.planTier, entry);
    }

    const revenuePerOrganization: RevenuePerOrganizationItem[] = customerSubs
      .map((s) => {
        const org = orgById.get(s.organizationId);
        const orgPaid = paidPayments
          .filter((p) => p.organizationId === s.organizationId)
          .reduce((sum, p) => sum + p.amountUsd, 0);
        const orgFailedCount = failedPayments.filter((p) => p.organizationId === s.organizationId).length;
        return {
          organizationId: s.organizationId,
          organizationName: org?.name ?? s.organizationName,
          planTier: s.planTier,
          planName: s.planName,
          subscriptionStatus: s.status,
          paymentStatus: s.paymentStatus,
          billingCycle: s.billingCycle,
          monthlyPriceUsd: s.isTrial || s.status === 'trialing' ? 0 : s.monthlyPriceUsd,
          totalCollectedUsd: Math.round(orgPaid),
          outstandingBalanceUsd: Math.round(Math.max(0, s.outstandingBalanceUsd || 0)),
          failedPaymentsCount: orgFailedCount,
          lastPaymentDate: s.lastPaymentDate,
          nextBillingDate: s.nextBillingDate,
          isTrial: Boolean(s.isTrial || s.status === 'trialing'),
        };
      })
      .sort((a, b) => b.totalCollectedUsd - a.totalCollectedUsd || b.monthlyPriceUsd - a.monthlyPriceUsd);

    const monthlyReport: GlobalFinancialDashboardPayload['monthlyReport'] = [];
    const curM = nowDate.getUTCMonth();
    const curY = nowDate.getUTCFullYear();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(Date.UTC(curY, curM - i, 1));
      const yr = d.getUTCFullYear();
      const mo = d.getUTCMonth();
      const startMs = Date.UTC(yr, mo, 1, 0, 0, 0);
      const endMs = Date.UTC(yr, mo + 1, 0, 23, 59, 59, 999);
      const label = `${yr}-${String(mo + 1).padStart(2, '0')}`;
      monthlyReport.push({
        month: label,
        collectedRevenueUsd: Math.round(
          paidPayments
            .filter((p) => {
              const t = Date.parse(p.paidAt || p.createdAt);
              return t >= startMs && t <= endMs;
            })
            .reduce((sum, p) => sum + p.amountUsd, 0)
        ),
        failedRevenueUsd: Math.round(
          failedPayments
            .filter((p) => {
              const t = Date.parse(p.createdAt);
              return t >= startMs && t <= endMs;
            })
            .reduce((sum, p) => sum + p.amountUsd, 0)
        ),
        mrrUsd: Math.round(
          payingActiveSubs
            .filter((s) => Date.parse(s.originalStartDate || s.createdAt) <= endMs)
            .reduce((sum, s) => sum + s.monthlyPriceUsd, 0)
        ),
        newSubscriptions: customerSubs.filter((s) => {
          const t = Date.parse(s.originalStartDate || s.createdAt);
          return t >= startMs && t <= endMs;
        }).length,
        cancellations: history.filter((h) => {
          const t = Date.parse(h.createdAt);
          return t >= startMs && t <= endMs && h.action === 'cancelled';
        }).length,
      });
    }

    const annualReport: GlobalFinancialDashboardPayload['annualReport'] = [];
    for (let i = 2; i >= 0; i--) {
      const yr = curY - i;
      const startMs = Date.UTC(yr, 0, 1, 0, 0, 0);
      const endMs = Date.UTC(yr, 11, 31, 23, 59, 59, 999);
      annualReport.push({
        year: String(yr),
        collectedRevenueUsd: Math.round(
          paidPayments
            .filter((p) => {
              const t = Date.parse(p.paidAt || p.createdAt);
              return t >= startMs && t <= endMs;
            })
            .reduce((sum, p) => sum + p.amountUsd, 0)
        ),
        mrrUsd: Math.round(
          payingActiveSubs
            .filter((s) => Date.parse(s.originalStartDate || s.createdAt) <= endMs)
            .reduce((sum, s) => sum + s.monthlyPriceUsd, 0)
        ),
        newSubscriptions: customerSubs.filter((s) => {
          const t = Date.parse(s.originalStartDate || s.createdAt);
          return t >= startMs && t <= endMs;
        }).length,
        cancellations: history.filter((h) => {
          const t = Date.parse(h.createdAt);
          return t >= startMs && t <= endMs && h.action === 'cancelled';
        }).length,
      });
    }

    const recentPayments = payments
      .slice()
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .slice(0, 100)
      .map((p) => ({
        ...p,
        recordedByName: this.sanitizeCommercialActorName(db, p.recordedById, p.recordedByName),
        organizationName: orgById.get(p.organizationId)?.name ?? p.organizationId,
      }));

    return {
      generatedAt: new Date(nowMs).toISOString(),
      paymentGatewayConnected: getPaymentGatewayStatus().configured,
      summary: {
        totalRevenueUsd,
        monthlyRevenueUsd,
        annualRevenueUsd,
        mrrUsd,
        arrUsd,
        payingOrganizationsCount,
        unpaidOrganizationsCount,
        trialOrganizationsCount,
        activeSubscriptionsCount: customerSubs.filter((s) => s.status === 'active').length,
        newSubscriptionsThisMonth: customerSubs.filter(
          (s) => Date.parse(s.originalStartDate || s.createdAt) >= monthStartMs
        ).length,
        cancelledSubscriptionsCount: customerSubs.filter((s) => s.status === 'cancelled').length,
        suspendedSubscriptionsCount: customerSubs.filter((s) => s.status === 'suspended').length,
        expiredSubscriptionsCount: customerSubs.filter((s) => s.status === 'expired').length,
        outstandingPaymentsUsd: Math.round(
          customerSubs.reduce((sum, s) => sum + Math.max(0, s.outstandingBalanceUsd || 0), 0)
        ),
        failedPaymentsCount: failedPayments.length,
        failedPaymentsUsd: Math.round(failedPayments.reduce((sum, p) => sum + p.amountUsd, 0)),
      },
      revenueByPlan: Array.from(planMap.values()),
      revenuePerOrganization,
      monthlyReport,
      annualReport,
      recentPayments,
    };
  }

  async createSuperAdminInvite(
    actorId: string,
    input: { displayName: string; email: string; stepUpPassword?: string },
    sid?: string
  ) {
    const email = (input.email ?? '').trim().toLowerCase();
    const displayName = (input.displayName ?? '').trim();
    if (displayName.length < 2 || !email.includes('@') || email.length < 5) {
      throw new ApiHttpError(400, 'INVALID_INPUT', 'Valid display name and email address are required.');
    }
    if (isReservedRootOwnerEmail(email)) {
      throw new ApiHttpError(
        403,
        'RESERVED_ROOT_OWNER_EMAIL',
        'The official Root Platform Owner email is reserved and cannot be invited as a secondary Super Admin.'
      );
    }

    const snap = this.store.read();
    const snapActor = snap.users.find((u) => u.id === actorId);
    if (!snapActor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
    if (!isPlatformAdmin(snapActor.role) || !snapActor.isRootSuperAdmin) {
      this.failAuthz(
        actorId,
        403,
        'ROOT_SUPER_ADMIN_ONLY',
        'Only the original Root Super Admin can create secondary Super Admin accounts.'
      );
    }

    const invitation = await this.store.update((db) => {
      this.ensureSecurityCollections(db);
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor || !isPlatformAdmin(actor.role) || !actor.isRootSuperAdmin) {
        throw new ApiHttpError(403, 'ROOT_SUPER_ADMIN_ONLY', 'Only the original Root Super Admin can provision Super Admins.');
      }
      this.assertSuperAdminStepUp(db, actor, sid, input.stepUpPassword);

      if (db.platformSettings && db.platformSettings.allowAdditionalSuperAdmins === false) {
        throw new ApiHttpError(
          403,
          'SUPER_ADMIN_PROVISIONING_DISABLED',
          'Additional Super Admin creation is disabled in Platform Settings.'
        );
      }
      if (db.users.some((u) => u.email.toLowerCase() === email)) {
        throw new ApiHttpError(409, 'EMAIL_EXISTS', 'An account with this email already exists.');
      }

      const nowIso = new Date().toISOString();
      const newSuperAdmin: UserAccountRecord = {
        id: generateId('usr'),
        email,
        passwordHash: '',
        displayName,
        domain: 'platform',
        organizationId: actor.organizationId,
        role: 'platform:platform_admin',
        isRootSuperAdmin: false,
        status: 'invited',
        mustSetPassword: true,
        invitedAt: nowIso,
        coinsBalance: 0,
        lifetimeCoinsEarned: 0,
        streakDays: 0,
        todayFocusedMinutes: 0,
        weeklyFocusedMinutes: 0,
        monthlyFocusedMinutes: 0,
        xpPoints: 0,
        level: 1,
        preferences: {
          dailyGoalMinutes: 60,
          weeklyGoalMinutes: 300,
          gentleBreakReminder: true,
          dailyGoalCelebration: false,
          weeklyDigestSummary: true,
          calmVisualDefault: false,
        },
        createdAt: nowIso,
      };
      db.users.push(newSuperAdmin);

      const rawToken = generateOpaqueToken(24);
      const expiresAt = new Date(Date.now() + INVITATION_TTL_MS).toISOString();
      const invRecord: InvitationRecord = {
        id: generateId('inv'),
        tokenHash: hashOpaqueSecret(rawToken),
        userId: newSuperAdmin.id,
        organizationId: actor.organizationId,
        email: newSuperAdmin.email,
        role: 'platform:platform_admin',
        status: 'pending',
        createdById: actor.id,
        createdAt: nowIso,
        expiresAt,
      };
      db.invitations!.unshift(invRecord);
      this.rebuildTenantIndexes(db);

      appendAudit(
        db,
        actor,
        'PLATFORM_SUPER_ADMIN_INVITED',
        `Root Super Admin invited secondary Super Admin ${newSuperAdmin.displayName} (${newSuperAdmin.email})`,
        actor.organizationId,
        newSuperAdmin.id,
        { resourceType: 'super_admin' }
      );

      return {
        invitationId: invRecord.id,
        userId: newSuperAdmin.id,
        email: newSuperAdmin.email,
        token: rawToken,
        expiresAt,
      };
    });

    return {
      invitation,
      overview: this.getPlatformControlOverview(actorId),
    };
  }

  async updateSuperAdminAccount(
    actorId: string,
    targetUserId: string,
    input: {
      action: 'suspend' | 'reactivate' | 'revoke';
      reason?: string;
      stepUpPassword?: string;
    },
    sid?: string
  ) {
    const snap = this.store.read();
    const snapActor = snap.users.find((u) => u.id === actorId);
    if (!snapActor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
    const snapTarget = snap.users.find((u) => u.id === targetUserId);
    if (!snapTarget) throw new ApiHttpError(404, 'USER_NOT_FOUND', 'Super Admin account not found.');

    if (snapTarget.isRootSuperAdmin) {
      this.failAuthz(
        actorId,
        403,
        'ROOT_SUPER_ADMIN_PROTECTED',
        'The original Root Super Admin account is permanently protected and cannot be suspended, revoked, or demoted.',
        targetUserId
      );
    }
    if (!isPlatformAdmin(snapActor.role) || !snapActor.isRootSuperAdmin) {
      this.failAuthz(
        actorId,
        403,
        'ROOT_SUPER_ADMIN_ONLY',
        'Only the original Root Super Admin can suspend, reactivate, or revoke secondary Super Admins.',
        targetUserId
      );
    }

    await this.store.update((db) => {
      this.ensureSecurityCollections(db);
      const actor = db.users.find((u) => u.id === actorId);
      const target = db.users.find((u) => u.id === targetUserId);
      if (!actor || !target) throw new ApiHttpError(404, 'USER_NOT_FOUND', 'Account not found.');
      if (target.isRootSuperAdmin) {
        throw new ApiHttpError(403, 'ROOT_SUPER_ADMIN_PROTECTED', 'Root Super Admin cannot be modified.');
      }
      if (target.role !== 'platform:platform_admin') {
        throw new ApiHttpError(400, 'NOT_SUPER_ADMIN', 'Target account is not a Super Admin.');
      }
      this.assertSuperAdminStepUp(db, actor, sid, input.stepUpPassword);

      const cleanReason = (input.reason ?? '').trim() || `Super Admin ${input.action} executed by Root Super Admin.`;
      const nowIso = new Date().toISOString();

      if (input.action === 'suspend') {
        target.status = 'suspended';
        this.revokeUserSessions(db, target.id, 'super_admin_suspended');
        appendAudit(db, actor, 'PLATFORM_SUPER_ADMIN_SUSPENDED', `${target.email}: ${cleanReason}`, actor.organizationId, target.id, { resourceType: 'super_admin' });
      } else if (input.action === 'reactivate') {
        if (target.mustSetPassword || !target.passwordHash) {
          throw new ApiHttpError(400, 'PASSWORD_SETUP_REQUIRED', 'User must complete invitation password setup first.');
        }
        target.status = 'active';
        appendAudit(db, actor, 'PLATFORM_SUPER_ADMIN_REACTIVATED', `${target.email}: ${cleanReason}`, actor.organizationId, target.id, { resourceType: 'super_admin' });
      } else if (input.action === 'revoke') {
        this.revokeUserSessions(db, target.id, 'super_admin_revoked');
        for (const inv of db.invitations ?? []) {
          if (inv.userId === target.id && !inv.usedAt && !inv.revokedAt) {
            inv.status = 'revoked';
            inv.revokedAt = nowIso;
            inv.revokedById = actor.id;
          }
        }
        target.status = 'suspended';
        target.role = 'work:employee';
        target.domain = 'work';
        target.isRootSuperAdmin = false;
        appendAudit(db, actor, 'PLATFORM_SUPER_ADMIN_REVOKED', `Revoked Super Admin privileges for ${target.email}: ${cleanReason}`, actor.organizationId, target.id, { resourceType: 'super_admin' });
      }
    });

    return this.getPlatformControlOverview(actorId);
  }

  async revokeOrgAdminAccess(
    actorId: string,
    orgId: string,
    targetUserId: string,
    input: {
      mode: 'demote_to_employee' | 'suspend';
      reason?: string;
      stepUpPassword?: string;
    },
    sid?: string
  ) {
    const snap = this.store.read();
    const snapActor = snap.users.find((u) => u.id === actorId);
    if (!snapActor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
    if (!isPlatformAdmin(snapActor.role)) {
      this.failAuthz(
        actorId,
        403,
        'PLATFORM_ADMIN_REQUIRED',
        'Only Super Admins can revoke organization administrator privileges.',
        targetUserId
      );
    }

    await this.store.update((db) => {
      this.ensureSecurityCollections(db);
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor || !isPlatformAdmin(actor.role)) {
        throw new ApiHttpError(403, 'PLATFORM_ADMIN_REQUIRED', 'Super Admin access required.');
      }
      this.assertSuperAdminStepUp(db, actor, sid, input.stepUpPassword);

      const target = db.users.find((u) => u.id === targetUserId && u.organizationId === orgId);
      if (!target) {
        throw new ApiHttpError(404, 'USER_NOT_FOUND', 'Target organization administrator not found.');
      }
      if (target.isRootSuperAdmin || target.role === 'platform:platform_admin') {
        throw new ApiHttpError(403, 'ROOT_SUPER_ADMIN_PROTECTED', 'Cannot revoke Super Admin privileges from this endpoint.');
      }

      const reason = (input.reason ?? '').trim() || `Organization admin privileges revoked (${input.mode}).`;
      if (input.mode === 'suspend') {
        target.status = 'suspended';
        this.revokeUserSessions(db, target.id, 'org_admin_suspended_by_platform');
      } else {
        target.role = 'work:employee';
        delete target.adminPermissions;
        this.revokeUserSessions(db, target.id, 'org_admin_demoted_by_platform');
      }

      appendAudit(
        db,
        actor,
        'PLATFORM_ORG_ADMIN_REVOKED',
        `${target.email} (${orgId}) [${input.mode}]: ${reason}`,
        orgId,
        target.id,
        { resourceType: 'user' }
      );
    });

    return this.getPlatformControlOverview(actorId);
  }

  async updatePlatformSettings(
    actorId: string,
    patch: Partial<PlatformSettingsRecord> & { stepUpPassword?: string },
    sid?: string
  ) {
    const snap = this.store.read();
    const snapActor = snap.users.find((u) => u.id === actorId);
    if (!snapActor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
    if (!isPlatformAdmin(snapActor.role) || !snapActor.isRootSuperAdmin) {
      this.failAuthz(
        actorId,
        403,
        'ROOT_SUPER_ADMIN_ONLY',
        'Only the original Root Super Admin can update global platform settings.'
      );
    }

    await this.store.update((db) => {
      this.ensureSecurityCollections(db);
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor || !actor.isRootSuperAdmin) {
        throw new ApiHttpError(403, 'ROOT_SUPER_ADMIN_ONLY', 'Root Super Admin required.');
      }
      this.assertSuperAdminStepUp(db, actor, sid, patch.stepUpPassword);

      const current: PlatformSettingsRecord = db.platformSettings ?? {
        schemaVersion: 2,
        rootSuperAdminUserId: actor.id,
        platformName: 'VANTA Enterprise',
        supportEmail: actor.email,
        allowAdditionalSuperAdmins: true,
        requireStepUpForSensitiveActions: true,
        defaultSeatLimit: 100,
        sessionTtlDays: 7,
      };
      if (typeof patch.platformName === 'string' && patch.platformName.trim().length >= 2) {
        current.platformName = patch.platformName.trim();
      }
      if (typeof patch.supportEmail === 'string' && patch.supportEmail.includes('@')) {
        current.supportEmail = patch.supportEmail.trim().toLowerCase();
      }
      if (typeof patch.allowAdditionalSuperAdmins === 'boolean') {
        current.allowAdditionalSuperAdmins = patch.allowAdditionalSuperAdmins;
      }
      if (typeof patch.requireStepUpForSensitiveActions === 'boolean') {
        current.requireStepUpForSensitiveActions = patch.requireStepUpForSensitiveActions;
      }
      if (typeof patch.defaultSeatLimit === 'number' && Number.isFinite(patch.defaultSeatLimit)) {
        current.defaultSeatLimit = Math.max(1, Math.min(25_000, Math.round(patch.defaultSeatLimit)));
      }
      if (typeof patch.sessionTtlDays === 'number' && Number.isFinite(patch.sessionTtlDays)) {
        current.sessionTtlDays = Math.max(1, Math.min(30, Math.round(patch.sessionTtlDays)));
      }
      if (typeof patch.trialEnabled === 'boolean') {
        current.trialEnabled = patch.trialEnabled;
      }
      if (typeof patch.defaultTrialDays === 'number' && Number.isFinite(patch.defaultTrialDays)) {
        current.defaultTrialDays = Math.max(1, Math.min(90, Math.round(patch.defaultTrialDays)));
      }
      if (
        patch.trialDefaultPlanTier === 'starter' ||
        patch.trialDefaultPlanTier === 'growth' ||
        patch.trialDefaultPlanTier === 'enterprise'
      ) {
        current.trialDefaultPlanTier = patch.trialDefaultPlanTier;
      }
      if (typeof patch.trialSeatLimit === 'number' && Number.isFinite(patch.trialSeatLimit)) {
        current.trialSeatLimit = Math.max(1, Math.min(1000, Math.round(patch.trialSeatLimit)));
      }
      if (typeof patch.allowManagerToAdminPromotion === 'boolean') {
        current.allowManagerToAdminPromotion = patch.allowManagerToAdminPromotion;
      }
      if (patch.defaultLanguage === 'en' || patch.defaultLanguage === 'he' || patch.defaultLanguage === 'ka') {
        current.defaultLanguage = patch.defaultLanguage;
      }
      if (typeof patch.globalNotificationBanner === 'string') {
        current.globalNotificationBanner = patch.globalNotificationBanner.trim().slice(0, 300);
      }
      if (typeof patch.allowSelfServeSignup === 'boolean') {
        current.allowSelfServeSignup = patch.allowSelfServeSignup;
      }
      if (typeof patch.requireEmailVerification === 'boolean') {
        current.requireEmailVerification = patch.requireEmailVerification;
      }
      if (
        patch.mfaPolicy === 'optional' ||
        patch.mfaPolicy === 'recommended' ||
        patch.mfaPolicy === 'required_for_admins'
      ) {
        current.mfaPolicy = patch.mfaPolicy;
      }
      if (typeof patch.dataRetentionDays === 'number' && Number.isFinite(patch.dataRetentionDays)) {
        current.dataRetentionDays = Math.max(30, Math.min(3650, Math.round(patch.dataRetentionDays)));
      }
      if (patch.featureControls && typeof patch.featureControls === 'object') {
        current.featureControls = {
          ...(current.featureControls ?? {}),
          ...(typeof patch.featureControls.freeTrialSignup === 'boolean'
            ? { freeTrialSignup: patch.featureControls.freeTrialSignup }
            : {}),
          ...(typeof patch.featureControls.employeeSelfRewards === 'boolean'
            ? { employeeSelfRewards: patch.featureControls.employeeSelfRewards }
            : {}),
          ...(typeof patch.featureControls.customBranding === 'boolean'
            ? { customBranding: patch.featureControls.customBranding }
            : {}),
          ...(typeof patch.featureControls.apiWebhooks === 'boolean'
            ? { apiWebhooks: patch.featureControls.apiWebhooks }
            : {}),
        };
      }
      // Never allow rootSuperAdminUserId or officialRootOwnerEmail to be overwritten via settings
      db.platformSettings = current;

      appendAudit(
        db,
        actor,
        'PLATFORM_SETTINGS_UPDATED',
        `Updated global platform governance settings (${current.platformName}, stepUp=${current.requireStepUpForSensitiveActions}, trial=${current.trialEnabled ?? true}/${current.defaultTrialDays ?? 14}d, lang=${current.defaultLanguage ?? 'en'})`,
        actor.organizationId,
        'platform-settings',
        { resourceType: 'platform_settings' }
      );
    });

    return this.getPlatformControlOverview(actorId);
  }

  async upsertPlatformPlan(
    actorId: string,
    planInput: Partial<PlatformPlanConfigRecord> & { tier: SubscriptionPlanTier; stepUpPassword?: string },
    sid?: string
  ) {
    const snap = this.store.read();
    const snapActor = snap.users.find((u) => u.id === actorId);
    if (!snapActor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
    if (!isPlatformAdmin(snapActor.role)) {
      this.failAuthz(
        actorId,
        403,
        'PLATFORM_ADMIN_REQUIRED',
        'Platform Super Admin privileges required to configure subscription plans.'
      );
    }

    await this.store.update((db) => {
      this.ensureSecurityCollections(db);
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor || !isPlatformAdmin(actor.role)) {
        throw new ApiHttpError(403, 'PLATFORM_ADMIN_REQUIRED', 'Super Admin required.');
      }
      this.assertSuperAdminStepUp(db, actor, sid, planInput.stepUpPassword);

      if (!Array.isArray(db.platformPlans) || db.platformPlans.length === 0) {
        db.platformPlans = DEFAULT_PLATFORM_PLANS.map((p) => ({ ...p, highlights: [...p.highlights] }));
      }
      const idx = db.platformPlans.findIndex((p) => p.tier === planInput.tier);
      const officialDefaults = OFFICIAL_PLAN_MATRIX[normalizeOfficialPlan(planInput.tier)];
      const base: PlatformPlanConfigRecord =
        idx >= 0
          ? db.platformPlans[idx]!
          : {
              tier: planInput.tier,
              name: officialDefaults.name,
              monthlyPriceUsd: officialDefaults.monthlyPriceUsd,
              annualPriceUsd: officialDefaults.annualPriceUsd,
              includedSeats: officialDefaults.includedSeats,
              maxTeams: officialDefaults.maxTeams,
              allowsAdditionalSeats: officialDefaults.allowsAdditionalSeats,
              perExtraSeatUsd: officialDefaults.perExtraSeatUsd,
              features: [...officialDefaults.features],
              highlights: [...officialDefaults.highlights],
              active: true,
            };

      const nextMonthly =
        typeof planInput.monthlyPriceUsd === 'number' && Number.isFinite(planInput.monthlyPriceUsd)
          ? Math.max(0, Math.round(planInput.monthlyPriceUsd))
          : base.monthlyPriceUsd;
      const nextAnnual =
        typeof planInput.annualPriceUsd === 'number' && Number.isFinite(planInput.annualPriceUsd)
          ? Math.max(0, Math.round(planInput.annualPriceUsd))
          : planInput.monthlyPriceUsd !== undefined
          ? Math.round(nextMonthly * 12 * 0.9)
          : base.annualPriceUsd ?? Math.round(nextMonthly * 12 * 0.9);

      const updated: PlatformPlanConfigRecord = {
        ...base,
        name: typeof planInput.name === 'string' && planInput.name.trim().length >= 2 ? planInput.name.trim() : base.name,
        monthlyPriceUsd: nextMonthly,
        annualPriceUsd: nextAnnual,
        includedSeats:
          typeof planInput.includedSeats === 'number' && Number.isFinite(planInput.includedSeats)
            ? Math.max(1, Math.min(25_000, Math.round(planInput.includedSeats)))
            : base.includedSeats,
        maxTeams:
          planInput.maxTeams === null
            ? null
            : typeof planInput.maxTeams === 'number' && Number.isFinite(planInput.maxTeams)
            ? Math.max(1, Math.round(planInput.maxTeams))
            : base.maxTeams ?? officialDefaults.maxTeams,
        allowsAdditionalSeats:
          typeof planInput.allowsAdditionalSeats === 'boolean'
            ? planInput.allowsAdditionalSeats
            : base.allowsAdditionalSeats ?? officialDefaults.allowsAdditionalSeats,
        perExtraSeatUsd:
          typeof planInput.perExtraSeatUsd === 'number' && Number.isFinite(planInput.perExtraSeatUsd)
            ? Math.max(0, Math.round(planInput.perExtraSeatUsd))
            : base.perExtraSeatUsd,
        features: Array.isArray(planInput.features)
          ? planInput.features.filter((f): f is EntitlementFeatureKey =>
              (ALL_ENTITLEMENT_FEATURES as readonly string[]).includes(f)
            )
          : base.features ?? [...officialDefaults.features],
        highlights: Array.isArray(planInput.highlights)
          ? planInput.highlights.filter((h) => typeof h === 'string' && h.trim()).map((h) => h.trim())
          : base.highlights,
        active: typeof planInput.active === 'boolean' ? planInput.active : base.active,
        updatedAt: new Date().toISOString(),
        updatedById: actor.id,
      };

      if (idx >= 0) {
        db.platformPlans[idx] = updated;
      } else {
        db.platformPlans.push(updated);
      }

      appendAudit(
        db,
        actor,
        'PLATFORM_PLAN_UPDATED',
        `Updated plan tier ${updated.tier} (${updated.name}, $${updated.monthlyPriceUsd}/mo, ${updated.includedSeats} seats)`,
        actor.organizationId,
        `plan-${updated.tier}`,
        { resourceType: 'platform_plan' }
      );
    });

    return this.getPlatformControlOverview(actorId);
  }

  // === BUSINESS-ONLY ONBOARDING, FREE TRIAL, INVITES, ACCESS CODES & GRANULAR PERMISSIONS ===

  private sanitizeBusinessOnboardingInvite(
    _db: FocusDatabaseSchema,
    inv: BusinessOnboardingInviteRecord,
    nowMs: number = Date.now()
  ): BusinessOnboardingInviteSummary {
    const computedStatus: BusinessOnboardingInviteSummary['status'] =
      inv.status === 'revoked' || Boolean(inv.revokedAt)
        ? 'revoked'
        : Date.parse(inv.expiresAt) <= nowMs
        ? 'expired'
        : inv.usedCount >= inv.maxUses || inv.status === 'accepted'
        ? 'accepted'
        : 'pending';
    return {
      id: inv.id,
      codePreview: inv.codePreview,
      code: decryptOpaqueSecret(inv.codeEncrypted) ?? undefined,
      token: decryptOpaqueSecret(inv.tokenEncrypted) ?? undefined,
      targetOrganizationId: inv.targetOrganizationId,
      targetOrganizationName: inv.targetOrganizationName,
      intendedCompanyName: inv.intendedCompanyName,
      intendedEmail: inv.intendedEmail,
      planTier: inv.planTier,
      seatLimit: inv.seatLimit,
      maxUses: inv.maxUses,
      usedCount: inv.usedCount,
      redeemedRegistrations: inv.redeemedRegistrations ?? [],
      status: computedStatus,
      expiresAt: inv.expiresAt,
      createdById: inv.createdById,
      createdByName: inv.createdByName,
      createdAt: inv.createdAt,
      revokedAt: inv.revokedAt,
      notes: inv.notes,
    };
  }

  private sanitizeOrgAccessCode(
    db: FocusDatabaseSchema,
    codeRec: OrgAccessCodeRecord,
    nowMs: number = Date.now()
  ): OrgAccessCodeSummary {
    const computedStatus: OrgAccessCodeSummary['status'] =
      codeRec.status === 'revoked' || Boolean(codeRec.revokedAt)
        ? 'revoked'
        : Date.parse(codeRec.expiresAt) <= nowMs || codeRec.usedCount >= codeRec.maxUses
        ? 'expired'
        : 'active';
    const struct = codeRec.structureId
      ? db.structures.find((s) => s.id === codeRec.structureId && s.organizationId === codeRec.organizationId)
      : undefined;
    return {
      id: codeRec.id,
      organizationId: codeRec.organizationId,
      codeType: codeRec.codeType,
      codePreview: codeRec.codePreview,
      code: decryptOpaqueSecret(codeRec.codeEncrypted) ?? undefined,
      label: codeRec.label,
      assignedRole: codeRec.assignedRole,
      structureId: codeRec.structureId,
      structureName: struct?.name,
      presetPermissions: codeRec.presetPermissions ?? [],
      delegation: codeRec.delegation,
      permissionTemplateId: codeRec.permissionTemplateId,
      maxUses: codeRec.maxUses,
      usedCount: codeRec.usedCount,
      joinedUsers: codeRec.joinedUsers ?? [],
      status: computedStatus,
      expiresAt: codeRec.expiresAt,
      createdById: codeRec.createdById,
      createdByName: codeRec.createdByName,
      createdAt: codeRec.createdAt,
      revokedAt: codeRec.revokedAt,
    };
  }

  private provisionBusinessWorkspaceInDb(
    db: FocusDatabaseSchema,
    params: {
      businessName: string;
      ownerName: string;
      email: string;
      password: string;
      phoneNumber?: string;
      countryCode?: string;
      currency?: SupportedCurrency;
      timezone?: string;
      planTier?: SubscriptionPlanTier;
      billingCycle?: SubscriptionBillingCycle;
      seatLimit?: number;
      isTrial: boolean;
      paymentConfirmed?: boolean;
      invitedByPlatformCodeId?: string;
    }
  ): { userId: string; orgId: string; token: string } {
    this.ensureSecurityCollections(db);
    const businessName = params.businessName.trim();
    const ownerName = params.ownerName.trim();
    const email = params.email.trim().toLowerCase();

    if (businessName.length < 2) {
      throw new ApiHttpError(400, 'INVALID_ORG_NAME', 'Company name must be at least 2 characters.');
    }
    if (ownerName.length < 2) {
      throw new ApiHttpError(400, 'INVALID_NAME', 'Owner full name must be at least 2 characters.');
    }
    if (!email.includes('@') || email.length < 5) {
      throw new ApiHttpError(400, 'INVALID_EMAIL', 'Please enter a valid work email address.');
    }
    const pwCheck = validatePasswordStrength(params.password);
    if (!pwCheck.valid) {
      throw new ApiHttpError(
        400,
        'WEAK_PASSWORD',
        pwCheck.message ?? 'Password does not meet security strength requirements.'
      );
    }
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      throw new ApiHttpError(409, 'EMAIL_EXISTS', 'An account with this email already exists.');
    }

    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const currency: SupportedCurrency =
      params.currency === 'ILS' ||
      params.currency === 'EUR' ||
      params.currency === 'GBP' ||
      params.currency === 'GEL'
        ? params.currency
        : 'USD';
    const countryCode = (params.countryCode ?? 'US').trim().toUpperCase().slice(0, 4) || 'US';
    const timezone = (params.timezone ?? 'UTC').trim() || 'UTC';
    const contactPhone = (params.phoneNumber ?? '').trim() || '+1-555-0199';

    if (params.isTrial) {
      if (db.platformSettings?.trialEnabled === false) {
        throw new ApiHttpError(
          403,
          'TRIAL_DISABLED',
          'Free trial onboarding is currently paused by platform governance.'
        );
      }
      const existingTrialOrg = db.organizations.some(
        (o) =>
          o.domain === 'work' &&
          o.name.trim().toLowerCase() === businessName.toLowerCase() &&
          (db.subscriptions ?? []).some((s) => s.organizationId === o.id && (s.isTrial || s.status === 'trialing'))
      );
      if (existingTrialOrg) {
        throw new ApiHttpError(
          409,
          'TRIAL_ALREADY_USED',
          'A free trial workspace already exists for this company name.'
        );
      }
    } else if (!params.paymentConfirmed) {
      throw new ApiHttpError(
        400,
        'PAYMENT_CONFIRMATION_REQUIRED',
        'Billing checkout confirmation is required to activate a paid business subscription.'
      );
    }

    const trialDays = Math.max(1, Math.min(90, db.platformSettings?.defaultTrialDays ?? 14));
    const trialTier = db.platformSettings?.trialDefaultPlanTier ?? 'growth';
    const trialSeats = Math.max(5, db.platformSettings?.trialSeatLimit ?? 25);

    const planTier: SubscriptionPlanTier = params.isTrial
      ? trialTier
      : params.planTier === 'starter' || params.planTier === 'enterprise' || params.planTier === 'custom'
      ? params.planTier
      : 'growth';
    const billingCycle: SubscriptionBillingCycle =
      params.billingCycle === 'annual' || params.billingCycle === 'quarterly'
        ? params.billingCycle
        : 'monthly';
    const planMatrixDef = getEffectivePlanMatrixMap(db)[normalizeOfficialPlan(planTier)];
    const seatLimit = params.isTrial
      ? Math.max(5, Math.min(1000, Math.round(params.seatLimit ?? trialSeats)))
      : Math.max(5, Math.min(25_000, Math.round(params.seatLimit ?? planMatrixDef.includedSeats)));

    if (!params.isTrial) {
      assertSeatLimitWithinPlanInDb(db, planTier, seatLimit, undefined, nowMs);
    }

    const computedPlan = computeCanonicalPlanPricing(planTier, seatLimit, billingCycle, db);
    const monthlyPriceUsd = params.isTrial ? 0 : computedPlan.monthlyPriceUsd;
    const contractTotalUsd = params.isTrial ? 0 : computedPlan.contractTotalUsd;
    const endIso = params.isTrial
      ? new Date(nowMs + trialDays * 86_400_000).toISOString()
      : addBillingCycleIso(nowMs, billingCycle);

    const orgId = generateId('wrk');
    const structId = generateId('team');
    const ownerId = generateId('usr');
    const subId = generateId('sub');

    const org: OrganizationRecord = {
      id: orgId,
      domain: 'work',
      ageGroupTier: 'university_adult',
      name: businessName,
      tagline: 'Enterprise focus & workforce rewards workspace',
      countryCode,
      currency,
      timezone,
      brandAccent: '#D4AF37',
      subscriptionPlan: params.isTrial ? `${computedPlan.planName} (Trial)` : computedPlan.planName,
      subscriptionStatus: params.isTrial ? 'trialing' : 'active',
      accessBlocked: false,
      adminName: ownerName,
      adminEmail: email,
      contactPhone,
      monthlyPriceEstimate: monthlyPriceUsd,
      seatLimit,
      pointsConfig: {
        pointsPerMinute: 2,
        dailyGoalBonus: 40,
        welcomeBonus: 80,
        requireReasonOnDeduct: true,
      },
      rewardBudget: {
        monthlyCoinBudget: 20_000,
        monthlyCashBudgetUsd: 2000,
        alertThresholdPct: 80,
      },
      securityConfig: {
        allowSelfRegistration: false,
        sessionLockEnforced: true,
        strictPrivacyD308: true,
      },
      workSchedule: {
        workDays: [1, 2, 3, 4, 5],
        startTime: '08:30',
        endTime: '18:00',
        enforceSchedule: false,
      },
      featuresConfig: {
        streaksEnabled: true,
        requireTaskApproval: true,
        allowGroupTasks: true,
      },
      interruptionPolicy: {
        mode: 'pause_and_register',
        gracePeriodSeconds: 5,
        maxInterruptionsPerSession: 3,
        autoCloseOnExceeded: false,
      },
      createdAt: now,
    };
    db.organizations.push(org);

    db.structures.push({
      id: structId,
      organizationId: org.id,
      domain: 'work',
      structureType: params.isTrial || normalizeOfficialPlan(planTier) !== 'starter' ? 'department' : 'team',
      name: normalizeOfficialPlan(planTier) === 'starter' && !params.isTrial ? 'Core Team' : 'Core Operations',
      leadUserId: ownerId,
      active: true,
      participantCount: 1,
      weeklyAggregateMinutes: 0,
      goalParticipationRate: 100,
      healthyBreakRate: 100,
      createdAt: now,
    });

    const ownerUser: UserAccountRecord = {
      id: ownerId,
      email,
      passwordHash: hashPassword(params.password),
      displayName: ownerName,
      phoneNumber: params.phoneNumber?.trim() || undefined,
      domain: 'work',
      organizationId: org.id,
      role: 'work:owner',
      isRootSuperAdmin: false,
      structureId: structId,
      status: 'active',
      mustSetPassword: false,
      coinsBalance: org.pointsConfig.welcomeBonus,
      lifetimeCoinsEarned: org.pointsConfig.welcomeBonus,
      streakDays: 1,
      todayFocusedMinutes: 0,
      weeklyFocusedMinutes: 0,
      monthlyFocusedMinutes: 0,
      xpPoints: 100,
      level: 1,
      preferences: {
        dailyGoalMinutes: 90,
        weeklyGoalMinutes: 450,
        gentleBreakReminder: true,
        dailyGoalCelebration: true,
        weeklyDigestSummary: true,
        calmVisualDefault: false,
      },
      createdAt: now,
    };
    db.users.push(ownerUser);

    if (!Array.isArray(db.subscriptions)) db.subscriptions = [];
    if (!Array.isArray(db.subscriptionContracts)) db.subscriptionContracts = [];
    if (!Array.isArray(db.subscriptionPayments)) db.subscriptionPayments = [];

    const initialAdditionalSeats =
      !params.isTrial && computedPlan.allowsAdditionalSeats ? computedPlan.extraSeats : 0;

    const sub: TenantSubscriptionRecord = {
      id: subId,
      organizationId: org.id,
      organizationName: org.name,
      domain: 'work',
      adminUserId: ownerUser.id,
      adminName: ownerName,
      contactEmail: email,
      contactPhone,
      planName: org.subscriptionPlan,
      planTier,
      billingCycle,
      monthlyPriceUsd,
      contractPriceUsd: contractTotalUsd,
      currency,
      seatLimit,
      includedSeats: computedPlan.includedSeats,
      additionalPurchasedSeats: initialAdditionalSeats,
      originalStartDate: now,
      startDate: now,
      endDate: endIso,
      status: params.isTrial ? 'trialing' : 'active',
      accessBlocked: false,
      paymentStatus: params.isTrial ? 'pending' : 'paid',
      outstandingBalanceUsd: 0,
      blockWhenUnpaid: !params.isTrial,
      autoRenew: !params.isTrial,
      manualRenewalRequired: params.isTrial,
      gracePeriodDays: params.isTrial ? 0 : 7,
      expirationNotificationsEnabled: true,
      notifiedThresholdsDays: [],
      lastPaymentDate: params.isTrial ? undefined : now,
      nextBillingDate: endIso,
      isTrial: params.isTrial,
      trialStartedAt: params.isTrial ? now : undefined,
      trialEndsAt: params.isTrial ? endIso : undefined,
      invitedByPlatformCodeId: params.invitedByPlatformCodeId,
      createdAt: now,
      updatedAt: now,
    };
    db.subscriptions.push(sub);

    if (!params.isTrial && initialAdditionalSeats > 0) {
      if (!Array.isArray(db.additionalSeatPurchases)) db.additionalSeatPurchases = [];
      db.additionalSeatPurchases.unshift({
        id: generateId('seat'),
        organizationId: org.id,
        subscriptionId: sub.id,
        seatDelta: initialAdditionalSeats,
        unitPriceUsd: computedPlan.perExtraSeatUsd,
        totalAmountUsd: initialAdditionalSeats * computedPlan.perExtraSeatUsd,
        billingCycle,
        paymentStatus: 'paid',
        provider: 'manual',
        activatedAt: now,
        authorizedById: ownerUser.id,
        authorizedByName: ownerName,
        reason: 'Initial Enterprise seat expansion during onboarding.',
        createdAt: now,
      });
    }

    if (!params.isTrial) {
      db.subscriptionContracts.unshift({
        id: generateId('ctr'),
        subscriptionId: sub.id,
        organizationId: org.id,
        version: 1,
        planName: sub.planName,
        billingCycle,
        priceMonthlyUsd: monthlyPriceUsd,
        contractTotalUsd,
        seatLimit,
        startDate: now,
        endDate: endIso,
        autoRenew: true,
        manualRenewalRequired: false,
        gracePeriodDays: 7,
        status: 'active',
        termsSummary: `Self-service Business Owner onboarding (${sub.planName}, ${billingCycle}).`,
        createdById: ownerUser.id,
        createdByName: ownerName,
        createdAt: now,
      });
      db.subscriptionPayments.unshift({
        id: generateId('pay'),
        subscriptionId: sub.id,
        organizationId: org.id,
        amountUsd: contractTotalUsd,
        currency,
        status: 'paid',
        billingPeriodStart: now,
        billingPeriodEnd: endIso,
        dueDate: now,
        paidAt: now,
        method: 'card',
        invoiceNumber: `INV-${now.slice(0, 4)}-${crypto.randomInt(1000, 9999)}`,
        notes: 'Initial Business Owner plan checkout.',
        recordedById: ownerUser.id,
        recordedByName: ownerName,
        createdAt: now,
      });
    }

    appendSubscriptionHistory(db, {
      subscriptionId: sub.id,
      organizationId: org.id,
      organizationName: org.name,
      action: 'created',
      actorId: ownerUser.id,
      actorName: ownerName,
      actorRole: ownerUser.role,
      reason: params.isTrial
        ? `Started ${trialDays}-day free enterprise trial (${trialSeats} seats, $0 due).`
        : `Registered paid Business Owner account (${sub.planName}, ${seatLimit} seats).`,
      newValues: {
        status: sub.status,
        planName: sub.planName,
        isTrial: params.isTrial,
        seatLimit,
      },
      createdAt: now,
    });

    // Provision canonical Standard Rewards Catalog scoped strictly to the new tenant
    const standardCatalogTemplates: Array<
      Omit<RewardStoreItemRecord, 'id' | 'organizationId' | 'createdAt' | 'updatedAt' | 'updatedBy'>
    > = [
      {
        domain: 'work',
        title: 'Artisan Coffee & Lunch Voucher',
        description: 'Specialty coffee and lunch voucher for productive deep-work milestones.',
        category: 'Food & Dining',
        coinCost: 140,
        imageUrl: '/src/assets/images/reward_fine_dining_experience_1796230423057.jpg',
        featured: false,
        popular: true,
        isNew: false,
        stock: 50,
        active: true,
        targetAudience: 'all',
        benefitType: 'third_party_voucher',
        requiresApproval: false,
        recordedCostUsd: 20,
        fulfillmentType: 'live',
        providerType: 'organization',
        redemptionTerms: 'Present digital voucher code upon manager confirmation.',
      },
      {
        domain: 'work',
        title: 'Wellness Club & Recovery Pass',
        description: 'Monthly fitness, mindfulness, or spa recovery credit for sustainable focus.',
        category: 'Wellness & Lifestyle',
        coinCost: 310,
        imageUrl: '/src/assets/images/reward_wellness_spa_fitness_1796230424162.jpg',
        featured: true,
        popular: true,
        isNew: false,
        stock: 25,
        active: true,
        targetAudience: 'all',
        benefitType: 'third_party_voucher',
        requiresApproval: false,
        recordedCostUsd: 45,
        fulfillmentType: 'live',
        providerType: 'organization',
        redemptionTerms: 'Redeemable at partner wellness venues upon People Ops verification.',
      },
      {
        domain: 'work',
        title: 'Flexible Remote Deep-Work Day',
        description: 'Employer-approved half-day early release or dedicated remote focus day.',
        category: 'Time & Flexibility',
        coinCost: 360,
        imageUrl: '/src/assets/images/benefit_time_flexibility_1796228555709.jpg',
        featured: true,
        popular: true,
        isNew: true,
        stock: 20,
        active: true,
        targetAudience: 'employees',
        benefitType: 'non_monetary_privilege',
        requiresApproval: true,
        employerApproved: true,
        employerApprovedById: ownerUser.id,
        employerApprovedAt: now,
        fulfillmentType: 'live',
        providerType: 'organization',
        redemptionTerms: 'Coordinate at least 48 hours ahead with your team lead.',
      },
      {
        domain: 'work',
        title: 'Executive Dining & Bistro Voucher',
        description: 'Curated dining voucher for evening hospitality and milestone celebrations.',
        category: 'Food & Dining',
        coinCost: 420,
        imageUrl: '/src/assets/images/reward_fine_dining_experience_1796230423057.jpg',
        featured: true,
        popular: true,
        isNew: false,
        stock: 20,
        active: true,
        targetAudience: 'all',
        benefitType: 'third_party_voucher',
        requiresApproval: false,
        recordedCostUsd: 65,
        fulfillmentType: 'live',
        providerType: 'organization',
        redemptionTerms: 'Issued by People Operations for approved partner restaurants.',
      },
      {
        domain: 'work',
        title: 'Pro ANC Wireless Work Earbuds',
        description: 'Active-noise-canceling earbuds designed for distraction-free focus sessions.',
        category: 'Technology & Equipment',
        coinCost: 690,
        imageUrl: '/src/assets/images/reward_technology_audio_watch_1796230423666.jpg',
        featured: true,
        popular: false,
        isNew: true,
        stock: 10,
        active: true,
        targetAudience: 'all',
        benefitType: 'third_party_voucher',
        requiresApproval: false,
        recordedCostUsd: 120,
        fulfillmentType: 'live',
        providerType: 'organization',
        redemptionTerms: 'Fulfilled via workplace equipment dispatch after redemption approval.',
      },
    ];
    for (const tpl of standardCatalogTemplates) {
      db.storeItems.push({
        ...tpl,
        id: generateId('rew'),
        organizationId: org.id,
        createdAt: now,
        updatedAt: now,
        updatedBy: ownerUser.id,
      });
    }

    appendLedger(db, {
      organizationId: org.id,
      domain: 'work',
      userId: ownerUser.id,
      userName: ownerName,
      entryType: 'credit',
      source: 'welcome_bonus',
      amount: org.pointsConfig.welcomeBonus,
      reason: params.isTrial ? 'Free trial workspace welcome bonus' : 'Business owner workspace welcome bonus',
      actorId: ownerUser.id,
      actorName: ownerName,
    });

    appendAudit(
      db,
      ownerUser,
      params.isTrial ? 'BUSINESS_TRIAL_STARTED' : 'BUSINESS_OWNER_REGISTERED',
      `${ownerName} provisioned isolated workspace "${org.name}" (${params.isTrial ? `trial ${trialDays}d` : sub.planName})`,
      org.id,
      org.id,
      { resourceType: 'organization' }
    );

    this.rebuildTenantIndexes(db);
    const { token } = this.issueServerSession(db, ownerUser);
    return { userId: ownerUser.id, orgId: org.id, token };
  }

  async registerBusinessOwner(input: {
    businessName: string;
    ownerName: string;
    email: string;
    password: string;
    phoneNumber?: string;
    countryCode?: string;
    currency?: SupportedCurrency;
    timezone?: string;
    planTier?: SubscriptionPlanTier;
    billingCycle?: SubscriptionBillingCycle;
    seatLimit?: number;
    paymentConfirmed?: boolean;
    role?: string;
    domain?: string;
    isRootSuperAdmin?: boolean;
  }) {
    if (
      input.domain === 'school' ||
      input.isRootSuperAdmin === true ||
      (input.role !== undefined && input.role !== 'work:owner')
    ) {
      throw new ApiHttpError(
        403,
        'PRIVILEGE_ESCALATION_DENIED',
        'Business registration exclusively provisions an isolated workplace organization with work:owner access.'
      );
    }
    if (isReservedRootOwnerEmail(input.email ?? '')) {
      throw new ApiHttpError(
        403,
        'RESERVED_ROOT_OWNER_EMAIL',
        'The official Root Platform Owner email cannot be claimed via business signup.'
      );
    }
    if (isPaymentGatewayStrictMode() && input.paymentConfirmed === true) {
      throw new ApiHttpError(
        402,
        'PAYMENT_GATEWAY_VERIFICATION_REQUIRED',
        'Direct client payment confirmation is disabled in production; complete checkout via a verified payment provider or start a free trial.'
      );
    }
    this.syncSubscriptionsIfNeeded();
    const created = await this.store.update((db) =>
      this.provisionBusinessWorkspaceInDb(db, {
        businessName: input.businessName ?? '',
        ownerName: input.ownerName ?? '',
        email: input.email ?? '',
        password: input.password ?? '',
        phoneNumber: input.phoneNumber,
        countryCode: input.countryCode,
        currency: input.currency,
        timezone: input.timezone,
        planTier: input.planTier,
        billingCycle: input.billingCycle,
        seatLimit: input.seatLimit,
        isTrial: false,
        paymentConfirmed: input.paymentConfirmed === true,
      })
    );
    return {
      token: created.token,
      workspace: this.getWorkspaceForUser(created.userId),
    };
  }

  async startFreeTrial(input: {
    businessName: string;
    ownerName: string;
    email: string;
    password: string;
    phoneNumber?: string;
    countryCode?: string;
    currency?: SupportedCurrency;
    timezone?: string;
    role?: string;
    domain?: string;
    isRootSuperAdmin?: boolean;
  }) {
    if (
      input.domain === 'school' ||
      input.isRootSuperAdmin === true ||
      (input.role !== undefined && input.role !== 'work:owner')
    ) {
      throw new ApiHttpError(
        403,
        'PRIVILEGE_ESCALATION_DENIED',
        'Trial onboarding provisions an isolated workplace organization with work:owner access only.'
      );
    }
    if (isReservedRootOwnerEmail(input.email ?? '')) {
      throw new ApiHttpError(
        403,
        'RESERVED_ROOT_OWNER_EMAIL',
        'The official Root Platform Owner email cannot be claimed via trial onboarding.'
      );
    }
    this.syncSubscriptionsIfNeeded();
    const created = await this.store.update((db) =>
      this.provisionBusinessWorkspaceInDb(db, {
        businessName: input.businessName ?? '',
        ownerName: input.ownerName ?? '',
        email: input.email ?? '',
        password: input.password ?? '',
        phoneNumber: input.phoneNumber,
        countryCode: input.countryCode,
        currency: input.currency,
        timezone: input.timezone,
        isTrial: true,
      })
    );
    return {
      token: created.token,
      workspace: this.getWorkspaceForUser(created.userId),
    };
  }

  listBusinessOnboardingInvites(actorId: string): BusinessOnboardingInviteSummary[] {
    const db = this.store.read();
    const actor = db.users.find((u) => u.id === actorId);
    if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
    if (!isPlatformAdmin(actor.role)) {
      this.failAuthz(actorId, 403, 'PLATFORM_ADMIN_REQUIRED', 'Platform Super Admin access required.');
    }
    const nowMs = Date.now();
    return (db.businessOnboardingInvites ?? [])
      .slice()
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map((inv) => this.sanitizeBusinessOnboardingInvite(db, inv, nowMs));
  }

  async createBusinessOnboardingInvite(
    actorId: string,
    input: {
      organizationId?: string;
      intendedCompanyName?: string;
      intendedEmail?: string;
      planTier?: SubscriptionPlanTier;
      seatLimit?: number;
      maxUses?: number;
      expiresInDays?: number;
      notes?: string;
      stepUpPassword?: string;
    },
    sid?: string
  ) {
    const snap = this.store.read();
    const snapActor = snap.users.find((u) => u.id === actorId);
    if (!snapActor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
    if (!isPlatformAdmin(snapActor.role) || !snapActor.isRootSuperAdmin) {
      this.failAuthz(
        actorId,
        403,
        'ROOT_SUPER_ADMIN_ONLY',
        'Only the verified Root Platform Owner can generate Business Owner invitation codes.'
      );
    }

    const intendedEmail = input.intendedEmail?.trim().toLowerCase() || undefined;
    if (intendedEmail && (!intendedEmail.includes('@') || intendedEmail.length < 5)) {
      throw new ApiHttpError(400, 'INVALID_EMAIL', 'Intended business email must be valid.');
    }

    const created = await this.store.update((db) => {
      this.ensureSecurityCollections(db);
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor || !isPlatformAdmin(actor.role) || !actor.isRootSuperAdmin) {
        throw new ApiHttpError(403, 'ROOT_SUPER_ADMIN_ONLY', 'Root Platform Owner required.');
      }
      this.assertSuperAdminStepUp(db, actor, sid, input.stepUpPassword);

      let targetOrg: OrganizationRecord | undefined;
      if (input.organizationId?.trim()) {
        targetOrg = db.organizations.find((o) => o.id === input.organizationId!.trim());
        if (!targetOrg || targetOrg.id === actor.organizationId) {
          throw new ApiHttpError(404, 'ORG_NOT_FOUND', 'Target customer organization not found.');
        }
      }
      const targetSub = targetOrg
        ? (db.subscriptions ?? []).find((s) => s.organizationId === targetOrg!.id)
        : undefined;

      const rawCode = generateReadableAccessCode('BIZ');
      const normalizedCode = normalizeAccessCode(rawCode);
      const rawToken = generateOpaqueToken(24);
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const expiresInDays = Math.max(1, Math.min(365, Math.round(Number(input.expiresInDays) || 14)));
      const expiresAt = new Date(nowMs + expiresInDays * 86_400_000).toISOString();
      const maxUses = Math.max(1, Math.min(500, Math.round(Number(input.maxUses) || 1)));

      const record: BusinessOnboardingInviteRecord = {
        id: generateId('binv'),
        codeHash: hashOpaqueSecret(normalizedCode),
        tokenHash: hashOpaqueSecret(rawToken),
        codeEncrypted: encryptOpaqueSecret(rawCode),
        tokenEncrypted: encryptOpaqueSecret(rawToken),
        codePreview: `${rawCode.slice(0, 8)}-••••`,
        targetOrganizationId: targetOrg?.id,
        targetOrganizationName: targetOrg?.name,
        intendedCompanyName: targetOrg?.name ?? (input.intendedCompanyName?.trim() || undefined),
        intendedEmail,
        planTier:
          targetSub?.planTier ??
          (input.planTier === 'starter' || input.planTier === 'growth' || input.planTier === 'enterprise'
            ? input.planTier
            : undefined),
        seatLimit:
          targetOrg?.seatLimit ??
          (typeof input.seatLimit === 'number' && Number.isFinite(input.seatLimit)
            ? Math.max(5, Math.min(25_000, Math.round(input.seatLimit)))
            : undefined),
        maxUses,
        usedCount: 0,
        redeemedRegistrations: [],
        status: 'pending',
        expiresAt,
        createdById: actor.id,
        createdByName: actor.displayName,
        createdAt: nowIso,
        notes: input.notes?.trim() || undefined,
      };
      db.businessOnboardingInvites!.unshift(record);

      appendAudit(
        db,
        actor,
        'PLATFORM_BUSINESS_INVITE_CREATED',
        `Issued Business Owner invite ${record.codePreview}${record.targetOrganizationId ? ` bound to org ${record.targetOrganizationName} (${record.targetOrganizationId})` : record.intendedCompanyName ? ` for ${record.intendedCompanyName}` : ''} (maxUses=${maxUses})`,
        actor.organizationId,
        record.id,
        { resourceType: 'business_invite' }
      );

      return {
        invite: this.sanitizeBusinessOnboardingInvite(db, record, nowMs),
        code: rawCode,
        token: rawToken,
      };
    });

    return {
      ...created,
      overview: this.getPlatformControlOverview(actorId),
    };
  }

  async revokeBusinessOnboardingInvite(
    actorId: string,
    inviteId: string,
    stepUpPassword?: string,
    sid?: string
  ) {
    const snap = this.store.read();
    const snapActor = snap.users.find((u) => u.id === actorId);
    if (!snapActor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
    if (!isPlatformAdmin(snapActor.role) || !snapActor.isRootSuperAdmin) {
      this.failAuthz(actorId, 403, 'ROOT_SUPER_ADMIN_ONLY', 'Root Platform Owner access required.');
    }

    await this.store.update((db) => {
      this.ensureSecurityCollections(db);
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor || !isPlatformAdmin(actor.role) || !actor.isRootSuperAdmin) {
        throw new ApiHttpError(403, 'ROOT_SUPER_ADMIN_ONLY', 'Root Platform Owner required.');
      }
      this.assertSuperAdminStepUp(db, actor, sid, stepUpPassword);
      const inv = db.businessOnboardingInvites!.find((i) => i.id === inviteId);
      if (!inv) {
        throw new ApiHttpError(404, 'BUSINESS_INVITE_NOT_FOUND', 'Business onboarding invitation not found.');
      }
      const nowIso = new Date().toISOString();
      inv.status = 'revoked';
      inv.revokedAt = nowIso;
      inv.revokedById = actor.id;

      appendAudit(
        db,
        actor,
        'PLATFORM_BUSINESS_INVITE_REVOKED',
        `Revoked business onboarding invite ${inv.codePreview}`,
        actor.organizationId,
        inv.id,
        { resourceType: 'business_invite' }
      );
    });

    return this.getPlatformControlOverview(actorId);
  }

  async regenerateBusinessOnboardingInvite(
    actorId: string,
    inviteId: string,
    stepUpPassword?: string,
    sid?: string
  ) {
    const snap = this.store.read();
    const snapActor = snap.users.find((u) => u.id === actorId);
    if (!snapActor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
    if (!isPlatformAdmin(snapActor.role) || !snapActor.isRootSuperAdmin) {
      this.failAuthz(actorId, 403, 'ROOT_SUPER_ADMIN_ONLY', 'Root Platform Owner access required.');
    }

    const regenerated = await this.store.update((db) => {
      this.ensureSecurityCollections(db);
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor || !isPlatformAdmin(actor.role) || !actor.isRootSuperAdmin) {
        throw new ApiHttpError(403, 'ROOT_SUPER_ADMIN_ONLY', 'Root Platform Owner required.');
      }
      this.assertSuperAdminStepUp(db, actor, sid, stepUpPassword);
      const oldInv = db.businessOnboardingInvites!.find((i) => i.id === inviteId);
      if (!oldInv) {
        throw new ApiHttpError(404, 'BUSINESS_INVITE_NOT_FOUND', 'Business onboarding invitation not found.');
      }

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      if (oldInv.status !== 'revoked') {
        oldInv.status = 'revoked';
        oldInv.revokedAt = nowIso;
        oldInv.revokedById = actor.id;
      }

      const rawCode = generateReadableAccessCode('BIZ');
      const rawToken = generateOpaqueToken(24);
      const originalSpanMs = Math.max(86_400_000, Date.parse(oldInv.expiresAt) - Date.parse(oldInv.createdAt));
      const newExpiresAt = new Date(nowMs + Math.min(365 * 86_400_000, originalSpanMs)).toISOString();

      const fresh: BusinessOnboardingInviteRecord = {
        id: generateId('binv'),
        codeHash: hashOpaqueSecret(normalizeAccessCode(rawCode)),
        tokenHash: hashOpaqueSecret(rawToken),
        codeEncrypted: encryptOpaqueSecret(rawCode),
        tokenEncrypted: encryptOpaqueSecret(rawToken),
        codePreview: `${rawCode.slice(0, 8)}-••••`,
        targetOrganizationId: oldInv.targetOrganizationId,
        targetOrganizationName: oldInv.targetOrganizationName,
        intendedCompanyName: oldInv.intendedCompanyName,
        intendedEmail: oldInv.intendedEmail,
        planTier: oldInv.planTier,
        seatLimit: oldInv.seatLimit,
        maxUses: oldInv.maxUses,
        usedCount: 0,
        redeemedRegistrations: [],
        status: 'pending',
        expiresAt: newExpiresAt,
        createdById: actor.id,
        createdByName: actor.displayName,
        createdAt: nowIso,
        notes: oldInv.notes,
      };
      db.businessOnboardingInvites!.unshift(fresh);

      appendAudit(
        db,
        actor,
        'PLATFORM_BUSINESS_INVITE_REGENERATED',
        `Regenerated business invite ${oldInv.codePreview} -> ${fresh.codePreview}`,
        actor.organizationId,
        fresh.id,
        { resourceType: 'business_invite' }
      );

      return {
        invite: this.sanitizeBusinessOnboardingInvite(db, fresh, nowMs),
        code: rawCode,
        token: rawToken,
      };
    });

    return {
      ...regenerated,
      overview: this.getPlatformControlOverview(actorId),
    };
  }

  private resolveMatchingBusinessInvite(
    db: FocusDatabaseSchema,
    rawCodeOrToken: string
  ): BusinessOnboardingInviteRecord {
    const clean = (rawCodeOrToken ?? '').trim();
    if (!clean || clean.length < 6) {
      throw new ApiHttpError(400, 'INVALID_BUSINESS_INVITE', 'A valid business invitation code or link is required.');
    }
    const norm = normalizeAccessCode(clean);
    const inv = (db.businessOnboardingInvites ?? []).find(
      (item) => verifyOpaqueSecret(norm, item.codeHash) || verifyOpaqueSecret(clean, item.tokenHash)
    );
    if (!inv) {
      throw new ApiHttpError(404, 'INVALID_BUSINESS_INVITE', 'Business onboarding invitation not found.');
    }
    if (inv.status === 'revoked' || inv.revokedAt) {
      throw new ApiHttpError(410, 'BUSINESS_INVITE_REVOKED', 'This business onboarding invitation has been revoked.');
    }
    if (Date.parse(inv.expiresAt) <= Date.now()) {
      throw new ApiHttpError(410, 'BUSINESS_INVITE_EXPIRED', 'This business onboarding invitation has expired.');
    }
    if (inv.usedCount >= inv.maxUses) {
      throw new ApiHttpError(410, 'BUSINESS_INVITE_EXHAUSTED', 'This business onboarding invitation has reached its maximum usage limit.');
    }
    return inv;
  }

  previewBusinessOnboardingInvite(rawCodeOrToken: string) {
    const db = this.store.read();
    const inv = this.resolveMatchingBusinessInvite(db, rawCodeOrToken);
    return {
      valid: true,
      id: inv.id,
      codePreview: inv.codePreview,
      targetOrganizationId: inv.targetOrganizationId,
      targetOrganizationName: inv.targetOrganizationName,
      intendedCompanyName: inv.targetOrganizationName ?? inv.intendedCompanyName,
      intendedEmail: inv.intendedEmail,
      planTier: inv.planTier,
      seatLimit: inv.seatLimit,
      expiresAt: inv.expiresAt,
      remainingUses: Math.max(0, inv.maxUses - inv.usedCount),
      trialEnabled: db.platformSettings?.trialEnabled ?? true,
      defaultTrialDays: db.platformSettings?.defaultTrialDays ?? 14,
    };
  }

  async registerWithBusinessInvite(input: {
    codeOrToken: string;
    organizationId?: string;
    businessName?: string;
    ownerName: string;
    email: string;
    password: string;
    phoneNumber?: string;
    countryCode?: string;
    currency?: SupportedCurrency;
    timezone?: string;
    planTier?: SubscriptionPlanTier;
    billingCycle?: SubscriptionBillingCycle;
    seatLimit?: number;
    startTrial?: boolean;
    paymentConfirmed?: boolean;
    role?: string;
    isRootSuperAdmin?: boolean;
  }) {
    if (
      input.isRootSuperAdmin === true ||
      (input.role !== undefined && input.role !== 'work:owner')
    ) {
      throw new ApiHttpError(
        403,
        'PRIVILEGE_ESCALATION_DENIED',
        'Platform business invitations grant work:owner inside a single isolated workspace only.'
      );
    }
    const cleanEmailInput = (input.email ?? '').trim().toLowerCase();
    if (isReservedRootOwnerEmail(cleanEmailInput)) {
      throw new ApiHttpError(
        403,
        'RESERVED_ROOT_OWNER_EMAIL',
        'The official Root Platform Owner email cannot be claimed via Business Owner invitation redemption.'
      );
    }
    this.syncSubscriptionsIfNeeded();
    const created = await this.store.update((db) => {
      this.ensureSecurityCollections(db);
      const inv = this.resolveMatchingBusinessInvite(db, input.codeOrToken);
      const cleanEmail = cleanEmailInput;
      if (inv.intendedEmail && cleanEmail !== inv.intendedEmail.toLowerCase()) {
        throw new ApiHttpError(
          403,
          'INVITE_EMAIL_MISMATCH',
          `This invitation is restricted to ${inv.intendedEmail}.`
        );
      }

      // Case A: Organization-bound Business Owner invitation code (strictly binds to ONE pre-created organization)
      if (inv.targetOrganizationId) {
        if (input.organizationId && input.organizationId.trim() !== inv.targetOrganizationId) {
          throw new ApiHttpError(
            403,
            'ORG_BINDING_MISMATCH',
            'This Business Owner invitation code is strictly bound to its assigned organization and cannot be redirected.'
          );
        }
        const boundOrg = db.organizations.find((o) => o.id === inv.targetOrganizationId);
        if (!boundOrg) {
          throw new ApiHttpError(404, 'ORG_NOT_FOUND', 'The organization bound to this invitation no longer exists.');
        }
        const ownerName = (input.ownerName ?? '').trim();
        const pwCheck = validatePasswordStrength(input.password ?? '');
        if (ownerName.length < 2) {
          throw new ApiHttpError(400, 'INVALID_NAME', 'Business Owner full name must be at least 2 characters.');
        }
        if (!cleanEmail.includes('@') || cleanEmail.length < 5) {
          throw new ApiHttpError(400, 'INVALID_EMAIL', 'Please enter a valid work email address.');
        }
        if (!pwCheck.valid) {
          throw new ApiHttpError(400, 'WEAK_PASSWORD', pwCheck.message ?? 'Password does not meet security requirements.');
        }
        if (db.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
          throw new ApiHttpError(409, 'EMAIL_EXISTS', 'An account with this email already exists.');
        }

        const nowIso = new Date().toISOString();
        const defaultStructure = db.structures.find((s) => s.organizationId === boundOrg.id && s.active);
        const ownerUser: UserAccountRecord = {
          id: generateId('usr'),
          email: cleanEmail,
          passwordHash: hashPassword(input.password ?? ''),
          displayName: ownerName,
          phoneNumber: input.phoneNumber?.trim() || undefined,
          domain: 'work',
          organizationId: boundOrg.id,
          role: 'work:owner',
          isRootSuperAdmin: false,
          structureId: defaultStructure?.id,
          status: 'active',
          mustSetPassword: false,
          coinsBalance: boundOrg.pointsConfig.welcomeBonus,
          lifetimeCoinsEarned: boundOrg.pointsConfig.welcomeBonus,
          streakDays: 1,
          todayFocusedMinutes: 0,
          weeklyFocusedMinutes: 0,
          monthlyFocusedMinutes: 0,
          xpPoints: 100,
          level: 1,
          preferences: {
            dailyGoalMinutes: 90,
            weeklyGoalMinutes: 450,
            gentleBreakReminder: true,
            dailyGoalCelebration: true,
            weeklyDigestSummary: true,
            calmVisualDefault: false,
          },
          createdAt: nowIso,
        };
        db.users.push(ownerUser);

        boundOrg.adminName = ownerUser.displayName;
        boundOrg.adminEmail = ownerUser.email;
        if (input.phoneNumber?.trim()) {
          boundOrg.contactPhone = input.phoneNumber.trim();
        }
        const sub = (db.subscriptions ?? []).find((s) => s.organizationId === boundOrg.id);
        if (sub) {
          sub.adminUserId = ownerUser.id;
          sub.adminName = ownerUser.displayName;
          sub.contactEmail = ownerUser.email;
          if (input.phoneNumber?.trim()) sub.contactPhone = input.phoneNumber.trim();
          sub.invitedByPlatformCodeId = inv.id;
          sub.updatedAt = nowIso;
        }
        if (defaultStructure && !defaultStructure.leadUserId) {
          defaultStructure.leadUserId = ownerUser.id;
        }
        syncStructureParticipantCounts(db, boundOrg.id);

        inv.usedCount += 1;
        inv.redeemedRegistrations.push({
          organizationId: boundOrg.id,
          organizationName: boundOrg.name,
          ownerUserId: ownerUser.id,
          ownerName: ownerUser.displayName,
          ownerEmail: ownerUser.email,
          redeemedAt: nowIso,
        });
        if (inv.usedCount >= inv.maxUses) {
          inv.status = 'accepted';
        }

        appendAudit(
          db,
          ownerUser,
          'PLATFORM_BUSINESS_INVITE_REDEEMED',
          `${ownerUser.displayName} (${ownerUser.email}) redeemed org-bound Business Owner code ${inv.codePreview} into ${boundOrg.name} (${boundOrg.id})`,
          boundOrg.id,
          inv.id,
          { resourceType: 'business_invite' }
        );
        this.rebuildTenantIndexes(db);
        const { token } = this.issueServerSession(db, ownerUser);
        return { userId: ownerUser.id, orgId: boundOrg.id, token };
      }

      // Case B: Unbound Business Onboarding invite (provisions a brand-new isolated organization)
      const isTrial = Boolean(input.startTrial);
      const provisioned = this.provisionBusinessWorkspaceInDb(db, {
        businessName: (input.businessName ?? inv.intendedCompanyName ?? '').trim(),
        ownerName: input.ownerName ?? '',
        email: cleanEmail,
        password: input.password ?? '',
        phoneNumber: input.phoneNumber,
        countryCode: input.countryCode,
        currency: input.currency,
        timezone: input.timezone,
        planTier: inv.planTier ?? input.planTier,
        billingCycle: input.billingCycle,
        seatLimit: inv.seatLimit ?? input.seatLimit,
        isTrial,
        paymentConfirmed: isTrial ? false : input.paymentConfirmed ?? true,
        invitedByPlatformCodeId: inv.id,
      });

      const org = db.organizations.find((o) => o.id === provisioned.orgId)!;
      inv.usedCount += 1;
      inv.redeemedRegistrations.push({
        organizationId: org.id,
        organizationName: org.name,
        ownerUserId: provisioned.userId,
        ownerName: (input.ownerName ?? '').trim() || cleanEmail,
        ownerEmail: cleanEmail,
        redeemedAt: new Date().toISOString(),
      });
      if (inv.usedCount >= inv.maxUses) {
        inv.status = 'accepted';
      }
      return provisioned;
    });

    return {
      token: created.token,
      workspace: this.getWorkspaceForUser(created.userId),
    };
  }

  listOrgAccessCodes(actorId: string, requestedOrgId?: string): OrgAccessCodeSummary[] {
    const db = this.store.read();
    const actor = db.users.find((u) => u.id === actorId);
    if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
    this.assertNotPlatformOwnerOnCustomerOps(actor, 'organization employee invitation codes', requestedOrgId);
    const orgId = this.resolveEffectiveOrgIdChecked(actor, requestedOrgId);
    const canView =
      isBusinessOwner(actor.role) ||
      actor.role === 'work:manager' ||
      actor.role === 'work:branch_admin' ||
      hasOrgAdminPermission(actor, 'manage_users') ||
      hasGranularPermission(actor, 'users:invite') ||
      Boolean(actor.customPermissions?.delegation?.canGenerateEmployeeCodes);
    if (!canView) {
      this.failAuthz(actorId, 403, 'PERMISSION_DENIED', 'Permission to manage organization invitation codes is required.');
    }

    const isOrgAdmin = isBusinessOwner(actor.role) || (isFullOrgAdmin(actor.role) && !actor.customPermissions?.teamScopedOnly);
    const authorizedIds = getAuthorizedStructureIds(db, actor, orgId);
    const nowMs = Date.now();
    return (db.orgAccessCodes ?? [])
      .filter((c) => {
        if (c.organizationId !== orgId) return false;
        if (isOrgAdmin) return true;
        return c.codeType === 'employee' && (!c.structureId || authorizedIds.includes(c.structureId) || c.createdById === actor.id);
      })
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map((c) => this.sanitizeOrgAccessCode(db, c, nowMs));
  }

  async createOrgAccessCode(
    actorId: string,
    input: {
      codeType: 'manager' | 'employee';
      label?: string;
      structureId?: string;
      presetPermissions?: GranularPermissionKey[];
      delegation?: ManagerDelegationFlags;
      permissionTemplateId?: string;
      maxUses?: number;
      expiresInDays?: number;
      targetOrgId?: string;
    }
  ) {
    const codeType = input.codeType === 'manager' ? 'manager' : 'employee';
    const created = await this.store.update((db) => {
      this.ensureSecurityCollections(db);
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
      this.assertNotPlatformOwnerOnCustomerOps(actor, 'organization employee invitation codes', input.targetOrgId);
      const orgId = this.resolveEffectiveOrgIdChecked(actor, input.targetOrgId);
      const org = db.organizations.find((o) => o.id === orgId);
      if (!org) throw new ApiHttpError(404, 'ORG_NOT_FOUND', 'Organization not found.');
      assertOrganizationAccessAllowed(db, actor, Date.now());

      const isOwnerOrPlatform = isPlatformAdmin(actor.role) || isBusinessOwner(actor.role);
      const isOrgAdmin = isOwnerOrPlatform || (isFullOrgAdmin(actor.role) && !actor.customPermissions?.teamScopedOnly);
      const canManageUsers = hasOrgAdminPermission(actor, 'manage_users') || hasGranularPermission(actor, 'users:invite');
      const delegatedGen = Boolean(actor.customPermissions?.delegation?.canGenerateEmployeeCodes);

      if (codeType === 'manager') {
        if (!isOwnerOrPlatform && !(isOrgAdmin && canManageUsers)) {
          this.failAuthz(
            actor.id,
            403,
            'PRIVILEGE_ESCALATION_DENIED',
            'Only Business Owners or authorized Organization Admins can generate Manager invitation codes.'
          );
        }
      } else {
        if (!isOwnerOrPlatform && !canManageUsers && !delegatedGen) {
          this.failAuthz(
            actor.id,
            403,
            'PERMISSION_DENIED',
            'Invitation or delegated manager permission is required to generate Employee codes.'
          );
        }
      }

      const authorizedIds = getAuthorizedStructureIds(db, actor, org.id);
      let validStructureId: string | undefined;
      if (input.structureId) {
        const unit = db.structures.find((s) => s.id === input.structureId && s.organizationId === org.id);
        if (!unit) {
          throw new ApiHttpError(400, 'INVALID_STRUCTURE', 'Selected team or department does not belong to this organization.');
        }
        if (!isOrgAdmin && !authorizedIds.includes(unit.id)) {
          this.failAuthz(actor.id, 403, 'CLASSROOM_SCOPE_DENIED', 'Managers can only create access codes for their own assigned teams.');
        }
        validStructureId = unit.id;
      } else if (!isOrgAdmin) {
        validStructureId = actor.structureId ?? authorizedIds[0];
      }

      const presetPerms = sanitizeGranularPermissions(input.presetPermissions ?? []);
      const actorEff = new Set(computeEffectiveUserPermissions(actor).effective);
      if (!isOwnerOrPlatform) {
        for (const p of presetPerms) {
          if (!actorEff.has(p)) {
            this.failAuthz(
              actor.id,
              403,
              'PRIVILEGE_ESCALATION_DENIED',
              `Cannot pre-grant permission "${p}" because your account does not hold it.`
            );
          }
        }
      }

      const cleanDelegation = codeType === 'manager' && isOwnerOrPlatform ? sanitizeDelegationFlags(input.delegation) : undefined;
      const rawCode = generateReadableAccessCode(codeType === 'manager' ? 'MGR' : 'EMP');
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const expiresInDays = Math.max(1, Math.min(365, Math.round(Number(input.expiresInDays) || 30)));
      const maxUses = Math.max(1, Math.min(5000, Math.round(Number(input.maxUses) || 25)));

      const codeRec: OrgAccessCodeRecord = {
        id: generateId('acode'),
        organizationId: org.id,
        codeType,
        codeHash: hashOpaqueSecret(normalizeAccessCode(rawCode)),
        codeEncrypted: encryptOpaqueSecret(rawCode),
        codePreview: `${rawCode.slice(0, 8)}-••••`,
        label:
          input.label?.trim() ||
          (codeType === 'manager' ? 'Department Manager Onboarding' : 'Employee Onboarding Code'),
        assignedRole: codeType === 'manager' ? 'work:manager' : 'work:employee',
        structureId: validStructureId,
        presetPermissions: presetPerms,
        delegation: cleanDelegation,
        permissionTemplateId: input.permissionTemplateId?.trim() || undefined,
        maxUses,
        usedCount: 0,
        joinedUsers: [],
        status: 'active',
        expiresAt: new Date(nowMs + expiresInDays * 86_400_000).toISOString(),
        createdById: actor.id,
        createdByName: actor.displayName,
        createdAt: nowIso,
      };
      db.orgAccessCodes!.unshift(codeRec);

      appendAudit(
        db,
        actor,
        'ORG_ACCESS_CODE_CREATED',
        `Created ${codeType.toUpperCase()} invitation code ${codeRec.codePreview} ("${codeRec.label}", maxUses=${maxUses})`,
        org.id,
        codeRec.id,
        { resourceType: 'org_access_code' }
      );

      return {
        accessCode: this.sanitizeOrgAccessCode(db, codeRec, nowMs),
        code: rawCode,
      };
    });

    return {
      ...created,
      workspace: this.getWorkspaceForUser(actorId, input.targetOrgId),
    };
  }

  async revokeOrgAccessCode(actorId: string, codeId: string, requestedOrgId?: string) {
    await this.store.update((db) => {
      this.ensureSecurityCollections(db);
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
      const orgId = this.resolveEffectiveOrgIdChecked(actor, requestedOrgId);
      const codeRec = db.orgAccessCodes!.find((c) => c.id === codeId && c.organizationId === orgId);
      if (!codeRec) {
        throw new ApiHttpError(404, 'ACCESS_CODE_NOT_FOUND', 'Organization invitation code not found.');
      }
      const isOwnerOrPlatform = isPlatformAdmin(actor.role) || isBusinessOwner(actor.role);
      const isOrgAdmin = isOwnerOrPlatform || (isFullOrgAdmin(actor.role) && !actor.customPermissions?.teamScopedOnly);
      const canManage = hasOrgAdminPermission(actor, 'manage_users') || hasGranularPermission(actor, 'users:invite');
      const delegated = Boolean(actor.customPermissions?.delegation?.canGenerateEmployeeCodes);
      if (codeRec.codeType === 'manager' && !isOwnerOrPlatform && !(isOrgAdmin && canManage)) {
        this.failAuthz(actor.id, 403, 'PRIVILEGE_ESCALATION_DENIED', 'Insufficient permission to revoke Manager codes.', codeId);
      }
      if (!isOrgAdmin && !canManage && !delegated) {
        this.failAuthz(actor.id, 403, 'PERMISSION_DENIED', 'Permission required to revoke access codes.', codeId);
      }
      if (!isOrgAdmin && codeRec.structureId) {
        const authorizedIds = getAuthorizedStructureIds(db, actor, orgId);
        if (!authorizedIds.includes(codeRec.structureId) && codeRec.createdById !== actor.id) {
          this.failAuthz(actor.id, 403, 'CLASSROOM_SCOPE_DENIED', 'Cannot revoke codes belonging to other teams.', codeId);
        }
      }

      codeRec.status = 'revoked';
      codeRec.revokedAt = new Date().toISOString();
      codeRec.revokedById = actor.id;

      appendAudit(
        db,
        actor,
        'ORG_ACCESS_CODE_REVOKED',
        `Revoked ${codeRec.codeType.toUpperCase()} invitation code ${codeRec.codePreview}`,
        orgId,
        codeRec.id,
        { resourceType: 'org_access_code' }
      );
    });
    return this.getWorkspaceForUser(actorId, requestedOrgId);
  }

  async regenerateOrgAccessCode(actorId: string, codeId: string, requestedOrgId?: string) {
    const regenerated = await this.store.update((db) => {
      this.ensureSecurityCollections(db);
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
      const orgId = this.resolveEffectiveOrgIdChecked(actor, requestedOrgId);
      const oldRec = db.orgAccessCodes!.find((c) => c.id === codeId && c.organizationId === orgId);
      if (!oldRec) {
        throw new ApiHttpError(404, 'ACCESS_CODE_NOT_FOUND', 'Organization invitation code not found.');
      }

      const isOwnerOrPlatform = isPlatformAdmin(actor.role) || isBusinessOwner(actor.role);
      const isOrgAdmin = isOwnerOrPlatform || (isFullOrgAdmin(actor.role) && !actor.customPermissions?.teamScopedOnly);
      const canManage = hasOrgAdminPermission(actor, 'manage_users') || hasGranularPermission(actor, 'users:invite');
      const delegated = Boolean(actor.customPermissions?.delegation?.canGenerateEmployeeCodes);
      if (oldRec.codeType === 'manager' && !isOwnerOrPlatform && !(isOrgAdmin && canManage)) {
        this.failAuthz(actor.id, 403, 'PRIVILEGE_ESCALATION_DENIED', 'Insufficient permission to regenerate Manager codes.', codeId);
      }
      if (!isOrgAdmin && !canManage && !delegated) {
        this.failAuthz(actor.id, 403, 'PERMISSION_DENIED', 'Permission required to regenerate access codes.', codeId);
      }
      if (!isOrgAdmin && oldRec.structureId) {
        const authorizedIds = getAuthorizedStructureIds(db, actor, orgId);
        if (!authorizedIds.includes(oldRec.structureId) && oldRec.createdById !== actor.id) {
          this.failAuthz(actor.id, 403, 'CLASSROOM_SCOPE_DENIED', 'Cannot regenerate codes belonging to other teams.', codeId);
        }
      }

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      if (oldRec.status !== 'revoked') {
        oldRec.status = 'revoked';
        oldRec.revokedAt = nowIso;
        oldRec.revokedById = actor.id;
      }

      const rawCode = generateReadableAccessCode(oldRec.codeType === 'manager' ? 'MGR' : 'EMP');
      const spanMs = Math.max(86_400_000, Date.parse(oldRec.expiresAt) - Date.parse(oldRec.createdAt));
      const fresh: OrgAccessCodeRecord = {
        ...oldRec,
        id: generateId('acode'),
        codeHash: hashOpaqueSecret(normalizeAccessCode(rawCode)),
        codeEncrypted: encryptOpaqueSecret(rawCode),
        codePreview: `${rawCode.slice(0, 8)}-••••`,
        usedCount: 0,
        joinedUsers: [],
        status: 'active',
        expiresAt: new Date(nowMs + Math.min(365 * 86_400_000, spanMs)).toISOString(),
        createdById: actor.id,
        createdByName: actor.displayName,
        createdAt: nowIso,
        revokedAt: undefined,
        revokedById: undefined,
      };
      db.orgAccessCodes!.unshift(fresh);

      appendAudit(
        db,
        actor,
        'ORG_ACCESS_CODE_REGENERATED',
        `Regenerated ${fresh.codeType.toUpperCase()} invitation code ${oldRec.codePreview} -> ${fresh.codePreview}`,
        orgId,
        fresh.id,
        { resourceType: 'org_access_code' }
      );

      return {
        accessCode: this.sanitizeOrgAccessCode(db, fresh, nowMs),
        code: rawCode,
      };
    });

    return {
      ...regenerated,
      workspace: this.getWorkspaceForUser(actorId, requestedOrgId),
    };
  }

  private resolveMatchingOrgAccessCode(
    db: FocusDatabaseSchema,
    rawCode: string
  ): { codeRec: OrgAccessCodeRecord; org: OrganizationRecord } {
    const clean = normalizeAccessCode(rawCode ?? '');
    if (!clean || clean.length < 6) {
      throw new ApiHttpError(400, 'INVALID_ACCESS_CODE', 'Please enter a valid organization invitation code.');
    }
    const codeRec = (db.orgAccessCodes ?? []).find((c) => verifyOpaqueSecret(clean, c.codeHash));
    if (!codeRec) {
      throw new ApiHttpError(404, 'INVALID_ACCESS_CODE', 'Invitation code not found.');
    }
    if (codeRec.status === 'revoked' || codeRec.revokedAt) {
      throw new ApiHttpError(410, 'ACCESS_CODE_REVOKED', 'This organization invitation code has been revoked.');
    }
    if (Date.parse(codeRec.expiresAt) <= Date.now()) {
      throw new ApiHttpError(410, 'ACCESS_CODE_EXPIRED', 'This organization invitation code has expired.');
    }
    if (codeRec.usedCount >= codeRec.maxUses) {
      throw new ApiHttpError(410, 'ACCESS_CODE_EXHAUSTED', 'This organization invitation code has reached its usage limit.');
    }
    const org = db.organizations.find((o) => o.id === codeRec.organizationId && o.domain === 'work');
    if (!org) {
      throw new ApiHttpError(404, 'ORG_NOT_FOUND', 'Target business organization no longer exists.');
    }
    const orgSub = (db.subscriptions ?? []).find((s) => s.organizationId === org.id);
    if (
      org.accessBlocked ||
      orgSub?.accessBlocked ||
      org.subscriptionStatus === 'suspended' ||
      org.subscriptionStatus === 'cancelled' ||
      org.subscriptionStatus === 'expired'
    ) {
      throw new ApiHttpError(
        403,
        'ORG_ACCESS_BLOCKED',
        'Organization onboarding is unavailable while the company subscription is inactive.'
      );
    }
    return { codeRec, org };
  }

  previewOrgAccessCode(rawCode: string) {
    this.syncSubscriptionsIfNeeded();
    const db = this.store.read();
    const { codeRec, org } = this.resolveMatchingOrgAccessCode(db, rawCode);
    const struct = codeRec.structureId
      ? db.structures.find((s) => s.id === codeRec.structureId && s.organizationId === org.id)
      : undefined;
    return {
      valid: true,
      id: codeRec.id,
      organizationId: org.id,
      organizationName: org.name,
      codeType: codeRec.codeType,
      assignedRole: codeRec.assignedRole,
      label: codeRec.label,
      structureId: struct?.id,
      structureName: struct?.name,
      expiresAt: codeRec.expiresAt,
      remainingUses: Math.max(0, codeRec.maxUses - codeRec.usedCount),
    };
  }

  async registerWithOrgAccessCode(input: {
    code: string;
    displayName: string;
    email: string;
    password: string;
    phoneNumber?: string;
    role?: string;
    organizationId?: string;
  }) {
    if (input.role !== undefined) {
      throw new ApiHttpError(
        403,
        'PRIVILEGE_ESCALATION_DENIED',
        'Role is assigned automatically by the organization invitation code and cannot be overridden.'
      );
    }
    const displayName = (input.displayName ?? '').trim();
    const email = (input.email ?? '').trim().toLowerCase();
    if (isReservedRootOwnerEmail(email)) {
      throw new ApiHttpError(
        403,
        'RESERVED_ROOT_OWNER_EMAIL',
        'The official Root Platform Owner email cannot be claimed via organization invitation codes.'
      );
    }
    const pwCheck = validatePasswordStrength(input.password ?? '');
    if (displayName.length < 2) {
      throw new ApiHttpError(400, 'INVALID_NAME', 'Full name must be at least 2 characters.');
    }
    if (!email.includes('@') || email.length < 5) {
      throw new ApiHttpError(400, 'INVALID_EMAIL', 'Please enter a valid work email address.');
    }
    if (!pwCheck.valid) {
      throw new ApiHttpError(400, 'WEAK_PASSWORD', pwCheck.message ?? 'Password does not meet security requirements.');
    }

    this.syncSubscriptionsIfNeeded();
    const joined = await this.store.update((db) => {
      this.ensureSecurityCollections(db);
      const { codeRec, org } = this.resolveMatchingOrgAccessCode(db, input.code ?? '');
      if (db.users.some((u) => u.email.toLowerCase() === email)) {
        throw new ApiHttpError(409, 'EMAIL_EXISTS', 'An account with this email already exists.');
      }
      const effectiveSeatLimit = this.getEffectiveSeatLimit(db, org);
      if (this.countOccupiedSeats(db, org.id) >= effectiveSeatLimit) {
        throw new ApiHttpError(
          403,
          'SEAT_LIMIT_EXCEEDED',
          `Seat limit (${effectiveSeatLimit}) reached for ${org.name}. Contact your company administrator.`
        );
      }

      const assignedRole: 'work:manager' | 'work:employee' =
        codeRec.codeType === 'manager' ? 'work:manager' : 'work:employee';
      const defaultStructure =
        (codeRec.structureId
          ? db.structures.find((s) => s.id === codeRec.structureId && s.organizationId === org.id)
          : undefined) ??
        db.structures.find((s) => s.organizationId === org.id && s.active && s.structureType !== 'storefront') ??
        db.structures.find((s) => s.organizationId === org.id && s.active);

      const now = new Date().toISOString();
      const welcomeCoins = org.pointsConfig.welcomeBonus;
      const cleanPresets = sanitizeGranularPermissions(codeRec.presetPermissions ?? []);
      const customPermissions: UserCustomPermissions | undefined =
        cleanPresets.length > 0 || codeRec.delegation || codeRec.permissionTemplateId
          ? {
              granted: cleanPresets,
              restricted: [],
              templateId: codeRec.permissionTemplateId,
              delegation: assignedRole === 'work:manager' ? codeRec.delegation : undefined,
              updatedAt: now,
              updatedById: codeRec.createdById,
            }
          : undefined;

      const newUser: UserAccountRecord = {
        id: generateId('usr'),
        email,
        passwordHash: hashPassword(input.password),
        displayName,
        phoneNumber: input.phoneNumber?.trim() || undefined,
        domain: 'work',
        organizationId: org.id,
        role: assignedRole,
        customPermissions,
        structureId: defaultStructure?.id,
        status: 'active',
        mustSetPassword: false,
        coinsBalance: welcomeCoins,
        lifetimeCoinsEarned: welcomeCoins,
        streakDays: 1,
        todayFocusedMinutes: 0,
        weeklyFocusedMinutes: 0,
        monthlyFocusedMinutes: 0,
        xpPoints: 100,
        level: 1,
        preferences: {
          dailyGoalMinutes: 90,
          weeklyGoalMinutes: 450,
          gentleBreakReminder: true,
          dailyGoalCelebration: true,
          weeklyDigestSummary: true,
          calmVisualDefault: false,
        },
        createdAt: now,
      };
      db.users.push(newUser);

      if (assignedRole === 'work:manager' && defaultStructure && !defaultStructure.leadUserId) {
        defaultStructure.leadUserId = newUser.id;
      }

      codeRec.usedCount += 1;
      codeRec.joinedUsers.push({
        userId: newUser.id,
        displayName: newUser.displayName,
        email: newUser.email,
        joinedAt: now,
      });

      appendLedger(db, {
        organizationId: org.id,
        domain: 'work',
        userId: newUser.id,
        userName: newUser.displayName,
        entryType: 'credit',
        source: 'welcome_bonus',
        amount: welcomeCoins,
        reason: `Joined via ${codeRec.codeType} access code (${codeRec.codePreview})`,
        actorId: newUser.id,
        actorName: newUser.displayName,
      });

      appendAudit(
        db,
        newUser,
        'ORG_ACCESS_CODE_REDEEMED',
        `${newUser.displayName} joined ${org.name} as ${assignedRole} using code ${codeRec.codePreview}`,
        org.id,
        codeRec.id,
        { resourceType: 'org_access_code' }
      );

      syncStructureParticipantCounts(db, org.id);
      this.rebuildTenantIndexes(db);
      const { token } = this.issueServerSession(db, newUser);
      return { userId: newUser.id, token };
    });

    return {
      token: joined.token,
      workspace: this.getWorkspaceForUser(joined.userId),
    };
  }

  async updateUserRoleTransition(
    actorId: string,
    targetUserId: string,
    input: {
      targetRole: 'work:employee' | 'work:manager' | 'work:admin' | 'work:branch_admin';
      structureId?: string | null;
      adminPermissions?: AdminPermissionKey[];
      reason?: string;
      targetOrgId?: string;
    }
  ) {
    const allowedRoles = new Set<AppRole>([
      'work:employee',
      'work:manager',
      'work:admin',
      'work:branch_admin',
    ]);
    if (!allowedRoles.has(input.targetRole)) {
      throw new ApiHttpError(
        400,
        'INVALID_ROLE_TRANSITION',
        'Role transitions support Employee, Manager, Branch Admin, and Company Admin.'
      );
    }

    await this.store.update((db) => {
      this.ensureSecurityCollections(db);
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
      this.assertNotPlatformOwnerOnCustomerOps(actor, 'organization role transitions', targetUserId);
      const orgId = this.resolveEffectiveOrgIdChecked(actor, input.targetOrgId);
      if (!isPlatformAdmin(actor.role)) {
        assertOrganizationAccessAllowed(db, actor, Date.now());
      }
      const target = db.users.find((u) => u.id === targetUserId);
      if (!target) throw new ApiHttpError(404, 'USER_NOT_FOUND', 'Target member not found.');
      if (!isPlatformAdmin(actor.role) && target.organizationId !== orgId) {
        this.failAuthz(actor.id, 403, 'CROSS_ORG_DENIED', 'Cross-organization role modifications denied.', targetUserId);
      }
      if (target.id === actor.id) {
        this.failAuthz(actor.id, 403, 'SELF_ROLE_CHANGE_DENIED', 'Users cannot promote or demote their own account.', targetUserId);
      }
      if (target.isRootSuperAdmin || target.role === 'platform:platform_admin') {
        this.failAuthz(actor.id, 403, 'ROOT_SUPER_ADMIN_PROTECTED', 'Platform Super Admin roles cannot be modified here.', targetUserId);
      }
      if (target.role === 'work:owner') {
        this.failAuthz(actor.id, 403, 'PRIVILEGE_ESCALATION_DENIED', 'Business Owner role cannot be changed by tenant transitions.', targetUserId);
      }

      const isOwnerOrPlatform = isPlatformAdmin(actor.role) || isBusinessOwner(actor.role);
      const isOrgAdmin = isOwnerOrPlatform || (isFullOrgAdmin(actor.role) && !actor.customPermissions?.teamScopedOnly);
      const canAssignRoleAdmin = isOrgAdmin && (hasOrgAdminPermission(actor, 'manage_users') || hasGranularPermission(actor, 'users:assign_roles'));
      const delegatedPromoteManager = Boolean(actor.customPermissions?.delegation?.canPromoteToManager);

      if (input.targetRole === 'work:admin') {
        if (!isOwnerOrPlatform) {
          this.failAuthz(
            actor.id,
            403,
            'PRIVILEGE_ESCALATION_DENIED',
            'Only Business Owners or Platform Super Admins can promote members to Company Admin.',
            targetUserId
          );
        }
        if (db.platformSettings?.allowManagerToAdminPromotion === false && !isPlatformAdmin(actor.role)) {
          this.failAuthz(
            actor.id,
            403,
            'MANAGER_TO_ADMIN_DISABLED',
            'Promotions to Company Admin are currently disabled by platform governance policy.',
            targetUserId
          );
        }
      } else if (canAssignRoleAdmin) {
        if (target.role === 'work:admin' && !isOwnerOrPlatform) {
          this.failAuthz(
            actor.id,
            403,
            'PRIVILEGE_ESCALATION_DENIED',
            'Only Business Owners can modify or demote a Company Admin.',
            targetUserId
          );
        }
      } else if (delegatedPromoteManager) {
        if (target.role !== 'work:employee' || input.targetRole !== 'work:manager') {
          this.failAuthz(
            actor.id,
            403,
            'PRIVILEGE_ESCALATION_DENIED',
            'Delegated managers may only promote an employee within their assigned team to Manager.',
            targetUserId
          );
        }
        const authorizedIds = getAuthorizedStructureIds(db, actor, orgId);
        if (!target.structureId || !authorizedIds.includes(target.structureId)) {
          this.failAuthz(
            actor.id,
            403,
            'CLASSROOM_SCOPE_DENIED',
            'Delegated managers cannot promote members outside their assigned teams.',
            targetUserId
          );
        }
      } else {
        this.failAuthz(
          actor.id,
          403,
          'PERMISSION_DENIED',
          'Role assignment permission is required to promote or demote members.',
          targetUserId
        );
      }

      if (input.structureId !== undefined) {
        if (input.structureId) {
          const unit = db.structures.find(
            (s) => s.id === input.structureId && s.organizationId === target.organizationId
          );
          if (!unit) {
            throw new ApiHttpError(400, 'INVALID_STRUCTURE', 'Selected team or department was not found.');
          }
          if (!isOrgAdmin) {
            const authorizedIds = getAuthorizedStructureIds(db, actor, orgId);
            if (!authorizedIds.includes(unit.id)) {
              this.failAuthz(actor.id, 403, 'CLASSROOM_SCOPE_DENIED', 'Cannot assign members to teams outside your scope.', targetUserId);
            }
          }
          target.structureId = unit.id;
        } else {
          target.structureId = undefined;
        }
      }

      const prevRole = target.role;
      target.role = input.targetRole;
      if (input.targetRole === 'work:admin') {
        target.adminPermissions =
          Array.isArray(input.adminPermissions) && input.adminPermissions.length > 0
            ? sanitizeAdminPermissions(input.adminPermissions)
            : [...DEFAULT_BUSINESS_ADMIN_PERMISSIONS];
      } else {
        delete target.adminPermissions;
      }

      if (input.targetRole === 'work:manager' && target.structureId) {
        const team = db.structures.find((s) => s.id === target.structureId && s.organizationId === target.organizationId);
        if (team && !team.leadUserId) {
          team.leadUserId = target.id;
        }
      }

      if (prevRole !== target.role) {
        this.revokeUserSessions(db, target.id, 'role_changed');
        pushNotification(
          db,
          target.id,
          target.organizationId,
          'Role Updated',
          `Your role was updated from ${prevRole} to ${target.role} by ${actor.displayName}.`,
          'system'
        );
      }

      syncStructureParticipantCounts(db, target.organizationId);
      const cleanReason = input.reason?.trim() ? ` (${input.reason.trim()})` : '';
      appendAudit(
        db,
        actor,
        'ADMIN_USER_ROLE_TRANSITION',
        `Transitioned ${target.displayName} (${target.email}) from ${prevRole} to ${target.role}${cleanReason}`,
        target.organizationId,
        target.id,
        { resourceType: 'user' }
      );
    });

    return this.getWorkspaceForUser(actorId, input.targetOrgId);
  }

  async updateUserCustomPermissions(
    actorId: string,
    targetUserId: string,
    input: {
      granted?: GranularPermissionKey[];
      restricted?: GranularPermissionKey[];
      templateId?: string | null;
      teamScopedOnly?: boolean;
      delegation?: ManagerDelegationFlags;
      targetOrgId?: string;
    }
  ) {
    await this.store.update((db) => {
      this.ensureSecurityCollections(db);
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
      this.assertNotPlatformOwnerOnCustomerOps(actor, 'organization permission matrix', targetUserId);
      const orgId = this.resolveEffectiveOrgIdChecked(actor, input.targetOrgId);
      if (!isPlatformAdmin(actor.role)) {
        assertOrganizationAccessAllowed(db, actor, Date.now());
      }
      const target = db.users.find((u) => u.id === targetUserId);
      if (!target) throw new ApiHttpError(404, 'USER_NOT_FOUND', 'Target member not found.');
      if (!isPlatformAdmin(actor.role) && target.organizationId !== orgId) {
        this.failAuthz(actor.id, 403, 'CROSS_ORG_DENIED', 'Cross-organization permission updates denied.', targetUserId);
      }
      if (target.id === actor.id) {
        this.failAuthz(actor.id, 403, 'SELF_PERMISSION_EDIT_DENIED', 'You cannot modify your own permission matrix.', targetUserId);
      }
      if (target.isRootSuperAdmin || target.role === 'platform:platform_admin' || target.role === 'work:owner') {
        this.failAuthz(
          actor.id,
          403,
          'PRIVILEGE_ESCALATION_DENIED',
          'Root Super Admin and Business Owner baseline authority cannot be overridden.',
          targetUserId
        );
      }

      const isOwnerOrPlatform = isPlatformAdmin(actor.role) || isBusinessOwner(actor.role);
      const isOrgAdmin = isOwnerOrPlatform || (isFullOrgAdmin(actor.role) && !actor.customPermissions?.teamScopedOnly);
      const canAssignAdmin = isOrgAdmin && (hasOrgAdminPermission(actor, 'manage_users') || hasGranularPermission(actor, 'users:assign_roles'));
      const delegatedAssign = Boolean(actor.customPermissions?.delegation?.canAssignPermissions);

      if (target.role === 'work:admin' && !isOwnerOrPlatform) {
        this.failAuthz(
          actor.id,
          403,
          'PRIVILEGE_ESCALATION_DENIED',
          'Only Business Owners can customize permissions for Company Admins.',
          targetUserId
        );
      }
      if (!canAssignAdmin) {
        if (!delegatedAssign) {
          this.failAuthz(actor.id, 403, 'PERMISSION_DENIED', 'Permission assignment authority is required.', targetUserId);
        }
        if (target.role !== 'work:employee') {
          this.failAuthz(
            actor.id,
            403,
            'PRIVILEGE_ESCALATION_DENIED',
            'Delegated managers can only customize permissions for employees in their assigned teams.',
            targetUserId
          );
        }
        const authorizedIds = getAuthorizedStructureIds(db, actor, orgId);
        if (!target.structureId || !authorizedIds.includes(target.structureId)) {
          this.failAuthz(
            actor.id,
            403,
            'CLASSROOM_SCOPE_DENIED',
            'Delegated managers cannot customize permissions for members outside their assigned teams.',
            targetUserId
          );
        }
      }

      const cleanGranted = sanitizeGranularPermissions(input.granted ?? target.customPermissions?.granted ?? []);
      const cleanRestricted = sanitizeGranularPermissions(input.restricted ?? target.customPermissions?.restricted ?? []);
      const actorEff = new Set(computeEffectiveUserPermissions(actor).effective);

      if (!isOwnerOrPlatform) {
        for (const p of cleanGranted) {
          if (!actorEff.has(p)) {
            this.failAuthz(
              actor.id,
              403,
              'PRIVILEGE_ESCALATION_DENIED',
              `Cannot grant permission "${p}" because your account does not possess it.`,
              targetUserId
            );
          }
        }
      }

      let cleanDelegation = input.delegation !== undefined
        ? sanitizeDelegationFlags(input.delegation)
        : target.customPermissions?.delegation;
      if (cleanDelegation && !isOwnerOrPlatform && !canAssignAdmin) {
        // Delegated managers cannot delegate management authority to others
        cleanDelegation = undefined;
      }

      const cleanTemplateId =
        input.templateId === null
          ? undefined
          : typeof input.templateId === 'string' && input.templateId.trim()
          ? input.templateId.trim()
          : target.customPermissions?.templateId;
      if (cleanTemplateId && !PERMISSION_TEMPLATES.some((t) => t.id === cleanTemplateId)) {
        throw new ApiHttpError(400, 'INVALID_TEMPLATE', 'Unknown permission preset template.');
      }

      const nowIso = new Date().toISOString();
      target.customPermissions = {
        granted: cleanGranted,
        restricted: cleanRestricted,
        templateId: cleanTemplateId,
        teamScopedOnly:
          typeof input.teamScopedOnly === 'boolean'
            ? input.teamScopedOnly
            : target.customPermissions?.teamScopedOnly,
        delegation: target.role === 'work:manager' ? cleanDelegation : undefined,
        updatedAt: nowIso,
        updatedById: actor.id,
      };

      // Note: Do NOT revoke sessions here so live active sessions reflect permission updates immediately!
      appendAudit(
        db,
        actor,
        'ADMIN_CUSTOM_PERMISSIONS_UPDATED',
        `Updated custom permissions for ${target.displayName} (granted=${cleanGranted.length}, restricted=${cleanRestricted.length}, template=${cleanTemplateId ?? 'custom'})`,
        target.organizationId,
        target.id,
        { resourceType: 'user_permissions' }
      );
    });

    return this.getWorkspaceForUser(actorId, input.targetOrgId);
  }

  // ============================================================================
  // PHASE 2 PRODUCTION HARDENING: TOTP MFA, EMAIL VERIFICATION, VERIFIED
  // PAYMENT WEBHOOKS, MAINTENANCE SWEEP, BACKUPS & MIGRATION READINESS
  // ============================================================================

  async beginMfaSetup(userId: string): Promise<{
    secret: string;
    otpauthUri: string;
    issuer: string;
  }> {
    let secret = '';
    let otpauthUri = '';
    let issuer = 'VANTA';
    await this.store.update((db) => {
      const user = db.users.find((u) => u.id === userId);
      if (!user || user.status !== 'active') {
        throw new ApiHttpError(404, 'USER_NOT_FOUND', 'Active user account not found.');
      }
      issuer = db.platformSettings?.platformName ?? 'VANTA';
      secret = generateTotpSecret(20);
      otpauthUri = buildTotpUri({
        issuer,
        accountEmail: user.email,
        secret,
      });
      user.mfaPendingSecretEncrypted = encryptOpaqueSecret(secret);
      appendAudit(
        db,
        user,
        'AUTH_MFA_SETUP_INITIATED',
        'Initiated RFC 6238 TOTP MFA enrollment',
        user.organizationId,
        user.id
      );
    });
    return { secret, otpauthUri, issuer };
  }

  async confirmMfaSetup(
    userId: string,
    currentSid: string,
    totpCode: string
  ): Promise<{ mfaEnabled: true; backupCodes: string[] }> {
    let backupCodes: string[] = [];
    let notifyTarget: { email: string; displayName: string; platformName: string } | null = null;
    await this.store.update((db) => {
      this.ensureSecurityCollections(db);
      const user = db.users.find((u) => u.id === userId);
      if (!user || user.status !== 'active') {
        throw new ApiHttpError(404, 'USER_NOT_FOUND', 'Active user account not found.');
      }
      const pendingSecret = decryptOpaqueSecret(user.mfaPendingSecretEncrypted);
      if (!pendingSecret) {
        throw new ApiHttpError(
          400,
          'MFA_SETUP_NOT_INITIATED',
          'MFA setup has not been initiated. Request a new authenticator secret first.'
        );
      }
      const check = verifyTotpCode(pendingSecret, totpCode);
      if (!check.valid || typeof check.matchedStep !== 'number') {
        throw new ApiHttpError(400, 'INVALID_MFA_CODE', 'Invalid 6-digit authenticator verification code.');
      }
      const generated = generateMfaBackupCodes(8);
      backupCodes = generated.plaintextCodes;
      user.mfaEnabled = true;
      user.mfaSecretEncrypted = encryptOpaqueSecret(pendingSecret);
      user.mfaPendingSecretEncrypted = undefined;
      user.mfaBackupCodeHashes = generated.codeHashes;
      user.mfaLastUsedStep = check.matchedStep;
      user.mfaEnrolledAt = new Date().toISOString();

      // Revoke all other sessions on MFA activation so stale devices must re-authenticate with MFA
      const nowIso = new Date().toISOString();
      for (const s of db.sessions!) {
        if (s.userId === user.id && s.id !== currentSid && !s.revokedAt) {
          s.revokedAt = nowIso;
          s.revokedReason = 'mfa_enrolled';
        }
      }

      appendAudit(
        db,
        user,
        'AUTH_MFA_ENABLED',
        'Enabled TOTP multi-factor authentication and generated 8 single-use backup codes',
        user.organizationId,
        user.id
      );
      notifyTarget = {
        email: user.email,
        displayName: user.displayName,
        platformName: db.platformSettings?.platformName ?? 'VANTA',
      };
    });

    if (notifyTarget) {
      const target = notifyTarget as { email: string; displayName: string; platformName: string };
      void this.emailDispatcher({
        to: target.email,
        type: 'security_alert',
        variables: {
          platformName: target.platformName,
          recipientName: target.displayName,
          eventSummary: 'TOTP multi-factor authentication was enabled on your VANTA account.',
        },
      });
    }
    return { mfaEnabled: true, backupCodes };
  }

  async disableMfa(
    userId: string,
    currentPassword: string,
    code: string
  ): Promise<{ mfaEnabled: false }> {
    let notifyTarget: { email: string; displayName: string; platformName: string } | null = null;
    await this.store.update((db) => {
      const user = db.users.find((u) => u.id === userId);
      if (!user || user.status !== 'active') {
        throw new ApiHttpError(404, 'USER_NOT_FOUND', 'Active user account not found.');
      }
      if (!user.mfaEnabled) {
        throw new ApiHttpError(400, 'MFA_NOT_ENABLED', 'MFA is not currently enabled on this account.');
      }
      if (!currentPassword || !verifyPassword(currentPassword, user.passwordHash)) {
        throw new ApiHttpError(401, 'INVALID_CREDENTIALS', 'Current password is required to disable MFA.');
      }
      const decryptedSecret = decryptOpaqueSecret(user.mfaSecretEncrypted);
      const totpCheck = decryptedSecret
        ? verifyTotpCode(decryptedSecret, code, { lastUsedStep: user.mfaLastUsedStep })
        : { valid: false };
      const normalizedBackup = normalizeAccessCode(code);
      const backupMatch = (user.mfaBackupCodeHashes ?? []).find((h) =>
        verifyOpaqueSecret(normalizedBackup, h)
      );
      if (!totpCheck.valid && !backupMatch) {
        throw new ApiHttpError(401, 'INVALID_MFA_CODE', 'Valid authenticator or backup code required.');
      }

      user.mfaEnabled = false;
      user.mfaSecretEncrypted = undefined;
      user.mfaPendingSecretEncrypted = undefined;
      user.mfaBackupCodeHashes = undefined;
      user.mfaLastUsedStep = undefined;
      appendAudit(
        db,
        user,
        'AUTH_MFA_DISABLED',
        'Disabled TOTP multi-factor authentication after password + MFA verification',
        user.organizationId,
        user.id
      );
      notifyTarget = {
        email: user.email,
        displayName: user.displayName,
        platformName: db.platformSettings?.platformName ?? 'VANTA',
      };
    });

    if (notifyTarget) {
      const target = notifyTarget as { email: string; displayName: string; platformName: string };
      void this.emailDispatcher({
        to: target.email,
        type: 'security_alert',
        variables: {
          platformName: target.platformName,
          recipientName: target.displayName,
          eventSummary: 'TOTP multi-factor authentication was disabled on your VANTA account.',
        },
      });
    }
    return { mfaEnabled: false };
  }

  async requestEmailVerification(userId: string): Promise<{
    accepted: true;
    emailDelivery: EmailDeliveryResult;
  }> {
    let dispatchPayload: {
      to: string;
      displayName: string;
      token: string;
      platformName: string;
    } | null = null;

    await this.store.update((db) => {
      this.ensureSecurityCollections(db);
      const user = db.users.find((u) => u.id === userId);
      if (!user || user.status !== 'active') {
        throw new ApiHttpError(404, 'USER_NOT_FOUND', 'Active user account not found.');
      }
      if (user.emailVerified) {
        return;
      }
      const nowMs = Date.now();
      for (const existing of db.emailVerifications!) {
        if (existing.userId === user.id && !existing.used) {
          existing.used = true;
        }
      }
      const rawToken = generateOpaqueToken(24);
      db.emailVerifications!.push({
        id: generateId('emv'),
        tokenHash: hashOpaqueSecret(rawToken),
        userId: user.id,
        email: user.email,
        createdAt: nowMs,
        expiresAt: nowMs + 24 * 60 * 60 * 1000,
        used: false,
      });
      dispatchPayload = {
        to: user.email,
        displayName: user.displayName,
        token: rawToken,
        platformName: db.platformSettings?.platformName ?? 'VANTA',
      };
    });

    if (!dispatchPayload) {
      return {
        accepted: true,
        emailDelivery: {
          delivered: false,
          status: 'not_configured',
          provider: 'none',
          reason: 'Email is already verified.',
        },
      };
    }

    const payload = dispatchPayload as {
      to: string;
      displayName: string;
      token: string;
      platformName: string;
    };
    const appBase = process.env.APP_PUBLIC_URL?.trim();
    const actionUrl = appBase
      ? `${appBase.replace(/\/+$/, '')}/verify-email?token=${encodeURIComponent(payload.token)}`
      : '';

    const emailDelivery = await this.emailDispatcher({
      to: payload.to,
      type: 'email_verification',
      variables: {
        platformName: payload.platformName,
        recipientName: payload.displayName,
        verificationCode: payload.token,
        ...(actionUrl ? { actionUrl } : {}),
      },
    });
    return { accepted: true, emailDelivery };
  }

  async verifyEmailToken(rawToken: string): Promise<{ verified: true; email: string }> {
    const clean = rawToken.trim();
    if (!clean || clean.length < 12) {
      throw new ApiHttpError(400, 'INVALID_VERIFICATION_TOKEN', 'Invalid or expired email verification token.');
    }
    let verifiedEmail = '';
    await this.store.update((db) => {
      this.ensureSecurityCollections(db);
      const nowMs = Date.now();
      const record = db.emailVerifications!.find(
        (rec) => !rec.used && rec.expiresAt > nowMs && verifyOpaqueSecret(clean, rec.tokenHash)
      );
      if (!record) {
        throw new ApiHttpError(400, 'INVALID_VERIFICATION_TOKEN', 'Invalid or expired email verification token.');
      }
      const user = db.users.find((u) => u.id === record.userId);
      if (!user) {
        throw new ApiHttpError(404, 'USER_NOT_FOUND', 'Account not found.');
      }
      record.used = true;
      user.emailVerified = true;
      user.emailVerifiedAt = new Date(nowMs).toISOString();
      verifiedEmail = user.email;
      appendAudit(
        db,
        user,
        'AUTH_EMAIL_VERIFIED',
        `Verified email address ${user.email}`,
        user.organizationId,
        user.id
      );
    });
    return { verified: true, email: verifiedEmail };
  }

  async processVerifiedPaymentWebhook(event: VerifiedWebhookEvent): Promise<{
    processed: boolean;
    duplicate: boolean;
    organizationId: string;
    eventType: VerifiedWebhookEvent['eventType'];
    invoiceNumber?: string;
  }> {
    let duplicate = false;
    let invoiceNumber: string | undefined;
    let emailNotification: {
      to: string;
      type: TransactionalEmailType;
      variables: Record<string, string>;
    } | null = null;

    await this.store.transact((db) => {
      this.ensureSecurityCollections(db);
      const alreadyProcessed = db.processedWebhookEvents!.some(
        (ev) => ev.provider === event.provider && ev.externalEventId === event.externalEventId
      );
      if (alreadyProcessed) {
        duplicate = true;
        return;
      }

      const org = db.organizations.find((o) => o.id === event.organizationId);
      const sub = (db.subscriptions ?? []).find((s) => s.organizationId === event.organizationId);
      if (!org || !sub) {
        throw new ApiHttpError(
          404,
          'WEBHOOK_ORG_NOT_FOUND',
          `No organization/subscription found for webhook target ${event.organizationId}.`
        );
      }

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const platformName = db.platformSettings?.platformName ?? 'VANTA';
      const systemActor: UserAccountRecord =
        db.users.find((u) => u.isRootSuperAdmin) ??
        db.users.find((u) => u.role === 'platform:platform_admin') ??
        ({
          id: `webhook-${event.provider}`,
          email: `billing-webhook@${event.provider}.internal`,
          displayName: `${event.provider.toUpperCase()} Billing Webhook`,
          role: 'platform:platform_admin',
          domain: 'platform',
          organizationId: 'platform-root',
          status: 'active',
          passwordHash: '',
          coinsBalance: 0,
          lifetimeCoinsEarned: 0,
          streakDays: 0,
          todayFocusedMinutes: 0,
          weeklyFocusedMinutes: 0,
          monthlyFocusedMinutes: 0,
          xpPoints: 0,
          level: 1,
          preferences: {
            dailyGoalMinutes: 60,
            weeklyGoalMinutes: 300,
            gentleBreakReminder: false,
            dailyGoalCelebration: false,
            weeklyDigestSummary: false,
            calmVisualDefault: false,
          },
          createdAt: nowIso,
        });

      if (!Array.isArray(db.subscriptionPayments)) db.subscriptionPayments = [];

      // Secondary deduplication guard against duplicate providerTransactionId
      const duplicatePaymentTx =
        event.providerTransactionId &&
        db.subscriptionPayments.some(
          (p) =>
            p.provider === event.provider &&
            p.providerTransactionId === event.providerTransactionId
        );

      if (event.eventType === 'payment.succeeded' || event.eventType === 'subscription.renewed') {
        const cycle = event.billingCycle ?? sub.billingCycle;
        const amountUsd = event.amountUsd > 0 ? event.amountUsd : sub.contractPriceUsd || sub.monthlyPriceUsd;
        const nextEndIso = addBillingCycleIso(
          Math.max(nowMs, Date.parse(sub.endDate) || nowMs),
          cycle
        );
        invoiceNumber =
          event.invoiceNumber ??
          `INV-${new Date(nowMs).getUTCFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

        if (!duplicatePaymentTx) {
          db.subscriptionPayments.unshift({
            id: generateId('pay'),
            subscriptionId: sub.id,
            organizationId: org.id,
            amountUsd,
            currency: sub.currency,
            status: 'paid',
            billingPeriodStart: nowIso,
            billingPeriodEnd: nextEndIso,
            dueDate: nowIso,
            paidAt: event.occurredAt || nowIso,
            method: 'card',
            invoiceNumber,
            provider: event.provider,
            providerTransactionId: event.providerTransactionId,
            receiptUrl: event.receiptUrl,
            notes: `Verified ${event.provider} webhook (${event.externalEventId})`,
            recordedById: systemActor.id,
            recordedByName: `${event.provider.toUpperCase()} Verified Webhook`,
            createdAt: nowIso,
          });
        }

        sub.status = 'active';
        sub.isTrial = false;
        sub.paymentStatus = 'paid';
        sub.outstandingBalanceUsd = 0;
        sub.accessBlocked = false;
        sub.failedPaymentRetries = 0;
        sub.nextPaymentRetryAt = undefined;
        sub.gracePeriodEndsAt = undefined;
        sub.lastPaymentDate = event.occurredAt || nowIso;
        sub.endDate = nextEndIso;
        sub.nextBillingDate = nextEndIso;
        sub.paymentProvider = event.provider;
        if (event.providerCustomerId) sub.providerCustomerId = event.providerCustomerId;
        if (event.providerSubscriptionId) sub.providerSubscriptionId = event.providerSubscriptionId;
        sub.updatedAt = nowIso;

        org.subscriptionStatus = 'active';
        org.accessBlocked = false;

        appendSubscriptionHistory(db, {
          subscriptionId: sub.id,
          organizationId: org.id,
          organizationName: org.name,
          action: 'payment_recorded',
          actorId: systemActor.id,
          actorName: `${event.provider.toUpperCase()} Webhook`,
          actorRole: 'platform:platform_admin',
          reason: `Verified payment of $${amountUsd} (${invoiceNumber})`,
          newValues: { status: sub.status, paymentStatus: sub.paymentStatus, endDate: sub.endDate },
          createdAt: nowIso,
        });

        appendAudit(
          db,
          systemActor,
          'BILLING_WEBHOOK_PAYMENT_SUCCEEDED',
          `Verified ${event.provider} payment $${amountUsd} for ${org.name} (${invoiceNumber})`,
          org.id,
          sub.id
        );

        if (sub.contactEmail) {
          emailNotification = {
            to: sub.contactEmail,
            type: 'subscription_receipt',
            variables: {
              platformName,
              recipientName: sub.adminName || org.name,
              organizationName: org.name,
              amountFormatted: `$${amountUsd.toFixed(2)} ${event.currency}`,
              invoiceNumber,
              ...(event.receiptUrl ? { actionUrl: event.receiptUrl } : {}),
            },
          };
        }
      } else if (event.eventType === 'payment.failed' || event.eventType === 'subscription.past_due') {
        const retries = (sub.failedPaymentRetries ?? 0) + 1;
        const maxRetries = PAYMENT_RETRY_SCHEDULE_DAYS.length;
        const nextRetryIso = computeNextRetryIso(retries - 1, nowMs);
        const amountUsd = event.amountUsd > 0 ? event.amountUsd : sub.monthlyPriceUsd;
        invoiceNumber =
          event.invoiceNumber ??
          `INV-FAIL-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

        if (!duplicatePaymentTx) {
          db.subscriptionPayments.unshift({
            id: generateId('pay'),
            subscriptionId: sub.id,
            organizationId: org.id,
            amountUsd,
            currency: sub.currency,
            status: 'failed',
            billingPeriodStart: sub.startDate,
            billingPeriodEnd: sub.endDate,
            dueDate: nowIso,
            method: 'card',
            invoiceNumber,
            provider: event.provider,
            providerTransactionId: event.providerTransactionId,
            notes: event.failureReason || `Verified ${event.provider} payment failure`,
            recordedById: systemActor.id,
            recordedByName: `${event.provider.toUpperCase()} Verified Webhook`,
            createdAt: nowIso,
          });
        }

        sub.failedPaymentRetries = retries;
        sub.nextPaymentRetryAt = nextRetryIso;
        sub.paymentStatus = 'failed';
        sub.outstandingBalanceUsd = Math.max(sub.outstandingBalanceUsd, amountUsd);
        sub.paymentProvider = event.provider;
        sub.updatedAt = nowIso;

        if (retries > maxRetries && sub.blockWhenUnpaid) {
          sub.status = 'suspended';
          sub.accessBlocked = true;
          sub.suspensionReason = `Automatic suspension after ${retries} consecutive failed payments.`;
          org.subscriptionStatus = 'suspended';
          org.accessBlocked = true;
          revokeOrgSessionsInDb(db, org.id, 'payment_retries_exhausted');
        } else {
          sub.gracePeriodEndsAt =
            sub.gracePeriodEndsAt ??
            new Date(nowMs + (sub.gracePeriodDays || 7) * 24 * 60 * 60 * 1000).toISOString();
        }

        appendAudit(
          db,
          systemActor,
          'BILLING_WEBHOOK_PAYMENT_FAILED',
          `Verified ${event.provider} payment failure #${retries} for ${org.name} ($${amountUsd})`,
          org.id,
          sub.id
        );

        if (sub.contactEmail) {
          emailNotification = {
            to: sub.contactEmail,
            type: 'payment_failure',
            variables: {
              platformName,
              recipientName: sub.adminName || org.name,
              organizationName: org.name,
              reason: event.failureReason || 'Your card or billing method was declined.',
              nextRetryAt: nextRetryIso ?? 'Account suspended pending payment update',
            },
          };
        }
      } else if (event.eventType === 'subscription.cancelled') {
        sub.status = 'cancelled';
        sub.autoRenew = false;
        sub.accessBlocked = true;
        sub.cancellationReason = event.failureReason || `Cancelled via ${event.provider} billing webhook.`;
        sub.updatedAt = nowIso;
        org.subscriptionStatus = 'cancelled';
        org.accessBlocked = true;
        revokeOrgSessionsInDb(db, org.id, 'webhook_subscription_cancelled');
        appendAudit(
          db,
          systemActor,
          'BILLING_WEBHOOK_SUBSCRIPTION_CANCELLED',
          `Subscription cancelled via ${event.provider} webhook for ${org.name}`,
          org.id,
          sub.id
        );
      } else if (event.eventType === 'refund.issued') {
        const amountUsd = event.amountUsd;
        invoiceNumber =
          event.invoiceNumber ??
          `REF-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
        if (!duplicatePaymentTx) {
          db.subscriptionPayments.unshift({
            id: generateId('pay'),
            subscriptionId: sub.id,
            organizationId: org.id,
            amountUsd,
            currency: sub.currency,
            status: 'refunded',
            billingPeriodStart: sub.startDate,
            billingPeriodEnd: sub.endDate,
            dueDate: nowIso,
            paidAt: event.occurredAt || nowIso,
            method: 'card',
            invoiceNumber,
            provider: event.provider,
            providerTransactionId: event.providerTransactionId,
            notes: `Verified ${event.provider} refund (${event.externalEventId})`,
            recordedById: systemActor.id,
            recordedByName: `${event.provider.toUpperCase()} Verified Webhook`,
            createdAt: nowIso,
          });
        }
        appendAudit(
          db,
          systemActor,
          'BILLING_WEBHOOK_REFUND_ISSUED',
          `Verified ${event.provider} refund $${amountUsd} for ${org.name}`,
          org.id,
          sub.id
        );
      }

      db.processedWebhookEvents!.unshift({
        id: generateId('whk'),
        provider: event.provider,
        externalEventId: event.externalEventId,
        eventType: event.eventType,
        organizationId: org.id,
        payloadSha256: event.payloadSha256,
        processedAt: nowIso,
      });
      // Bound in-memory webhook log to last 10,000 events while preserving idempotency
      if (db.processedWebhookEvents!.length > 10_000) {
        db.processedWebhookEvents!.length = 10_000;
      }
    });

    if (emailNotification) {
      void this.emailDispatcher(emailNotification);
    }

    return {
      processed: !duplicate,
      duplicate,
      organizationId: event.organizationId,
      eventType: event.eventType,
      invoiceNumber,
    };
  }

  async runMaintenanceSweep(asOfIso?: string): Promise<{
    prunedSessions: number;
    prunedResets: number;
    prunedEmailVerifications: number;
    checkedSubscriptions: number;
  }> {
    const nowMs = asOfIso ? Date.parse(asOfIso) : Date.now();
    let prunedSessions = 0;
    let prunedResets = 0;
    let prunedEmailVerifications = 0;
    let checkedSubscriptions = 0;

    await this.store.transact((db) => {
      this.ensureSecurityCollections(db);
      const retentionCutoffMs = nowMs - 7 * 24 * 60 * 60 * 1000;

      const beforeSessions = db.sessions!.length;
      db.sessions = db.sessions!.filter((s) => {
        const expMs = Date.parse(s.expiresAt);
        const revMs = s.revokedAt ? Date.parse(s.revokedAt) : Number.POSITIVE_INFINITY;
        return expMs > retentionCutoffMs && revMs > retentionCutoffMs;
      });
      prunedSessions = beforeSessions - db.sessions.length;

      const beforeResets = db.passwordResets.length;
      db.passwordResets = db.passwordResets.filter((r) => r.expiresAt > nowMs && !r.used);
      prunedResets = beforeResets - db.passwordResets.length;

      const beforeVerifs = db.emailVerifications!.length;
      db.emailVerifications = db.emailVerifications!.filter((v) => v.expiresAt > nowMs && !v.used);
      prunedEmailVerifications = beforeVerifs - db.emailVerifications.length;

      checkedSubscriptions = (db.subscriptions ?? []).length;
    });

    this.syncSubscriptionsIfNeeded(nowMs);
    return {
      prunedSessions,
      prunedResets,
      prunedEmailVerifications,
      checkedSubscriptions,
    };
  }

  getSystemReadinessReport(actorId: string) {
    const db = this.store.read();
    const actor = db.users.find((u) => u.id === actorId);
    if (!actor || !isPlatformAdmin(actor.role)) {
      this.failAuthz(
        actorId,
        403,
        'PLATFORM_ADMIN_REQUIRED',
        'Only the Root Platform Owner can access system infrastructure readiness reports.'
      );
    }

    const nowMs = Date.now();
    const activeSessionsCount = (db.sessions ?? []).filter(
      (s) => !s.revokedAt && Date.parse(s.expiresAt) > nowMs
    ).length;

    const activePostgresRuntime =
      (this.store as { engine?: string }).engine === 'postgresql';

    return {
      generatedAt: new Date().toISOString(),
      storageRevision: this.store.getRevision(),
      backups: this.store.listBackups().slice(0, 15),
      postgresMigration: inspectPostgresMigrationReadiness(db, undefined, {
        activePostgresRuntime,
      }),
      paymentGateway: getPaymentGatewayStatus(),
      emailService: getEmailServiceStatus(),
      auditIntegrity: verifyAuditChain(db.auditLogs),
      activeSessionsCount,
      mfaPolicy: db.platformSettings?.mfaPolicy ?? 'required_for_admins',
      requireEmailVerification: Boolean(db.platformSettings?.requireEmailVerification),
    };
  }

  async createVerifiedBackup(
    actorId: string,
    sid: string,
    label?: string,
    stepUpPassword?: string
  ) {
    const dbRead = this.store.read();
    const actor = dbRead.users.find((u) => u.id === actorId);
    if (!actor || !isPlatformAdmin(actor.role)) {
      this.failAuthz(
        actorId,
        403,
        'PLATFORM_ADMIN_REQUIRED',
        'Only the Root Platform Owner can create platform backups.'
      );
    }
    this.assertSuperAdminStepUp(dbRead, actor, sid, stepUpPassword);
    const snapshot = this.store.createBackup(label || 'platform-manual');
    await this.store.update((db) => {
      const targetActor = db.users.find((u) => u.id === actorId)!;
      appendAudit(
        db,
        targetActor,
        'PLATFORM_BACKUP_CREATED',
        `Created verified backup ${snapshot.filename} (rev=${snapshot.revision}, sha256=${snapshot.sha256.slice(0, 12)}...)`,
        'platform-root',
        snapshot.backupId
      );
    });
    return {
      backupId: snapshot.backupId,
      filename: snapshot.filename,
      createdAt: snapshot.createdAt,
      sizeBytes: snapshot.sizeBytes,
      sha256: snapshot.sha256,
      revision: snapshot.revision,
    };
  }

  // === ENTERPRISE GOVERNANCE, AUDIT LOGS, PAID SEAT EXPANSION & ENTITLEMENT GRANTS ===

  getAdminAuditLogs(
    actorId: string,
    filters: { limit?: number; offset?: number; targetOrgId?: string } = {}
  ): { organizationId: string; totalCount: number; auditLogs: AuditLogRecord[] } {
    const db = this.store.read();
    const actor = db.users.find((u) => u.id === actorId);
    if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
    this.assertNotPlatformOwnerOnCustomerOps(actor, 'organization audit logs', filters.targetOrgId);
    if (
      !isFullOrgAdmin(actor.role) &&
      !hasOrgAdminPermission(actor, 'view_audit') &&
      !hasGranularPermission(actor, 'org:view_audit')
    ) {
      this.failAuthz(
        actor.id,
        403,
        'PERMISSION_DENIED',
        'Audit log access permission is required.'
      );
    }
    const orgId = this.resolveEffectiveOrgIdChecked(actor, filters.targetOrgId);
    const org = db.organizations.find((o) => o.id === orgId);
    if (!org) throw new ApiHttpError(404, 'ORG_NOT_FOUND', 'Organization not found.');
    if (org.domain === 'work') {
      assertOrgEntitlementInDb(
        db,
        org,
        'enterprise_audit_logs',
        actor,
        'api_guard',
        'Organization audit logs and change history require VANTA Enterprise.'
      );
    }

    const scopedLogs = db.auditLogs
      .filter((a) => a.organizationId === org.id && a.resourceType !== 'platform')
      .slice()
      .sort((a, b) => (b.sequence ?? 0) - (a.sequence ?? 0));
    const offset = Math.max(0, Math.round(Number(filters.offset ?? 0) || 0));
    const limit = Math.max(1, Math.min(500, Math.round(Number(filters.limit ?? 100) || 100)));
    return {
      organizationId: org.id,
      totalCount: scopedLogs.length,
      auditLogs: scopedLogs.slice(offset, offset + limit),
    };
  }

  getEnterpriseGovernance(
    actorId: string,
    targetOrgId?: string
  ): {
    organizationId: string;
    entitlements: OrganizationEntitlementSnapshot;
    slaConfig: EnterpriseSlaConfigRecord | null;
    departmentBudgets: DepartmentBudgetAllocationRecord[];
    approvalWorkflow: ApprovalWorkflowConfigRecord | null;
  } {
    const db = this.store.read();
    const actor = db.users.find((u) => u.id === actorId);
    if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
    this.assertNotPlatformOwnerOnCustomerOps(actor, 'enterprise governance configuration', targetOrgId);
    if (
      !isFullOrgAdmin(actor.role) &&
      !isBranchAdmin(actor.role) &&
      !hasOrgAdminPermission(actor, 'manage_settings')
    ) {
      this.failAuthz(
        actor.id,
        403,
        'PERMISSION_DENIED',
        'Administrator access is required to view enterprise governance configuration.'
      );
    }
    const orgId = this.resolveEffectiveOrgIdChecked(actor, targetOrgId);
    const org = db.organizations.find((o) => o.id === orgId);
    if (!org) throw new ApiHttpError(404, 'ORG_NOT_FOUND', 'Organization not found.');
    const entitlements = evaluateOrganizationEntitlements(db, org);
    if (
      org.domain === 'work' &&
      !entitlements.featureMap.enterprise_sla_config &&
      !entitlements.featureMap.enterprise_department_budgets &&
      !entitlements.featureMap.enterprise_approval_workflows
    ) {
      assertOrgEntitlementInDb(
        db,
        org,
        'enterprise_sla_config',
        actor,
        'api_guard',
        'Enterprise governance controls (SLA, department budgets, and approval workflows) require VANTA Enterprise.'
      );
    }

    return {
      organizationId: org.id,
      entitlements,
      slaConfig: entitlements.featureMap.enterprise_sla_config
        ? (db.enterpriseSlaConfigs ?? []).find((s) => s.organizationId === org.id) ?? null
        : null,
      departmentBudgets: entitlements.featureMap.enterprise_department_budgets
        ? (db.departmentBudgets ?? []).filter((b) => b.organizationId === org.id)
        : [],
      approvalWorkflow: entitlements.featureMap.enterprise_approval_workflows
        ? (db.approvalWorkflowConfigs ?? []).find((w) => w.organizationId === org.id) ?? null
        : null,
    };
  }

  async upsertEnterpriseSla(
    actorId: string,
    payload: {
      responseTargetHours: number;
      uptimeCommitmentPct: number;
      dedicatedSupportChannel: string;
      escalationEmail: string;
      escalationNotes?: string;
      targetOrgId?: string;
    }
  ): Promise<{
    slaConfig: EnterpriseSlaConfigRecord;
    entitlements: OrganizationEntitlementSnapshot;
  }> {
    let resolvedOrgId = '';
    await this.store.update((db) => {
      ensureEntitlementCollections(db);
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
      this.assertNotPlatformOwnerOnCustomerOps(actor, 'enterprise SLA configuration', payload.targetOrgId);
      if (
        !isBusinessOwner(actor.role) &&
        !isFullOrgAdmin(actor.role) &&
        !hasOrgAdminPermission(actor, 'manage_settings')
      ) {
        this.failAuthz(actor.id, 403, 'PERMISSION_DENIED', 'Organization settings permission is required.');
      }
      const orgId = this.resolveEffectiveOrgIdChecked(actor, payload.targetOrgId);
      resolvedOrgId = orgId;
      const org = db.organizations.find((o) => o.id === orgId);
      if (!org) throw new ApiHttpError(404, 'ORG_NOT_FOUND', 'Organization not found.');
      if (org.domain === 'work') {
        assertOrgEntitlementInDb(
          db,
          org,
          'enterprise_sla_config',
          actor,
          'api_guard',
          'Customized SLA configuration requires VANTA Enterprise.'
        );
      }

      const responseTargetHours = Number(payload.responseTargetHours);
      const uptimeCommitmentPct = Number(payload.uptimeCommitmentPct);
      const channel = (payload.dedicatedSupportChannel ?? '').trim();
      const email = (payload.escalationEmail ?? '').trim().toLowerCase();
      if (!Number.isFinite(responseTargetHours) || responseTargetHours < 1 || responseTargetHours > 168) {
        throw new ApiHttpError(400, 'INVALID_SLA_HOURS', 'SLA response target must be between 1 and 168 hours.');
      }
      if (!Number.isFinite(uptimeCommitmentPct) || uptimeCommitmentPct < 90 || uptimeCommitmentPct > 100) {
        throw new ApiHttpError(400, 'INVALID_SLA_UPTIME', 'Uptime commitment must be between 90% and 100%.');
      }
      if (channel.length < 2) {
        throw new ApiHttpError(400, 'INVALID_SUPPORT_CHANNEL', 'Dedicated support channel is required.');
      }
      if (!email.includes('@') || email.length < 5) {
        throw new ApiHttpError(400, 'INVALID_ESCALATION_EMAIL', 'A valid escalation email is required.');
      }

      const nowIso = new Date().toISOString();
      const record: EnterpriseSlaConfigRecord = {
        organizationId: org.id,
        responseTargetHours: Math.round(responseTargetHours),
        uptimeCommitmentPct: Math.round(uptimeCommitmentPct * 100) / 100,
        dedicatedSupportChannel: channel,
        escalationEmail: email,
        escalationNotes: payload.escalationNotes?.trim() || undefined,
        updatedById: actor.id,
        updatedByName: actor.displayName,
        updatedAt: nowIso,
      };
      const idx = db.enterpriseSlaConfigs!.findIndex((s) => s.organizationId === org.id);
      if (idx >= 0) db.enterpriseSlaConfigs![idx] = record;
      else db.enterpriseSlaConfigs!.push(record);

      appendAudit(
        db,
        actor,
        'ENTERPRISE_SLA_UPDATED',
        `Updated Enterprise SLA (${record.responseTargetHours}h response, ${record.uptimeCommitmentPct}% uptime, ${record.dedicatedSupportChannel})`,
        org.id,
        org.id
      );
    });

    const db = this.store.read();
    const org = db.organizations.find((o) => o.id === resolvedOrgId)!;
    return {
      slaConfig: (db.enterpriseSlaConfigs ?? []).find((s) => s.organizationId === org.id)!,
      entitlements: evaluateOrganizationEntitlements(db, org),
    };
  }

  async upsertDepartmentBudget(
    actorId: string,
    payload: {
      structureId: string;
      monthlyCoinBudget: number;
      monthlyCashBudgetUsd?: number;
      alertThresholdPct?: number;
      targetOrgId?: string;
    }
  ): Promise<{
    departmentBudget: DepartmentBudgetAllocationRecord;
    departmentBudgets: DepartmentBudgetAllocationRecord[];
    entitlements: OrganizationEntitlementSnapshot;
  }> {
    let resolvedOrgId = '';
    let savedId = '';
    await this.store.update((db) => {
      ensureEntitlementCollections(db);
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
      this.assertNotPlatformOwnerOnCustomerOps(actor, 'departmental budget controls', payload.targetOrgId);
      if (
        !isBusinessOwner(actor.role) &&
        !isFullOrgAdmin(actor.role) &&
        !hasOrgAdminPermission(actor, 'manage_settings')
      ) {
        this.failAuthz(actor.id, 403, 'PERMISSION_DENIED', 'Organization settings permission is required.');
      }
      const orgId = this.resolveEffectiveOrgIdChecked(actor, payload.targetOrgId);
      resolvedOrgId = orgId;
      const org = db.organizations.find((o) => o.id === orgId);
      if (!org) throw new ApiHttpError(404, 'ORG_NOT_FOUND', 'Organization not found.');
      if (org.domain === 'work') {
        assertOrgEntitlementInDb(
          db,
          org,
          'enterprise_department_budgets',
          actor,
          'api_guard',
          'Departmental budget controls require VANTA Enterprise.'
        );
      }

      const unit = db.structures.find(
        (s) => s.id === payload.structureId && s.organizationId === org.id
      );
      if (!unit) {
        throw new ApiHttpError(404, 'STRUCTURE_NOT_FOUND', 'Target department or branch not found in your organization.');
      }

      const monthlyCoinBudget = Number(payload.monthlyCoinBudget);
      if (!Number.isFinite(monthlyCoinBudget) || monthlyCoinBudget < 0 || monthlyCoinBudget > 10_000_000) {
        throw new ApiHttpError(400, 'INVALID_BUDGET', 'Monthly FocusCoins budget must be between 0 and 10,000,000.');
      }
      const monthlyCashBudgetUsd = Number(payload.monthlyCashBudgetUsd ?? 0);
      if (!Number.isFinite(monthlyCashBudgetUsd) || monthlyCashBudgetUsd < 0 || monthlyCashBudgetUsd > 10_000_000) {
        throw new ApiHttpError(400, 'INVALID_BUDGET', 'Monthly cash budget must be a non-negative amount.');
      }
      const alertThresholdPct = Math.max(1, Math.min(100, Math.round(Number(payload.alertThresholdPct ?? 80))));

      const existing = db.departmentBudgets!.find(
        (b) => b.organizationId === org.id && b.structureId === unit.id
      );
      const nowIso = new Date().toISOString();
      const record: DepartmentBudgetAllocationRecord = {
        id: existing?.id ?? generateId('dbud'),
        organizationId: org.id,
        structureId: unit.id,
        structureName: unit.name,
        monthlyCoinBudget: Math.round(monthlyCoinBudget),
        monthlyCashBudgetUsd: Math.round(monthlyCashBudgetUsd * 100) / 100,
        alertThresholdPct,
        updatedById: actor.id,
        updatedByName: actor.displayName,
        updatedAt: nowIso,
      };
      savedId = record.id;
      if (existing) {
        const idx = db.departmentBudgets!.findIndex((b) => b.id === existing.id);
        db.departmentBudgets![idx] = record;
      } else {
        db.departmentBudgets!.push(record);
      }

      appendAudit(
        db,
        actor,
        'ENTERPRISE_DEPT_BUDGET_UPDATED',
        `Set departmental budget for ${unit.name}: ${record.monthlyCoinBudget} FC / $${record.monthlyCashBudgetUsd}`,
        org.id,
        unit.id
      );
    });

    const db = this.store.read();
    const org = db.organizations.find((o) => o.id === resolvedOrgId)!;
    const departmentBudgets = (db.departmentBudgets ?? []).filter((b) => b.organizationId === org.id);
    return {
      departmentBudget: departmentBudgets.find((b) => b.id === savedId)!,
      departmentBudgets,
      entitlements: evaluateOrganizationEntitlements(db, org),
    };
  }

  async upsertApprovalWorkflow(
    actorId: string,
    payload: {
      enabled: boolean;
      autoApproveBelowCoins?: number;
      requireManagerApproval?: boolean;
      requireOwnerApprovalAboveCoins?: number;
      approverRoles?: AppRole[];
      targetOrgId?: string;
    }
  ): Promise<{
    approvalWorkflow: ApprovalWorkflowConfigRecord;
    entitlements: OrganizationEntitlementSnapshot;
  }> {
    let resolvedOrgId = '';
    await this.store.update((db) => {
      ensureEntitlementCollections(db);
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
      this.assertNotPlatformOwnerOnCustomerOps(actor, 'enterprise approval workflows', payload.targetOrgId);
      if (
        !isBusinessOwner(actor.role) &&
        !isFullOrgAdmin(actor.role) &&
        !hasOrgAdminPermission(actor, 'manage_settings')
      ) {
        this.failAuthz(actor.id, 403, 'PERMISSION_DENIED', 'Organization settings permission is required.');
      }
      const orgId = this.resolveEffectiveOrgIdChecked(actor, payload.targetOrgId);
      resolvedOrgId = orgId;
      const org = db.organizations.find((o) => o.id === orgId);
      if (!org) throw new ApiHttpError(404, 'ORG_NOT_FOUND', 'Organization not found.');
      if (org.domain === 'work') {
        assertOrgEntitlementInDb(
          db,
          org,
          'enterprise_approval_workflows',
          actor,
          'api_guard',
          'Reward approval queues and workflows require VANTA Enterprise.'
        );
      }

      const autoApproveBelowCoins = Math.max(
        0,
        Math.min(1_000_000, Math.round(Number(payload.autoApproveBelowCoins ?? 0) || 0))
      );
      const requireOwnerApprovalAboveCoins = Math.max(
        0,
        Math.min(1_000_000, Math.round(Number(payload.requireOwnerApprovalAboveCoins ?? 1000) || 0))
      );
      const allowedApproverRoles = new Set<AppRole>([
        'work:owner',
        'work:admin',
        'work:branch_admin',
        'work:manager',
        'school:admin',
        'school:branch_admin',
        'school:teacher',
      ]);
      const cleanRoles = Array.isArray(payload.approverRoles)
        ? Array.from(new Set(payload.approverRoles.filter((r) => allowedApproverRoles.has(r))))
        : (['work:owner', 'work:admin', 'work:manager'] as AppRole[]);

      const nowIso = new Date().toISOString();
      const record: ApprovalWorkflowConfigRecord = {
        organizationId: org.id,
        enabled: Boolean(payload.enabled),
        autoApproveBelowCoins,
        requireManagerApproval: payload.requireManagerApproval !== false,
        requireOwnerApprovalAboveCoins,
        approverRoles: cleanRoles.length > 0 ? cleanRoles : ['work:owner'],
        updatedById: actor.id,
        updatedByName: actor.displayName,
        updatedAt: nowIso,
      };
      const idx = db.approvalWorkflowConfigs!.findIndex((w) => w.organizationId === org.id);
      if (idx >= 0) db.approvalWorkflowConfigs![idx] = record;
      else db.approvalWorkflowConfigs!.push(record);

      appendAudit(
        db,
        actor,
        'ENTERPRISE_APPROVAL_WORKFLOW_UPDATED',
        `Updated approval workflow (enabled=${record.enabled}, autoApprove<${record.autoApproveBelowCoins}, ownerAbove>=${record.requireOwnerApprovalAboveCoins})`,
        org.id,
        org.id
      );
    });

    const db = this.store.read();
    const org = db.organizations.find((o) => o.id === resolvedOrgId)!;
    return {
      approvalWorkflow: (db.approvalWorkflowConfigs ?? []).find((w) => w.organizationId === org.id)!,
      entitlements: evaluateOrganizationEntitlements(db, org),
    };
  }

  async purchaseAdditionalSeats(
    actorId: string,
    payload: {
      additionalSeats: number;
      reason?: string;
      paymentConfirmed?: boolean;
      targetOrgId?: string;
    }
  ): Promise<{
    purchase: AdditionalSeatPurchaseRecord;
    subscription: BusinessSubscriptionBundle;
  }> {
    let resolvedOrgId = '';
    let purchaseRecord!: AdditionalSeatPurchaseRecord;

    await this.store.update((db) => {
      ensureEntitlementCollections(db);
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
      const rawPayload = payload as Record<string, unknown>;
      if (
        rawPayload.paymentStatus !== undefined ||
        rawPayload.status !== undefined ||
        rawPayload.providerTransactionId !== undefined
      ) {
        this.failAuthz(
          actor.id,
          403,
          'PAYMENT_STATUS_CLIENT_FORBIDDEN',
          'Payment settlement status cannot be asserted directly by the client.'
        );
      }
      if (!isBusinessOwner(actor.role) && !isPlatformAdmin(actor.role) && actor.role !== 'school:admin') {
        this.failAuthz(
          actor.id,
          403,
          'BILLING_OWNER_ONLY',
          'Only the Business Owner or platform administrator can purchase additional seats.'
        );
      }
      if (!isPlatformAdmin(actor.role) && isPaymentGatewayStrictMode()) {
        throw new ApiHttpError(
          402,
          'PAYMENT_GATEWAY_VERIFICATION_REQUIRED',
          'Seat expansion billing must be confirmed through a verified payment gateway webhook.'
        );
      }
      const orgId = this.resolveEffectiveOrgIdChecked(actor, payload.targetOrgId);
      resolvedOrgId = orgId;
      const org = db.organizations.find((o) => o.id === orgId);
      const sub = (db.subscriptions ?? []).find((s) => s.organizationId === orgId);
      if (!org || !sub) throw new ApiHttpError(404, 'SUBSCRIPTION_NOT_FOUND', 'Subscription record not found.');

      if (org.domain === 'work') {
        assertOrgEntitlementInDb(
          db,
          org,
          'enterprise_seat_expansion',
          actor,
          'seat_guard',
          'Authorized paid seat expansion is available exclusively on VANTA Enterprise.'
        );
      }

      const seatDelta = Math.round(Number(payload.additionalSeats));
      if (!Number.isFinite(seatDelta) || seatDelta < 1 || seatDelta > 10_000) {
        throw new ApiHttpError(400, 'INVALID_SEAT_DELTA', 'Additional seats must be between 1 and 10,000.');
      }

      if (!isPlatformAdmin(actor.role) && !payload.paymentConfirmed) {
        throw new ApiHttpError(
          400,
          'PAYMENT_CONFIRMATION_REQUIRED',
          'Payment confirmation is required to activate additional seats.'
        );
      }

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const planDef = getEffectivePlanMatrixMap(db)[normalizeOfficialPlan(sub.planTier)];
      const unitPriceUsd = planDef.perExtraSeatUsd > 0 ? planDef.perExtraSeatUsd : 4;
      const cycleMultiplier = sub.billingCycle === 'annual' ? 12 * 0.9 : sub.billingCycle === 'quarterly' ? 3 : 1;
      const totalAmountUsd = Math.round(seatDelta * unitPriceUsd * cycleMultiplier);

      purchaseRecord = {
        id: generateId('seat'),
        organizationId: org.id,
        subscriptionId: sub.id,
        seatDelta,
        unitPriceUsd,
        totalAmountUsd,
        billingCycle: sub.billingCycle,
        paymentStatus: 'paid',
        provider: 'manual',
        activatedAt: nowIso,
        authorizedById: actor.id,
        authorizedByName: actor.displayName,
        reason: payload.reason?.trim() || `Purchased +${seatDelta} additional Enterprise seats`,
        createdAt: nowIso,
      };
      db.additionalSeatPurchases!.unshift(purchaseRecord);

      const nextSeats = Math.min(25_000, sub.seatLimit + seatDelta);
      const priced = computeCanonicalPlanPricing(sub.planTier, nextSeats, sub.billingCycle, db);
      sub.seatLimit = priced.seatLimit;
      sub.includedSeats = priced.includedSeats;
      sub.additionalPurchasedSeats = Math.max(0, sub.seatLimit - priced.includedSeats);
      sub.monthlyPriceUsd = sub.isTrial ? 0 : priced.monthlyPriceUsd;
      sub.contractPriceUsd = sub.isTrial ? 0 : priced.contractTotalUsd;
      sub.updatedAt = nowIso;

      org.seatLimit = sub.seatLimit;
      org.monthlyPriceEstimate = sub.monthlyPriceUsd;

      const activeCtr = (db.subscriptionContracts ?? []).find(
        (c) => c.organizationId === org.id && (c.status === 'active' || c.status === 'extended')
      );
      if (activeCtr) {
        activeCtr.seatLimit = sub.seatLimit;
        activeCtr.priceMonthlyUsd = sub.monthlyPriceUsd;
        activeCtr.contractTotalUsd = sub.contractPriceUsd;
      }

      if (!Array.isArray(db.subscriptionPayments)) db.subscriptionPayments = [];
      db.subscriptionPayments.unshift({
        id: generateId('pay'),
        subscriptionId: sub.id,
        organizationId: org.id,
        amountUsd: totalAmountUsd,
        currency: 'USD',
        status: 'paid',
        billingPeriodStart: nowIso,
        billingPeriodEnd: sub.endDate,
        dueDate: nowIso,
        paidAt: nowIso,
        method: 'card',
        invoiceNumber: `INV-${nowIso.slice(0, 4)}-${crypto.randomInt(1000, 9999)}`,
        notes: `Enterprise seat expansion (+${seatDelta} seats at $${unitPriceUsd}/seat).`,
        recordedById: actor.id,
        recordedByName: actor.displayName,
        createdAt: nowIso,
      });

      appendSubscriptionHistory(db, {
        subscriptionId: sub.id,
        organizationId: org.id,
        organizationName: org.name,
        action: 'plan_changed',
        actorId: actor.id,
        actorName: actor.displayName,
        actorRole: actor.role,
        reason: `Authorized paid expansion of +${seatDelta} Enterprise seats (new cap: ${sub.seatLimit}).`,
        newValues: { seatLimit: sub.seatLimit, additionalSeatsAdded: seatDelta, amountUsd: totalAmountUsd },
        createdAt: nowIso,
      });

      appendAudit(
        db,
        actor,
        'BUSINESS_SUBSCRIPTION_SEATS_PURCHASED',
        `Purchased +${seatDelta} additional Enterprise seats (total seats=${sub.seatLimit}, $${totalAmountUsd})`,
        org.id,
        purchaseRecord.id
      );
    });

    return {
      purchase: purchaseRecord,
      subscription: this.getBusinessSubscription(actorId, resolvedOrgId),
    };
  }

  async cancelScheduledPlanChange(actorId: string, targetOrgId?: string): Promise<BusinessSubscriptionBundle> {
    let resolvedOrgId = '';
    await this.store.update((db) => {
      const actor = db.users.find((u) => u.id === actorId);
      if (!actor) throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'Actor not found.');
      if (!isBusinessOwner(actor.role) && !isPlatformAdmin(actor.role) && actor.role !== 'school:admin') {
        this.failAuthz(
          actor.id,
          403,
          'BILLING_OWNER_ONLY',
          'Only the Business Owner or platform administrator can cancel scheduled plan changes.'
        );
      }
      const orgId = this.resolveEffectiveOrgIdChecked(actor, targetOrgId);
      resolvedOrgId = orgId;
      const org = db.organizations.find((o) => o.id === orgId);
      const sub = (db.subscriptions ?? []).find((s) => s.organizationId === orgId);
      if (!org || !sub) throw new ApiHttpError(404, 'SUBSCRIPTION_NOT_FOUND', 'Subscription record not found.');
      if (!sub.scheduledPlanChange) {
        throw new ApiHttpError(404, 'NO_SCHEDULED_CHANGE', 'No scheduled plan downgrade is pending.');
      }

      const prevTarget = sub.scheduledPlanChange.targetPlanTier;
      sub.scheduledPlanChange = undefined;
      sub.updatedAt = new Date().toISOString();

      appendSubscriptionHistory(db, {
        subscriptionId: sub.id,
        organizationId: org.id,
        organizationName: org.name,
        action: 'plan_changed',
        actorId: actor.id,
        actorName: actor.displayName,
        actorRole: actor.role,
        reason: `Cancelled scheduled downgrade to ${prevTarget}; keeping ${sub.planName}.`,
        createdAt: sub.updatedAt,
      });

      appendAudit(
        db,
        actor,
        'BUSINESS_SUBSCRIPTION_SCHEDULED_CHANGE_CANCELLED',
        `Cancelled scheduled downgrade to ${prevTarget} on ${org.name}`,
        org.id,
        sub.id
      );
    });

    return this.getBusinessSubscription(actorId, resolvedOrgId);
  }

  getPlatformEntitlementAudit(actorId: string): FeatureEntitlementAuditBundle {
    const db = this.store.read();
    const actor = db.users.find((u) => u.id === actorId);
    if (!actor || !isPlatformAdmin(actor.role)) {
      this.failAuthz(
        actorId,
        403,
        'PLATFORM_ADMIN_REQUIRED',
        'Platform Super Admin access is required to view feature entitlement audits.'
      );
    }
    return buildFeatureEntitlementAuditBundle(db, actor.organizationId);
  }

  async grantTemporaryEntitlement(
    actorId: string,
    payload: {
      organizationId: string;
      featureKey?: EntitlementFeatureKey;
      extraSeats?: number;
      expiresAt: string;
      reason: string;
      stepUpPassword?: string;
    },
    sid?: string
  ): Promise<{ grant: TemporaryEntitlementGrantRecord; audit: FeatureEntitlementAuditBundle }> {
    const preSnap = this.store.read();
    const preActor = preSnap.users.find((u) => u.id === actorId);
    if (!preActor || !isPlatformAdmin(preActor.role)) {
      this.failAuthz(
        actorId,
        403,
        'ROOT_SUPER_ADMIN_ONLY',
        'Only the Root Platform Owner can issue temporary entitlement grants.'
      );
    }
    const cleanReason = (payload.reason ?? '').trim();
    if (cleanReason.length < 3) {
      throw new ApiHttpError(400, 'REASON_REQUIRED', 'A written reason (at least 3 characters) is required.');
    }
    const expMs = Date.parse(payload.expiresAt ?? '');
    if (!Number.isFinite(expMs) || expMs <= Date.now()) {
      throw new ApiHttpError(400, 'INVALID_EXPIRY', 'Temporary grant expiration must be a valid future timestamp.');
    }
    const hasFeature = Boolean(payload.featureKey);
    const extraSeats =
      typeof payload.extraSeats === 'number' && Number.isFinite(payload.extraSeats)
        ? Math.round(payload.extraSeats)
        : 0;
    if (!hasFeature && extraSeats < 1) {
      throw new ApiHttpError(400, 'INVALID_GRANT', 'Specify either a valid featureKey or at least 1 extra seat.');
    }
    if (payload.featureKey && !(ALL_ENTITLEMENT_FEATURES as readonly string[]).includes(payload.featureKey)) {
      throw new ApiHttpError(400, 'INVALID_FEATURE_KEY', 'Unknown entitlement feature key.');
    }

    let createdGrant!: TemporaryEntitlementGrantRecord;
    await this.store.update((db) => {
      ensureEntitlementCollections(db);
      const actor = this.assertMainCompanyOwner(db, actorId);
      this.assertSuperAdminStepUp(db, actor, sid, payload.stepUpPassword);

      const org = db.organizations.find((o) => o.id === payload.organizationId);
      if (!org || org.id === actor.organizationId) {
        throw new ApiHttpError(404, 'ORG_NOT_FOUND', 'Target customer organization not found.');
      }

      const nowIso = new Date().toISOString();
      createdGrant = {
        id: generateId('tgr'),
        organizationId: org.id,
        organizationName: org.name,
        featureKey: payload.featureKey,
        extraSeats: extraSeats >= 1 ? extraSeats : undefined,
        reason: cleanReason,
        grantedById: actor.id,
        grantedByName: actor.displayName,
        createdAt: nowIso,
        expiresAt: new Date(expMs).toISOString(),
        status: 'active',
      };
      db.temporaryEntitlementGrants!.unshift(createdGrant);

      appendAudit(
        db,
        actor,
        'ENTITLEMENT_TEMPORARY_GRANT_CREATED',
        `Granted temporary entitlement (${createdGrant.featureKey ?? `+${createdGrant.extraSeats} seats`}) to ${org.name} until ${createdGrant.expiresAt.slice(0, 10)}: ${cleanReason}`,
        actor.organizationId,
        createdGrant.id
      );
    });

    return {
      grant: createdGrant,
      audit: this.getPlatformEntitlementAudit(actorId),
    };
  }

  async revokeTemporaryEntitlement(
    actorId: string,
    grantId: string,
    payload: { reason: string; stepUpPassword?: string },
    sid?: string
  ): Promise<{ grant: TemporaryEntitlementGrantRecord; audit: FeatureEntitlementAuditBundle }> {
    const preSnap = this.store.read();
    const preActor = preSnap.users.find((u) => u.id === actorId);
    if (!preActor || !isPlatformAdmin(preActor.role)) {
      this.failAuthz(
        actorId,
        403,
        'ROOT_SUPER_ADMIN_ONLY',
        'Only the Root Platform Owner can revoke temporary entitlement grants.'
      );
    }
    const cleanReason = (payload.reason ?? '').trim();
    if (cleanReason.length < 3) {
      throw new ApiHttpError(400, 'REASON_REQUIRED', 'A written revocation reason (at least 3 characters) is required.');
    }

    let revokedGrant!: TemporaryEntitlementGrantRecord;
    await this.store.update((db) => {
      ensureEntitlementCollections(db);
      const actor = this.assertMainCompanyOwner(db, actorId);
      this.assertSuperAdminStepUp(db, actor, sid, payload.stepUpPassword);

      const grant = db.temporaryEntitlementGrants!.find((g) => g.id === grantId);
      if (!grant) {
        throw new ApiHttpError(404, 'GRANT_NOT_FOUND', 'Temporary entitlement grant not found.');
      }
      grant.status = 'revoked';
      grant.revokedAt = new Date().toISOString();
      grant.revokedById = actor.id;
      grant.revokedReason = cleanReason;
      revokedGrant = grant;

      appendAudit(
        db,
        actor,
        'ENTITLEMENT_TEMPORARY_GRANT_REVOKED',
        `Revoked temporary entitlement grant ${grant.id} for ${grant.organizationName}: ${cleanReason}`,
        actor.organizationId,
        grant.id
      );
    });

    return {
      grant: revokedGrant,
      audit: this.getPlatformEntitlementAudit(actorId),
    };
  }
}
