import type {
  AdditionalSeatPurchaseRecord,
  AdminPermissionKey,
  AdvancedAnalyticsPayload,
  AgeGroupTier,
  AnalyticsFilterParams,
  AppRole,
  ApprovalWorkflowConfigRecord,
  AuditLogRecord,
  BenefitFundingType,
  BenefitsAnalyticsSummary,
  BusinessOnboardingInviteSummary,
  BusinessPlanOption,
  BusinessSubscriptionBundle,
  ChallengeRecord,
  ClassTimetableRecord,
  CoinLedgerRecord,
  DepartmentBudgetAllocationRecord,
  EnterpriseSlaConfigRecord,
  EntitlementFeatureKey,
  FeatureEntitlementAuditBundle,
  FocusEventRecord,
  FocusInterruptionReason,
  FocusInterruptionRecord,
  FocusSessionMode,
  FocusSessionRecord,
  GlobalFinancialDashboardPayload,
  GoalRecord,
  GranularPermissionKey,
  LiveLessonSessionRecord,
  ManagerDelegationFlags,
  NotificationRecord,
  OrgAccessCodeSummary,
  OrgAnalyticsSummary,
  OrganizationEntitlementSnapshot,
  OrganizationFeaturesConfig,
  OrganizationInterruptionPolicy,
  OrganizationRecord,
  OrganizationRewardBudgetConfig,
  PersonalAnalyticsSummary,
  PlatformBusinessOwnerItem,
  PlatformOrganizationCommercialSummary,
  PlatformPlanConfigRecord,
  PlatformSettingsRecord,
  RedemptionRecord,
  RedemptionStatus,
  RewardCategoryRecord,
  RewardProviderType,
  RewardStoreItemRecord,
  ScheduledPlanChangeRecord,
  SchoolGeofenceConfig,
  SchoolMonitoringReportBundle,
  StructureUnitRecord,
  StudentSchoolScheduleContext,
  SubscriptionBillingCycle,
  SubscriptionContractRecord,
  SubscriptionDashboardBundle,
  SubscriptionHistoryRecord,
  SubscriptionPaymentRecord,
  SubscriptionPlanTier,
  SubscriptionStatus,
  SupportedCurrency,
  TaskPriority,
  TaskRecord,
  TaskScope,
  TaskStatus,
  TemporaryEntitlementGrantRecord,
  TenantSubscriptionRecord,
  TimetableOverrideRecord,
  TimetableSlotRecord,
  UserPreferencesRecord,
  WorkScheduleConfig,
} from '../server/types';
import type { SanitizedUser } from '../server/focusBackend';

export interface WorkspaceLeaderboardEntry {
  userId: string;
  displayName: string;
  role: AppRole;
  streakDays: number;
  weeklyFocusedMinutes: number;
  level: number;
  coinsBalance?: number;
}

export interface TeacherRosterMember {
  id: string;
  displayName: string;
  email: string;
  role: AppRole;
  structureId?: string;
  coinsBalance: number;
  streakDays: number;
  weeklyFocusedMinutes: number;
  level: number;
  loyaltyTier?: 'Silver' | 'Gold' | 'Platinum';
  status: 'active' | 'invited' | 'suspended';
}

export interface OrgInvitationSummary {
  id: string;
  userId: string;
  organizationId: string;
  email: string;
  displayName: string;
  role: AppRole;
  structureId?: string;
  adminPermissions?: AdminPermissionKey[];
  status: 'pending' | 'accepted' | 'revoked' | 'expired';
  createdById: string;
  createdAt: string;
  expiresAt: string;
  usedAt?: string;
  revokedAt?: string;
}

export interface AuditChainIntegritySummary {
  valid: boolean;
  totalChecked: number;
  brokenAtSequence?: number;
}

export interface PlatformOverviewSummary {
  organizations: OrganizationRecord[];
  totalUsers: number;
  totalActiveRedemptions: number;
  totalCoinsIssued: number;
  totalMonthlyRecurringRevenue: number;
  platformSettings?: PlatformSettingsRecord;
  platformPlans?: PlatformPlanConfigRecord[];
  superAdmins?: SanitizedUser[];
  auditIntegrity?: AuditChainIntegritySummary;
  securityEventsCount?: number;
}

export interface PlatformControlOverviewPayload {
  isRootSuperAdmin: boolean;
  officialRootOwnerEmail?: string;
  officialRootOwnerName?: string;
  officialRootOwnerIdentificationCode?: string;
  platformSettings?: PlatformSettingsRecord;
  platformPlans: PlatformPlanConfigRecord[];
  superAdmins: SanitizedUser[];
  pendingSuperAdminInvites: OrgInvitationSummary[];
  businessOnboardingInvites: BusinessOnboardingInviteSummary[];
  businessOwners?: PlatformBusinessOwnerItem[];
  organizations: Array<{
    organization: OrganizationRecord;
    subscription: TenantSubscriptionRecord | null;
    totalUsers: number;
    activeUsers: number;
    activeEmployeeCount: number;
    onlineEmployeeCount: number;
    pendingInvitationCount: number;
    occupiedSeats: number;
    seatLimit: number;
    remainingSeats: number;
    seatUtilizationPct: number;
    committedUtilizationPct: number;
    overLimit: boolean;
    approachingLimit: boolean;
    commercialSummary: PlatformOrganizationCommercialSummary;
    contracts: SubscriptionContractRecord[];
    recentPayments: SubscriptionPaymentRecord[];
    recentBillingHistory: SubscriptionHistoryRecord[];
    ownersAndAdmins: SanitizedUser[];
  }>;
  auditChain: AuditChainIntegritySummary;
  recentSecurityEvents: AuditLogRecord[];
  recentAuditLogs: AuditLogRecord[];
  metrics: {
    totalOrganizations: number;
    activeOrganizations: number;
    trialingOrganizations: number;
    suspendedOrganizations: number;
    cancelledOrganizations: number;
    expiredOrganizations: number;
    pastDueOrGraceOrganizations?: number;
    pendingPaymentOrganizations?: number;
    totalActiveEmployeeAccounts: number;
    totalOnlineEmployees: number;
    totalPendingInvitations: number;
    organizationsOverLimit: number;
    organizationsApproachingLimit: number;
    totalUsers: number;
    totalBusinessOwners?: number;
    activeSubscriptions?: number;
    trialSubscriptions?: number;
    expiredSubscriptions?: number;
    cancelledSubscriptions?: number;
    payingOrganizations?: number;
    unpaidOrganizations?: number;
    mrrUsd?: number;
    arrUsd?: number;
    totalRevenueUsd?: number;
    verifiedRevenueUsd?: number;
    verifiedMrrUsd?: number;
    verifiedArrUsd?: number;
    totalFocusMinutes: number;
    totalSecurityDenials: number;
  };
}

export interface WorkspaceSubscriptionSummary {
  isTrial: boolean;
  trialExpired?: boolean;
  status: SubscriptionStatus;
  planTier: SubscriptionPlanTier;
  planName: string;
  endDate?: string;
  trialEndsAt?: string;
  daysRemaining?: number;
  scheduledPlanChange?: ScheduledPlanChangeRecord;
}

export interface WorkspacePayload {
  currentUser: SanitizedUser;
  organization: OrganizationRecord;
  subscriptionSummary?: WorkspaceSubscriptionSummary;
  entitlements?: OrganizationEntitlementSnapshot;
  structures: StructureUnitRecord[];
  storeItems: RewardStoreItemRecord[];
  rewardCategories?: RewardCategoryRecord[];
  benefitsAnalytics?: BenefitsAnalyticsSummary | null;
  mySessions: FocusSessionRecord[];
  activeSession: FocusSessionRecord | null;
  activeSessionEvents: FocusEventRecord[];
  tasks: TaskRecord[];
  goals: GoalRecord[];
  myRedemptions: RedemptionRecord[];
  orgRedemptions: RedemptionRecord[];
  myLedger: CoinLedgerRecord[];
  orgLedger: CoinLedgerRecord[];
  challenges: ChallengeRecord[];
  notifications: NotificationRecord[];
  leaderboard: WorkspaceLeaderboardEntry[];
  teacherRoster: TeacherRosterMember[];
  authorizedStructureIds?: string[];
  personalAnalytics: PersonalAnalyticsSummary;
  orgAnalytics: OrgAnalyticsSummary | null;
  advancedAnalytics: AdvancedAnalyticsPayload | null;
  adminUsers: SanitizedUser[];
  orgInvitations?: OrgInvitationSummary[];
  orgAccessCodes?: OrgAccessCodeSummary[];
  auditLogs: AuditLogRecord[];
  platformOverview: PlatformOverviewSummary | null;
  schoolScheduleContext: StudentSchoolScheduleContext | null;
}

export interface PublicBootstrapPayload {
  setupRequired: boolean;
  demoAuthEnabled: boolean;
  matchedOrganizationId?: string;
  trialEnabled?: boolean;
  trialPolicy?: {
    trialEnabled: boolean;
    defaultTrialDays: number;
    trialDefaultPlanTier: SubscriptionPlanTier;
    trialSeatLimit: number;
  };
  plans?: BusinessPlanOption[];
  organizations: Array<{
    id: string;
    domain: 'school' | 'work';
    ageGroupTier: AgeGroupTier;
    name: string;
    tagline: string;
    logoUrl?: string;
    customSubdomain?: string;
    currency: SupportedCurrency;
    timezone: string;
    brandAccent: string;
    subscriptionPlan: string;
  }>;
  previewAccounts: Array<{
    id: string;
    role: AppRole;
    domain: 'school' | 'work' | 'platform';
    displayName: string;
    organizationName: string;
    email: string;
  }>;
}

export interface BusinessOnboardingInvitePreviewPayload {
  valid: boolean;
  id: string;
  codePreview: string;
  targetOrganizationId?: string;
  targetOrganizationName?: string;
  intendedCompanyName?: string;
  intendedEmail?: string;
  planTier?: SubscriptionPlanTier;
  seatLimit?: number;
  expiresAt: string;
  remainingUses: number;
  trialEnabled: boolean;
  defaultTrialDays: number;
}

export interface OrgAccessCodePreviewPayload {
  valid: boolean;
  id: string;
  organizationId: string;
  organizationName: string;
  codeType: 'manager' | 'employee';
  assignedRole: 'work:manager' | 'work:employee';
  label: string;
  structureId?: string;
  structureName?: string;
  expiresAt: string;
  remainingUses: number;
}

export interface InvitationDetails {
  userId: string;
  email: string;
  token: string;
  expiresAt: string;
}

export interface InvitationPreviewPayload {
  email: string;
  displayName: string;
  role: AppRole;
  organizationName: string;
  expiresAt: string;
}

export interface AuthResponsePayload {
  token: string;
  workspace: WorkspacePayload;
  rememberMe?: boolean;
  expiresAt?: string;
}

export class FocusApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function apiRequest<T>(
  path: string,
  options: {
    method?: string;
    token?: string | null;
    body?: unknown;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(path, {
    method: options.method ?? 'GET',
    credentials: 'same-origin',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (!res.ok) {
    let errBody: { error?: string; message?: string } = {};
    try {
      errBody = await res.json();
    } catch {
      // Non-JSON error response
    }
    throw new FocusApiError(
      res.status,
      errBody.error ?? 'API_ERROR',
      errBody.message ?? `Request failed (${res.status})`
    );
  }

  return (await res.json()) as T;
}

export const focusApi = {
  getPublicBootstrap: (subdomainOrOrgSlug?: string) =>
    apiRequest<PublicBootstrapPayload>(
      subdomainOrOrgSlug
        ? `/api/bootstrap/public?subdomain=${encodeURIComponent(subdomainOrOrgSlug)}`
        : '/api/bootstrap/public'
    ),

  getSession: () =>
    apiRequest<{ session: AuthResponsePayload | null; expiredReason?: string }>('/api/auth/session'),

  logout: (token?: string | null) =>
    apiRequest<{ ok: boolean }>('/api/auth/logout', { method: 'POST', token }),

  logoutAll: (token?: string | null) =>
    apiRequest<{ ok: boolean; revokedCount: number }>('/api/auth/logout-all', {
      method: 'POST',
      token,
    }),

  bootstrapAdmin: (payload: {
    displayName: string;
    email: string;
    password: string;
    organizationName?: string;
    currency?: SupportedCurrency;
    timezone?: string;
  }) =>
    apiRequest<AuthResponsePayload>('/api/auth/bootstrap-admin', {
      method: 'POST',
      body: payload,
    }),

  login: (
    email: string,
    password: string,
    options?: { totpCode?: string; recoveryCode?: string; rememberMe?: boolean }
  ) =>
    apiRequest<AuthResponsePayload>('/api/auth/login', {
      method: 'POST',
      body: {
        email,
        password,
        ...(options?.totpCode ? { totpCode: options.totpCode } : {}),
        ...(options?.recoveryCode ? { recoveryCode: options.recoveryCode } : {}),
        ...(options?.rememberMe !== undefined ? { rememberMe: Boolean(options.rememberMe) } : {}),
      },
    }),

  beginMfaSetup: (token: string) =>
    apiRequest<{ secret: string; otpauthUri: string; issuer: string }>('/api/auth/mfa/setup', {
      method: 'POST',
      token,
    }),

  confirmMfaSetup: (token: string, totpCode: string) =>
    apiRequest<{ mfaEnabled: true; backupCodes: string[] }>('/api/auth/mfa/confirm', {
      method: 'POST',
      token,
      body: { totpCode },
    }),

  disableMfa: (token: string, password: string, code: string) =>
    apiRequest<{ mfaEnabled: false }>('/api/auth/mfa/disable', {
      method: 'POST',
      token,
      body: { password, code },
    }),

  requestEmailVerification: (token: string) =>
    apiRequest<{
      accepted: true;
      emailDelivery: {
        delivered: boolean;
        status: 'sent' | 'not_configured' | 'failed';
        provider: string;
        messageId?: string;
        reason?: string;
      };
    }>('/api/auth/email-verification/request', {
      method: 'POST',
      token,
    }),

  verifyEmailToken: (verificationToken: string) =>
    apiRequest<{ verified: true; email: string }>('/api/auth/email-verification/verify', {
      method: 'POST',
      body: { token: verificationToken },
    }),

  register: (payload: {
    displayName: string;
    email: string;
    password: string;
    domain: 'school' | 'work';
    role: 'school:student' | 'school:teacher' | 'work:employee' | 'work:customer';
    organizationId?: string;
  }) =>
    apiRequest<AuthResponsePayload>('/api/auth/register', {
      method: 'POST',
      body: payload,
    }),

  previewInvitation: (inviteToken: string) =>
    apiRequest<InvitationPreviewPayload>(
      `/api/auth/invitations/preview?token=${encodeURIComponent(inviteToken)}`
    ),

  acceptInvitation: (token: string, password: string) =>
    apiRequest<AuthResponsePayload>('/api/auth/invitations/accept', {
      method: 'POST',
      body: { token, password },
    }),

  forgotPassword: (email: string) =>
    apiRequest<{ accepted: boolean; message: string }>(
      '/api/auth/forgot-password',
      { method: 'POST', body: { email } }
    ),

  resetPassword: (email: string, recoveryCode: string, newPassword: string) =>
    apiRequest<{ reset: boolean }>('/api/auth/reset-password', {
      method: 'POST',
      body: { email, recoveryCode, newPassword },
    }),

  switchPreviewRole: (role: AppRole) =>
    apiRequest<AuthResponsePayload>('/api/auth/switch-preview', {
      method: 'POST',
      body: { role },
    }),

  registerBusinessOwner: (payload: {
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
    paymentConfirmed: boolean;
  }) =>
    apiRequest<AuthResponsePayload>('/api/auth/register-business', {
      method: 'POST',
      body: payload,
    }),

  startFreeTrial: (payload: {
    businessName: string;
    ownerName: string;
    email: string;
    password: string;
    phoneNumber?: string;
    countryCode?: string;
    currency?: SupportedCurrency;
    timezone?: string;
  }) =>
    apiRequest<AuthResponsePayload>('/api/auth/start-trial', {
      method: 'POST',
      body: payload,
    }),

  previewBusinessOnboardingInvite: (codeOrToken: string) =>
    apiRequest<BusinessOnboardingInvitePreviewPayload>(
      `/api/auth/business-invitations/preview?code=${encodeURIComponent(codeOrToken)}`
    ),

  registerWithBusinessInvite: (payload: {
    codeOrToken: string;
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
  }) =>
    apiRequest<AuthResponsePayload>('/api/auth/register-with-business-invite', {
      method: 'POST',
      body: payload,
    }),

  previewOrgAccessCode: (code: string) =>
    apiRequest<OrgAccessCodePreviewPayload>(
      `/api/auth/access-codes/preview?code=${encodeURIComponent(code)}`
    ),

  registerWithOrgAccessCode: (payload: {
    code: string;
    displayName: string;
    email: string;
    password: string;
    phoneNumber?: string;
  }) =>
    apiRequest<AuthResponsePayload>('/api/auth/register-with-access-code', {
      method: 'POST',
      body: payload,
    }),

  getWorkspace: (token: string, orgId?: string) =>
    apiRequest<WorkspacePayload>(
      orgId ? `/api/workspace?orgId=${encodeURIComponent(orgId)}` : '/api/workspace',
      { token }
    ),

  updatePreferences: (
    token: string,
    patch: Partial<UserPreferencesRecord> & { displayName?: string; clearAgeGroupOverride?: boolean }
  ) =>
    apiRequest<WorkspacePayload>('/api/profile/preferences', {
      method: 'PATCH',
      token,
      body: patch,
    }),

  markNotificationRead: (token: string, notificationId: string) =>
    apiRequest<WorkspacePayload>(`/api/notifications/${encodeURIComponent(notificationId)}/read`, {
      method: 'PATCH',
      token,
    }),

  startFocusSession: (
    token: string,
    targetDurationSeconds: number,
    structureId?: string,
    sessionMode: FocusSessionMode = 'focus',
    taskId?: string,
    goalId?: string,
    gps?: {
      latitude?: number;
      longitude?: number;
      accuracyMeters?: number;
      permissionStatus?: 'granted' | 'denied' | 'unavailable';
      parentalConsentConfirmed?: boolean;
    }
  ) =>
    apiRequest<WorkspacePayload>('/api/focus/start', {
      method: 'POST',
      token,
      body: { targetDurationSeconds, structureId, sessionMode, taskId, goalId, gps },
    }),

  pauseFocusSession: (token: string, sessionId: string) =>
    apiRequest<WorkspacePayload>(`/api/focus/${encodeURIComponent(sessionId)}/pause`, {
      method: 'POST',
      token,
    }),

  resumeFocusSession: (token: string, sessionId: string) =>
    apiRequest<WorkspacePayload>(`/api/focus/${encodeURIComponent(sessionId)}/resume`, {
      method: 'POST',
      token,
    }),

  logFocusBreak: (token: string, sessionId: string, breakNote?: string) =>
    apiRequest<WorkspacePayload>(`/api/focus/${encodeURIComponent(sessionId)}/break`, {
      method: 'POST',
      token,
      body: { breakNote },
    }),

  syncFocusSession: (token: string, sessionId: string) =>
    apiRequest<WorkspacePayload>(`/api/focus/${encodeURIComponent(sessionId)}/sync`, {
      method: 'POST',
      token,
    }),

  completeFocusSession: (token: string, sessionId: string) =>
    apiRequest<{
      completion: {
        session: FocusSessionRecord;
        validatedMinutes: number;
        earnedCoins: number;
        earnedXp: number;
      };
      workspace: WorkspacePayload;
    }>(`/api/focus/${encodeURIComponent(sessionId)}/complete`, {
      method: 'POST',
      token,
    }),

  recordFocusInterruption: (
    token: string,
    sessionId: string,
    payload: { reason?: FocusInterruptionReason; clientLeftAtMs?: number },
    keepalive = false
  ) =>
    fetch(`/api/focus/${encodeURIComponent(sessionId)}/interrupt`, {
      method: 'POST',
      keepalive,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify(payload),
    }).then(async (res) => {
      if (!res.ok) {
        let errBody: { error?: string; message?: string } = {};
        try {
          errBody = await res.json();
        } catch {
          // ignore
        }
        throw new FocusApiError(
          res.status,
          errBody.error ?? 'API_ERROR',
          errBody.message ?? `Request failed (${res.status})`
        );
      }
      return (await res.json()) as {
        interruption: FocusInterruptionRecord | null;
        workspace: WorkspacePayload;
      };
    }),

  reconcileFocusInterruptionReturn: (
    token: string,
    sessionId: string,
    payload: {
      reason?: FocusInterruptionReason;
      clientLeftAtMs?: number;
      clientReturnedAtMs?: number;
    }
  ) =>
    apiRequest<{
      interruption: FocusInterruptionRecord | null;
      policyOutcome:
        | 'paused_for_review'
        | 'within_grace'
        | 'auto_resumed'
        | 'auto_closed'
        | 'already_closed';
      workspace: WorkspacePayload;
    }>(`/api/focus/${encodeURIComponent(sessionId)}/interruption-return`, {
      method: 'POST',
      token,
      body: payload,
    }),

  abandonFocusSession: (token: string, sessionId: string) =>
    apiRequest<{
      abandoned: {
        session: FocusSessionRecord;
        validatedMinutes: number;
        earnedCoins: number;
        isAbandoned: boolean;
      };
      workspace: WorkspacePayload;
    }>(`/api/focus/${encodeURIComponent(sessionId)}/abandon`, {
      method: 'POST',
      token,
    }),

  redeemReward: (
    token: string,
    rewardId: string,
    orgId?: string,
    idempotencyKey?: string
  ) =>
    apiRequest<{ redemption: RedemptionRecord; workspace: WorkspacePayload }>('/api/store/redeem', {
      method: 'POST',
      token,
      body: { rewardId, orgId, idempotencyKey },
    }),

  customerLoyaltyCheckin: (token: string) =>
    apiRequest<WorkspacePayload>('/api/loyalty/checkin', {
      method: 'POST',
      token,
    }),

  adjustMemberPoints: (
    token: string,
    payload: { targetUserId: string; mode: 'award' | 'deduct'; amount: number; reason: string }
  ) =>
    apiRequest<WorkspacePayload>('/api/teacher/points', {
      method: 'POST',
      token,
      body: payload,
    }),

  createStructure: (
    token: string,
    payload: {
      name: string;
      structureType: StructureUnitRecord['structureType'];
      leadUserId?: string;
      parentBranchId?: string;
      targetOrgId?: string;
    }
  ) =>
    apiRequest<WorkspacePayload>('/api/teacher/structures', {
      method: 'POST',
      token,
      body: payload,
    }),

  updateStructure: (
    token: string,
    structureId: string,
    patch: {
      name?: string;
      structureType?: StructureUnitRecord['structureType'];
      leadUserId?: string | null;
      active?: boolean;
      targetOrgId?: string;
    }
  ) =>
    apiRequest<WorkspacePayload>(`/api/structures/${encodeURIComponent(structureId)}`, {
      method: 'PATCH',
      token,
      body: patch,
    }),

  deleteStructure: (token: string, structureId: string, orgId?: string) =>
    apiRequest<WorkspacePayload>(
      orgId
        ? `/api/structures/${encodeURIComponent(structureId)}?orgId=${encodeURIComponent(orgId)}`
        : `/api/structures/${encodeURIComponent(structureId)}`,
      {
        method: 'DELETE',
        token,
      }
    ),

  createChallenge: (
    token: string,
    payload: {
      title: string;
      description: string;
      cadence: ChallengeRecord['cadence'];
      targetMinutesOrCount: number;
      unit: ChallengeRecord['unit'];
      coinReward: number;
      targetOrgId?: string;
    }
  ) =>
    apiRequest<WorkspacePayload>('/api/teacher/challenges', {
      method: 'POST',
      token,
      body: payload,
    }),

  getAdvancedAnalytics: (token: string, filters: AnalyticsFilterParams = {}) => {
    const query = new URLSearchParams();
    if (filters.orgId) query.set('orgId', filters.orgId);
    if (filters.preset) query.set('preset', filters.preset);
    if (filters.startDate) query.set('startDate', filters.startDate);
    if (filters.endDate) query.set('endDate', filters.endDate);
    if (filters.structureId) query.set('structureId', filters.structureId);
    if (filters.memberUserId) query.set('memberUserId', filters.memberUserId);
    const qs = query.toString();
    return apiRequest<AdvancedAnalyticsPayload>(
      qs ? `/api/analytics?${qs}` : '/api/analytics',
      { token }
    );
  },

  createTask: (
    token: string,
    payload: {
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
  ) =>
    apiRequest<WorkspacePayload>('/api/tasks', {
      method: 'POST',
      token,
      body: payload,
    }),

  updateTask: (
    token: string,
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
  ) =>
    apiRequest<WorkspacePayload>(`/api/tasks/${encodeURIComponent(taskId)}`, {
      method: 'PATCH',
      token,
      body: patch,
    }),

  approveTask: (
    token: string,
    taskId: string,
    decision: 'approve' | 'reject',
    targetOrgId?: string
  ) =>
    apiRequest<WorkspacePayload>(`/api/tasks/${encodeURIComponent(taskId)}/approve`, {
      method: 'POST',
      token,
      body: { decision, targetOrgId },
    }),

  deleteTask: (token: string, taskId: string, orgId?: string) =>
    apiRequest<WorkspacePayload>(
      orgId
        ? `/api/tasks/${encodeURIComponent(taskId)}?orgId=${encodeURIComponent(orgId)}`
        : `/api/tasks/${encodeURIComponent(taskId)}`,
      { method: 'DELETE', token }
    ),

  createGoal: (
    token: string,
    payload: {
      title: string;
      description?: string;
      scope?: GoalRecord['scope'];
      structureId?: string;
      targetValue: number;
      unit: GoalRecord['unit'];
      dueAt?: string;
      targetOrgId?: string;
    }
  ) =>
    apiRequest<WorkspacePayload>('/api/goals', {
      method: 'POST',
      token,
      body: payload,
    }),

  updateGoal: (
    token: string,
    goalId: string,
    patch: {
      title?: string;
      description?: string;
      currentValue?: number;
      targetValue?: number;
      status?: GoalRecord['status'];
      targetOrgId?: string;
    }
  ) =>
    apiRequest<WorkspacePayload>(`/api/goals/${encodeURIComponent(goalId)}`, {
      method: 'PATCH',
      token,
      body: patch,
    }),

  deleteGoal: (token: string, goalId: string, orgId?: string) =>
    apiRequest<WorkspacePayload>(
      orgId
        ? `/api/goals/${encodeURIComponent(goalId)}?orgId=${encodeURIComponent(orgId)}`
        : `/api/goals/${encodeURIComponent(goalId)}`,
      { method: 'DELETE', token }
    ),

  createStoreItem: (
    token: string,
    payload: {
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
      providerType?: RewardProviderType;
      exclusive?: boolean;
      redemptionTerms?: string;
      expiresAt?: string;
      targetOrgId?: string;
    }
  ) =>
    apiRequest<WorkspacePayload>('/api/admin/store/items', {
      method: 'POST',
      token,
      body: payload,
    }),

  updateStoreItem: (
    token: string,
    itemId: string,
    patch: {
      title?: string;
      description?: string;
      category?: string;
      coinCost?: number;
      stock?: number;
      imageUrl?: string;
      active?: boolean;
      archived?: boolean;
      availableFrom?: string;
      perUserLimit?: number;
      featured?: boolean;
      popular?: boolean;
      isNew?: boolean;
      exclusive?: boolean;
      targetAudience?: RewardStoreItemRecord['targetAudience'];
      allowedStructureIds?: string[];
      allowedUserIds?: string[];
      benefitType?: BenefitFundingType;
      requiresApproval?: boolean;
      employerApproved?: boolean;
      recordedCostUsd?: number | null;
      providerType?: RewardProviderType;
      fulfillmentType?: RewardStoreItemRecord['fulfillmentType'];
      redemptionTerms?: string;
      limitedTimeLabel?: string;
      expiresAt?: string;
      orgId?: string;
    }
  ) =>
    apiRequest<WorkspacePayload>(`/api/admin/store/items/${encodeURIComponent(itemId)}`, {
      method: 'PATCH',
      token,
      body: patch,
    }),

  setBenefitOwnerApproval: (
    token: string,
    itemId: string,
    approved: boolean,
    orgId?: string
  ) =>
    apiRequest<WorkspacePayload>(
      `/api/admin/store/items/${encodeURIComponent(itemId)}/owner-approval`,
      {
        method: 'POST',
        token,
        body: { approved, orgId },
      }
    ),

  listRewardCategories: (token: string, orgId?: string) =>
    apiRequest<{ categories: RewardCategoryRecord[] }>(
      orgId
        ? `/api/admin/reward-categories?orgId=${encodeURIComponent(orgId)}`
        : '/api/admin/reward-categories',
      { token }
    ),

  createRewardCategory: (
    token: string,
    payload: {
      name: string;
      description?: string;
      defaultFundingType?: BenefitFundingType;
      requiresOwnerApproval?: boolean;
      targetOrgId?: string;
    }
  ) =>
    apiRequest<WorkspacePayload>(
      '/api/admin/reward-categories',
      {
        method: 'POST',
        token,
        body: payload,
      }
    ),

  updateRewardCategory: (
    token: string,
    categoryId: string,
    patch: {
      name?: string;
      description?: string;
      defaultFundingType?: BenefitFundingType;
      requiresOwnerApproval?: boolean;
      active?: boolean;
      sortOrder?: number;
      orgId?: string;
    }
  ) =>
    apiRequest<WorkspacePayload>(
      `/api/admin/reward-categories/${encodeURIComponent(categoryId)}`,
      {
        method: 'PATCH',
        token,
        body: patch,
      }
    ),

  deleteRewardCategory: (token: string, categoryId: string, orgId?: string) =>
    apiRequest<WorkspacePayload>(
      orgId
        ? `/api/admin/reward-categories/${encodeURIComponent(categoryId)}?orgId=${encodeURIComponent(orgId)}`
        : `/api/admin/reward-categories/${encodeURIComponent(categoryId)}`,
      {
        method: 'DELETE',
        token,
      }
    ),

  getBenefitsAnalytics: (token: string, orgId?: string) =>
    apiRequest<BenefitsAnalyticsSummary>(
      orgId
        ? `/api/admin/benefits-analytics?orgId=${encodeURIComponent(orgId)}`
        : '/api/admin/benefits-analytics',
      { token }
    ),

  replaceStoreItem: (
    token: string,
    oldItemId: string,
    payload: {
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
  ) =>
    apiRequest<WorkspacePayload>(
      `/api/admin/store/items/${encodeURIComponent(oldItemId)}/replace`,
      {
        method: 'POST',
        token,
        body: payload,
      }
    ),

  bulkUpdateStoreItems: (
    token: string,
    payload: {
      itemIds: string[];
      action: 'activate' | 'deactivate' | 'delete';
      targetOrgId?: string;
    }
  ) =>
    apiRequest<WorkspacePayload>('/api/admin/store/bulk', {
      method: 'POST',
      token,
      body: payload,
    }),

  deleteStoreItem: (token: string, itemId: string, orgId?: string) =>
    apiRequest<WorkspacePayload>(
      orgId
        ? `/api/admin/store/items/${encodeURIComponent(itemId)}?orgId=${encodeURIComponent(orgId)}`
        : `/api/admin/store/items/${encodeURIComponent(itemId)}`,
      {
        method: 'DELETE',
        token,
      }
    ),

  resolveRedemption: (
    token: string,
    redemptionId: string,
    status: Exclude<RedemptionStatus, 'requested'>,
    orgId?: string
  ) =>
    apiRequest<WorkspacePayload>(`/api/admin/redemptions/${encodeURIComponent(redemptionId)}`, {
      method: 'PATCH',
      token,
      body: { status, orgId },
    }),

  adminCreateUser: (
    token: string,
    payload: {
      displayName: string;
      email: string;
      role: AppRole;
      structureId?: string;
      adminPermissions?: AdminPermissionKey[];
      dailyGoalMinutes?: number;
      weeklyGoalMinutes?: number;
      targetOrgId?: string;
    }
  ) =>
    apiRequest<{ workspace: WorkspacePayload; invitation: InvitationDetails }>('/api/admin/users', {
      method: 'POST',
      token,
      body: payload,
    }),

  adminReinviteUser: (token: string, userId: string, orgId?: string) =>
    apiRequest<{ workspace: WorkspacePayload; invitation: InvitationDetails }>(
      `/api/admin/users/${encodeURIComponent(userId)}/reinvite`,
      {
        method: 'POST',
        token,
        body: orgId ? { targetOrgId: orgId, orgId } : {},
      }
    ),

  listOrgInvitations: (token: string, orgId?: string) =>
    apiRequest<{ invitations: OrgInvitationSummary[] }>(
      orgId ? `/api/admin/invitations?orgId=${encodeURIComponent(orgId)}` : '/api/admin/invitations',
      { token }
    ),

  revokeOrgInvitation: (token: string, invitationId: string, orgId?: string) =>
    apiRequest<{ invitations: OrgInvitationSummary[]; workspace: WorkspacePayload }>(
      `/api/admin/invitations/${encodeURIComponent(invitationId)}/revoke`,
      {
        method: 'POST',
        token,
        body: orgId ? { targetOrgId: orgId, orgId } : {},
      }
    ),

  adminUpdateUser: (
    token: string,
    userId: string,
    patch: {
      displayName?: string;
      role?: AppRole;
      status?: 'active' | 'suspended';
      structureId?: string | null;
      adminPermissions?: AdminPermissionKey[];
      dailyGoalMinutes?: number;
      weeklyGoalMinutes?: number;
      orgId?: string;
    }
  ) =>
    apiRequest<WorkspacePayload>(`/api/admin/users/${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      token,
      body: patch,
    }),

  adminDeleteUser: (token: string, userId: string, orgId?: string) =>
    apiRequest<WorkspacePayload>(
      orgId
        ? `/api/admin/users/${encodeURIComponent(userId)}?orgId=${encodeURIComponent(orgId)}`
        : `/api/admin/users/${encodeURIComponent(userId)}`,
      {
        method: 'DELETE',
        token,
      }
    ),

  updateUserRoleTransition: (
    token: string,
    userId: string,
    payload: {
      targetRole: 'work:employee' | 'work:manager' | 'work:admin' | 'work:branch_admin';
      structureId?: string | null;
      adminPermissions?: AdminPermissionKey[];
      reason?: string;
      targetOrgId?: string;
    }
  ) =>
    apiRequest<WorkspacePayload>(`/api/admin/users/${encodeURIComponent(userId)}/role-transition`, {
      method: 'POST',
      token,
      body: payload,
    }),

  updateUserCustomPermissions: (
    token: string,
    userId: string,
    payload: {
      granted?: GranularPermissionKey[];
      restricted?: GranularPermissionKey[];
      templateId?: string | null;
      teamScopedOnly?: boolean;
      delegation?: ManagerDelegationFlags;
      targetOrgId?: string;
    }
  ) =>
    apiRequest<WorkspacePayload>(`/api/admin/users/${encodeURIComponent(userId)}/permissions`, {
      method: 'PUT',
      token,
      body: payload,
    }),

  listOrgAccessCodes: (token: string, orgId?: string) =>
    apiRequest<{ accessCodes: OrgAccessCodeSummary[] }>(
      orgId ? `/api/admin/access-codes?orgId=${encodeURIComponent(orgId)}` : '/api/admin/access-codes',
      { token }
    ),

  createOrgAccessCode: (
    token: string,
    payload: {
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
  ) =>
    apiRequest<{ accessCode: OrgAccessCodeSummary; code: string; workspace: WorkspacePayload }>(
      '/api/admin/access-codes',
      {
        method: 'POST',
        token,
        body: payload,
      }
    ),

  revokeOrgAccessCode: (token: string, codeId: string, orgId?: string) =>
    apiRequest<WorkspacePayload>(`/api/admin/access-codes/${encodeURIComponent(codeId)}/revoke`, {
      method: 'POST',
      token,
      body: orgId ? { targetOrgId: orgId, orgId } : {},
    }),

  regenerateOrgAccessCode: (token: string, codeId: string, orgId?: string) =>
    apiRequest<{ accessCode: OrgAccessCodeSummary; code: string; workspace: WorkspacePayload }>(
      `/api/admin/access-codes/${encodeURIComponent(codeId)}/regenerate`,
      {
        method: 'POST',
        token,
        body: orgId ? { targetOrgId: orgId, orgId } : {},
      }
    ),

  adminUpdateOrganization: (
    token: string,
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
      pointsConfig?: Partial<OrganizationRecord['pointsConfig']>;
      workSchedule?: Partial<WorkScheduleConfig>;
      rewardBudget?: Partial<OrganizationRewardBudgetConfig>;
      securityConfig?: Partial<OrganizationRecord['securityConfig']>;
      featuresConfig?: Partial<OrganizationFeaturesConfig>;
      interruptionPolicy?: Partial<OrganizationInterruptionPolicy>;
    }
  ) =>
    apiRequest<WorkspacePayload>('/api/admin/organization', {
      method: 'PATCH',
      token,
      body: patch,
    }),

  downloadExport: async (
    token: string,
    format: 'csv' | 'json',
    orgId?: string,
    filters?: Omit<AnalyticsFilterParams, 'orgId'>
  ) => {
    const query = new URLSearchParams({ format });
    if (orgId) query.set('orgId', orgId);
    if (filters?.preset) query.set('preset', filters.preset);
    if (filters?.startDate) query.set('startDate', filters.startDate);
    if (filters?.endDate) query.set('endDate', filters.endDate);
    if (filters?.structureId) query.set('structureId', filters.structureId);
    if (filters?.memberUserId) query.set('memberUserId', filters.memberUserId);
    const res = await fetch(`/api/admin/export?${query.toString()}`, {
      credentials: 'same-origin',
      headers: {
        Authorization: `Bearer ${token}`,
        'X-Requested-With': 'XMLHttpRequest',
      },
    });
    if (!res.ok) throw new Error('Failed to export organization report.');
    const blob = await res.blob();
    const disposition = res.headers.get('Content-Disposition') ?? '';
    const match = /filename="([^"]+)"/.exec(disposition);
    const filename = match?.[1] ?? `focus-export.${format}`;
    return { blob, filename };
  },

  // Main Company Owner Subscription Management APIs
  getSubscriptionDashboard: (
    token: string,
    filters: {
      status?: string;
      search?: string;
      period?: 'monthly' | 'quarterly' | 'yearly';
    } = {}
  ) => {
    const query = new URLSearchParams();
    if (filters.status) query.set('status', filters.status);
    if (filters.search) query.set('search', filters.search);
    if (filters.period) query.set('period', filters.period);
    const qs = query.toString();
    return apiRequest<SubscriptionDashboardBundle>(
      qs ? `/api/owner/subscriptions?${qs}` : '/api/owner/subscriptions',
      { token }
    );
  },

  createBusinessSubscription: (
    token: string,
    payload: {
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
  ) =>
    apiRequest<{
      createdOrganizationId: string;
      invitation?: InvitationDetails;
      dashboard: SubscriptionDashboardBundle;
    }>('/api/owner/subscriptions', {
      method: 'POST',
      token,
      body: payload,
    }),

  runSubscriptionExpirationChecks: (token: string, asOfIso?: string) =>
    apiRequest<SubscriptionDashboardBundle>('/api/owner/subscriptions/check-expirations', {
      method: 'POST',
      token,
      body: { asOfIso },
    }),

  performSubscriptionAction: (
    token: string,
    orgId: string,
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
    }
  ) =>
    apiRequest<SubscriptionDashboardBundle>(
      `/api/owner/subscriptions/${encodeURIComponent(orgId)}/action`,
      {
        method: 'POST',
        token,
        body: payload,
      }
    ),

  renewBusinessSubscription: (
    token: string,
    orgId: string,
    payload: {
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
  ) =>
    apiRequest<SubscriptionDashboardBundle>(
      `/api/owner/subscriptions/${encodeURIComponent(orgId)}/renew`,
      {
        method: 'POST',
        token,
        body: payload,
      }
    ),

  deleteBusinessSubscription: (
    token: string,
    orgId: string,
    confirmOrgName: string,
    reason: string,
    stepUpPassword?: string
  ) =>
    apiRequest<SubscriptionDashboardBundle>(
      `/api/owner/subscriptions/${encodeURIComponent(orgId)}`,
      {
        method: 'DELETE',
        token,
        body: { confirmOrgName, reason, stepUpPassword },
      }
    ),

  // Platform Control Center & Root Super Admin Governance
  verifySuperAdminStepUp: (token: string, password: string) =>
    apiRequest<{ verified: boolean; stepUpVerifiedUntil: string }>(
      '/api/platform/verify-step-up',
      {
        method: 'POST',
        token,
        body: { password },
      }
    ),

  getPlatformControlOverview: (token: string) =>
    apiRequest<PlatformControlOverviewPayload>('/api/platform/overview', { token }),

  createSuperAdminInvite: (
    token: string,
    payload: { displayName: string; email: string; stepUpPassword?: string }
  ) =>
    apiRequest<{ invitation: InvitationDetails; overview: PlatformControlOverviewPayload }>(
      '/api/platform/super-admins',
      {
        method: 'POST',
        token,
        body: payload,
      }
    ),

  updateSuperAdminAccount: (
    token: string,
    targetUserId: string,
    payload: {
      action: 'suspend' | 'reactivate' | 'revoke';
      reason?: string;
      stepUpPassword?: string;
    }
  ) =>
    apiRequest<PlatformControlOverviewPayload>(
      `/api/platform/super-admins/${encodeURIComponent(targetUserId)}`,
      {
        method: 'PATCH',
        token,
        body: payload,
      }
    ),

  revokeOrgAdminAccess: (
    token: string,
    orgId: string,
    targetUserId: string,
    payload: {
      mode: 'demote_to_employee' | 'suspend';
      reason?: string;
      stepUpPassword?: string;
    }
  ) =>
    apiRequest<PlatformControlOverviewPayload>(
      `/api/platform/organizations/${encodeURIComponent(orgId)}/admins/${encodeURIComponent(targetUserId)}/revoke`,
      {
        method: 'POST',
        token,
        body: payload,
      }
    ),

  updatePlatformSettings: (
    token: string,
    patch: Partial<PlatformSettingsRecord> & { stepUpPassword?: string }
  ) =>
    apiRequest<PlatformControlOverviewPayload>('/api/platform/settings', {
      method: 'PATCH',
      token,
      body: patch,
    }),

  upsertPlatformPlan: (
    token: string,
    planInput: Partial<PlatformPlanConfigRecord> & {
      tier: SubscriptionPlanTier;
      stepUpPassword?: string;
    }
  ) =>
    apiRequest<PlatformControlOverviewPayload>('/api/platform/plans', {
      method: 'PUT',
      token,
      body: planInput,
    }),

  getGlobalFinancialDashboard: (token: string) =>
    apiRequest<GlobalFinancialDashboardPayload>('/api/platform/financials', { token }),

  createPlatformOrganization: (
    token: string,
    payload: {
      name: string;
      domain?: 'work' | 'school';
      contactEmail?: string;
      contactPhone?: string;
      countryCode?: string;
      currency?: SupportedCurrency;
      timezone?: string;
      planTier?: SubscriptionPlanTier;
      billingCycle?: SubscriptionBillingCycle;
      monthlyPriceUsd?: number;
      seatLimit?: number;
      startTrial?: boolean;
      trialDays?: number;
      recordInitialPayment?: boolean;
      paymentMethod?: 'card' | 'wire_transfer' | 'invoice_net30' | 'manual_entry';
      generateOwnerInvite?: boolean;
      intendedOwnerEmail?: string;
      inviteExpiresInDays?: number;
      notes?: string;
      stepUpPassword?: string;
    }
  ) =>
    apiRequest<{
      organization: OrganizationRecord;
      subscription: TenantSubscriptionRecord;
      businessOwnerInvite?: {
        invite: BusinessOnboardingInviteSummary;
        code: string;
        token: string;
      };
      overview: PlatformControlOverviewPayload;
    }>('/api/platform/organizations', {
      method: 'POST',
      token,
      body: payload,
    }),

  updatePlatformOrganizationCommercial: (
    token: string,
    orgId: string,
    patch: {
      name?: string;
      tagline?: string;
      contactEmail?: string;
      contactPhone?: string;
      countryCode?: string;
      currency?: SupportedCurrency;
      timezone?: string;
      seatLimit?: number;
      planTier?: SubscriptionPlanTier;
      monthlyPriceUsd?: number;
      billingCycle?: SubscriptionBillingCycle;
      status?: SubscriptionStatus;
      notes?: string;
      stepUpPassword?: string;
    }
  ) =>
    apiRequest<PlatformControlOverviewPayload>(
      `/api/platform/organizations/${encodeURIComponent(orgId)}`,
      {
        method: 'PATCH',
        token,
        body: patch,
      }
    ),

  listPlatformBusinessOwners: (token: string) =>
    apiRequest<{ businessOwners: PlatformBusinessOwnerItem[] }>('/api/platform/business-owners', {
      token,
    }),

  updatePlatformBusinessOwner: (
    token: string,
    targetUserId: string,
    payload: {
      action: 'suspend' | 'reactivate' | 'reassign_org';
      targetOrganizationId?: string;
      reason?: string;
      stepUpPassword?: string;
    }
  ) =>
    apiRequest<PlatformControlOverviewPayload>(
      `/api/platform/business-owners/${encodeURIComponent(targetUserId)}`,
      {
        method: 'PATCH',
        token,
        body: payload,
      }
    ),

  listBusinessOnboardingInvites: (token: string) =>
    apiRequest<{ businessOnboardingInvites: BusinessOnboardingInviteSummary[] }>(
      '/api/platform/business-invitations',
      { token }
    ),

  createBusinessOnboardingInvite: (
    token: string,
    payload: {
      organizationId?: string;
      intendedCompanyName?: string;
      intendedEmail?: string;
      planTier?: SubscriptionPlanTier;
      seatLimit?: number;
      maxUses?: number;
      expiresInDays?: number;
      notes?: string;
      stepUpPassword?: string;
    }
  ) =>
    apiRequest<{
      invite: BusinessOnboardingInviteSummary;
      code: string;
      token: string;
      overview: PlatformControlOverviewPayload;
    }>('/api/platform/business-invitations', {
      method: 'POST',
      token,
      body: payload,
    }),

  revokeBusinessOnboardingInvite: (
    token: string,
    inviteId: string,
    stepUpPassword?: string
  ) =>
    apiRequest<PlatformControlOverviewPayload>(
      `/api/platform/business-invitations/${encodeURIComponent(inviteId)}/revoke`,
      {
        method: 'POST',
        token,
        body: stepUpPassword ? { stepUpPassword } : {},
      }
    ),

  regenerateBusinessOnboardingInvite: (
    token: string,
    inviteId: string,
    stepUpPassword?: string
  ) =>
    apiRequest<{
      invite: BusinessOnboardingInviteSummary;
      code: string;
      token: string;
      overview: PlatformControlOverviewPayload;
    }>(`/api/platform/business-invitations/${encodeURIComponent(inviteId)}/regenerate`, {
      method: 'POST',
      token,
      body: stepUpPassword ? { stepUpPassword } : {},
    }),

  // Business Admin Self-Service Subscription Management
  getBusinessSubscription: (token: string, orgId?: string) =>
    apiRequest<BusinessSubscriptionBundle>(
      orgId ? `/api/business/subscription?orgId=${encodeURIComponent(orgId)}` : '/api/business/subscription',
      { token }
    ),

  updateBusinessSubscription: (
    token: string,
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
  ) =>
    apiRequest<BusinessSubscriptionBundle>('/api/business/subscription', {
      method: 'PATCH',
      token,
      body: patch,
    }),

  performBusinessSubscriptionAction: (
    token: string,
    payload: {
      action: 'suspend' | 'reactivate' | 'enable_auto_renew' | 'disable_auto_renew' | 'cancel';
      reason?: string;
      targetOrgId?: string;
    }
  ) =>
    apiRequest<BusinessSubscriptionBundle>('/api/business/subscription/action', {
      method: 'POST',
      token,
      body: payload,
    }),

  renewBusinessSubscriptionSelfService: (
    token: string,
    payload: {
      planTier?: SubscriptionPlanTier;
      billingCycle?: SubscriptionBillingCycle;
      seatLimit?: number;
      paymentMethod?: 'card' | 'wire_transfer' | 'invoice_net30';
      autoRenew?: boolean;
      targetOrgId?: string;
    }
  ) =>
    apiRequest<BusinessSubscriptionBundle>('/api/business/subscription/renew', {
      method: 'POST',
      token,
      body: payload,
    }),

  // School Timetable, Class Management, GPS Geofencing & Teacher Live Lesson Control
  getSchoolTimetables: (token: string, orgId?: string) =>
    apiRequest<{
      organizationId: string;
      timezone: string;
      timetables: ClassTimetableRecord[];
      classes: StructureUnitRecord[];
      geofence: SchoolGeofenceConfig;
    }>(
      orgId ? `/api/school/timetables?orgId=${encodeURIComponent(orgId)}` : '/api/school/timetables',
      { token }
    ),

  upsertSchoolTimetable: (
    token: string,
    payload: {
      timetableId?: string;
      classStructureId?: string;
      className?: string;
      gradeLabel?: string;
      sectionLabel?: string;
      name?: string;
      active?: boolean;
      academicTerm?: string;
      slots?: TimetableSlotRecord[];
      temporaryOverrides?: TimetableOverrideRecord[];
      targetOrgId?: string;
    }
  ) =>
    apiRequest<WorkspacePayload>('/api/school/timetables', {
      method: 'POST',
      token,
      body: payload,
    }),

  copySchoolTimetable: (
    token: string,
    payload: {
      sourceTimetableId: string;
      targetClassStructureId?: string;
      targetClassName?: string;
      targetGradeLabel?: string;
      targetSectionLabel?: string;
      newTimetableName?: string;
      includeOverrides?: boolean;
      targetOrgId?: string;
    }
  ) =>
    apiRequest<WorkspacePayload>('/api/school/timetables/copy', {
      method: 'POST',
      token,
      body: payload,
    }),

  assignStudentToClass: (
    token: string,
    studentId: string,
    classStructureId: string,
    targetOrgId?: string
  ) =>
    apiRequest<WorkspacePayload>(
      `/api/school/students/${encodeURIComponent(studentId)}/assign-class`,
      {
        method: 'POST',
        token,
        body: { classStructureId, targetOrgId },
      }
    ),

  updateSchoolGeofence: (
    token: string,
    patch: Partial<SchoolGeofenceConfig>,
    targetOrgId?: string
  ) =>
    apiRequest<WorkspacePayload>('/api/school/geofence', {
      method: 'PATCH',
      token,
      body: { ...patch, targetOrgId },
    }),

  verifyStudentGps: (
    token: string,
    payload: {
      latitude?: number;
      longitude?: number;
      accuracyMeters?: number;
      permissionStatus?: 'granted' | 'denied' | 'unavailable';
      parentalConsentConfirmed?: boolean;
    }
  ) =>
    apiRequest<{
      verification: {
        verified: boolean;
        status: 'inside' | 'outside' | 'permission_denied' | 'unavailable';
        distanceMeters?: number;
        accuracyMeters?: number;
        approvedRadiusMeters: number;
      };
      workspace: WorkspacePayload;
    }>('/api/school/gps/verify', {
      method: 'POST',
      token,
      body: payload,
    }),

  heartbeatSessionGps: (
    token: string,
    sessionId: string,
    payload: {
      latitude?: number;
      longitude?: number;
      accuracyMeters?: number;
      permissionStatus?: 'granted' | 'denied' | 'unavailable';
      confirmExit?: boolean;
    }
  ) =>
    apiRequest<{
      heartbeat: {
        action: 'ok' | 'pending_recheck' | 'disconnected' | 'already_terminal';
        reasonCode?: string;
        distanceMeters?: number;
      };
      workspace: WorkspacePayload;
    }>(`/api/focus/${encodeURIComponent(sessionId)}/gps-heartbeat`, {
      method: 'POST',
      token,
      body: payload,
    }),

  teacherStartLesson: (
    token: string,
    payload: {
      classStructureId: string;
      timetableId?: string;
      slotId?: string;
      subject?: string;
      presentStudentIds?: string[];
      targetOrgId?: string;
    }
  ) =>
    apiRequest<{
      liveLesson: LiveLessonSessionRecord;
      workspace: WorkspacePayload;
    }>('/api/school/teacher/lessons/start', {
      method: 'POST',
      token,
      body: payload,
    }),

  teacherVerifyAttendance: (
    token: string,
    lessonId: string,
    updates: Array<{ studentId: string; status: 'present' | 'absent' | 'excused' }>,
    targetOrgId?: string
  ) =>
    apiRequest<WorkspacePayload>(
      `/api/school/teacher/lessons/${encodeURIComponent(lessonId)}/attendance`,
      {
        method: 'POST',
        token,
        body: { updates, targetOrgId },
      }
    ),

  teacherStopLesson: (
    token: string,
    lessonId: string,
    status: 'ended' | 'cancelled' = 'ended',
    reason?: string,
    targetOrgId?: string
  ) =>
    apiRequest<WorkspacePayload>(
      `/api/school/teacher/lessons/${encodeURIComponent(lessonId)}/stop`,
      {
        method: 'POST',
        token,
        body: { status, reason, targetOrgId },
      }
    ),

  teacherReportSuspiciousActivity: (
    token: string,
    payload: {
      classStructureId?: string;
      lessonId?: string;
      studentId?: string;
      reason: string;
      targetOrgId?: string;
    }
  ) =>
    apiRequest<WorkspacePayload>('/api/school/teacher/suspicious-report', {
      method: 'POST',
      token,
      body: payload,
    }),

  getSchoolMonitoringDashboard: (
    token: string,
    filters: { period?: 'daily' | 'weekly'; classId?: string; orgId?: string } = {}
  ) => {
    const query = new URLSearchParams();
    if (filters.period) query.set('period', filters.period);
    if (filters.classId) query.set('classId', filters.classId);
    if (filters.orgId) query.set('orgId', filters.orgId);
    const qs = query.toString();
    return apiRequest<SchoolMonitoringReportBundle>(
      qs ? `/api/school/monitoring?${qs}` : '/api/school/monitoring',
      { token }
    );
  },

  getAdminAuditLogs: (
    token: string,
    filters: { limit?: number; offset?: number; targetOrgId?: string } = {}
  ) => {
    const query = new URLSearchParams();
    if (typeof filters.limit === 'number') query.set('limit', String(filters.limit));
    if (typeof filters.offset === 'number') query.set('offset', String(filters.offset));
    if (filters.targetOrgId) query.set('targetOrgId', filters.targetOrgId);
    const qs = query.toString();
    return apiRequest<{
      organizationId: string;
      totalCount: number;
      auditLogs: AuditLogRecord[];
    }>(qs ? `/api/admin/audit-logs?${qs}` : '/api/admin/audit-logs', { token });
  },

  getEnterpriseGovernance: (token: string, targetOrgId?: string) => {
    const qs = targetOrgId ? `?targetOrgId=${encodeURIComponent(targetOrgId)}` : '';
    return apiRequest<{
      organizationId: string;
      entitlements: OrganizationEntitlementSnapshot;
      slaConfig: EnterpriseSlaConfigRecord | null;
      departmentBudgets: DepartmentBudgetAllocationRecord[];
      approvalWorkflow: ApprovalWorkflowConfigRecord | null;
    }>(`/api/enterprise/governance${qs}`, { token });
  },

  upsertEnterpriseSla: (
    token: string,
    payload: {
      responseTargetHours: number;
      uptimeCommitmentPct: number;
      dedicatedSupportChannel: string;
      escalationEmail: string;
      escalationNotes?: string;
      targetOrgId?: string;
    }
  ) =>
    apiRequest<{
      slaConfig: EnterpriseSlaConfigRecord;
      entitlements: OrganizationEntitlementSnapshot;
    }>('/api/enterprise/sla', {
      method: 'PUT',
      token,
      body: payload,
    }),

  upsertDepartmentBudget: (
    token: string,
    payload: {
      structureId: string;
      monthlyCoinBudget: number;
      monthlyCashBudgetUsd?: number;
      alertThresholdPct?: number;
      targetOrgId?: string;
    }
  ) =>
    apiRequest<{
      departmentBudget: DepartmentBudgetAllocationRecord;
      departmentBudgets: DepartmentBudgetAllocationRecord[];
      entitlements: OrganizationEntitlementSnapshot;
    }>('/api/enterprise/department-budgets', {
      method: 'PUT',
      token,
      body: payload,
    }),

  upsertApprovalWorkflow: (
    token: string,
    payload: {
      enabled: boolean;
      autoApproveBelowCoins?: number;
      requireManagerApproval?: boolean;
      requireOwnerApprovalAboveCoins?: number;
      approverRoles?: AppRole[];
      targetOrgId?: string;
    }
  ) =>
    apiRequest<{
      approvalWorkflow: ApprovalWorkflowConfigRecord;
      entitlements: OrganizationEntitlementSnapshot;
    }>('/api/enterprise/approval-workflows', {
      method: 'PUT',
      token,
      body: payload,
    }),

  purchaseAdditionalSeats: (
    token: string,
    payload: {
      additionalSeats: number;
      reason?: string;
      paymentConfirmed?: boolean;
      targetOrgId?: string;
    }
  ) =>
    apiRequest<{
      purchase: AdditionalSeatPurchaseRecord;
      subscription: BusinessSubscriptionBundle;
    }>('/api/business/subscription/seats', {
      method: 'POST',
      token,
      body: payload,
    }),

  cancelScheduledPlanChange: (token: string, targetOrgId?: string) =>
    apiRequest<BusinessSubscriptionBundle>('/api/business/subscription/scheduled-change/cancel', {
      method: 'POST',
      token,
      body: targetOrgId ? { targetOrgId } : {},
    }),

  getPlatformEntitlementAudit: (token: string) =>
    apiRequest<FeatureEntitlementAuditBundle>('/api/platform/entitlements/audit', { token }),

  grantTemporaryEntitlement: (
    token: string,
    payload: {
      organizationId: string;
      featureKey?: EntitlementFeatureKey;
      extraSeats?: number;
      expiresAt: string;
      reason: string;
      stepUpPassword?: string;
    }
  ) =>
    apiRequest<{
      grant: TemporaryEntitlementGrantRecord;
      audit: FeatureEntitlementAuditBundle;
    }>('/api/platform/entitlement-grants', {
      method: 'POST',
      token,
      body: payload,
    }),

  revokeTemporaryEntitlement: (
    token: string,
    grantId: string,
    payload: { reason: string; stepUpPassword?: string }
  ) =>
    apiRequest<{
      grant: TemporaryEntitlementGrantRecord;
      audit: FeatureEntitlementAuditBundle;
    }>(`/api/platform/entitlement-grants/${encodeURIComponent(grantId)}/revoke`, {
      method: 'POST',
      token,
      body: payload,
    }),
};
