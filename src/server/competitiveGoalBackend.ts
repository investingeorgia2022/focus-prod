import { generateId } from './authCrypto.ts';
import { ApiHttpError } from './focusBackend.ts';
import type { PersistentStateStore } from './persistentStore.ts';
import type {
  AppRole,
  AuditLogRecord,
  CoinLedgerRecord,
  CompetitiveGoalAssignmentRecord,
  CompetitiveGoalAssignmentView,
  CompetitiveGoalDistributionMode,
  CompetitiveGoalPausePeriodRecord,
  CompetitiveGoalRankingEntry,
  CompetitiveGoalRankingGroup,
  CompetitiveGoalRecord,
  CompetitiveGoalReviewDecision,
  CompetitiveGoalRewardAwardRecord,
  CompetitiveGoalScoringConfig,
  CompetitiveGoalSubmissionRecord,
  CompetitiveGoalsDashboardPayload,
  CompetitiveGoalsMetricsSummary,
  CreateCompetitiveGoalInput,
  FocusDatabaseSchema,
  NotificationRecord,
  ReviewCompetitiveGoalInput,
  ScoreCalculationResult,
  UserAccountRecord,
} from './types.ts';

const PLATFORM_ADMIN_ROLE: AppRole = 'platform:platform_admin';

const FULL_ORG_ADMIN_ROLES = new Set<AppRole>(['work:owner', 'work:admin', 'school:admin']);

const MANAGER_ROLES = new Set<AppRole>([
  'work:owner',
  'work:admin',
  'work:branch_admin',
  'work:manager',
  'school:admin',
  'school:branch_admin',
  'school:teacher',
]);

const DEFAULT_WEIGHTS = {
  qualityWeightPct: 50,
  speedWeightPct: 30,
  deadlineWeightPct: 20,
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

function safePositiveInt(val: unknown, fallback = 0, max = 1_000_000): number {
  if (val === undefined || val === null || val === '') return fallback;
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return Math.min(max, Math.round(num));
}

function sanitizeEvidenceUrl(raw?: string): string | undefined {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function isPlatformOwner(role: AppRole): boolean {
  return role === PLATFORM_ADMIN_ROLE;
}

function isFullOrgAdmin(role: AppRole): boolean {
  return FULL_ORG_ADMIN_ROLES.has(role);
}

function isManagerRole(role: AppRole): boolean {
  return MANAGER_ROLES.has(role);
}

function getManagedStructureIds(
  db: FocusDatabaseSchema,
  actor: UserAccountRecord
): Set<string> {
  const ids = new Set<string>();
  if (actor.structureId) ids.add(actor.structureId);
  for (const s of db.structures) {
    if (s.organizationId === actor.organizationId && s.leadUserId === actor.id) {
      ids.add(s.id);
    }
  }
  return ids;
}

function canActorManageGoal(
  db: FocusDatabaseSchema,
  actor: UserAccountRecord,
  goal: CompetitiveGoalRecord
): boolean {
  if (isPlatformOwner(actor.role)) return false;
  if (goal.organizationId !== actor.organizationId) return false;
  if (isFullOrgAdmin(actor.role)) return true;
  if (!isManagerRole(actor.role)) return false;
  if (goal.createdById === actor.id) return true;
  if (!goal.structureId) return false;
  return getManagedStructureIds(db, actor).has(goal.structureId);
}

function canActorManageAssignment(
  db: FocusDatabaseSchema,
  actor: UserAccountRecord,
  goal: CompetitiveGoalRecord,
  assignment: CompetitiveGoalAssignmentRecord
): boolean {
  if (canActorManageGoal(db, actor, goal)) return true;
  if (!isManagerRole(actor.role) || assignment.organizationId !== actor.organizationId) return false;
  if (!assignment.structureId) return false;
  return getManagedStructureIds(db, actor).has(assignment.structureId);
}

export function ensureCompetitiveGoalCollections(db: FocusDatabaseSchema): void {
  if (!Array.isArray(db.competitiveGoals)) db.competitiveGoals = [];
  if (!Array.isArray(db.competitiveGoalAssignments)) db.competitiveGoalAssignments = [];
  if (!Array.isArray(db.competitiveGoalPausePeriods)) db.competitiveGoalPausePeriods = [];
  if (!Array.isArray(db.competitiveGoalSubmissions)) db.competitiveGoalSubmissions = [];
  if (!Array.isArray(db.competitiveGoalRewardAwards)) db.competitiveGoalRewardAwards = [];
}

function appendGoalAudit(
  db: FocusDatabaseSchema,
  actor: UserAccountRecord,
  action: string,
  summary: string,
  targetId: string,
  nowIso: string
): void {
  if (!Array.isArray(db.auditLogs)) db.auditLogs = [];
  const head = db.auditLogs[0];
  const prevSeq = typeof head?.sequence === 'number' ? head.sequence : db.auditLogs.length;
  const entry: AuditLogRecord = {
    id: generateId('aud'),
    organizationId: actor.organizationId,
    domain: actor.domain,
    actorId: actor.id,
    actorEmail: actor.email,
    actorRole: actor.role,
    action,
    resourceType: 'competitive_goal',
    targetId,
    summary,
    sequence: prevSeq + 1,
    createdAt: nowIso,
  };
  db.auditLogs.unshift(entry);
}

function pushNotification(
  db: FocusDatabaseSchema,
  userId: string,
  organizationId: string,
  title: string,
  message: string,
  kind: NotificationRecord['kind'],
  nowIso: string
): void {
  if (!Array.isArray(db.notifications)) db.notifications = [];
  db.notifications.unshift({
    id: generateId('ntf'),
    userId,
    organizationId,
    title,
    message,
    kind,
    read: false,
    createdAt: nowIso,
  });
}

export function computeLiveDurations(
  assignment: CompetitiveGoalAssignmentRecord,
  pausePeriods: CompetitiveGoalPausePeriodRecord[],
  nowMs: number
): {
  totalElapsedSeconds: number;
  totalPausedSeconds: number;
  activeWorkingSeconds: number;
} {
  if (!assignment.startedAt) {
    return { totalElapsedSeconds: 0, totalPausedSeconds: 0, activeWorkingSeconds: 0 };
  }
  const startedMs = Date.parse(assignment.startedAt);
  if (!Number.isFinite(startedMs)) {
    return { totalElapsedSeconds: 0, totalPausedSeconds: 0, activeWorkingSeconds: 0 };
  }

  const endMs =
    assignment.status === 'pending_review' ||
    assignment.status === 'approved' ||
    assignment.status === 'rejected'
      ? Date.parse(assignment.submittedAt ?? assignment.completedAt ?? assignment.startedAt)
      : nowMs;

  const totalElapsedSeconds = Math.max(0, Math.floor((endMs - startedMs) / 1000));

  let totalPausedSeconds = 0;
  for (const p of pausePeriods) {
    const pStart = Date.parse(p.pausedAt);
    if (!Number.isFinite(pStart)) continue;
    const pEnd = p.resumedAt ? Date.parse(p.resumedAt) : endMs;
    if (!Number.isFinite(pEnd) || pEnd <= pStart) continue;
    totalPausedSeconds += Math.floor((pEnd - pStart) / 1000);
  }
  totalPausedSeconds = Math.min(totalElapsedSeconds, Math.max(0, totalPausedSeconds));

  const activeWorkingSeconds = Math.max(0, totalElapsedSeconds - totalPausedSeconds);
  return { totalElapsedSeconds, totalPausedSeconds, activeWorkingSeconds };
}

export function computeSpeedScore(
  activeWorkingSeconds: number,
  baselineSeconds: number
): number {
  if (!Number.isFinite(baselineSeconds) || baselineSeconds <= 0) {
    return 60;
  }
  if (activeWorkingSeconds <= 0) {
    return 100;
  }
  const ratio = activeWorkingSeconds / baselineSeconds;
  if (ratio <= 0.5) {
    return 100;
  }
  if (ratio <= 1.0) {
    // 0.5 -> 100, 1.0 -> 60
    return round2(100 - (ratio - 0.5) * 80);
  }
  // 1.0 -> 60, 1.5+ -> 0
  return round2(Math.max(0, 60 - (ratio - 1.0) * 120));
}

export function calculatePerformanceScoreAndCoins(params: {
  goal: CompetitiveGoalRecord;
  qualityScore: number;
  activeWorkingSeconds: number;
  startedAtIso: string;
  submittedAtIso: string;
  projectedRankPosition?: number | null;
}): ScoreCalculationResult {
  const { goal, activeWorkingSeconds, startedAtIso, submittedAtIso } = params;
  const qualityScore = round2(clamp(params.qualityScore, 0, 100));
  const startedMs = Date.parse(startedAtIso);
  const submittedMs = Date.parse(submittedAtIso);
  const deadlineMs = Date.parse(goal.deadlineAt);
  const isLate = Number.isFinite(deadlineMs) && Number.isFinite(submittedMs) ? submittedMs > deadlineMs : false;

  const deadlineScore = isLate ? 0 : 100;
  const baselineSeconds =
    goal.scoring.expectedDurationSeconds && goal.scoring.expectedDurationSeconds > 0
      ? goal.scoring.expectedDurationSeconds
      : Number.isFinite(deadlineMs) && Number.isFinite(startedMs) && deadlineMs > startedMs
      ? Math.max(60, Math.floor((deadlineMs - startedMs) / 1000))
      : 3600;

  const speedScore = computeSpeedScore(activeWorkingSeconds, baselineSeconds);
  const speedBonusEligible = qualityScore >= goal.scoring.minQualityForSpeedBonus;

  const rawComposite =
    qualityScore * (goal.scoring.qualityWeightPct / 100) +
    speedScore * (goal.scoring.speedWeightPct / 100) +
    deadlineScore * (goal.scoring.deadlineWeightPct / 100);
  const finalPerformanceScore = round2(clamp(rawComposite, 0, 100));

  const mode = goal.distributionMode;
  const baseCoins = mode === 'competitive' ? 0 : Math.max(0, Math.round(goal.scoring.baseCoins));
  const qualityBonusCoins = Math.round(goal.scoring.maxQualityBonusCoins * (qualityScore / 100));
  const speedBonusCoins = speedBonusEligible
    ? Math.round(goal.scoring.maxSpeedBonusCoins * (speedScore / 100))
    : 0;
  const deadlineBonusCoins = !isLate ? Math.max(0, Math.round(goal.scoring.deadlineBonusCoins)) : 0;

  let rankingBonusCoins = 0;
  if ((mode === 'competitive' || mode === 'hybrid') && speedBonusEligible && params.projectedRankPosition) {
    if (params.projectedRankPosition === 1) rankingBonusCoins = Math.round(goal.scoring.rank1BonusCoins);
    else if (params.projectedRankPosition === 2) rankingBonusCoins = Math.round(goal.scoring.rank2BonusCoins);
    else if (params.projectedRankPosition === 3) rankingBonusCoins = Math.round(goal.scoring.rank3BonusCoins);
  }

  const totalCoins =
    baseCoins + qualityBonusCoins + speedBonusCoins + deadlineBonusCoins + rankingBonusCoins;

  return {
    qualityScore,
    speedScore,
    deadlineScore,
    finalPerformanceScore,
    speedBonusEligible,
    isLate,
    baseCoins,
    qualityBonusCoins,
    speedBonusCoins,
    deadlineBonusCoins,
    rankingBonusCoins,
    totalCoins,
  };
}

export class CompetitiveGoalBackendService {
  private readonly store: PersistentStateStore<FocusDatabaseSchema>;
  private readonly clock: () => number;

  constructor(
    store: PersistentStateStore<FocusDatabaseSchema>,
    options?: { clock?: () => number }
  ) {
    this.store = store;
    this.clock = options?.clock ?? (() => Date.now());
  }

  private nowMs(): number {
    return this.clock();
  }

  private nowIso(): string {
    return new Date(this.clock()).toISOString();
  }

  private requireTenantActor(db: FocusDatabaseSchema, actorId: string): UserAccountRecord {
    const actor = db.users.find((u) => u.id === actorId);
    if (!actor) {
      throw new ApiHttpError(404, 'ACTOR_NOT_FOUND', 'User account not found.');
    }
    if (isPlatformOwner(actor.role)) {
      throw new ApiHttpError(
        403,
        'PLATFORM_PRIVACY_BOUNDARY_DENIED',
        'Platform Owner privacy wall strictly forbids accessing employee goals or operational performance data.'
      );
    }
    return actor;
  }

  private buildAssignmentView(
    db: FocusDatabaseSchema,
    assignment: CompetitiveGoalAssignmentRecord,
    goal: CompetitiveGoalRecord,
    nowMs: number
  ): CompetitiveGoalAssignmentView {
    const pausePeriods = (db.competitiveGoalPausePeriods ?? [])
      .filter((p) => p.assignmentId === assignment.id && p.organizationId === assignment.organizationId)
      .sort((a, b) => a.pausedAt.localeCompare(b.pausedAt));
    const submissions = (db.competitiveGoalSubmissions ?? [])
      .filter((s) => s.assignmentId === assignment.id && s.organizationId === assignment.organizationId)
      .sort((a, b) => b.attemptNumber - a.attemptNumber);
    const awards = (db.competitiveGoalRewardAwards ?? [])
      .filter((a) => a.assignmentId === assignment.id && a.organizationId === assignment.organizationId)
      .sort((a, b) => b.awardedAt.localeCompare(a.awardedAt));

    const live = computeLiveDurations(assignment, pausePeriods, nowMs);
    const speedBonusEligible =
      typeof assignment.qualityScore === 'number'
        ? assignment.qualityScore >= goal.scoring.minQualityForSpeedBonus
        : true;

    return {
      ...assignment,
      goal,
      pausePeriods,
      submissions,
      awards,
      liveElapsedSeconds: live.totalElapsedSeconds,
      liveActiveSeconds: live.activeWorkingSeconds,
      speedBonusEligible,
    };
  }

  private getComparisonKey(goal: CompetitiveGoalRecord): string {
    return (goal.comparisonGroupKey && goal.comparisonGroupKey.trim()) || goal.id;
  }

  private recomputeGroupRankings(
    db: FocusDatabaseSchema,
    orgId: string,
    comparisonKey: string
  ): CompetitiveGoalAssignmentRecord[] {
    const matchingGoalIds = new Set(
      (db.competitiveGoals ?? [])
        .filter((g) => g.organizationId === orgId && this.getComparisonKey(g) === comparisonKey)
        .map((g) => g.id)
    );
    const approved = (db.competitiveGoalAssignments ?? [])
      .filter(
        (a) =>
          a.organizationId === orgId &&
          matchingGoalIds.has(a.goalId) &&
          a.status === 'approved' &&
          typeof a.finalPerformanceScore === 'number'
      )
      .sort((a, b) => {
        const scoreDiff = (b.finalPerformanceScore ?? 0) - (a.finalPerformanceScore ?? 0);
        if (Math.abs(scoreDiff) > 0.001) return scoreDiff;
        const speedDiff = a.activeWorkingSeconds - b.activeWorkingSeconds;
        if (speedDiff !== 0) return speedDiff;
        return (a.submittedAt ?? '').localeCompare(b.submittedAt ?? '');
      });

    approved.forEach((a, idx) => {
      a.rankPosition = idx + 1;
    });
    return approved;
  }

  private buildRankingGroups(
    db: FocusDatabaseSchema,
    orgId: string,
    visibleGoalIds: Set<string>
  ): CompetitiveGoalRankingGroup[] {
    const goalsByKey = new Map<string, CompetitiveGoalRecord[]>();
    for (const g of db.competitiveGoals ?? []) {
      if (g.organizationId !== orgId || !visibleGoalIds.has(g.id)) continue;
      const key = this.getComparisonKey(g);
      const list = goalsByKey.get(key) ?? [];
      list.push(g);
      goalsByKey.set(key, list);
    }

    const groups: CompetitiveGoalRankingGroup[] = [];
    for (const [groupKey, groupGoals] of goalsByKey.entries()) {
      const goalMap = new Map(groupGoals.map((g) => [g.id, g]));
      const approved = (db.competitiveGoalAssignments ?? [])
        .filter(
          (a) =>
            a.organizationId === orgId &&
            goalMap.has(a.goalId) &&
            a.status === 'approved' &&
            typeof a.finalPerformanceScore === 'number'
        )
        .sort((a, b) => {
          const scoreDiff = (b.finalPerformanceScore ?? 0) - (a.finalPerformanceScore ?? 0);
          if (Math.abs(scoreDiff) > 0.001) return scoreDiff;
          const speedDiff = a.activeWorkingSeconds - b.activeWorkingSeconds;
          if (speedDiff !== 0) return speedDiff;
          return (a.submittedAt ?? '').localeCompare(b.submittedAt ?? '');
        });

      if (approved.length === 0) continue;

      const repGoal = groupGoals[0]!;
      const entries: CompetitiveGoalRankingEntry[] = approved.map((a, idx) => {
        const g = goalMap.get(a.goalId) ?? repGoal;
        return {
          rank: idx + 1,
          assignmentId: a.id,
          goalId: g.id,
          goalTitle: g.title,
          comparisonGroupKey: groupKey,
          userId: a.userId,
          userName: a.userName,
          structureName: a.structureName,
          qualityScore: a.qualityScore ?? 0,
          speedScore: a.speedScore ?? 0,
          deadlineScore: a.deadlineScore ?? 0,
          finalPerformanceScore: a.finalPerformanceScore ?? 0,
          totalElapsedSeconds: a.totalElapsedSeconds,
          activeWorkingSeconds: a.activeWorkingSeconds,
          isLate: Boolean(a.isLate),
          coinsAwarded: a.coinsAwarded,
          rankingBonusAwarded: a.rankingBonusAwarded,
          completedAt: a.completedAt ?? a.reviewedAt ?? a.submittedAt ?? a.updatedAt,
        };
      });

      groups.push({
        groupKey,
        label: repGoal.comparisonGroupKey?.trim() || repGoal.title,
        distributionMode: repGoal.distributionMode,
        scoring: repGoal.scoring,
        entries,
      });
    }

    return groups;
  }

  getDashboard(actorId: string): CompetitiveGoalsDashboardPayload {
    const db = this.store.read();
    ensureCompetitiveGoalCollections(db);
    const actor = this.requireTenantActor(db, actorId);
    const orgId = actor.organizationId;
    const nowMs = this.nowMs();
    const isManager = isManagerRole(actor.role);
    const fullAdmin = isFullOrgAdmin(actor.role);
    const managedStructures = getManagedStructureIds(db, actor);

    const orgGoals = (db.competitiveGoals ?? []).filter((g) => g.organizationId === orgId);
    const goalMap = new Map(orgGoals.map((g) => [g.id, g]));

    const myAssignmentsRaw = (db.competitiveGoalAssignments ?? []).filter(
      (a) => a.organizationId === orgId && a.userId === actor.id
    );
    const myAssignments = myAssignmentsRaw
      .map((a) => {
        const g = goalMap.get(a.goalId);
        return g ? this.buildAssignmentView(db, a, g, nowMs) : null;
      })
      .filter((v): v is CompetitiveGoalAssignmentView => v !== null)
      .sort((a, b) => b.assignedAt.localeCompare(a.assignedAt));

    const managedAssignmentsRaw = isManager
      ? (db.competitiveGoalAssignments ?? []).filter((a) => {
          if (a.organizationId !== orgId) return false;
          const g = goalMap.get(a.goalId);
          if (!g) return false;
          return canActorManageAssignment(db, actor, g, a);
        })
      : [];

    const managedAssignments = managedAssignmentsRaw
      .map((a) => {
        const g = goalMap.get(a.goalId);
        return g ? this.buildAssignmentView(db, a, g, nowMs) : null;
      })
      .filter((v): v is CompetitiveGoalAssignmentView => v !== null)
      .sort((a, b) => {
        if (a.status === 'pending_review' && b.status !== 'pending_review') return -1;
        if (b.status === 'pending_review' && a.status !== 'pending_review') return 1;
        return (b.submittedAt ?? b.assignedAt).localeCompare(a.submittedAt ?? a.assignedAt);
      });

    const reviewQueue = managedAssignments.filter((a) => a.status === 'pending_review');

    const visibleGoals = orgGoals.filter((g) => {
      if (isManager && canActorManageGoal(db, actor, g)) return true;
      return myAssignmentsRaw.some((a) => a.goalId === g.id);
    });

    const metricsSource = isManager ? managedAssignments : myAssignments;
    const approvedList = metricsSource.filter((a) => a.status === 'approved');
    const submittedOrApproved = metricsSource.filter((a) => typeof a.isLate === 'boolean');
    const avgCompletion =
      approvedList.length > 0
        ? Math.round(
            approvedList.reduce((acc, a) => acc + a.totalElapsedSeconds, 0) / approvedList.length
          )
        : 0;
    const avgActive =
      approvedList.length > 0
        ? Math.round(
            approvedList.reduce((acc, a) => acc + a.activeWorkingSeconds, 0) / approvedList.length
          )
        : 0;
    const avgQuality =
      approvedList.length > 0
        ? round2(
            approvedList.reduce((acc, a) => acc + (a.qualityScore ?? 0), 0) / approvedList.length
          )
        : 0;

    const summary: CompetitiveGoalsMetricsSummary = {
      totalGoals: visibleGoals.length,
      totalAssignments: metricsSource.length,
      assignedCount: metricsSource.filter((a) => a.status === 'assigned').length,
      inProgressCount: metricsSource.filter((a) => a.status === 'in_progress').length,
      pausedCount: metricsSource.filter((a) => a.status === 'paused').length,
      pendingReviewCount: metricsSource.filter((a) => a.status === 'pending_review').length,
      correctionsRequestedCount: metricsSource.filter((a) => a.status === 'corrections_requested').length,
      approvedCount: approvedList.length,
      rejectedCount: metricsSource.filter((a) => a.status === 'rejected').length,
      onTimeCount: submittedOrApproved.filter((a) => a.isLate === false).length,
      lateCount: submittedOrApproved.filter((a) => a.isLate === true).length,
      averageCompletionSeconds: avgCompletion,
      averageActiveSeconds: avgActive,
      averageQualityScore: avgQuality,
      totalCoinsIssued: approvedList.reduce((acc, a) => acc + a.coinsAwarded, 0),
    };

    const goalSummaries = visibleGoals
      .map((g) => {
        const gAssigns = (db.competitiveGoalAssignments ?? []).filter(
          (a) => a.organizationId === orgId && a.goalId === g.id
        );
        const scopedAssigns = isManager
          ? gAssigns
          : gAssigns.filter((a) => a.userId === actor.id);
        const gApproved = scopedAssigns.filter((a) => a.status === 'approved');
        return {
          ...g,
          assignmentCount: scopedAssigns.length,
          pendingReviewCount: scopedAssigns.filter((a) => a.status === 'pending_review').length,
          approvedCount: gApproved.length,
          averageActiveSeconds:
            gApproved.length > 0
              ? Math.round(
                  gApproved.reduce((s, a) => s + a.activeWorkingSeconds, 0) / gApproved.length
                )
              : 0,
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    // Only allow rankings for comparable groups where actor is a manager OR participant
    const rankingGoalIds = new Set(visibleGoals.map((g) => g.id));
    const rankings = this.buildRankingGroups(db, orgId, rankingGoalIds);

    const coinHistory = (db.ledger ?? [])
      .filter((l) => {
        if (l.organizationId !== orgId) return false;
        if (l.source !== 'goal_performance' && !l.goalId) return false;
        if (isManager && fullAdmin) return true;
        if (isManager) {
          if (l.userId === actor.id) return true;
          const emp = db.users.find((u) => u.id === l.userId);
          return Boolean(emp?.structureId && managedStructures.has(emp.structureId));
        }
        return l.userId === actor.id;
      })
      .map((l) => ({
        id: l.id,
        goalId: l.goalId,
        goalTitle: l.goalTitle,
        goalAssignmentId: l.goalAssignmentId,
        userId: l.userId,
        userName: l.userName,
        amount: l.amount,
        source: l.source,
        reason: l.reason,
        actorId: l.actorId,
        actorName: l.actorName,
        createdAt: l.createdAt,
      }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const assignableEmployees = isManager
      ? db.users
          .filter((u) => {
            if (u.organizationId !== orgId || u.status !== 'active') return false;
            if (isPlatformOwner(u.role)) return false;
            if (fullAdmin) return true;
            return Boolean(u.structureId && managedStructures.has(u.structureId));
          })
          .map((u) => {
            const struct = u.structureId
              ? db.structures.find((s) => s.id === u.structureId && s.organizationId === orgId)
              : undefined;
            return {
              id: u.id,
              displayName: u.displayName,
              role: u.role,
              structureId: u.structureId,
              structureName: struct?.name,
            };
          })
      : [];

    const assignableTeams = isManager
      ? db.structures
          .filter((s) => {
            if (s.organizationId !== orgId || !s.active) return false;
            if (fullAdmin) return true;
            return managedStructures.has(s.id);
          })
          .map((s) => ({
            id: s.id,
            name: s.name,
            structureType: s.structureType,
            memberCount: db.users.filter(
              (u) => u.organizationId === orgId && u.status === 'active' && u.structureId === s.id
            ).length,
          }))
      : [];

    return {
      isManager,
      serverNowUtc: new Date(nowMs).toISOString(),
      summary,
      goals: goalSummaries,
      myAssignments,
      managedAssignments,
      reviewQueue,
      rankings,
      coinHistory,
      assignableEmployees,
      assignableTeams,
    };
  }

  async createGoal(
    actorId: string,
    input: CreateCompetitiveGoalInput
  ): Promise<{ goal: CompetitiveGoalRecord; assignments: CompetitiveGoalAssignmentRecord[] }> {
    const title = (input.title ?? '').trim();
    if (title.length < 2) {
      throw new ApiHttpError(400, 'INVALID_TITLE', 'Goal title must be at least 2 characters.');
    }
    const deadlineMs = Date.parse(input.deadlineAt ?? '');
    if (!Number.isFinite(deadlineMs)) {
      throw new ApiHttpError(400, 'INVALID_DEADLINE', 'A valid UTC deadline date/time is required.');
    }

    const distributionMode: CompetitiveGoalDistributionMode =
      input.distributionMode === 'competitive' ||
      input.distributionMode === 'hybrid' ||
      input.distributionMode === 'individual'
        ? input.distributionMode
        : 'hybrid';

    const qualityWeightPct =
      input.qualityWeightPct !== undefined ? Number(input.qualityWeightPct) : DEFAULT_WEIGHTS.qualityWeightPct;
    const speedWeightPct =
      input.speedWeightPct !== undefined ? Number(input.speedWeightPct) : DEFAULT_WEIGHTS.speedWeightPct;
    const deadlineWeightPct =
      input.deadlineWeightPct !== undefined ? Number(input.deadlineWeightPct) : DEFAULT_WEIGHTS.deadlineWeightPct;

    if (
      !Number.isFinite(qualityWeightPct) ||
      !Number.isFinite(speedWeightPct) ||
      !Number.isFinite(deadlineWeightPct) ||
      qualityWeightPct < 0 ||
      speedWeightPct < 0 ||
      deadlineWeightPct < 0 ||
      qualityWeightPct > 100 ||
      speedWeightPct > 100 ||
      deadlineWeightPct > 100
    ) {
      throw new ApiHttpError(400, 'INVALID_WEIGHTS', 'Scoring weights must be between 0% and 100%.');
    }

    const weightsSum = round2(qualityWeightPct + speedWeightPct + deadlineWeightPct);
    if (Math.abs(weightsSum - 100) > 0.01) {
      throw new ApiHttpError(
        400,
        'WEIGHTS_MUST_SUM_100',
        `Scoring weights must sum to 100% (currently ${weightsSum}%).`
      );
    }

    const minQualityForSpeedBonus = Math.round(
      clamp(input.minQualityForSpeedBonus ?? 70, 0, 100)
    );
    const expectedDurationSeconds =
      input.expectedDurationMinutes !== undefined && Number(input.expectedDurationMinutes) > 0
        ? Math.round(Number(input.expectedDurationMinutes) * 60)
        : undefined;

    const scoring: CompetitiveGoalScoringConfig = {
      qualityWeightPct: round2(qualityWeightPct),
      speedWeightPct: round2(speedWeightPct),
      deadlineWeightPct: round2(deadlineWeightPct),
      baseCoins: safePositiveInt(input.baseCoins, distributionMode === 'competitive' ? 0 : 100, 100_000),
      maxQualityBonusCoins: safePositiveInt(input.maxQualityBonusCoins, 60, 100_000),
      maxSpeedBonusCoins: safePositiveInt(input.maxSpeedBonusCoins, 40, 100_000),
      deadlineBonusCoins: safePositiveInt(input.deadlineBonusCoins, 25, 100_000),
      rank1BonusCoins: safePositiveInt(input.rank1BonusCoins, distributionMode === 'individual' ? 0 : 100, 100_000),
      rank2BonusCoins: safePositiveInt(input.rank2BonusCoins, distributionMode === 'individual' ? 0 : 60, 100_000),
      rank3BonusCoins: safePositiveInt(input.rank3BonusCoins, distributionMode === 'individual' ? 0 : 30, 100_000),
      minQualityForSpeedBonus,
      expectedDurationSeconds,
    };

    return this.store.update((db) => {
      ensureCompetitiveGoalCollections(db);
      const actor = this.requireTenantActor(db, actorId);
      if (!isManagerRole(actor.role)) {
        throw new ApiHttpError(
          403,
          'GOAL_MANAGE_PERMISSION_DENIED',
          'Only Business Owners and authorized Managers may create and assign performance goals.'
        );
      }

      const orgId = actor.organizationId;
      const fullAdmin = isFullOrgAdmin(actor.role);
      const managedStructures = getManagedStructureIds(db, actor);

      let targetStructureId: string | undefined;
      let targetStructureName: string | undefined;
      let targetUsers: UserAccountRecord[] = [];

      if (input.assignmentScope === 'team') {
        if (!input.structureId) {
          throw new ApiHttpError(400, 'TEAM_REQUIRED', 'Please select a team for team goal assignment.');
        }
        const struct = db.structures.find(
          (s) => s.id === input.structureId && s.organizationId === orgId
        );
        if (!struct) {
          throw new ApiHttpError(404, 'TEAM_NOT_FOUND', 'Selected team was not found in your organization.');
        }
        if (!fullAdmin && !managedStructures.has(struct.id)) {
          throw new ApiHttpError(403, 'STRUCTURE_SCOPE_DENIED', 'Cannot assign goals outside your managed teams.');
        }
        targetStructureId = struct.id;
        targetStructureName = struct.name;
        targetUsers = db.users.filter(
          (u) =>
            u.organizationId === orgId &&
            u.status === 'active' &&
            u.structureId === struct.id &&
            !isPlatformOwner(u.role)
        );
        if (targetUsers.length === 0) {
          throw new ApiHttpError(400, 'TEAM_EMPTY', 'The selected team has no active members to assign.');
        }
      } else {
        const requestedIds = Array.from(new Set((input.assigneeUserIds ?? []).filter(Boolean)));
        if (requestedIds.length === 0) {
          throw new ApiHttpError(400, 'ASSIGNEE_REQUIRED', 'Please assign this goal to at least one employee.');
        }
        for (const uid of requestedIds) {
          const user = db.users.find((u) => u.id === uid && u.organizationId === orgId && !isPlatformOwner(u.role));
          if (!user) {
            throw new ApiHttpError(
              404,
              'ASSIGNEE_NOT_FOUND',
              'One or more selected employees were not found in your organization.'
            );
          }
          if (!fullAdmin && (!user.structureId || !managedStructures.has(user.structureId))) {
            throw new ApiHttpError(
              403,
              'ASSIGNEE_SCOPE_DENIED',
              'Cannot assign goals to employees outside your managed teams.'
            );
          }
          targetUsers.push(user);
        }
        if (targetUsers.length === 1 && targetUsers[0]!.structureId) {
          const struct = db.structures.find(
            (s) => s.id === targetUsers[0]!.structureId && s.organizationId === orgId
          );
          targetStructureId = struct?.id;
          targetStructureName = struct?.name;
        }
      }

      const nowIso = this.nowIso();
      const goal: CompetitiveGoalRecord = {
        id: generateId('cgl'),
        organizationId: orgId,
        domain: actor.domain === 'school' ? 'school' : 'work',
        title,
        description: (input.description ?? '').trim(),
        requirements: (input.requirements ?? '').trim(),
        qualityStandards: (input.qualityStandards ?? '').trim(),
        completionCriteria: (input.completionCriteria ?? '').trim(),
        comparisonGroupKey: input.comparisonGroupKey?.trim() || undefined,
        assignmentScope:
          input.assignmentScope === 'team'
            ? 'team'
            : targetUsers.length > 1
            ? 'multi_employee'
            : 'individual',
        structureId: targetStructureId,
        structureName: targetStructureName,
        deadlineAt: new Date(deadlineMs).toISOString(),
        distributionMode,
        scoring,
        allowPause: input.allowPause !== false,
        status: 'active',
        createdById: actor.id,
        createdByName: actor.displayName,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      db.competitiveGoals!.unshift(goal);

      const assignments: CompetitiveGoalAssignmentRecord[] = [];
      for (const user of targetUsers) {
        const userStruct = user.structureId
          ? db.structures.find((s) => s.id === user.structureId && s.organizationId === orgId)
          : undefined;
        const assignment: CompetitiveGoalAssignmentRecord = {
          id: generateId('cga'),
          organizationId: orgId,
          goalId: goal.id,
          userId: user.id,
          userName: user.displayName,
          structureId: userStruct?.id,
          structureName: userStruct?.name,
          status: 'assigned',
          assignedAt: nowIso,
          totalElapsedSeconds: 0,
          totalPausedSeconds: 0,
          activeWorkingSeconds: 0,
          submissionCount: 0,
          baseCoinsAwarded: 0,
          qualityBonusAwarded: 0,
          speedBonusAwarded: 0,
          deadlineBonusAwarded: 0,
          rankingBonusAwarded: 0,
          coinsAwarded: 0,
          rewardIssued: false,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        db.competitiveGoalAssignments!.unshift(assignment);
        assignments.push(assignment);

        pushNotification(
          db,
          user.id,
          orgId,
          'New Goal Assigned',
          `You were assigned "${goal.title}" (${distributionMode}). Press Start Goal when you begin working.`,
          'task',
          nowIso
        );
      }

      appendGoalAudit(
        db,
        actor,
        'COMPETITIVE_GOAL_CREATED',
        `Created ${goal.distributionMode} goal "${goal.title}" for ${assignments.length} employee(s)`,
        goal.id,
        nowIso
      );

      return { goal, assignments };
    });
  }

  async startGoal(actorId: string, assignmentId: string): Promise<CompetitiveGoalAssignmentView> {
    return this.store.update((db) => {
      ensureCompetitiveGoalCollections(db);
      const actor = this.requireTenantActor(db, actorId);
      const assignment = db.competitiveGoalAssignments!.find((a) => a.id === assignmentId);
      if (!assignment) {
        throw new ApiHttpError(404, 'ASSIGNMENT_NOT_FOUND', 'Goal assignment not found.');
      }
      if (assignment.organizationId !== actor.organizationId) {
        throw new ApiHttpError(403, 'CROSS_ORG_DENIED', 'Cross-organization access denied.');
      }
      if (assignment.userId !== actor.id) {
        throw new ApiHttpError(403, 'ONLY_ASSIGNEE_CAN_START', 'Only the assigned employee can start this goal.');
      }
      if (assignment.status !== 'assigned') {
        throw new ApiHttpError(409, 'GOAL_ALREADY_STARTED', 'This goal has already been started.');
      }
      const goal = db.competitiveGoals!.find((g) => g.id === assignment.goalId);
      if (!goal) {
        throw new ApiHttpError(404, 'GOAL_NOT_FOUND', 'Parent goal record not found.');
      }

      const nowIso = this.nowIso();
      assignment.startedAt = nowIso;
      assignment.status = 'in_progress';
      assignment.updatedAt = nowIso;

      appendGoalAudit(
        db,
        actor,
        'COMPETITIVE_GOAL_STARTED',
        `Started goal "${goal.title}" at server UTC ${nowIso}`,
        assignment.id,
        nowIso
      );

      return this.buildAssignmentView(db, assignment, goal, this.nowMs());
    });
  }

  async pauseGoal(
    actorId: string,
    assignmentId: string,
    reason?: string
  ): Promise<CompetitiveGoalAssignmentView> {
    return this.store.update((db) => {
      ensureCompetitiveGoalCollections(db);
      const actor = this.requireTenantActor(db, actorId);
      const assignment = db.competitiveGoalAssignments!.find((a) => a.id === assignmentId);
      if (!assignment) {
        throw new ApiHttpError(404, 'ASSIGNMENT_NOT_FOUND', 'Goal assignment not found.');
      }
      if (assignment.organizationId !== actor.organizationId) {
        throw new ApiHttpError(403, 'CROSS_ORG_DENIED', 'Cross-organization access denied.');
      }
      if (assignment.userId !== actor.id) {
        throw new ApiHttpError(403, 'ONLY_ASSIGNEE_CAN_PAUSE', 'Only the assigned employee can pause this goal.');
      }
      const goal = db.competitiveGoals!.find((g) => g.id === assignment.goalId);
      if (!goal) throw new ApiHttpError(404, 'GOAL_NOT_FOUND', 'Goal not found.');
      if (!goal.allowPause) {
        throw new ApiHttpError(400, 'PAUSE_NOT_ALLOWED', 'Pausing is disabled for this goal.');
      }
      if (assignment.status !== 'in_progress') {
        throw new ApiHttpError(409, 'INVALID_STATUS_FOR_PAUSE', 'Only in-progress goals can be paused.');
      }

      const nowMs = this.nowMs();
      const nowIso = new Date(nowMs).toISOString();
      const pausePeriod: CompetitiveGoalPausePeriodRecord = {
        id: generateId('cgp'),
        organizationId: actor.organizationId,
        assignmentId: assignment.id,
        goalId: goal.id,
        userId: actor.id,
        pausedAt: nowIso,
        reason: (reason ?? '').trim() || undefined,
        createdAt: nowIso,
      };
      db.competitiveGoalPausePeriods!.push(pausePeriod);

      const allPauses = db.competitiveGoalPausePeriods!.filter((p) => p.assignmentId === assignment.id);
      const durations = computeLiveDurations(assignment, allPauses, nowMs);
      assignment.status = 'paused';
      assignment.pausedAt = nowIso;
      assignment.totalElapsedSeconds = durations.totalElapsedSeconds;
      assignment.totalPausedSeconds = durations.totalPausedSeconds;
      assignment.activeWorkingSeconds = durations.activeWorkingSeconds;
      assignment.updatedAt = nowIso;

      return this.buildAssignmentView(db, assignment, goal, nowMs);
    });
  }

  async resumeGoal(actorId: string, assignmentId: string): Promise<CompetitiveGoalAssignmentView> {
    return this.store.update((db) => {
      ensureCompetitiveGoalCollections(db);
      const actor = this.requireTenantActor(db, actorId);
      const assignment = db.competitiveGoalAssignments!.find((a) => a.id === assignmentId);
      if (!assignment) {
        throw new ApiHttpError(404, 'ASSIGNMENT_NOT_FOUND', 'Goal assignment not found.');
      }
      if (assignment.organizationId !== actor.organizationId) {
        throw new ApiHttpError(403, 'CROSS_ORG_DENIED', 'Cross-organization access denied.');
      }
      if (assignment.userId !== actor.id) {
        throw new ApiHttpError(403, 'ONLY_ASSIGNEE_CAN_RESUME', 'Only the assigned employee can resume this goal.');
      }
      if (assignment.status !== 'paused') {
        throw new ApiHttpError(409, 'GOAL_NOT_PAUSED', 'This goal is not currently paused.');
      }
      const goal = db.competitiveGoals!.find((g) => g.id === assignment.goalId);
      if (!goal) throw new ApiHttpError(404, 'GOAL_NOT_FOUND', 'Goal not found.');

      const nowMs = this.nowMs();
      const nowIso = new Date(nowMs).toISOString();
      const openPause = db.competitiveGoalPausePeriods!.find(
        (p) => p.assignmentId === assignment.id && !p.resumedAt
      );
      if (openPause) {
        openPause.resumedAt = nowIso;
        openPause.durationSeconds = Math.max(
          0,
          Math.floor((nowMs - Date.parse(openPause.pausedAt)) / 1000)
        );
      }

      const allPauses = db.competitiveGoalPausePeriods!.filter((p) => p.assignmentId === assignment.id);
      const durations = computeLiveDurations(assignment, allPauses, nowMs);
      assignment.status = 'in_progress';
      assignment.pausedAt = undefined;
      assignment.totalElapsedSeconds = durations.totalElapsedSeconds;
      assignment.totalPausedSeconds = durations.totalPausedSeconds;
      assignment.activeWorkingSeconds = durations.activeWorkingSeconds;
      assignment.updatedAt = nowIso;

      return this.buildAssignmentView(db, assignment, goal, nowMs);
    });
  }

  async submitGoalCompletion(
    actorId: string,
    assignmentId: string,
    input: { note?: string; evidenceUrl?: string } = {}
  ): Promise<CompetitiveGoalAssignmentView> {
    return this.store.update((db) => {
      ensureCompetitiveGoalCollections(db);
      const actor = this.requireTenantActor(db, actorId);
      const assignment = db.competitiveGoalAssignments!.find((a) => a.id === assignmentId);
      if (!assignment) {
        throw new ApiHttpError(404, 'ASSIGNMENT_NOT_FOUND', 'Goal assignment not found.');
      }
      if (assignment.organizationId !== actor.organizationId) {
        throw new ApiHttpError(403, 'CROSS_ORG_DENIED', 'Cross-organization access denied.');
      }
      if (assignment.userId !== actor.id) {
        throw new ApiHttpError(403, 'ONLY_ASSIGNEE_CAN_SUBMIT', 'Only the assigned employee can submit this goal.');
      }
      if (!assignment.startedAt) {
        throw new ApiHttpError(
          409,
          'GOAL_NOT_STARTED',
          'You must press "Start Goal" before submitting completion.'
        );
      }
      if (
        assignment.status !== 'in_progress' &&
        assignment.status !== 'paused' &&
        assignment.status !== 'corrections_requested'
      ) {
        throw new ApiHttpError(
          409,
          'INVALID_SUBMISSION_STATUS',
          `Cannot submit completion when goal status is "${assignment.status}".`
        );
      }

      const goal = db.competitiveGoals!.find((g) => g.id === assignment.goalId);
      if (!goal) throw new ApiHttpError(404, 'GOAL_NOT_FOUND', 'Goal not found.');

      const nowMs = this.nowMs();
      const nowIso = new Date(nowMs).toISOString();

      // Close any open pause period cleanly on submission
      const openPause = db.competitiveGoalPausePeriods!.find(
        (p) => p.assignmentId === assignment.id && !p.resumedAt
      );
      if (openPause) {
        openPause.resumedAt = nowIso;
        openPause.durationSeconds = Math.max(
          0,
          Math.floor((nowMs - Date.parse(openPause.pausedAt)) / 1000)
        );
      }

      const allPauses = db.competitiveGoalPausePeriods!.filter((p) => p.assignmentId === assignment.id);
      // Set temporary submittedAt so computeLiveDurations uses exact submission timestamp
      assignment.submittedAt = nowIso;
      assignment.pausedAt = undefined;
      assignment.status = 'pending_review';
      const durations = computeLiveDurations(assignment, allPauses, nowMs);
      const isLate = nowMs > Date.parse(goal.deadlineAt);

      assignment.totalElapsedSeconds = durations.totalElapsedSeconds;
      assignment.totalPausedSeconds = durations.totalPausedSeconds;
      assignment.activeWorkingSeconds = durations.activeWorkingSeconds;
      assignment.isLate = isLate;
      assignment.submissionNote = (input.note ?? '').trim() || undefined;
      assignment.submissionCount = (assignment.submissionCount ?? 0) + 1;
      assignment.updatedAt = nowIso;

      const submission: CompetitiveGoalSubmissionRecord = {
        id: generateId('cgs'),
        organizationId: actor.organizationId,
        assignmentId: assignment.id,
        goalId: goal.id,
        userId: actor.id,
        attemptNumber: assignment.submissionCount,
        submittedAt: nowIso,
        elapsedSecondsAtSubmit: durations.totalElapsedSeconds,
        activeSecondsAtSubmit: durations.activeWorkingSeconds,
        isLate,
        note: (input.note ?? '').trim(),
        evidenceUrl: sanitizeEvidenceUrl(input.evidenceUrl),
      };
      db.competitiveGoalSubmissions!.push(submission);

      // Notify authorized manager(s) — zero coins awarded until manager quality review!
      const managersToNotify = new Set<string>();
      if (goal.createdById && goal.createdById !== actor.id) {
        managersToNotify.add(goal.createdById);
      }
      for (const u of db.users) {
        if (u.organizationId !== actor.organizationId || u.status !== 'active' || u.id === actor.id) continue;
        if (isFullOrgAdmin(u.role)) {
          managersToNotify.add(u.id);
        }
      }
      for (const mgrId of managersToNotify) {
        pushNotification(
          db,
          mgrId,
          actor.organizationId,
          'Goal Pending Quality Review',
          `${actor.displayName} submitted "${goal.title}" for manager review.`,
          'task',
          nowIso
        );
      }

      appendGoalAudit(
        db,
        actor,
        'COMPETITIVE_GOAL_SUBMITTED',
        `Submitted completion for "${goal.title}" (attempt #${submission.attemptNumber}, ${isLate ? 'late' : 'on-time'}, active ${durations.activeWorkingSeconds}s)`,
        assignment.id,
        nowIso
      );

      return this.buildAssignmentView(db, assignment, goal, nowMs);
    });
  }

  async reviewGoalSubmission(
    actorId: string,
    assignmentId: string,
    input: ReviewCompetitiveGoalInput
  ): Promise<{
    assignment: CompetitiveGoalAssignmentView;
    rewardAward?: CompetitiveGoalRewardAwardRecord;
    ledgerEntry?: CoinLedgerRecord;
  }> {
    const decision: CompetitiveGoalReviewDecision = input.decision;
    if (decision !== 'approved' && decision !== 'rejected' && decision !== 'corrections_requested') {
      throw new ApiHttpError(400, 'INVALID_DECISION', 'Decision must be approved, rejected, or corrections_requested.');
    }

    const reviewerNotes = (input.reviewerNotes ?? '').trim();
    if ((decision === 'rejected' || decision === 'corrections_requested') && reviewerNotes.length < 3) {
      throw new ApiHttpError(
        400,
        'REVIEW_EXPLANATION_REQUIRED',
        'Please provide a clear explanation when rejecting or requesting corrections.'
      );
    }

    if (decision === 'approved') {
      const q = Number(input.qualityScore);
      if (!Number.isFinite(q) || q < 0 || q > 100) {
        throw new ApiHttpError(
          400,
          'QUALITY_SCORE_REQUIRED',
          'A quality evaluation score between 0 and 100 is required to approve a goal.'
        );
      }
    }

    return this.store.update((db) => {
      ensureCompetitiveGoalCollections(db);
      const actor = this.requireTenantActor(db, actorId);
      const assignment = db.competitiveGoalAssignments!.find((a) => a.id === assignmentId);
      if (!assignment) {
        throw new ApiHttpError(404, 'ASSIGNMENT_NOT_FOUND', 'Goal assignment not found.');
      }
      if (assignment.organizationId !== actor.organizationId) {
        throw new ApiHttpError(403, 'CROSS_ORG_DENIED', 'Cross-organization review denied.');
      }
      const goal = db.competitiveGoals!.find((g) => g.id === assignment.goalId);
      if (!goal) throw new ApiHttpError(404, 'GOAL_NOT_FOUND', 'Parent goal not found.');

      if (!canActorManageAssignment(db, actor, goal, assignment)) {
        throw new ApiHttpError(
          403,
          'REVIEW_PERMISSION_DENIED',
          'You are not authorized to review this employee goal.'
        );
      }
      if (assignment.userId === actor.id && !isFullOrgAdmin(actor.role)) {
        throw new ApiHttpError(
          403,
          'SELF_APPROVAL_FORBIDDEN',
          'Managers cannot review or approve their own goal submissions.'
        );
      }
      if (assignment.rewardIssued && decision === 'approved') {
        throw new ApiHttpError(
          409,
          'REWARD_ALREADY_ISSUED',
          'FocusCoins reward has already been issued for this goal assignment.'
        );
      }
      if (assignment.status !== 'pending_review') {
        throw new ApiHttpError(
          409,
          'ASSIGNMENT_NOT_PENDING_REVIEW',
          `Only goals in pending_review can be reviewed (current status: "${assignment.status}").`
        );
      }

      const nowMs = this.nowMs();
      const nowIso = new Date(nowMs).toISOString();

      const latestSubmission = [...(db.competitiveGoalSubmissions ?? [])]
        .filter((s) => s.assignmentId === assignment.id)
        .sort((a, b) => b.attemptNumber - a.attemptNumber)[0];

      if (latestSubmission) {
        latestSubmission.reviewDecision = decision;
        latestSubmission.reviewerId = actor.id;
        latestSubmission.reviewerName = actor.displayName;
        latestSubmission.reviewerNotes = reviewerNotes || undefined;
        latestSubmission.reviewedAt = nowIso;
        if (decision === 'approved') {
          latestSubmission.qualityScore = round2(clamp(Number(input.qualityScore), 0, 100));
        }
      }

      assignment.reviewedAt = nowIso;
      assignment.reviewedById = actor.id;
      assignment.reviewedByName = actor.displayName;
      assignment.reviewerNotes = reviewerNotes || undefined;
      assignment.updatedAt = nowIso;

      if (decision === 'rejected' || decision === 'corrections_requested') {
        assignment.status = decision;
        if (typeof input.qualityScore === 'number' && Number.isFinite(input.qualityScore)) {
          assignment.qualityScore = round2(clamp(input.qualityScore, 0, 100));
        }
        pushNotification(
          db,
          assignment.userId,
          actor.organizationId,
          decision === 'rejected' ? 'Goal Submission Rejected' : 'Corrections Requested',
          `"${goal.title}": ${reviewerNotes}`,
          'task',
          nowIso
        );
        appendGoalAudit(
          db,
          actor,
          'COMPETITIVE_GOAL_REVIEWED',
          `Marked "${goal.title}" (${assignment.userName}) as ${decision}: ${reviewerNotes}`,
          assignment.id,
          nowIso
        );
        return { assignment: this.buildAssignmentView(db, assignment, goal, nowMs) };
      }

      // Check existing initial reward row (belt-and-suspenders anti-duplicate check matching DB UNIQUE constraint)
      const duplicateAward = (db.competitiveGoalRewardAwards ?? []).find(
        (a) =>
          a.organizationId === actor.organizationId &&
          a.assignmentId === assignment.id &&
          a.awardKind === 'initial'
      );
      if (duplicateAward) {
        throw new ApiHttpError(
          409,
          'REWARD_ALREADY_ISSUED',
          'Duplicate FocusCoins payout blocked: initial award already exists.'
        );
      }

      // Determine projected rank within comparable group
      const comparisonKey = this.getComparisonKey(goal);
      const preliminary = calculatePerformanceScoreAndCoins({
        goal,
        qualityScore: Number(input.qualityScore),
        activeWorkingSeconds: assignment.activeWorkingSeconds,
        startedAtIso: assignment.startedAt ?? nowIso,
        submittedAtIso: assignment.submittedAt ?? nowIso,
        projectedRankPosition: null,
      });

      const comparableGoalIds = new Set(
        (db.competitiveGoals ?? [])
          .filter((g) => g.organizationId === actor.organizationId && this.getComparisonKey(g) === comparisonKey)
          .map((g) => g.id)
      );
      const existingApproved = (db.competitiveGoalAssignments ?? [])
        .filter(
          (a) =>
            a.organizationId === actor.organizationId &&
            a.id !== assignment.id &&
            comparableGoalIds.has(a.goalId) &&
            a.status === 'approved' &&
            typeof a.finalPerformanceScore === 'number'
        )
        .sort((a, b) => {
          const scoreDiff = (b.finalPerformanceScore ?? 0) - (a.finalPerformanceScore ?? 0);
          if (Math.abs(scoreDiff) > 0.001) return scoreDiff;
          return a.activeWorkingSeconds - b.activeWorkingSeconds;
        });

      let projectedRank = 1;
      for (const peer of existingApproved) {
        const peerScore = peer.finalPerformanceScore ?? 0;
        if (
          peerScore > preliminary.finalPerformanceScore + 0.001 ||
          (Math.abs(peerScore - preliminary.finalPerformanceScore) <= 0.001 &&
            peer.activeWorkingSeconds < assignment.activeWorkingSeconds)
        ) {
          projectedRank += 1;
        }
      }

      const finalCalc = calculatePerformanceScoreAndCoins({
        goal,
        qualityScore: Number(input.qualityScore),
        activeWorkingSeconds: assignment.activeWorkingSeconds,
        startedAtIso: assignment.startedAt ?? nowIso,
        submittedAtIso: assignment.submittedAt ?? nowIso,
        projectedRankPosition: projectedRank,
      });

      assignment.status = 'approved';
      assignment.completedAt = assignment.submittedAt ?? nowIso;
      assignment.isLate = finalCalc.isLate;
      assignment.qualityScore = finalCalc.qualityScore;
      assignment.speedScore = finalCalc.speedScore;
      assignment.deadlineScore = finalCalc.deadlineScore;
      assignment.finalPerformanceScore = finalCalc.finalPerformanceScore;
      assignment.rankPosition = projectedRank;
      assignment.baseCoinsAwarded = finalCalc.baseCoins;
      assignment.qualityBonusAwarded = finalCalc.qualityBonusCoins;
      assignment.speedBonusAwarded = finalCalc.speedBonusCoins;
      assignment.deadlineBonusAwarded = finalCalc.deadlineBonusCoins;
      assignment.rankingBonusAwarded = finalCalc.rankingBonusCoins;
      assignment.coinsAwarded = finalCalc.totalCoins;
      assignment.rewardIssued = true;

      // Refresh group rankings cleanly
      this.recomputeGroupRankings(db, actor.organizationId, comparisonKey);

      const employee = db.users.find(
        (u) => u.id === assignment.userId && u.organizationId === actor.organizationId
      );
      if (!employee) {
        throw new ApiHttpError(404, 'EMPLOYEE_NOT_FOUND', 'Assigned employee not found.');
      }

      const txId = generateId('led');
      const reasonParts = [
        `Goal approved: "${goal.title}"`,
        `Score ${finalCalc.finalPerformanceScore}/100 (Quality ${finalCalc.qualityScore}, Speed ${finalCalc.speedScore}${finalCalc.isLate ? ', Late' : ', On-time'})`,
      ];
      if (finalCalc.rankingBonusCoins > 0) {
        reasonParts.push(`Rank #${projectedRank} bonus +${finalCalc.rankingBonusCoins}`);
      }
      if (!finalCalc.speedBonusEligible && goal.scoring.maxSpeedBonusCoins > 0) {
        reasonParts.push(`Speed bonus withheld (quality < ${goal.scoring.minQualityForSpeedBonus})`);
      }

      const ledgerEntry: CoinLedgerRecord = {
        id: txId,
        organizationId: actor.organizationId,
        domain: employee.domain === 'school' ? 'school' : 'work',
        userId: employee.id,
        userName: employee.displayName,
        entryType: 'credit',
        source: 'goal_performance',
        amount: finalCalc.totalCoins,
        reason: reasonParts.join(' · '),
        actorId: actor.id,
        actorName: actor.displayName,
        goalId: goal.id,
        goalTitle: goal.title,
        goalAssignmentId: assignment.id,
        createdAt: nowIso,
      };
      if (!Array.isArray(db.ledger)) db.ledger = [];
      db.ledger.unshift(ledgerEntry);

      employee.coinsBalance = Math.max(0, (employee.coinsBalance ?? 0) + finalCalc.totalCoins);
      employee.lifetimeCoinsEarned =
        Math.max(0, (employee.lifetimeCoinsEarned ?? 0) + finalCalc.totalCoins);
      assignment.rewardTransactionId = txId;

      const rewardAward: CompetitiveGoalRewardAwardRecord = {
        id: generateId('cgr'),
        organizationId: actor.organizationId,
        assignmentId: assignment.id,
        goalId: goal.id,
        userId: employee.id,
        ledgerTransactionId: txId,
        baseCoins: finalCalc.baseCoins,
        qualityBonusCoins: finalCalc.qualityBonusCoins,
        speedBonusCoins: finalCalc.speedBonusCoins,
        deadlineBonusCoins: finalCalc.deadlineBonusCoins,
        rankingBonusCoins: finalCalc.rankingBonusCoins,
        totalCoins: finalCalc.totalCoins,
        qualityScore: finalCalc.qualityScore,
        speedScore: finalCalc.speedScore,
        deadlineScore: finalCalc.deadlineScore,
        finalPerformanceScore: finalCalc.finalPerformanceScore,
        rankPosition: assignment.rankPosition,
        awardKind: 'initial',
        approvedById: actor.id,
        approvedByName: actor.displayName,
        reason: ledgerEntry.reason,
        awardedAt: nowIso,
      };
      db.competitiveGoalRewardAwards!.push(rewardAward);

      pushNotification(
        db,
        employee.id,
        actor.organizationId,
        'Goal Approved — FocusCoins Awarded!',
        `"${goal.title}" approved by ${actor.displayName}. You earned +${finalCalc.totalCoins} FocusCoins (Quality: ${finalCalc.qualityScore}/100, Score: ${finalCalc.finalPerformanceScore}/100).`,
        'points',
        nowIso
      );

      appendGoalAudit(
        db,
        actor,
        'COMPETITIVE_GOAL_REVIEWED',
        `Approved "${goal.title}" (${employee.displayName}) with quality ${finalCalc.qualityScore}/100`,
        assignment.id,
        nowIso
      );
      appendGoalAudit(
        db,
        actor,
        'COMPETITIVE_GOAL_REWARD_ISSUED',
        `Awarded ${finalCalc.totalCoins} FocusCoins to ${employee.displayName} for "${goal.title}" (rank #${assignment.rankPosition})`,
        rewardAward.id,
        nowIso
      );

      return {
        assignment: this.buildAssignmentView(db, assignment, goal, nowMs),
        rewardAward,
        ledgerEntry,
      };
    });
  }

  async deleteGoal(actorId: string, goalId: string): Promise<{ deleted: true }> {
    return this.store.update((db) => {
      ensureCompetitiveGoalCollections(db);
      const actor = this.requireTenantActor(db, actorId);
      const idx = db.competitiveGoals!.findIndex((g) => g.id === goalId);
      if (idx === -1) {
        throw new ApiHttpError(404, 'GOAL_NOT_FOUND', 'Goal not found.');
      }
      const goal = db.competitiveGoals![idx]!;
      if (!canActorManageGoal(db, actor, goal)) {
        throw new ApiHttpError(403, 'FORBIDDEN', 'You do not have permission to delete this goal.');
      }
      const hasIssuedRewards = db.competitiveGoalRewardAwards!.some((a) => a.goalId === goal.id);
      if (hasIssuedRewards) {
        goal.status = 'archived';
        goal.updatedAt = this.nowIso();
        return { deleted: true };
      }
      db.competitiveGoals!.splice(idx, 1);
      db.competitiveGoalAssignments = db.competitiveGoalAssignments!.filter((a) => a.goalId !== goal.id);
      db.competitiveGoalPausePeriods = db.competitiveGoalPausePeriods!.filter((p) => p.goalId !== goal.id);
      db.competitiveGoalSubmissions = db.competitiveGoalSubmissions!.filter((s) => s.goalId !== goal.id);
      return { deleted: true };
    });
  }
}
