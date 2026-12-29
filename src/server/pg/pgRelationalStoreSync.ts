import {
  ApiHttpError,
  FocusBackendService,
  OFFICIAL_ROOT_PLATFORM_OWNER_EMAIL,
  OFFICIAL_ROOT_PLATFORM_OWNER_IDENTIFICATION_CODE,
  OFFICIAL_ROOT_PLATFORM_OWNER_NAME,
} from '../focusBackend.ts';
import type { EmailDeliveryResult, TransactionalEmailType } from '../emailService.ts';
import type { PersistentStateStore } from '../persistentStore.ts';
import type {
  ApprovalWorkflowConfigRecord,
  AuditLogRecord,
  BonusBudgetAllocationRecord,
  BonusBudgetRecord,
  BonusCycleRecord,
  BonusDistributionRecord,
  BonusRecommendationRecord,
  BonusSettingsRecord,
  BusinessRoiAssumptionsRecord,
  ChallengeRecord,
  ClassTimetableRecord,
  CoinLedgerRecord,
  CompetitiveGoalAssignmentRecord,
  CompetitiveGoalPausePeriodRecord,
  CompetitiveGoalRecord,
  CompetitiveGoalRewardAwardRecord,
  CompetitiveGoalSubmissionRecord,
  DepartmentBudgetAllocationRecord,
  EnterpriseSlaConfigRecord,
  EntitlementViolationRecord,
  FocusDatabaseSchema,
  FocusEventRecord,
  FocusSessionRecord,
  GoalRecord,
  InvitationRecord,
  LiveLessonSessionRecord,
  NotificationPreferenceRecord,
  NotificationRecord,
  OrgAccessCodeRecord,
  PerformanceGoalRecord,
  PerformanceTargetRecord,
  PlatformSettingsRecord,
  RedemptionRecord,
  RewardCategoryRecord,
  RewardStoreItemRecord,
  SchoolGpsEventRecord,
  SmartNotificationRecord,
  StructureUnitRecord,
  TaskRecord,
  UserAccountRecord,
} from '../types.ts';
import type { DbSessionContext, PgClientLike } from './pgContext.ts';
import {
  rowToApprovalWorkflow,
  rowToAuditLog,
  rowToBonusApproval,
  rowToBonusAuditEvent,
  rowToBonusBudget,
  rowToBonusBudgetAllocation,
  rowToBonusCycle,
  rowToBonusDistribution,
  rowToBonusGoal,
  rowToBonusGoalRevision,
  rowToBonusMeasurement,
  rowToBonusRecommendation,
  rowToBonusSettings,
  rowToBusinessOnboardingInvite,
  rowToBusinessRoiAssumptions,
  rowToChallenge,
  rowToCompetitiveGoal,
  rowToCompetitiveGoalAssignment,
  rowToCompetitiveGoalPausePeriod,
  rowToCompetitiveGoalRewardAward,
  rowToCompetitiveGoalSubmission,
  rowToDepartmentBudget,
  rowToEnterpriseSla,
  rowToEntitlementViolation,
  rowToFocusEvent,
  rowToFocusSession,
  rowToGoal,
  rowToInvitation,
  rowToLedgerEntry,
  rowToLiveLesson,
  rowToNotification,
  rowToNotificationPreference,
  rowToOrgAccessCode,
  rowToOrganization,
  rowToPerformanceTarget,
  normalizeLegacyPlatformName,
  rowToPlatformPlan,
  rowToPlatformSettings,
  rowToRedemption,
  rowToRewardCategory,
  rowToSchoolGpsEvent,
  rowToSeatPurchase,
  rowToSmartNotification,
  rowToStoreItem,
  rowToStructure,
  rowToSubscription,
  rowToSubscriptionContract,
  rowToSubscriptionHistory,
  rowToSubscriptionPayment,
  rowToTask,
  rowToTemporaryGrant,
  rowToTimetable,
  rowToUser,
  toIso,
  toNum,
} from './pgMappers.ts';

export type EmailDispatcherFn = (params: {
  to: string;
  type: TransactionalEmailType;
  variables: Record<string, string>;
}) => Promise<EmailDeliveryResult>;

export function createEphemeralRelationalStore(
  initialState: FocusDatabaseSchema
): PersistentStateStore<FocusDatabaseSchema> {
  let state = initialState;
  let revision = 1;

  return {
    read: () => state,
    update: <TResult>(mutator: (draft: FocusDatabaseSchema) => TResult): TResult => {
      const result = mutator(state);
      revision += 1;
      return result;
    },
    transact: async <TResult>(
      mutator: (draft: FocusDatabaseSchema) => TResult | Promise<TResult>
    ): Promise<TResult> => {
      const result = await mutator(state);
      revision += 1;
      return result;
    },
    getRevision: () => revision,
    getFilePath: () => 'postgresql://relational-ephemeral',
    createBackup: () => {
      throw new ApiHttpError(
        400,
        'RELATIONAL_LOCAL_BACKUP_UNSUPPORTED',
        'Local JSON snapshot backups are disabled in stateless Stage 2B.9 relational mode; use Cloud SQL backups.'
      );
    },
    verifyBackup: () => ({
      valid: false,
      error: 'Local JSON snapshot verification is disabled in relational mode.',
    }),
    listBackups: () => [],
  };
}

export function policyRowToPlatformSettings(row?: Record<string, unknown>): PlatformSettingsRecord {
  if (!row) {
    return rowToPlatformSettings({});
  }
  return {
    schemaVersion: 3,
    rootSuperAdminUserId:
      typeof row.root_super_admin_user_id === 'string' ? row.root_super_admin_user_id : undefined,
    officialRootOwnerEmail:
      typeof row.official_root_owner_email === 'string'
        ? row.official_root_owner_email
        : OFFICIAL_ROOT_PLATFORM_OWNER_EMAIL,
    officialRootOwnerName:
      typeof row.official_root_owner_name === 'string'
        ? row.official_root_owner_name
        : OFFICIAL_ROOT_PLATFORM_OWNER_NAME,
    officialRootOwnerIdentificationCode:
      typeof row.official_root_owner_identification_code === 'string'
        ? row.official_root_owner_identification_code
        : OFFICIAL_ROOT_PLATFORM_OWNER_IDENTIFICATION_CODE,
    platformName: normalizeLegacyPlatformName(row.platform_name),
    supportEmail:
      typeof row.support_email === 'string' ? row.support_email : 'support@focusrewards.com',
    allowAdditionalSuperAdmins: row.allow_additional_super_admins !== false,
    requireStepUpForSensitiveActions: row.require_step_up_for_sensitive_actions !== false,
    defaultSeatLimit: toNum(row.default_seat_limit, 100),
    sessionTtlDays: toNum(row.session_ttl_days, 7),
    trialEnabled: row.trial_enabled !== false,
    defaultTrialDays: toNum(row.default_trial_days, 14),
    trialDefaultPlanTier:
      (row.trial_default_plan_tier as PlatformSettingsRecord['trialDefaultPlanTier']) || 'growth',
    trialSeatLimit: toNum(row.trial_seat_limit, 25),
    allowManagerToAdminPromotion: row.allow_manager_to_admin_promotion !== false,
    defaultLanguage: (row.default_language as 'en' | 'he' | 'ka') || 'en',
    globalNotificationBanner:
      typeof row.global_notification_banner === 'string'
        ? row.global_notification_banner
        : undefined,
    allowSelfServeSignup: row.allow_self_serve_signup !== false,
    requireEmailVerification: Boolean(row.require_email_verification),
    mfaPolicy: (row.mfa_policy as PlatformSettingsRecord['mfaPolicy']) || 'required_for_admins',
    dataRetentionDays: toNum(row.data_retention_days, 365),
    featureControls:
      row.feature_controls && typeof row.feature_controls === 'object'
        ? (row.feature_controls as PlatformSettingsRecord['featureControls'])
        : {},
  };
}

export const AUTHENTICATED_AUDIT_ACTIONS = new Set<string>([
  'POINTS_AWARD',
  'POINTS_DEDUCT',
  'STRUCTURE_CREATE',
  'STRUCTURE_UPDATE',
  'STRUCTURE_DELETE',
  'CHALLENGE_CREATE',
  'STORE_ITEM_CREATE',
  'STORE_ITEM_UPDATE',
  'STORE_ITEM_REPLACE',
  'STORE_ITEM_ARCHIVE',
  'STORE_ITEM_DELETE',
  'BENEFIT_OWNER_APPROVED',
  'BENEFIT_OWNER_APPROVAL_REVOKED',
  'REWARD_CATEGORY_CREATE',
  'REWARD_CATEGORY_UPDATE',
  'REWARD_CATEGORY_DEACTIVATE',
  'REWARD_CATEGORY_DELETE',
  'REDEMPTION_APPROVED',
  'REDEMPTION_READY',
  'REDEMPTION_FULFILLED',
  'REDEMPTION_REJECTED',
  'REDEMPTION_CANCELLED',
  'ADMIN_USER_INVITE',
  'ADMIN_USER_REINVITE',
  'ADMIN_USER_UPDATE',
  'ADMIN_PERMISSIONS_UPDATE',
  'ADMIN_USER_DELETE',
  'ADMIN_USER_ROLE_TRANSITION',
  'ADMIN_CUSTOM_PERMISSIONS_UPDATED',
  'INVITATION_REVOKED',
  'ORG_CONFIG_UPDATE',
  'TASK_CREATE',
  'TASK_APPROVED',
  'TASK_RETURNED',
  'TASK_DELETE',
  'GOAL_CREATE',
  'ORG_ACCESS_CODE_CREATED',
  'ORG_ACCESS_CODE_REVOKED',
  'ORG_ACCESS_CODE_REGENERATED',
  'TIMETABLE_UPDATED',
  'TIMETABLE_CREATED',
  'TIMETABLE_COPIED',
  'STUDENT_CLASS_ASSIGNED',
  'GEOFENCE_UPDATED',
  'LIVE_LESSON_STARTED',
  'ATTENDANCE_VERIFIED',
  'LIVE_LESSON_STOPPED',
  'TEACHER_SUSPICIOUS_REPORT',
  'BUSINESS_CHECKOUT_INITIATED',
  'BUSINESS_SUBSCRIPTION_SCHEDULED_CHANGE',
  'BUSINESS_SUBSCRIPTION_SCHEDULED_CHANGE_CANCELLED',
  'BUSINESS_SUBSCRIPTION_SEATS_PURCHASED',
  'ENTERPRISE_APPROVAL_WORKFLOW_UPDATED',
  'ENTERPRISE_DEPT_BUDGET_UPDATED',
  'ENTERPRISE_SLA_UPDATED',
  'CUSTOMER_LOYALTY_CHECKIN',
  'SECURITY_BILLING_OWNER_ONLY',
  'SECURITY_CANNOT_DELETE_USER',
  'SECURITY_CLASSROOM_SCOPE_DENIED',
  'SECURITY_CROSS_DOMAIN_DENIED',
  'SECURITY_CROSS_DOMAIN_ROLE',
  'SECURITY_CROSS_ORG_DENIED',
  'SECURITY_FORBIDDEN',
  'SECURITY_GLOBAL_FINANCIALS_RESTRICTED',
  'SECURITY_MANAGER_TO_ADMIN_DISABLED',
  'SECURITY_OWNER_APPROVAL_REQUIRED',
  'SECURITY_PAYMENT_STATUS_CLIENT_FORBIDDEN',
  'SECURITY_PERMISSION_DENIED',
  'SECURITY_PLATFORM_ADMIN_REQUIRED',
  'SECURITY_PLATFORM_PRIVACY_BOUNDARY_DENIED',
  'SECURITY_PLATFORM_PRIVACY_DENIED',
  'SECURITY_PRIVILEGE_ESCALATION_DENIED',
  'SECURITY_ROOT_SUPER_ADMIN_ONLY',
  'SECURITY_ROOT_SUPER_ADMIN_PROTECTED',
  'SECURITY_SELF_PERMISSION_EDIT_DENIED',
  'SECURITY_SELF_ROLE_CHANGE_DENIED',
  'SECURITY_SUBSCRIPTION_OWNER_REQUIRED',
  'SECURITY_TASK_ACCESS_DENIED',
  'AUTH_LOGOUT_ALL_SESSIONS',
  'AUTH_MFA_SETUP_INITIATED',
  'AUTH_MFA_ENABLED',
  'AUTH_MFA_DISABLED',
  'AUTH_PASSWORD_CHANGED',
  // Migration 017: Competitive Goals
  'COMPETITIVE_GOAL_CREATED',
  'COMPETITIVE_GOAL_STARTED',
  'COMPETITIVE_GOAL_SUBMITTED',
  'COMPETITIVE_GOAL_REVIEWED',
  'COMPETITIVE_GOAL_REWARD_ISSUED',
  // Migration 018: ROI, Smart Notifications & Forecast
  'ROI_ASSUMPTIONS_UPDATED',
  'ROI_REPORT_EXPORTED',
  'SMART_NOTIFICATION_DISPATCHED',
  'NOTIFICATION_PREFERENCES_UPDATED',
  'FORECAST_TARGET_UPDATED',
]);

export function emptyFocusDb(platformSettings: PlatformSettingsRecord): FocusDatabaseSchema {
  return {
    users: [],
    organizations: [],
    structures: [],
    focusSessions: [],
    focusEvents: [],
    storeItems: [],
    rewardCategories: [],
    redemptions: [],
    ledger: [],
    tasks: [],
    goals: [],
    challenges: [],
    notifications: [],
    invitations: [],
    orgAccessCodes: [],
    businessOnboardingInvites: [],
    passwordResets: [],
    emailVerifications: [],
    sessions: [],
    subscriptions: [],
    subscriptionPayments: [],
    subscriptionContracts: [],
    subscriptionHistory: [],
    platformSettings,
    platformPlans: [],
    departmentBudgets: [],
    enterpriseSlaConfigs: [],
    approvalWorkflowConfigs: [],
    temporaryEntitlementGrants: [],
    additionalSeatPurchases: [],
    entitlementViolations: [],
    processedWebhookEvents: [],
    timetables: [],
    liveLessonSessions: [],
    schoolGpsEvents: [],
    auditLogs: [],
    bonusSettings: [],
    bonusBudgets: [],
    bonusBudgetAllocations: [],
    bonusGoals: [],
    bonusGoalRevisions: [],
    bonusGoalMeasurements: [],
    bonusCycles: [],
    bonusRecommendations: [],
    bonusApprovals: [],
    bonusDistributions: [],
    bonusAuditEvents: [],
    competitiveGoals: [],
    competitiveGoalAssignments: [],
    competitiveGoalPausePeriods: [],
    competitiveGoalSubmissions: [],
    competitiveGoalRewardAwards: [],
    businessRoiAssumptions: [],
    notificationPreferences: [],
    smartNotifications: [],
    performanceTargets: [],
  };
}

export async function hydrateTenantDb(
  client: PgClientLike,
  organizationId: string,
  options: {
    sessionCtx?: DbSessionContext;
    includeAuditLogs?: boolean;
    includeBonus?: boolean;
    auditLimit?: number;
  } = {}
): Promise<FocusDatabaseSchema> {
  const [policyRes, plansRes, orgsRes, usersRes] = await Promise.all([
    client.query('SELECT * FROM public.auth_get_runtime_policy()'),
    client.query('SELECT * FROM public.platform_plans ORDER BY monthly_price_usd ASC'),
    client.query('SELECT * FROM public.organizations WHERE id = $1 AND archived_at IS NULL', [
      organizationId,
    ]),
    client.query(
      'SELECT * FROM public.users WHERE organization_id = $1 AND archived_at IS NULL ORDER BY created_at ASC',
      [organizationId]
    ),
  ]);

  const db = emptyFocusDb(policyRowToPlatformSettings(policyRes.rows[0]));
  db.platformPlans = plansRes.rows.map(rowToPlatformPlan);
  db.organizations = orgsRes.rows.map(rowToOrganization);
  db.users = usersRes.rows.map(rowToUser);

  if (options.sessionCtx) {
    db.sessions = [
      {
        id: options.sessionCtx.sessionHash,
        userId: options.sessionCtx.userId,
        organizationId: options.sessionCtx.organizationId,
        domain: options.sessionCtx.domain,
        role: options.sessionCtx.role,
        rememberMe: false,
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
        stepUpVerifiedUntil: options.sessionCtx.stepUpVerifiedUntil,
      },
    ];
  }

  const [
    structsRes,
    sessRes,
    eventsRes,
    rewardsRes,
    catsRes,
    redemptionsRes,
    ledgerRes,
    tasksRes,
    goalsRes,
    challengesRes,
    notifsRes,
    invitesRes,
    accessCodesRes,
    deptBudgetsRes,
    slaRes,
    wfRes,
    timetablesRes,
    lessonsRes,
    gpsRes,
    subsRes,
    contractsRes,
    paymentsRes,
    historyRes,
    grantsRes,
    violationsRes,
    seatPurchasesRes,
  ] = await Promise.all([
    client.query('SELECT * FROM public.structures WHERE organization_id = $1 ORDER BY created_at ASC', [
      organizationId,
    ]),
    client.query(
      'SELECT * FROM public.focus_sessions WHERE organization_id = $1 ORDER BY started_at DESC LIMIT 1500',
      [organizationId]
    ),
    client.query(
      'SELECT * FROM public.focus_events WHERE organization_id = $1 ORDER BY occurred_at DESC LIMIT 1500',
      [organizationId]
    ),
    client.query('SELECT * FROM public.rewards WHERE organization_id = $1 ORDER BY created_at ASC', [
      organizationId,
    ]),
    client.query(
      'SELECT * FROM public.reward_categories WHERE organization_id = $1 ORDER BY sort_order ASC, created_at ASC',
      [organizationId]
    ),
    client.query(
      'SELECT * FROM public.redemptions WHERE organization_id = $1 ORDER BY created_at DESC LIMIT 1000',
      [organizationId]
    ),
    client.query(
      'SELECT * FROM public.coin_transactions WHERE organization_id = $1 ORDER BY created_at DESC LIMIT 1500',
      [organizationId]
    ),
    client.query('SELECT * FROM public.tasks WHERE organization_id = $1 ORDER BY created_at DESC', [
      organizationId,
    ]),
    client.query('SELECT * FROM public.goals WHERE organization_id = $1 ORDER BY created_at DESC', [
      organizationId,
    ]),
    client.query(
      'SELECT * FROM public.challenges WHERE organization_id = $1 ORDER BY created_at DESC',
      [organizationId]
    ),
    client.query(
      'SELECT * FROM public.notifications WHERE organization_id = $1 ORDER BY created_at DESC LIMIT 500',
      [organizationId]
    ),
    client.query(
      'SELECT * FROM public.invitations WHERE organization_id = $1 ORDER BY created_at DESC',
      [organizationId]
    ),
    client.query(
      'SELECT * FROM public.org_access_codes WHERE organization_id = $1 ORDER BY created_at DESC',
      [organizationId]
    ),
    client.query(
      'SELECT * FROM public.department_budget_allocations WHERE organization_id = $1 ORDER BY updated_at DESC',
      [organizationId]
    ),
    client.query('SELECT * FROM public.enterprise_sla_configs WHERE organization_id = $1', [
      organizationId,
    ]),
    client.query('SELECT * FROM public.approval_workflow_configs WHERE organization_id = $1', [
      organizationId,
    ]),
    client.query(
      'SELECT * FROM public.class_timetables WHERE organization_id = $1 ORDER BY created_at ASC',
      [organizationId]
    ),
    client.query(
      'SELECT * FROM public.live_lesson_sessions WHERE organization_id = $1 ORDER BY started_at DESC LIMIT 500',
      [organizationId]
    ),
    client.query(
      'SELECT * FROM public.school_gps_events WHERE organization_id = $1 ORDER BY occurred_at DESC LIMIT 500',
      [organizationId]
    ),
    client.query('SELECT * FROM public.subscriptions WHERE organization_id = $1', [organizationId]),
    client.query(
      'SELECT * FROM public.subscription_contracts WHERE organization_id = $1 ORDER BY version DESC',
      [organizationId]
    ),
    client.query(
      'SELECT * FROM public.subscription_payments WHERE organization_id = $1 ORDER BY created_at DESC',
      [organizationId]
    ),
    client.query(
      'SELECT * FROM public.subscription_history WHERE organization_id = $1 ORDER BY created_at DESC LIMIT 300',
      [organizationId]
    ),
    client.query(
      'SELECT * FROM public.temporary_entitlement_grants WHERE organization_id = $1 ORDER BY created_at DESC',
      [organizationId]
    ),
    client.query(
      'SELECT * FROM public.entitlement_violations WHERE organization_id = $1 ORDER BY created_at DESC LIMIT 200',
      [organizationId]
    ),
    client.query(
      'SELECT * FROM public.additional_seat_purchases WHERE organization_id = $1 ORDER BY created_at DESC',
      [organizationId]
    ),
  ]);

  db.structures = structsRes.rows.map(rowToStructure);
  db.focusSessions = sessRes.rows.map(rowToFocusSession);
  db.focusEvents = eventsRes.rows.map(rowToFocusEvent);
  db.storeItems = rewardsRes.rows.map(rowToStoreItem);
  db.rewardCategories = catsRes.rows.map(rowToRewardCategory);
  db.redemptions = redemptionsRes.rows.map(rowToRedemption);
  db.ledger = ledgerRes.rows.map(rowToLedgerEntry);
  db.tasks = tasksRes.rows.map(rowToTask);
  db.goals = goalsRes.rows.map(rowToGoal);
  db.challenges = challengesRes.rows.map(rowToChallenge);
  db.notifications = notifsRes.rows.map(rowToNotification);
  db.invitations = invitesRes.rows.map(rowToInvitation);
  db.orgAccessCodes = accessCodesRes.rows.map(rowToOrgAccessCode);
  db.departmentBudgets = deptBudgetsRes.rows.map(rowToDepartmentBudget);
  db.enterpriseSlaConfigs = slaRes.rows.map(rowToEnterpriseSla);
  db.approvalWorkflowConfigs = wfRes.rows.map(rowToApprovalWorkflow);
  db.timetables = timetablesRes.rows.map(rowToTimetable);
  db.liveLessonSessions = lessonsRes.rows.map(rowToLiveLesson);
  db.schoolGpsEvents = gpsRes.rows.map(rowToSchoolGpsEvent);
  db.subscriptions = subsRes.rows.map(rowToSubscription);
  db.subscriptionContracts = contractsRes.rows.map(rowToSubscriptionContract);
  db.subscriptionPayments = paymentsRes.rows.map(rowToSubscriptionPayment);
  db.subscriptionHistory = historyRes.rows.map(rowToSubscriptionHistory);
  db.temporaryEntitlementGrants = grantsRes.rows.map(rowToTemporaryGrant);
  db.entitlementViolations = violationsRes.rows.map(rowToEntitlementViolation);
  db.additionalSeatPurchases = seatPurchasesRes.rows.map(rowToSeatPurchase);

  // Migrations 017 & 018 relational hydration
  const [
    compGoalsRes,
    compAssignsRes,
    compPausesRes,
    compSubsRes,
    compAwardsRes,
    roiAssumpRes,
    notifPrefsRes,
    smartNotifsRes,
    perfTargetsRes,
  ] = await Promise.all([
    client.query(
      'SELECT * FROM public.competitive_goals WHERE organization_id = $1 ORDER BY created_at DESC',
      [organizationId]
    ),
    client.query(
      'SELECT * FROM public.competitive_goal_assignments WHERE organization_id = $1 ORDER BY created_at ASC',
      [organizationId]
    ),
    client.query(
      'SELECT * FROM public.competitive_goal_pause_periods WHERE organization_id = $1 ORDER BY paused_at ASC',
      [organizationId]
    ),
    client.query(
      'SELECT * FROM public.competitive_goal_submissions WHERE organization_id = $1 ORDER BY submitted_at ASC',
      [organizationId]
    ),
    client.query(
      'SELECT * FROM public.competitive_goal_reward_awards WHERE organization_id = $1 ORDER BY awarded_at ASC',
      [organizationId]
    ),
    client.query('SELECT * FROM public.business_roi_assumptions WHERE organization_id = $1', [
      organizationId,
    ]),
    client.query('SELECT * FROM public.notification_preferences WHERE organization_id = $1', [
      organizationId,
    ]),
    client.query(
      'SELECT * FROM public.smart_notifications WHERE organization_id = $1 ORDER BY created_at DESC LIMIT 1000',
      [organizationId]
    ),
    client.query(
      'SELECT * FROM public.performance_targets WHERE organization_id = $1 ORDER BY period_key DESC',
      [organizationId]
    ),
  ]);

  db.competitiveGoals = compGoalsRes.rows.map(rowToCompetitiveGoal);
  db.competitiveGoalAssignments = compAssignsRes.rows.map(rowToCompetitiveGoalAssignment);
  db.competitiveGoalPausePeriods = compPausesRes.rows.map(rowToCompetitiveGoalPausePeriod);
  db.competitiveGoalSubmissions = compSubsRes.rows.map(rowToCompetitiveGoalSubmission);
  db.competitiveGoalRewardAwards = compAwardsRes.rows.map(rowToCompetitiveGoalRewardAward);
  db.businessRoiAssumptions = roiAssumpRes.rows.map(rowToBusinessRoiAssumptions);
  db.notificationPreferences = notifPrefsRes.rows.map(rowToNotificationPreference);
  db.smartNotifications = smartNotifsRes.rows.map(rowToSmartNotification);
  db.performanceTargets = perfTargetsRes.rows.map(rowToPerformanceTarget);

  if (options.includeAuditLogs) {
    const limit = Math.max(10, Math.min(1000, options.auditLimit ?? 300));
    const auditsRes = await client.query(
      'SELECT * FROM public.audit_logs WHERE organization_id = $1 ORDER BY sequence_no DESC LIMIT $2',
      [organizationId, limit]
    );
    db.auditLogs = auditsRes.rows.map(rowToAuditLog);
  }

  if (options.includeBonus) {
    const [
      bSetRes,
      bBudRes,
      bAllocRes,
      bGoalRes,
      bRevRes,
      bMeasRes,
      bCycRes,
      bRecRes,
      bAppRes,
      bDistRes,
      bAuditRes,
    ] = await Promise.all([
      client.query('SELECT * FROM public.bonus_settings WHERE organization_id = $1', [
        organizationId,
      ]),
      client.query(
        'SELECT * FROM public.bonus_budgets WHERE organization_id = $1 ORDER BY period_month DESC',
        [organizationId]
      ),
      client.query(
        'SELECT * FROM public.bonus_budget_allocations WHERE organization_id = $1',
        [organizationId]
      ),
      client.query(
        'SELECT * FROM public.performance_goals WHERE organization_id = $1 ORDER BY created_at DESC',
        [organizationId]
      ),
      client.query(
        'SELECT * FROM public.goal_revisions WHERE organization_id = $1 ORDER BY created_at DESC',
        [organizationId]
      ),
      client.query(
        'SELECT * FROM public.goal_measurements WHERE organization_id = $1 ORDER BY submitted_at DESC',
        [organizationId]
      ),
      client.query(
        'SELECT * FROM public.bonus_cycles WHERE organization_id = $1 ORDER BY created_at DESC',
        [organizationId]
      ),
      client.query(
        'SELECT * FROM public.bonus_recommendations WHERE organization_id = $1 ORDER BY created_at DESC',
        [organizationId]
      ),
      client.query(
        'SELECT * FROM public.bonus_approvals WHERE organization_id = $1 ORDER BY created_at DESC',
        [organizationId]
      ),
      client.query(
        'SELECT * FROM public.bonus_distributions WHERE organization_id = $1 ORDER BY issued_at DESC',
        [organizationId]
      ),
      client.query(
        'SELECT * FROM public.bonus_audit_events WHERE organization_id = $1 ORDER BY sequence ASC',
        [organizationId]
      ),
    ]);
    db.bonusSettings = bSetRes.rows.map(rowToBonusSettings);
    db.bonusBudgets = bBudRes.rows.map(rowToBonusBudget);
    db.bonusBudgetAllocations = bAllocRes.rows.map(rowToBonusBudgetAllocation);
    db.bonusGoals = bGoalRes.rows.map(rowToBonusGoal);
    db.bonusGoalRevisions = bRevRes.rows.map(rowToBonusGoalRevision);
    db.bonusGoalMeasurements = bMeasRes.rows.map(rowToBonusMeasurement);
    db.bonusCycles = bCycRes.rows.map(rowToBonusCycle);
    db.bonusRecommendations = bRecRes.rows.map(rowToBonusRecommendation);
    db.bonusApprovals = bAppRes.rows.map(rowToBonusApproval);
    db.bonusDistributions = bDistRes.rows.map(rowToBonusDistribution);
    db.bonusAuditEvents = bAuditRes.rows.map(rowToBonusAuditEvent);
  }

  return db;
}

export async function hydratePlatformOwnerDb(
  client: PgClientLike,
  sessionCtx: DbSessionContext,
  options: { includeAuditLogs?: boolean; includeViolations?: boolean } = {}
): Promise<FocusDatabaseSchema> {
  const [
    policyRes,
    plansRes,
    orgsRes,
    usersRes,
    subsRes,
    contractsRes,
    paymentsRes,
    historyRes,
    grantsRes,
    seatPurchasesRes,
    invitesRes,
  ] = await Promise.all([
    client.query('SELECT * FROM public.auth_get_runtime_policy()'),
    client.query('SELECT * FROM public.platform_plans ORDER BY monthly_price_usd ASC'),
    client.query('SELECT * FROM public.organizations WHERE archived_at IS NULL ORDER BY created_at ASC'),
    client.query(
      `SELECT * FROM public.users
       WHERE role IN ('platform:platform_admin', 'work:owner') AND archived_at IS NULL
       ORDER BY created_at ASC`
    ),
    client.query('SELECT * FROM public.subscriptions ORDER BY created_at ASC'),
    client.query('SELECT * FROM public.subscription_contracts ORDER BY created_at DESC'),
    client.query('SELECT * FROM public.subscription_payments ORDER BY created_at DESC'),
    client.query('SELECT * FROM public.subscription_history ORDER BY created_at DESC LIMIT 500'),
    client.query('SELECT * FROM public.temporary_entitlement_grants ORDER BY created_at DESC'),
    client.query('SELECT * FROM public.additional_seat_purchases ORDER BY created_at DESC'),
    client.query('SELECT * FROM public.business_onboarding_invites ORDER BY created_at DESC'),
  ]);

  const db = emptyFocusDb(policyRowToPlatformSettings(policyRes.rows[0]));
  db.platformPlans = plansRes.rows.map(rowToPlatformPlan);
  db.organizations = orgsRes.rows.map(rowToOrganization);
  db.users = usersRes.rows.map(rowToUser);
  db.subscriptions = subsRes.rows.map(rowToSubscription);
  db.subscriptionContracts = contractsRes.rows.map(rowToSubscriptionContract);
  db.subscriptionPayments = paymentsRes.rows.map(rowToSubscriptionPayment);
  db.subscriptionHistory = historyRes.rows.map(rowToSubscriptionHistory);
  db.temporaryEntitlementGrants = grantsRes.rows.map(rowToTemporaryGrant);
  db.additionalSeatPurchases = seatPurchasesRes.rows.map(rowToSeatPurchase);
  db.businessOnboardingInvites = invitesRes.rows.map(rowToBusinessOnboardingInvite);
  db.sessions = [
    {
      id: sessionCtx.sessionHash,
      userId: sessionCtx.userId,
      organizationId: sessionCtx.organizationId,
      domain: sessionCtx.domain,
      role: sessionCtx.role,
      rememberMe: false,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      stepUpVerifiedUntil: sessionCtx.stepUpVerifiedUntil,
    },
  ];

  if (options.includeAuditLogs) {
    const auditsRes = await client.query(
      'SELECT * FROM public.platform_list_audit_logs($1, $2, $3)',
      [300, 0, false]
    );
    db.auditLogs = auditsRes.rows.map((r) =>
      rowToAuditLog({
        id: r.id,
        organization_id: r.organization_id,
        domain: r.domain,
        actor_id: r.actor_id,
        actor_email: r.actor_email,
        actor_role: r.actor_role,
        action: r.action,
        resource_type: r.resource_type,
        target_id: r.target_id,
        summary: r.summary,
        security_context: r.security_context,
        sequence_no: r.sequence_no,
        prev_hash: r.prev_hash,
        entry_hash: r.entry_hash,
        created_at: r.created_at,
      })
    );
  }

  if (options.includeViolations) {
    const violRes = await client.query(
      'SELECT * FROM public.platform_list_entitlement_violations($1, $2, $3)',
      [200, 0, null]
    );
    db.entitlementViolations = violRes.rows.map(rowToEntitlementViolation);
  }

  return db;
}

function stableJson(value: unknown): string {
  return JSON.stringify(value) ?? '';
}

function diffById<T extends { id: string }>(
  beforeList: T[],
  afterList: T[]
): { upserts: T[]; deletedIds: string[] } {
  const beforeMap = new Map(beforeList.map((item) => [item.id, stableJson(item)]));
  const afterMap = new Map(afterList.map((item) => [item.id, item]));
  const upserts: T[] = [];
  for (const item of afterList) {
    const prevJson = beforeMap.get(item.id);
    if (prevJson === undefined || prevJson !== stableJson(item)) {
      upserts.push(item);
    }
  }
  const deletedIds: string[] = [];
  for (const item of beforeList) {
    if (!afterMap.has(item.id)) {
      deletedIds.push(item.id);
    }
  }
  return { upserts, deletedIds };
}

async function upsertUserRow(client: PgClientLike, u: UserAccountRecord): Promise<void> {
  await client.query(
    `INSERT INTO public.users (
      id, organization_id, email, display_name, role, domain, status,
      password_hash, must_set_password, is_root_super_admin, identification_code,
      email_verified, email_verified_at, mfa_enabled, mfa_secret_encrypted,
      mfa_pending_secret_encrypted, mfa_backup_code_hashes, mfa_last_used_step, mfa_enrolled_at,
      focus_coins, lifetime_coins, streak_days, structure_id, structure_ids,
      admin_permissions, custom_permissions, preferences, phone_number,
      invited_by_id, invited_at, last_login_at,
      today_focused_minutes, weekly_focused_minutes, monthly_focused_minutes,
      xp_points, level, loyalty_tier, parental_consent_confirmed, last_gps_verification,
      created_at, updated_at
    ) VALUES (
      $1,$2,$3,$4,$5,$6,$7,
      $8,$9,$10,$11,
      $12,$13,$14,$15,
      $16,$17::jsonb,$18,$19,
      $20,$21,$22,$23,$24::jsonb,
      $25::jsonb,$26::jsonb,$27::jsonb,$28,
      $29,$30,$31,
      $32,$33,$34,
      $35,$36,$37,$38,$39::jsonb,
      $40,NOW()
    )
    ON CONFLICT (id) DO UPDATE SET
      email = EXCLUDED.email,
      display_name = EXCLUDED.display_name,
      role = EXCLUDED.role,
      status = EXCLUDED.status,
      password_hash = EXCLUDED.password_hash,
      must_set_password = EXCLUDED.must_set_password,
      email_verified = EXCLUDED.email_verified,
      email_verified_at = EXCLUDED.email_verified_at,
      mfa_enabled = EXCLUDED.mfa_enabled,
      mfa_secret_encrypted = EXCLUDED.mfa_secret_encrypted,
      mfa_pending_secret_encrypted = EXCLUDED.mfa_pending_secret_encrypted,
      mfa_backup_code_hashes = EXCLUDED.mfa_backup_code_hashes,
      mfa_last_used_step = EXCLUDED.mfa_last_used_step,
      mfa_enrolled_at = EXCLUDED.mfa_enrolled_at,
      focus_coins = EXCLUDED.focus_coins,
      lifetime_coins = EXCLUDED.lifetime_coins,
      streak_days = EXCLUDED.streak_days,
      structure_id = EXCLUDED.structure_id,
      structure_ids = EXCLUDED.structure_ids,
      admin_permissions = EXCLUDED.admin_permissions,
      custom_permissions = EXCLUDED.custom_permissions,
      preferences = EXCLUDED.preferences,
      phone_number = EXCLUDED.phone_number,
      invited_by_id = EXCLUDED.invited_by_id,
      invited_at = EXCLUDED.invited_at,
      last_login_at = EXCLUDED.last_login_at,
      today_focused_minutes = EXCLUDED.today_focused_minutes,
      weekly_focused_minutes = EXCLUDED.weekly_focused_minutes,
      monthly_focused_minutes = EXCLUDED.monthly_focused_minutes,
      xp_points = EXCLUDED.xp_points,
      level = EXCLUDED.level,
      loyalty_tier = EXCLUDED.loyalty_tier,
      parental_consent_confirmed = EXCLUDED.parental_consent_confirmed,
      last_gps_verification = EXCLUDED.last_gps_verification,
      updated_at = NOW()`,
    [
      u.id,
      u.organizationId,
      u.email.toLowerCase(),
      u.displayName,
      u.role,
      u.domain,
      u.status,
      u.passwordHash ?? '',
      Boolean(u.mustSetPassword),
      false, // RLS WITH CHECK prevents non-root tenant edits from claiming root flag
      null, // RLS WITH CHECK requires identification_code IS NULL for tenant edits
      Boolean(u.emailVerified),
      u.emailVerifiedAt ?? null,
      Boolean(u.mfaEnabled),
      u.mfaSecretEncrypted ?? null,
      u.mfaPendingSecretEncrypted ?? null,
      JSON.stringify(u.mfaBackupCodeHashes ?? []),
      u.mfaLastUsedStep ?? null,
      u.mfaEnrolledAt ?? null,
      Math.max(0, Math.round(u.coinsBalance ?? 0)),
      Math.max(0, Math.round(u.lifetimeCoinsEarned ?? 0)),
      Math.max(0, Math.round(u.streakDays ?? 0)),
      u.structureId ?? null,
      JSON.stringify(u.structureId ? [u.structureId] : []),
      u.adminPermissions ? JSON.stringify(u.adminPermissions) : null,
      u.customPermissions ? JSON.stringify(u.customPermissions) : null,
      JSON.stringify(u.preferences ?? {}),
      u.phoneNumber ?? null,
      null,
      u.invitedAt ?? null,
      null,
      Math.max(0, Math.round(u.todayFocusedMinutes ?? 0)),
      Math.max(0, Math.round(u.weeklyFocusedMinutes ?? 0)),
      Math.max(0, Math.round(u.monthlyFocusedMinutes ?? 0)),
      Math.max(0, Math.round(u.xpPoints ?? 0)),
      Math.max(1, Math.round(u.level ?? 1)),
      u.loyaltyTier ?? null,
      Boolean(u.parentalConsentConfirmed),
      u.lastGpsVerification ? JSON.stringify(u.lastGpsVerification) : null,
      u.createdAt ?? new Date().toISOString(),
    ]
  );
}

async function upsertStructureRow(client: PgClientLike, s: StructureUnitRecord): Promise<void> {
  await client.query(
    `INSERT INTO public.structures (
      id, organization_id, domain, name, structure_type, grade_label, section_label,
      parent_branch_id, lead_user_id, active, participant_count,
      weekly_aggregate_minutes, goal_participation_rate, healthy_break_rate, created_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
    ON CONFLICT (id) DO UPDATE SET
      name = EXCLUDED.name,
      structure_type = EXCLUDED.structure_type,
      grade_label = EXCLUDED.grade_label,
      section_label = EXCLUDED.section_label,
      parent_branch_id = EXCLUDED.parent_branch_id,
      lead_user_id = EXCLUDED.lead_user_id,
      active = EXCLUDED.active,
      participant_count = EXCLUDED.participant_count,
      weekly_aggregate_minutes = EXCLUDED.weekly_aggregate_minutes,
      goal_participation_rate = EXCLUDED.goal_participation_rate,
      healthy_break_rate = EXCLUDED.healthy_break_rate`,
    [
      s.id,
      s.organizationId,
      s.domain,
      s.name,
      s.structureType,
      s.gradeLabel ?? null,
      s.sectionLabel ?? null,
      s.parentBranchId ?? null,
      s.leadUserId ?? null,
      s.active !== false,
      Math.round(s.participantCount ?? 0),
      Math.round(s.weeklyAggregateMinutes ?? 0),
      s.goalParticipationRate ?? 0,
      s.healthyBreakRate ?? 0,
      s.createdAt,
    ]
  );
}

async function upsertFocusSessionRow(client: PgClientLike, s: FocusSessionRecord): Promise<void> {
  const metadata = {
    expectedEndAt: null,
    pausedAt: s.lastInterruptedAt ?? null,
    breaksTaken: 0,
  };
  await client.query(
    `INSERT INTO public.focus_sessions (
      id, organization_id, user_id, structure_id, task_id, domain, session_mode,
      goal_id, lesson_slot_id, lesson_subject, live_lesson_id,
      status, target_duration_seconds, elapsed_seconds, coins_earned,
      gps_verified, gps_verified_at_start, gps_status, last_gps_verified_at,
      last_verified_gps, last_distance_meters, gps_out_of_bounds_strikes,
      geofence_disconnect_reason, last_resumed_at, last_interrupted_at,
      validated_at, interruption_count, total_interruption_seconds,
      unverified_seconds_excluded, last_synced_at, reward_ledger_applied,
      interruptions, started_at, expected_end_at, paused_at, completed_at, metadata
    ) VALUES (
      $1,$2,$3,$4,$5,$6,$7,
      $8,$9,$10,$11,
      $12,$13,$14,$15,
      $16,$17,$18,$19,
      $20::jsonb,$21,$22,
      $23,$24,$25,
      $26,$27,$28,
      $29,$30,$31,
      $32::jsonb,$33,$34,$35,$36,$37::jsonb
    )
    ON CONFLICT (id) DO UPDATE SET
      structure_id = EXCLUDED.structure_id,
      task_id = EXCLUDED.task_id,
      status = EXCLUDED.status,
      elapsed_seconds = EXCLUDED.elapsed_seconds,
      coins_earned = EXCLUDED.coins_earned,
      gps_verified = EXCLUDED.gps_verified,
      gps_verified_at_start = EXCLUDED.gps_verified_at_start,
      gps_status = EXCLUDED.gps_status,
      last_gps_verified_at = EXCLUDED.last_gps_verified_at,
      last_verified_gps = EXCLUDED.last_verified_gps,
      last_distance_meters = EXCLUDED.last_distance_meters,
      gps_out_of_bounds_strikes = EXCLUDED.gps_out_of_bounds_strikes,
      geofence_disconnect_reason = EXCLUDED.geofence_disconnect_reason,
      last_resumed_at = EXCLUDED.last_resumed_at,
      last_interrupted_at = EXCLUDED.last_interrupted_at,
      validated_at = EXCLUDED.validated_at,
      interruption_count = EXCLUDED.interruption_count,
      total_interruption_seconds = EXCLUDED.total_interruption_seconds,
      unverified_seconds_excluded = EXCLUDED.unverified_seconds_excluded,
      last_synced_at = EXCLUDED.last_synced_at,
      reward_ledger_applied = EXCLUDED.reward_ledger_applied,
      interruptions = EXCLUDED.interruptions,
      expected_end_at = EXCLUDED.expected_end_at,
      paused_at = EXCLUDED.paused_at,
      completed_at = EXCLUDED.completed_at,
      metadata = EXCLUDED.metadata`,
    [
      s.id,
      s.organizationId,
      s.userId,
      s.structureId ?? null,
      s.taskId ?? null,
      s.domain,
      s.sessionMode ?? 'focus',
      s.goalId ?? null,
      s.lessonSlotId ?? null,
      s.lessonSubject ?? null,
      s.liveLessonId ?? null,
      s.status,
      Math.round(s.targetDurationSeconds),
      Math.round(s.elapsedFocusedSeconds),
      Math.round(s.coinsAwarded),
      Boolean(s.gpsVerifiedAtStart),
      s.gpsVerifiedAtStart ?? null,
      s.gpsStatus ?? null,
      s.lastGpsVerifiedAt ?? null,
      null,
      s.lastDistanceMeters ?? null,
      s.gpsOutOfBoundsStrikes ?? null,
      s.geofenceDisconnectReason ?? null,
      s.lastResumedAt ?? null,
      s.lastInterruptedAt ?? null,
      s.validatedAt ?? null,
      Math.round(s.interruptionCount ?? 0),
      Math.round(s.totalInterruptionSeconds ?? 0),
      Math.round(s.unverifiedSecondsExcluded ?? 0),
      s.lastSyncedAt ?? s.startedAt,
      Boolean(s.rewardLedgerApplied),
      JSON.stringify(s.interruptions ?? []),
      s.startedAt,
      null,
      s.lastInterruptedAt ?? null,
      s.endedAt ?? null,
      JSON.stringify(metadata),
    ]
  );
}

async function upsertFocusEventRow(client: PgClientLike, e: FocusEventRecord): Promise<void> {
  await client.query(
    `INSERT INTO public.focus_events (
      id, session_id, user_id, organization_id, event_type, occurred_at, note
    ) VALUES ($1,$2,$3,$4,$5,$6,$7)
    ON CONFLICT (id) DO NOTHING`,
    [e.id, e.sessionId, e.userId, e.organizationId, e.eventType, e.occurredAt, e.note ?? null]
  );
}

export async function upsertRewardRow(client: PgClientLike, item: RewardStoreItemRecord): Promise<void> {
  await client.query(
    `INSERT INTO public.rewards (
      id, organization_id, domain, title, description, category, cost_coins,
      image_url, featured, popular, is_new, limited_time_label, stock, active,
      archived, available_from, per_user_limit, target_audience, allowed_structure_ids,
      allowed_user_ids, benefit_type, requires_approval, employer_approved,
      employer_approved_by_id, employer_approved_at, recorded_cost_usd,
      fulfillment_type, provider_type, exclusive, redemption_terms, expires_at,
      custom_edited, replaced_from_id, replaced_by_id, updated_at, updated_by,
      metadata, created_at
    ) VALUES (
      $1,$2,$3,$4,$5,$6,$7,
      $8,$9,$10,$11,$12,$13,$14,
      $15,$16,$17,$18,$19::jsonb,
      $20::text[],$21,$22,$23,
      $24,$25,$26,
      $27,$28,$29,$30,$31,
      $32,$33,$34,$35,$36,
      $37::jsonb,$38
    )
    ON CONFLICT (id) DO UPDATE SET
      title = EXCLUDED.title,
      description = EXCLUDED.description,
      category = EXCLUDED.category,
      cost_coins = EXCLUDED.cost_coins,
      image_url = EXCLUDED.image_url,
      featured = EXCLUDED.featured,
      popular = EXCLUDED.popular,
      is_new = EXCLUDED.is_new,
      limited_time_label = EXCLUDED.limited_time_label,
      stock = EXCLUDED.stock,
      active = EXCLUDED.active,
      archived = EXCLUDED.archived,
      available_from = EXCLUDED.available_from,
      per_user_limit = EXCLUDED.per_user_limit,
      target_audience = EXCLUDED.target_audience,
      allowed_structure_ids = EXCLUDED.allowed_structure_ids,
      allowed_user_ids = EXCLUDED.allowed_user_ids,
      benefit_type = EXCLUDED.benefit_type,
      requires_approval = EXCLUDED.requires_approval,
      employer_approved = EXCLUDED.employer_approved,
      employer_approved_by_id = EXCLUDED.employer_approved_by_id,
      employer_approved_at = EXCLUDED.employer_approved_at,
      recorded_cost_usd = EXCLUDED.recorded_cost_usd,
      fulfillment_type = EXCLUDED.fulfillment_type,
      provider_type = EXCLUDED.provider_type,
      exclusive = EXCLUDED.exclusive,
      redemption_terms = EXCLUDED.redemption_terms,
      expires_at = EXCLUDED.expires_at,
      custom_edited = EXCLUDED.custom_edited,
      replaced_from_id = EXCLUDED.replaced_from_id,
      replaced_by_id = EXCLUDED.replaced_by_id,
      updated_at = EXCLUDED.updated_at,
      updated_by = EXCLUDED.updated_by,
      metadata = EXCLUDED.metadata`,
    [
      item.id,
      item.organizationId,
      item.domain,
      item.title,
      item.description,
      item.category,
      Math.round(item.coinCost),
      item.imageUrl ?? '',
      Boolean(item.featured),
      Boolean(item.popular),
      Boolean(item.isNew),
      item.limitedTimeLabel ?? null,
      item.stock ?? 999,
      item.active !== false,
      Boolean(item.archived),
      item.availableFrom ?? null,
      item.perUserLimit ?? null,
      item.targetAudience ?? 'all',
      item.allowedStructureIds ? JSON.stringify(item.allowedStructureIds) : null,
      item.allowedUserIds ?? null,
      item.benefitType ?? 'non_monetary_privilege',
      Boolean(item.requiresApproval),
      item.employerApproved !== false,
      item.employerApprovedById ?? null,
      item.employerApprovedAt ?? null,
      item.recordedCostUsd ?? null,
      item.fulfillmentType ?? null,
      item.providerType ?? null,
      Boolean(item.exclusive),
      item.redemptionTerms ?? null,
      item.expiresAt ?? null,
      Boolean(item.customEdited),
      item.replacedFromId ?? null,
      item.replacedById ?? null,
      item.updatedAt ?? new Date().toISOString(),
      item.updatedBy ?? null,
      JSON.stringify({ fulfillmentType: item.fulfillmentType ?? null }),
      item.createdAt,
    ]
  );
}

async function upsertRewardCategoryRow(client: PgClientLike, c: RewardCategoryRecord): Promise<void> {
  await client.query(
    `INSERT INTO public.reward_categories (
      id, organization_id, slug, name, description, default_image_url,
      default_funding_type, requires_owner_approval, is_default, active,
      sort_order, created_at, updated_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
    ON CONFLICT (id) DO UPDATE SET
      slug = EXCLUDED.slug,
      name = EXCLUDED.name,
      description = EXCLUDED.description,
      default_image_url = EXCLUDED.default_image_url,
      default_funding_type = EXCLUDED.default_funding_type,
      requires_owner_approval = EXCLUDED.requires_owner_approval,
      active = EXCLUDED.active,
      sort_order = EXCLUDED.sort_order,
      updated_at = EXCLUDED.updated_at`,
    [
      c.id,
      c.organizationId,
      c.slug,
      c.name,
      c.description ?? '',
      c.defaultImageUrl ?? null,
      c.defaultFundingType ?? null,
      Boolean(c.requiresOwnerApproval),
      Boolean(c.isDefault),
      c.active !== false,
      c.sortOrder ?? 100,
      c.createdAt,
      c.updatedAt ?? c.createdAt,
    ]
  );
}

export async function upsertRedemptionRow(client: PgClientLike, r: RedemptionRecord): Promise<void> {
  await client.query(
    `INSERT INTO public.redemptions (
      id, organization_id, domain, user_id, user_name, structure_id, structure_name,
      reward_id, reward_title, reward_image_url, category, benefit_type,
      requires_approval, recorded_cost_usd, cost_coins, status, redemption_code,
      idempotency_key, requested_at, created_at, resolved_at, resolved_by
    ) VALUES (
      $1,$2,$3,$4,$5,$6,$7,
      $8,$9,$10,$11,$12,
      $13,$14,$15,$16,$17,
      $18,$19,$19,$20,$21
    )
    ON CONFLICT (id) DO UPDATE SET
      status = EXCLUDED.status,
      resolved_at = EXCLUDED.resolved_at,
      resolved_by = EXCLUDED.resolved_by`,
    [
      r.id,
      r.organizationId,
      r.domain,
      r.userId,
      r.userName,
      r.structureId ?? null,
      r.structureName ?? null,
      r.rewardId,
      r.rewardTitle,
      r.rewardImageUrl ?? '',
      r.category ?? null,
      r.benefitType ?? null,
      Boolean(r.requiresApproval),
      r.recordedCostUsd ?? null,
      Math.round(r.coinCost),
      r.status,
      r.redemptionCode,
      r.idempotencyKey ?? null,
      r.requestedAt,
      r.resolvedAt ?? null,
      r.resolvedBy ?? null,
    ]
  );
}

export async function insertCoinTransactionRow(
  client: PgClientLike,
  entry: CoinLedgerRecord,
  balanceAfter = 0
): Promise<void> {
  await client.query(
    `INSERT INTO public.coin_transactions (
      id, organization_id, domain, user_id, user_name, amount, entry_type,
      tx_type, source, reason, actor_id, actor_name, balance_after,
      goal_id, goal_title, goal_assignment_id, created_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
    ON CONFLICT (id) DO NOTHING`,
    [
      entry.id,
      entry.organizationId,
      entry.domain,
      entry.userId,
      entry.userName,
      Math.round(entry.amount),
      entry.entryType,
      entry.source,
      entry.source,
      entry.reason,
      entry.actorId,
      entry.actorName,
      Math.max(0, Math.round(balanceAfter)),
      entry.goalId ?? null,
      entry.goalTitle ?? null,
      entry.goalAssignmentId ?? null,
      entry.createdAt,
    ]
  );
}

async function upsertTaskRow(client: PgClientLike, t: TaskRecord): Promise<void> {
  await client.query(
    `INSERT INTO public.tasks (
      id, organization_id, domain, assignee_user_id, assigned_to_user_name,
      structure_id, goal_id, title, description, scope, created_by_id,
      created_by_name, priority, status, progress_pct, due_at, requires_approval,
      approved_by_id, approved_by_name, approved_at, coin_reward,
      coin_reward_applied, linked_focus_minutes, completed_at, metadata,
      created_at, updated_at
    ) VALUES (
      $1,$2,$3,$4,$5,
      $6,$7,$8,$9,$10,$11,
      $12,$13,$14,$15,$16,$17,
      $18,$19,$20,$21,
      $22,$23,$24,$25::jsonb,
      $26,$27
    )
    ON CONFLICT (id) DO UPDATE SET
      assignee_user_id = EXCLUDED.assignee_user_id,
      assigned_to_user_name = EXCLUDED.assigned_to_user_name,
      structure_id = EXCLUDED.structure_id,
      goal_id = EXCLUDED.goal_id,
      title = EXCLUDED.title,
      description = EXCLUDED.description,
      scope = EXCLUDED.scope,
      priority = EXCLUDED.priority,
      status = EXCLUDED.status,
      progress_pct = EXCLUDED.progress_pct,
      due_at = EXCLUDED.due_at,
      requires_approval = EXCLUDED.requires_approval,
      approved_by_id = EXCLUDED.approved_by_id,
      approved_by_name = EXCLUDED.approved_by_name,
      approved_at = EXCLUDED.approved_at,
      coin_reward = EXCLUDED.coin_reward,
      coin_reward_applied = EXCLUDED.coin_reward_applied,
      linked_focus_minutes = EXCLUDED.linked_focus_minutes,
      completed_at = EXCLUDED.completed_at,
      metadata = EXCLUDED.metadata,
      updated_at = EXCLUDED.updated_at`,
    [
      t.id,
      t.organizationId,
      t.domain,
      t.assignedToUserId ?? null,
      t.assignedToUserName ?? null,
      t.structureId ?? null,
      t.goalId ?? null,
      t.title,
      t.description ?? '',
      t.scope,
      t.createdById,
      t.createdByName,
      t.priority,
      t.status,
      t.progressPct ?? 0,
      t.dueAt ?? null,
      Boolean(t.requiresApproval),
      t.approvedById ?? null,
      t.approvedByName ?? null,
      t.approvedAt ?? null,
      Math.round(t.coinReward ?? 0),
      Boolean(t.coinRewardApplied),
      Math.round(t.linkedFocusMinutes ?? 0),
      t.completedAt ?? null,
      JSON.stringify({}),
      t.createdAt,
      t.updatedAt ?? t.createdAt,
    ]
  );
}

async function upsertGoalRow(client: PgClientLike, g: GoalRecord): Promise<void> {
  await client.query(
    `INSERT INTO public.goals (
      id, organization_id, domain, title, description, scope, owner_user_id,
      structure_id, target_value, current_value, unit, due_at, status,
      created_by_id, created_by_name, created_at, updated_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
    ON CONFLICT (id) DO UPDATE SET
      title = EXCLUDED.title,
      description = EXCLUDED.description,
      scope = EXCLUDED.scope,
      owner_user_id = EXCLUDED.owner_user_id,
      structure_id = EXCLUDED.structure_id,
      target_value = EXCLUDED.target_value,
      current_value = EXCLUDED.current_value,
      unit = EXCLUDED.unit,
      due_at = EXCLUDED.due_at,
      status = EXCLUDED.status,
      updated_at = EXCLUDED.updated_at`,
    [
      g.id,
      g.organizationId,
      g.domain,
      g.title,
      g.description ?? '',
      g.scope,
      g.ownerUserId ?? null,
      g.structureId ?? null,
      g.targetValue,
      g.currentValue,
      g.unit,
      g.dueAt ?? null,
      g.status,
      g.createdById,
      g.createdByName,
      g.createdAt,
      g.updatedAt ?? g.createdAt,
    ]
  );
}

async function upsertChallengeRow(client: PgClientLike, c: ChallengeRecord): Promise<void> {
  await client.query(
    `INSERT INTO public.challenges (
      id, organization_id, domain, title, description, cadence,
      target_minutes_or_count, unit, coin_reward, created_by, active, created_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
    ON CONFLICT (id) DO UPDATE SET
      title = EXCLUDED.title,
      description = EXCLUDED.description,
      cadence = EXCLUDED.cadence,
      target_minutes_or_count = EXCLUDED.target_minutes_or_count,
      unit = EXCLUDED.unit,
      coin_reward = EXCLUDED.coin_reward,
      active = EXCLUDED.active`,
    [
      c.id,
      c.organizationId,
      c.domain,
      c.title,
      c.description ?? '',
      c.cadence,
      Math.round(c.targetMinutesOrCount),
      c.unit,
      Math.round(c.coinReward),
      c.createdBy,
      c.active !== false,
      c.createdAt,
    ]
  );
}

async function upsertNotificationRow(client: PgClientLike, n: NotificationRecord): Promise<void> {
  await client.query(
    `INSERT INTO public.notifications (
      id, user_id, organization_id, title, message, kind, read, created_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
    ON CONFLICT (id) DO UPDATE SET
      read = EXCLUDED.read`,
    [n.id, n.userId, n.organizationId, n.title, n.message, n.kind, Boolean(n.read), n.createdAt]
  );
}

async function upsertInvitationRow(client: PgClientLike, inv: InvitationRecord): Promise<void> {
  await client.query(
    `INSERT INTO public.invitations (
      id, token_hash, user_id, organization_id, email, role, structure_id,
      admin_permissions, status, created_by_id, created_at, expires_at,
      used_at, revoked_at, revoked_by_id
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12,$13,$14,$15)
    ON CONFLICT (id) DO UPDATE SET
      token_hash = EXCLUDED.token_hash,
      status = EXCLUDED.status,
      expires_at = EXCLUDED.expires_at,
      used_at = EXCLUDED.used_at,
      revoked_at = EXCLUDED.revoked_at,
      revoked_by_id = EXCLUDED.revoked_by_id`,
    [
      inv.id,
      inv.tokenHash,
      inv.userId,
      inv.organizationId,
      inv.email.toLowerCase(),
      inv.role,
      inv.structureId ?? null,
      inv.adminPermissions ? JSON.stringify(inv.adminPermissions) : null,
      inv.status,
      inv.createdById,
      inv.createdAt,
      inv.expiresAt,
      inv.usedAt ?? null,
      inv.revokedAt ?? null,
      inv.revokedById ?? null,
    ]
  );
}

async function upsertOrgAccessCodeRow(client: PgClientLike, c: OrgAccessCodeRecord): Promise<void> {
  await client.query(
    `INSERT INTO public.org_access_codes (
      id, organization_id, code_type, code_hash, code_encrypted, code_preview,
      label, assigned_role, target_role, structure_id, preset_permissions,
      delegation, permission_template_id, max_uses, used_count, joined_users,
      status, expires_at, created_by_id, created_by_name, created_at,
      revoked_at, revoked_by_id
    ) VALUES (
      $1,$2,$3,$4,$5,$6,
      $7,$8,$9,$10,$11::jsonb,
      $12::jsonb,$13,$14,$15,$16::jsonb,
      $17,$18,$19,$20,$21,
      $22,$23
    )
    ON CONFLICT (id) DO UPDATE SET
      code_hash = EXCLUDED.code_hash,
      code_encrypted = EXCLUDED.code_encrypted,
      code_preview = EXCLUDED.code_preview,
      status = EXCLUDED.status,
      used_count = EXCLUDED.used_count,
      joined_users = EXCLUDED.joined_users,
      expires_at = EXCLUDED.expires_at,
      revoked_at = EXCLUDED.revoked_at,
      revoked_by_id = EXCLUDED.revoked_by_id`,
    [
      c.id,
      c.organizationId,
      c.codeType,
      c.codeHash,
      c.codeEncrypted ?? null,
      c.codePreview,
      c.label,
      c.assignedRole,
      c.assignedRole,
      c.structureId ?? null,
      JSON.stringify(c.presetPermissions ?? []),
      c.delegation ? JSON.stringify(c.delegation) : null,
      c.permissionTemplateId ?? null,
      c.maxUses,
      c.usedCount,
      JSON.stringify(c.joinedUsers ?? []),
      c.status,
      c.expiresAt,
      c.createdById,
      c.createdByName,
      c.createdAt,
      c.revokedAt ?? null,
      c.revokedById ?? null,
    ]
  );
}

async function upsertDeptBudgetRow(
  client: PgClientLike,
  b: DepartmentBudgetAllocationRecord
): Promise<void> {
  await client.query(
    `INSERT INTO public.department_budget_allocations (
      id, organization_id, structure_id, structure_name, monthly_coin_budget,
      monthly_cash_budget_usd, alert_threshold_pct, updated_by_id, updated_by_name, updated_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
    ON CONFLICT (id) DO UPDATE SET
      structure_name = EXCLUDED.structure_name,
      monthly_coin_budget = EXCLUDED.monthly_coin_budget,
      monthly_cash_budget_usd = EXCLUDED.monthly_cash_budget_usd,
      alert_threshold_pct = EXCLUDED.alert_threshold_pct,
      updated_by_id = EXCLUDED.updated_by_id,
      updated_by_name = EXCLUDED.updated_by_name,
      updated_at = EXCLUDED.updated_at`,
    [
      b.id,
      b.organizationId,
      b.structureId,
      b.structureName,
      Math.round(b.monthlyCoinBudget),
      b.monthlyCashBudgetUsd,
      b.alertThresholdPct,
      b.updatedById,
      b.updatedByName,
      b.updatedAt,
    ]
  );
}

async function upsertSlaRow(client: PgClientLike, s: EnterpriseSlaConfigRecord): Promise<void> {
  await client.query(
    `INSERT INTO public.enterprise_sla_configs (
      organization_id, response_target_hours, uptime_commitment_pct,
      dedicated_support_channel, escalation_email, escalation_notes,
      updated_by_id, updated_by_name, updated_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
    ON CONFLICT (organization_id) DO UPDATE SET
      response_target_hours = EXCLUDED.response_target_hours,
      uptime_commitment_pct = EXCLUDED.uptime_commitment_pct,
      dedicated_support_channel = EXCLUDED.dedicated_support_channel,
      escalation_email = EXCLUDED.escalation_email,
      escalation_notes = EXCLUDED.escalation_notes,
      updated_by_id = EXCLUDED.updated_by_id,
      updated_by_name = EXCLUDED.updated_by_name,
      updated_at = EXCLUDED.updated_at`,
    [
      s.organizationId,
      s.responseTargetHours,
      s.uptimeCommitmentPct,
      s.dedicatedSupportChannel,
      s.escalationEmail,
      s.escalationNotes ?? null,
      s.updatedById,
      s.updatedByName,
      s.updatedAt,
    ]
  );
}

async function upsertWorkflowRow(
  client: PgClientLike,
  w: ApprovalWorkflowConfigRecord
): Promise<void> {
  await client.query(
    `INSERT INTO public.approval_workflow_configs (
      organization_id, enabled, auto_approve_below_coins, require_manager_approval,
      require_owner_approval_above_coins, approver_roles, updated_by_id, updated_by_name, updated_at
    ) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9)
    ON CONFLICT (organization_id) DO UPDATE SET
      enabled = EXCLUDED.enabled,
      auto_approve_below_coins = EXCLUDED.auto_approve_below_coins,
      require_manager_approval = EXCLUDED.require_manager_approval,
      require_owner_approval_above_coins = EXCLUDED.require_owner_approval_above_coins,
      approver_roles = EXCLUDED.approver_roles,
      updated_by_id = EXCLUDED.updated_by_id,
      updated_by_name = EXCLUDED.updated_by_name,
      updated_at = EXCLUDED.updated_at`,
    [
      w.organizationId,
      Boolean(w.enabled),
      Math.round(w.autoApproveBelowCoins),
      Boolean(w.requireManagerApproval),
      Math.round(w.requireOwnerApprovalAboveCoins),
      JSON.stringify(w.approverRoles ?? []),
      w.updatedById,
      w.updatedByName,
      w.updatedAt,
    ]
  );
}

async function upsertTimetableRow(client: PgClientLike, t: ClassTimetableRecord): Promise<void> {
  await client.query(
    `INSERT INTO public.class_timetables (
      id, organization_id, class_structure_id, class_name, grade_label,
      section_label, name, active, academic_term, slots, temporary_overrides,
      updated_by_id, updated_by_name, created_at, updated_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11::jsonb,$12,$13,$14,$15)
    ON CONFLICT (id) DO UPDATE SET
      class_name = EXCLUDED.class_name,
      grade_label = EXCLUDED.grade_label,
      section_label = EXCLUDED.section_label,
      name = EXCLUDED.name,
      active = EXCLUDED.active,
      academic_term = EXCLUDED.academic_term,
      slots = EXCLUDED.slots,
      temporary_overrides = EXCLUDED.temporary_overrides,
      updated_by_id = EXCLUDED.updated_by_id,
      updated_by_name = EXCLUDED.updated_by_name,
      updated_at = EXCLUDED.updated_at`,
    [
      t.id,
      t.organizationId,
      t.classStructureId,
      t.className,
      t.gradeLabel ?? '',
      t.sectionLabel ?? '',
      t.name,
      t.active !== false,
      t.academicTerm ?? null,
      JSON.stringify(t.slots ?? []),
      JSON.stringify(t.temporaryOverrides ?? []),
      t.updatedById,
      t.updatedByName,
      t.createdAt,
      t.updatedAt,
    ]
  );
}

async function upsertLiveLessonRow(
  client: PgClientLike,
  l: LiveLessonSessionRecord
): Promise<void> {
  await client.query(
    `INSERT INTO public.live_lesson_sessions (
      id, organization_id, class_structure_id, class_name, timetable_id,
      slot_id, subject, teacher_user_id, teacher_name, date_key,
      scheduled_start_time, scheduled_end_time, status, started_at, ended_at,
      attendance, suspicious_notes
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16::jsonb,$17::jsonb)
    ON CONFLICT (id) DO UPDATE SET
      status = EXCLUDED.status,
      ended_at = EXCLUDED.ended_at,
      attendance = EXCLUDED.attendance,
      suspicious_notes = EXCLUDED.suspicious_notes`,
    [
      l.id,
      l.organizationId,
      l.classStructureId,
      l.className,
      l.timetableId,
      l.slotId ?? '',
      l.subject,
      l.teacherUserId,
      l.teacherName,
      l.dateKey,
      l.scheduledStartTime,
      l.scheduledEndTime,
      l.status,
      l.startedAt,
      l.endedAt ?? null,
      JSON.stringify(l.attendance ?? []),
      JSON.stringify(l.suspiciousNotes ?? []),
    ]
  );
}

async function insertSchoolGpsEventRow(
  client: PgClientLike,
  ev: SchoolGpsEventRecord
): Promise<void> {
  await client.query(
    `INSERT INTO public.school_gps_events (
      id, organization_id, user_id, user_name, class_structure_id, class_name,
      session_id, live_lesson_id, event_type, reason, distance_meters,
      accuracy_meters, approved_radius_meters, occurred_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
    ON CONFLICT (id) DO NOTHING`,
    [
      ev.id,
      ev.organizationId,
      ev.userId,
      ev.userName,
      ev.classStructureId ?? null,
      ev.className ?? null,
      ev.sessionId ?? null,
      ev.liveLessonId ?? null,
      ev.eventType,
      ev.reason,
      ev.distanceMeters ?? null,
      ev.accuracyMeters ?? null,
      ev.approvedRadiusMeters ?? null,
      ev.occurredAt,
    ]
  );
}

export async function appendAuthenticatedAuditRows(
  client: PgClientLike,
  newAudits: AuditLogRecord[]
): Promise<void> {
  for (const a of newAudits) {
    if (!AUTHENTICATED_AUDIT_ACTIONS.has(a.action)) continue;
    await client.query(
      'SELECT public.audit_append_authenticated_event($1, $2, $3, $4, $5, $6::jsonb, $7)',
      [
        a.action,
        a.organizationId,
        a.targetId ?? null,
        a.summary ?? '',
        a.resourceType ?? null,
        a.securityContext ? JSON.stringify(a.securityContext) : null,
        a.id,
      ]
    );
  }
}

export async function recordEntitlementViolations(
  client: PgClientLike,
  newViolations: EntitlementViolationRecord[]
): Promise<void> {
  for (const v of newViolations) {
    await client.query(
      'SELECT public.entitlement_record_violation($1, $2, $3, $4, $5, $6)',
      [
        v.organizationId,
        v.affectedFeature,
        v.expectedEntitlement,
        v.actualAttemptOrDiscrepancy,
        v.severity ?? 'violation',
        v.detectionSource ?? 'api_guard',
      ]
    );
  }
}

export async function flushTenantDelta(
  client: PgClientLike,
  before: FocusDatabaseSchema,
  after: FocusDatabaseSchema
): Promise<void> {
  const userDiff = diffById(before.users, after.users);
  for (const u of userDiff.upserts) {
    await upsertUserRow(client, u);
  }
  for (const id of userDiff.deletedIds) {
    await client.query('DELETE FROM public.users WHERE id = $1', [id]);
  }

  const structDiff = diffById(before.structures, after.structures);
  for (const s of structDiff.upserts) await upsertStructureRow(client, s);
  for (const id of structDiff.deletedIds) {
    await client.query('DELETE FROM public.structures WHERE id = $1', [id]);
  }

  const sessDiff = diffById(before.focusSessions, after.focusSessions);
  for (const s of sessDiff.upserts) await upsertFocusSessionRow(client, s);

  const eventIdsBefore = new Set(before.focusEvents.map((e) => e.id));
  for (const e of after.focusEvents) {
    if (!eventIdsBefore.has(e.id)) await upsertFocusEventRow(client, e);
  }

  const rewardDiff = diffById(before.storeItems, after.storeItems);
  for (const r of rewardDiff.upserts) await upsertRewardRow(client, r);
  for (const id of rewardDiff.deletedIds) {
    await client.query('DELETE FROM public.rewards WHERE id = $1', [id]);
  }

  const catDiff = diffById(before.rewardCategories ?? [], after.rewardCategories ?? []);
  for (const c of catDiff.upserts) await upsertRewardCategoryRow(client, c);
  for (const id of catDiff.deletedIds) {
    await client.query('DELETE FROM public.reward_categories WHERE id = $1', [id]);
  }

  const redDiff = diffById(before.redemptions, after.redemptions);
  for (const r of redDiff.upserts) await upsertRedemptionRow(client, r);

  const ledgerIdsBefore = new Set(before.ledger.map((l) => l.id));
  const balanceMap = new Map(after.users.map((u) => [u.id, u.coinsBalance]));
  for (const entry of after.ledger) {
    if (!ledgerIdsBefore.has(entry.id)) {
      await insertCoinTransactionRow(client, entry, balanceMap.get(entry.userId) ?? 0);
    }
  }

  const taskDiff = diffById(before.tasks, after.tasks);
  for (const t of taskDiff.upserts) await upsertTaskRow(client, t);
  for (const id of taskDiff.deletedIds) {
    await client.query('DELETE FROM public.tasks WHERE id = $1', [id]);
  }

  const goalDiff = diffById(before.goals, after.goals);
  for (const g of goalDiff.upserts) await upsertGoalRow(client, g);
  for (const id of goalDiff.deletedIds) {
    await client.query('DELETE FROM public.goals WHERE id = $1', [id]);
  }

  const chgDiff = diffById(before.challenges, after.challenges);
  for (const c of chgDiff.upserts) await upsertChallengeRow(client, c);

  const notifDiff = diffById(before.notifications, after.notifications);
  for (const n of notifDiff.upserts) await upsertNotificationRow(client, n);

  const invDiff = diffById(before.invitations ?? [], after.invitations ?? []);
  for (const inv of invDiff.upserts) await upsertInvitationRow(client, inv);

  const codeDiff = diffById(before.orgAccessCodes ?? [], after.orgAccessCodes ?? []);
  for (const code of codeDiff.upserts) await upsertOrgAccessCodeRow(client, code);

  const budgetDiff = diffById<DepartmentBudgetAllocationRecord>(
    before.departmentBudgets ?? [],
    after.departmentBudgets ?? []
  );
  for (const b of budgetDiff.upserts) await upsertDeptBudgetRow(client, b);

  const slaBeforeMap = new Map(
    (before.enterpriseSlaConfigs ?? []).map((s) => [s.organizationId, stableJson(s)])
  );
  for (const s of after.enterpriseSlaConfigs ?? []) {
    if (slaBeforeMap.get(s.organizationId) !== stableJson(s)) {
      await upsertSlaRow(client, s);
    }
  }

  const wfBeforeMap = new Map(
    (before.approvalWorkflowConfigs ?? []).map((w) => [w.organizationId, stableJson(w)])
  );
  for (const w of after.approvalWorkflowConfigs ?? []) {
    if (wfBeforeMap.get(w.organizationId) !== stableJson(w)) {
      await upsertWorkflowRow(client, w);
    }
  }

  const ttDiff = diffById<ClassTimetableRecord>(
    before.timetables ?? [],
    after.timetables ?? []
  );
  for (const tt of ttDiff.upserts) await upsertTimetableRow(client, tt);

  const lessonDiff = diffById(before.liveLessonSessions ?? [], after.liveLessonSessions ?? []);
  for (const l of lessonDiff.upserts) await upsertLiveLessonRow(client, l);

  const gpsIdsBefore = new Set((before.schoolGpsEvents ?? []).map((g) => g.id));
  for (const g of after.schoolGpsEvents ?? []) {
    if (!gpsIdsBefore.has(g.id)) await insertSchoolGpsEventRow(client, g);
  }

  // Migration 017: Competitive Goals & Performance-Based FocusCoins
  const compGoalDiff = diffById<CompetitiveGoalRecord>(
    before.competitiveGoals ?? [],
    after.competitiveGoals ?? []
  );
  for (const g of compGoalDiff.upserts) await upsertCompetitiveGoalRow(client, g);

  const compAssignDiff = diffById<CompetitiveGoalAssignmentRecord>(
    before.competitiveGoalAssignments ?? [],
    after.competitiveGoalAssignments ?? []
  );
  for (const a of compAssignDiff.upserts) await upsertCompetitiveGoalAssignmentRow(client, a);
  for (const id of compAssignDiff.deletedIds) {
    await client.query('DELETE FROM public.competitive_goal_assignments WHERE id = $1', [id]);
  }

  for (const id of compGoalDiff.deletedIds) {
    await client.query('DELETE FROM public.competitive_goals WHERE id = $1', [id]);
  }

  const compPauseDiff = diffById<CompetitiveGoalPausePeriodRecord>(
    before.competitiveGoalPausePeriods ?? [],
    after.competitiveGoalPausePeriods ?? []
  );
  for (const p of compPauseDiff.upserts) await upsertCompetitiveGoalPauseRow(client, p);

  const compSubDiff = diffById<CompetitiveGoalSubmissionRecord>(
    before.competitiveGoalSubmissions ?? [],
    after.competitiveGoalSubmissions ?? []
  );
  for (const s of compSubDiff.upserts) await upsertCompetitiveGoalSubmissionRow(client, s);

  const awardIdsBefore = new Set((before.competitiveGoalRewardAwards ?? []).map((a) => a.id));
  for (const aw of after.competitiveGoalRewardAwards ?? []) {
    if (!awardIdsBefore.has(aw.id)) await insertCompetitiveGoalRewardAwardRow(client, aw);
  }

  // Migration 018: Business ROI, Smart Notifications & Performance Forecast
  const roiBeforeMap = new Map(
    (before.businessRoiAssumptions ?? []).map((r) => [r.organizationId, stableJson(r)])
  );
  for (const r of after.businessRoiAssumptions ?? []) {
    if (roiBeforeMap.get(r.organizationId) !== stableJson(r)) {
      await upsertBusinessRoiAssumptionsRow(client, r);
    }
  }

  const notifPrefBeforeMap = new Map(
    (before.notificationPreferences ?? []).map((p) => [p.userId, stableJson(p)])
  );
  for (const p of after.notificationPreferences ?? []) {
    if (notifPrefBeforeMap.get(p.userId) !== stableJson(p)) {
      await upsertNotificationPreferenceRow(client, p);
    }
  }

  const smartNotifDiff = diffById<SmartNotificationRecord>(
    before.smartNotifications ?? [],
    after.smartNotifications ?? []
  );
  for (const n of smartNotifDiff.upserts) await upsertSmartNotificationRow(client, n);
  for (const id of smartNotifDiff.deletedIds) {
    await client.query('DELETE FROM public.smart_notifications WHERE id = $1', [id]);
  }

  const targetDiff = diffById<PerformanceTargetRecord>(
    before.performanceTargets ?? [],
    after.performanceTargets ?? []
  );
  for (const t of targetDiff.upserts) await upsertPerformanceTargetRow(client, t);

  const violIdsBefore = new Set((before.entitlementViolations ?? []).map((v) => v.id));
  const newViolations = (after.entitlementViolations ?? []).filter((v) => !violIdsBefore.has(v.id));
  if (newViolations.length > 0) {
    await recordEntitlementViolations(client, newViolations);
  }

  const auditIdsBefore = new Set(before.auditLogs.map((a) => a.id));
  const newAudits = after.auditLogs.filter((a) => !auditIdsBefore.has(a.id));
  if (newAudits.length > 0) {
    await appendAuthenticatedAuditRows(client, newAudits);
  }
}

// ============================================================================
// Migration 017: Competitive Goals Upsert / Insert Helpers
// ============================================================================

async function upsertCompetitiveGoalRow(
  client: PgClientLike,
  g: CompetitiveGoalRecord
): Promise<void> {
  await client.query(
    `INSERT INTO public.competitive_goals (
      id, organization_id, domain, title, description, requirements,
      quality_standards, completion_criteria, comparison_group_key,
      assignment_scope, structure_id, deadline_at, distribution_mode,
      quality_weight_pct, speed_weight_pct, deadline_weight_pct,
      base_coins, max_quality_bonus_coins, max_speed_bonus_coins,
      deadline_bonus_coins, rank_1_bonus_coins, rank_2_bonus_coins,
      rank_3_bonus_coins, min_quality_for_speed_bonus, expected_duration_seconds,
      allow_pause, status, created_by_id, created_by_name, created_at, updated_at
    ) VALUES (
      $1,$2,$3,$4,$5,$6,
      $7,$8,$9,
      $10,$11,$12,$13,
      $14,$15,$16,
      $17,$18,$19,
      $20,$21,$22,
      $23,$24,$25,
      $26,$27,$28,$29,$30,$31
    )
    ON CONFLICT (id) DO UPDATE SET
      title = EXCLUDED.title,
      description = EXCLUDED.description,
      requirements = EXCLUDED.requirements,
      quality_standards = EXCLUDED.quality_standards,
      completion_criteria = EXCLUDED.completion_criteria,
      comparison_group_key = EXCLUDED.comparison_group_key,
      assignment_scope = EXCLUDED.assignment_scope,
      structure_id = EXCLUDED.structure_id,
      deadline_at = EXCLUDED.deadline_at,
      distribution_mode = EXCLUDED.distribution_mode,
      quality_weight_pct = EXCLUDED.quality_weight_pct,
      speed_weight_pct = EXCLUDED.speed_weight_pct,
      deadline_weight_pct = EXCLUDED.deadline_weight_pct,
      base_coins = EXCLUDED.base_coins,
      max_quality_bonus_coins = EXCLUDED.max_quality_bonus_coins,
      max_speed_bonus_coins = EXCLUDED.max_speed_bonus_coins,
      deadline_bonus_coins = EXCLUDED.deadline_bonus_coins,
      rank_1_bonus_coins = EXCLUDED.rank_1_bonus_coins,
      rank_2_bonus_coins = EXCLUDED.rank_2_bonus_coins,
      rank_3_bonus_coins = EXCLUDED.rank_3_bonus_coins,
      min_quality_for_speed_bonus = EXCLUDED.min_quality_for_speed_bonus,
      expected_duration_seconds = EXCLUDED.expected_duration_seconds,
      allow_pause = EXCLUDED.allow_pause,
      status = EXCLUDED.status,
      updated_at = EXCLUDED.updated_at`,
    [
      g.id,
      g.organizationId,
      g.domain,
      g.title,
      g.description ?? '',
      g.requirements ?? '',
      g.qualityStandards ?? '',
      g.completionCriteria ?? '',
      g.comparisonGroupKey ?? null,
      g.assignmentScope,
      g.structureId ?? null,
      g.deadlineAt,
      g.distributionMode,
      g.scoring.qualityWeightPct,
      g.scoring.speedWeightPct,
      g.scoring.deadlineWeightPct,
      Math.max(0, Math.round(g.scoring.baseCoins ?? 0)),
      Math.max(0, Math.round(g.scoring.maxQualityBonusCoins ?? 0)),
      Math.max(0, Math.round(g.scoring.maxSpeedBonusCoins ?? 0)),
      Math.max(0, Math.round(g.scoring.deadlineBonusCoins ?? 0)),
      Math.max(0, Math.round(g.scoring.rank1BonusCoins ?? 0)),
      Math.max(0, Math.round(g.scoring.rank2BonusCoins ?? 0)),
      Math.max(0, Math.round(g.scoring.rank3BonusCoins ?? 0)),
      Math.max(0, Math.min(100, Math.round(g.scoring.minQualityForSpeedBonus ?? 70))),
      g.scoring.expectedDurationSeconds ? Math.max(1, Math.round(g.scoring.expectedDurationSeconds)) : null,
      g.allowPause !== false,
      g.status,
      g.createdById,
      g.createdByName,
      g.createdAt,
      g.updatedAt ?? g.createdAt,
    ]
  );
}

async function upsertCompetitiveGoalAssignmentRow(
  client: PgClientLike,
  a: CompetitiveGoalAssignmentRecord
): Promise<void> {
  await client.query(
    `INSERT INTO public.competitive_goal_assignments (
      id, organization_id, goal_id, user_id, user_name, structure_id, structure_name,
      status, assigned_at, started_at, paused_at, submitted_at, reviewed_at, completed_at,
      total_elapsed_seconds, total_paused_seconds, active_working_seconds, is_late,
      submission_note, submission_count, quality_score, speed_score, deadline_score,
      final_performance_score, rank_position, base_coins_awarded, quality_bonus_awarded,
      speed_bonus_awarded, deadline_bonus_awarded, ranking_bonus_awarded, coins_awarded,
      reward_issued, reward_transaction_id, reviewed_by_id, reviewed_by_name, reviewer_notes,
      created_at, updated_at
    ) VALUES (
      $1,$2,$3,$4,$5,$6,$7,
      $8,$9,$10,$11,$12,$13,$14,
      $15,$16,$17,$18,
      $19,$20,$21,$22,$23,
      $24,$25,$26,$27,
      $28,$29,$30,$31,
      $32,$33,$34,$35,$36,
      $37,$38
    )
    ON CONFLICT (id) DO UPDATE SET
      user_name = EXCLUDED.user_name,
      structure_id = EXCLUDED.structure_id,
      structure_name = EXCLUDED.structure_name,
      status = EXCLUDED.status,
      started_at = EXCLUDED.started_at,
      paused_at = EXCLUDED.paused_at,
      submitted_at = EXCLUDED.submitted_at,
      reviewed_at = EXCLUDED.reviewed_at,
      completed_at = EXCLUDED.completed_at,
      total_elapsed_seconds = EXCLUDED.total_elapsed_seconds,
      total_paused_seconds = EXCLUDED.total_paused_seconds,
      active_working_seconds = EXCLUDED.active_working_seconds,
      is_late = EXCLUDED.is_late,
      submission_note = EXCLUDED.submission_note,
      submission_count = EXCLUDED.submission_count,
      quality_score = EXCLUDED.quality_score,
      speed_score = EXCLUDED.speed_score,
      deadline_score = EXCLUDED.deadline_score,
      final_performance_score = EXCLUDED.final_performance_score,
      rank_position = EXCLUDED.rank_position,
      base_coins_awarded = EXCLUDED.base_coins_awarded,
      quality_bonus_awarded = EXCLUDED.quality_bonus_awarded,
      speed_bonus_awarded = EXCLUDED.speed_bonus_awarded,
      deadline_bonus_awarded = EXCLUDED.deadline_bonus_awarded,
      ranking_bonus_awarded = EXCLUDED.ranking_bonus_awarded,
      coins_awarded = EXCLUDED.coins_awarded,
      reward_issued = EXCLUDED.reward_issued,
      reward_transaction_id = EXCLUDED.reward_transaction_id,
      reviewed_by_id = EXCLUDED.reviewed_by_id,
      reviewed_by_name = EXCLUDED.reviewed_by_name,
      reviewer_notes = EXCLUDED.reviewer_notes,
      updated_at = EXCLUDED.updated_at`,
    [
      a.id,
      a.organizationId,
      a.goalId,
      a.userId,
      a.userName,
      a.structureId ?? null,
      a.structureName ?? null,
      a.status,
      a.assignedAt,
      a.startedAt ?? null,
      a.pausedAt ?? null,
      a.submittedAt ?? null,
      a.reviewedAt ?? null,
      a.completedAt ?? null,
      Math.max(0, Math.round(a.totalElapsedSeconds ?? 0)),
      Math.max(0, Math.round(a.totalPausedSeconds ?? 0)),
      Math.max(0, Math.round(a.activeWorkingSeconds ?? 0)),
      typeof a.isLate === 'boolean' ? a.isLate : null,
      a.submissionNote ?? null,
      Math.max(0, Math.round(a.submissionCount ?? 0)),
      a.qualityScore ?? null,
      a.speedScore ?? null,
      a.deadlineScore ?? null,
      a.finalPerformanceScore ?? null,
      a.rankPosition ?? null,
      Math.max(0, Math.round(a.baseCoinsAwarded ?? 0)),
      Math.max(0, Math.round(a.qualityBonusAwarded ?? 0)),
      Math.max(0, Math.round(a.speedBonusAwarded ?? 0)),
      Math.max(0, Math.round(a.deadlineBonusAwarded ?? 0)),
      Math.max(0, Math.round(a.rankingBonusAwarded ?? 0)),
      Math.max(0, Math.round(a.coinsAwarded ?? 0)),
      Boolean(a.rewardIssued),
      a.rewardTransactionId ?? null,
      a.reviewedById ?? null,
      a.reviewedByName ?? null,
      a.reviewerNotes ?? null,
      a.createdAt,
      a.updatedAt ?? a.createdAt,
    ]
  );
}

async function upsertCompetitiveGoalPauseRow(
  client: PgClientLike,
  p: CompetitiveGoalPausePeriodRecord
): Promise<void> {
  await client.query(
    `INSERT INTO public.competitive_goal_pause_periods (
      id, organization_id, assignment_id, goal_id, user_id,
      paused_at, resumed_at, duration_seconds, reason, created_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
    ON CONFLICT (id) DO UPDATE SET
      resumed_at = EXCLUDED.resumed_at,
      duration_seconds = EXCLUDED.duration_seconds,
      reason = EXCLUDED.reason`,
    [
      p.id,
      p.organizationId,
      p.assignmentId,
      p.goalId,
      p.userId,
      p.pausedAt,
      p.resumedAt ?? null,
      p.durationSeconds !== undefined ? Math.max(0, Math.round(p.durationSeconds)) : null,
      p.reason ?? null,
      p.createdAt,
    ]
  );
}

async function upsertCompetitiveGoalSubmissionRow(
  client: PgClientLike,
  s: CompetitiveGoalSubmissionRecord
): Promise<void> {
  await client.query(
    `INSERT INTO public.competitive_goal_submissions (
      id, organization_id, assignment_id, goal_id, user_id, attempt_number,
      submitted_at, elapsed_seconds_at_submit, active_seconds_at_submit, is_late,
      note, evidence_url, review_decision, quality_score, reviewer_id,
      reviewer_name, reviewer_notes, reviewed_at
    ) VALUES (
      $1,$2,$3,$4,$5,$6,
      $7,$8,$9,$10,
      $11,$12,$13,$14,$15,
      $16,$17,$18
    )
    ON CONFLICT (id) DO UPDATE SET
      review_decision = EXCLUDED.review_decision,
      quality_score = EXCLUDED.quality_score,
      reviewer_id = EXCLUDED.reviewer_id,
      reviewer_name = EXCLUDED.reviewer_name,
      reviewer_notes = EXCLUDED.reviewer_notes,
      reviewed_at = EXCLUDED.reviewed_at`,
    [
      s.id,
      s.organizationId,
      s.assignmentId,
      s.goalId,
      s.userId,
      Math.max(1, Math.round(s.attemptNumber)),
      s.submittedAt,
      Math.max(0, Math.round(s.elapsedSecondsAtSubmit ?? 0)),
      Math.max(0, Math.round(s.activeSecondsAtSubmit ?? 0)),
      Boolean(s.isLate),
      s.note ?? '',
      s.evidenceUrl ?? null,
      s.reviewDecision ?? null,
      s.qualityScore ?? null,
      s.reviewerId ?? null,
      s.reviewerName ?? null,
      s.reviewerNotes ?? null,
      s.reviewedAt ?? null,
    ]
  );
}

async function insertCompetitiveGoalRewardAwardRow(
  client: PgClientLike,
  aw: CompetitiveGoalRewardAwardRecord
): Promise<void> {
  await client.query(
    `INSERT INTO public.competitive_goal_reward_awards (
      id, organization_id, assignment_id, goal_id, user_id, ledger_transaction_id,
      base_coins, quality_bonus_coins, speed_bonus_coins, deadline_bonus_coins,
      ranking_bonus_coins, total_coins, quality_score, speed_score, deadline_score,
      final_performance_score, rank_position, award_kind, approved_by_id,
      approved_by_name, reason, awarded_at
    ) VALUES (
      $1,$2,$3,$4,$5,$6,
      $7,$8,$9,$10,
      $11,$12,$13,$14,$15,
      $16,$17,$18,$19,
      $20,$21,$22
    )
    ON CONFLICT (id) DO NOTHING`,
    [
      aw.id,
      aw.organizationId,
      aw.assignmentId,
      aw.goalId,
      aw.userId,
      aw.ledgerTransactionId,
      Math.max(0, Math.round(aw.baseCoins ?? 0)),
      Math.max(0, Math.round(aw.qualityBonusCoins ?? 0)),
      Math.max(0, Math.round(aw.speedBonusCoins ?? 0)),
      Math.max(0, Math.round(aw.deadlineBonusCoins ?? 0)),
      Math.max(0, Math.round(aw.rankingBonusCoins ?? 0)),
      Math.max(0, Math.round(aw.totalCoins ?? 0)),
      aw.qualityScore,
      aw.speedScore,
      aw.deadlineScore,
      aw.finalPerformanceScore,
      aw.rankPosition ?? null,
      aw.awardKind ?? 'initial',
      aw.approvedById,
      aw.approvedByName,
      aw.reason ?? '',
      aw.awardedAt,
    ]
  );
}

// ============================================================================
// Migration 018: ROI, Smart Notifications & Performance Forecast Helpers
// ============================================================================

async function upsertBusinessRoiAssumptionsRow(
  client: PgClientLike,
  r: BusinessRoiAssumptionsRecord
): Promise<void> {
  await client.query(
    `INSERT INTO public.business_roi_assumptions (
      organization_id, currency, estimated_value_per_completed_goal,
      hourly_labor_value, monthly_operational_cost, monthly_reward_cost_override,
      monthly_subscription_cost_override, notes, updated_by_id, updated_by_name, updated_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
    ON CONFLICT (organization_id) DO UPDATE SET
      currency = EXCLUDED.currency,
      estimated_value_per_completed_goal = EXCLUDED.estimated_value_per_completed_goal,
      hourly_labor_value = EXCLUDED.hourly_labor_value,
      monthly_operational_cost = EXCLUDED.monthly_operational_cost,
      monthly_reward_cost_override = EXCLUDED.monthly_reward_cost_override,
      monthly_subscription_cost_override = EXCLUDED.monthly_subscription_cost_override,
      notes = EXCLUDED.notes,
      updated_by_id = EXCLUDED.updated_by_id,
      updated_by_name = EXCLUDED.updated_by_name,
      updated_at = EXCLUDED.updated_at`,
    [
      r.organizationId,
      r.currency ?? 'USD',
      r.estimatedValuePerCompletedGoal,
      r.hourlyLaborValue,
      r.monthlyOperationalCost ?? 0,
      r.monthlyRewardCostOverride,
      r.monthlySubscriptionCostOverride,
      r.notes ?? '',
      r.updatedById,
      r.updatedByName,
      r.updatedAt ?? new Date().toISOString(),
    ]
  );
}

async function upsertNotificationPreferenceRow(
  client: PgClientLike,
  p: NotificationPreferenceRecord
): Promise<void> {
  await client.query(
    `INSERT INTO public.notification_preferences (
      user_id, organization_id, in_app_enabled, email_enabled, push_enabled,
      quiet_hours_start, quiet_hours_end, disabled_event_types, updated_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::text[],$9)
    ON CONFLICT (user_id) DO UPDATE SET
      in_app_enabled = EXCLUDED.in_app_enabled,
      email_enabled = EXCLUDED.email_enabled,
      push_enabled = EXCLUDED.push_enabled,
      quiet_hours_start = EXCLUDED.quiet_hours_start,
      quiet_hours_end = EXCLUDED.quiet_hours_end,
      disabled_event_types = EXCLUDED.disabled_event_types,
      updated_at = EXCLUDED.updated_at`,
    [
      p.userId,
      p.organizationId,
      p.inAppEnabled !== false,
      Boolean(p.emailEnabled),
      Boolean(p.pushEnabled),
      p.quietHoursStart ?? null,
      p.quietHoursEnd ?? null,
      p.disabledEventTypes ?? [],
      p.updatedAt ?? new Date().toISOString(),
    ]
  );
}

async function upsertSmartNotificationRow(
  client: PgClientLike,
  n: SmartNotificationRecord
): Promise<void> {
  await client.query(
    `INSERT INTO public.smart_notifications (
      id, organization_id, user_id, recipient_role, event_type, category,
      severity, title, message, action_route, entity_type, entity_id,
      essential, dedup_key, channel_in_app, channel_email_status,
      channel_push_status, sender_id, sender_name, is_read, read_at, created_at
    ) VALUES (
      $1,$2,$3,$4,$5,$6,
      $7,$8,$9,$10,$11,$12,
      $13,$14,$15,$16,
      $17,$18,$19,$20,$21,$22
    )
    ON CONFLICT (id) DO UPDATE SET
      channel_in_app = EXCLUDED.channel_in_app,
      channel_email_status = EXCLUDED.channel_email_status,
      channel_push_status = EXCLUDED.channel_push_status,
      is_read = EXCLUDED.is_read,
      read_at = EXCLUDED.read_at`,
    [
      n.id,
      n.organizationId,
      n.userId,
      n.recipientRole,
      n.eventType,
      n.category,
      n.severity ?? 'info',
      n.title,
      n.message,
      n.actionRoute ?? null,
      n.entityType ?? null,
      n.entityId ?? null,
      Boolean(n.essential),
      n.dedupKey,
      n.channelInApp !== false,
      n.channelEmailStatus ?? 'disabled',
      n.channelPushStatus ?? 'disabled',
      n.senderId ?? null,
      n.senderName ?? null,
      Boolean(n.isRead),
      n.readAt ?? null,
      n.createdAt,
    ]
  );
}

async function upsertPerformanceTargetRow(
  client: PgClientLike,
  t: PerformanceTargetRecord
): Promise<void> {
  await client.query(
    `INSERT INTO public.performance_targets (
      id, organization_id, structure_id, period_type, period_key,
      target_completion_rate_pct, target_completed_goals,
      updated_by_id, updated_by_name, updated_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
    ON CONFLICT (id) DO UPDATE SET
      target_completion_rate_pct = EXCLUDED.target_completion_rate_pct,
      target_completed_goals = EXCLUDED.target_completed_goals,
      updated_by_id = EXCLUDED.updated_by_id,
      updated_by_name = EXCLUDED.updated_by_name,
      updated_at = EXCLUDED.updated_at`,
    [
      t.id,
      t.organizationId,
      t.structureId ?? null,
      t.periodType,
      t.periodKey,
      t.targetCompletionRatePct,
      Math.max(0, Math.round(t.targetCompletedGoals ?? 0)),
      t.updatedById,
      t.updatedByName,
      t.updatedAt ?? new Date().toISOString(),
    ]
  );
}

export async function executeWithTenantDomain<TResult>(
  client: PgClientLike,
  sessionCtx: DbSessionContext,
  options: {
    targetOrgId?: string;
    includeAuditLogs?: boolean;
    auditLimit?: number;
    readonly?: boolean;
    emailDispatcher?: EmailDispatcherFn;
  },
  runner: (service: FocusBackendService, db: FocusDatabaseSchema) => Promise<TResult> | TResult
): Promise<TResult> {
  if (sessionCtx.role === 'platform:platform_admin') {
    throw new ApiHttpError(
      403,
      'PLATFORM_PRIVACY_BOUNDARY_DENIED',
      'Platform Owner privacy boundary blocks internal tenant operations.'
    );
  }
  const orgId = options.targetOrgId ?? sessionCtx.organizationId;
  if (orgId !== sessionCtx.organizationId) {
    throw new ApiHttpError(
      403,
      'CROSS_ORG_ACCESS_DENIED',
      'Cross-organization access is denied by tenant RLS isolation.'
    );
  }

  const initialDb = await hydrateTenantDb(client, orgId, {
    sessionCtx,
    includeAuditLogs: options.includeAuditLogs,
    auditLimit: options.auditLimit,
  });
  const beforeSnapshot = options.readonly ? null : structuredClone(initialDb);
  const store = createEphemeralRelationalStore(initialDb);
  const service = new FocusBackendService(store, {
    emailDispatcher: options.emailDispatcher,
    ephemeralRelationalMode: true,
  });

  const result = await runner(service, initialDb);

  if (!options.readonly && beforeSnapshot) {
    await flushTenantDelta(client, beforeSnapshot, store.read());
  }

  return result;
}
