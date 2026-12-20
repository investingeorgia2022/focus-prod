export type CompetitiveGoalDistributionMode = 'individual' | 'competitive' | 'hybrid';

export type CompetitiveGoalAssignmentScope = 'individual' | 'team' | 'multi_employee';

export type CompetitiveGoalStatus = 'active' | 'closed' | 'archived';

export type CompetitiveGoalAssignmentStatus =
  | 'assigned'
  | 'in_progress'
  | 'paused'
  | 'pending_review'
  | 'corrections_requested'
  | 'approved'
  | 'rejected';

export type CompetitiveGoalReviewDecision =
  | 'approved'
  | 'rejected'
  | 'corrections_requested';

export interface CompetitiveGoalScoringConfig {
  qualityWeightPct: number;
  speedWeightPct: number;
  deadlineWeightPct: number;
  baseCoins: number;
  maxQualityBonusCoins: number;
  maxSpeedBonusCoins: number;
  deadlineBonusCoins: number;
  rank1BonusCoins: number;
  rank2BonusCoins: number;
  rank3BonusCoins: number;
  minQualityForSpeedBonus: number;
  expectedDurationSeconds?: number;
}

export interface CompetitiveGoalRecord {
  id: string;
  organizationId: string;
  domain: 'school' | 'work';
  title: string;
  description: string;
  requirements: string;
  qualityStandards: string;
  completionCriteria: string;
  comparisonGroupKey?: string;
  assignmentScope: CompetitiveGoalAssignmentScope;
  structureId?: string;
  structureName?: string;
  deadlineAt: string;
  distributionMode: CompetitiveGoalDistributionMode;
  scoring: CompetitiveGoalScoringConfig;
  allowPause: boolean;
  status: CompetitiveGoalStatus;
  createdById: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface CompetitiveGoalPausePeriodRecord {
  id: string;
  organizationId: string;
  assignmentId: string;
  goalId: string;
  userId: string;
  pausedAt: string;
  resumedAt?: string;
  durationSeconds?: number;
  reason?: string;
  createdAt: string;
}

export interface CompetitiveGoalSubmissionRecord {
  id: string;
  organizationId: string;
  assignmentId: string;
  goalId: string;
  userId: string;
  attemptNumber: number;
  submittedAt: string;
  elapsedSecondsAtSubmit: number;
  activeSecondsAtSubmit: number;
  isLate: boolean;
  note: string;
  evidenceUrl?: string;
  reviewDecision?: CompetitiveGoalReviewDecision;
  qualityScore?: number;
  reviewerId?: string;
  reviewerName?: string;
  reviewerNotes?: string;
  reviewedAt?: string;
}

export interface CompetitiveGoalAssignmentRecord {
  id: string;
  organizationId: string;
  goalId: string;
  userId: string;
  userName: string;
  structureId?: string;
  structureName?: string;
  status: CompetitiveGoalAssignmentStatus;
  assignedAt: string;
  startedAt?: string;
  pausedAt?: string;
  submittedAt?: string;
  reviewedAt?: string;
  completedAt?: string;
  totalElapsedSeconds: number;
  totalPausedSeconds: number;
  activeWorkingSeconds: number;
  isLate?: boolean;
  submissionNote?: string;
  submissionCount: number;
  qualityScore?: number;
  speedScore?: number;
  deadlineScore?: number;
  finalPerformanceScore?: number;
  rankPosition?: number;
  baseCoinsAwarded: number;
  qualityBonusAwarded: number;
  speedBonusAwarded: number;
  deadlineBonusAwarded: number;
  rankingBonusAwarded: number;
  coinsAwarded: number;
  rewardIssued: boolean;
  rewardTransactionId?: string;
  reviewedById?: string;
  reviewedByName?: string;
  reviewerNotes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CompetitiveGoalRewardAwardRecord {
  id: string;
  organizationId: string;
  assignmentId: string;
  goalId: string;
  userId: string;
  ledgerTransactionId: string;
  baseCoins: number;
  qualityBonusCoins: number;
  speedBonusCoins: number;
  deadlineBonusCoins: number;
  rankingBonusCoins: number;
  totalCoins: number;
  qualityScore: number;
  speedScore: number;
  deadlineScore: number;
  finalPerformanceScore: number;
  rankPosition?: number;
  awardKind: 'initial' | 'ranking_adjustment';
  approvedById: string;
  approvedByName: string;
  reason: string;
  awardedAt: string;
}

export interface CompetitiveGoalAssignmentView extends CompetitiveGoalAssignmentRecord {
  goal: CompetitiveGoalRecord;
  pausePeriods: CompetitiveGoalPausePeriodRecord[];
  submissions: CompetitiveGoalSubmissionRecord[];
  awards: CompetitiveGoalRewardAwardRecord[];
  liveElapsedSeconds: number;
  liveActiveSeconds: number;
  speedBonusEligible: boolean;
}

export interface CompetitiveGoalRankingEntry {
  rank: number;
  assignmentId: string;
  goalId: string;
  goalTitle: string;
  comparisonGroupKey: string;
  userId: string;
  userName: string;
  structureName?: string;
  qualityScore: number;
  speedScore: number;
  deadlineScore: number;
  finalPerformanceScore: number;
  totalElapsedSeconds: number;
  activeWorkingSeconds: number;
  isLate: boolean;
  coinsAwarded: number;
  rankingBonusAwarded: number;
  completedAt: string;
}

export interface CompetitiveGoalRankingGroup {
  groupKey: string;
  label: string;
  distributionMode: CompetitiveGoalDistributionMode;
  scoring: CompetitiveGoalScoringConfig;
  entries: CompetitiveGoalRankingEntry[];
}

export interface CompetitiveGoalsMetricsSummary {
  totalGoals: number;
  totalAssignments: number;
  assignedCount: number;
  inProgressCount: number;
  pausedCount: number;
  pendingReviewCount: number;
  correctionsRequestedCount: number;
  approvedCount: number;
  rejectedCount: number;
  onTimeCount: number;
  lateCount: number;
  averageCompletionSeconds: number;
  averageActiveSeconds: number;
  averageQualityScore: number;
  totalCoinsIssued: number;
}

export interface CompetitiveGoalsDashboardPayload {
  isManager: boolean;
  serverNowUtc: string;
  summary: CompetitiveGoalsMetricsSummary;
  goals: Array<
    CompetitiveGoalRecord & {
      assignmentCount: number;
      pendingReviewCount: number;
      approvedCount: number;
      averageActiveSeconds: number;
    }
  >;
  myAssignments: CompetitiveGoalAssignmentView[];
  managedAssignments: CompetitiveGoalAssignmentView[];
  reviewQueue: CompetitiveGoalAssignmentView[];
  rankings: CompetitiveGoalRankingGroup[];
  coinHistory: Array<{
    id: string;
    goalId?: string;
    goalTitle?: string;
    goalAssignmentId?: string;
    userId: string;
    userName: string;
    amount: number;
    source: string;
    reason: string;
    actorId: string;
    actorName: string;
    createdAt: string;
  }>;
  assignableEmployees: Array<{
    id: string;
    displayName: string;
    role: string;
    structureId?: string;
    structureName?: string;
  }>;
  assignableTeams: Array<{
    id: string;
    name: string;
    structureType: string;
    memberCount: number;
  }>;
}

export interface CreateCompetitiveGoalInput {
  title: string;
  description?: string;
  requirements?: string;
  qualityStandards?: string;
  completionCriteria?: string;
  comparisonGroupKey?: string;
  assignmentScope: CompetitiveGoalAssignmentScope;
  assigneeUserIds?: string[];
  structureId?: string;
  deadlineAt: string;
  distributionMode: CompetitiveGoalDistributionMode;
  qualityWeightPct?: number;
  speedWeightPct?: number;
  deadlineWeightPct?: number;
  baseCoins?: number;
  maxQualityBonusCoins?: number;
  maxSpeedBonusCoins?: number;
  deadlineBonusCoins?: number;
  rank1BonusCoins?: number;
  rank2BonusCoins?: number;
  rank3BonusCoins?: number;
  minQualityForSpeedBonus?: number;
  expectedDurationMinutes?: number;
  allowPause?: boolean;
}

export interface ReviewCompetitiveGoalInput {
  decision: CompetitiveGoalReviewDecision;
  qualityScore?: number;
  reviewerNotes?: string;
}

export interface ScoreCalculationResult {
  qualityScore: number;
  speedScore: number;
  deadlineScore: number;
  finalPerformanceScore: number;
  speedBonusEligible: boolean;
  isLate: boolean;
  baseCoins: number;
  qualityBonusCoins: number;
  speedBonusCoins: number;
  deadlineBonusCoins: number;
  rankingBonusCoins: number;
  totalCoins: number;
}
