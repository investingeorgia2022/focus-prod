export type RoiPeriodGranularity = 'monthly' | 'quarterly' | 'yearly';

export interface BusinessRoiAssumptionsRecord {
  organizationId: string;
  currency: string;
  estimatedValuePerCompletedGoal: number | null;
  hourlyLaborValue: number | null;
  monthlyOperationalCost: number;
  monthlyRewardCostOverride: number | null;
  monthlySubscriptionCostOverride: number | null;
  notes: string;
  updatedById: string;
  updatedByName: string;
  updatedAt: string;
}

export interface UpdateRoiAssumptionsInput {
  currency?: string;
  estimatedValuePerCompletedGoal?: number | null;
  hourlyLaborValue?: number | null;
  monthlyOperationalCost?: number;
  monthlyRewardCostOverride?: number | null;
  monthlySubscriptionCostOverride?: number | null;
  notes?: string;
}

export interface RoiPeriodMetrics {
  periodKey: string;
  label: string;
  startIso: string;
  endIso: string;
  goalsAssigned: number;
  goalsCompletedApproved: number;
  goalCompletionRatePct: number | null;
  averageCompletionSeconds: number | null;
  totalFocusCoinsAwarded: number;
  approvedRewardsMonetaryValue: number | null;
  approvedRewardsSource: 'measured' | 'override' | 'unavailable';
  subscriptionCost: number | null;
  subscriptionCostSource: 'measured_payments' | 'active_plan' | 'override' | 'unavailable';
  operationalCost: number;
  totalFocusCosts: number | null;
  estimatedGoalValue: number | null;
  estimatedTimeSavedHours: number | null;
  estimatedTimeSavedValue: number | null;
  estimatedBusinessValue: number | null;
  estimatedRoiPct: number | null;
  insufficientData: boolean;
  missingRequirements: string[];
}

export interface RoiComparisonDeltas {
  goalsAssignedDelta: number;
  goalsCompletedDelta: number;
  completionRateDeltaPct: number | null;
  completionTimeImprovementPct: number | null; // positive = faster
  completionTimeDeltaSeconds: number | null; // negative = faster
  coinsAwardedDelta: number;
  estimatedValueDelta: number | null;
  roiDeltaPct: number | null;
}

export interface RoiTeamPerformanceRow {
  structureId: string;
  structureName: string;
  currentAssigned: number;
  currentCompleted: number;
  currentCompletionRatePct: number | null;
  previousCompletionRatePct: number | null;
  completionRateDeltaPct: number | null;
  currentAvgActiveSeconds: number | null;
  previousAvgActiveSeconds: number | null;
  timeImprovementPct: number | null;
  coinsAwarded: number;
}

export interface RoiEmployeePerformanceRow {
  userId: string;
  userName: string;
  structureId?: string;
  structureName?: string;
  currentAssigned: number;
  currentCompleted: number;
  currentCompletionRatePct: number | null;
  previousCompletionRatePct: number | null;
  completionRateDeltaPct: number | null;
  currentAvgActiveSeconds: number | null;
  previousAvgActiveSeconds: number | null;
  timeImprovementPct: number | null;
  avgQualityScore: number | null;
  coinsAwarded: number;
}

export interface BusinessRoiDashboardPayload {
  period: RoiPeriodGranularity;
  currency: string;
  canEditAssumptions: boolean;
  isTeamScoped: boolean;
  generatedAtUtc: string;
  assumptions: BusinessRoiAssumptionsRecord;
  current: RoiPeriodMetrics;
  previous: RoiPeriodMetrics;
  comparison: RoiComparisonDeltas;
  series: Array<{
    periodKey: string;
    label: string;
    goalsAssigned: number;
    goalsCompletedApproved: number;
    completionRatePct: number | null;
    avgActiveSeconds: number | null;
    coinsAwarded: number;
    totalCosts: number | null;
    estimatedValue: number | null;
  }>;
  teams: RoiTeamPerformanceRow[];
  employees: RoiEmployeePerformanceRow[];
  dataIntegrityNotes: string[];
}

// ============================================================================
// MODULE 2: SMART NOTIFICATIONS
// ============================================================================

export type SmartNotificationCategory = 'employee' | 'manager' | 'owner' | 'system';

export type SmartNotificationSeverity = 'info' | 'success' | 'warning' | 'critical';

export type SmartNotificationEventType =
  // Employee
  | 'employee_goal_assigned'
  | 'employee_goal_deadline_approaching'
  | 'employee_goal_overdue'
  | 'employee_goal_approved'
  | 'employee_goal_returned'
  | 'employee_coins_awarded'
  | 'employee_manager_notice'
  // Manager
  | 'manager_goal_submitted'
  | 'manager_goal_deadline_approaching'
  | 'manager_goal_overdue'
  | 'manager_approval_required'
  | 'manager_team_performance_change'
  | 'manager_operational_issue'
  // Owner
  | 'owner_performance_change'
  | 'owner_team_falling_behind'
  | 'owner_monthly_target_risk'
  | 'owner_roi_report_available';

export interface NotificationPreferenceRecord {
  userId: string;
  organizationId: string;
  inAppEnabled: boolean;
  emailEnabled: boolean;
  pushEnabled: boolean;
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
  disabledEventTypes: SmartNotificationEventType[];
  updatedAt: string;
}

export interface UpdateNotificationPreferencesInput {
  inAppEnabled?: boolean;
  emailEnabled?: boolean;
  pushEnabled?: boolean;
  quietHoursStart?: string | null;
  quietHoursEnd?: string | null;
  disabledEventTypes?: SmartNotificationEventType[];
}

export interface SmartNotificationRecord {
  id: string;
  organizationId: string;
  userId: string;
  recipientRole: string;
  eventType: SmartNotificationEventType;
  category: SmartNotificationCategory;
  severity: SmartNotificationSeverity;
  title: string;
  message: string;
  actionRoute?: string;
  entityType?: string;
  entityId?: string;
  essential: boolean;
  dedupKey: string;
  channelInApp: boolean;
  channelEmailStatus:
    | 'disabled'
    | 'pending'
    | 'sent'
    | 'failed'
    | 'skipped_unconfigured'
    | 'suppressed_quiet_hours';
  channelPushStatus: 'disabled' | 'pending' | 'ready_client' | 'suppressed_quiet_hours';
  senderId?: string;
  senderName?: string;
  isRead: boolean;
  readAt?: string;
  createdAt: string;
}

export interface SmartNotificationsPayload {
  userRole: string;
  canSendTeamNotice: boolean;
  canViewOwnerAlerts: boolean;
  emailProviderConfigured: boolean;
  unreadCount: number;
  notifications: SmartNotificationRecord[];
  preferences: NotificationPreferenceRecord;
  availableEventTypes: Array<{
    eventType: SmartNotificationEventType;
    category: SmartNotificationCategory;
    essential: boolean;
  }>;
  sendableTeams: Array<{ id: string; name: string }>;
  sendableEmployees: Array<{ id: string; displayName: string; structureId?: string }>;
}

export interface SendManagerNoticeInput {
  title: string;
  message: string;
  severity?: 'info' | 'warning' | 'critical';
  structureId?: string;
  recipientUserIds?: string[];
}

// ============================================================================
// MODULE 3: BUSINESS PERFORMANCE FORECAST
// ============================================================================

export type ForecastPeriodType = 'monthly' | 'quarterly';

export type ForecastStatus = 'on_track' | 'at_risk' | 'below_target' | 'insufficient_data';

export type ForecastConfidence = 'high' | 'medium' | 'low' | 'insufficient';

export interface PerformanceTargetRecord {
  id: string;
  organizationId: string;
  structureId?: string;
  periodType: ForecastPeriodType;
  periodKey: string;
  targetCompletionRatePct: number;
  targetCompletedGoals: number;
  updatedById: string;
  updatedByName: string;
  updatedAt: string;
}

export interface UpsertPerformanceTargetInput {
  periodType: ForecastPeriodType;
  periodKey?: string;
  structureId?: string;
  targetCompletionRatePct: number;
  targetCompletedGoals: number;
}

export interface ForecastTeamRiskRow {
  structureId: string;
  structureName: string;
  assignedCount: number;
  completedCount: number;
  overdueCount: number;
  atRiskCount: number;
  currentCompletionRatePct: number | null;
  projectedCompletionRatePct: number | null;
  targetCompletionRatePct: number | null;
  status: ForecastStatus;
  reasons: string[];
}

export interface ForecastDelayedGoalRow {
  assignmentId: string;
  goalId: string;
  goalTitle: string;
  userName: string;
  structureName?: string;
  status: string;
  deadlineAt: string;
  isAlreadyOverdue: boolean;
  projectedDelayHours: number;
  reason: string;
}

export interface ForecastEmployeeTrendRow {
  userId: string;
  userName: string;
  structureName?: string;
  completedCurrent: number;
  completedPrevious: number;
  assignedCurrent: number;
  completionRatePct: number | null;
  avgActiveSeconds: number | null;
  trendDirection: 'improving' | 'stable' | 'declining' | 'insufficient_data';
}

export interface ForecastHistoricalComparisonRow {
  periodKey: string;
  label: string;
  actualCompleted: number;
  actualAssigned: number;
  actualCompletionRatePct: number | null;
  predictedCompleted: number | null;
  predictedCompletionRatePct: number | null;
  variancePct: number | null;
}

export interface BusinessPerformanceForecastPayload {
  periodType: ForecastPeriodType;
  periodKey: string;
  periodLabel: string;
  generatedAtUtc: string;
  canEditTargets: boolean;
  isTeamScoped: boolean;
  status: ForecastStatus;
  confidence: ForecastConfidence;
  insufficientData: boolean;
  disclaimer: string;
  target: PerformanceTargetRecord | null;
  currentProgress: {
    daysElapsed: number;
    daysTotal: number;
    daysRemaining: number;
    assignedGoals: number;
    completedApprovedGoals: number;
    pendingReviewGoals: number;
    inProgressGoals: number;
    overdueGoals: number;
    currentCompletionRatePct: number | null;
    currentAvgCompletionSeconds: number | null;
  };
  forecast: {
    expectedCompletionRatePct: number | null;
    expectedCompletedGoals: number | null;
    expectedAvgCompletionSeconds: number | null;
    historicalSampleSize: number;
    historicalBaselineRatePct: number | null;
    targetProgressPct: number | null;
  };
  factors: string[];
  teamsAtRisk: ForecastTeamRiskRow[];
  goalsLikelyDelayed: ForecastDelayedGoalRow[];
  employeeTrends: ForecastEmployeeTrendRow[];
  historicalComparison: ForecastHistoricalComparisonRow[];
}
