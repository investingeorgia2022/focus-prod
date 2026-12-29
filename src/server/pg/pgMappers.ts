import type {
  AdditionalSeatPurchaseRecord,
  AdminPermissionKey,
  AppDomain,
  AppRole,
  ApprovalWorkflowConfigRecord,
  AuditLogRecord,
  BenefitFundingType,
  BonusApprovalStepRecord,
  BonusAuditEventRecord,
  BonusBudgetAllocationRecord,
  BonusBudgetRecord,
  BonusCycleRecord,
  BonusDistributionRecord,
  BonusRecommendationRecord,
  BonusSettingsRecord,
  BusinessOnboardingInviteRecord,
  BusinessOnboardingInviteRedeemedEntry,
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
  EntitlementFeatureKey,
  EntitlementViolationRecord,
  FocusEventRecord,
  FocusInterruptionRecord,
  FocusSessionRecord,
  GoalMeasurementRecord,
  GoalRecord,
  GoalRevisionRecord,
  GranularPermissionKey,
  InvitationRecord,
  LiveLessonSessionRecord,
  ManagerDelegationFlags,
  NotificationPreferenceRecord,
  NotificationRecord,
  OrgAccessCodeJoinedUserEntry,
  OrgAccessCodeRecord,
  OrganizationRecord,
  PerformanceGoalRecord,
  PerformanceTargetRecord,
  PlatformPlanConfigRecord,
  PlatformSettingsRecord,
  RedemptionRecord,
  RewardCategoryRecord,
  RewardStoreItemRecord,
  SchoolGpsEventRecord,
  ServerSessionRecord,
  SmartNotificationEventType,
  SmartNotificationRecord,
  StructureUnitRecord,
  SubscriptionBillingCycle,
  SubscriptionContractRecord,
  SubscriptionHistoryRecord,
  SubscriptionPaymentRecord,
  SubscriptionPlanTier,
  SupportedCurrency,
  TaskRecord,
  TemporaryEntitlementGrantRecord,
  TenantSubscriptionRecord,
  UserAccountRecord,
  UserCustomPermissions,
  UserPreferencesRecord,
} from '../types.ts';

export type PgRow = Record<string, unknown>;

export function toIso(value: unknown, fallback = new Date(0).toISOString()): string {
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? value.toISOString() : fallback;
  }
  if (typeof value === 'string' && value.trim()) {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? new Date(ms).toISOString() : fallback;
  }
  return fallback;
}

export function toIsoOpt(value: unknown): string | undefined {
  if (!value) return undefined;
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? value.toISOString() : undefined;
  }
  if (typeof value === 'string' && value.trim()) {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? new Date(ms).toISOString() : undefined;
  }
  return undefined;
}

export function toNum(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

export function toNumOpt(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  const n = toNum(value, Number.NaN);
  return Number.isFinite(n) ? n : undefined;
}

export function toObj<T extends object>(value: unknown, fallback: T): T {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as T;
  }
  if (typeof value === 'string' && value.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(value);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as T;
      }
    } catch {
      return fallback;
    }
  }
  return fallback;
}

export function toArr<T>(value: unknown, fallback: T[] = []): T[] {
  if (Array.isArray(value)) return value as T[];
  if (typeof value === 'string' && value.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? (parsed as T[]) : fallback;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

export function normalizeLegacyPlatformName(raw: unknown): string {
  if (typeof raw !== 'string') return 'VANTA';
  const trimmed = raw.trim();
  if (!trimmed) return 'VANTA';
  const lower = trimmed.toLowerCase();
  if (lower === 'focus' || lower === 'focus rewards' || lower === 'focus platform') {
    return 'VANTA';
  }
  return trimmed;
}

export function normalizeLegacyPlanName(raw: unknown, fallback = 'VANTA Growth'): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  const matched = /^FOCUS\s+(Starter|Growth|Enterprise)$/i.exec(trimmed);
  if (matched) {
    return `VANTA ${matched[1]}`;
  }
  return trimmed;
}

export function normalizeLegacyOrgName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (trimmed === 'FOCUS Platform Administration') return 'VANTA Platform Administration';
  if (trimmed === 'Global FOCUS Governance') return 'Global VANTA Governance';
  return trimmed;
}

export function rowToPlatformSettings(row: PgRow): PlatformSettingsRecord {
  return {
    schemaVersion: toNum(row.schema_version, 1),
    rootSuperAdminUserId: typeof row.root_super_admin_user_id === 'string' ? row.root_super_admin_user_id : undefined,
    officialRootOwnerEmail: typeof row.official_root_owner_email === 'string' ? row.official_root_owner_email : 'noamiosefi@gmail.com',
    officialRootOwnerName: typeof row.official_root_owner_name === 'string' ? row.official_root_owner_name : 'Noam Iosefi',
    officialRootOwnerIdentificationCode:
      typeof row.official_root_owner_identification_code === 'string'
        ? row.official_root_owner_identification_code
        : 'ioni2010',
    platformName: normalizeLegacyPlatformName(row.platform_name),
    supportEmail: typeof row.support_email === 'string' ? row.support_email : 'support@focusrewards.com',
    allowAdditionalSuperAdmins: row.allow_additional_super_admins !== false,
    requireStepUpForSensitiveActions: row.require_step_up_for_sensitive_actions !== false,
    defaultSeatLimit: toNum(row.default_seat_limit, 100),
    sessionTtlDays: toNum(row.session_ttl_days, 7),
    trialEnabled: row.trial_enabled !== false,
    defaultTrialDays: toNum(row.default_trial_days, 14),
    trialDefaultPlanTier: (row.trial_default_plan_tier as SubscriptionPlanTier) || 'growth',
    trialSeatLimit: toNum(row.trial_seat_limit, 25),
    allowManagerToAdminPromotion: row.allow_manager_to_admin_promotion !== false,
    defaultLanguage: (row.default_language as 'en' | 'he' | 'ka') || 'en',
    globalNotificationBanner: typeof row.global_notification_banner === 'string' ? row.global_notification_banner : undefined,
    allowSelfServeSignup: row.allow_self_serve_signup !== false,
    requireEmailVerification: Boolean(row.require_email_verification),
    mfaPolicy: (row.mfa_policy as PlatformSettingsRecord['mfaPolicy']) || 'required_for_admins',
    dataRetentionDays: toNum(row.data_retention_days, 365),
    featureControls: toObj(row.feature_controls, {}),
    lastMigratedAt: toIsoOpt(row.last_migrated_at),
  };
}

export function rowToPlatformPlan(row: PgRow): PlatformPlanConfigRecord {
  return {
    tier: row.tier as SubscriptionPlanTier,
    name: normalizeLegacyPlanName(row.name, ''),
    monthlyPriceUsd: toNum(row.monthly_price_usd, 0),
    annualPriceUsd: toNumOpt(row.annual_price_usd),
    includedSeats: toNum(row.included_seats, 25),
    maxTeams: row.max_teams === null || row.max_teams === undefined ? null : toNum(row.max_teams, 1),
    allowsAdditionalSeats: Boolean(row.allows_additional_seats),
    perExtraSeatUsd: toNum(row.per_extra_seat_usd, 0),
    features: toArr<EntitlementFeatureKey>(row.features, []),
    active: row.active !== false,
    highlights: toArr<string>(row.highlights, []),
    updatedAt: toIsoOpt(row.updated_at),
    updatedById: typeof row.updated_by_id === 'string' ? row.updated_by_id : undefined,
  };
}

export function rowToOrganization(row: PgRow): OrganizationRecord {
  const settings = toObj<Record<string, unknown>>(row.settings, {});
  return {
    id: String(row.id),
    name: normalizeLegacyOrgName(row.name),
    domain: row.domain === 'school' ? 'school' : 'work',
    ageGroupTier: (row.age_group_tier as OrganizationRecord['ageGroupTier']) ?? 'university_adult',
    tagline: typeof row.tagline === 'string' ? row.tagline : '',
    logoUrl: typeof row.logo_url === 'string' ? row.logo_url : undefined,
    customSubdomain: typeof row.custom_subdomain === 'string' ? row.custom_subdomain : undefined,
    countryCode: typeof row.country_code === 'string' ? row.country_code : 'IL',
    currency: (row.currency as SupportedCurrency) || 'USD',
    timezone: typeof row.timezone === 'string' ? row.timezone : 'Asia/Jerusalem',
    adminName: typeof row.admin_name === 'string' ? row.admin_name : undefined,
    adminEmail: typeof row.admin_email === 'string' ? row.admin_email : undefined,
    contactPhone: typeof row.contact_phone === 'string' ? row.contact_phone : undefined,
    brandAccent: typeof row.brand_accent === 'string' ? row.brand_accent : '#1E3A5F',
    subscriptionPlan: normalizeLegacyPlanName(row.subscription_plan, 'VANTA Growth'),
    subscriptionStatus: (row.subscription_status as OrganizationRecord['subscriptionStatus']) || 'active',
    seatLimit: toNum(row.seat_limit, 50),
    monthlyPriceEstimate: toNum(row.monthly_price_estimate, 0),
    accessBlocked: Boolean(row.access_blocked),
    workSchedule: toObj<OrganizationRecord['workSchedule'] & object>(row.work_schedule, {
      workDays: [1, 2, 3, 4, 5],
      startTime: '09:00',
      endTime: '17:30',
      enforceSchedule: false,
    }),
    geofenceConfig: row.geofence
      ? toObj(row.geofence, undefined as unknown as NonNullable<OrganizationRecord['geofenceConfig']>)
      : undefined,
    pointsConfig: toObj(row.points_config, {
      pointsPerMinute: 1,
      dailyGoalBonus: 20,
      welcomeBonus: 0,
      requireReasonOnDeduct: true,
    }),
    rewardBudget: row.reward_budget
      ? toObj(row.reward_budget, undefined as unknown as NonNullable<OrganizationRecord['rewardBudget']>)
      : undefined,
    securityConfig: toObj(row.security_config, {
      allowSelfRegistration: settings.allowSelfRegistration !== false,
      sessionLockEnforced: true,
      strictPrivacyD308: true,
    }),
    featuresConfig: row.features_config
      ? toObj(row.features_config, undefined as unknown as NonNullable<OrganizationRecord['featuresConfig']>)
      : undefined,
    interruptionPolicy: toObj(row.interruption_policy, {
      mode: 'pause_and_register',
      gracePeriodSeconds: 45,
      maxInterruptionsPerSession: 3,
      autoCloseOnExceeded: false,
    }),
    createdAt: toIso(row.created_at),
  };
}

export function rowToUser(row: PgRow): UserAccountRecord {
  const defaultPrefs: UserPreferencesRecord = {
    dailyGoalMinutes: 60,
    weeklyGoalMinutes: 300,
    gentleBreakReminder: true,
    dailyGoalCelebration: false,
    weeklyDigestSummary: true,
    calmVisualDefault: false,
  };
  const prefs = toObj<UserPreferencesRecord>(row.preferences, defaultPrefs);
  const structureIds = toArr<string>(row.structure_ids, []);
  const primaryStructureId =
    typeof row.structure_id === 'string' && row.structure_id
      ? row.structure_id
      : structureIds[0];

  return {
    id: String(row.id),
    email: String(row.email).toLowerCase(),
    passwordHash: String(row.password_hash ?? ''),
    displayName: String(row.display_name),
    identificationCode: typeof row.identification_code === 'string' ? row.identification_code : undefined,
    phoneNumber: typeof row.phone_number === 'string' ? row.phone_number : undefined,
    domain: row.domain as AppDomain,
    organizationId: String(row.organization_id),
    role: row.role as AppRole,
    isRootSuperAdmin: Boolean(row.is_root_super_admin),
    structureId: primaryStructureId,
    adminPermissions: row.admin_permissions ? toArr<AdminPermissionKey>(row.admin_permissions, []) : undefined,
    customPermissions: row.custom_permissions
      ? toObj<UserCustomPermissions>(row.custom_permissions, { granted: [], restricted: [] })
      : undefined,
    status: (row.status as UserAccountRecord['status']) || 'active',
    mustSetPassword: Boolean(row.must_set_password),
    invitedAt: toIsoOpt(row.invited_at),
    emailVerified: Boolean(row.email_verified),
    emailVerifiedAt: toIsoOpt(row.email_verified_at),
    mfaEnabled: Boolean(row.mfa_enabled),
    mfaSecretEncrypted: typeof row.mfa_secret_encrypted === 'string' ? row.mfa_secret_encrypted : undefined,
    mfaPendingSecretEncrypted:
      typeof row.mfa_pending_secret_encrypted === 'string' ? row.mfa_pending_secret_encrypted : undefined,
    mfaBackupCodeHashes: toArr<string>(row.mfa_backup_code_hashes, []),
    mfaLastUsedStep: toNumOpt(row.mfa_last_used_step),
    mfaEnrolledAt: toIsoOpt(row.mfa_enrolled_at),
    coinsBalance: toNum(row.focus_coins, 0),
    lifetimeCoinsEarned: toNum(row.lifetime_coins, 0),
    streakDays: toNum(row.streak_days, 0),
    todayFocusedMinutes: toNum(row.today_focused_minutes, 0),
    weeklyFocusedMinutes: toNum(row.weekly_focused_minutes, 0),
    monthlyFocusedMinutes: toNum(row.monthly_focused_minutes, 0),
    xpPoints: toNum(row.xp_points, 0),
    level: toNum(row.level, 1),
    loyaltyTier: (row.loyalty_tier as UserAccountRecord['loyaltyTier']) ?? undefined,
    parentalConsentConfirmed: Boolean(row.parental_consent_confirmed),
    lastGpsVerification: row.last_gps_verification
      ? toObj(row.last_gps_verification, undefined as unknown as NonNullable<UserAccountRecord['lastGpsVerification']>)
      : undefined,
    preferences: { ...defaultPrefs, ...prefs },
    createdAt: toIso(row.created_at),
  };
}

export function rowToSession(row: PgRow): ServerSessionRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    organizationId: String(row.organization_id),
    domain: (row.domain as AppDomain) || 'work',
    role: row.role as AppRole,
    rememberMe: Boolean(row.remember_me),
    createdAt: toIso(row.created_at),
    expiresAt: toIso(row.expires_at),
    absoluteExpiresAt: toIsoOpt(row.absolute_expires_at),
    renewedAt: toIsoOpt(row.renewed_at),
    lastSeenAt: toIsoOpt(row.last_seen_at),
    stepUpVerifiedUntil: toIsoOpt(row.step_up_verified_until),
    revokedAt: toIsoOpt(row.revoked_at),
    revokedReason: typeof row.revocation_reason === 'string' ? row.revocation_reason : undefined,
  };
}

export function rowToInvitation(row: PgRow): InvitationRecord {
  return {
    id: String(row.id),
    tokenHash: String(row.token_hash),
    userId: String(row.user_id),
    organizationId: String(row.organization_id),
    email: String(row.email),
    role: row.role as AppRole,
    structureId: typeof row.structure_id === 'string' ? row.structure_id : undefined,
    adminPermissions: row.admin_permissions ? toArr<AdminPermissionKey>(row.admin_permissions, []) : undefined,
    status: (row.status as InvitationRecord['status']) || 'pending',
    createdById: String(row.created_by_id),
    createdAt: toIso(row.created_at),
    expiresAt: toIso(row.expires_at),
    usedAt: toIsoOpt(row.used_at),
    revokedAt: toIsoOpt(row.revoked_at),
    revokedById: typeof row.revoked_by_id === 'string' ? row.revoked_by_id : undefined,
  };
}

export function rowToOrgAccessCode(row: PgRow): OrgAccessCodeRecord {
  const role = (row.assigned_role || row.target_role) as 'work:manager' | 'work:employee';
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    codeType: (row.code_type as 'manager' | 'employee') || (role === 'work:manager' ? 'manager' : 'employee'),
    codeHash: String(row.code_hash),
    codeEncrypted: typeof row.code_encrypted === 'string' ? row.code_encrypted : undefined,
    codePreview: String(row.code_preview ?? ''),
    label: String(row.label ?? ''),
    assignedRole: role,
    structureId: typeof row.structure_id === 'string' ? row.structure_id : undefined,
    presetPermissions: toArr<GranularPermissionKey>(row.preset_permissions, []),
    delegation: row.delegation ? toObj<ManagerDelegationFlags>(row.delegation, {} as ManagerDelegationFlags) : undefined,
    permissionTemplateId: typeof row.permission_template_id === 'string' ? row.permission_template_id : undefined,
    maxUses: toNum(row.max_uses, 1),
    usedCount: toNum(row.used_count, 0),
    joinedUsers: toArr<OrgAccessCodeJoinedUserEntry>(row.joined_users, []),
    status: (row.status as OrgAccessCodeRecord['status']) || 'active',
    expiresAt: toIso(row.expires_at),
    createdById: String(row.created_by_id),
    createdByName: String(row.created_by_name ?? ''),
    createdAt: toIso(row.created_at),
    revokedAt: toIsoOpt(row.revoked_at),
    revokedById: typeof row.revoked_by_id === 'string' ? row.revoked_by_id : undefined,
  };
}

export function rowToBusinessOnboardingInvite(row: PgRow): BusinessOnboardingInviteRecord {
  return {
    id: String(row.id),
    codeHash: String(row.code_hash),
    tokenHash: String(row.token_hash),
    codeEncrypted: typeof row.code_encrypted === 'string' ? row.code_encrypted : undefined,
    tokenEncrypted: typeof row.token_encrypted === 'string' ? row.token_encrypted : undefined,
    codePreview: String(row.code_preview ?? ''),
    targetOrganizationId: typeof row.target_organization_id === 'string' ? row.target_organization_id : undefined,
    targetOrganizationName: typeof row.target_organization_name === 'string' ? row.target_organization_name : undefined,
    intendedCompanyName: typeof row.intended_company_name === 'string' ? row.intended_company_name : undefined,
    intendedEmail: typeof row.intended_email === 'string' ? row.intended_email : undefined,
    planTier: typeof row.plan_tier === 'string' ? (row.plan_tier as SubscriptionPlanTier) : undefined,
    seatLimit: toNumOpt(row.seat_limit),
    maxUses: toNum(row.max_uses, 1),
    usedCount: toNum(row.used_count, 0),
    redeemedRegistrations: toArr<BusinessOnboardingInviteRedeemedEntry>(row.redeemed_registrations, []),
    status: (row.status as BusinessOnboardingInviteRecord['status']) || 'pending',
    expiresAt: toIso(row.expires_at),
    createdById: String(row.created_by_id),
    createdByName: String(row.created_by_name ?? ''),
    createdAt: toIso(row.created_at),
    revokedAt: toIsoOpt(row.revoked_at),
    revokedById: typeof row.revoked_by_id === 'string' ? row.revoked_by_id : undefined,
    notes: typeof row.notes === 'string' ? row.notes : undefined,
  };
}

export function rowToStructure(row: PgRow): StructureUnitRecord {
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    domain: (row.domain as 'school' | 'work') || 'work',
    name: String(row.name),
    structureType: row.structure_type as StructureUnitRecord['structureType'],
    gradeLabel: typeof row.grade_label === 'string' ? row.grade_label : undefined,
    sectionLabel: typeof row.section_label === 'string' ? row.section_label : undefined,
    parentBranchId: typeof row.parent_branch_id === 'string' ? row.parent_branch_id : undefined,
    leadUserId: typeof row.lead_user_id === 'string' ? row.lead_user_id : undefined,
    active: row.active !== false,
    participantCount: toNum(row.participant_count, 0),
    weeklyAggregateMinutes: toNum(row.weekly_aggregate_minutes, 0),
    goalParticipationRate: toNum(row.goal_participation_rate, 0),
    healthyBreakRate: toNum(row.healthy_break_rate, 0),
    createdAt: toIso(row.created_at),
  };
}

export function rowToFocusSession(row: PgRow): FocusSessionRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    organizationId: String(row.organization_id),
    domain: (row.domain as 'school' | 'work') || 'work',
    structureId: typeof row.structure_id === 'string' ? row.structure_id : undefined,
    sessionMode: (row.session_mode as FocusSessionRecord['sessionMode']) || 'focus',
    taskId: typeof row.task_id === 'string' ? row.task_id : undefined,
    goalId: typeof row.goal_id === 'string' ? row.goal_id : undefined,
    lessonSlotId: typeof row.lesson_slot_id === 'string' ? row.lesson_slot_id : undefined,
    lessonSubject: typeof row.lesson_subject === 'string' ? row.lesson_subject : undefined,
    liveLessonId: typeof row.live_lesson_id === 'string' ? row.live_lesson_id : undefined,
    targetDurationSeconds: toNum(row.target_duration_seconds, 1500),
    elapsedFocusedSeconds: toNum(row.elapsed_seconds, 0),
    startedAt: toIso(row.started_at),
    lastResumedAt: toIsoOpt(row.last_resumed_at),
    lastSyncedAt: toIso(row.last_synced_at ?? row.started_at),
    endedAt: toIsoOpt(row.completed_at),
    status: row.status as FocusSessionRecord['status'],
    gpsVerifiedAtStart: typeof row.gps_verified_at_start === 'boolean' ? row.gps_verified_at_start : undefined,
    gpsStatus: row.gps_status as FocusSessionRecord['gpsStatus'],
    lastGpsVerifiedAt: toIsoOpt(row.last_gps_verified_at),
    lastDistanceMeters: toNumOpt(row.last_distance_meters),
    gpsOutOfBoundsStrikes: toNumOpt(row.gps_out_of_bounds_strikes),
    geofenceDisconnectReason: typeof row.geofence_disconnect_reason === 'string' ? row.geofence_disconnect_reason : undefined,
    validatedAt: toIsoOpt(row.validated_at),
    coinsAwarded: toNum(row.coins_earned, 0),
    rewardLedgerApplied: Boolean(row.reward_ledger_applied),
    interruptionCount: toNum(row.interruption_count, 0),
    totalInterruptionSeconds: toNum(row.total_interruption_seconds, 0),
    unverifiedSecondsExcluded: toNum(row.unverified_seconds_excluded, 0),
    lastInterruptedAt: toIsoOpt(row.last_interrupted_at),
    interruptions: toArr<FocusInterruptionRecord>(row.interruptions, []),
  };
}

export function rowToFocusEvent(row: PgRow): FocusEventRecord {
  return {
    id: String(row.id),
    sessionId: String(row.session_id),
    userId: String(row.user_id),
    organizationId: String(row.organization_id),
    eventType: row.event_type as FocusEventRecord['eventType'],
    occurredAt: toIso(row.occurred_at),
    note: typeof row.note === 'string' ? row.note : undefined,
  };
}

export function rowToTask(row: PgRow): TaskRecord {
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    domain: (row.domain as 'school' | 'work') || 'work',
    title: String(row.title),
    description: String(row.description ?? ''),
    scope: (row.scope as TaskRecord['scope']) || 'individual',
    assignedToUserId: typeof row.assignee_user_id === 'string' ? row.assignee_user_id : undefined,
    assignedToUserName: typeof row.assigned_to_user_name === 'string' ? row.assigned_to_user_name : undefined,
    structureId: typeof row.structure_id === 'string' ? row.structure_id : undefined,
    goalId: typeof row.goal_id === 'string' ? row.goal_id : undefined,
    createdById: String(row.created_by_id ?? ''),
    createdByName: String(row.created_by_name ?? ''),
    priority: (row.priority as TaskRecord['priority']) || 'medium',
    status: row.status as TaskRecord['status'],
    progressPct: toNum(row.progress_pct, 0),
    dueAt: toIsoOpt(row.due_at),
    requiresApproval: Boolean(row.requires_approval),
    approvedById: typeof row.approved_by_id === 'string' ? row.approved_by_id : undefined,
    approvedByName: typeof row.approved_by_name === 'string' ? row.approved_by_name : undefined,
    approvedAt: toIsoOpt(row.approved_at),
    coinReward: toNum(row.coin_reward, 0),
    coinRewardApplied: Boolean(row.coin_reward_applied),
    linkedFocusMinutes: toNum(row.linked_focus_minutes, 0),
    completedAt: toIsoOpt(row.completed_at),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at ?? row.created_at),
  };
}

export function rowToGoal(row: PgRow): GoalRecord {
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    domain: (row.domain as 'school' | 'work') || 'work',
    title: String(row.title),
    description: String(row.description ?? ''),
    scope: (row.scope as GoalRecord['scope']) || 'personal',
    ownerUserId: typeof row.owner_user_id === 'string' ? row.owner_user_id : undefined,
    structureId: typeof row.structure_id === 'string' ? row.structure_id : undefined,
    targetValue: toNum(row.target_value, 0),
    currentValue: toNum(row.current_value, 0),
    unit: (row.unit as GoalRecord['unit']) || 'minutes',
    dueAt: toIsoOpt(row.due_at),
    status: (row.status as GoalRecord['status']) || 'active',
    createdById: String(row.created_by_id),
    createdByName: String(row.created_by_name),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at ?? row.created_at),
  };
}

export function rowToChallenge(row: PgRow): ChallengeRecord {
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    domain: (row.domain as 'school' | 'work') || 'work',
    title: String(row.title),
    description: String(row.description ?? ''),
    cadence: (row.cadence as ChallengeRecord['cadence']) || 'daily',
    targetMinutesOrCount: toNum(row.target_minutes_or_count, 1),
    unit: (row.unit as ChallengeRecord['unit']) || 'minutes',
    coinReward: toNum(row.coin_reward, 0),
    createdBy: String(row.created_by),
    active: row.active !== false,
    createdAt: toIso(row.created_at),
  };
}

export function rowToStoreItem(row: PgRow): RewardStoreItemRecord {
  const meta = toObj<Record<string, unknown>>(row.metadata, {});
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    domain: (row.domain as 'school' | 'work') || 'work',
    title: String(row.title),
    description: String(row.description ?? ''),
    category: String(row.category ?? 'General'),
    coinCost: toNum(row.cost_coins, 0),
    imageUrl: String(row.image_url ?? ''),
    featured: Boolean(row.featured),
    popular: Boolean(row.popular),
    isNew: Boolean(row.is_new),
    limitedTimeLabel: typeof row.limited_time_label === 'string' ? row.limited_time_label : undefined,
    stock: row.stock === null || row.stock === undefined ? 999 : toNum(row.stock, 0),
    active: row.active !== false,
    archived: Boolean(row.archived),
    availableFrom: toIsoOpt(row.available_from),
    perUserLimit: toNumOpt(row.per_user_limit),
    targetAudience: (row.target_audience as RewardStoreItemRecord['targetAudience']) || 'all',
    allowedStructureIds: row.allowed_structure_ids ? toArr<string>(row.allowed_structure_ids, []) : undefined,
    allowedUserIds: Array.isArray(row.allowed_user_ids) ? (row.allowed_user_ids as string[]) : undefined,
    benefitType: (row.benefit_type as BenefitFundingType) || 'non_monetary_privilege',
    requiresApproval: Boolean(row.requires_approval),
    employerApproved: row.employer_approved !== false,
    employerApprovedById: typeof row.employer_approved_by_id === 'string' ? row.employer_approved_by_id : undefined,
    employerApprovedAt: toIsoOpt(row.employer_approved_at),
    recordedCostUsd: toNumOpt(row.recorded_cost_usd),
    fulfillmentType: (row.fulfillment_type as 'live' | 'preview') ?? (meta.fulfillmentType as 'live' | 'preview' | undefined),
    providerType: (row.provider_type as RewardStoreItemRecord['providerType']) ?? undefined,
    exclusive: Boolean(row.exclusive),
    redemptionTerms: typeof row.redemption_terms === 'string' ? row.redemption_terms : undefined,
    expiresAt: toIsoOpt(row.expires_at),
    customEdited: Boolean(row.custom_edited),
    replacedFromId: typeof row.replaced_from_id === 'string' ? row.replaced_from_id : undefined,
    replacedById: typeof row.replaced_by_id === 'string' ? row.replaced_by_id : undefined,
    updatedAt: toIsoOpt(row.updated_at),
    updatedBy: typeof row.updated_by === 'string' ? row.updated_by : undefined,
    createdAt: toIso(row.created_at),
  };
}

export function rowToRewardCategory(row: PgRow): RewardCategoryRecord {
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    slug: String(row.slug),
    name: String(row.name),
    description: String(row.description ?? ''),
    defaultImageUrl: typeof row.default_image_url === 'string' ? row.default_image_url : undefined,
    defaultFundingType: (row.default_funding_type as BenefitFundingType) ?? undefined,
    requiresOwnerApproval: Boolean(row.requires_owner_approval),
    isDefault: Boolean(row.is_default),
    active: row.active !== false,
    sortOrder: toNum(row.sort_order, 100),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at ?? row.created_at),
  };
}

export function rowToRedemption(row: PgRow): RedemptionRecord {
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    domain: (row.domain as 'school' | 'work') || 'work',
    userId: String(row.user_id),
    userName: String(row.user_name ?? ''),
    structureId: typeof row.structure_id === 'string' ? row.structure_id : undefined,
    structureName: typeof row.structure_name === 'string' ? row.structure_name : undefined,
    rewardId: String(row.reward_id),
    rewardTitle: String(row.reward_title ?? ''),
    rewardImageUrl: String(row.reward_image_url ?? ''),
    category: typeof row.category === 'string' ? row.category : undefined,
    benefitType: (row.benefit_type as BenefitFundingType) ?? undefined,
    requiresApproval: Boolean(row.requires_approval),
    recordedCostUsd: toNumOpt(row.recorded_cost_usd),
    coinCost: toNum(row.cost_coins, 0),
    status: row.status as RedemptionRecord['status'],
    redemptionCode: String(row.redemption_code ?? ''),
    idempotencyKey: typeof row.idempotency_key === 'string' ? row.idempotency_key : undefined,
    requestedAt: toIso(row.requested_at ?? row.created_at),
    resolvedAt: toIsoOpt(row.resolved_at),
    resolvedBy: typeof row.resolved_by === 'string' ? row.resolved_by : undefined,
  };
}

export function rowToLedgerEntry(row: PgRow): CoinLedgerRecord {
  const amount = toNum(row.amount, 0);
  const entryType = (row.entry_type as 'credit' | 'debit') || (amount >= 0 ? 'credit' : 'debit');
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    domain: (row.domain as 'school' | 'work') || 'work',
    userId: String(row.user_id),
    userName: String(row.user_name ?? ''),
    entryType,
    source: (row.source as CoinLedgerRecord['source']) || (row.tx_type as CoinLedgerRecord['source']) || 'focus_session',
    amount,
    reason: String(row.reason ?? ''),
    actorId: String(row.actor_id ?? row.user_id),
    actorName: String(row.actor_name ?? row.user_name ?? ''),
    goalId: typeof row.goal_id === 'string' ? row.goal_id : undefined,
    goalTitle: typeof row.goal_title === 'string' ? row.goal_title : undefined,
    goalAssignmentId: typeof row.goal_assignment_id === 'string' ? row.goal_assignment_id : undefined,
    createdAt: toIso(row.created_at),
  };
}

export function rowToNotification(row: PgRow): NotificationRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    organizationId: String(row.organization_id),
    title: String(row.title),
    message: String(row.message),
    kind: (row.kind as NotificationRecord['kind']) || 'system',
    read: Boolean(row.read),
    createdAt: toIso(row.created_at),
  };
}

export function rowToSubscription(row: PgRow): TenantSubscriptionRecord {
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    organizationName: normalizeLegacyOrgName(row.organization_name),
    domain: (row.domain as 'school' | 'work') || 'work',
    adminUserId: typeof row.admin_user_id === 'string' ? row.admin_user_id : '',
    adminName: String(row.admin_name ?? ''),
    contactEmail: String(row.contact_email ?? ''),
    contactPhone: typeof row.contact_phone === 'string' ? row.contact_phone : '',
    planTier: row.plan_tier as SubscriptionPlanTier,
    planName: normalizeLegacyPlanName(row.plan_name, ''),
    status: row.status as TenantSubscriptionRecord['status'],
    paymentStatus: row.payment_status as TenantSubscriptionRecord['paymentStatus'],
    billingCycle: (row.billing_cycle as SubscriptionBillingCycle) || 'monthly',
    seatLimit: toNum(row.seat_limit, 25),
    includedSeats: toNumOpt(row.included_seats),
    additionalPurchasedSeats: toNumOpt(row.additional_purchased_seats),
    monthlyPriceUsd: toNum(row.monthly_price_usd, 0),
    contractPriceUsd: toNum(row.contract_price_usd, 0),
    currency: (row.currency as SupportedCurrency) || 'USD',
    outstandingBalanceUsd: toNum(row.outstanding_balance_usd, 0),
    isTrial: Boolean(row.is_trial),
    trialStartedAt: toIsoOpt(row.trial_started_at),
    trialEndsAt: toIsoOpt(row.trial_ends_at),
    startDate: toIso(row.start_date),
    endDate: toIso(row.end_date),
    originalStartDate: toIso(row.original_start_date ?? row.start_date),
    autoRenew: row.auto_renew !== false,
    manualRenewalRequired: Boolean(row.manual_renewal_required),
    scheduledCancellationDate: toIsoOpt(row.scheduled_cancellation_date),
    gracePeriodDays: toNum(row.grace_period_days, 7),
    gracePeriodEndsAt: toIsoOpt(row.grace_period_ends_at),
    accessBlocked: Boolean(row.access_blocked),
    blockWhenUnpaid: Boolean(row.block_when_unpaid),
    expirationNotificationsEnabled: row.expiration_notifications_enabled !== false,
    notifiedThresholdsDays: toArr<number>(row.notified_thresholds_days, []),
    lastPaymentDate: toIsoOpt(row.last_payment_date),
    nextBillingDate: toIsoOpt(row.next_billing_date),
    paymentProvider: (row.payment_provider as TenantSubscriptionRecord['paymentProvider']) ?? undefined,
    providerCustomerId: typeof row.provider_customer_id === 'string' ? row.provider_customer_id : undefined,
    providerSubscriptionId: typeof row.provider_subscription_id === 'string' ? row.provider_subscription_id : undefined,
    failedPaymentRetries: toNumOpt(row.failed_payment_retries),
    nextPaymentRetryAt: toIsoOpt(row.next_payment_retry_at),
    scheduledPlanChange: row.scheduled_plan_change
      ? toObj(row.scheduled_plan_change, undefined as unknown as NonNullable<TenantSubscriptionRecord['scheduledPlanChange']>)
      : undefined,
    pendingUpgrade: row.pending_upgrade
      ? toObj(row.pending_upgrade, undefined as unknown as NonNullable<TenantSubscriptionRecord['pendingUpgrade']>)
      : undefined,
    lastEntitlementVerifiedAt: toIsoOpt(row.last_entitlement_verified_at),
    suspensionReason: typeof row.suspension_reason === 'string' ? row.suspension_reason : undefined,
    cancellationReason: typeof row.cancellation_reason === 'string' ? row.cancellation_reason : undefined,
    invitedByPlatformCodeId: typeof row.invited_by_platform_code_id === 'string' ? row.invited_by_platform_code_id : undefined,
    notes: typeof row.notes === 'string' ? row.notes : undefined,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at ?? row.created_at),
  };
}

export function rowToSubscriptionPayment(row: PgRow): SubscriptionPaymentRecord {
  return {
    id: String(row.id),
    subscriptionId: String(row.subscription_id),
    organizationId: String(row.organization_id),
    amountUsd: toNum(row.amount_usd, 0),
    currency: (row.currency as SupportedCurrency) || 'USD',
    status: row.status as SubscriptionPaymentRecord['status'],
    billingPeriodStart: toIso(row.billing_period_start ?? row.created_at),
    billingPeriodEnd: toIso(row.billing_period_end ?? row.created_at),
    dueDate: toIso(row.due_date ?? row.created_at),
    paidAt: toIsoOpt(row.paid_at),
    method: ((row.method || row.payment_method || 'card') as SubscriptionPaymentRecord['method']),
    provider: (row.provider as SubscriptionPaymentRecord['provider']) ?? undefined,
    providerTransactionId: typeof row.provider_transaction_id === 'string' ? row.provider_transaction_id : undefined,
    receiptUrl: typeof row.receipt_url === 'string' ? row.receipt_url : undefined,
    invoiceNumber: String(row.invoice_number ?? row.id),
    recordedById: String(row.recorded_by_id ?? 'system'),
    recordedByName: String(row.recorded_by_name ?? 'System'),
    notes: typeof row.notes === 'string' ? row.notes : undefined,
    createdAt: toIso(row.created_at),
  };
}

export function rowToSubscriptionContract(row: PgRow): SubscriptionContractRecord {
  return {
    id: String(row.id),
    subscriptionId: String(row.subscription_id),
    organizationId: String(row.organization_id),
    version: toNum(row.version, 1),
    planName: normalizeLegacyPlanName(row.plan_name, ''),
    billingCycle: (row.billing_cycle as SubscriptionBillingCycle) || 'monthly',
    priceMonthlyUsd: toNum(row.price_monthly_usd, 0),
    contractTotalUsd: toNum(row.contract_total_usd, 0),
    seatLimit: toNum(row.seat_limit, 25),
    startDate: toIso(row.start_date),
    endDate: toIso(row.end_date),
    autoRenew: row.auto_renew !== false,
    manualRenewalRequired: Boolean(row.manual_renewal_required),
    gracePeriodDays: toNum(row.grace_period_days, 7),
    status: row.status as SubscriptionContractRecord['status'],
    termsSummary: String(row.terms_summary ?? ''),
    createdById: String(row.created_by_id),
    createdByName: String(row.created_by_name ?? ''),
    createdAt: toIso(row.created_at),
  };
}

export function rowToSubscriptionHistory(row: PgRow): SubscriptionHistoryRecord {
  return {
    id: String(row.id),
    subscriptionId: String(row.subscription_id),
    organizationId: String(row.organization_id),
    organizationName: String(row.organization_name ?? ''),
    action: row.action as SubscriptionHistoryRecord['action'],
    actorId: String(row.actor_id),
    actorName: String(row.actor_name ?? ''),
    actorRole: row.actor_role as AppRole,
    reason: String(row.reason ?? ''),
    previousValues: row.previous_values ? toObj(row.previous_values, {}) : undefined,
    newValues: row.new_values ? toObj(row.new_values, {}) : undefined,
    createdAt: toIso(row.created_at),
  };
}

export function rowToTemporaryGrant(row: PgRow): TemporaryEntitlementGrantRecord {
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    organizationName: String(row.organization_name),
    featureKey: typeof row.feature_key === 'string' ? (row.feature_key as EntitlementFeatureKey) : undefined,
    extraSeats: toNumOpt(row.extra_seats),
    reason: String(row.reason ?? ''),
    grantedById: String(row.granted_by_id),
    grantedByName: String(row.granted_by_name ?? ''),
    createdAt: toIso(row.created_at),
    expiresAt: toIso(row.expires_at),
    revokedAt: toIsoOpt(row.revoked_at),
    revokedById: typeof row.revoked_by_id === 'string' ? row.revoked_by_id : undefined,
    revokedReason: typeof row.revoked_reason === 'string' ? row.revoked_reason : undefined,
    status: row.status as TemporaryEntitlementGrantRecord['status'],
  };
}

export function rowToSeatPurchase(row: PgRow): AdditionalSeatPurchaseRecord {
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    subscriptionId: String(row.subscription_id),
    seatDelta: toNum(row.seat_delta, 1),
    unitPriceUsd: toNum(row.unit_price_usd, 0),
    totalAmountUsd: toNum(row.total_amount_usd, 0),
    billingCycle: (row.billing_cycle as SubscriptionBillingCycle) || 'monthly',
    paymentStatus: row.payment_status as AdditionalSeatPurchaseRecord['paymentStatus'],
    provider: (row.provider as AdditionalSeatPurchaseRecord['provider']) ?? undefined,
    providerTransactionId: typeof row.provider_transaction_id === 'string' ? row.provider_transaction_id : undefined,
    activatedAt: toIsoOpt(row.activated_at),
    authorizedById: typeof row.authorized_by_id === 'string' ? row.authorized_by_id : undefined,
    authorizedByName: typeof row.authorized_by_name === 'string' ? row.authorized_by_name : undefined,
    reason: typeof row.reason === 'string' ? row.reason : undefined,
    createdAt: toIso(row.created_at),
  };
}

export function rowToEntitlementViolation(row: PgRow): EntitlementViolationRecord {
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    organizationName: String(row.organization_name ?? ''),
    affectedFeature: String(row.affected_feature ?? ''),
    expectedEntitlement: String(row.expected_entitlement ?? ''),
    actualAttemptOrDiscrepancy: String(row.actual_attempt_or_discrepancy ?? ''),
    severity: row.severity as EntitlementViolationRecord['severity'],
    detectionSource: (row.detection_source as EntitlementViolationRecord['detectionSource']) || 'api_guard',
    actorUserId: typeof row.actor_user_id === 'string' ? row.actor_user_id : undefined,
    actorRole: typeof row.actor_role === 'string' ? (row.actor_role as AppRole) : undefined,
    createdAt: toIso(row.created_at),
    resolutionStatus: (row.resolution_status as 'open' | 'resolved') || 'open',
    resolvedById: typeof row.resolved_by_id === 'string' ? row.resolved_by_id : undefined,
    resolvedByName: typeof row.resolved_by_name === 'string' ? row.resolved_by_name : undefined,
    resolvedAt: toIsoOpt(row.resolved_at),
    resolutionNote: typeof row.resolution_note === 'string' ? row.resolution_note : undefined,
  };
}

export function rowToDepartmentBudget(row: PgRow): DepartmentBudgetAllocationRecord {
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    structureId: String(row.structure_id),
    structureName: String(row.structure_name),
    monthlyCoinBudget: toNum(row.monthly_coin_budget, 0),
    monthlyCashBudgetUsd: toNum(row.monthly_cash_budget_usd, 0),
    alertThresholdPct: toNum(row.alert_threshold_pct, 80),
    updatedById: String(row.updated_by_id),
    updatedByName: String(row.updated_by_name),
    updatedAt: toIso(row.updated_at),
  };
}

export function rowToEnterpriseSla(row: PgRow): EnterpriseSlaConfigRecord {
  return {
    organizationId: String(row.organization_id),
    responseTargetHours: toNum(row.response_target_hours, 24),
    uptimeCommitmentPct: toNum(row.uptime_commitment_pct, 99.9),
    dedicatedSupportChannel: String(row.dedicated_support_channel ?? ''),
    escalationEmail: String(row.escalation_email ?? ''),
    escalationNotes: typeof row.escalation_notes === 'string' ? row.escalation_notes : undefined,
    updatedById: String(row.updated_by_id),
    updatedByName: String(row.updated_by_name),
    updatedAt: toIso(row.updated_at),
  };
}

export function rowToApprovalWorkflow(row: PgRow): ApprovalWorkflowConfigRecord {
  return {
    organizationId: String(row.organization_id),
    enabled: row.enabled !== false,
    autoApproveBelowCoins: toNum(row.auto_approve_below_coins, 0),
    requireManagerApproval: row.require_manager_approval !== false,
    requireOwnerApprovalAboveCoins: toNum(row.require_owner_approval_above_coins, 1000),
    approverRoles: toArr<AppRole>(row.approver_roles, ['work:owner', 'work:manager']),
    updatedById: String(row.updated_by_id),
    updatedByName: String(row.updated_by_name),
    updatedAt: toIso(row.updated_at),
  };
}

export function rowToTimetable(row: PgRow): ClassTimetableRecord {
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    classStructureId: String(row.class_structure_id),
    className: String(row.class_name),
    gradeLabel: String(row.grade_label ?? ''),
    sectionLabel: String(row.section_label ?? ''),
    name: String(row.name),
    active: row.active !== false,
    academicTerm: typeof row.academic_term === 'string' ? row.academic_term : undefined,
    slots: toArr(row.slots, []),
    temporaryOverrides: toArr(row.temporary_overrides, []),
    updatedById: String(row.updated_by_id),
    updatedByName: String(row.updated_by_name),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

export function rowToLiveLesson(row: PgRow): LiveLessonSessionRecord {
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    classStructureId: String(row.class_structure_id),
    className: String(row.class_name),
    timetableId: String(row.timetable_id),
    slotId: String(row.slot_id ?? ''),
    subject: String(row.subject),
    teacherUserId: String(row.teacher_user_id),
    teacherName: String(row.teacher_name),
    dateKey: String(row.date_key),
    scheduledStartTime: String(row.scheduled_start_time),
    scheduledEndTime: String(row.scheduled_end_time),
    status: row.status as LiveLessonSessionRecord['status'],
    startedAt: toIso(row.started_at),
    endedAt: toIsoOpt(row.ended_at),
    attendance: toArr(row.attendance, []),
    suspiciousNotes: toArr(row.suspicious_notes, []),
  };
}

export function rowToSchoolGpsEvent(row: PgRow): SchoolGpsEventRecord {
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    userId: String(row.user_id),
    userName: String(row.user_name),
    classStructureId: typeof row.class_structure_id === 'string' ? row.class_structure_id : undefined,
    className: typeof row.class_name === 'string' ? row.class_name : undefined,
    sessionId: typeof row.session_id === 'string' ? row.session_id : undefined,
    liveLessonId: typeof row.live_lesson_id === 'string' ? row.live_lesson_id : undefined,
    eventType: row.event_type as SchoolGpsEventRecord['eventType'],
    reason: String(row.reason),
    distanceMeters: toNumOpt(row.distance_meters),
    accuracyMeters: toNumOpt(row.accuracy_meters),
    approvedRadiusMeters: toNumOpt(row.approved_radius_meters),
    occurredAt: toIso(row.occurred_at),
  };
}

export function rowToAuditLog(row: PgRow): AuditLogRecord {
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    domain: (row.domain as AppDomain) || 'work',
    actorId: String(row.actor_id),
    actorEmail: typeof row.actor_email === 'string' ? row.actor_email : undefined,
    actorRole: row.actor_role as AppRole,
    action: String(row.action),
    resourceType: typeof row.resource_type === 'string' ? row.resource_type : undefined,
    targetId: typeof row.target_id === 'string' ? row.target_id : undefined,
    summary: String(row.summary),
    securityContext: row.security_context
      ? toObj(row.security_context, undefined as unknown as NonNullable<AuditLogRecord['securityContext']>)
      : undefined,
    sequence: toNumOpt(row.sequence_no),
    prevHash: typeof row.prev_hash === 'string' ? row.prev_hash : undefined,
    entryHash: typeof row.entry_hash === 'string' ? row.entry_hash : undefined,
    createdAt: toIso(row.created_at),
  };
}

// ============================================================================
// Bonus Management Mappers
// ============================================================================

export function rowToBonusSettings(row: PgRow): BonusSettingsRecord {
  return {
    organizationId: String(row.organization_id),
    defaultStrategy: row.default_strategy as BonusSettingsRecord['defaultStrategy'],
    combinationWeights: toObj(row.combination_weights, {
      goalAchievementPct: 50,
      individualImprovementPct: 25,
      businessResultsPct: 25,
    }),
    requireManagerReview: row.require_manager_review !== false,
    requireHrReview: Boolean(row.require_hr_review),
    hrReviewerUserIds: toArr<string>(row.hr_reviewer_user_ids, []),
    requireFinalOwnerApproval: row.require_final_owner_approval !== false,
    significantChangeThresholdPct: toNum(row.significant_change_threshold_pct, 15),
    maxAchievementCapPct: toNum(row.max_achievement_cap_pct, 150),
    requireQualitativeReviewer: row.require_qualitative_reviewer !== false,
    allowFocusSessionsAsCriterion: row.allow_focus_sessions_as_criterion !== false,
    retentionDays: toNum(row.retention_days, 2555),
    payrollIntegration: toObj<BonusSettingsRecord['payrollIntegration']>(row.payroll_integration, {
      configured: false,
      webhookEndpointConfigured: false,
      exportFormatDefault: 'csv',
    }),
    updatedById: String(row.updated_by_id),
    updatedByName: String(row.updated_by_name),
    updatedAt: toIso(row.updated_at),
  };
}

export function rowToBonusBudget(row: PgRow): BonusBudgetRecord {
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    periodMonth: String(row.period_month),
    fiscalQuarter: String(row.fiscal_quarter),
    fiscalYear: toNum(row.fiscal_year, new Date().getFullYear()),
    currency: (row.currency as SupportedCurrency) || 'USD',
    monthlyLimit: toNum(row.monthly_limit, 0),
    quarterlyLimit: toNum(row.quarterly_limit, 0),
    annualLimit: toNum(row.annual_limit, 0),
    pools: {
      cash: toNum(row.pool_cash, 0),
      giftCards: toNum(row.pool_gift_cards, 0),
      physicalRewards: toNum(row.pool_physical_rewards, 0),
      focusCoins: toNum(row.pool_focus_coins, 0),
    },
    employeeMinReward: toNum(row.employee_min_reward, 0),
    employeeMaxReward: toNum(row.employee_max_reward, 0),
    employeeMaxFocusCoins: toNum(row.employee_max_focus_coins, 0),
    rolloverPolicy: (row.rollover_policy as BonusBudgetRecord['rolloverPolicy']) || 'none',
    rolloverCapAmount: toNum(row.rollover_cap_amount, 0),
    rolledOverFromPrevious: toNum(row.rolled_over_from_previous, 0),
    warningThresholdPct: toNum(row.warning_threshold_pct, 80),
    criticalThresholdPct: toNum(row.critical_threshold_pct, 95),
    status: (row.status as BonusBudgetRecord['status']) || 'active',
    notes: typeof row.notes === 'string' ? row.notes : undefined,
    createdById: String(row.created_by_id),
    createdByName: String(row.created_by_name),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

export function rowToBonusBudgetAllocation(row: PgRow): BonusBudgetAllocationRecord {
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    budgetId: String(row.budget_id),
    periodMonth: String(row.period_month),
    structureId: String(row.structure_id),
    structureName: String(row.structure_name),
    structureType: row.structure_type as StructureUnitRecord['structureType'],
    cashAllocated: toNum(row.cash_allocated, 0),
    giftCardsAllocated: toNum(row.gift_cards_allocated, 0),
    physicalRewardsAllocated: toNum(row.physical_rewards_allocated, 0),
    focusCoinsAllocated: toNum(row.focus_coins_allocated, 0),
    employeeMaxRewardOverride: toNumOpt(row.employee_max_reward_override),
    updatedById: String(row.updated_by_id),
    updatedByName: String(row.updated_by_name),
    updatedAt: toIso(row.updated_at),
  };
}

export function rowToBonusGoal(row: PgRow): PerformanceGoalRecord {
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    name: String(row.name),
    description: String(row.description ?? ''),
    category: row.category as PerformanceGoalRecord['category'],
    mode: row.mode as PerformanceGoalRecord['mode'],
    scope: row.scope as PerformanceGoalRecord['scope'],
    assignedUserId: typeof row.assigned_user_id === 'string' ? row.assigned_user_id : undefined,
    assignedUserName: typeof row.assigned_user_name === 'string' ? row.assigned_user_name : undefined,
    assignedStructureId: typeof row.assigned_structure_id === 'string' ? row.assigned_structure_id : undefined,
    assignedStructureName: typeof row.assigned_structure_name === 'string' ? row.assigned_structure_name : undefined,
    roleBaselineGroup: typeof row.role_baseline_group === 'string' ? row.role_baseline_group : undefined,
    measurementType: row.measurement_type as PerformanceGoalRecord['measurementType'],
    unitLabel: typeof row.unit_label === 'string' ? row.unit_label : undefined,
    targetValue: toNum(row.target_value, 1),
    currentValue: toNum(row.current_value, 0),
    baselineValue: toNumOpt(row.baseline_value),
    measurementPeriod: String(row.measurement_period),
    deadline: toIso(row.deadline),
    weight: toNum(row.weight, 100),
    maxAchievementPct: toNumOpt(row.max_achievement_pct),
    dataSource: row.data_source as PerformanceGoalRecord['dataSource'],
    qualitativeAssessmentMethod:
      typeof row.qualitative_assessment_method === 'string' ? row.qualitative_assessment_method : undefined,
    qualitativeReviewerId: typeof row.qualitative_reviewer_id === 'string' ? row.qualitative_reviewer_id : undefined,
    qualitativeReviewerName:
      typeof row.qualitative_reviewer_name === 'string' ? row.qualitative_reviewer_name : undefined,
    verificationStatus: row.verification_status as PerformanceGoalRecord['verificationStatus'],
    status: row.status as PerformanceGoalRecord['status'],
    excusedReason: typeof row.excused_reason === 'string' ? row.excused_reason : undefined,
    managerNotes: typeof row.manager_notes === 'string' ? row.manager_notes : undefined,
    version: toNum(row.version, 1),
    createdById: String(row.created_by_id),
    createdByName: String(row.created_by_name),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

export function rowToBonusGoalRevision(row: PgRow): GoalRevisionRecord {
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    goalId: String(row.goal_id),
    version: toNum(row.version, 1),
    changedById: String(row.changed_by_id),
    changedByName: String(row.changed_by_name),
    reason: String(row.reason),
    previousSnapshot: toObj(row.previous_snapshot, {}),
    newSnapshot: toObj(row.new_snapshot, {}),
    createdAt: toIso(row.created_at),
  };
}

export function rowToBonusMeasurement(row: PgRow): GoalMeasurementRecord {
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    goalId: String(row.goal_id),
    employeeUserId: typeof row.employee_user_id === 'string' ? row.employee_user_id : undefined,
    periodMonth: String(row.period_month),
    measuredValue: toNum(row.measured_value, 0),
    unitLabel: typeof row.unit_label === 'string' ? row.unit_label : undefined,
    dataSource: row.data_source as GoalMeasurementRecord['dataSource'],
    isObjective: row.is_objective !== false,
    evidenceSummary: String(row.evidence_summary ?? ''),
    rubricAssessment: typeof row.rubric_assessment === 'string' ? row.rubric_assessment : undefined,
    submittedById: String(row.submitted_by_id),
    submittedByName: String(row.submitted_by_name),
    submittedAt: toIso(row.submitted_at),
    verificationStatus: row.verification_status as GoalMeasurementRecord['verificationStatus'],
    verifiedById: typeof row.verified_by_id === 'string' ? row.verified_by_id : undefined,
    verifiedByName: typeof row.verified_by_name === 'string' ? row.verified_by_name : undefined,
    verifiedAt: toIsoOpt(row.verified_at),
    verificationNote: typeof row.verification_note === 'string' ? row.verification_note : undefined,
  };
}

export function rowToBonusCycle(row: PgRow): BonusCycleRecord {
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    periodMonth: String(row.period_month),
    name: String(row.name),
    budgetId: String(row.budget_id),
    currency: (row.currency as SupportedCurrency) || 'USD',
    strategy: row.strategy as BonusCycleRecord['strategy'],
    status: row.status as BonusCycleRecord['status'],
    createdById: String(row.created_by_id),
    createdByName: String(row.created_by_name),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

export function rowToBonusRecommendation(row: PgRow): BonusRecommendationRecord {
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    cycleId: String(row.cycle_id),
    budgetId: String(row.budget_id),
    periodMonth: String(row.period_month),
    employeeUserId: String(row.employee_user_id),
    employeeName: String(row.employee_name),
    employeeRole: row.employee_role as AppRole,
    structureId: typeof row.structure_id === 'string' ? row.structure_id : undefined,
    structureName: typeof row.structure_name === 'string' ? row.structure_name : undefined,
    strategyUsed: row.strategy_used as BonusRecommendationRecord['strategyUsed'],
    performanceSnapshot: toObj(row.performance_snapshot, {} as BonusRecommendationRecord['performanceSnapshot']),
    verifiedDataSources: toArr(row.verified_data_sources, []),
    rewardType: row.reward_type as BonusRecommendationRecord['rewardType'],
    currency: (row.currency as SupportedCurrency) || 'USD',
    recommendedAmount: toNum(row.recommended_amount, 0),
    proposedAmount: toNum(row.proposed_amount, 0),
    recommendedCoins: toNum(row.recommended_coins, 0),
    proposedCoins: toNum(row.proposed_coins, 0),
    rewardStoreItemId: typeof row.reward_store_item_id === 'string' ? row.reward_store_item_id : undefined,
    rewardStoreItemTitle: typeof row.reward_store_item_title === 'string' ? row.reward_store_item_title : undefined,
    rewardQuantity: toNumOpt(row.reward_quantity),
    explanation: String(row.explanation ?? ''),
    warnings: toArr<string>(row.warnings, []),
    fairnessChecks: toArr(row.fairness_checks, []),
    status: row.status as BonusRecommendationRecord['status'],
    currentStage: row.current_stage as BonusRecommendationRecord['currentStage'],
    requiresHrReview: Boolean(row.requires_hr_review),
    significantModificationReason:
      typeof row.significant_modification_reason === 'string' ? row.significant_modification_reason : undefined,
    internalManagerNotes: typeof row.internal_manager_notes === 'string' ? row.internal_manager_notes : undefined,
    finalApprovedById: typeof row.final_approved_by_id === 'string' ? row.final_approved_by_id : undefined,
    finalApprovedByName: typeof row.final_approved_by_name === 'string' ? row.final_approved_by_name : undefined,
    finalApprovedAt: toIsoOpt(row.final_approved_at),
    distributionId: typeof row.distribution_id === 'string' ? row.distribution_id : undefined,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

export function rowToBonusApproval(row: PgRow): BonusApprovalStepRecord {
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    recommendationId: String(row.recommendation_id),
    cycleId: String(row.cycle_id),
    stage: row.stage as BonusApprovalStepRecord['stage'],
    action: row.action as BonusApprovalStepRecord['action'],
    actorId: String(row.actor_id),
    actorName: String(row.actor_name),
    actorRole: row.actor_role as AppRole,
    previousAmount: toNum(row.previous_amount, 0),
    newAmount: toNum(row.new_amount, 0),
    previousCoins: toNum(row.previous_coins, 0),
    newCoins: toNum(row.new_coins, 0),
    previousRewardType: (row.previous_reward_type as BonusApprovalStepRecord['previousRewardType']) ?? undefined,
    newRewardType: (row.new_reward_type as BonusApprovalStepRecord['newRewardType']) ?? undefined,
    comment: String(row.comment ?? ''),
    idempotencyKey: typeof row.idempotency_key === 'string' ? row.idempotency_key : undefined,
    createdAt: toIso(row.created_at),
  };
}

export function rowToBonusDistribution(row: PgRow): BonusDistributionRecord {
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    recommendationId: String(row.recommendation_id),
    cycleId: String(row.cycle_id),
    budgetId: String(row.budget_id),
    periodMonth: String(row.period_month),
    employeeUserId: String(row.employee_user_id),
    employeeName: String(row.employee_name),
    structureId: typeof row.structure_id === 'string' ? row.structure_id : undefined,
    structureName: typeof row.structure_name === 'string' ? row.structure_name : undefined,
    rewardType: row.reward_type as BonusDistributionRecord['rewardType'],
    currency: (row.currency as SupportedCurrency) || 'USD',
    monetaryAmount: toNum(row.monetary_amount, 0),
    focusCoinsAmount: toNum(row.focus_coins_amount, 0),
    rewardStoreItemId: typeof row.reward_store_item_id === 'string' ? row.reward_store_item_id : undefined,
    rewardStoreItemTitle: typeof row.reward_store_item_title === 'string' ? row.reward_store_item_title : undefined,
    rewardQuantity: toNumOpt(row.reward_quantity),
    redemptionId: typeof row.redemption_id === 'string' ? row.redemption_id : undefined,
    redemptionCode: typeof row.redemption_code === 'string' ? row.redemption_code : undefined,
    rewardExpiresAt: toIsoOpt(row.reward_expires_at),
    redemptionConditions: typeof row.redemption_conditions === 'string' ? row.redemption_conditions : undefined,
    ledgerEntryId: typeof row.ledger_entry_id === 'string' ? row.ledger_entry_id : undefined,
    payoutStatus: row.payout_status as BonusDistributionRecord['payoutStatus'],
    payrollExportBatchId: typeof row.payroll_export_batch_id === 'string' ? row.payroll_export_batch_id : undefined,
    payrollExportedAt: toIsoOpt(row.payroll_exported_at),
    paidAt: toIsoOpt(row.paid_at),
    paymentReference: typeof row.payment_reference === 'string' ? row.payment_reference : undefined,
    eligibilityExplanation: typeof row.eligibility_explanation === 'string' ? row.eligibility_explanation : undefined,
    idempotencyKey: String(row.idempotency_key),
    issuedById: String(row.issued_by_id),
    issuedByName: String(row.issued_by_name),
    issuedAt: toIso(row.issued_at),
    updatedAt: toIso(row.updated_at),
  };
}

export function rowToBonusAuditEvent(row: PgRow): BonusAuditEventRecord {
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    actorId: String(row.actor_id),
    actorName: String(row.actor_name),
    actorRole: row.actor_role as AppRole,
    action: String(row.action),
    entityType: row.entity_type as BonusAuditEventRecord['entityType'],
    entityId: String(row.entity_id),
    summary: String(row.summary),
    beforeState: row.before_state ? toObj(row.before_state, {}) : undefined,
    afterState: row.after_state ? toObj(row.after_state, {}) : undefined,
    sequence: toNum(row.sequence, 0),
    prevHash: String(row.prev_hash),
    entryHash: String(row.entry_hash),
    createdAt: toIso(row.created_at),
  };
}

// ============================================================================
// Migration 017: Competitive Goals & Performance-Based FocusCoins
// ============================================================================

export function rowToCompetitiveGoal(row: PgRow): CompetitiveGoalRecord {
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    domain: (row.domain as 'school' | 'work') || 'work',
    title: String(row.title),
    description: String(row.description ?? ''),
    requirements: String(row.requirements ?? ''),
    qualityStandards: String(row.quality_standards ?? ''),
    completionCriteria: String(row.completion_criteria ?? ''),
    comparisonGroupKey: typeof row.comparison_group_key === 'string' ? row.comparison_group_key : undefined,
    assignmentScope: (row.assignment_scope as CompetitiveGoalRecord['assignmentScope']) || 'individual',
    structureId: typeof row.structure_id === 'string' ? row.structure_id : undefined,
    deadlineAt: toIso(row.deadline_at),
    distributionMode: (row.distribution_mode as CompetitiveGoalRecord['distributionMode']) || 'individual',
    scoring: {
      qualityWeightPct: toNum(row.quality_weight_pct, 50),
      speedWeightPct: toNum(row.speed_weight_pct, 25),
      deadlineWeightPct: toNum(row.deadline_weight_pct, 25),
      baseCoins: toNum(row.base_coins, 0),
      maxQualityBonusCoins: toNum(row.max_quality_bonus_coins, 0),
      maxSpeedBonusCoins: toNum(row.max_speed_bonus_coins, 0),
      deadlineBonusCoins: toNum(row.deadline_bonus_coins, 0),
      rank1BonusCoins: toNum(row.rank_1_bonus_coins, 0),
      rank2BonusCoins: toNum(row.rank_2_bonus_coins, 0),
      rank3BonusCoins: toNum(row.rank_3_bonus_coins, 0),
      minQualityForSpeedBonus: toNum(row.min_quality_for_speed_bonus, 70),
      expectedDurationSeconds: toNumOpt(row.expected_duration_seconds),
    },
    allowPause: row.allow_pause !== false,
    status: (row.status as CompetitiveGoalRecord['status']) || 'active',
    createdById: String(row.created_by_id),
    createdByName: String(row.created_by_name),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at ?? row.created_at),
  };
}

export function rowToCompetitiveGoalAssignment(row: PgRow): CompetitiveGoalAssignmentRecord {
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    goalId: String(row.goal_id),
    userId: String(row.user_id),
    userName: String(row.user_name),
    structureId: typeof row.structure_id === 'string' ? row.structure_id : undefined,
    structureName: typeof row.structure_name === 'string' ? row.structure_name : undefined,
    status: (row.status as CompetitiveGoalAssignmentRecord['status']) || 'assigned',
    assignedAt: toIso(row.assigned_at ?? row.created_at),
    startedAt: toIsoOpt(row.started_at),
    pausedAt: toIsoOpt(row.paused_at),
    submittedAt: toIsoOpt(row.submitted_at),
    reviewedAt: toIsoOpt(row.reviewed_at),
    completedAt: toIsoOpt(row.completed_at),
    totalElapsedSeconds: toNum(row.total_elapsed_seconds, 0),
    totalPausedSeconds: toNum(row.total_paused_seconds, 0),
    activeWorkingSeconds: toNum(row.active_working_seconds, 0),
    isLate: typeof row.is_late === 'boolean' ? row.is_late : undefined,
    submissionNote: typeof row.submission_note === 'string' ? row.submission_note : undefined,
    submissionCount: toNum(row.submission_count, 0),
    qualityScore: toNumOpt(row.quality_score),
    speedScore: toNumOpt(row.speed_score),
    deadlineScore: toNumOpt(row.deadline_score),
    finalPerformanceScore: toNumOpt(row.final_performance_score),
    rankPosition: toNumOpt(row.rank_position),
    baseCoinsAwarded: toNum(row.base_coins_awarded, 0),
    qualityBonusAwarded: toNum(row.quality_bonus_awarded, 0),
    speedBonusAwarded: toNum(row.speed_bonus_awarded, 0),
    deadlineBonusAwarded: toNum(row.deadline_bonus_awarded, 0),
    rankingBonusAwarded: toNum(row.ranking_bonus_awarded, 0),
    coinsAwarded: toNum(row.coins_awarded, 0),
    rewardIssued: Boolean(row.reward_issued),
    rewardTransactionId: typeof row.reward_transaction_id === 'string' ? row.reward_transaction_id : undefined,
    reviewedById: typeof row.reviewed_by_id === 'string' ? row.reviewed_by_id : undefined,
    reviewedByName: typeof row.reviewed_by_name === 'string' ? row.reviewed_by_name : undefined,
    reviewerNotes: typeof row.reviewer_notes === 'string' ? row.reviewer_notes : undefined,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at ?? row.created_at),
  };
}

export function rowToCompetitiveGoalPausePeriod(row: PgRow): CompetitiveGoalPausePeriodRecord {
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    assignmentId: String(row.assignment_id),
    goalId: String(row.goal_id),
    userId: String(row.user_id),
    pausedAt: toIso(row.paused_at),
    resumedAt: toIsoOpt(row.resumed_at),
    durationSeconds: toNumOpt(row.duration_seconds),
    reason: typeof row.reason === 'string' ? row.reason : undefined,
    createdAt: toIso(row.created_at),
  };
}

export function rowToCompetitiveGoalSubmission(row: PgRow): CompetitiveGoalSubmissionRecord {
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    assignmentId: String(row.assignment_id),
    goalId: String(row.goal_id),
    userId: String(row.user_id),
    attemptNumber: toNum(row.attempt_number, 1),
    submittedAt: toIso(row.submitted_at),
    elapsedSecondsAtSubmit: toNum(row.elapsed_seconds_at_submit, 0),
    activeSecondsAtSubmit: toNum(row.active_seconds_at_submit, 0),
    isLate: Boolean(row.is_late),
    note: String(row.note ?? ''),
    evidenceUrl: typeof row.evidence_url === 'string' ? row.evidence_url : undefined,
    reviewDecision: typeof row.review_decision === 'string'
      ? (row.review_decision as CompetitiveGoalSubmissionRecord['reviewDecision'])
      : undefined,
    qualityScore: toNumOpt(row.quality_score),
    reviewerId: typeof row.reviewer_id === 'string' ? row.reviewer_id : undefined,
    reviewerName: typeof row.reviewer_name === 'string' ? row.reviewer_name : undefined,
    reviewerNotes: typeof row.reviewer_notes === 'string' ? row.reviewer_notes : undefined,
    reviewedAt: toIsoOpt(row.reviewed_at),
  };
}

export function rowToCompetitiveGoalRewardAward(row: PgRow): CompetitiveGoalRewardAwardRecord {
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    assignmentId: String(row.assignment_id),
    goalId: String(row.goal_id),
    userId: String(row.user_id),
    ledgerTransactionId: String(row.ledger_transaction_id),
    baseCoins: toNum(row.base_coins, 0),
    qualityBonusCoins: toNum(row.quality_bonus_coins, 0),
    speedBonusCoins: toNum(row.speed_bonus_coins, 0),
    deadlineBonusCoins: toNum(row.deadline_bonus_coins, 0),
    rankingBonusCoins: toNum(row.ranking_bonus_coins, 0),
    totalCoins: toNum(row.total_coins, 0),
    qualityScore: toNum(row.quality_score, 0),
    speedScore: toNum(row.speed_score, 0),
    deadlineScore: toNum(row.deadline_score, 0),
    finalPerformanceScore: toNum(row.final_performance_score, 0),
    rankPosition: toNumOpt(row.rank_position),
    awardKind: (row.award_kind as CompetitiveGoalRewardAwardRecord['awardKind']) || 'initial',
    approvedById: String(row.approved_by_id),
    approvedByName: String(row.approved_by_name),
    reason: String(row.reason ?? ''),
    awardedAt: toIso(row.awarded_at),
  };
}

// ============================================================================
// Migration 018: Business ROI, Smart Notifications & Performance Forecast
// ============================================================================

export function rowToBusinessRoiAssumptions(row: PgRow): BusinessRoiAssumptionsRecord {
  return {
    organizationId: String(row.organization_id),
    currency: String(row.currency ?? 'USD'),
    estimatedValuePerCompletedGoal:
      row.estimated_value_per_completed_goal === null || row.estimated_value_per_completed_goal === undefined
        ? null
        : toNum(row.estimated_value_per_completed_goal, 0),
    hourlyLaborValue:
      row.hourly_labor_value === null || row.hourly_labor_value === undefined
        ? null
        : toNum(row.hourly_labor_value, 0),
    monthlyOperationalCost: toNum(row.monthly_operational_cost, 0),
    monthlyRewardCostOverride:
      row.monthly_reward_cost_override === null || row.monthly_reward_cost_override === undefined
        ? null
        : toNum(row.monthly_reward_cost_override, 0),
    monthlySubscriptionCostOverride:
      row.monthly_subscription_cost_override === null || row.monthly_subscription_cost_override === undefined
        ? null
        : toNum(row.monthly_subscription_cost_override, 0),
    notes: String(row.notes ?? ''),
    updatedById: String(row.updated_by_id),
    updatedByName: String(row.updated_by_name),
    updatedAt: toIso(row.updated_at),
  };
}

export function rowToNotificationPreference(row: PgRow): NotificationPreferenceRecord {
  return {
    userId: String(row.user_id),
    organizationId: String(row.organization_id),
    inAppEnabled: row.in_app_enabled !== false,
    emailEnabled: Boolean(row.email_enabled),
    pushEnabled: Boolean(row.push_enabled),
    quietHoursStart: typeof row.quiet_hours_start === 'string' ? row.quiet_hours_start : null,
    quietHoursEnd: typeof row.quiet_hours_end === 'string' ? row.quiet_hours_end : null,
    disabledEventTypes: toArr<SmartNotificationEventType>(row.disabled_event_types, []),
    updatedAt: toIso(row.updated_at),
  };
}

export function rowToSmartNotification(row: PgRow): SmartNotificationRecord {
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    userId: String(row.user_id),
    recipientRole: String(row.recipient_role),
    eventType: row.event_type as SmartNotificationEventType,
    category: (row.category as SmartNotificationRecord['category']) || 'system',
    severity: (row.severity as SmartNotificationRecord['severity']) || 'info',
    title: String(row.title),
    message: String(row.message),
    actionRoute: typeof row.action_route === 'string' ? row.action_route : undefined,
    entityType: typeof row.entity_type === 'string' ? row.entity_type : undefined,
    entityId: typeof row.entity_id === 'string' ? row.entity_id : undefined,
    essential: Boolean(row.essential),
    dedupKey: String(row.dedup_key),
    channelInApp: row.channel_in_app !== false,
    channelEmailStatus:
      (row.channel_email_status as SmartNotificationRecord['channelEmailStatus']) || 'disabled',
    channelPushStatus:
      (row.channel_push_status as SmartNotificationRecord['channelPushStatus']) || 'disabled',
    senderId: typeof row.sender_id === 'string' ? row.sender_id : undefined,
    senderName: typeof row.sender_name === 'string' ? row.sender_name : undefined,
    isRead: Boolean(row.is_read),
    readAt: toIsoOpt(row.read_at),
    createdAt: toIso(row.created_at),
  };
}

export function rowToPerformanceTarget(row: PgRow): PerformanceTargetRecord {
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    structureId: typeof row.structure_id === 'string' ? row.structure_id : undefined,
    periodType: (row.period_type as PerformanceTargetRecord['periodType']) || 'monthly',
    periodKey: String(row.period_key),
    targetCompletionRatePct: toNum(row.target_completion_rate_pct, 0),
    targetCompletedGoals: toNum(row.target_completed_goals, 0),
    updatedById: String(row.updated_by_id),
    updatedByName: String(row.updated_by_name),
    updatedAt: toIso(row.updated_at),
  };
}
