import type { AppRole, SupportedCurrency } from './types.ts';

export type BonusAllocationStrategy =
  | 'goal_achievement'
  | 'individual_improvement'
  | 'business_results'
  | 'configured_combination';

export type BonusRewardType = 'cash' | 'gift_card' | 'physical_reward' | 'focus_coins';

export type BonusRolloverPolicy = 'none' | 'carry_unused_capped' | 'carry_unused_full';

export type BonusGoalCategory =
  | 'sales_revenue'
  | 'productivity_output'
  | 'work_quality'
  | 'customer_satisfaction'
  | 'project_completion'
  | 'reliability_deadlines'
  | 'verified_focus_sessions'
  | 'personal_improvement'
  | 'custom';

export type BonusGoalScope = 'individual' | 'team' | 'department' | 'organization';

export type BonusGoalMode = 'quantitative' | 'qualitative';

export type BonusGoalMeasurementType =
  | 'currency'
  | 'percentage'
  | 'count'
  | 'score'
  | 'focus_minutes'
  | 'milestone'
  | 'custom';

export type BonusGoalDataSource =
  | 'manual'
  | 'focus_sessions'
  | 'qualitative_review'
  | 'external_verified';

export type BonusGoalVerificationStatus =
  | 'unverified'
  | 'pending_verification'
  | 'verified'
  | 'rejected'
  | 'needs_revision';

export type BonusGoalStatus =
  | 'draft'
  | 'active'
  | 'completed'
  | 'excused_leave'
  | 'not_applicable'
  | 'archived';

export type BonusCycleStatus =
  | 'draft'
  | 'in_review'
  | 'approved'
  | 'partially_distributed'
  | 'completed'
  | 'closed';

export type BonusRecommendationStatus =
  | 'generated'
  | 'manager_review'
  | 'hr_review'
  | 'final_approval'
  | 'approved'
  | 'returned_for_revision'
  | 'verification_requested'
  | 'rejected'
  | 'issued'
  | 'completed';

export type BonusApprovalStage = 'manager' | 'hr' | 'final' | 'approved' | 'closed';

export type BonusApprovalAction =
  | 'approve'
  | 'reject'
  | 'return_for_revision'
  | 'modify_amount'
  | 'request_verification';

export type BonusPayoutStatus =
  | 'issued'
  | 'payroll_exported'
  | 'paid'
  | 'fulfillment_pending'
  | 'fulfilled'
  | 'credited';

export interface BonusPayrollIntegrationConfig {
  configured: boolean;
  providerName?: string;
  webhookEndpointConfigured: boolean;
  exportFormatDefault: 'csv' | 'json';
  lastExportedAt?: string;
  notes?: string;
}

export interface BonusSettingsRecord {
  organizationId: string;
  defaultStrategy: BonusAllocationStrategy;
  combinationWeights: {
    goalAchievementPct: number;
    individualImprovementPct: number;
    businessResultsPct: number;
  };
  requireManagerReview: boolean;
  requireHrReview: boolean;
  hrReviewerUserIds: string[];
  requireFinalOwnerApproval: boolean;
  significantChangeThresholdPct: number;
  maxAchievementCapPct: number;
  requireQualitativeReviewer: boolean;
  allowFocusSessionsAsCriterion: boolean;
  retentionDays: number;
  payrollIntegration: BonusPayrollIntegrationConfig;
  updatedById: string;
  updatedByName: string;
  updatedAt: string;
}

export interface BonusBudgetPools {
  cash: number;
  giftCards: number;
  physicalRewards: number;
  focusCoins: number;
}

export interface BonusBudgetRecord {
  id: string;
  organizationId: string;
  periodMonth: string; // YYYY-MM
  fiscalQuarter: string; // YYYY-Q#
  fiscalYear: number;
  currency: SupportedCurrency;
  monthlyLimit: number;
  quarterlyLimit: number;
  annualLimit: number;
  pools: BonusBudgetPools;
  employeeMinReward: number;
  employeeMaxReward: number;
  employeeMaxFocusCoins: number;
  rolloverPolicy: BonusRolloverPolicy;
  rolloverCapAmount: number;
  rolledOverFromPrevious: number;
  warningThresholdPct: number;
  criticalThresholdPct: number;
  status: 'active' | 'locked' | 'closed';
  notes?: string;
  createdById: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface BonusBudgetAllocationRecord {
  id: string;
  organizationId: string;
  budgetId: string;
  periodMonth: string;
  structureId: string;
  structureName: string;
  structureType: string;
  cashAllocated: number;
  giftCardsAllocated: number;
  physicalRewardsAllocated: number;
  focusCoinsAllocated: number;
  employeeMaxRewardOverride?: number;
  updatedById: string;
  updatedByName: string;
  updatedAt: string;
}

export interface BonusBudgetUtilizationSnapshot {
  budget: BonusBudgetRecord;
  effectiveMonthlyMonetaryCap: number;
  reservedMonetary: number;
  approvedMonetary: number;
  distributedMonetary: number;
  remainingMonetary: number;
  utilizationPct: number;
  reservedFocusCoins: number;
  approvedFocusCoins: number;
  distributedFocusCoins: number;
  remainingFocusCoins: number;
  focusCoinsUtilizationPct: number;
  quarterlyUsedMonetary: number;
  annualUsedMonetary: number;
  poolsUsage: {
    cash: { limit: number; reserved: number; approved: number; distributed: number; remaining: number };
    giftCards: { limit: number; reserved: number; approved: number; distributed: number; remaining: number };
    physicalRewards: { limit: number; reserved: number; approved: number; distributed: number; remaining: number };
    focusCoins: { limit: number; reserved: number; approved: number; distributed: number; remaining: number };
  };
  alertLevel: 'normal' | 'warning' | 'critical' | 'exceeded';
  alerts: Array<{
    severity: 'warning' | 'critical';
    code: string;
    message: string;
  }>;
  allocations: Array<
    BonusBudgetAllocationRecord & {
      totalMonetaryAllocated: number;
      reservedMonetary: number;
      approvedMonetary: number;
      distributedMonetary: number;
      remainingMonetary: number;
      usedFocusCoins: number;
      remainingFocusCoins: number;
    }
  >;
}

export interface PerformanceGoalRecord {
  id: string;
  organizationId: string;
  name: string;
  description: string;
  category: BonusGoalCategory;
  mode: BonusGoalMode;
  scope: BonusGoalScope;
  assignedUserId?: string;
  assignedUserName?: string;
  assignedStructureId?: string;
  assignedStructureName?: string;
  roleBaselineGroup?: string;
  measurementType: BonusGoalMeasurementType;
  unitLabel?: string;
  targetValue: number;
  currentValue: number;
  baselineValue?: number;
  measurementPeriod: string; // YYYY-MM
  deadline: string; // YYYY-MM-DD or ISO
  weight: number; // 1..100
  maxAchievementPct?: number;
  dataSource: BonusGoalDataSource;
  qualitativeAssessmentMethod?: string;
  qualitativeReviewerId?: string;
  qualitativeReviewerName?: string;
  verificationStatus: BonusGoalVerificationStatus;
  status: BonusGoalStatus;
  excusedReason?: string;
  managerNotes?: string;
  version: number;
  createdById: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface GoalRevisionRecord {
  id: string;
  organizationId: string;
  goalId: string;
  version: number;
  changedById: string;
  changedByName: string;
  reason: string;
  previousSnapshot: Record<string, string | number | boolean | null | undefined>;
  newSnapshot: Record<string, string | number | boolean | null | undefined>;
  createdAt: string;
}

export interface GoalMeasurementRecord {
  id: string;
  organizationId: string;
  goalId: string;
  employeeUserId?: string;
  periodMonth: string;
  measuredValue: number;
  unitLabel?: string;
  dataSource: BonusGoalDataSource;
  isObjective: boolean;
  evidenceSummary: string;
  rubricAssessment?: string;
  submittedById: string;
  submittedByName: string;
  submittedAt: string;
  verificationStatus: 'pending' | 'verified' | 'rejected' | 'needs_revision';
  verifiedById?: string;
  verifiedByName?: string;
  verifiedAt?: string;
  verificationNote?: string;
}

export interface GoalPerformanceItemBreakdown {
  goalId: string;
  goalName: string;
  category: BonusGoalCategory;
  scope: BonusGoalScope;
  mode: BonusGoalMode;
  measurementType: BonusGoalMeasurementType;
  dataSource: BonusGoalDataSource;
  weight: number;
  targetValue: number;
  verifiedValue: number | null;
  rawCompletionPct: number | null;
  cappedCompletionPct: number | null;
  maxCapPct: number;
  includedInScore: boolean;
  exclusionReason?:
    | 'missing_measurement'
    | 'pending_verification'
    | 'rejected_measurement'
    | 'excused_leave'
    | 'not_applicable'
    | 'draft_goal';
  verificationStatus: BonusGoalVerificationStatus;
  status: BonusGoalStatus;
  explanation: string;
}

export interface EmployeePerformanceSummary {
  userId: string;
  displayName: string;
  role: AppRole;
  structureId?: string;
  structureName?: string;
  roleGroup: string;
  periodMonth: string;
  weightedCompletionPct: number | null;
  roleNormalizedIndex: number | null;
  totalGoalsAssigned: number;
  completedGoalsCount: number;
  verifiedGoalsCount: number;
  pendingVerificationCount: number;
  missingMeasurementCount: number;
  excusedGoalsCount: number;
  totalWeightAssigned: number;
  evaluatedWeight: number;
  dataCoveragePct: number;
  improvementDeltaPct: number | null;
  verifiedFocusMinutesInPeriod: number;
  eligibleForRecommendation: boolean;
  goalsBreakdown: GoalPerformanceItemBreakdown[];
  warnings: string[];
  fairnessNotes: string[];
  formulaSummary: string;
}

export interface BonusCycleRecord {
  id: string;
  organizationId: string;
  periodMonth: string;
  name: string;
  budgetId: string;
  currency: SupportedCurrency;
  strategy: BonusAllocationStrategy;
  status: BonusCycleStatus;
  createdById: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface BonusFairnessCheck {
  code: string;
  passed: boolean;
  message: string;
}

export interface BonusRecommendationRecord {
  id: string;
  organizationId: string;
  cycleId: string;
  budgetId: string;
  periodMonth: string;
  employeeUserId: string;
  employeeName: string;
  employeeRole: AppRole;
  structureId?: string;
  structureName?: string;
  strategyUsed: BonusAllocationStrategy;
  performanceSnapshot: {
    weightedCompletionPct: number | null;
    roleNormalizedIndex: number | null;
    dataCoveragePct: number;
    verifiedGoalsCount: number;
    totalGoalsCount: number;
    improvementDeltaPct: number | null;
    goalSummaries: Array<{
      goalId: string;
      goalName: string;
      category: BonusGoalCategory;
      weight: number;
      completionPct: number | null;
      dataSource: BonusGoalDataSource;
      verificationStatus: BonusGoalVerificationStatus;
      includedInScore: boolean;
    }>;
  };
  verifiedDataSources: BonusGoalDataSource[];
  rewardType: BonusRewardType;
  currency: SupportedCurrency;
  recommendedAmount: number;
  proposedAmount: number;
  recommendedCoins: number;
  proposedCoins: number;
  rewardStoreItemId?: string;
  rewardStoreItemTitle?: string;
  rewardQuantity?: number;
  explanation: string;
  warnings: string[];
  fairnessChecks: BonusFairnessCheck[];
  status: BonusRecommendationStatus;
  currentStage: BonusApprovalStage;
  requiresHrReview: boolean;
  significantModificationReason?: string;
  internalManagerNotes?: string;
  finalApprovedById?: string;
  finalApprovedByName?: string;
  finalApprovedAt?: string;
  distributionId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BonusApprovalStepRecord {
  id: string;
  organizationId: string;
  recommendationId: string;
  cycleId: string;
  stage: 'manager' | 'hr' | 'final' | 'revision' | 'verification';
  action: BonusApprovalAction;
  actorId: string;
  actorName: string;
  actorRole: AppRole;
  previousAmount: number;
  newAmount: number;
  previousCoins: number;
  newCoins: number;
  previousRewardType?: BonusRewardType;
  newRewardType?: BonusRewardType;
  comment: string;
  idempotencyKey?: string;
  createdAt: string;
}

export interface BonusDistributionRecord {
  id: string;
  organizationId: string;
  recommendationId: string;
  cycleId: string;
  budgetId: string;
  periodMonth: string;
  employeeUserId: string;
  employeeName: string;
  structureId?: string;
  structureName?: string;
  rewardType: BonusRewardType;
  currency: SupportedCurrency;
  monetaryAmount: number;
  focusCoinsAmount: number;
  rewardStoreItemId?: string;
  rewardStoreItemTitle?: string;
  rewardQuantity?: number;
  redemptionId?: string;
  redemptionCode?: string;
  rewardExpiresAt?: string;
  redemptionConditions?: string;
  ledgerEntryId?: string;
  payoutStatus: BonusPayoutStatus;
  payrollExportBatchId?: string;
  payrollExportedAt?: string;
  paidAt?: string;
  paymentReference?: string;
  eligibilityExplanation?: string;
  idempotencyKey: string;
  issuedById: string;
  issuedByName: string;
  issuedAt: string;
  updatedAt: string;
}

export interface BonusAuditEventRecord {
  id: string;
  organizationId: string;
  actorId: string;
  actorName: string;
  actorRole: AppRole;
  action: string;
  entityType:
    | 'settings'
    | 'budget'
    | 'budget_allocation'
    | 'goal'
    | 'measurement'
    | 'cycle'
    | 'recommendation'
    | 'approval'
    | 'distribution'
    | 'payroll_export';
  entityId: string;
  summary: string;
  beforeState?: Record<string, string | number | boolean | null | undefined>;
  afterState?: Record<string, string | number | boolean | null | undefined>;
  sequence: number;
  prevHash: string;
  entryHash: string;
  createdAt: string;
}

export interface BonusDashboardPayload {
  organizationId: string;
  currency: SupportedCurrency;
  periodMonth: string;
  settings: BonusSettingsRecord;
  kpis: {
    monthlyBudget: number;
    allocatedBudget: number;
    pendingApprovalAmount: number;
    remainingAvailableBudget: number;
    utilizationPct: number;
    focusCoinsBudget: number;
    focusCoinsAllocated: number;
    focusCoinsRemaining: number;
    eligibleEmployeesCount: number;
    totalEmployeesInScope: number;
    completedGoalsCount: number;
    totalGoalsCount: number;
    pendingGoalVerificationsCount: number;
    pendingApprovalsCount: number;
    distributedRewardsCount: number;
  };
  activeBudget: BonusBudgetUtilizationSnapshot | null;
  budgets: BonusBudgetUtilizationSnapshot[];
  departmentBreakdown: Array<{
    structureId: string;
    structureName: string;
    budgetAllocated: number;
    approvedAmount: number;
    distributedAmount: number;
    pendingAmount: number;
    focusCoinsAwarded: number;
    avgCompletionPct: number | null;
    employeesCount: number;
  }>;
  monthlyHistory: Array<{
    periodMonth: string;
    budgetLimit: number;
    approvedAmount: number;
    distributedAmount: number;
    utilizationPct: number;
    completedGoals: number;
    focusCoinsDistributed: number;
  }>;
  rewardTypeBreakdown: Array<{
    rewardType: BonusRewardType;
    count: number;
    monetaryTotal: number;
    focusCoinsTotal: number;
  }>;
  cycles: BonusCycleRecord[];
  goals: PerformanceGoalRecord[];
  measurements: GoalMeasurementRecord[];
  goalRevisions: GoalRevisionRecord[];
  employeePerformance: EmployeePerformanceSummary[];
  recommendations: BonusRecommendationRecord[];
  approvals: BonusApprovalStepRecord[];
  distributions: BonusDistributionRecord[];
  auditEvents: BonusAuditEventRecord[];
  authorizedStructureIds: string[];
  isTeamScoped: boolean;
  effectivePermissions: string[];
}

export interface BonusReportsPayload {
  organizationId: string;
  currency: SupportedCurrency;
  filters: {
    startMonth?: string;
    endMonth?: string;
    structureId?: string;
    rewardType?: BonusRewardType | 'all';
  };
  monthlyDistribution: Array<{
    periodMonth: string;
    cashTotal: number;
    giftCardsTotal: number;
    physicalTotal: number;
    totalMonetary: number;
    focusCoinsTotal: number;
    distributionsCount: number;
  }>;
  budgetUtilization: Array<{
    periodMonth: string;
    monthlyLimit: number;
    reserved: number;
    approved: number;
    distributed: number;
    remaining: number;
    utilizationPct: number;
  }>;
  employeeGoalAchievement: Array<{
    userId: string;
    displayName: string;
    structureName: string;
    weightedCompletionPct: number | null;
    verifiedGoalsCount: number;
    totalGoalsCount: number;
    improvementDeltaPct: number | null;
    approvedMonetary: number;
    approvedFocusCoins: number;
  }>;
  departmentPerformance: Array<{
    structureId: string;
    structureName: string;
    employeesCount: number;
    avgCompletionPct: number | null;
    completedGoals: number;
    totalMonetaryDistributed: number;
    totalFocusCoinsDistributed: number;
  }>;
  rewardTypeDistribution: Array<{
    rewardType: BonusRewardType;
    count: number;
    monetaryTotal: number;
    focusCoinsTotal: number;
  }>;
  pendingApprovalsSummary: {
    totalCount: number;
    totalMonetaryPending: number;
    totalFocusCoinsPending: number;
    byStage: Array<{ stage: string; count: number; monetaryAmount: number }>;
  };
  unverifiedMeasurementsSummary: {
    pendingCount: number;
    needsRevisionCount: number;
    rejectedCount: number;
    items: Array<{
      measurementId: string;
      goalId: string;
      goalName: string;
      employeeName: string;
      periodMonth: string;
      status: string;
      submittedAt: string;
    }>;
  };
  budgetForecast: {
    currentMonthlyRunRate: number;
    projectedQuarterSpend: number;
    projectedAnnualSpend: number;
    configuredAnnualLimit: number;
    projectedAnnualVariance: number;
  };
  historicalAllocations: BonusDistributionRecord[];
}

export interface EmployeeBonusSummaryPayload {
  organizationId: string;
  currency: SupportedCurrency;
  periodMonth: string;
  employeeId: string;
  employeeName: string;
  performanceSummary: EmployeePerformanceSummary | null;
  myGoals: Array<{
    id: string;
    name: string;
    description: string;
    category: BonusGoalCategory;
    mode: BonusGoalMode;
    scope: BonusGoalScope;
    measurementType: BonusGoalMeasurementType;
    unitLabel?: string;
    targetValue: number;
    currentValue: number;
    weight: number;
    measurementPeriod: string;
    deadline: string;
    dataSource: BonusGoalDataSource;
    verificationStatus: BonusGoalVerificationStatus;
    status: BonusGoalStatus;
    excusedReason?: string;
    completionPct: number | null;
  }>;
  approvedRewards: Array<{
    id: string;
    periodMonth: string;
    rewardType: BonusRewardType;
    currency: SupportedCurrency;
    monetaryAmount: number;
    focusCoinsAmount: number;
    rewardStoreItemTitle?: string;
    rewardQuantity?: number;
    redemptionCode?: string;
    rewardExpiresAt?: string;
    redemptionConditions?: string;
    payoutStatus: BonusPayoutStatus;
    eligibilityExplanation: string;
    issuedAt: string;
    paidAt?: string;
  }>;
  totals: {
    approvedCashTotal: number;
    approvedBenefitsCount: number;
    approvedFocusCoinsTotal: number;
    completedGoalsCount: number;
    activeGoalsCount: number;
  };
}
