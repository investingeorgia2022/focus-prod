import crypto from 'node:crypto';
import { ApiHttpError } from './focusBackend.ts';
import { ensureCompetitiveGoalCollections } from './competitiveGoalBackend.ts';
import type { PersistentStateStore } from './persistentStore.ts';
import type {
  BusinessRoiAssumptionsRecord,
  BusinessRoiDashboardPayload,
  FocusDatabaseSchema,
  RoiEmployeePerformanceRow,
  RoiPeriodGranularity,
  RoiPeriodMetrics,
  RoiTeamPerformanceRow,
  UpdateRoiAssumptionsInput,
  UserAccountRecord,
} from './types.ts';

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function round1(n: number): number {
  return Math.round((n + Number.EPSILON) * 10) / 10;
}

function sanitizeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const formulaPrefix = /^[\s\uFEFF\xA0]*[=+\-@\t\r]/;
  const neutralized = formulaPrefix.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function escapeXml(raw: string | number | null | undefined): string {
  const text = raw === null || raw === undefined ? '' : String(raw);
  const formulaPrefix = /^[\s\uFEFF\xA0]*[=+\-@\t\r]/;
  const neutralized = formulaPrefix.test(text) ? `'${text}` : text;
  return neutralized
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function ensureRoiCollections(db: FocusDatabaseSchema): void {
  ensureCompetitiveGoalCollections(db);
  if (!Array.isArray(db.businessRoiAssumptions)) {
    db.businessRoiAssumptions = [];
  }
}

interface PeriodWindow {
  periodKey: string;
  label: string;
  startMs: number;
  endMs: number;
  monthsCount: number;
}

function buildPeriodWindow(granularity: RoiPeriodGranularity, nowMs: number, offset: number): PeriodWindow {
  const d = new Date(nowMs);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth(); // 0..11

  if (granularity === 'yearly') {
    const y = year + offset;
    return {
      periodKey: String(y),
      label: String(y),
      startMs: Date.UTC(y, 0, 1, 0, 0, 0, 0),
      endMs: Date.UTC(y + 1, 0, 1, 0, 0, 0, 0),
      monthsCount: 12,
    };
  }

  if (granularity === 'quarterly') {
    const currentQ = Math.floor(month / 3);
    const totalQ = year * 4 + currentQ + offset;
    const y = Math.floor(totalQ / 4);
    const q = ((totalQ % 4) + 4) % 4; // 0..3
    const startMonth = q * 3;
    return {
      periodKey: `${y}-Q${q + 1}`,
      label: `Q${q + 1} ${y}`,
      startMs: Date.UTC(y, startMonth, 1, 0, 0, 0, 0),
      endMs: Date.UTC(y, startMonth + 3, 1, 0, 0, 0, 0),
      monthsCount: 3,
    };
  }

  // monthly
  const totalM = year * 12 + month + offset;
  const y = Math.floor(totalM / 12);
  const m = ((totalM % 12) + 12) % 12;
  const mm = String(m + 1).padStart(2, '0');
  return {
    periodKey: `${y}-${mm}`,
    label: `${y}-${mm}`,
    startMs: Date.UTC(y, m, 1, 0, 0, 0, 0),
    endMs: Date.UTC(y, m + 1, 1, 0, 0, 0, 0),
    monthsCount: 1,
  };
}

function inWindow(iso: string | undefined, w: PeriodWindow): boolean {
  if (!iso) return false;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) && ms >= w.startMs && ms < w.endMs;
}

const ROI_VIEW_ROLES = new Set([
  'work:owner',
  'work:admin',
  'work:branch_admin',
  'work:manager',
  'school:admin',
  'school:branch_admin',
]);

const ROI_EDIT_ROLES = new Set(['work:owner', 'work:admin', 'school:admin']);

export class BusinessRoiService {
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
        'Root Platform Owner cannot access private customer organization ROI dashboards.'
      );
    }
    if (!ROI_VIEW_ROLES.has(actor.role)) {
      throw new ApiHttpError(
        403,
        'ROI_ACCESS_DENIED',
        'Business ROI Dashboard is restricted to Business Owners and authorized managers.'
      );
    }
    return actor;
  }

  private getScopedStructureIds(db: FocusDatabaseSchema, actor: UserAccountRecord): Set<string> | null {
    if (ROI_EDIT_ROLES.has(actor.role)) return null; // full org visibility
    const ids = new Set<string>();
    if (actor.structureId) ids.add(actor.structureId);
    for (const st of db.structures) {
      if (st.organizationId === actor.organizationId && st.leadUserId === actor.id) {
        ids.add(st.id);
      }
    }
    return ids;
  }

  private getOrDefaultAssumptions(
    db: FocusDatabaseSchema,
    orgId: string
  ): BusinessRoiAssumptionsRecord {
    const existing = (db.businessRoiAssumptions ?? []).find((a) => a.organizationId === orgId);
    if (existing) return existing;
    const org = db.organizations.find((o) => o.id === orgId);
    return {
      organizationId: orgId,
      currency: org?.currency ?? 'USD',
      estimatedValuePerCompletedGoal: null,
      hourlyLaborValue: null,
      monthlyOperationalCost: 0,
      monthlyRewardCostOverride: null,
      monthlySubscriptionCostOverride: null,
      notes: '',
      updatedById: 'system',
      updatedByName: 'Not configured',
      updatedAt: new Date(this.clock()).toISOString(),
    };
  }

  private computePeriodMetrics(params: {
    db: FocusDatabaseSchema;
    orgId: string;
    window: PeriodWindow;
    scopedStructures: Set<string> | null;
    assumptions: BusinessRoiAssumptionsRecord;
    previousAvgSecondsForSavings: number | null;
  }): RoiPeriodMetrics {
    const { db, orgId, window, scopedStructures, assumptions, previousAvgSecondsForSavings } = params;
    const isFullOrg = scopedStructures === null;

    const assignments = (db.competitiveGoalAssignments ?? []).filter((a) => {
      if (a.organizationId !== orgId) return false;
      if (scopedStructures && (!a.structureId || !scopedStructures.has(a.structureId))) return false;
      return true;
    });

    const assignedInWindow = assignments.filter((a) => inWindow(a.assignedAt, window));
    const completedInWindow = assignments.filter(
      (a) => a.status === 'approved' && inWindow(a.completedAt ?? a.reviewedAt, window)
    );

    const goalsAssigned = assignedInWindow.length;
    const goalsCompletedApproved = completedInWindow.length;
    const goalCompletionRatePct =
      goalsAssigned > 0 ? round1((goalsCompletedApproved / goalsAssigned) * 100) : null;

    const completedWithTime = completedInWindow.filter(
      (a) => Number.isFinite(a.activeWorkingSeconds) && a.activeWorkingSeconds > 0
    );
    const averageCompletionSeconds =
      completedWithTime.length > 0
        ? Math.round(
            completedWithTime.reduce((sum, a) => sum + a.activeWorkingSeconds, 0) /
              completedWithTime.length
          )
        : null;

    // FocusCoins awarded in period (scoped via ledger entries & goal awards)
    const allowedUserIds = new Set(
      db.users
        .filter(
          (u) =>
            u.organizationId === orgId &&
            (!scopedStructures || (u.structureId && scopedStructures.has(u.structureId)))
        )
        .map((u) => u.id)
    );

    const coinsAwarded = db.ledger
      .filter(
        (tx) =>
          tx.organizationId === orgId &&
          tx.entryType === 'credit' &&
          allowedUserIds.has(tx.userId) &&
          inWindow(tx.createdAt, window)
      )
      .reduce((sum, tx) => sum + Math.max(0, Number(tx.amount) || 0), 0);

    // Approved rewards monetary value (real bonus distributions + redemptions with recordedCostUsd)
    let approvedRewardsMonetaryValue: number | null = null;
    let approvedRewardsSource: RoiPeriodMetrics['approvedRewardsSource'] = 'unavailable';

    if (assumptions.monthlyRewardCostOverride !== null && isFullOrg) {
      approvedRewardsMonetaryValue = round2(
        assumptions.monthlyRewardCostOverride * window.monthsCount
      );
      approvedRewardsSource = 'override';
    } else {
      const bonusPaid = (db.bonusDistributions ?? [])
        .filter((d) => {
          if (d.organizationId !== orgId) return false;
          if (scopedStructures && (!d.structureId || !scopedStructures.has(d.structureId))) {
            return false;
          }
          return inWindow(d.paidAt ?? d.issuedAt, window) && d.monetaryAmount > 0;
        })
        .reduce((sum, d) => sum + Number(d.monetaryAmount || 0), 0);

      const redemptionCost = db.redemptions
        .filter((r) => {
          if (r.organizationId !== orgId) return false;
          if (r.status !== 'approved' && r.status !== 'fulfilled') return false;
          if (scopedStructures && (!r.structureId || !scopedStructures.has(r.structureId))) {
            return false;
          }
          return inWindow(r.requestedAt, window) && (r.recordedCostUsd ?? 0) > 0;
        })
        .reduce((sum, r) => sum + Number(r.recordedCostUsd || 0), 0);

      const measuredSum = round2(bonusPaid + redemptionCost);
      if (measuredSum > 0) {
        approvedRewardsMonetaryValue = measuredSum;
        approvedRewardsSource = 'measured';
      }
    }

    // Subscription cost (measured payments -> active plan -> override)
    let subscriptionCost: number | null = null;
    let subscriptionCostSource: RoiPeriodMetrics['subscriptionCostSource'] = 'unavailable';

    if (isFullOrg) {
      if (assumptions.monthlySubscriptionCostOverride !== null) {
        subscriptionCost = round2(assumptions.monthlySubscriptionCostOverride * window.monthsCount);
        subscriptionCostSource = 'override';
      } else {
        const paidTotal = (db.subscriptionPayments ?? [])
          .filter(
            (p) =>
              p.organizationId === orgId &&
              p.status === 'paid' &&
              inWindow(p.paidAt ?? p.billingPeriodStart, window)
          )
          .reduce((sum, p) => sum + Math.max(0, Number(p.amountUsd) || 0), 0);

        if (paidTotal > 0) {
          subscriptionCost = round2(paidTotal);
          subscriptionCostSource = 'measured_payments';
        } else {
          const activeSub = (db.subscriptions ?? []).find(
            (s) => s.organizationId === orgId && s.status === 'active'
          );
          const org = db.organizations.find((o) => o.id === orgId);
          const monthly = activeSub?.monthlyPriceUsd ?? org?.monthlyPriceEstimate ?? 0;
          if (monthly > 0) {
            subscriptionCost = round2(monthly * window.monthsCount);
            subscriptionCostSource = 'active_plan';
          }
        }
      }
    }

    const operationalCost = isFullOrg
      ? round2(Math.max(0, assumptions.monthlyOperationalCost) * window.monthsCount)
      : 0;

    const totalFocusCosts =
      isFullOrg && (subscriptionCost !== null || approvedRewardsMonetaryValue !== null || operationalCost > 0)
        ? round2((subscriptionCost ?? 0) + (approvedRewardsMonetaryValue ?? 0) + operationalCost)
        : null;

    // Estimated financial benefit (strictly based on configured assumptions + verified goal counts/times)
    const estimatedGoalValue =
      assumptions.estimatedValuePerCompletedGoal !== null && goalsCompletedApproved > 0
        ? round2(goalsCompletedApproved * assumptions.estimatedValuePerCompletedGoal)
        : null;

    let estimatedTimeSavedHours: number | null = null;
    let estimatedTimeSavedValue: number | null = null;
    if (
      previousAvgSecondsForSavings !== null &&
      averageCompletionSeconds !== null &&
      goalsCompletedApproved > 0
    ) {
      const deltaSecondsPerGoal = previousAvgSecondsForSavings - averageCompletionSeconds;
      if (deltaSecondsPerGoal > 0) {
        estimatedTimeSavedHours = round2((deltaSecondsPerGoal * goalsCompletedApproved) / 3600);
        if (assumptions.hourlyLaborValue !== null && assumptions.hourlyLaborValue > 0) {
          estimatedTimeSavedValue = round2(estimatedTimeSavedHours * assumptions.hourlyLaborValue);
        }
      }
    }

    const estimatedBusinessValue =
      estimatedGoalValue !== null || estimatedTimeSavedValue !== null
        ? round2((estimatedGoalValue ?? 0) + (estimatedTimeSavedValue ?? 0))
        : null;

    const missingRequirements: string[] = [];
    if (goalsCompletedApproved === 0) {
      missingRequirements.push('no_approved_goals');
    }
    if (
      assumptions.estimatedValuePerCompletedGoal === null &&
      assumptions.hourlyLaborValue === null
    ) {
      missingRequirements.push('missing_financial_assumptions');
    }
    if (!isFullOrg) {
      missingRequirements.push('team_scoped_view_no_org_roi');
    } else if (totalFocusCosts === null || totalFocusCosts <= 0) {
      missingRequirements.push('missing_focus_costs');
    }

    const estimatedRoiPct =
      missingRequirements.length === 0 &&
      estimatedBusinessValue !== null &&
      totalFocusCosts !== null &&
      totalFocusCosts > 0
        ? round1(((estimatedBusinessValue - totalFocusCosts) / totalFocusCosts) * 100)
        : null;

    return {
      periodKey: window.periodKey,
      label: window.label,
      startIso: new Date(window.startMs).toISOString(),
      endIso: new Date(window.endMs).toISOString(),
      goalsAssigned,
      goalsCompletedApproved,
      goalCompletionRatePct,
      averageCompletionSeconds,
      totalFocusCoinsAwarded: coinsAwarded,
      approvedRewardsMonetaryValue,
      approvedRewardsSource,
      subscriptionCost,
      subscriptionCostSource,
      operationalCost,
      totalFocusCosts,
      estimatedGoalValue,
      estimatedTimeSavedHours,
      estimatedTimeSavedValue,
      estimatedBusinessValue,
      estimatedRoiPct,
      insufficientData: estimatedRoiPct === null,
      missingRequirements,
    };
  }

  getDashboard(
    actorId: string,
    period: RoiPeriodGranularity = 'monthly'
  ): BusinessRoiDashboardPayload {
    const db = this.store.read();
    ensureRoiCollections(db);
    const actor = this.requireAuthorizedActor(db, actorId);
    const orgId = actor.organizationId;
    const scopedStructures = this.getScopedStructureIds(db, actor);
    const assumptions = this.getOrDefaultAssumptions(db, orgId);
    const nowMs = this.clock();

    const currentWin = buildPeriodWindow(period, nowMs, 0);
    const previousWin = buildPeriodWindow(period, nowMs, -1);
    const olderWin = buildPeriodWindow(period, nowMs, -2);

    const olderMetrics = this.computePeriodMetrics({
      db,
      orgId,
      window: olderWin,
      scopedStructures,
      assumptions,
      previousAvgSecondsForSavings: null,
    });
    const previous = this.computePeriodMetrics({
      db,
      orgId,
      window: previousWin,
      scopedStructures,
      assumptions,
      previousAvgSecondsForSavings: olderMetrics.averageCompletionSeconds,
    });
    const current = this.computePeriodMetrics({
      db,
      orgId,
      window: currentWin,
      scopedStructures,
      assumptions,
      previousAvgSecondsForSavings: previous.averageCompletionSeconds,
    });

    const completionRateDeltaPct =
      current.goalCompletionRatePct !== null && previous.goalCompletionRatePct !== null
        ? round1(current.goalCompletionRatePct - previous.goalCompletionRatePct)
        : null;

    const completionTimeDeltaSeconds =
      current.averageCompletionSeconds !== null && previous.averageCompletionSeconds !== null
        ? current.averageCompletionSeconds - previous.averageCompletionSeconds
        : null;

    const completionTimeImprovementPct =
      current.averageCompletionSeconds !== null &&
      previous.averageCompletionSeconds !== null &&
      previous.averageCompletionSeconds > 0
        ? round1(
            ((previous.averageCompletionSeconds - current.averageCompletionSeconds) /
              previous.averageCompletionSeconds) *
              100
          )
        : null;

    const series: BusinessRoiDashboardPayload['series'] = [];
    for (let offset = -5; offset <= 0; offset += 1) {
      const w = buildPeriodWindow(period, nowMs, offset);
      const m = this.computePeriodMetrics({
        db,
        orgId,
        window: w,
        scopedStructures,
        assumptions,
        previousAvgSecondsForSavings: null,
      });
      series.push({
        periodKey: m.periodKey,
        label: m.label,
        goalsAssigned: m.goalsAssigned,
        goalsCompletedApproved: m.goalsCompletedApproved,
        completionRatePct: m.goalCompletionRatePct,
        avgActiveSeconds: m.averageCompletionSeconds,
        coinsAwarded: m.totalFocusCoinsAwarded,
        totalCosts: m.totalFocusCosts,
        estimatedValue: m.estimatedBusinessValue,
      });
    }

    // Team performance improvements
    const assignments = (db.competitiveGoalAssignments ?? []).filter(
      (a) =>
        a.organizationId === orgId &&
        (!scopedStructures || (a.structureId && scopedStructures.has(a.structureId)))
    );

    const orgStructures = db.structures.filter(
      (s) => s.organizationId === orgId && (!scopedStructures || scopedStructures.has(s.id))
    );

    const teams: RoiTeamPerformanceRow[] = orgStructures.map((st) => {
      const teamA = assignments.filter((a) => a.structureId === st.id);
      const curAssigned = teamA.filter((a) => inWindow(a.assignedAt, currentWin)).length;
      const curCompletedList = teamA.filter(
        (a) => a.status === 'approved' && inWindow(a.completedAt ?? a.reviewedAt, currentWin)
      );
      const prevAssigned = teamA.filter((a) => inWindow(a.assignedAt, previousWin)).length;
      const prevCompletedList = teamA.filter(
        (a) => a.status === 'approved' && inWindow(a.completedAt ?? a.reviewedAt, previousWin)
      );

      const curRate = curAssigned > 0 ? round1((curCompletedList.length / curAssigned) * 100) : null;
      const prevRate =
        prevAssigned > 0 ? round1((prevCompletedList.length / prevAssigned) * 100) : null;

      const curAvg =
        curCompletedList.length > 0
          ? Math.round(
              curCompletedList.reduce((s, a) => s + a.activeWorkingSeconds, 0) /
                curCompletedList.length
            )
          : null;
      const prevAvg =
        prevCompletedList.length > 0
          ? Math.round(
              prevCompletedList.reduce((s, a) => s + a.activeWorkingSeconds, 0) /
                prevCompletedList.length
            )
          : null;

      const coinsAwarded = curCompletedList.reduce((s, a) => s + a.coinsAwarded, 0);

      return {
        structureId: st.id,
        structureName: st.name,
        currentAssigned: curAssigned,
        currentCompleted: curCompletedList.length,
        currentCompletionRatePct: curRate,
        previousCompletionRatePct: prevRate,
        completionRateDeltaPct:
          curRate !== null && prevRate !== null ? round1(curRate - prevRate) : null,
        currentAvgActiveSeconds: curAvg,
        previousAvgActiveSeconds: prevAvg,
        timeImprovementPct:
          curAvg !== null && prevAvg !== null && prevAvg > 0
            ? round1(((prevAvg - curAvg) / prevAvg) * 100)
            : null,
        coinsAwarded,
      };
    });

    // Employee performance improvements (scoped)
    const orgUsers = db.users.filter(
      (u) =>
        u.organizationId === orgId &&
        u.status === 'active' &&
        u.role !== 'platform:platform_admin' &&
        (!scopedStructures || (u.structureId && scopedStructures.has(u.structureId)))
    );

    const employees: RoiEmployeePerformanceRow[] = orgUsers
      .map((u) => {
        const ua = assignments.filter((a) => a.userId === u.id);
        const curAssigned = ua.filter((a) => inWindow(a.assignedAt, currentWin)).length;
        const curCompletedList = ua.filter(
          (a) => a.status === 'approved' && inWindow(a.completedAt ?? a.reviewedAt, currentWin)
        );
        const prevAssigned = ua.filter((a) => inWindow(a.assignedAt, previousWin)).length;
        const prevCompletedList = ua.filter(
          (a) => a.status === 'approved' && inWindow(a.completedAt ?? a.reviewedAt, previousWin)
        );
        if (curAssigned === 0 && curCompletedList.length === 0 && prevAssigned === 0) return null;

        const curRate =
          curAssigned > 0 ? round1((curCompletedList.length / curAssigned) * 100) : null;
        const prevRate =
          prevAssigned > 0 ? round1((prevCompletedList.length / prevAssigned) * 100) : null;
        const curAvg =
          curCompletedList.length > 0
            ? Math.round(
                curCompletedList.reduce((s, a) => s + a.activeWorkingSeconds, 0) /
                  curCompletedList.length
              )
            : null;
        const prevAvg =
          prevCompletedList.length > 0
            ? Math.round(
                prevCompletedList.reduce((s, a) => s + a.activeWorkingSeconds, 0) /
                  prevCompletedList.length
              )
            : null;
        const qList = curCompletedList.filter((a) => a.qualityScore !== undefined);
        const avgQualityScore =
          qList.length > 0
            ? round1(qList.reduce((s, a) => s + (a.qualityScore ?? 0), 0) / qList.length)
            : null;
        const st = u.structureId
          ? db.structures.find((s) => s.id === u.structureId)
          : undefined;

        return {
          userId: u.id,
          userName: u.displayName,
          structureId: u.structureId,
          structureName: st?.name,
          currentAssigned: curAssigned,
          currentCompleted: curCompletedList.length,
          currentCompletionRatePct: curRate,
          previousCompletionRatePct: prevRate,
          completionRateDeltaPct:
            curRate !== null && prevRate !== null ? round1(curRate - prevRate) : null,
          currentAvgActiveSeconds: curAvg,
          previousAvgActiveSeconds: prevAvg,
          timeImprovementPct:
            curAvg !== null && prevAvg !== null && prevAvg > 0
              ? round1(((prevAvg - curAvg) / prevAvg) * 100)
              : null,
          avgQualityScore,
          coinsAwarded: curCompletedList.reduce((s, a) => s + a.coinsAwarded, 0),
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);

    const dataIntegrityNotes: string[] = [
      'measured_goals_and_coins_from_db',
      'roi_separates_measured_from_assumptions',
    ];
    if (current.approvedRewardsSource === 'unavailable') {
      dataIntegrityNotes.push('no_monetary_reward_value_recorded');
    }
    if (current.insufficientData) {
      dataIntegrityNotes.push('insufficient_data_for_roi');
    }

    return {
      period,
      currency: assumptions.currency,
      canEditAssumptions: ROI_EDIT_ROLES.has(actor.role),
      isTeamScoped: scopedStructures !== null,
      generatedAtUtc: new Date(nowMs).toISOString(),
      assumptions,
      current,
      previous,
      comparison: {
        goalsAssignedDelta: current.goalsAssigned - previous.goalsAssigned,
        goalsCompletedDelta: current.goalsCompletedApproved - previous.goalsCompletedApproved,
        completionRateDeltaPct,
        completionTimeImprovementPct,
        completionTimeDeltaSeconds,
        coinsAwardedDelta: current.totalFocusCoinsAwarded - previous.totalFocusCoinsAwarded,
        estimatedValueDelta:
          current.estimatedBusinessValue !== null && previous.estimatedBusinessValue !== null
            ? round2(current.estimatedBusinessValue - previous.estimatedBusinessValue)
            : null,
        roiDeltaPct:
          current.estimatedRoiPct !== null && previous.estimatedRoiPct !== null
            ? round1(current.estimatedRoiPct - previous.estimatedRoiPct)
            : null,
      },
      series,
      teams,
      employees,
      dataIntegrityNotes,
    };
  }

  async updateAssumptions(
    actorId: string,
    input: UpdateRoiAssumptionsInput
  ): Promise<BusinessRoiAssumptionsRecord> {
    return this.store.update((db) => {
      ensureRoiCollections(db);
      const actor = this.requireAuthorizedActor(db, actorId);
      if (!ROI_EDIT_ROLES.has(actor.role)) {
        throw new ApiHttpError(
          403,
          'ROI_ASSUMPTIONS_FORBIDDEN',
          'Only Business Owners and Organization Admins can edit ROI financial assumptions.'
        );
      }

      const validateNonNegNullable = (val: unknown, field: string): number | null => {
        if (val === null || val === undefined || val === '') return null;
        const n = Number(val);
        if (!Number.isFinite(n) || n < 0 || n > 100_000_000) {
          throw new ApiHttpError(400, 'INVALID_ASSUMPTION', `${field} must be a non-negative number.`);
        }
        return round2(n);
      };

      const existing = this.getOrDefaultAssumptions(db, actor.organizationId);
      const next: BusinessRoiAssumptionsRecord = {
        organizationId: actor.organizationId,
        currency:
          typeof input.currency === 'string' && /^[A-Z]{3,8}$/i.test(input.currency.trim())
            ? input.currency.trim().toUpperCase()
            : existing.currency,
        estimatedValuePerCompletedGoal:
          'estimatedValuePerCompletedGoal' in input
            ? validateNonNegNullable(input.estimatedValuePerCompletedGoal, 'Estimated value per goal')
            : existing.estimatedValuePerCompletedGoal,
        hourlyLaborValue:
          'hourlyLaborValue' in input
            ? validateNonNegNullable(input.hourlyLaborValue, 'Hourly labor value')
            : existing.hourlyLaborValue,
        monthlyOperationalCost:
          'monthlyOperationalCost' in input
            ? validateNonNegNullable(input.monthlyOperationalCost, 'Monthly operational cost') ?? 0
            : existing.monthlyOperationalCost,
        monthlyRewardCostOverride:
          'monthlyRewardCostOverride' in input
            ? validateNonNegNullable(input.monthlyRewardCostOverride, 'Monthly reward cost override')
            : existing.monthlyRewardCostOverride,
        monthlySubscriptionCostOverride:
          'monthlySubscriptionCostOverride' in input
            ? validateNonNegNullable(
                input.monthlySubscriptionCostOverride,
                'Monthly subscription cost override'
              )
            : existing.monthlySubscriptionCostOverride,
        notes: typeof input.notes === 'string' ? input.notes.trim().slice(0, 1000) : existing.notes,
        updatedById: actor.id,
        updatedByName: actor.displayName,
        updatedAt: new Date(this.clock()).toISOString(),
      };

      const idx = db.businessRoiAssumptions!.findIndex(
        (a) => a.organizationId === actor.organizationId
      );
      if (idx >= 0) db.businessRoiAssumptions![idx] = next;
      else db.businessRoiAssumptions!.push(next);

      db.auditLogs.push({
        id: `aud-roi-${crypto.randomUUID()}`,
        organizationId: actor.organizationId,
        domain: actor.domain === 'school' ? 'school' : 'work',
        actorId: actor.id,
        actorEmail: actor.email,
        actorRole: actor.role,
        action: 'ROI_ASSUMPTIONS_UPDATED',
        resourceType: 'business_roi_assumptions',
        targetId: actor.organizationId,
        summary: `Updated ROI assumptions (goal value: ${next.estimatedValuePerCompletedGoal ?? 'unset'}, hourly: ${next.hourlyLaborValue ?? 'unset'})`,
        createdAt: next.updatedAt,
      });

      return next;
    });
  }

  async exportReport(
    actorId: string,
    period: RoiPeriodGranularity,
    format: 'csv' | 'excel'
  ): Promise<{ filename: string; contentType: string; content: string }> {
    const dash = this.getDashboard(actorId, period);
    const db = this.store.read();
    const actor = this.requireAuthorizedActor(db, actorId);

    // Record audit entry without blocking read failure
    await this.store.update((draft) => {
      draft.auditLogs.push({
        id: `aud-roi-exp-${crypto.randomUUID()}`,
        organizationId: actor.organizationId,
        domain: actor.domain === 'school' ? 'school' : 'work',
        actorId: actor.id,
        actorEmail: actor.email,
        actorRole: actor.role,
        action: 'ROI_REPORT_EXPORTED',
        resourceType: 'business_roi_report',
        targetId: `${period}:${dash.current.periodKey}`,
        summary: `Exported ${period} Business ROI report (${format})`,
        createdAt: new Date(this.clock()).toISOString(),
      });
    });

    if (format === 'excel') {
      const makeRow = (cells: Array<string | number | null | undefined>) =>
        `<Row>${cells
          .map((c) => {
            if (typeof c === 'number' && Number.isFinite(c)) {
              return `<Cell><Data ss:Type="Number">${c}</Data></Cell>`;
            }
            return `<Cell><Data ss:Type="String">${escapeXml(c ?? 'N/A')}</Data></Cell>`;
          })
          .join('')}</Row>`;

      const summaryRows = [
        makeRow(['Metric', `Current (${dash.current.label})`, `Previous (${dash.previous.label})`, 'Delta']),
        makeRow(['Goals Assigned', dash.current.goalsAssigned, dash.previous.goalsAssigned, dash.comparison.goalsAssignedDelta]),
        makeRow(['Goals Completed & Approved', dash.current.goalsCompletedApproved, dash.previous.goalsCompletedApproved, dash.comparison.goalsCompletedDelta]),
        makeRow(['Goal Completion Rate (%)', dash.current.goalCompletionRatePct, dash.previous.goalCompletionRatePct, dash.comparison.completionRateDeltaPct]),
        makeRow(['Avg Completion Active Seconds', dash.current.averageCompletionSeconds, dash.previous.averageCompletionSeconds, dash.comparison.completionTimeDeltaSeconds]),
        makeRow(['Completion Time Improvement (%)', dash.comparison.completionTimeImprovementPct, null, null]),
        makeRow(['Total FocusCoins Awarded', dash.current.totalFocusCoinsAwarded, dash.previous.totalFocusCoinsAwarded, dash.comparison.coinsAwardedDelta]),
        makeRow([`Approved Rewards Value (${dash.currency})`, dash.current.approvedRewardsMonetaryValue, dash.previous.approvedRewardsMonetaryValue, null]),
        makeRow([`Subscription Cost (${dash.currency})`, dash.current.subscriptionCost, dash.previous.subscriptionCost, null]),
        makeRow([`Operational Cost (${dash.currency})`, dash.current.operationalCost, dash.previous.operationalCost, null]),
        makeRow([`Total FOCUS Costs (${dash.currency})`, dash.current.totalFocusCosts, dash.previous.totalFocusCosts, null]),
        makeRow([`Estimated Business Value (${dash.currency})`, dash.current.estimatedBusinessValue, dash.previous.estimatedBusinessValue, dash.comparison.estimatedValueDelta]),
        makeRow(['Estimated ROI (%)', dash.current.estimatedRoiPct, dash.previous.estimatedRoiPct, dash.comparison.roiDeltaPct]),
        makeRow(['Insufficient Data', dash.current.insufficientData ? 'YES' : 'NO', dash.previous.insufficientData ? 'YES' : 'NO', dash.current.missingRequirements.join(', ')]),
      ].join('');

      const teamRows = [
        makeRow(['Team', 'Assigned', 'Completed', 'Completion Rate (%)', 'Previous Rate (%)', 'Rate Delta (%)', 'Time Improvement (%)', 'FocusCoins']),
        ...dash.teams.map((t) =>
          makeRow([
            t.structureName,
            t.currentAssigned,
            t.currentCompleted,
            t.currentCompletionRatePct,
            t.previousCompletionRatePct,
            t.completionRateDeltaPct,
            t.timeImprovementPct,
            t.coinsAwarded,
          ])
        ),
      ].join('');

      const assumptionRows = [
        makeRow(['Field', 'Value']),
        makeRow(['Currency', dash.assumptions.currency]),
        makeRow(['Estimated Value per Completed Goal', dash.assumptions.estimatedValuePerCompletedGoal]),
        makeRow(['Hourly Labor Value', dash.assumptions.hourlyLaborValue]),
        makeRow(['Monthly Operational Cost', dash.assumptions.monthlyOperationalCost]),
        makeRow(['Monthly Reward Cost Override', dash.assumptions.monthlyRewardCostOverride]),
        makeRow(['Monthly Subscription Cost Override', dash.assumptions.monthlySubscriptionCostOverride]),
        makeRow(['Updated By', dash.assumptions.updatedByName]),
        makeRow(['Updated At (UTC)', dash.assumptions.updatedAt]),
      ].join('');

      const xml =
        `<?xml version="1.0" encoding="UTF-8"?>` +
        `<?mso-application progid="Excel.Sheet"?>` +
        `<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">` +
        `<Worksheet ss:Name="ROI Summary"><Table>${summaryRows}</Table></Worksheet>` +
        `<Worksheet ss:Name="Team Performance"><Table>${teamRows}</Table></Worksheet>` +
        `<Worksheet ss:Name="Assumptions"><Table>${assumptionRows}</Table></Worksheet>` +
        `</Workbook>`;

      return {
        filename: `focus-roi-${period}-${dash.current.periodKey}.xls`,
        contentType: 'application/vnd.ms-excel; charset=utf-8',
        content: xml,
      };
    }

    const lines = [
      ['Metric', `Current (${dash.current.label})`, `Previous (${dash.previous.label})`, 'Delta']
        .map(sanitizeCsvCell)
        .join(','),
      ['Goals Assigned', dash.current.goalsAssigned, dash.previous.goalsAssigned, dash.comparison.goalsAssignedDelta]
        .map(sanitizeCsvCell)
        .join(','),
      ['Goals Completed & Approved', dash.current.goalsCompletedApproved, dash.previous.goalsCompletedApproved, dash.comparison.goalsCompletedDelta]
        .map(sanitizeCsvCell)
        .join(','),
      ['Goal Completion Rate (%)', dash.current.goalCompletionRatePct ?? 'N/A', dash.previous.goalCompletionRatePct ?? 'N/A', dash.comparison.completionRateDeltaPct ?? 'N/A']
        .map(sanitizeCsvCell)
        .join(','),
      ['Avg Completion Active Seconds', dash.current.averageCompletionSeconds ?? 'N/A', dash.previous.averageCompletionSeconds ?? 'N/A', dash.comparison.completionTimeDeltaSeconds ?? 'N/A']
        .map(sanitizeCsvCell)
        .join(','),
      ['Completion Time Improvement (%)', dash.comparison.completionTimeImprovementPct ?? 'N/A', 'N/A', 'N/A']
        .map(sanitizeCsvCell)
        .join(','),
      ['Total FocusCoins Awarded', dash.current.totalFocusCoinsAwarded, dash.previous.totalFocusCoinsAwarded, dash.comparison.coinsAwardedDelta]
        .map(sanitizeCsvCell)
        .join(','),
      [`Approved Rewards Value (${dash.currency})`, dash.current.approvedRewardsMonetaryValue ?? 'N/A', dash.previous.approvedRewardsMonetaryValue ?? 'N/A', 'N/A']
        .map(sanitizeCsvCell)
        .join(','),
      [`Subscription Cost (${dash.currency})`, dash.current.subscriptionCost ?? 'N/A', dash.previous.subscriptionCost ?? 'N/A', 'N/A']
        .map(sanitizeCsvCell)
        .join(','),
      [`Operational Cost (${dash.currency})`, dash.current.operationalCost, dash.previous.operationalCost, 'N/A']
        .map(sanitizeCsvCell)
        .join(','),
      [`Total FOCUS Costs (${dash.currency})`, dash.current.totalFocusCosts ?? 'N/A', dash.previous.totalFocusCosts ?? 'N/A', 'N/A']
        .map(sanitizeCsvCell)
        .join(','),
      [`Estimated Business Value (${dash.currency})`, dash.current.estimatedBusinessValue ?? 'N/A', dash.previous.estimatedBusinessValue ?? 'N/A', dash.comparison.estimatedValueDelta ?? 'N/A']
        .map(sanitizeCsvCell)
        .join(','),
      ['Estimated ROI (%)', dash.current.estimatedRoiPct ?? 'INSUFFICIENT_DATA', dash.previous.estimatedRoiPct ?? 'INSUFFICIENT_DATA', dash.comparison.roiDeltaPct ?? 'N/A']
        .map(sanitizeCsvCell)
        .join(','),
      ['Insufficient Data Requirements', dash.current.missingRequirements.join('; ') || 'NONE', '', '']
        .map(sanitizeCsvCell)
        .join(','),
    ];

    return {
      filename: `focus-roi-${period}-${dash.current.periodKey}.csv`,
      contentType: 'text/csv; charset=utf-8',
      content: `\uFEFF${lines.join('\r\n')}`,
    };
  }
}
