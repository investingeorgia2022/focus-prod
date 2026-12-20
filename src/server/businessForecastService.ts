import crypto from 'node:crypto';
import { ApiHttpError } from './focusBackend.ts';
import { ensureCompetitiveGoalCollections } from './competitiveGoalBackend.ts';
import type { PersistentStateStore } from './persistentStore.ts';
import type {
  BusinessPerformanceForecastPayload,
  FocusDatabaseSchema,
  ForecastConfidence,
  ForecastDelayedGoalRow,
  ForecastEmployeeTrendRow,
  ForecastHistoricalComparisonRow,
  ForecastPeriodType,
  ForecastStatus,
  ForecastTeamRiskRow,
  PerformanceTargetRecord,
  UpsertPerformanceTargetInput,
  UserAccountRecord,
} from './types.ts';

function round1(n: number): number {
  return Math.round((n + Number.EPSILON) * 10) / 10;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function ensureForecastCollections(db: FocusDatabaseSchema): void {
  ensureCompetitiveGoalCollections(db);
  if (!Array.isArray(db.performanceTargets)) {
    db.performanceTargets = [];
  }
}

interface ForecastWindow {
  periodKey: string;
  label: string;
  startMs: number;
  endMs: number;
}

function buildForecastWindow(type: ForecastPeriodType, nowMs: number, offset: number): ForecastWindow {
  const d = new Date(nowMs);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth();

  if (type === 'quarterly') {
    const qCur = Math.floor(month / 3);
    const totalQ = year * 4 + qCur + offset;
    const y = Math.floor(totalQ / 4);
    const q = ((totalQ % 4) + 4) % 4;
    const startM = q * 3;
    return {
      periodKey: `${y}-Q${q + 1}`,
      label: `Q${q + 1} ${y}`,
      startMs: Date.UTC(y, startM, 1, 0, 0, 0, 0),
      endMs: Date.UTC(y, startM + 3, 1, 0, 0, 0, 0),
    };
  }

  const totalM = year * 12 + month + offset;
  const y = Math.floor(totalM / 12);
  const m = ((totalM % 12) + 12) % 12;
  const mm = String(m + 1).padStart(2, '0');
  return {
    periodKey: `${y}-${mm}`,
    label: `${y}-${mm}`,
    startMs: Date.UTC(y, m, 1, 0, 0, 0, 0),
    endMs: Date.UTC(y, m + 1, 1, 0, 0, 0, 0),
  };
}

function inWindow(iso: string | undefined, w: ForecastWindow): boolean {
  if (!iso) return false;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) && ms >= w.startMs && ms < w.endMs;
}

const FORECAST_VIEW_ROLES = new Set([
  'work:owner',
  'work:admin',
  'work:branch_admin',
  'work:manager',
  'school:admin',
  'school:branch_admin',
]);

const FORECAST_EDIT_ROLES = new Set(['work:owner', 'work:admin', 'school:admin']);

export class BusinessForecastService {
  private readonly store: PersistentStateStore<FocusDatabaseSchema>;
  private readonly clock: () => number;

  constructor(
    store: PersistentStateStore<FocusDatabaseSchema>,
    options?: { clock?: () => number }
  ) {
    this.store = store;
    this.clock = options?.clock ?? (() => Date.now());
  }

  private requireAuthorizedActor(db: FocusDatabaseSchema, actorId: string): UserAccountRecord {
    const actor = db.users.find((u) => u.id === actorId);
    if (!actor || actor.status === 'suspended') {
      throw new ApiHttpError(401, 'UNAUTHORIZED', 'Active authenticated account required.');
    }
    if (actor.role === 'platform:platform_admin') {
      throw new ApiHttpError(
        403,
        'PLATFORM_PRIVACY_BOUNDARY_DENIED',
        'Root Platform Owner cannot access customer organization performance forecasts.'
      );
    }
    if (!FORECAST_VIEW_ROLES.has(actor.role)) {
      throw new ApiHttpError(
        403,
        'FORECAST_ACCESS_DENIED',
        'Business Performance Forecast is restricted to Business Owners and authorized managers.'
      );
    }
    return actor;
  }

  private getScopedStructureIds(db: FocusDatabaseSchema, actor: UserAccountRecord): Set<string> | null {
    if (FORECAST_EDIT_ROLES.has(actor.role)) return null;
    const ids = new Set<string>();
    if (actor.structureId) ids.add(actor.structureId);
    for (const s of db.structures) {
      if (s.organizationId === actor.organizationId && s.leadUserId === actor.id) {
        ids.add(s.id);
      }
    }
    return ids;
  }

  getForecast(
    actorId: string,
    periodType: ForecastPeriodType = 'monthly'
  ): BusinessPerformanceForecastPayload {
    const db = this.store.read();
    ensureForecastCollections(db);
    const actor = this.requireAuthorizedActor(db, actorId);
    const orgId = actor.organizationId;
    const scopedStructures = this.getScopedStructureIds(db, actor);
    const nowMs = this.clock();

    const curWin = buildForecastWindow(periodType, nowMs, 0);
    const prevWin = buildForecastWindow(periodType, nowMs, -1);

    const daysTotal = Math.max(1, Math.round((curWin.endMs - curWin.startMs) / 86400000));
    const daysElapsed = clamp(Math.floor((nowMs - curWin.startMs) / 86400000) + 1, 1, daysTotal);
    const daysRemaining = Math.max(0, daysTotal - daysElapsed);

    const goalsById = new Map(
      (db.competitiveGoals ?? [])
        .filter((g) => g.organizationId === orgId)
        .map((g) => [g.id, g])
    );

    const allAssignments = (db.competitiveGoalAssignments ?? []).filter(
      (a) =>
        a.organizationId === orgId &&
        (!scopedStructures || (a.structureId && scopedStructures.has(a.structureId)))
    );

    // Historical approved records strictly before current period
    const historicalAssignments = allAssignments.filter(
      (a) => Date.parse(a.assignedAt) < curWin.startMs
    );
    const historicalApproved = historicalAssignments.filter((a) => a.status === 'approved');
    const historicalSampleSize = historicalAssignments.length;
    const historicalBaselineRatePct =
      historicalSampleSize > 0
        ? round1((historicalApproved.length / historicalSampleSize) * 100)
        : null;

    const historicalAvgSec =
      historicalApproved.length > 0
        ? Math.round(
            historicalApproved
              .filter((a) => a.activeWorkingSeconds > 0)
              .reduce((sum, a) => sum + a.activeWorkingSeconds, 0) /
              Math.max(1, historicalApproved.filter((a) => a.activeWorkingSeconds > 0).length)
          )
        : null;

    // Current period assignments
    const curAssignments = allAssignments.filter((a) => inWindow(a.assignedAt, curWin));
    const curCompleted = curAssignments.filter((a) => a.status === 'approved');
    const curPending = curAssignments.filter((a) => a.status === 'pending_review');
    const curInProgress = curAssignments.filter(
      (a) => a.status === 'in_progress' || a.status === 'paused' || a.status === 'assigned' || a.status === 'corrections_requested'
    );

    const curOverdue = curAssignments.filter((a) => {
      if (a.status === 'approved' || a.status === 'rejected') return false;
      const g = goalsById.get(a.goalId);
      return g ? Date.parse(g.deadlineAt) < nowMs : false;
    });

    const curRatePct =
      curAssignments.length > 0
        ? round1((curCompleted.length / curAssignments.length) * 100)
        : null;

    const curWithTime = curCompleted.filter((a) => a.activeWorkingSeconds > 0);
    const curAvgSec =
      curWithTime.length > 0
        ? Math.round(
            curWithTime.reduce((sum, a) => sum + a.activeWorkingSeconds, 0) / curWithTime.length
          )
        : null;

    const expectedAvgCompletionSeconds =
      curAvgSec !== null && historicalAvgSec !== null
        ? Math.round(curAvgSec * 0.6 + historicalAvgSec * 0.4)
        : curAvgSec ?? historicalAvgSec;

    // Confidence & insufficient data checks
    const totalSamples = historicalSampleSize + curAssignments.length;
    let confidence: ForecastConfidence = 'insufficient';
    if (historicalSampleSize >= 15 && curAssignments.length >= 3) {
      confidence = 'high';
    } else if (historicalSampleSize >= 6 || (historicalSampleSize >= 3 && curAssignments.length >= 3)) {
      confidence = 'medium';
    } else if (totalSamples >= 3) {
      confidence = 'low';
    } else {
      confidence = 'insufficient';
    }

    const insufficientData = curAssignments.length === 0 && historicalSampleSize < 3;

    // Blend current pace + historical baseline + overdue drag
    let expectedCompletionRatePct: number | null = null;
    let expectedCompletedGoals: number | null = null;

    if (!insufficientData && curAssignments.length > 0) {
      const elapsedRatio = daysElapsed / daysTotal;
      const paceRatePct =
        elapsedRatio > 0
          ? clamp(((curCompleted.length + curPending.length * 0.65) / curAssignments.length) / Math.max(0.2, elapsedRatio) * 100, 0, 100)
          : 0;

      const overduePenaltyPct = (curOverdue.length / curAssignments.length) * 20;

      if (historicalBaselineRatePct !== null) {
        const blended = historicalBaselineRatePct * 0.45 + paceRatePct * 0.55 - overduePenaltyPct;
        expectedCompletionRatePct = round1(
          clamp(Math.max(curRatePct ?? 0, blended), 0, 100)
        );
      } else {
        const blended = paceRatePct - overduePenaltyPct;
        expectedCompletionRatePct = round1(
          clamp(Math.max(curRatePct ?? 0, blended), 0, 100)
        );
      }

      expectedCompletedGoals = Math.min(
        curAssignments.length,
        Math.max(
          curCompleted.length,
          Math.round((expectedCompletionRatePct / 100) * curAssignments.length)
        )
      );
    }

    const target =
      (db.performanceTargets ?? []).find(
        (t) =>
          t.organizationId === orgId &&
          !t.structureId &&
          t.periodType === periodType &&
          t.periodKey === curWin.periodKey
      ) ?? null;

    const targetProgressPct =
      target && target.targetCompletedGoals > 0
        ? round1((curCompleted.length / target.targetCompletedGoals) * 100)
        : target && target.targetCompletionRatePct > 0 && curRatePct !== null
        ? round1((curRatePct / target.targetCompletionRatePct) * 100)
        : null;

    let status: ForecastStatus = 'insufficient_data';
    if (!insufficientData && expectedCompletionRatePct !== null) {
      const benchRate = target?.targetCompletionRatePct ?? 75;
      if (expectedCompletionRatePct >= benchRate) {
        status = 'on_track';
      } else if (expectedCompletionRatePct >= benchRate - 15) {
        status = 'at_risk';
      } else {
        status = 'below_target';
      }
    }

    // Plain-language factor keys explaining the forecast
    const factors: string[] = [];
    if (insufficientData) {
      factors.push('insufficient_history');
    } else {
      if (historicalSampleSize >= 6) factors.push('historical_baseline_applied');
      else factors.push('limited_historical_baseline');
      if (curOverdue.length > 0) factors.push('overdue_goals_reducing_projection');
      if (curPending.length > 0) factors.push('pending_reviews_may_boost_completion');
      if (expectedAvgCompletionSeconds !== null && historicalAvgSec !== null) {
        if (expectedAvgCompletionSeconds < historicalAvgSec) {
          factors.push('completion_speed_improving');
        } else if (expectedAvgCompletionSeconds > historicalAvgSec) {
          factors.push('completion_speed_slowing');
        }
      }
      if (target) factors.push('compared_against_configured_target');
    }

    // Goals likely to be delayed (overdue OR projected finish > deadline)
    const fallbackAvgSec = expectedAvgCompletionSeconds ?? 24 * 3600;
    const goalsLikelyDelayed: ForecastDelayedGoalRow[] = [];

    for (const a of curInProgress) {
      const g = goalsById.get(a.goalId);
      if (!g) continue;
      const deadlineMs = Date.parse(g.deadlineAt);
      if (!Number.isFinite(deadlineMs)) continue;

      const isAlreadyOverdue = deadlineMs < nowMs;
      const projectedFinishMs = nowMs + Math.max(0, fallbackAvgSec - a.activeWorkingSeconds) * 1000;
      const willMiss = projectedFinishMs > deadlineMs;

      if (isAlreadyOverdue || willMiss) {
        const delayHours = round1(Math.max(0, (Math.max(nowMs, projectedFinishMs) - deadlineMs) / 3600000));
        goalsLikelyDelayed.push({
          assignmentId: a.id,
          goalId: g.id,
          goalTitle: g.title,
          userName: a.userName,
          structureName: a.structureName,
          status: a.status,
          deadlineAt: g.deadlineAt,
          isAlreadyOverdue,
          projectedDelayHours: delayHours,
          reason: isAlreadyOverdue
            ? 'past_deadline'
            : a.status === 'paused'
            ? 'paused_near_deadline'
            : 'projected_duration_exceeds_deadline',
        });
      }
    }
    goalsLikelyDelayed.sort((x, y) => y.projectedDelayHours - x.projectedDelayHours);

    // Teams at risk
    const orgStructures = db.structures.filter(
      (s) => s.organizationId === orgId && (!scopedStructures || scopedStructures.has(s.id))
    );

    const teamsAtRisk: ForecastTeamRiskRow[] = orgStructures.map((st) => {
      const tCur = curAssignments.filter((a) => a.structureId === st.id);
      const tComp = tCur.filter((a) => a.status === 'approved').length;
      const tOver = tCur.filter((a) => {
        if (a.status === 'approved' || a.status === 'rejected') return false;
        const g = goalsById.get(a.goalId);
        return g ? Date.parse(g.deadlineAt) < nowMs : false;
      }).length;
      const tAtRisk = goalsLikelyDelayed.filter((d) => d.structureName === st.name).length;
      const tTarget =
        (db.performanceTargets ?? []).find(
          (t) =>
            t.organizationId === orgId &&
            t.structureId === st.id &&
            t.periodType === periodType &&
            t.periodKey === curWin.periodKey
        ) ?? target;

      const curRate = tCur.length > 0 ? round1((tComp / tCur.length) * 100) : null;
      const projected =
        tCur.length > 0
          ? round1(clamp(((tComp + Math.max(0, tCur.length - tComp - tOver) * 0.6) / tCur.length) * 100, 0, 100))
          : null;

      const bench = tTarget?.targetCompletionRatePct ?? 75;
      let tStatus: ForecastStatus = 'insufficient_data';
      const reasons: string[] = [];
      if (tCur.length > 0 && projected !== null) {
        if (tOver > 0) reasons.push(`${tOver}_overdue`);
        if (tAtRisk > 0) reasons.push(`${tAtRisk}_delayed_risk`);
        if (projected >= bench) tStatus = 'on_track';
        else if (projected >= bench - 15) tStatus = 'at_risk';
        else tStatus = 'below_target';
      } else {
        reasons.push('no_current_assignments');
      }

      return {
        structureId: st.id,
        structureName: st.name,
        assignedCount: tCur.length,
        completedCount: tComp,
        overdueCount: tOver,
        atRiskCount: tAtRisk,
        currentCompletionRatePct: curRate,
        projectedCompletionRatePct: projected,
        targetCompletionRatePct: tTarget?.targetCompletionRatePct ?? null,
        status: tStatus,
        reasons,
      };
    });

    // Employee trends (scoped)
    const orgUsers = db.users.filter(
      (u) =>
        u.organizationId === orgId &&
        u.status === 'active' &&
        u.role !== 'platform:platform_admin' &&
        (!scopedStructures || (u.structureId && scopedStructures.has(u.structureId)))
    );

    const employeeTrends: ForecastEmployeeTrendRow[] = orgUsers
      .map((u) => {
        const curU = curAssignments.filter((a) => a.userId === u.id);
        const prevU = allAssignments.filter((a) => a.userId === u.id && inWindow(a.assignedAt, prevWin));
        if (curU.length === 0 && prevU.length === 0) return null;

        const curDone = curU.filter((a) => a.status === 'approved');
        const prevDone = prevU.filter((a) => a.status === 'approved');
        const curRate = curU.length > 0 ? round1((curDone.length / curU.length) * 100) : null;
        const prevRate = prevU.length > 0 ? round1((prevDone.length / prevU.length) * 100) : null;

        let trendDirection: ForecastEmployeeTrendRow['trendDirection'] = 'insufficient_data';
        if (curRate !== null && prevRate !== null) {
          if (curRate - prevRate >= 5) trendDirection = 'improving';
          else if (prevRate - curRate >= 5) trendDirection = 'declining';
          else trendDirection = 'stable';
        }

        const avgActiveSeconds =
          curDone.length > 0
            ? Math.round(curDone.reduce((s, a) => s + a.activeWorkingSeconds, 0) / curDone.length)
            : null;
        const st = u.structureId
          ? db.structures.find((s) => s.id === u.structureId)
          : undefined;

        return {
          userId: u.id,
          userName: u.displayName,
          structureName: st?.name,
          completedCurrent: curDone.length,
          completedPrevious: prevDone.length,
          assignedCurrent: curU.length,
          completionRatePct: curRate,
          avgActiveSeconds,
          trendDirection,
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);

    // Historical Actual vs Predicted (rolling baseline forecast computed strictly from prior period data)
    const historicalComparison: ForecastHistoricalComparisonRow[] = [];
    for (let offset = -3; offset <= 0; offset += 1) {
      const w = buildForecastWindow(periodType, nowMs, offset);
      const wA = allAssignments.filter((a) => inWindow(a.assignedAt, w));
      const wComp = wA.filter((a) => a.status === 'approved').length;
      const actualRate = wA.length > 0 ? round1((wComp / wA.length) * 100) : null;

      // Predict using strictly prior history before window w
      const priorA = allAssignments.filter((a) => Date.parse(a.assignedAt) < w.startMs);
      const priorComp = priorA.filter((a) => a.status === 'approved').length;
      const predictedRate =
        offset === 0
          ? expectedCompletionRatePct
          : priorA.length >= 2
          ? round1((priorComp / priorA.length) * 100)
          : null;
      const predictedCompleted =
        predictedRate !== null && wA.length > 0
          ? Math.round((predictedRate / 100) * wA.length)
          : null;

      historicalComparison.push({
        periodKey: w.periodKey,
        label: w.label,
        actualCompleted: wComp,
        actualAssigned: wA.length,
        actualCompletionRatePct: actualRate,
        predictedCompleted,
        predictedCompletionRatePct: predictedRate,
        variancePct:
          actualRate !== null && predictedRate !== null
            ? round1(actualRate - predictedRate)
            : null,
      });
    }

    return {
      periodType,
      periodKey: curWin.periodKey,
      periodLabel: curWin.label,
      generatedAtUtc: new Date(nowMs).toISOString(),
      canEditTargets: FORECAST_EDIT_ROLES.has(actor.role),
      isTeamScoped: scopedStructures !== null,
      status,
      confidence,
      insufficientData,
      disclaimer:
        'Forecasts are statistical estimates based on available historical data and current progress. They are not guaranteed results.',
      target,
      currentProgress: {
        daysElapsed,
        daysTotal,
        daysRemaining,
        assignedGoals: curAssignments.length,
        completedApprovedGoals: curCompleted.length,
        pendingReviewGoals: curPending.length,
        inProgressGoals: curInProgress.length,
        overdueGoals: curOverdue.length,
        currentCompletionRatePct: curRatePct,
        currentAvgCompletionSeconds: curAvgSec,
      },
      forecast: {
        expectedCompletionRatePct,
        expectedCompletedGoals,
        expectedAvgCompletionSeconds,
        historicalSampleSize,
        historicalBaselineRatePct,
        targetProgressPct,
      },
      factors,
      teamsAtRisk,
      goalsLikelyDelayed,
      employeeTrends,
      historicalComparison,
    };
  }

  async upsertTarget(
    actorId: string,
    input: UpsertPerformanceTargetInput
  ): Promise<PerformanceTargetRecord> {
    return this.store.update((db) => {
      ensureForecastCollections(db);
      const actor = this.requireAuthorizedActor(db, actorId);
      if (!FORECAST_EDIT_ROLES.has(actor.role)) {
        throw new ApiHttpError(
          403,
          'TARGET_EDIT_FORBIDDEN',
          'Only Business Owners and Organization Admins can configure performance targets.'
        );
      }

      const periodType: ForecastPeriodType =
        input.periodType === 'quarterly' ? 'quarterly' : 'monthly';
      const defaultKey = buildForecastWindow(periodType, this.clock(), 0).periodKey;
      const periodKey =
        typeof input.periodKey === 'string' && /^\d{4}-(0[1-9]|1[0-2]|Q[1-4])$/.test(input.periodKey)
          ? input.periodKey
          : defaultKey;

      const rate = Number(input.targetCompletionRatePct);
      if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
        throw new ApiHttpError(400, 'INVALID_TARGET', 'Target completion rate must be between 0 and 100.');
      }
      const count = Number(input.targetCompletedGoals);
      if (!Number.isFinite(count) || count < 0 || count > 100_000) {
        throw new ApiHttpError(400, 'INVALID_TARGET', 'Target completed goals must be non-negative.');
      }

      const structureId =
        input.structureId &&
        db.structures.some((s) => s.id === input.structureId && s.organizationId === actor.organizationId)
          ? input.structureId
          : undefined;

      const nowIso = new Date(this.clock()).toISOString();
      const idx = db.performanceTargets!.findIndex(
        (t) =>
          t.organizationId === actor.organizationId &&
          (t.structureId ?? undefined) === structureId &&
          t.periodType === periodType &&
          t.periodKey === periodKey
      );

      const record: PerformanceTargetRecord = {
        id: idx >= 0 ? db.performanceTargets![idx].id : `ptgt-${crypto.randomUUID()}`,
        organizationId: actor.organizationId,
        structureId,
        periodType,
        periodKey,
        targetCompletionRatePct: round1(rate),
        targetCompletedGoals: Math.round(count),
        updatedById: actor.id,
        updatedByName: actor.displayName,
        updatedAt: nowIso,
      };

      if (idx >= 0) db.performanceTargets![idx] = record;
      else db.performanceTargets!.push(record);

      db.auditLogs.push({
        id: `aud-ftgt-${crypto.randomUUID()}`,
        organizationId: actor.organizationId,
        domain: actor.domain === 'school' ? 'school' : 'work',
        actorId: actor.id,
        actorEmail: actor.email,
        actorRole: actor.role,
        action: 'FORECAST_TARGET_UPDATED',
        resourceType: 'performance_target',
        targetId: record.id,
        summary: `Updated ${periodType} target (${periodKey}): ${record.targetCompletionRatePct}% / ${record.targetCompletedGoals} goals`,
        createdAt: nowIso,
      });

      return record;
    });
  }
}
