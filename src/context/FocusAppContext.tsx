import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  DEFAULT_BUSINESS_ADMIN_PERMISSIONS,
  type AdditionalSeatPurchaseRecord,
  type AdminPermissionKey,
  type AdvancedAnalyticsPayload,
  type AgeGroupTier,
  type AnalyticsFilterParams,
  type AppRole,
  type ApprovalWorkflowConfigRecord,
  type AuditLogRecord,
  type BenefitFundingType,
  type BenefitsAnalyticsSummary,
  type BusinessOnboardingInviteSummary,
  type BusinessSubscriptionBundle,
  type DepartmentBudgetAllocationRecord,
  type EnterpriseSlaConfigRecord,
  type EntitlementFeatureKey,
  type FeatureEntitlementAuditBundle,
  type FocusInterruptionReason,
  type FocusInterruptionRecord,
  type FocusSessionMode,
  type FocusSessionRecord,
  type GlobalFinancialDashboardPayload,
  type GoalRecord,
  type GranularPermissionKey,
  type ManagerDelegationFlags,
  type OrgAccessCodeSummary,
  type OrganizationEntitlementSnapshot,
  type OrganizationFeaturesConfig,
  type OrganizationInterruptionPolicy,
  type OrganizationRecord,
  type OrganizationRewardBudgetConfig,
  type PlatformPlanConfigRecord,
  type PlatformSettingsRecord,
  type RedemptionRecord,
  type RedemptionStatus,
  type RewardProviderType,
  type SchoolGeofenceConfig,
  type SchoolMonitoringReportBundle,
  type StructureUnitRecord,
  type SubscriptionBillingCycle,
  type SubscriptionDashboardBundle,
  type SubscriptionPlanTier,
  type SubscriptionStatus,
  type SupportedCurrency,
  type TaskPriority,
  type TaskScope,
  type TaskStatus,
  type TemporaryEntitlementGrantRecord,
  type TimetableOverrideRecord,
  type TimetableSlotRecord,
  type UserPreferencesRecord,
  type WorkScheduleConfig,
} from '../server/types';
import { APP_EXTENDED_COPY, type AppExtendedCopy } from '../i18n/appCopy';
import { useI18n } from '../i18n/I18nContext';
import {
  localizeApiError,
  localizeRewardTitle,
  localizeStatus,
} from '../i18n/entityLocalizer';
import {
  FocusApiError,
  focusApi,
  type InvitationDetails,
  type OrgInvitationSummary,
  type PlatformControlOverviewPayload,
  type PublicBootstrapPayload,
  type WorkspacePayload,
  type WorkspaceSubscriptionSummary,
} from '../services/focusApiClient';
import { setBonusAuthToken } from '../services/bonusApiClient';
import { setCompetitiveGoalsAuthToken } from '../services/competitiveGoalsApiClient';
import { setThreeModulesAuthToken } from '../services/threeModulesApiClient';

export type AuthModalTab =
  | 'signin'
  | 'owner'
  | 'trial'
  | 'code'
  | 'business_invite'
  | 'register'
  | 'forgot'
  | 'roles'
  | 'setup'
  | 'invite';

export interface BusinessPlanCatalogItem {
  readonly tier: SubscriptionPlanTier;
  readonly name: string;
  readonly monthlyPriceUsd: number;
  readonly annualPriceUsd: number;
  readonly includedSeats: number;
  readonly maxTeams: number | null;
  readonly allowsAdditionalSeats: boolean;
  readonly extraSeatUsd: number;
  readonly features: readonly string[];
}

export const BUSINESS_PLAN_CATALOG: readonly BusinessPlanCatalogItem[] = [
  {
    tier: 'starter',
    name: 'VANTA Starter',
    monthlyPriceUsd: 199,
    annualPriceUsd: 2149,
    includedSeats: 25,
    maxTeams: 5,
    allowsAdditionalSeats: false,
    extraSeatUsd: 0,
    features: [
      'Up to 25 employee seats',
      'Up to 5 teams',
      'Focus timer, streaks & verified FocusCoins',
      'Standard FocusCoins rewards catalog',
      'Basic reporting dashboard',
    ],
  },
  {
    tier: 'growth',
    name: 'VANTA Growth',
    monthlyPriceUsd: 449,
    annualPriceUsd: 4849,
    includedSeats: 100,
    maxTeams: null,
    allowsAdditionalSeats: false,
    extraSeatUsd: 0,
    features: [
      'Up to 100 employee seats',
      'Unlimited teams & departments',
      'Customized company rewards catalog',
      'Monthly FocusCoin budgets & caps',
      'Full analytics center & CSV/JSON exports',
    ],
  },
  {
    tier: 'enterprise',
    name: 'VANTA Enterprise',
    monthlyPriceUsd: 899,
    annualPriceUsd: 9709,
    includedSeats: 350,
    maxTeams: null,
    allowsAdditionalSeats: true,
    extraSeatUsd: 4,
    features: [
      '350 included seats (+$4/mo per extra seat)',
      'Multi-branch hierarchy & unlimited departments',
      'Departmental budgets & reward approval queues',
      'Enterprise analytics & full audit log trail',
      'Custom SLA & dedicated account support',
    ],
  },
];

export interface AchievementBadgeView {
  readonly id:
    | 'first_session'
    | 'focused_25m'
    | 'focused_60m'
    | 'streak_5d'
    | 'streak_7d'
    | 'streak_30d'
    | 'weekly_goal'
    | 'monthly_goal'
    | 'personal_improvement';
  readonly category: 'milestone' | 'streak' | 'goal';
  readonly unlocked: boolean;
  readonly progressCurrent: number;
  readonly progressTarget: number;
  readonly unlockedDateLabel?: string;
}

export interface SessionCelebrationModal {
  readonly session: FocusSessionRecord;
  readonly validatedMinutes: number;
  readonly earnedCoins: number;
  readonly earnedXp: number;
  readonly isAbandoned: boolean;
}

export interface InterruptionAlertModal {
  readonly interruption: FocusInterruptionRecord;
  readonly policyOutcome:
    | 'paused_for_review'
    | 'within_grace'
    | 'auto_resumed'
    | 'auto_closed'
    | 'already_closed';
}

interface FocusAppContextValue {
  readonly loading: boolean;
  readonly busy: boolean;
  readonly isAuthenticated: boolean;
  readonly publicBootstrap: PublicBootstrapPayload | null;
  readonly workspace: WorkspacePayload | null;
  readonly subscriptionSummary: WorkspaceSubscriptionSummary | null;
  readonly orgInvitations: OrgInvitationSummary[];
  readonly orgAccessCodes: OrgAccessCodeSummary[];
  readonly businessOnboardingInvites: BusinessOnboardingInviteSummary[];
  readonly platformControlOverview: PlatformControlOverviewPayload | null;
  readonly stepUpVerifiedUntil: string | null;
  readonly effectivePlanCatalog: readonly BusinessPlanCatalogItem[];
  readonly hasEntitlement: (featureKey: EntitlementFeatureKey) => boolean;
  readonly hasAdminPermission: (perm: AdminPermissionKey) => boolean;
  readonly hasGranularPermission: (perm: GranularPermissionKey) => boolean;
  readonly selectedSuperAdminOrgId: string | undefined;
  readonly effectiveAgeGroupTier: AgeGroupTier;
  readonly currencyOverride: SupportedCurrency | null;
  readonly effectiveCurrency: SupportedCurrency;
  readonly formatMoney: (usdBaselineAmount: number) => string;
  readonly error: string | null;
  readonly lastErrorCode: string | null;
  readonly sessionExpiredNotice: string | null;
  readonly dismissSessionExpiredNotice: () => void;
  readonly sessionRememberMe: boolean;
  readonly sessionExpiresAt: string | null;
  readonly orgAccessBlocked: { readonly code: string; readonly message: string } | null;
  readonly notice: string | null;
  readonly sessionCelebration: SessionCelebrationModal | null;
  readonly latestInterruptionAlert: InterruptionAlertModal | null;
  readonly latestRedemptionReceipt: RedemptionRecord | null;
  readonly authModalOpen: boolean;
  readonly authModalTab: AuthModalTab;
  readonly pendingInviteToken: string;
  readonly setPendingInviteToken: (token: string) => void;
  readonly pendingBusinessInviteCode: string;
  readonly setPendingBusinessInviteCode: (codeOrToken: string) => void;
  readonly pendingAccessCode: string;
  readonly setPendingAccessCode: (code: string) => void;
  readonly onboardingOpen: boolean;
  readonly achievements: readonly AchievementBadgeView[];
  readonly weeklyTrend: ReadonlyArray<{
    readonly dayIndex: number;
    readonly focusedMinutes: number;
    readonly goalMinutes: number;
  }>;
  readonly openAuthModal: (tab?: AuthModalTab) => void;
  readonly closeAuthModal: () => void;
  readonly openOnboarding: () => void;
  readonly closeOnboarding: () => void;
  readonly requestedAdminTab:
    | 'overview'
    | 'employees'
    | 'users'
    | 'teams'
    | 'programs'
    | 'analytics'
    | 'rewards'
    | 'redemptions'
    | 'subscription'
    | 'settings'
    | 'audit'
    | null;
  readonly setRequestedAdminTab: (
    tab:
      | 'overview'
      | 'employees'
      | 'users'
      | 'teams'
      | 'programs'
      | 'analytics'
      | 'rewards'
      | 'redemptions'
      | 'subscription'
      | 'settings'
      | 'audit'
      | null
  ) => void;
  readonly preselectedTaskForFocus: { readonly taskId: string; readonly goalId?: string } | null;
  readonly setPreselectedTaskForFocus: (
    target: { readonly taskId: string; readonly goalId?: string } | null
  ) => void;
  readonly clearMessages: () => void;
  readonly dismissSessionCelebration: () => void;
  readonly dismissInterruptionAlert: () => void;
  readonly dismissRedemptionReceipt: () => void;
  readonly setCurrencyOverride: (currency: SupportedCurrency) => void;
  readonly selectSuperAdminOrg: (orgId: string) => Promise<void>;
  readonly signIn: (
    email: string,
    password: string,
    options?: { totpCode?: string; recoveryCode?: string; rememberMe?: boolean }
  ) => Promise<AppRole | null>;
  readonly beginMfaSetup: () => Promise<{ secret: string; otpauthUri: string; issuer: string } | null>;
  readonly confirmMfaSetup: (totpCode: string) => Promise<{ mfaEnabled: true; backupCodes: string[] } | null>;
  readonly disableMfa: (password: string, code: string) => Promise<boolean>;
  readonly requestEmailVerification: () => Promise<{
    accepted: true;
    emailDelivery: {
      delivered: boolean;
      status: 'sent' | 'not_configured' | 'failed';
      provider: string;
      messageId?: string;
      reason?: string;
    };
  } | null>;
  readonly verifyEmailToken: (verificationToken: string) => Promise<{ verified: true; email: string } | null>;
  readonly signOutAllDevices: () => Promise<number | null>;
  readonly bootstrapInitialAdmin: (payload: {
    displayName: string;
    email: string;
    password: string;
    organizationName?: string;
    currency?: SupportedCurrency;
    timezone?: string;
  }) => Promise<AppRole | null>;
  readonly acceptInvitation: (token: string, password: string) => Promise<AppRole | null>;
  readonly registerAccount: (payload: {
    displayName: string;
    email: string;
    password: string;
    domain: 'school' | 'work';
    role: 'school:student' | 'school:teacher' | 'work:employee' | 'work:customer';
    organizationId?: string;
  }) => Promise<boolean>;
  readonly registerBusinessOwner: (payload: {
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
  }) => Promise<AppRole | null>;
  readonly startFreeTrial: (payload: {
    businessName: string;
    ownerName: string;
    email: string;
    password: string;
    phoneNumber?: string;
    countryCode?: string;
    currency?: SupportedCurrency;
    timezone?: string;
  }) => Promise<AppRole | null>;
  readonly registerWithBusinessInvite: (payload: {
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
  }) => Promise<AppRole | null>;
  readonly registerWithOrgAccessCode: (payload: {
    code: string;
    displayName: string;
    email: string;
    password: string;
    phoneNumber?: string;
  }) => Promise<AppRole | null>;
  readonly switchRole: (role: AppRole) => Promise<boolean>;
  readonly signOut: () => void;
  readonly updatePreferences: (
    patch: Partial<UserPreferencesRecord> & { displayName?: string; clearAgeGroupOverride?: boolean }
  ) => Promise<boolean>;
  readonly markNotificationRead: (id: string) => Promise<void>;
  readonly startFocus: (
    durationSeconds: number,
    structureId?: string,
    sessionMode?: FocusSessionMode,
    taskId?: string,
    goalId?: string,
    gps?: {
      latitude?: number;
      longitude?: number;
      accuracyMeters?: number;
      permissionStatus?: 'granted' | 'denied' | 'unavailable';
      parentalConsentConfirmed?: boolean;
    }
  ) => Promise<boolean>;
  readonly pauseFocus: () => Promise<boolean>;
  readonly resumeFocus: () => Promise<boolean>;
  readonly syncActiveFocus: () => Promise<boolean>;
  readonly recordFocusInterruption: (
    sessionId: string,
    payload: { reason?: FocusInterruptionReason; clientLeftAtMs?: number },
    keepalive?: boolean
  ) => Promise<boolean>;
  readonly reconcileFocusInterruptionReturn: (
    sessionId: string,
    payload: {
      reason?: FocusInterruptionReason;
      clientLeftAtMs?: number;
      clientReturnedAtMs?: number;
    }
  ) => Promise<boolean>;
  readonly logFocusBreak: (note?: string) => Promise<boolean>;
  readonly completeFocus: () => Promise<boolean>;
  readonly abandonFocus: () => Promise<boolean>;
  readonly redeemReward: (rewardId: string, idempotencyKey?: string) => Promise<RedemptionRecord | null>;
  readonly customerLoyaltyCheckin: () => Promise<boolean>;
  readonly adjustMemberPoints: (payload: {
    targetUserId: string;
    mode: 'award' | 'deduct';
    amount: number;
    reason: string;
  }) => Promise<boolean>;
  readonly createStructure: (payload: {
    name: string;
    structureType: StructureUnitRecord['structureType'];
    leadUserId?: string;
    parentBranchId?: string;
  }) => Promise<boolean>;
  readonly updateStructure: (
    structureId: string,
    patch: {
      name?: string;
      structureType?: StructureUnitRecord['structureType'];
      leadUserId?: string | null;
      active?: boolean;
    }
  ) => Promise<boolean>;
  readonly deleteStructure: (structureId: string) => Promise<boolean>;
  readonly createChallenge: (payload: {
    title: string;
    description: string;
    cadence: 'daily' | 'weekly' | 'special';
    targetMinutesOrCount: number;
    unit: 'minutes' | 'sessions' | 'breaks';
    coinReward: number;
  }) => Promise<boolean>;
  readonly fetchAdvancedAnalytics: (
    filters?: Omit<AnalyticsFilterParams, 'orgId'>
  ) => Promise<AdvancedAnalyticsPayload | null>;
  readonly createTask: (payload: {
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
  }) => Promise<boolean>;
  readonly updateTask: (
    taskId: string,
    patch: {
      title?: string;
      description?: string;
      status?: TaskStatus;
      priority?: TaskPriority;
      progressPct?: number;
      dueAt?: string;
      coinReward?: number;
    }
  ) => Promise<boolean>;
  readonly approveTask: (taskId: string, decision: 'approve' | 'reject') => Promise<boolean>;
  readonly deleteTask: (taskId: string) => Promise<boolean>;
  readonly createGoal: (payload: {
    title: string;
    description?: string;
    scope?: GoalRecord['scope'];
    structureId?: string;
    targetValue: number;
    unit: GoalRecord['unit'];
    dueAt?: string;
  }) => Promise<boolean>;
  readonly updateGoal: (
    goalId: string,
    patch: {
      title?: string;
      description?: string;
      currentValue?: number;
      targetValue?: number;
      status?: GoalRecord['status'];
    }
  ) => Promise<boolean>;
  readonly deleteGoal: (goalId: string) => Promise<boolean>;
  readonly createStoreItem: (payload: {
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
    targetAudience?: 'all' | 'students' | 'employees' | 'customers';
    allowedStructureIds?: string[];
    allowedUserIds?: string[];
    benefitType?: BenefitFundingType;
    requiresApproval?: boolean;
    employerApproved?: boolean;
    recordedCostUsd?: number | null;
    fulfillmentType?: 'live' | 'preview';
    providerType?: RewardProviderType;
    exclusive?: boolean;
    redemptionTerms?: string;
    expiresAt?: string;
  }) => Promise<boolean>;
  readonly updateStoreItem: (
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
      targetAudience?: 'all' | 'students' | 'employees' | 'customers';
      allowedStructureIds?: string[];
      allowedUserIds?: string[];
      benefitType?: BenefitFundingType;
      requiresApproval?: boolean;
      employerApproved?: boolean;
      recordedCostUsd?: number | null;
      providerType?: RewardProviderType;
      fulfillmentType?: 'live' | 'preview';
      redemptionTerms?: string;
      limitedTimeLabel?: string;
      expiresAt?: string;
    }
  ) => Promise<boolean>;
  readonly setBenefitOwnerApproval: (itemId: string, approved: boolean) => Promise<boolean>;
  readonly createRewardCategory: (payload: {
    name: string;
    description?: string;
    defaultFundingType?: BenefitFundingType;
    requiresOwnerApproval?: boolean;
  }) => Promise<boolean>;
  readonly updateRewardCategory: (
    categoryId: string,
    patch: {
      name?: string;
      description?: string;
      defaultFundingType?: BenefitFundingType;
      requiresOwnerApproval?: boolean;
      active?: boolean;
      sortOrder?: number;
    }
  ) => Promise<boolean>;
  readonly deleteRewardCategory: (categoryId: string) => Promise<boolean>;
  readonly fetchBenefitsAnalytics: () => Promise<BenefitsAnalyticsSummary | null>;
  readonly replaceStoreItem: (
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
      targetAudience?: 'all' | 'students' | 'employees' | 'customers';
      allowedStructureIds?: string[];
      fulfillmentType?: 'live' | 'preview';
      providerType?: RewardProviderType;
      exclusive?: boolean;
      redemptionTerms?: string;
      expiresAt?: string;
    }
  ) => Promise<boolean>;
  readonly bulkUpdateStoreItems: (
    itemIds: string[],
    action: 'activate' | 'deactivate' | 'delete'
  ) => Promise<boolean>;
  readonly deleteStoreItem: (itemId: string) => Promise<boolean>;
  readonly resolveRedemption: (
    redemptionId: string,
    status: Exclude<RedemptionStatus, 'requested'>
  ) => Promise<boolean>;
  readonly adminCreateUser: (payload: {
    displayName: string;
    email: string;
    role: AppRole;
    structureId?: string;
    adminPermissions?: AdminPermissionKey[];
    dailyGoalMinutes?: number;
    weeklyGoalMinutes?: number;
  }) => Promise<{ ok: boolean; invitation?: InvitationDetails }>;
  readonly adminReinviteUser: (userId: string) => Promise<InvitationDetails | null>;
  readonly revokeOrgInvitation: (invitationId: string) => Promise<boolean>;
  readonly adminUpdateUser: (
    userId: string,
    patch: {
      displayName?: string;
      role?: AppRole;
      status?: 'active' | 'suspended';
      structureId?: string | null;
      adminPermissions?: AdminPermissionKey[];
      dailyGoalMinutes?: number;
      weeklyGoalMinutes?: number;
    }
  ) => Promise<boolean>;
  readonly adminDeleteUser: (userId: string) => Promise<boolean>;
  readonly updateUserRoleTransition: (
    userId: string,
    payload: {
      targetRole: 'work:employee' | 'work:manager' | 'work:admin' | 'work:branch_admin';
      structureId?: string | null;
      adminPermissions?: AdminPermissionKey[];
      reason?: string;
    }
  ) => Promise<boolean>;
  readonly updateUserCustomPermissions: (
    userId: string,
    payload: {
      granted?: GranularPermissionKey[];
      restricted?: GranularPermissionKey[];
      templateId?: string | null;
      teamScopedOnly?: boolean;
      delegation?: ManagerDelegationFlags;
    }
  ) => Promise<boolean>;
  readonly createOrgAccessCode: (payload: {
    codeType: 'manager' | 'employee';
    label?: string;
    structureId?: string;
    presetPermissions?: GranularPermissionKey[];
    delegation?: ManagerDelegationFlags;
    permissionTemplateId?: string;
    maxUses?: number;
    expiresInDays?: number;
  }) => Promise<{ accessCode: OrgAccessCodeSummary; code: string } | null>;
  readonly revokeOrgAccessCode: (codeId: string) => Promise<boolean>;
  readonly regenerateOrgAccessCode: (
    codeId: string
  ) => Promise<{ accessCode: OrgAccessCodeSummary; code: string } | null>;
  readonly adminUpdateOrganization: (patch: {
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
  }) => Promise<boolean>;
  readonly downloadReportExport: (
    format: 'csv' | 'json',
    filters?: Omit<AnalyticsFilterParams, 'orgId'>
  ) => Promise<void>;
  readonly fetchSubscriptionDashboard: (filters?: {
    status?: string;
    search?: string;
    period?: 'monthly' | 'quarterly' | 'yearly';
  }) => Promise<SubscriptionDashboardBundle | null>;
  readonly createBusinessSubscription: (payload: {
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
  }) => Promise<{ dashboard: SubscriptionDashboardBundle; invitation?: InvitationDetails } | null>;
  readonly runSubscriptionExpirationChecks: (
    asOfIso?: string
  ) => Promise<SubscriptionDashboardBundle | null>;
  readonly performSubscriptionAction: (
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
  ) => Promise<SubscriptionDashboardBundle | null>;
  readonly renewBusinessSubscription: (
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
  ) => Promise<SubscriptionDashboardBundle | null>;
  readonly deleteBusinessSubscription: (
    orgId: string,
    confirmOrgName: string,
    reason: string,
    stepUpPassword?: string
  ) => Promise<SubscriptionDashboardBundle | null>;
  readonly verifyPlatformStepUp: (password: string) => Promise<boolean>;
  readonly loadPlatformControlOverview: () => Promise<PlatformControlOverviewPayload | null>;
  readonly createSuperAdminInvite: (payload: {
    displayName: string;
    email: string;
    stepUpPassword?: string;
  }) => Promise<InvitationDetails | null>;
  readonly updateSuperAdminAccount: (
    targetUserId: string,
    payload: {
      action: 'suspend' | 'reactivate' | 'revoke';
      reason?: string;
      stepUpPassword?: string;
    }
  ) => Promise<boolean>;
  readonly revokeOrgAdminAccess: (
    orgId: string,
    targetUserId: string,
    payload: {
      mode: 'demote_to_employee' | 'suspend';
      reason?: string;
      stepUpPassword?: string;
    }
  ) => Promise<boolean>;
  readonly updatePlatformSettings: (
    patch: Partial<PlatformSettingsRecord> & { stepUpPassword?: string }
  ) => Promise<boolean>;
  readonly upsertPlatformPlan: (
    planInput: Partial<PlatformPlanConfigRecord> & {
      tier: SubscriptionPlanTier;
      stepUpPassword?: string;
    }
  ) => Promise<boolean>;
  readonly fetchGlobalFinancials: () => Promise<GlobalFinancialDashboardPayload | null>;
  readonly createPlatformOrganization: (
    payload: Parameters<typeof focusApi.createPlatformOrganization>[1]
  ) => Promise<{
    organization: OrganizationRecord;
    businessOwnerInvite?: { invite: BusinessOnboardingInviteSummary; code: string; token: string };
  } | null>;
  readonly updatePlatformOrganizationCommercial: (
    orgId: string,
    patch: Parameters<typeof focusApi.updatePlatformOrganizationCommercial>[2]
  ) => Promise<boolean>;
  readonly updatePlatformBusinessOwner: (
    targetUserId: string,
    payload: Parameters<typeof focusApi.updatePlatformBusinessOwner>[2]
  ) => Promise<boolean>;
  readonly createBusinessOnboardingInvite: (payload: {
    organizationId?: string;
    intendedCompanyName?: string;
    intendedEmail?: string;
    planTier?: SubscriptionPlanTier;
    seatLimit?: number;
    maxUses?: number;
    expiresInDays?: number;
    notes?: string;
    stepUpPassword?: string;
  }) => Promise<{ invite: BusinessOnboardingInviteSummary; code: string; token: string } | null>;
  readonly revokeBusinessOnboardingInvite: (
    inviteId: string,
    stepUpPassword?: string
  ) => Promise<boolean>;
  readonly regenerateBusinessOnboardingInvite: (
    inviteId: string,
    stepUpPassword?: string
  ) => Promise<{ invite: BusinessOnboardingInviteSummary; code: string; token: string } | null>;
  readonly fetchBusinessSubscription: () => Promise<BusinessSubscriptionBundle | null>;
  readonly updateBusinessSubscription: (patch: {
    planTier?: SubscriptionPlanTier;
    billingCycle?: SubscriptionBillingCycle;
    seatLimit?: number;
    autoRenew?: boolean;
    adminName?: string;
    contactEmail?: string;
    contactPhone?: string;
    reason?: string;
  }) => Promise<BusinessSubscriptionBundle | null>;
  readonly performBusinessSubscriptionAction: (payload: {
    action: 'suspend' | 'reactivate' | 'enable_auto_renew' | 'disable_auto_renew' | 'cancel';
    reason?: string;
  }) => Promise<BusinessSubscriptionBundle | null>;
  readonly renewBusinessSubscriptionSelfService: (payload: {
    planTier?: SubscriptionPlanTier;
    billingCycle?: SubscriptionBillingCycle;
    seatLimit?: number;
    paymentMethod?: 'card' | 'wire_transfer' | 'invoice_net30';
    autoRenew?: boolean;
  }) => Promise<BusinessSubscriptionBundle | null>;
  readonly purchaseAdditionalSeats: (payload: {
    additionalSeats: number;
    reason?: string;
    paymentConfirmed?: boolean;
  }) => Promise<{
    purchase: AdditionalSeatPurchaseRecord;
    subscription: BusinessSubscriptionBundle;
  } | null>;
  readonly cancelScheduledPlanChange: () => Promise<BusinessSubscriptionBundle | null>;
  readonly fetchAdminAuditLogs: (filters?: {
    limit?: number;
    offset?: number;
  }) => Promise<{ organizationId: string; totalCount: number; auditLogs: AuditLogRecord[] } | null>;
  readonly fetchEnterpriseGovernance: () => Promise<{
    organizationId: string;
    entitlements: OrganizationEntitlementSnapshot;
    slaConfig: EnterpriseSlaConfigRecord | null;
    departmentBudgets: DepartmentBudgetAllocationRecord[];
    approvalWorkflow: ApprovalWorkflowConfigRecord | null;
  } | null>;
  readonly upsertEnterpriseSla: (payload: {
    responseTargetHours: number;
    uptimeCommitmentPct: number;
    dedicatedSupportChannel: string;
    escalationEmail: string;
    escalationNotes?: string;
  }) => Promise<{
    slaConfig: EnterpriseSlaConfigRecord;
    entitlements: OrganizationEntitlementSnapshot;
  } | null>;
  readonly upsertDepartmentBudget: (payload: {
    structureId: string;
    monthlyCoinBudget: number;
    monthlyCashBudgetUsd?: number;
    alertThresholdPct?: number;
  }) => Promise<{
    departmentBudget: DepartmentBudgetAllocationRecord;
    departmentBudgets: DepartmentBudgetAllocationRecord[];
    entitlements: OrganizationEntitlementSnapshot;
  } | null>;
  readonly upsertApprovalWorkflow: (payload: {
    enabled: boolean;
    autoApproveBelowCoins?: number;
    requireManagerApproval?: boolean;
    requireOwnerApprovalAboveCoins?: number;
    approverRoles?: AppRole[];
  }) => Promise<{
    approvalWorkflow: ApprovalWorkflowConfigRecord;
    entitlements: OrganizationEntitlementSnapshot;
  } | null>;
  readonly fetchPlatformEntitlementAudit: () => Promise<FeatureEntitlementAuditBundle | null>;
  readonly grantTemporaryEntitlement: (payload: {
    organizationId: string;
    featureKey?: EntitlementFeatureKey;
    extraSeats?: number;
    expiresAt: string;
    reason: string;
    stepUpPassword?: string;
  }) => Promise<{
    grant: TemporaryEntitlementGrantRecord;
    audit: FeatureEntitlementAuditBundle;
  } | null>;
  readonly revokeTemporaryEntitlement: (
    grantId: string,
    payload: { reason: string; stepUpPassword?: string }
  ) => Promise<{
    grant: TemporaryEntitlementGrantRecord;
    audit: FeatureEntitlementAuditBundle;
  } | null>;
  readonly lastGpsDisconnectCode: string | null;
  readonly dismissGpsDisconnectCode: () => void;
  readonly upsertSchoolTimetable: (payload: {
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
  }) => Promise<boolean>;
  readonly copySchoolTimetable: (payload: {
    sourceTimetableId: string;
    targetClassStructureId?: string;
    targetClassName?: string;
    targetGradeLabel?: string;
    targetSectionLabel?: string;
    newTimetableName?: string;
    includeOverrides?: boolean;
  }) => Promise<boolean>;
  readonly assignStudentToClass: (
    studentId: string,
    classStructureId: string
  ) => Promise<boolean>;
  readonly updateSchoolGeofence: (patch: Partial<SchoolGeofenceConfig>) => Promise<boolean>;
  readonly verifyStudentGps: (payload: {
    latitude?: number;
    longitude?: number;
    accuracyMeters?: number;
    permissionStatus?: 'granted' | 'denied' | 'unavailable';
    parentalConsentConfirmed?: boolean;
  }) => Promise<{
    verified: boolean;
    status: 'inside' | 'outside' | 'permission_denied' | 'unavailable';
    distanceMeters?: number;
    accuracyMeters?: number;
    approvedRadiusMeters: number;
  } | null>;
  readonly heartbeatSessionGps: (
    sessionId: string,
    payload: {
      latitude?: number;
      longitude?: number;
      accuracyMeters?: number;
      permissionStatus?: 'granted' | 'denied' | 'unavailable';
      confirmExit?: boolean;
    }
  ) => Promise<{
    action: 'ok' | 'pending_recheck' | 'disconnected' | 'already_terminal';
    reasonCode?: string;
    distanceMeters?: number;
  } | null>;
  readonly teacherStartLesson: (payload: {
    classStructureId: string;
    timetableId?: string;
    slotId?: string;
    subject?: string;
    presentStudentIds?: string[];
  }) => Promise<boolean>;
  readonly teacherVerifyAttendance: (
    lessonId: string,
    updates: Array<{ studentId: string; status: 'present' | 'absent' | 'excused' }>
  ) => Promise<boolean>;
  readonly teacherStopLesson: (
    lessonId: string,
    status?: 'ended' | 'cancelled',
    reason?: string
  ) => Promise<boolean>;
  readonly teacherReportSuspiciousActivity: (payload: {
    classStructureId?: string;
    lessonId?: string;
    studentId?: string;
    reason: string;
  }) => Promise<boolean>;
  readonly fetchSchoolMonitoring: (filters?: {
    period?: 'daily' | 'weekly';
    classId?: string;
  }) => Promise<SchoolMonitoringReportBundle | null>;
}

const CURRENCY_RATES: Record<SupportedCurrency, { symbol: string; multiplier: number }> = {
  USD: { symbol: '$', multiplier: 1 },
  ILS: { symbol: '₪', multiplier: 3.65 },
  EUR: { symbol: '€', multiplier: 0.92 },
  GBP: { symbol: '£', multiplier: 0.79 },
  GEL: { symbol: '₾', multiplier: 2.7 },
};

const FocusAppContext = createContext<FocusAppContextValue | null>(null);

type NoticeDescriptor = {
  key: keyof AppExtendedCopy['notices'];
  params?: Record<string, string | number>;
};

export function FocusAppProvider({ children }: { children: React.ReactNode }) {
  const { locale } = useI18n();
  const ext = APP_EXTENDED_COPY[locale];

  // Token kept strictly in React JS memory (never written to localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  useEffect(() => {
    setBonusAuthToken(authToken);
    setCompetitiveGoalsAuthToken(authToken);
    setThreeModulesAuthToken(authToken);
    return () => {
      setBonusAuthToken(null);
      setCompetitiveGoalsAuthToken(null);
      setThreeModulesAuthToken(null);
    };
  }, [authToken]);
  const [publicBootstrap, setPublicBootstrap] = useState<PublicBootstrapPayload | null>(null);
  const [workspace, setWorkspace] = useState<WorkspacePayload | null>(null);
  const [platformControlOverview, setPlatformControlOverview] =
    useState<PlatformControlOverviewPayload | null>(null);
  const [stepUpVerifiedUntil, setStepUpVerifiedUntil] = useState<string | null>(null);
  const [selectedSuperAdminOrgId, setSelectedSuperAdminOrgId] = useState<string | undefined>(
    undefined
  );
  const [currencyOverride, setCurrencyOverride] = useState<SupportedCurrency | null>(null);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [rawError, setRawError] = useState<string | null>(null);
  const [lastErrorCode, setLastErrorCode] = useState<string | null>(null);
  const [sessionExpiredReasonCode, setSessionExpiredReasonCode] = useState<string | null>(null);
  const [sessionRememberMe, setSessionRememberMe] = useState<boolean>(false);
  const [sessionExpiresAt, setSessionExpiresAt] = useState<string | null>(null);
  const [orgAccessBlocked, setOrgAccessBlocked] = useState<{
    code: string;
    message: string;
  } | null>(null);
  const [noticeDescriptor, setNoticeDescriptor] = useState<NoticeDescriptor | null>(null);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalTab, setAuthModalTab] = useState<AuthModalTab>('signin');
  const [pendingInviteToken, setPendingInviteToken] = useState(() =>
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('invite')?.trim() ?? ''
      : ''
  );
  const [pendingBusinessInviteCode, setPendingBusinessInviteCode] = useState(() =>
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('businessInvite')?.trim() ?? ''
      : ''
  );
  const [pendingAccessCode, setPendingAccessCode] = useState(() =>
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('accessCode')?.trim() ?? ''
      : ''
  );
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [requestedAdminTab, setRequestedAdminTab] = useState<
    | 'overview'
    | 'employees'
    | 'users'
    | 'teams'
    | 'programs'
    | 'analytics'
    | 'rewards'
    | 'redemptions'
    | 'subscription'
    | 'settings'
    | 'audit'
    | null
  >(null);
  const [preselectedTaskForFocus, setPreselectedTaskForFocus] = useState<{
    readonly taskId: string;
    readonly goalId?: string;
  } | null>(null);
  const [sessionCelebration, setSessionCelebration] =
    useState<SessionCelebrationModal | null>(null);
  const [latestInterruptionAlert, setLatestInterruptionAlert] =
    useState<InterruptionAlertModal | null>(null);
  const [latestRedemptionReceipt, setLatestRedemptionReceipt] =
    useState<RedemptionRecord | null>(null);
  const [lastGpsDisconnectCode, setLastGpsDisconnectCode] = useState<string | null>(null);

  const error = useMemo(
    () => (rawError ? localizeApiError(rawError, locale) : null),
    [rawError, locale]
  );

  const sessionExpiredNotice = useMemo(() => {
    if (!sessionExpiredReasonCode) return null;
    if (sessionExpiredReasonCode === 'SESSION_REVOKED') {
      if (locale === 'he') return 'ההפעלה הקודמת שלך בוטלה. יש להתחבר מחדש כדי להמשיך.';
      if (locale === 'ka') return 'თქვენი წინა სესია გაუქმდა. გასაგრძელებლად ხელახლა შედით ანგარიშში.';
      return 'Your previous session was signed out or revoked. Please sign in again to continue.';
    }
    if (sessionExpiredReasonCode === 'ACCOUNT_SUSPENDED') {
      if (locale === 'he') return 'החשבון מושעה. יש לפנות למנהל הארגון לפרטים נוספים.';
      if (locale === 'ka') return 'ანგარიში შეჩერებულია. დაუკავშირდით ორგანიზაციის ადმინისტრატორს.';
      return 'Your account is suspended. Please contact your organization administrator.';
    }
    if (locale === 'he') return 'פג תוקף ההפעלה שלך. יש להתחבר מחדש כדי להמשיך בבטחה.';
    if (locale === 'ka') return 'თქვენი სესიის ვადა ამოიწურა. უსაფრთხოდ გასაგრძელებლად ხელახლა შედით.';
    return 'Your session has expired. Please sign in again to continue securely.';
  }, [sessionExpiredReasonCode, locale]);

  const dismissSessionExpiredNotice = useCallback(() => {
    setSessionExpiredReasonCode(null);
  }, []);

  const notice = useMemo(() => {
    if (!noticeDescriptor) return null;
    const template = ext.notices[noticeDescriptor.key];
    const params = noticeDescriptor.params ?? {};
    if (noticeDescriptor.key === 'signedInAs') {
      return `${template} ${params.name ?? ''}`.trim();
    }
    if (noticeDescriptor.key === 'welcomeToFocus') {
      return `${template} ${params.name ?? ''}`.trim();
    }
    if (noticeDescriptor.key === 'switchedTo') {
      const roleLabel = params.role ? ext.roles[String(params.role)] ?? String(params.role) : '';
      return `${template} ${params.name ?? ''}${roleLabel ? ` (${roleLabel})` : ''}`.trim();
    }
    let out = template;
    for (const [k, v] of Object.entries(params)) {
      let resolved = String(v);
      if (noticeDescriptor.key === 'redemptionUpdated' && k === 'status') {
        resolved = localizeStatus(resolved, locale);
      } else if (noticeDescriptor.key === 'redeemedCode' && k === 'title') {
        resolved = localizeRewardTitle('', resolved, locale);
      }
      out = out.replace(`{${k}}`, resolved);
    }
    return out;
  }, [noticeDescriptor, ext.notices, ext.roles, locale]);

  // Initial bootstrap: restore active session cookie if present, or launch dev-only preview / setup / invitation flow
  useEffect(() => {
    let active = true;
    async function init() {
      setLoading(true);
      try {
        const urlInvite =
          typeof window !== 'undefined'
            ? new URLSearchParams(window.location.search).get('invite')?.trim() ?? ''
            : '';
        const urlBusinessInvite =
          typeof window !== 'undefined'
            ? new URLSearchParams(window.location.search).get('businessInvite')?.trim() ?? ''
            : '';
        const urlAccessCode =
          typeof window !== 'undefined'
            ? new URLSearchParams(window.location.search).get('accessCode')?.trim() ?? ''
            : '';
        const urlSubdomain =
          typeof window !== 'undefined'
            ? new URLSearchParams(window.location.search).get('subdomain')?.trim() ??
              new URLSearchParams(window.location.search).get('org')?.trim() ??
              ''
            : '';
        const [boot, existingSession] = await Promise.all([
          focusApi.getPublicBootstrap(urlSubdomain || undefined),
          focusApi
            .getSession()
            .catch(() => ({ session: null, expiredReason: undefined as string | undefined })),
        ]);
        if (!active) return;
        setPublicBootstrap(boot);
        if (existingSession.session) {
          setAuthToken(existingSession.session.token);
          setWorkspace(existingSession.session.workspace);
          setSessionRememberMe(Boolean(existingSession.session.rememberMe));
          setSessionExpiresAt(existingSession.session.expiresAt ?? null);
          setSessionExpiredReasonCode(null);
        } else if (existingSession.expiredReason) {
          setSessionExpiredReasonCode(existingSession.expiredReason);
          setAuthModalTab('signin');
          setAuthModalOpen(true);
        } else if (urlInvite) {
          setPendingInviteToken(urlInvite);
          setAuthModalTab('invite');
          setAuthModalOpen(true);
        } else if (urlBusinessInvite) {
          setPendingBusinessInviteCode(urlBusinessInvite);
          setAuthModalTab('business_invite');
          setAuthModalOpen(true);
        } else if (urlAccessCode) {
          setPendingAccessCode(urlAccessCode);
          setAuthModalTab('code');
          setAuthModalOpen(true);
        } else if (boot.demoAuthEnabled && boot.previewAccounts.length > 0) {
          const starter = await focusApi.switchPreviewRole('work:employee');
          if (!active) return;
          setAuthToken(starter.token);
          setWorkspace(starter.workspace);
        } else if (boot.setupRequired) {
          setAuthModalTab('setup');
          const currentPath =
            typeof window !== 'undefined' ? window.location.pathname : '/';
          const isPublicMarketingRoute =
            currentPath === '/' ||
            currentPath === '' ||
            currentPath === '/overview' ||
            currentPath === '/pricing';
          if (!isPublicMarketingRoute) {
            setAuthModalOpen(true);
          }
        } else {
          setAuthModalTab('signin');
        }
      } catch (err) {
        if (!active) return;
        setRawError(err instanceof Error ? err.message : 'Unable to connect to VANTA server.');
      } finally {
        if (active) setLoading(false);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, []);

  const openAuthModal = useCallback((tab: AuthModalTab = 'signin') => {
    setAuthModalTab(tab);
    setRawError(null);
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => setAuthModalOpen(false), []);
  const openOnboarding = useCallback(() => setOnboardingOpen(true), []);
  const closeOnboarding = useCallback(() => setOnboardingOpen(false), []);
  const clearMessages = useCallback(() => {
    setRawError(null);
    setLastErrorCode(null);
    setNoticeDescriptor(null);
  }, []);
  const dismissSessionCelebration = useCallback(() => setSessionCelebration(null), []);
  const dismissInterruptionAlert = useCallback(() => setLatestInterruptionAlert(null), []);
  const dismissRedemptionReceipt = useCallback(() => setLatestRedemptionReceipt(null), []);
  const dismissGpsDisconnectCode = useCallback(() => setLastGpsDisconnectCode(null), []);

  const runAction = useCallback(
    async <T,>(fn: () => Promise<T>): Promise<T | null> => {
      setBusy(true);
      setRawError(null);
      setLastErrorCode(null);
      try {
        return await fn();
      } catch (err) {
        if (err instanceof FocusApiError) {
          setLastErrorCode(err.code);
          if (
            err.status === 401 &&
            (err.code === 'SESSION_EXPIRED' ||
              err.code === 'SESSION_REVOKED' ||
              err.code === 'INVALID_TOKEN')
          ) {
            setAuthToken(null);
            setWorkspace(null);
            setSessionRememberMe(false);
            setSessionExpiresAt(null);
            setSessionExpiredReasonCode(err.code === 'SESSION_REVOKED' ? 'SESSION_REVOKED' : 'SESSION_EXPIRED');
            setAuthModalTab('signin');
            setAuthModalOpen(true);
          } else if (
            err.code.startsWith('ORG_SUBSCRIPTION_') ||
            err.code === 'ORG_PAYMENT_REQUIRED' ||
            err.code === 'ORG_ACCESS_BLOCKED'
          ) {
            setOrgAccessBlocked({ code: err.code, message: err.message });
            setWorkspace(null);
            setAuthToken(null);
          }
        }
        setRawError(err instanceof Error ? err.message : 'Action failed.');
        return null;
      } finally {
        setBusy(false);
      }
    },
    []
  );

  const selectSuperAdminOrg = useCallback(
    async (_orgId: string) => {
      // Privacy boundary: Root Platform Owner cannot impersonate or enter customer operational workspaces.
      setSelectedSuperAdminOrgId(undefined);
    },
    []
  );

  const signIn = useCallback(
    async (
      email: string,
      password: string,
      options?: { totpCode?: string; recoveryCode?: string; rememberMe?: boolean }
    ): Promise<AppRole | null> => {
      const res = await runAction(() => focusApi.login(email, password, options));
      if (!res) return null;
      setOrgAccessBlocked(null);
      setSessionExpiredReasonCode(null);
      setAuthToken(res.token);
      setWorkspace(res.workspace);
      setSessionRememberMe(Boolean(res.rememberMe ?? options?.rememberMe));
      setSessionExpiresAt(res.expiresAt ?? null);
      setSelectedSuperAdminOrgId(undefined);
      setNoticeDescriptor({
        key: 'signedInAs',
        params: { name: res.workspace.currentUser.displayName },
      });
      setAuthModalOpen(false);
      return res.workspace.currentUser.role;
    },
    [runAction]
  );

  const registerAccount = useCallback(
    async (payload: {
      displayName: string;
      email: string;
      password: string;
      domain: 'school' | 'work';
      role: 'school:student' | 'school:teacher' | 'work:employee' | 'work:customer';
      organizationId?: string;
    }) => {
      const res = await runAction(() => focusApi.register(payload));
      if (!res) return false;
      setOrgAccessBlocked(null);
      setAuthToken(res.token);
      setWorkspace(res.workspace);
      setSelectedSuperAdminOrgId(undefined);
      setAuthModalOpen(false);
      setOnboardingOpen(true);
      setNoticeDescriptor({
        key: 'welcomeToFocus',
        params: { name: res.workspace.currentUser.displayName },
      });
      return true;
    },
    [runAction]
  );

  const bootstrapInitialAdmin = useCallback(
    async (payload: {
      displayName: string;
      email: string;
      password: string;
      organizationName?: string;
      currency?: SupportedCurrency;
      timezone?: string;
    }): Promise<AppRole | null> => {
      const res = await runAction(() => focusApi.bootstrapAdmin(payload));
      if (!res) return null;
      setOrgAccessBlocked(null);
      setAuthToken(res.token);
      setWorkspace(res.workspace);
      setSelectedSuperAdminOrgId(undefined);
      const boot = await focusApi.getPublicBootstrap().catch(() => null);
      if (boot) setPublicBootstrap(boot);
      setAuthModalOpen(false);
      setNoticeDescriptor({
        key: 'signedInAs',
        params: { name: res.workspace.currentUser.displayName },
      });
      return res.workspace.currentUser.role;
    },
    [runAction]
  );

  const acceptInvitation = useCallback(
    async (token: string, password: string): Promise<AppRole | null> => {
      const res = await runAction(() => focusApi.acceptInvitation(token, password));
      if (!res) return null;
      setOrgAccessBlocked(null);
      setAuthToken(res.token);
      setWorkspace(res.workspace);
      setSelectedSuperAdminOrgId(undefined);
      setPendingInviteToken('');
      if (typeof window !== 'undefined' && window.location.search.includes('invite=')) {
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.delete('invite');
        window.history.replaceState({}, '', nextUrl.toString());
      }
      setAuthModalOpen(false);
      setOnboardingOpen(true);
      setNoticeDescriptor({
        key: 'welcomeToFocus',
        params: { name: res.workspace.currentUser.displayName },
      });
      return res.workspace.currentUser.role;
    },
    [runAction]
  );

  const registerBusinessOwner = useCallback(
    async (payload: {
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
    }): Promise<AppRole | null> => {
      const res = await runAction(() => focusApi.registerBusinessOwner(payload));
      if (!res) return null;
      setOrgAccessBlocked(null);
      setAuthToken(res.token);
      setWorkspace(res.workspace);
      setSelectedSuperAdminOrgId(undefined);
      setAuthModalOpen(false);
      setNoticeDescriptor({
        key: 'welcomeToFocus',
        params: { name: res.workspace.currentUser.displayName },
      });
      return res.workspace.currentUser.role;
    },
    [runAction]
  );

  const startFreeTrial = useCallback(
    async (payload: {
      businessName: string;
      ownerName: string;
      email: string;
      password: string;
      phoneNumber?: string;
      countryCode?: string;
      currency?: SupportedCurrency;
      timezone?: string;
    }): Promise<AppRole | null> => {
      const res = await runAction(() => focusApi.startFreeTrial(payload));
      if (!res) return null;
      setOrgAccessBlocked(null);
      setAuthToken(res.token);
      setWorkspace(res.workspace);
      setSelectedSuperAdminOrgId(undefined);
      setAuthModalOpen(false);
      setNoticeDescriptor({
        key: 'welcomeToFocus',
        params: { name: res.workspace.currentUser.displayName },
      });
      return res.workspace.currentUser.role;
    },
    [runAction]
  );

  const registerWithBusinessInvite = useCallback(
    async (payload: {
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
    }): Promise<AppRole | null> => {
      const res = await runAction(() => focusApi.registerWithBusinessInvite(payload));
      if (!res) return null;
      setOrgAccessBlocked(null);
      setAuthToken(res.token);
      setWorkspace(res.workspace);
      setSelectedSuperAdminOrgId(undefined);
      setPendingBusinessInviteCode('');
      if (typeof window !== 'undefined' && window.location.search.includes('businessInvite=')) {
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.delete('businessInvite');
        window.history.replaceState({}, '', nextUrl.toString());
      }
      setAuthModalOpen(false);
      setNoticeDescriptor({
        key: 'welcomeToFocus',
        params: { name: res.workspace.currentUser.displayName },
      });
      return res.workspace.currentUser.role;
    },
    [runAction]
  );

  const registerWithOrgAccessCode = useCallback(
    async (payload: {
      code: string;
      displayName: string;
      email: string;
      password: string;
      phoneNumber?: string;
    }): Promise<AppRole | null> => {
      const res = await runAction(() => focusApi.registerWithOrgAccessCode(payload));
      if (!res) return null;
      setOrgAccessBlocked(null);
      setAuthToken(res.token);
      setWorkspace(res.workspace);
      setSelectedSuperAdminOrgId(undefined);
      setPendingAccessCode('');
      if (typeof window !== 'undefined' && window.location.search.includes('accessCode=')) {
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.delete('accessCode');
        window.history.replaceState({}, '', nextUrl.toString());
      }
      setAuthModalOpen(false);
      setNoticeDescriptor({
        key: 'welcomeToFocus',
        params: { name: res.workspace.currentUser.displayName },
      });
      return res.workspace.currentUser.role;
    },
    [runAction]
  );

  const switchRole = useCallback(
    async (role: AppRole) => {
      if (!publicBootstrap?.demoAuthEnabled) {
        setRawError('Preview role switching is disabled outside development mode.');
        return false;
      }
      const res = await runAction(() => focusApi.switchPreviewRole(role));
      if (!res) return false;
      setOrgAccessBlocked(null);
      setAuthToken(res.token);
      setWorkspace(res.workspace);
      setSelectedSuperAdminOrgId(undefined);
      setSessionCelebration(null);
      setNoticeDescriptor({
        key: 'switchedTo',
        params: { name: res.workspace.currentUser.displayName, role },
      });
      return true;
    },
    [publicBootstrap?.demoAuthEnabled, runAction]
  );

  const signOut = useCallback(() => {
    const tokenToRevoke = authToken;
    setOrgAccessBlocked(null);
    setSessionExpiredReasonCode(null);
    setSessionRememberMe(false);
    setSessionExpiresAt(null);
    setAuthToken(null);
    setWorkspace(null);
    setSelectedSuperAdminOrgId(undefined);
    setAuthModalTab(publicBootstrap?.setupRequired ? 'setup' : 'signin');
    setAuthModalOpen(true);
    void focusApi.logout(tokenToRevoke).catch(() => {});
  }, [authToken, publicBootstrap?.setupRequired]);

  const signOutAllDevices = useCallback(async (): Promise<number | null> => {
    const tokenToRevoke = authToken;
    if (!tokenToRevoke) return null;
    const res = await runAction(() => focusApi.logoutAll(tokenToRevoke));
    if (!res) return null;
    setOrgAccessBlocked(null);
    setSessionExpiredReasonCode(null);
    setSessionRememberMe(false);
    setSessionExpiresAt(null);
    setAuthToken(null);
    setWorkspace(null);
    setSelectedSuperAdminOrgId(undefined);
    setAuthModalTab(publicBootstrap?.setupRequired ? 'setup' : 'signin');
    setAuthModalOpen(true);
    return res.revokedCount;
  }, [authToken, publicBootstrap?.setupRequired, runAction]);

  const beginMfaSetup = useCallback(async () => {
    if (!authToken) return null;
    return runAction(() => focusApi.beginMfaSetup(authToken));
  }, [authToken, runAction]);

  const confirmMfaSetup = useCallback(
    async (totpCode: string) => {
      if (!authToken) return null;
      const res = await runAction(() => focusApi.confirmMfaSetup(authToken, totpCode));
      if (!res) return null;
      const refreshed = await focusApi.getWorkspace(authToken, selectedSuperAdminOrgId).catch(() => null);
      if (refreshed) setWorkspace(refreshed);
      return res;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const disableMfa = useCallback(
    async (password: string, code: string) => {
      if (!authToken) return false;
      const res = await runAction(() => focusApi.disableMfa(authToken, password, code));
      if (!res) return false;
      const refreshed = await focusApi.getWorkspace(authToken, selectedSuperAdminOrgId).catch(() => null);
      if (refreshed) setWorkspace(refreshed);
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const requestEmailVerification = useCallback(async () => {
    if (!authToken) return null;
    return runAction(() => focusApi.requestEmailVerification(authToken));
  }, [authToken, runAction]);

  const verifyEmailToken = useCallback(
    async (verificationToken: string) => {
      const res = await runAction(() => focusApi.verifyEmailToken(verificationToken));
      if (!res) return null;
      if (authToken) {
        const refreshed = await focusApi.getWorkspace(authToken, selectedSuperAdminOrgId).catch(() => null);
        if (refreshed) setWorkspace(refreshed);
      }
      return res;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const updatePreferences = useCallback(
    async (patch: Partial<UserPreferencesRecord> & { displayName?: string }) => {
      if (!authToken) return false;
      const next = await runAction(() => focusApi.updatePreferences(authToken, patch));
      if (!next) return false;
      setWorkspace(next);
      setNoticeDescriptor({ key: 'preferencesUpdated' });
      return true;
    },
    [authToken, runAction]
  );

  const markNotificationRead = useCallback(
    async (id: string) => {
      if (!authToken) return;
      const next = await runAction(() => focusApi.markNotificationRead(authToken, id));
      if (next) setWorkspace(next);
    },
    [authToken, runAction]
  );

  const startFocus = useCallback(
    async (
      durationSeconds: number,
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
    ) => {
      if (!authToken) return false;
      setLastGpsDisconnectCode(null);
      const next = await runAction(() =>
        focusApi.startFocusSession(
          authToken,
          durationSeconds,
          structureId,
          sessionMode,
          taskId,
          goalId,
          gps
        )
      );
      if (!next) return false;
      setWorkspace(next);
      return true;
    },
    [authToken, runAction]
  );

  const pauseFocus = useCallback(async () => {
    const sess = workspace?.activeSession;
    if (!authToken || !sess) return false;
    const next = await runAction(() => focusApi.pauseFocusSession(authToken, sess.id));
    if (!next) return false;
    setWorkspace(next);
    return true;
  }, [authToken, runAction, workspace?.activeSession]);

  const resumeFocus = useCallback(async () => {
    const sess = workspace?.activeSession;
    if (!authToken || !sess) return false;
    const next = await runAction(() => focusApi.resumeFocusSession(authToken, sess.id));
    if (!next) return false;
    setWorkspace(next);
    setLatestInterruptionAlert(null);
    return true;
  }, [authToken, runAction, workspace?.activeSession]);

  const syncActiveFocus = useCallback(async () => {
    const sess = workspace?.activeSession;
    if (!authToken || !sess || sess.status !== 'active') return false;
    try {
      const next = await focusApi.syncFocusSession(authToken, sess.id);
      setWorkspace(next);
      return true;
    } catch {
      return false;
    }
  }, [authToken, workspace?.activeSession]);

  // Automatic 30s server checkpoint so verified progress survives tab crash/reload
  useEffect(() => {
    if (!authToken || workspace?.activeSession?.status !== 'active') return;
    const timer = window.setInterval(() => {
      void syncActiveFocus();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [authToken, workspace?.activeSession?.id, workspace?.activeSession?.status, syncActiveFocus]);

  const recordFocusInterruption = useCallback(
    async (
      sessionId: string,
      payload: { reason?: FocusInterruptionReason; clientLeftAtMs?: number },
      keepalive = false
    ) => {
      if (!authToken) return false;
      try {
        const res = await focusApi.recordFocusInterruption(authToken, sessionId, payload, keepalive);
        if (res.workspace) {
          setWorkspace(res.workspace);
        }
        return true;
      } catch {
        return false;
      }
    },
    [authToken]
  );

  const reconcileFocusInterruptionReturn = useCallback(
    async (
      sessionId: string,
      payload: {
        reason?: FocusInterruptionReason;
        clientLeftAtMs?: number;
        clientReturnedAtMs?: number;
      }
    ) => {
      if (!authToken) return false;
      try {
        const res = await focusApi.reconcileFocusInterruptionReturn(authToken, sessionId, payload);
        setWorkspace(res.workspace);
        if (res.interruption && res.policyOutcome !== 'already_closed') {
          setLatestInterruptionAlert({
            interruption: res.interruption,
            policyOutcome: res.policyOutcome,
          });
        }
        return true;
      } catch {
        return false;
      }
    },
    [authToken]
  );

  const logFocusBreak = useCallback(
    async (note?: string) => {
      const sess = workspace?.activeSession;
      if (!authToken || !sess) return false;
      const next = await runAction(() => focusApi.logFocusBreak(authToken, sess.id, note));
      if (!next) return false;
      setWorkspace(next);
      setNoticeDescriptor({ key: 'breakLogged' });
      return true;
    },
    [authToken, runAction, workspace?.activeSession]
  );

  const completeFocus = useCallback(async () => {
    const sess = workspace?.activeSession;
    if (!authToken || !sess) return false;
    const res = await runAction(() => focusApi.completeFocusSession(authToken, sess.id));
    if (!res) return false;
    setWorkspace(res.workspace);
    setSessionCelebration({
      session: res.completion.session,
      validatedMinutes: res.completion.validatedMinutes,
      earnedCoins: res.completion.earnedCoins,
      earnedXp: res.completion.earnedXp,
      isAbandoned: false,
    });
    return true;
  }, [authToken, runAction, workspace?.activeSession]);

  const abandonFocus = useCallback(async () => {
    const sess = workspace?.activeSession;
    if (!authToken || !sess) return false;
    const res = await runAction(() => focusApi.abandonFocusSession(authToken, sess.id));
    if (!res) return false;
    setWorkspace(res.workspace);
    setSessionCelebration({
      session: res.abandoned.session,
      validatedMinutes: res.abandoned.validatedMinutes,
      earnedCoins: 0,
      earnedXp: 0,
      isAbandoned: true,
    });
    return true;
  }, [authToken, runAction, workspace?.activeSession]);

  const redeemReward = useCallback(
    async (rewardId: string, idempotencyKey?: string) => {
      if (!authToken) return null;
      const res = await runAction(() =>
        focusApi.redeemReward(authToken, rewardId, selectedSuperAdminOrgId, idempotencyKey)
      );
      if (!res) return null;
      setWorkspace(res.workspace);
      setLatestRedemptionReceipt(res.redemption);
      setNoticeDescriptor({
        key: 'redeemedCode',
        params: { title: res.redemption.rewardTitle, code: res.redemption.redemptionCode },
      });
      return res.redemption;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const customerLoyaltyCheckin = useCallback(async () => {
    if (!authToken) return false;
    const next = await runAction(() => focusApi.customerLoyaltyCheckin(authToken));
    if (!next) return false;
    setWorkspace(next);
    setNoticeDescriptor({ key: 'loyaltyCheckinSuccess' });
    return true;
  }, [authToken, runAction]);

  const adjustMemberPoints = useCallback(
    async (payload: {
      targetUserId: string;
      mode: 'award' | 'deduct';
      amount: number;
      reason: string;
    }) => {
      if (!authToken) return false;
      const next = await runAction(() => focusApi.adjustMemberPoints(authToken, payload));
      if (!next) return false;
      setWorkspace(next);
      setNoticeDescriptor({
        key: payload.mode === 'award' ? 'awardedCoins' : 'deductedCoins',
        params: { amount: payload.amount },
      });
      return true;
    },
    [authToken, runAction]
  );

  const createStructure = useCallback(
    async (payload: {
      name: string;
      structureType: StructureUnitRecord['structureType'];
      leadUserId?: string;
      parentBranchId?: string;
    }) => {
      if (!authToken) return false;
      const next = await runAction(() =>
        focusApi.createStructure(authToken, {
          ...payload,
          targetOrgId: selectedSuperAdminOrgId,
        })
      );
      if (!next) return false;
      setWorkspace(next);
      setNoticeDescriptor({ key: 'createdUnit', params: { name: payload.name } });
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const updateStructure = useCallback(
    async (
      structureId: string,
      patch: {
        name?: string;
        structureType?: StructureUnitRecord['structureType'];
        leadUserId?: string | null;
        active?: boolean;
      }
    ) => {
      if (!authToken) return false;
      const next = await runAction(() =>
        focusApi.updateStructure(authToken, structureId, {
          ...patch,
          targetOrgId: selectedSuperAdminOrgId,
        })
      );
      if (!next) return false;
      setWorkspace(next);
      setNoticeDescriptor({ key: 'updatedOrg' });
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const deleteStructure = useCallback(
    async (structureId: string) => {
      if (!authToken) return false;
      const next = await runAction(() =>
        focusApi.deleteStructure(authToken, structureId, selectedSuperAdminOrgId)
      );
      if (!next) return false;
      setWorkspace(next);
      setNoticeDescriptor({ key: 'updatedOrg' });
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const createChallenge = useCallback(
    async (payload: {
      title: string;
      description: string;
      cadence: 'daily' | 'weekly' | 'special';
      targetMinutesOrCount: number;
      unit: 'minutes' | 'sessions' | 'breaks';
      coinReward: number;
    }) => {
      if (!authToken) return false;
      const next = await runAction(() =>
        focusApi.createChallenge(authToken, {
          ...payload,
          targetOrgId: selectedSuperAdminOrgId,
        })
      );
      if (!next) return false;
      setWorkspace(next);
      setNoticeDescriptor({ key: 'publishedChallenge', params: { title: payload.title } });
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const fetchAdvancedAnalytics = useCallback(
    async (filters: Omit<AnalyticsFilterParams, 'orgId'> = {}) => {
      if (!authToken) return null;
      return runAction(() =>
        focusApi.getAdvancedAnalytics(authToken, {
          ...filters,
          orgId: selectedSuperAdminOrgId,
        })
      );
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const createTask = useCallback(
    async (payload: {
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
    }) => {
      if (!authToken) return false;
      const next = await runAction(() =>
        focusApi.createTask(authToken, { ...payload, targetOrgId: selectedSuperAdminOrgId })
      );
      if (!next) return false;
      setWorkspace(next);
      setNoticeDescriptor({ key: 'createdTask', params: { title: payload.title } });
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const updateTask = useCallback(
    async (
      taskId: string,
      patch: {
        title?: string;
        description?: string;
        status?: TaskStatus;
        priority?: TaskPriority;
        progressPct?: number;
        dueAt?: string;
        coinReward?: number;
      }
    ) => {
      if (!authToken) return false;
      const next = await runAction(() =>
        focusApi.updateTask(authToken, taskId, { ...patch, targetOrgId: selectedSuperAdminOrgId })
      );
      if (!next) return false;
      setWorkspace(next);
      setNoticeDescriptor({ key: 'updatedTask' });
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const approveTask = useCallback(
    async (taskId: string, decision: 'approve' | 'reject') => {
      if (!authToken) return false;
      const next = await runAction(() =>
        focusApi.approveTask(authToken, taskId, decision, selectedSuperAdminOrgId)
      );
      if (!next) return false;
      setWorkspace(next);
      setNoticeDescriptor({
        key: decision === 'approve' ? 'approvedTask' : 'returnedTask',
      });
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const deleteTask = useCallback(
    async (taskId: string) => {
      if (!authToken) return false;
      const next = await runAction(() =>
        focusApi.deleteTask(authToken, taskId, selectedSuperAdminOrgId)
      );
      if (!next) return false;
      setWorkspace(next);
      setNoticeDescriptor({ key: 'deletedTask' });
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const createGoal = useCallback(
    async (payload: {
      title: string;
      description?: string;
      scope?: GoalRecord['scope'];
      structureId?: string;
      targetValue: number;
      unit: GoalRecord['unit'];
      dueAt?: string;
    }) => {
      if (!authToken) return false;
      const next = await runAction(() =>
        focusApi.createGoal(authToken, { ...payload, targetOrgId: selectedSuperAdminOrgId })
      );
      if (!next) return false;
      setWorkspace(next);
      setNoticeDescriptor({ key: 'createdGoal', params: { title: payload.title } });
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const updateGoal = useCallback(
    async (
      goalId: string,
      patch: {
        title?: string;
        description?: string;
        currentValue?: number;
        targetValue?: number;
        status?: GoalRecord['status'];
      }
    ) => {
      if (!authToken) return false;
      const next = await runAction(() =>
        focusApi.updateGoal(authToken, goalId, { ...patch, targetOrgId: selectedSuperAdminOrgId })
      );
      if (!next) return false;
      setWorkspace(next);
      setNoticeDescriptor({ key: 'updatedGoal' });
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const deleteGoal = useCallback(
    async (goalId: string) => {
      if (!authToken) return false;
      const next = await runAction(() =>
        focusApi.deleteGoal(authToken, goalId, selectedSuperAdminOrgId)
      );
      if (!next) return false;
      setWorkspace(next);
      setNoticeDescriptor({ key: 'deletedGoal' });
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const createStoreItem = useCallback(
    async (payload: {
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
      targetAudience?: 'all' | 'students' | 'employees' | 'customers';
      allowedStructureIds?: string[];
      allowedUserIds?: string[];
      benefitType?: BenefitFundingType;
      requiresApproval?: boolean;
      employerApproved?: boolean;
      recordedCostUsd?: number | null;
      fulfillmentType?: 'live' | 'preview';
      providerType?: RewardProviderType;
      exclusive?: boolean;
      redemptionTerms?: string;
      expiresAt?: string;
    }) => {
      if (!authToken) return false;
      const next = await runAction(() =>
        focusApi.createStoreItem(authToken, {
          ...payload,
          targetOrgId: selectedSuperAdminOrgId,
        })
      );
      if (!next) return false;
      setWorkspace(next);
      setNoticeDescriptor({ key: 'addedReward', params: { title: payload.title } });
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const updateStoreItem = useCallback(
    async (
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
        targetAudience?: 'all' | 'students' | 'employees' | 'customers';
        allowedStructureIds?: string[];
        allowedUserIds?: string[];
        benefitType?: BenefitFundingType;
        requiresApproval?: boolean;
        employerApproved?: boolean;
        recordedCostUsd?: number | null;
        providerType?: RewardProviderType;
        fulfillmentType?: 'live' | 'preview';
        redemptionTerms?: string;
        limitedTimeLabel?: string;
        expiresAt?: string;
      }
    ) => {
      if (!authToken) return false;
      const next = await runAction(() =>
        focusApi.updateStoreItem(authToken, itemId, {
          ...patch,
          orgId: selectedSuperAdminOrgId,
        })
      );
      if (!next) return false;
      setWorkspace(next);
      setNoticeDescriptor({ key: 'updatedReward' });
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const setBenefitOwnerApproval = useCallback(
    async (itemId: string, approved: boolean) => {
      if (!authToken) return false;
      const next = await runAction(() =>
        focusApi.setBenefitOwnerApproval(authToken, itemId, approved, selectedSuperAdminOrgId)
      );
      if (!next) return false;
      setWorkspace(next);
      setNoticeDescriptor({ key: 'updatedReward' });
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const createRewardCategory = useCallback(
    async (payload: {
      name: string;
      description?: string;
      defaultFundingType?: BenefitFundingType;
      requiresOwnerApproval?: boolean;
    }) => {
      if (!authToken) return false;
      const next = await runAction(() =>
        focusApi.createRewardCategory(authToken, {
          ...payload,
          targetOrgId: selectedSuperAdminOrgId,
        })
      );
      if (!next) return false;
      setWorkspace(next);
      setNoticeDescriptor({ key: 'updatedReward' });
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const updateRewardCategory = useCallback(
    async (
      categoryId: string,
      patch: {
        name?: string;
        description?: string;
        defaultFundingType?: BenefitFundingType;
        requiresOwnerApproval?: boolean;
        active?: boolean;
        sortOrder?: number;
      }
    ) => {
      if (!authToken) return false;
      const next = await runAction(() =>
        focusApi.updateRewardCategory(authToken, categoryId, {
          ...patch,
          orgId: selectedSuperAdminOrgId,
        })
      );
      if (!next) return false;
      setWorkspace(next);
      setNoticeDescriptor({ key: 'updatedReward' });
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const deleteRewardCategory = useCallback(
    async (categoryId: string) => {
      if (!authToken) return false;
      const next = await runAction(() =>
        focusApi.deleteRewardCategory(authToken, categoryId, selectedSuperAdminOrgId)
      );
      if (!next) return false;
      setWorkspace(next);
      setNoticeDescriptor({ key: 'updatedReward' });
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const fetchBenefitsAnalytics = useCallback(async () => {
    if (!authToken) return null;
    return runAction(() => focusApi.getBenefitsAnalytics(authToken, selectedSuperAdminOrgId));
  }, [authToken, runAction, selectedSuperAdminOrgId]);

  const replaceStoreItem = useCallback(
    async (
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
        targetAudience?: 'all' | 'students' | 'employees' | 'customers';
        allowedStructureIds?: string[];
        fulfillmentType?: 'live' | 'preview';
        providerType?: RewardProviderType;
        exclusive?: boolean;
        redemptionTerms?: string;
        expiresAt?: string;
      }
    ) => {
      if (!authToken) return false;
      const next = await runAction(() =>
        focusApi.replaceStoreItem(authToken, oldItemId, {
          ...payload,
          targetOrgId: selectedSuperAdminOrgId,
        })
      );
      if (!next) return false;
      setWorkspace(next);
      setNoticeDescriptor({ key: 'replacedReward', params: { title: payload.title } });
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const bulkUpdateStoreItems = useCallback(
    async (itemIds: string[], action: 'activate' | 'deactivate' | 'delete') => {
      if (!authToken) return false;
      const next = await runAction(() =>
        focusApi.bulkUpdateStoreItems(authToken, {
          itemIds,
          action,
          targetOrgId: selectedSuperAdminOrgId,
        })
      );
      if (!next) return false;
      setWorkspace(next);
      setNoticeDescriptor({
        key: 'bulkUpdatedRewards',
        params: { count: itemIds.length },
      });
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const deleteStoreItem = useCallback(
    async (itemId: string) => {
      if (!authToken) return false;
      const next = await runAction(() =>
        focusApi.deleteStoreItem(authToken, itemId, selectedSuperAdminOrgId)
      );
      if (!next) return false;
      setWorkspace(next);
      setNoticeDescriptor({ key: 'removedReward' });
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const resolveRedemption = useCallback(
    async (redemptionId: string, status: Exclude<RedemptionStatus, 'requested'>) => {
      if (!authToken) return false;
      const next = await runAction(() =>
        focusApi.resolveRedemption(authToken, redemptionId, status, selectedSuperAdminOrgId)
      );
      if (!next) return false;
      setWorkspace(next);
      setNoticeDescriptor({ key: 'redemptionUpdated', params: { status } });
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const adminCreateUser = useCallback(
    async (payload: {
      displayName: string;
      email: string;
      role: AppRole;
      structureId?: string;
      adminPermissions?: AdminPermissionKey[];
      dailyGoalMinutes?: number;
      weeklyGoalMinutes?: number;
    }) => {
      if (!authToken) return { ok: false };
      const res = await runAction(() =>
        focusApi.adminCreateUser(authToken, {
          ...payload,
          targetOrgId: selectedSuperAdminOrgId,
        })
      );
      if (!res) return { ok: false };
      setWorkspace(res.workspace);
      setNoticeDescriptor({ key: 'createdUser', params: { name: payload.displayName } });
      return { ok: true, invitation: res.invitation };
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const adminReinviteUser = useCallback(
    async (userId: string) => {
      if (!authToken) return null;
      const res = await runAction(() =>
        focusApi.adminReinviteUser(authToken, userId, selectedSuperAdminOrgId)
      );
      if (!res) return null;
      setWorkspace(res.workspace);
      setNoticeDescriptor({ key: 'updatedUser' });
      return res.invitation;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const revokeOrgInvitation = useCallback(
    async (invitationId: string) => {
      if (!authToken) return false;
      const res = await runAction(() =>
        focusApi.revokeOrgInvitation(authToken, invitationId, selectedSuperAdminOrgId)
      );
      if (!res) return false;
      setWorkspace(res.workspace);
      setNoticeDescriptor({ key: 'updatedUser' });
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const adminUpdateUser = useCallback(
    async (
      userId: string,
      patch: {
        displayName?: string;
        role?: AppRole;
        status?: 'active' | 'suspended';
        structureId?: string | null;
        adminPermissions?: AdminPermissionKey[];
        dailyGoalMinutes?: number;
        weeklyGoalMinutes?: number;
      }
    ) => {
      if (!authToken) return false;
      const next = await runAction(() =>
        focusApi.adminUpdateUser(authToken, userId, {
          ...patch,
          orgId: selectedSuperAdminOrgId,
        })
      );
      if (!next) return false;
      setWorkspace(next);
      setNoticeDescriptor({ key: 'updatedUser' });
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const adminDeleteUser = useCallback(
    async (userId: string) => {
      if (!authToken) return false;
      const next = await runAction(() =>
        focusApi.adminDeleteUser(authToken, userId, selectedSuperAdminOrgId)
      );
      if (!next) return false;
      setWorkspace(next);
      setNoticeDescriptor({ key: 'updatedUser' });
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const updateUserRoleTransition = useCallback(
    async (
      userId: string,
      payload: {
        targetRole: 'work:employee' | 'work:manager' | 'work:admin' | 'work:branch_admin';
        structureId?: string | null;
        adminPermissions?: AdminPermissionKey[];
        reason?: string;
      }
    ) => {
      if (!authToken) return false;
      const next = await runAction(() =>
        focusApi.updateUserRoleTransition(authToken, userId, {
          ...payload,
          targetOrgId: selectedSuperAdminOrgId,
        })
      );
      if (!next) return false;
      setWorkspace(next);
      setNoticeDescriptor({ key: 'updatedUser' });
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const updateUserCustomPermissions = useCallback(
    async (
      userId: string,
      payload: {
        granted?: GranularPermissionKey[];
        restricted?: GranularPermissionKey[];
        templateId?: string | null;
        teamScopedOnly?: boolean;
        delegation?: ManagerDelegationFlags;
      }
    ) => {
      if (!authToken) return false;
      const next = await runAction(() =>
        focusApi.updateUserCustomPermissions(authToken, userId, {
          ...payload,
          targetOrgId: selectedSuperAdminOrgId,
        })
      );
      if (!next) return false;
      setWorkspace(next);
      setNoticeDescriptor({ key: 'updatedUser' });
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const createOrgAccessCode = useCallback(
    async (payload: {
      codeType: 'manager' | 'employee';
      label?: string;
      structureId?: string;
      presetPermissions?: GranularPermissionKey[];
      delegation?: ManagerDelegationFlags;
      permissionTemplateId?: string;
      maxUses?: number;
      expiresInDays?: number;
    }) => {
      if (!authToken) return null;
      const res = await runAction(() =>
        focusApi.createOrgAccessCode(authToken, {
          ...payload,
          targetOrgId: selectedSuperAdminOrgId,
        })
      );
      if (!res) return null;
      setWorkspace(res.workspace);
      setNoticeDescriptor({ key: 'updatedOrg' });
      return { accessCode: res.accessCode, code: res.code };
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const revokeOrgAccessCode = useCallback(
    async (codeId: string) => {
      if (!authToken) return false;
      const next = await runAction(() =>
        focusApi.revokeOrgAccessCode(authToken, codeId, selectedSuperAdminOrgId)
      );
      if (!next) return false;
      setWorkspace(next);
      setNoticeDescriptor({ key: 'updatedOrg' });
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const regenerateOrgAccessCode = useCallback(
    async (codeId: string) => {
      if (!authToken) return null;
      const res = await runAction(() =>
        focusApi.regenerateOrgAccessCode(authToken, codeId, selectedSuperAdminOrgId)
      );
      if (!res) return null;
      setWorkspace(res.workspace);
      setNoticeDescriptor({ key: 'updatedOrg' });
      return { accessCode: res.accessCode, code: res.code };
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const adminUpdateOrganization = useCallback(
    async (patch: {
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
    }) => {
      if (!authToken) return false;
      const next = await runAction(() =>
        focusApi.adminUpdateOrganization(authToken, {
          ...patch,
          organizationId: selectedSuperAdminOrgId,
        })
      );
      if (!next) return false;
      setWorkspace(next);
      setNoticeDescriptor({ key: 'updatedOrg' });
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const downloadReportExport = useCallback(
    async (format: 'csv' | 'json', filters?: Omit<AnalyticsFilterParams, 'orgId'>) => {
      if (!authToken) return;
      const res = await runAction(() =>
        focusApi.downloadExport(authToken, format, selectedSuperAdminOrgId, filters)
      );
      if (!res) return;
      const url = URL.createObjectURL(res.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setNoticeDescriptor({ key: 'exportedReport', params: { filename: res.filename } });
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const fetchSubscriptionDashboard = useCallback(
    async (
      filters: { status?: string; search?: string; period?: 'monthly' | 'quarterly' | 'yearly' } = {}
    ) => {
      if (!authToken) return null;
      return runAction(() => focusApi.getSubscriptionDashboard(authToken, filters));
    },
    [authToken, runAction]
  );

  const createBusinessSubscription = useCallback(
    async (payload: Parameters<typeof focusApi.createBusinessSubscription>[1]) => {
      if (!authToken) return null;
      const res = await runAction(() => focusApi.createBusinessSubscription(authToken, payload));
      if (!res) return null;
      try {
        const nextWs = await focusApi.getWorkspace(authToken, selectedSuperAdminOrgId);
        setWorkspace(nextWs);
      } catch {
        // Keep subscription update intact
      }
      return { dashboard: res.dashboard, invitation: res.invitation };
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const runSubscriptionExpirationChecks = useCallback(
    async (asOfIso?: string) => {
      if (!authToken) return null;
      const res = await runAction(() =>
        focusApi.runSubscriptionExpirationChecks(authToken, asOfIso)
      );
      if (!res) return null;
      try {
        const nextWs = await focusApi.getWorkspace(authToken, selectedSuperAdminOrgId);
        setWorkspace(nextWs);
      } catch {
        // Ignore background workspace sync issue
      }
      return res;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const performSubscriptionAction = useCallback(
    async (orgId: string, payload: Parameters<typeof focusApi.performSubscriptionAction>[2]) => {
      if (!authToken) return null;
      const res = await runAction(() =>
        focusApi.performSubscriptionAction(authToken, orgId, payload)
      );
      if (!res) return null;
      try {
        const nextWs = await focusApi.getWorkspace(authToken, selectedSuperAdminOrgId);
        setWorkspace(nextWs);
      } catch {
        // Ignore background workspace sync issue
      }
      return res;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const renewBusinessSubscription = useCallback(
    async (orgId: string, payload: Parameters<typeof focusApi.renewBusinessSubscription>[2]) => {
      if (!authToken) return null;
      const res = await runAction(() =>
        focusApi.renewBusinessSubscription(authToken, orgId, payload)
      );
      if (!res) return null;
      try {
        const nextWs = await focusApi.getWorkspace(authToken, selectedSuperAdminOrgId);
        setWorkspace(nextWs);
      } catch {
        // Ignore background workspace sync issue
      }
      return res;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const deleteBusinessSubscription = useCallback(
    async (orgId: string, confirmOrgName: string, reason: string, stepUpPassword?: string) => {
      if (!authToken) return null;
      const res = await runAction(() =>
        focusApi.deleteBusinessSubscription(
          authToken,
          orgId,
          confirmOrgName,
          reason,
          stepUpPassword
        )
      );
      if (!res) return null;
      try {
        const nextWs = await focusApi.getWorkspace(authToken);
        setSelectedSuperAdminOrgId(undefined);
        setWorkspace(nextWs);
      } catch {
        // Ignore background workspace sync issue
      }
      return res;
    },
    [authToken, runAction]
  );

  const verifyPlatformStepUp = useCallback(
    async (password: string) => {
      if (!authToken) return false;
      const res = await runAction(() => focusApi.verifySuperAdminStepUp(authToken, password));
      if (!res?.verified) return false;
      setStepUpVerifiedUntil(res.stepUpVerifiedUntil);
      return true;
    },
    [authToken, runAction]
  );

  const loadPlatformControlOverview = useCallback(async () => {
    if (!authToken) return null;
    const overview = await runAction(() => focusApi.getPlatformControlOverview(authToken));
    if (overview) {
      setPlatformControlOverview(overview);
    }
    return overview;
  }, [authToken, runAction]);

  const createSuperAdminInvite = useCallback(
    async (payload: { displayName: string; email: string; stepUpPassword?: string }) => {
      if (!authToken) return null;
      const res = await runAction(() => focusApi.createSuperAdminInvite(authToken, payload));
      if (!res) return null;
      setPlatformControlOverview(res.overview);
      try {
        const nextWs = await focusApi.getWorkspace(authToken, selectedSuperAdminOrgId);
        setWorkspace(nextWs);
      } catch {
        // Ignore background workspace sync error
      }
      setNoticeDescriptor({ key: 'createdUser', params: { name: payload.displayName } });
      return res.invitation;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const updateSuperAdminAccount = useCallback(
    async (
      targetUserId: string,
      payload: {
        action: 'suspend' | 'reactivate' | 'revoke';
        reason?: string;
        stepUpPassword?: string;
      }
    ) => {
      if (!authToken) return false;
      const overview = await runAction(() =>
        focusApi.updateSuperAdminAccount(authToken, targetUserId, payload)
      );
      if (!overview) return false;
      setPlatformControlOverview(overview);
      try {
        const nextWs = await focusApi.getWorkspace(authToken, selectedSuperAdminOrgId);
        setWorkspace(nextWs);
      } catch {
        // Ignore background workspace sync error
      }
      setNoticeDescriptor({ key: 'updatedUser' });
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const revokeOrgAdminAccess = useCallback(
    async (
      orgId: string,
      targetUserId: string,
      payload: {
        mode: 'demote_to_employee' | 'suspend';
        reason?: string;
        stepUpPassword?: string;
      }
    ) => {
      if (!authToken) return false;
      const overview = await runAction(() =>
        focusApi.revokeOrgAdminAccess(authToken, orgId, targetUserId, payload)
      );
      if (!overview) return false;
      setPlatformControlOverview(overview);
      try {
        const nextWs = await focusApi.getWorkspace(authToken, selectedSuperAdminOrgId);
        setWorkspace(nextWs);
      } catch {
        // Ignore background workspace sync error
      }
      setNoticeDescriptor({ key: 'updatedUser' });
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const updatePlatformSettings = useCallback(
    async (patch: Partial<PlatformSettingsRecord> & { stepUpPassword?: string }) => {
      if (!authToken) return false;
      const overview = await runAction(() => focusApi.updatePlatformSettings(authToken, patch));
      if (!overview) return false;
      setPlatformControlOverview(overview);
      try {
        const nextWs = await focusApi.getWorkspace(authToken, selectedSuperAdminOrgId);
        setWorkspace(nextWs);
      } catch {
        // Ignore background workspace sync error
      }
      setNoticeDescriptor({ key: 'updatedOrg' });
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const upsertPlatformPlan = useCallback(
    async (
      planInput: Partial<PlatformPlanConfigRecord> & {
        tier: SubscriptionPlanTier;
        stepUpPassword?: string;
      }
    ) => {
      if (!authToken) return false;
      const overview = await runAction(() => focusApi.upsertPlatformPlan(authToken, planInput));
      if (!overview) return false;
      setPlatformControlOverview(overview);
      try {
        const nextWs = await focusApi.getWorkspace(authToken, selectedSuperAdminOrgId);
        setWorkspace(nextWs);
      } catch {
        // Ignore background workspace sync error
      }
      setNoticeDescriptor({ key: 'updatedOrg' });
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const fetchGlobalFinancials = useCallback(async () => {
    if (!authToken) return null;
    return runAction(() => focusApi.getGlobalFinancialDashboard(authToken));
  }, [authToken, runAction]);

  const createPlatformOrganization = useCallback(
    async (payload: Parameters<typeof focusApi.createPlatformOrganization>[1]) => {
      if (!authToken) return null;
      const res = await runAction(() => focusApi.createPlatformOrganization(authToken, payload));
      if (!res) return null;
      setPlatformControlOverview(res.overview);
      setNoticeDescriptor({ key: 'updatedOrg' });
      return {
        organization: res.organization,
        businessOwnerInvite: res.businessOwnerInvite,
      };
    },
    [authToken, runAction]
  );

  const updatePlatformOrganizationCommercial = useCallback(
    async (
      orgId: string,
      patch: Parameters<typeof focusApi.updatePlatformOrganizationCommercial>[2]
    ) => {
      if (!authToken) return false;
      const overview = await runAction(() =>
        focusApi.updatePlatformOrganizationCommercial(authToken, orgId, patch)
      );
      if (!overview) return false;
      setPlatformControlOverview(overview);
      setNoticeDescriptor({ key: 'updatedOrg' });
      return true;
    },
    [authToken, runAction]
  );

  const updatePlatformBusinessOwner = useCallback(
    async (
      targetUserId: string,
      payload: Parameters<typeof focusApi.updatePlatformBusinessOwner>[2]
    ) => {
      if (!authToken) return false;
      const overview = await runAction(() =>
        focusApi.updatePlatformBusinessOwner(authToken, targetUserId, payload)
      );
      if (!overview) return false;
      setPlatformControlOverview(overview);
      setNoticeDescriptor({ key: 'updatedUser' });
      return true;
    },
    [authToken, runAction]
  );

  const createBusinessOnboardingInvite = useCallback(
    async (payload: {
      organizationId?: string;
      intendedCompanyName?: string;
      intendedEmail?: string;
      planTier?: SubscriptionPlanTier;
      seatLimit?: number;
      maxUses?: number;
      expiresInDays?: number;
      notes?: string;
      stepUpPassword?: string;
    }) => {
      if (!authToken) return null;
      const res = await runAction(() => focusApi.createBusinessOnboardingInvite(authToken, payload));
      if (!res) return null;
      setPlatformControlOverview(res.overview);
      setNoticeDescriptor({ key: 'updatedOrg' });
      return { invite: res.invite, code: res.code, token: res.token };
    },
    [authToken, runAction]
  );

  const revokeBusinessOnboardingInvite = useCallback(
    async (inviteId: string, stepUpPassword?: string) => {
      if (!authToken) return false;
      const overview = await runAction(() =>
        focusApi.revokeBusinessOnboardingInvite(authToken, inviteId, stepUpPassword)
      );
      if (!overview) return false;
      setPlatformControlOverview(overview);
      setNoticeDescriptor({ key: 'updatedOrg' });
      return true;
    },
    [authToken, runAction]
  );

  const regenerateBusinessOnboardingInvite = useCallback(
    async (inviteId: string, stepUpPassword?: string) => {
      if (!authToken) return null;
      const res = await runAction(() =>
        focusApi.regenerateBusinessOnboardingInvite(authToken, inviteId, stepUpPassword)
      );
      if (!res) return null;
      setPlatformControlOverview(res.overview);
      setNoticeDescriptor({ key: 'updatedOrg' });
      return { invite: res.invite, code: res.code, token: res.token };
    },
    [authToken, runAction]
  );

  const fetchBusinessSubscription = useCallback(async () => {
    if (!authToken) return null;
    return runAction(() => focusApi.getBusinessSubscription(authToken, selectedSuperAdminOrgId));
  }, [authToken, runAction, selectedSuperAdminOrgId]);

  const updateBusinessSubscription = useCallback(
    async (patch: {
      planTier?: SubscriptionPlanTier;
      billingCycle?: SubscriptionBillingCycle;
      seatLimit?: number;
      autoRenew?: boolean;
      adminName?: string;
      contactEmail?: string;
      contactPhone?: string;
      reason?: string;
    }) => {
      if (!authToken) return null;
      const res = await runAction(() =>
        focusApi.updateBusinessSubscription(authToken, {
          ...patch,
          targetOrgId: selectedSuperAdminOrgId,
        })
      );
      if (!res) return null;
      try {
        const nextWs = await focusApi.getWorkspace(authToken, selectedSuperAdminOrgId);
        setWorkspace(nextWs);
      } catch {
        // Ignore background workspace sync error
      }
      setNoticeDescriptor({ key: 'updatedOrg' });
      return res;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const performBusinessSubscriptionAction = useCallback(
    async (payload: {
      action: 'suspend' | 'reactivate' | 'enable_auto_renew' | 'disable_auto_renew' | 'cancel';
      reason?: string;
    }) => {
      if (!authToken) return null;
      const res = await runAction(() =>
        focusApi.performBusinessSubscriptionAction(authToken, {
          ...payload,
          targetOrgId: selectedSuperAdminOrgId,
        })
      );
      if (!res) return null;
      try {
        const nextWs = await focusApi.getWorkspace(authToken, selectedSuperAdminOrgId);
        setWorkspace(nextWs);
      } catch {
        // Ignore background workspace sync error
      }
      setNoticeDescriptor({ key: 'updatedOrg' });
      return res;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const renewBusinessSubscriptionSelfService = useCallback(
    async (payload: {
      planTier?: SubscriptionPlanTier;
      billingCycle?: SubscriptionBillingCycle;
      seatLimit?: number;
      paymentMethod?: 'card' | 'wire_transfer' | 'invoice_net30';
      autoRenew?: boolean;
    }) => {
      if (!authToken) return null;
      const res = await runAction(() =>
        focusApi.renewBusinessSubscriptionSelfService(authToken, {
          ...payload,
          targetOrgId: selectedSuperAdminOrgId,
        })
      );
      if (!res) return null;
      try {
        const nextWs = await focusApi.getWorkspace(authToken, selectedSuperAdminOrgId);
        setWorkspace(nextWs);
      } catch {
        // Ignore background workspace sync error
      }
      setNoticeDescriptor({ key: 'updatedOrg' });
      return res;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const purchaseAdditionalSeats = useCallback(
    async (payload: {
      additionalSeats: number;
      reason?: string;
      paymentConfirmed?: boolean;
    }) => {
      if (!authToken) return null;
      const res = await runAction(() =>
        focusApi.purchaseAdditionalSeats(authToken, {
          ...payload,
          targetOrgId: selectedSuperAdminOrgId,
        })
      );
      if (!res) return null;
      try {
        const nextWs = await focusApi.getWorkspace(authToken, selectedSuperAdminOrgId);
        setWorkspace(nextWs);
      } catch {
        // Ignore background workspace sync error
      }
      setNoticeDescriptor({ key: 'updatedOrg' });
      return res;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const cancelScheduledPlanChange = useCallback(async () => {
    if (!authToken) return null;
    const res = await runAction(() =>
      focusApi.cancelScheduledPlanChange(authToken, selectedSuperAdminOrgId)
    );
    if (!res) return null;
    try {
      const nextWs = await focusApi.getWorkspace(authToken, selectedSuperAdminOrgId);
      setWorkspace(nextWs);
    } catch {
      // Ignore background workspace sync error
    }
    setNoticeDescriptor({ key: 'updatedOrg' });
    return res;
  }, [authToken, runAction, selectedSuperAdminOrgId]);

  const fetchAdminAuditLogs = useCallback(
    async (filters: { limit?: number; offset?: number } = {}) => {
      if (!authToken) return null;
      return runAction(() =>
        focusApi.getAdminAuditLogs(authToken, {
          ...filters,
          targetOrgId: selectedSuperAdminOrgId,
        })
      );
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const fetchEnterpriseGovernance = useCallback(async () => {
    if (!authToken) return null;
    return runAction(() => focusApi.getEnterpriseGovernance(authToken, selectedSuperAdminOrgId));
  }, [authToken, runAction, selectedSuperAdminOrgId]);

  const upsertEnterpriseSla = useCallback(
    async (payload: {
      responseTargetHours: number;
      uptimeCommitmentPct: number;
      dedicatedSupportChannel: string;
      escalationEmail: string;
      escalationNotes?: string;
    }) => {
      if (!authToken) return null;
      const res = await runAction(() =>
        focusApi.upsertEnterpriseSla(authToken, {
          ...payload,
          targetOrgId: selectedSuperAdminOrgId,
        })
      );
      if (!res) return null;
      setNoticeDescriptor({ key: 'updatedOrg' });
      return res;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const upsertDepartmentBudget = useCallback(
    async (payload: {
      structureId: string;
      monthlyCoinBudget: number;
      monthlyCashBudgetUsd?: number;
      alertThresholdPct?: number;
    }) => {
      if (!authToken) return null;
      const res = await runAction(() =>
        focusApi.upsertDepartmentBudget(authToken, {
          ...payload,
          targetOrgId: selectedSuperAdminOrgId,
        })
      );
      if (!res) return null;
      setNoticeDescriptor({ key: 'updatedOrg' });
      return res;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const upsertApprovalWorkflow = useCallback(
    async (payload: {
      enabled: boolean;
      autoApproveBelowCoins?: number;
      requireManagerApproval?: boolean;
      requireOwnerApprovalAboveCoins?: number;
      approverRoles?: AppRole[];
    }) => {
      if (!authToken) return null;
      const res = await runAction(() =>
        focusApi.upsertApprovalWorkflow(authToken, {
          ...payload,
          targetOrgId: selectedSuperAdminOrgId,
        })
      );
      if (!res) return null;
      setNoticeDescriptor({ key: 'updatedOrg' });
      return res;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const fetchPlatformEntitlementAudit = useCallback(async () => {
    if (!authToken) return null;
    return runAction(() => focusApi.getPlatformEntitlementAudit(authToken));
  }, [authToken, runAction]);

  const grantTemporaryEntitlement = useCallback(
    async (payload: {
      organizationId: string;
      featureKey?: EntitlementFeatureKey;
      extraSeats?: number;
      expiresAt: string;
      reason: string;
      stepUpPassword?: string;
    }) => {
      if (!authToken) return null;
      const res = await runAction(() => focusApi.grantTemporaryEntitlement(authToken, payload));
      if (!res) return null;
      setNoticeDescriptor({ key: 'updatedOrg' });
      return res;
    },
    [authToken, runAction]
  );

  const revokeTemporaryEntitlement = useCallback(
    async (grantId: string, payload: { reason: string; stepUpPassword?: string }) => {
      if (!authToken) return null;
      const res = await runAction(() =>
        focusApi.revokeTemporaryEntitlement(authToken, grantId, payload)
      );
      if (!res) return null;
      setNoticeDescriptor({ key: 'updatedOrg' });
      return res;
    },
    [authToken, runAction]
  );

  const upsertSchoolTimetable = useCallback(
    async (payload: {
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
    }) => {
      if (!authToken) return false;
      const next = await runAction(() =>
        focusApi.upsertSchoolTimetable(authToken, {
          ...payload,
          targetOrgId: selectedSuperAdminOrgId,
        })
      );
      if (!next) return false;
      setWorkspace(next);
      setNoticeDescriptor({ key: 'updatedOrg' });
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const copySchoolTimetable = useCallback(
    async (payload: {
      sourceTimetableId: string;
      targetClassStructureId?: string;
      targetClassName?: string;
      targetGradeLabel?: string;
      targetSectionLabel?: string;
      newTimetableName?: string;
      includeOverrides?: boolean;
    }) => {
      if (!authToken) return false;
      const next = await runAction(() =>
        focusApi.copySchoolTimetable(authToken, {
          ...payload,
          targetOrgId: selectedSuperAdminOrgId,
        })
      );
      if (!next) return false;
      setWorkspace(next);
      setNoticeDescriptor({ key: 'updatedOrg' });
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const assignStudentToClass = useCallback(
    async (studentId: string, classStructureId: string) => {
      if (!authToken) return false;
      const next = await runAction(() =>
        focusApi.assignStudentToClass(
          authToken,
          studentId,
          classStructureId,
          selectedSuperAdminOrgId
        )
      );
      if (!next) return false;
      setWorkspace(next);
      setNoticeDescriptor({ key: 'updatedUser' });
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const updateSchoolGeofence = useCallback(
    async (patch: Partial<SchoolGeofenceConfig>) => {
      if (!authToken) return false;
      const next = await runAction(() =>
        focusApi.updateSchoolGeofence(authToken, patch, selectedSuperAdminOrgId)
      );
      if (!next) return false;
      setWorkspace(next);
      setNoticeDescriptor({ key: 'updatedOrg' });
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const verifyStudentGps = useCallback(
    async (payload: {
      latitude?: number;
      longitude?: number;
      accuracyMeters?: number;
      permissionStatus?: 'granted' | 'denied' | 'unavailable';
      parentalConsentConfirmed?: boolean;
    }) => {
      if (!authToken) return null;
      const res = await runAction(() => focusApi.verifyStudentGps(authToken, payload));
      if (!res) return null;
      setWorkspace(res.workspace);
      return res.verification;
    },
    [authToken, runAction]
  );

  const heartbeatSessionGps = useCallback(
    async (
      sessionId: string,
      payload: {
        latitude?: number;
        longitude?: number;
        accuracyMeters?: number;
        permissionStatus?: 'granted' | 'denied' | 'unavailable';
        confirmExit?: boolean;
      }
    ) => {
      if (!authToken) return null;
      try {
        const res = await focusApi.heartbeatSessionGps(authToken, sessionId, payload);
        setWorkspace(res.workspace);
        if (res.heartbeat.action === 'disconnected') {
          setLastGpsDisconnectCode(res.heartbeat.reasonCode ?? 'GPS_DISCONNECTED_EXIT');
        }
        return res.heartbeat;
      } catch {
        return null;
      }
    },
    [authToken]
  );

  const teacherStartLesson = useCallback(
    async (payload: {
      classStructureId: string;
      timetableId?: string;
      slotId?: string;
      subject?: string;
      presentStudentIds?: string[];
    }) => {
      if (!authToken) return false;
      const res = await runAction(() =>
        focusApi.teacherStartLesson(authToken, {
          ...payload,
          targetOrgId: selectedSuperAdminOrgId,
        })
      );
      if (!res) return false;
      setWorkspace(res.workspace);
      setNoticeDescriptor({ key: 'updatedOrg' });
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const teacherVerifyAttendance = useCallback(
    async (
      lessonId: string,
      updates: Array<{ studentId: string; status: 'present' | 'absent' | 'excused' }>
    ) => {
      if (!authToken) return false;
      const next = await runAction(() =>
        focusApi.teacherVerifyAttendance(authToken, lessonId, updates, selectedSuperAdminOrgId)
      );
      if (!next) return false;
      setWorkspace(next);
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const teacherStopLesson = useCallback(
    async (lessonId: string, status: 'ended' | 'cancelled' = 'ended', reason?: string) => {
      if (!authToken) return false;
      const next = await runAction(() =>
        focusApi.teacherStopLesson(authToken, lessonId, status, reason, selectedSuperAdminOrgId)
      );
      if (!next) return false;
      setWorkspace(next);
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const teacherReportSuspiciousActivity = useCallback(
    async (payload: {
      classStructureId?: string;
      lessonId?: string;
      studentId?: string;
      reason: string;
    }) => {
      if (!authToken) return false;
      const next = await runAction(() =>
        focusApi.teacherReportSuspiciousActivity(authToken, {
          ...payload,
          targetOrgId: selectedSuperAdminOrgId,
        })
      );
      if (!next) return false;
      setWorkspace(next);
      return true;
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const fetchSchoolMonitoring = useCallback(
    async (filters: { period?: 'daily' | 'weekly'; classId?: string } = {}) => {
      if (!authToken) return null;
      return runAction(() =>
        focusApi.getSchoolMonitoringDashboard(authToken, {
          ...filters,
          orgId: selectedSuperAdminOrgId,
        })
      );
    },
    [authToken, runAction, selectedSuperAdminOrgId]
  );

  const effectiveAgeGroupTier: AgeGroupTier =
    workspace?.currentUser.preferences.ageGroupTierOverride ??
    workspace?.organization.ageGroupTier ??
    (workspace?.organization.domain === 'work' ? 'university_adult' : 'secondary');

  const effectiveCurrency: SupportedCurrency =
    currencyOverride ?? workspace?.organization.currency ?? 'USD';

  const formatMoney = useCallback(
    (usdBaselineAmount: number) => {
      const cfg = CURRENCY_RATES[effectiveCurrency];
      const converted = Math.round(usdBaselineAmount * cfg.multiplier);
      return `${cfg.symbol}${converted.toLocaleString()}`;
    },
    [effectiveCurrency]
  );

  const achievements = useMemo<readonly AchievementBadgeView[]>(() => {
    const user = workspace?.currentUser;
    const completed = (workspace?.mySessions ?? []).filter((s) => s.status === 'completed');
    const maxSingle = Math.max(
      user?.todayFocusedMinutes ?? 0,
      completed.reduce((m, s) => Math.max(m, Math.floor(s.elapsedFocusedSeconds / 60)), 0)
    );
    const streak = user?.streakDays ?? 0;
    const weekly = user?.weeklyFocusedMinutes ?? 0;
    const monthly = user?.monthlyFocusedMinutes ?? 0;
    const weeklyGoal = user?.preferences.weeklyGoalMinutes ?? 300;
    const hasStarted = completed.length > 0 || (user?.todayFocusedMinutes ?? 0) > 0;

    return [
      {
        id: 'first_session',
        category: 'milestone',
        unlocked: hasStarted,
        progressCurrent: hasStarted ? 1 : 0,
        progressTarget: 1,
        unlockedDateLabel: hasStarted ? '2026-11-18' : undefined,
      },
      {
        id: 'focused_25m',
        category: 'milestone',
        unlocked: maxSingle >= 25,
        progressCurrent: Math.min(25, maxSingle),
        progressTarget: 25,
        unlockedDateLabel: maxSingle >= 25 ? '2026-11-19' : undefined,
      },
      {
        id: 'focused_60m',
        category: 'milestone',
        unlocked: maxSingle >= 60,
        progressCurrent: Math.min(60, maxSingle),
        progressTarget: 60,
        unlockedDateLabel: maxSingle >= 60 ? '2026-11-23' : undefined,
      },
      {
        id: 'streak_5d',
        category: 'streak',
        unlocked: streak >= 5,
        progressCurrent: Math.min(5, streak),
        progressTarget: 5,
        unlockedDateLabel: streak >= 5 ? '2026-11-22' : undefined,
      },
      {
        id: 'streak_7d',
        category: 'streak',
        unlocked: streak >= 7,
        progressCurrent: Math.min(7, streak),
        progressTarget: 7,
        unlockedDateLabel: streak >= 7 ? '2026-11-24' : undefined,
      },
      {
        id: 'streak_30d',
        category: 'streak',
        unlocked: streak >= 30,
        progressCurrent: Math.min(30, streak),
        progressTarget: 30,
      },
      {
        id: 'weekly_goal',
        category: 'goal',
        unlocked: weekly >= weeklyGoal,
        progressCurrent: Math.min(weeklyGoal, weekly),
        progressTarget: weeklyGoal,
        unlockedDateLabel: weekly >= weeklyGoal ? '2026-11-24' : undefined,
      },
      {
        id: 'monthly_goal',
        category: 'goal',
        unlocked: monthly >= weeklyGoal * 4,
        progressCurrent: Math.min(weeklyGoal * 4, monthly),
        progressTarget: weeklyGoal * 4,
      },
      {
        id: 'personal_improvement',
        category: 'goal',
        unlocked: (user?.level ?? 1) >= 4,
        progressCurrent: Math.min(100, (user?.level ?? 1) * 20),
        progressTarget: 100,
        unlockedDateLabel: (user?.level ?? 1) >= 4 ? '2026-11-23' : undefined,
      },
    ];
  }, [workspace?.currentUser, workspace?.mySessions]);

  const weeklyTrend = useMemo(() => {
    const series = workspace?.personalAnalytics?.dailySeries;
    if (Array.isArray(series) && series.length > 0) {
      return series.map((pt) => ({
        dayIndex: pt.dayIndex,
        focusedMinutes: pt.focusedMinutes,
        goalMinutes: pt.goalMinutes,
      }));
    }
    const goal = workspace?.currentUser.preferences.dailyGoalMinutes ?? 60;
    return Array.from({ length: 7 }, (_, dayIndex) => ({
      dayIndex,
      focusedMinutes: 0,
      goalMinutes: goal,
    }));
  }, [workspace?.personalAnalytics?.dailySeries, workspace?.currentUser.preferences.dailyGoalMinutes]);

  const effectivePlanCatalog = useMemo<readonly BusinessPlanCatalogItem[]>(() => {
    const bootPlans = publicBootstrap?.plans;
    if (!bootPlans || bootPlans.length === 0) return BUSINESS_PLAN_CATALOG;
    return BUSINESS_PLAN_CATALOG.map((base) => {
      const serverPlan = bootPlans.find((p) => p.tier === base.tier);
      if (!serverPlan) return base;
      const annual =
        typeof serverPlan.annualPriceUsd === 'number' && serverPlan.annualPriceUsd > 0
          ? serverPlan.annualPriceUsd
          : Math.round(serverPlan.monthlyPriceUsd * 12 * 0.9);
      return {
        tier: base.tier,
        name: serverPlan.name || base.name,
        monthlyPriceUsd: serverPlan.monthlyPriceUsd,
        annualPriceUsd: annual,
        includedSeats: serverPlan.includedSeats || base.includedSeats,
        maxTeams: serverPlan.maxTeams !== undefined ? serverPlan.maxTeams : base.maxTeams,
        allowsAdditionalSeats: serverPlan.allowsAdditionalSeats,
        extraSeatUsd: serverPlan.allowsAdditionalSeats ? serverPlan.perExtraSeatUsd : 0,
        features:
          serverPlan.highlights && serverPlan.highlights.length > 0
            ? serverPlan.highlights
            : base.features,
      };
    });
  }, [publicBootstrap?.plans]);

  const hasEntitlement = useCallback(
    (featureKey: EntitlementFeatureKey): boolean => {
      if (!workspace) return false;
      // School domain retains full institutional workspace capabilities outside commercial B2B tiers
      if (workspace.organization.domain === 'school') return true;
      const snap = workspace.entitlements;
      if (!snap) return false;
      if (
        workspace.organization.accessBlocked ||
        snap.subscriptionStatus === 'suspended' ||
        snap.subscriptionStatus === 'cancelled' ||
        snap.subscriptionStatus === 'expired' ||
        snap.complianceStatus === 'EXPIRED'
      ) {
        return false;
      }
      return Boolean(snap.featureMap?.[featureKey]);
    },
    [workspace]
  );

  const hasAdminPermission = useCallback(
    (perm: AdminPermissionKey) => {
      const user = workspace?.currentUser;
      if (!user) return false;
      // Privacy boundary: Root Platform Owner does NOT hold internal customer operational permissions.
      if (user.role === 'platform:platform_admin') return false;
      if (user.role === 'work:owner' || user.role === 'school:admin') {
        return true;
      }
      if (user.role === 'work:admin') {
        const perms = Array.isArray(user.adminPermissions)
          ? user.adminPermissions
          : DEFAULT_BUSINESS_ADMIN_PERMISSIONS;
        if (perms.includes(perm)) return true;
      }
      const eff = user.effectivePermissions ?? [];
      switch (perm) {
        case 'manage_users':
          return eff.some((p) => p === 'users:invite' || p === 'users:create' || p === 'users:edit' || p === 'users:suspend' || p === 'users:assign_roles');
        case 'manage_teams':
          return eff.includes('org:manage_teams') || eff.includes('users:manage_teams');
        case 'manage_rewards':
          return eff.some((p) => p === 'rewards:create' || p === 'rewards:edit' || p === 'rewards:delete' || p === 'rewards:manage_inventory' || p === 'rewards:manage_points');
        case 'manage_redemptions':
          return eff.includes('rewards:approve_redemptions');
        case 'manage_settings':
          return eff.includes('org:edit_settings');
        case 'view_analytics':
          return eff.includes('analytics:view_org') || eff.includes('analytics:view_team') || eff.includes('analytics:export_reports');
        case 'view_audit':
          return eff.includes('org:view_audit');
        case 'manage_tasks':
          return eff.includes('focus:manage_team_sessions');
      }
    },
    [workspace?.currentUser]
  );

  const hasGranularPermission = useCallback(
    (perm: GranularPermissionKey) => {
      const user = workspace?.currentUser;
      if (!user) return false;
      if (user.role === 'platform:platform_admin') return false;
      if (user.role === 'work:owner' || user.role === 'school:admin') {
        return true;
      }
      return Boolean(user.effectivePermissions?.includes(perm));
    },
    [workspace?.currentUser]
  );

  const value: FocusAppContextValue = {
    loading,
    busy,
    isAuthenticated: Boolean(authToken && workspace),
    publicBootstrap,
    workspace,
    subscriptionSummary: workspace?.subscriptionSummary ?? null,
    orgInvitations: workspace?.orgInvitations ?? [],
    orgAccessCodes: workspace?.orgAccessCodes ?? [],
    businessOnboardingInvites: platformControlOverview?.businessOnboardingInvites ?? [],
    platformControlOverview,
    stepUpVerifiedUntil,
    effectivePlanCatalog,
    hasEntitlement,
    hasAdminPermission,
    hasGranularPermission,
    selectedSuperAdminOrgId,
    effectiveAgeGroupTier,
    currencyOverride,
    effectiveCurrency,
    formatMoney,
    error,
    lastErrorCode,
    sessionExpiredNotice,
    dismissSessionExpiredNotice,
    sessionRememberMe,
    sessionExpiresAt,
    orgAccessBlocked,
    notice,
    sessionCelebration,
    latestInterruptionAlert,
    latestRedemptionReceipt,
    authModalOpen,
    authModalTab,
    pendingInviteToken,
    setPendingInviteToken,
    pendingBusinessInviteCode,
    setPendingBusinessInviteCode,
    pendingAccessCode,
    setPendingAccessCode,
    onboardingOpen,
    achievements,
    weeklyTrend,
    openAuthModal,
    closeAuthModal,
    openOnboarding,
    closeOnboarding,
    requestedAdminTab,
    setRequestedAdminTab,
    preselectedTaskForFocus,
    setPreselectedTaskForFocus,
    clearMessages,
    dismissSessionCelebration,
    dismissInterruptionAlert,
    dismissRedemptionReceipt,
    setCurrencyOverride,
    selectSuperAdminOrg,
    signIn,
    beginMfaSetup,
    confirmMfaSetup,
    disableMfa,
    requestEmailVerification,
    verifyEmailToken,
    bootstrapInitialAdmin,
    acceptInvitation,
    registerAccount,
    registerBusinessOwner,
    startFreeTrial,
    registerWithBusinessInvite,
    registerWithOrgAccessCode,
    switchRole,
    signOut,
    signOutAllDevices,
    updatePreferences,
    markNotificationRead,
    startFocus,
    pauseFocus,
    resumeFocus,
    syncActiveFocus,
    recordFocusInterruption,
    reconcileFocusInterruptionReturn,
    logFocusBreak,
    completeFocus,
    abandonFocus,
    redeemReward,
    customerLoyaltyCheckin,
    adjustMemberPoints,
    createStructure,
    updateStructure,
    deleteStructure,
    createChallenge,
    fetchAdvancedAnalytics,
    createTask,
    updateTask,
    approveTask,
    deleteTask,
    createGoal,
    updateGoal,
    deleteGoal,
    createStoreItem,
    updateStoreItem,
    setBenefitOwnerApproval,
    createRewardCategory,
    updateRewardCategory,
    deleteRewardCategory,
    fetchBenefitsAnalytics,
    replaceStoreItem,
    bulkUpdateStoreItems,
    deleteStoreItem,
    resolveRedemption,
    adminCreateUser,
    adminReinviteUser,
    revokeOrgInvitation,
    adminUpdateUser,
    adminDeleteUser,
    updateUserRoleTransition,
    updateUserCustomPermissions,
    createOrgAccessCode,
    revokeOrgAccessCode,
    regenerateOrgAccessCode,
    adminUpdateOrganization,
    downloadReportExport,
    fetchSubscriptionDashboard,
    createBusinessSubscription,
    runSubscriptionExpirationChecks,
    performSubscriptionAction,
    renewBusinessSubscription,
    deleteBusinessSubscription,
    verifyPlatformStepUp,
    loadPlatformControlOverview,
    createSuperAdminInvite,
    updateSuperAdminAccount,
    revokeOrgAdminAccess,
    updatePlatformSettings,
    upsertPlatformPlan,
    fetchGlobalFinancials,
    createPlatformOrganization,
    updatePlatformOrganizationCommercial,
    updatePlatformBusinessOwner,
    createBusinessOnboardingInvite,
    revokeBusinessOnboardingInvite,
    regenerateBusinessOnboardingInvite,
    fetchBusinessSubscription,
    updateBusinessSubscription,
    performBusinessSubscriptionAction,
    renewBusinessSubscriptionSelfService,
    purchaseAdditionalSeats,
    cancelScheduledPlanChange,
    fetchAdminAuditLogs,
    fetchEnterpriseGovernance,
    upsertEnterpriseSla,
    upsertDepartmentBudget,
    upsertApprovalWorkflow,
    fetchPlatformEntitlementAudit,
    grantTemporaryEntitlement,
    revokeTemporaryEntitlement,
    lastGpsDisconnectCode,
    dismissGpsDisconnectCode,
    upsertSchoolTimetable,
    copySchoolTimetable,
    assignStudentToClass,
    updateSchoolGeofence,
    verifyStudentGps,
    heartbeatSessionGps,
    teacherStartLesson,
    teacherVerifyAttendance,
    teacherStopLesson,
    teacherReportSuspiciousActivity,
    fetchSchoolMonitoring,
  };

  return <FocusAppContext.Provider value={value}>{children}</FocusAppContext.Provider>;
}

export function useFocusApp(): FocusAppContextValue {
  const ctx = useContext(FocusAppContext);
  if (!ctx) {
    throw new Error('useFocusApp must be used within a FocusAppProvider');
  }
  return ctx;
}
