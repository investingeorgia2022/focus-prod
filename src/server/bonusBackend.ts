import crypto from 'node:crypto';
import { generateId } from './authCrypto.ts';
import {
  evaluateOrganizationEntitlements,
  recordEntitlementViolationInDb,
} from './entitlementEngine.ts';
import { ApiHttpError } from './focusBackend.ts';
import type { PersistentStateStore } from './persistentStore.ts';
import {
  ALL_GRANULAR_PERMISSIONS,
  ROLE_DEFAULT_GRANULAR_PERMISSIONS,
  type AppRole,
  type BonusAllocationStrategy,
  type BonusApprovalAction,
  type BonusApprovalStepRecord,
  type BonusAuditEventRecord,
  type BonusBudgetAllocationRecord,
  type BonusBudgetRecord,
  type BonusBudgetUtilizationSnapshot,
  type BonusCycleRecord,
  type BonusDashboardPayload,
  type BonusDistributionRecord,
  type BonusFairnessCheck,
  type BonusGoalCategory,
  type BonusGoalDataSource,
  type BonusGoalMeasurementType,
  type BonusGoalMode,
  type BonusGoalScope,
  type BonusGoalStatus,
  type BonusPayoutStatus,
  type BonusRecommendationRecord,
  type BonusReportsPayload,
  type BonusRewardType,
  type BonusRolloverPolicy,
  type BonusSettingsRecord,
  type EmployeeBonusSummaryPayload,
  type EmployeePerformanceSummary,
  type EntitlementFeatureKey,
  type FocusDatabaseSchema,
  type GoalMeasurementRecord,
  type GoalPerformanceItemBreakdown,
  type GoalRevisionRecord,
  type GranularPermissionKey,
  type OrganizationRecord,
  type PerformanceGoalRecord,
  type StructureUnitRecord,
  type SupportedCurrency,
  type UserAccountRecord,
} from './types.ts';

const VALID_STRATEGIES = new Set<BonusAllocationStrategy>([
  'goal_achievement',
  'individual_improvement',
  'business_results',
  'configured_combination',
]);

const VALID_REWARD_TYPES = new Set<BonusRewardType>([
  'cash',
  'gift_card',
  'physical_reward',
  'focus_coins',
]);

const VALID_ROLLOVER_POLICIES = new Set<BonusRolloverPolicy>([
  'none',
  'carry_unused_capped',
  'carry_unused_full',
]);

const VALID_GOAL_CATEGORIES = new Set<BonusGoalCategory>([
  'sales_revenue',
  'productivity_output',
  'work_quality',
  'customer_satisfaction',
  'project_completion',
  'reliability_deadlines',
  'verified_focus_sessions',
  'personal_improvement',
  'custom',
]);

const VALID_GOAL_SCOPES = new Set<BonusGoalScope>([
  'individual',
  'team',
  'department',
  'organization',
]);

const VALID_GOAL_MODES = new Set<BonusGoalMode>(['quantitative', 'qualitative']);

const VALID_MEASUREMENT_TYPES = new Set<BonusGoalMeasurementType>([
  'currency',
  'percentage',
  'count',
  'score',
  'focus_minutes',
  'milestone',
  'custom',
]);

const VALID_DATA_SOURCES = new Set<BonusGoalDataSource>([
  'manual',
  'focus_sessions',
  'qualitative_review',
  'external_verified',
]);

const VALID_GOAL_STATUSES = new Set<BonusGoalStatus>([
  'draft',
  'active',
  'completed',
  'excused_leave',
  'not_applicable',
  'archived',
]);

function roundMoney(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function roundPct(n: number): number {
  return Math.round((n + Number.EPSILON) * 10) / 10;
}

function sanitizeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const formulaPrefix = /^[\s\uFEFF\xA0]*[=+\-@\t\r]/;
  const neutralized = formulaPrefix.test(raw) ? `'${raw}` : raw;
  const escaped = neutralized.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function currentPeriodMonth(): string {
  return new Date().toISOString().slice(0, 7);
}

function normalizePeriodMonth(raw?: string): string {
  const clean = String(raw ?? '').trim();
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(clean)) return clean;
  return currentPeriodMonth();
}

function getPreviousPeriodMonth(periodMonth: string): string {
  const [yStr, mStr] = periodMonth.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return periodMonth;
  if (m === 1) return `${y - 1}-12`;
  return `${y}-${String(m - 1).padStart(2, '0')}`;
}

function getFiscalQuarter(periodMonth: string): string {
  const [yStr, mStr] = periodMonth.split('-');
  const m = Number(mStr) || 1;
  const q = Math.ceil(m / 3);
  return `${yStr}-Q${q}`;
}

function getFiscalYear(periodMonth: string): number {
  return Number(periodMonth.slice(0, 4)) || new Date().getUTCFullYear();
}

function ensureBonusCollections(db: FocusDatabaseSchema): void {
  if (!db.bonusSettings) db.bonusSettings = [];
  if (!db.bonusBudgets) db.bonusBudgets = [];
  if (!db.bonusBudgetAllocations) db.bonusBudgetAllocations = [];
  if (!db.bonusGoals) db.bonusGoals = [];
  if (!db.bonusGoalRevisions) db.bonusGoalRevisions = [];
  if (!db.bonusGoalMeasurements) db.bonusGoalMeasurements = [];
  if (!db.bonusCycles) db.bonusCycles = [];
  if (!db.bonusRecommendations) db.bonusRecommendations = [];
  if (!db.bonusApprovals) db.bonusApprovals = [];
  if (!db.bonusDistributions) db.bonusDistributions = [];
  if (!db.bonusAuditEvents) db.bonusAuditEvents = [];
}

function resolveUserEffectivePermissions(user: UserAccountRecord): Set<GranularPermissionKey> {
  if (user.role === 'work:owner' || user.role === 'school:admin') {
    return new Set<GranularPermissionKey>(ALL_GRANULAR_PERMISSIONS);
  }
  const inherited = ROLE_DEFAULT_GRANULAR_PERMISSIONS[user.role] ?? [];
  const effective = new Set<GranularPermissionKey>(inherited);
  for (const g of user.customPermissions?.granted ?? []) {
    effective.add(g);
  }
  for (const r of user.customPermissions?.restricted ?? []) {
    effective.delete(r);
  }
  return effective;
}

function isFullOrgLeader(user: UserAccountRecord): boolean {
  if (user.role === 'work:owner' || user.role === 'school:admin') return true;
  if (user.role === 'work:admin' && !user.customPermissions?.teamScopedOnly) return true;
  return false;
}

function expandStructureHierarchy(
  structures: StructureUnitRecord[],
  seedIds: string[]
): string[] {
  const result = new Set(seedIds);
  let added = true;
  while (added) {
    added = false;
    for (const s of structures) {
      if (!result.has(s.id) && s.parentBranchId && result.has(s.parentBranchId)) {
        result.add(s.id);
        added = true;
      }
    }
  }
  return Array.from(result);
}

function getAncestorStructureIds(
  structures: StructureUnitRecord[],
  structureId?: string
): string[] {
  if (!structureId) return [];
  const byId = new Map(structures.map((s) => [s.id, s]));
  const ids: string[] = [];
  let cur: string | undefined = structureId;
  let guard = 0;
  while (cur && guard < 12) {
    ids.push(cur);
    cur = byId.get(cur)?.parentBranchId;
    guard += 1;
  }
  return ids;
}

function getAuthorizedStructureIds(
  db: FocusDatabaseSchema,
  actor: UserAccountRecord,
  orgId: string
): { ids: string[]; isTeamScoped: boolean } {
  const orgStructures = db.structures.filter((s) => s.organizationId === orgId);
  if (isFullOrgLeader(actor)) {
    return { ids: orgStructures.map((s) => s.id), isTeamScoped: false };
  }
  const direct = orgStructures
    .filter(
      (s) =>
        s.leadUserId === actor.id ||
        (Boolean(actor.structureId) && s.id === actor.structureId)
    )
    .map((s) => s.id);
  return {
    ids: expandStructureHierarchy(orgStructures, direct),
    isTeamScoped: true,
  };
}

function buildDefaultBonusSettings(orgId: string): BonusSettingsRecord {
  return {
    organizationId: orgId,
    defaultStrategy: 'goal_achievement',
    combinationWeights: {
      goalAchievementPct: 50,
      individualImprovementPct: 25,
      businessResultsPct: 25,
    },
    requireManagerReview: true,
    requireHrReview: false,
    hrReviewerUserIds: [],
    requireFinalOwnerApproval: true,
    significantChangeThresholdPct: 15,
    maxAchievementCapPct: 150,
    requireQualitativeReviewer: true,
    allowFocusSessionsAsCriterion: true,
    retentionDays: 2555,
    payrollIntegration: {
      configured: false,
      providerName: undefined,
      webhookEndpointConfigured: false,
      exportFormatDefault: 'csv',
      notes: undefined,
    },
    updatedById: 'system',
    updatedByName: 'System Default',
    updatedAt: new Date().toISOString(),
  };
}

function getOrCreateOrgSettings(db: FocusDatabaseSchema, orgId: string): BonusSettingsRecord {
  ensureBonusCollections(db);
  const existing = db.bonusSettings!.find((s) => s.organizationId === orgId);
  if (existing) return existing;
  return buildDefaultBonusSettings(orgId);
}

function appendBonusAudit(
  db: FocusDatabaseSchema,
  actor: UserAccountRecord,
  params: {
    action: string;
    entityType: BonusAuditEventRecord['entityType'];
    entityId: string;
    summary: string;
    beforeState?: Record<string, string | number | boolean | null | undefined>;
    afterState?: Record<string, string | number | boolean | null | undefined>;
  }
): BonusAuditEventRecord {
  ensureBonusCollections(db);
  const createdAt = new Date().toISOString();
  const orgEvents = db.bonusAuditEvents!.filter(
    (e) => e.organizationId === actor.organizationId
  );
  const last = orgEvents[0];
  const sequence = (last?.sequence ?? 0) + 1;
  const prevHash = last?.entryHash ?? 'GENESIS';
  const payload = JSON.stringify({
    sequence,
    prevHash,
    organizationId: actor.organizationId,
    actorId: actor.id,
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId,
    summary: params.summary,
    beforeState: params.beforeState ?? null,
    afterState: params.afterState ?? null,
    createdAt,
  });
  const entryHash = crypto.createHash('sha256').update(payload).digest('hex');

  const record: BonusAuditEventRecord = {
    id: generateId('baud'),
    organizationId: actor.organizationId,
    actorId: actor.id,
    actorName: actor.displayName,
    actorRole: actor.role,
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId,
    summary: params.summary,
    beforeState: params.beforeState,
    afterState: params.afterState,
    sequence,
    prevHash,
    entryHash,
    createdAt,
  };
  db.bonusAuditEvents!.unshift(record);

  // Also mirror into organization's existing auditLogs chain for unified governance
  const lastAudit = db.auditLogs[0];
  const auditSeq = (lastAudit?.sequence ?? db.auditLogs.length) + 1;
  const auditPrev = lastAudit?.entryHash ?? 'GENESIS';
  const auditHash = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        sequence: auditSeq,
        prevHash: auditPrev,
        organizationId: actor.organizationId,
        actorId: actor.id,
        action: `bonus:${params.action}`,
        targetId: params.entityId,
        summary: params.summary,
        createdAt,
      })
    )
    .digest('hex');

  db.auditLogs.unshift({
    id: generateId('aud'),
    organizationId: actor.organizationId,
    domain: actor.domain,
    actorId: actor.id,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: `bonus:${params.action}`,
    resourceType: params.entityType,
    targetId: params.entityId,
    summary: params.summary,
    sequence: auditSeq,
    prevHash: auditPrev,
    entryHash: auditHash,
    createdAt,
  });

  return record;
}

function getRecommendationMoney(rec: BonusRecommendationRecord): number {
  return rec.rewardType === 'focus_coins' ? 0 : roundMoney(rec.proposedAmount);
}

function getRecommendationCoins(rec: BonusRecommendationRecord): number {
  return rec.rewardType === 'focus_coins' ? Math.max(0, Math.round(rec.proposedCoins)) : 0;
}

function isReservedStatus(status: BonusRecommendationRecord['status']): boolean {
  return (
    status === 'generated' ||
    status === 'manager_review' ||
    status === 'hr_review' ||
    status === 'final_approval' ||
    status === 'returned_for_revision' ||
    status === 'verification_requested'
  );
}

export class BonusBackendService {
  private readonly db: PersistentStateStore<FocusDatabaseSchema>;

  constructor(db: PersistentStateStore<FocusDatabaseSchema>) {
    this.db = db;
  }

  private resolveActorAndOrg(
    state: FocusDatabaseSchema,
    actorUserId: string
  ): {
    actor: UserAccountRecord;
    org: OrganizationRecord;
    perms: Set<GranularPermissionKey>;
    authorizedStructureIds: string[];
    isTeamScoped: boolean;
  } {
    const actor = state.users.find((u) => u.id === actorUserId);
    if (!actor || actor.status !== 'active') {
      throw new ApiHttpError(401, 'UNAUTHORIZED', 'Active authenticated session is required.');
    }
    if (actor.role === 'platform:platform_admin') {
      throw new ApiHttpError(
        403,
        'PLATFORM_PRIVACY_WALL',
        'Platform Owners cannot access tenant employee performance or bonus compensation data.'
      );
    }
    const org = state.organizations.find((o) => o.id === actor.organizationId);
    if (!org) {
      throw new ApiHttpError(404, 'ORG_NOT_FOUND', 'Organization not found.');
    }
    if (org.accessBlocked) {
      throw new ApiHttpError(403, 'ORG_ACCESS_BLOCKED', 'Organization access is currently suspended.');
    }
    if (org.domain === 'work') {
      const sub = (state.subscriptions ?? []).find((s) => s.organizationId === org.id);
      if (
        sub &&
        (sub.status === 'suspended' ||
          sub.status === 'cancelled' ||
          sub.status === 'expired' ||
          sub.accessBlocked)
      ) {
        throw new ApiHttpError(
          403,
          'SUBSCRIPTION_LOCKED',
          `Your organization subscription is ${sub.status}; Bonus Management is locked until billing is restored.`
        );
      }
    }
    const perms = resolveUserEffectivePermissions(actor);
    const scope = getAuthorizedStructureIds(state, actor, org.id);
    return {
      actor,
      org,
      perms,
      authorizedStructureIds: scope.ids,
      isTeamScoped: scope.isTeamScoped,
    };
  }

  private assertPermission(
    perms: Set<GranularPermissionKey>,
    required: GranularPermissionKey,
    message?: string
  ): void {
    if (!perms.has(required)) {
      throw new ApiHttpError(
        403,
        'INSUFFICIENT_PERMISSION',
        message ?? `Permission '${required}' is required for this action.`
      );
    }
  }

  private assertBonusFeature(
    draft: FocusDatabaseSchema,
    org: OrganizationRecord,
    actor: UserAccountRecord,
    featureKey: EntitlementFeatureKey,
    detectionSource: 'api_guard' | 'seat_guard' | 'team_guard' | 'config_audit',
    message?: string
  ): void {
    const snap = evaluateOrganizationEntitlements(draft, org);
    if (!snap.featureMap[featureKey]) {
      recordEntitlementViolationInDb(draft, {
        org,
        affectedFeature: featureKey,
        expectedEntitlement: `${featureKey} enabled (plan=${snap.effectiveOfficialPlan}, status=${snap.subscriptionStatus})`,
        actualAttemptOrDiscrepancy: `Blocked bonus feature ${featureKey} for plan ${snap.effectiveOfficialPlan} (${snap.subscriptionStatus})`,
        severity: snap.subscriptionStatus === 'expired' ? 'expired' : 'violation',
        detectionSource,
        actor,
      });
      const isLocked =
        snap.subscriptionStatus === 'expired' ||
        snap.subscriptionStatus === 'suspended' ||
        snap.subscriptionStatus === 'cancelled' ||
        snap.subscriptionStatus === 'pending_payment' ||
        Boolean(org.accessBlocked);
      throw new ApiHttpError(
        403,
        isLocked ? 'SUBSCRIPTION_LOCKED' : 'FEATURE_NOT_INCLUDED',
        message ??
          (isLocked
            ? `Your organization subscription is ${snap.subscriptionStatus}; this feature is locked until billing is restored.`
            : `This Bonus Management capability requires a higher plan tier than ${snap.planName}.`)
      );
    }
  }

  private assertEmployeeInScope(
    state: FocusDatabaseSchema,
    actor: UserAccountRecord,
    authorizedStructureIds: string[],
    isTeamScoped: boolean,
    targetUserId: string
  ): UserAccountRecord {
    const target = state.users.find(
      (u) => u.id === targetUserId && u.organizationId === actor.organizationId
    );
    if (!target) {
      throw new ApiHttpError(404, 'EMPLOYEE_NOT_FOUND', 'Employee not found in this organization.');
    }
    if (isTeamScoped && target.id !== actor.id) {
      if (!target.structureId || !authorizedStructureIds.includes(target.structureId)) {
        throw new ApiHttpError(
          403,
          'TEAM_SCOPE_DENIED',
          'You can only manage bonus data for employees within your authorized teams or departments.'
        );
      }
    }
    return target;
  }

  private computeBudgetUtilizationSnapshot(
    state: FocusDatabaseSchema,
    budget: BonusBudgetRecord
  ): BonusBudgetUtilizationSnapshot {
    ensureBonusCollections(state);
    const recs = state.bonusRecommendations!.filter(
      (r) => r.organizationId === budget.organizationId && r.budgetId === budget.id
    );
    const dists = state.bonusDistributions!.filter(
      (d) => d.organizationId === budget.organizationId && d.budgetId === budget.id
    );
    const allocations = state.bonusBudgetAllocations!.filter(
      (a) => a.organizationId === budget.organizationId && a.budgetId === budget.id
    );

    const poolsUsage = {
      cash: { limit: budget.pools.cash, reserved: 0, approved: 0, distributed: 0, remaining: 0 },
      giftCards: { limit: budget.pools.giftCards, reserved: 0, approved: 0, distributed: 0, remaining: 0 },
      physicalRewards: { limit: budget.pools.physicalRewards, reserved: 0, approved: 0, distributed: 0, remaining: 0 },
      focusCoins: { limit: budget.pools.focusCoins, reserved: 0, approved: 0, distributed: 0, remaining: 0 },
    };

    const poolKeyFor = (rt: BonusRewardType): keyof typeof poolsUsage => {
      if (rt === 'cash') return 'cash';
      if (rt === 'gift_card') return 'giftCards';
      if (rt === 'physical_reward') return 'physicalRewards';
      return 'focusCoins';
    };

    let reservedMonetary = 0;
    let approvedMonetary = 0;
    let distributedMonetary = 0;
    let reservedFocusCoins = 0;
    let approvedFocusCoins = 0;
    let distributedFocusCoins = 0;

    for (const rec of recs) {
      const pk = poolKeyFor(rec.rewardType);
      const money = getRecommendationMoney(rec);
      const coins = getRecommendationCoins(rec);
      if (isReservedStatus(rec.status)) {
        reservedMonetary = roundMoney(reservedMonetary + money);
        reservedFocusCoins += coins;
        poolsUsage[pk].reserved =
          pk === 'focusCoins'
            ? poolsUsage[pk].reserved + coins
            : roundMoney(poolsUsage[pk].reserved + money);
      } else if (rec.status === 'approved') {
        approvedMonetary = roundMoney(approvedMonetary + money);
        approvedFocusCoins += coins;
        poolsUsage[pk].approved =
          pk === 'focusCoins'
            ? poolsUsage[pk].approved + coins
            : roundMoney(poolsUsage[pk].approved + money);
      }
    }

    for (const dist of dists) {
      const pk = poolKeyFor(dist.rewardType);
      distributedMonetary = roundMoney(distributedMonetary + dist.monetaryAmount);
      distributedFocusCoins += dist.focusCoinsAmount;
      poolsUsage[pk].distributed =
        pk === 'focusCoins'
          ? poolsUsage[pk].distributed + dist.focusCoinsAmount
          : roundMoney(poolsUsage[pk].distributed + dist.monetaryAmount);
    }

    const effectiveMonthlyMonetaryCap = roundMoney(
      budget.monthlyLimit + budget.rolledOverFromPrevious
    );
    const totalCommittedMonetary = roundMoney(
      reservedMonetary + approvedMonetary + distributedMonetary
    );
    const remainingMonetary = roundMoney(
      Math.max(0, effectiveMonthlyMonetaryCap - totalCommittedMonetary)
    );
    const utilizationPct =
      effectiveMonthlyMonetaryCap > 0
        ? roundPct((totalCommittedMonetary / effectiveMonthlyMonetaryCap) * 100)
        : 0;

    const totalCommittedCoins = reservedFocusCoins + approvedFocusCoins + distributedFocusCoins;
    const remainingFocusCoins = Math.max(0, budget.pools.focusCoins - totalCommittedCoins);
    const focusCoinsUtilizationPct =
      budget.pools.focusCoins > 0
        ? roundPct((totalCommittedCoins / budget.pools.focusCoins) * 100)
        : 0;

    for (const pk of ['cash', 'giftCards', 'physicalRewards', 'focusCoins'] as const) {
      const p = poolsUsage[pk];
      const used = p.reserved + p.approved + p.distributed;
      p.remaining =
        pk === 'focusCoins'
          ? Math.max(0, p.limit - used)
          : roundMoney(Math.max(0, p.limit - used));
    }

    // Quarterly & Annual aggregate commitments across the org
    const quarterBudgets = state.bonusBudgets!.filter(
      (b) =>
        b.organizationId === budget.organizationId &&
        b.fiscalQuarter === budget.fiscalQuarter
    );
    const yearBudgets = state.bonusBudgets!.filter(
      (b) =>
        b.organizationId === budget.organizationId &&
        b.fiscalYear === budget.fiscalYear
    );
    const quarterBudgetIds = new Set(quarterBudgets.map((b) => b.id));
    const yearBudgetIds = new Set(yearBudgets.map((b) => b.id));

    const sumMonetaryForBudgetSet = (ids: Set<string>): number => {
      let sum = 0;
      for (const r of state.bonusRecommendations!) {
        if (
          r.organizationId === budget.organizationId &&
          ids.has(r.budgetId) &&
          (isReservedStatus(r.status) || r.status === 'approved')
        ) {
          sum += getRecommendationMoney(r);
        }
      }
      for (const d of state.bonusDistributions!) {
        if (d.organizationId === budget.organizationId && ids.has(d.budgetId)) {
          sum += d.monetaryAmount;
        }
      }
      return roundMoney(sum);
    };

    const quarterlyUsedMonetary = sumMonetaryForBudgetSet(quarterBudgetIds);
    const annualUsedMonetary = sumMonetaryForBudgetSet(yearBudgetIds);

    const alerts: BonusBudgetUtilizationSnapshot['alerts'] = [];
    let alertLevel: BonusBudgetUtilizationSnapshot['alertLevel'] = 'normal';

    if (totalCommittedMonetary > effectiveMonthlyMonetaryCap && effectiveMonthlyMonetaryCap > 0) {
      alertLevel = 'exceeded';
      alerts.push({
        severity: 'critical',
        code: 'MONTHLY_BUDGET_EXCEEDED',
        message: 'Committed bonus spend exceeds the monthly budget cap.',
      });
    } else if (utilizationPct >= budget.criticalThresholdPct) {
      alertLevel = 'critical';
      alerts.push({
        severity: 'critical',
        code: 'CRITICAL_THRESHOLD_REACHED',
        message: `Monthly budget utilization reached ${utilizationPct}% (critical threshold: ${budget.criticalThresholdPct}%).`,
      });
    } else if (utilizationPct >= budget.warningThresholdPct) {
      alertLevel = 'warning';
      alerts.push({
        severity: 'warning',
        code: 'WARNING_THRESHOLD_REACHED',
        message: `Monthly budget utilization reached ${utilizationPct}% (warning threshold: ${budget.warningThresholdPct}%).`,
      });
    }

    if (budget.quarterlyLimit > 0 && quarterlyUsedMonetary >= budget.quarterlyLimit * 0.9) {
      alerts.push({
        severity: quarterlyUsedMonetary > budget.quarterlyLimit ? 'critical' : 'warning',
        code: 'QUARTERLY_CAP_APPROACHING',
        message: `Quarterly bonus spend (${quarterlyUsedMonetary} ${budget.currency}) is approaching or exceeding the quarterly cap (${budget.quarterlyLimit} ${budget.currency}).`,
      });
    }
    if (budget.annualLimit > 0 && annualUsedMonetary >= budget.annualLimit * 0.9) {
      alerts.push({
        severity: annualUsedMonetary > budget.annualLimit ? 'critical' : 'warning',
        code: 'ANNUAL_CAP_APPROACHING',
        message: `Annual bonus spend (${annualUsedMonetary} ${budget.currency}) is approaching or exceeding the annual cap (${budget.annualLimit} ${budget.currency}).`,
      });
    }

    const enrichedAllocations = allocations.map((alloc) => {
      const totalMonetaryAllocated = roundMoney(
        alloc.cashAllocated + alloc.giftCardsAllocated + alloc.physicalRewardsAllocated
      );
      let dRes = 0;
      let dApp = 0;
      let dDist = 0;
      let dCoins = 0;
      for (const r of recs) {
        if (r.structureId !== alloc.structureId) continue;
        if (isReservedStatus(r.status)) {
          dRes = roundMoney(dRes + getRecommendationMoney(r));
          dCoins += getRecommendationCoins(r);
        } else if (r.status === 'approved') {
          dApp = roundMoney(dApp + getRecommendationMoney(r));
          dCoins += getRecommendationCoins(r);
        }
      }
      for (const d of dists) {
        if (d.structureId !== alloc.structureId) continue;
        dDist = roundMoney(dDist + d.monetaryAmount);
        dCoins += d.focusCoinsAmount;
      }
      const dRemaining = roundMoney(Math.max(0, totalMonetaryAllocated - (dRes + dApp + dDist)));
      return {
        ...alloc,
        totalMonetaryAllocated,
        reservedMonetary: dRes,
        approvedMonetary: dApp,
        distributedMonetary: dDist,
        remainingMonetary: dRemaining,
        usedFocusCoins: dCoins,
        remainingFocusCoins: Math.max(0, alloc.focusCoinsAllocated - dCoins),
      };
    });

    return {
      budget,
      effectiveMonthlyMonetaryCap,
      reservedMonetary,
      approvedMonetary,
      distributedMonetary,
      remainingMonetary,
      utilizationPct,
      reservedFocusCoins,
      approvedFocusCoins,
      distributedFocusCoins,
      remainingFocusCoins,
      focusCoinsUtilizationPct,
      quarterlyUsedMonetary,
      annualUsedMonetary,
      poolsUsage,
      alertLevel,
      alerts,
      allocations: enrichedAllocations,
    };
  }

  private calculateEmployeePerformanceForUser(
    state: FocusDatabaseSchema,
    org: OrganizationRecord,
    settings: BonusSettingsRecord,
    employee: UserAccountRecord,
    periodMonth: string,
    includePreviousDelta = true
  ): EmployeePerformanceSummary {
    ensureBonusCollections(state);
    const orgStructures = state.structures.filter((s) => s.organizationId === org.id);
    const ancestorIds = new Set(getAncestorStructureIds(orgStructures, employee.structureId));
    const structureName = employee.structureId
      ? orgStructures.find((s) => s.id === employee.structureId)?.name
      : undefined;

    // Collect all goals applicable to this employee in periodMonth
    const orgGoals = state.bonusGoals!.filter(
      (g) =>
        g.organizationId === org.id &&
        g.measurementPeriod === periodMonth &&
        g.status !== 'archived'
    );

    const applicableGoals = orgGoals.filter((g) => {
      if (g.scope === 'organization') return true;
      if (g.scope === 'individual') return g.assignedUserId === employee.id;
      if (g.scope === 'team' || g.scope === 'department') {
        return Boolean(g.assignedStructureId && ancestorIds.has(g.assignedStructureId));
      }
      return false;
    });

    // Verified focus minutes in period (informational; only enters score if an explicit verified_focus_sessions goal exists)
    const verifiedFocusSeconds = state.focusSessions
      .filter(
        (s) =>
          s.organizationId === org.id &&
          s.userId === employee.id &&
          s.status === 'completed' &&
          Boolean(s.validatedAt) &&
          s.startedAt.startsWith(periodMonth)
      )
      .reduce((sum, s) => sum + s.elapsedFocusedSeconds, 0);
    const verifiedFocusMinutesInPeriod = Math.round(verifiedFocusSeconds / 60);

    const breakdown: GoalPerformanceItemBreakdown[] = [];
    const warnings: string[] = [];
    const fairnessNotes: string[] = [];

    let totalWeightAssigned = 0;
    let evaluatedWeight = 0;
    let weightedSum = 0;
    let completedGoalsCount = 0;
    let verifiedGoalsCount = 0;
    let pendingVerificationCount = 0;
    let missingMeasurementCount = 0;
    let excusedGoalsCount = 0;

    for (const goal of applicableGoals) {
      const maxCapPct = goal.maxAchievementPct ?? settings.maxAchievementCapPct;

      if (goal.status === 'draft') {
        breakdown.push({
          goalId: goal.id,
          goalName: goal.name,
          category: goal.category,
          scope: goal.scope,
          mode: goal.mode,
          measurementType: goal.measurementType,
          dataSource: goal.dataSource,
          weight: goal.weight,
          targetValue: goal.targetValue,
          verifiedValue: null,
          rawCompletionPct: null,
          cappedCompletionPct: null,
          maxCapPct,
          includedInScore: false,
          exclusionReason: 'draft_goal',
          verificationStatus: goal.verificationStatus,
          status: goal.status,
          explanation: 'Draft goal is excluded until activated.',
        });
        continue;
      }

      if (goal.status === 'excused_leave' || goal.status === 'not_applicable') {
        excusedGoalsCount += 1;
        fairnessNotes.push(
          `Goal "${goal.name}" marked ${goal.status.replace('_', ' ')}${goal.excusedReason ? ` (${goal.excusedReason})` : ''} and excluded without penalty.`
        );
        breakdown.push({
          goalId: goal.id,
          goalName: goal.name,
          category: goal.category,
          scope: goal.scope,
          mode: goal.mode,
          measurementType: goal.measurementType,
          dataSource: goal.dataSource,
          weight: goal.weight,
          targetValue: goal.targetValue,
          verifiedValue: null,
          rawCompletionPct: null,
          cappedCompletionPct: null,
          maxCapPct,
          includedInScore: false,
          exclusionReason: goal.status === 'excused_leave' ? 'excused_leave' : 'not_applicable',
          verificationStatus: goal.verificationStatus,
          status: goal.status,
          explanation:
            goal.status === 'excused_leave'
              ? 'Approved leave or excused circumstance: excluded from denominator with zero penalty.'
              : 'Marked not applicable for this period: excluded from denominator.',
        });
        continue;
      }

      totalWeightAssigned += goal.weight;

      // Find latest measurements matching this goal & employee (or team/org-wide measurement)
      const matchingMeasurements = state.bonusGoalMeasurements!
        .filter(
          (m) =>
            m.organizationId === org.id &&
            m.goalId === goal.id &&
            m.periodMonth === periodMonth &&
            (!m.employeeUserId || m.employeeUserId === employee.id)
        )
        .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));

      const verifiedMeasurement = matchingMeasurements.find(
        (m) => m.verificationStatus === 'verified'
      );
      const pendingMeasurement = matchingMeasurements.find(
        (m) => m.verificationStatus === 'pending' || m.verificationStatus === 'needs_revision'
      );
      const rejectedMeasurement = matchingMeasurements.find(
        (m) => m.verificationStatus === 'rejected'
      );

      if (!verifiedMeasurement) {
        if (pendingMeasurement) {
          pendingVerificationCount += 1;
          warnings.push(`Goal "${goal.name}" has a measurement awaiting verification.`);
          breakdown.push({
            goalId: goal.id,
            goalName: goal.name,
            category: goal.category,
            scope: goal.scope,
            mode: goal.mode,
            measurementType: goal.measurementType,
            dataSource: goal.dataSource,
            weight: goal.weight,
            targetValue: goal.targetValue,
            verifiedValue: null,
            rawCompletionPct: null,
            cappedCompletionPct: null,
            maxCapPct,
            includedInScore: false,
            exclusionReason: 'pending_verification',
            verificationStatus: 'pending_verification',
            status: goal.status,
            explanation:
              'Unverified measurement excluded from final score until verified by an authorized reviewer (not coerced to 0%).',
          });
        } else if (rejectedMeasurement) {
          missingMeasurementCount += 1;
          warnings.push(`Goal "${goal.name}" measurement was rejected and needs resubmission.`);
          breakdown.push({
            goalId: goal.id,
            goalName: goal.name,
            category: goal.category,
            scope: goal.scope,
            mode: goal.mode,
            measurementType: goal.measurementType,
            dataSource: goal.dataSource,
            weight: goal.weight,
            targetValue: goal.targetValue,
            verifiedValue: null,
            rawCompletionPct: null,
            cappedCompletionPct: null,
            maxCapPct,
            includedInScore: false,
            exclusionReason: 'rejected_measurement',
            verificationStatus: 'rejected',
            status: goal.status,
            explanation:
              'Rejected measurement excluded from final score until valid verified evidence is recorded.',
          });
        } else {
          missingMeasurementCount += 1;
          warnings.push(`Goal "${goal.name}" has no recorded measurement for ${periodMonth}.`);
          breakdown.push({
            goalId: goal.id,
            goalName: goal.name,
            category: goal.category,
            scope: goal.scope,
            mode: goal.mode,
            measurementType: goal.measurementType,
            dataSource: goal.dataSource,
            weight: goal.weight,
            targetValue: goal.targetValue,
            verifiedValue: null,
            rawCompletionPct: null,
            cappedCompletionPct: null,
            maxCapPct,
            includedInScore: false,
            exclusionReason: 'missing_measurement',
            verificationStatus: 'unverified',
            status: goal.status,
            explanation:
              'Missing measurement: excluded from weighted denominator rather than penalized as zero.',
          });
        }
        continue;
      }

      // Verified measurement present
      verifiedGoalsCount += 1;
      const rawPct =
        goal.targetValue > 0
          ? roundPct((verifiedMeasurement.measuredValue / goal.targetValue) * 100)
          : 0;
      const cappedPct = roundPct(Math.max(0, Math.min(maxCapPct, rawPct)));
      if (cappedPct >= 100) {
        completedGoalsCount += 1;
      }
      evaluatedWeight += goal.weight;
      weightedSum += cappedPct * goal.weight;

      breakdown.push({
        goalId: goal.id,
        goalName: goal.name,
        category: goal.category,
        scope: goal.scope,
        mode: goal.mode,
        measurementType: goal.measurementType,
        dataSource: goal.dataSource,
        weight: goal.weight,
        targetValue: goal.targetValue,
        verifiedValue: verifiedMeasurement.measuredValue,
        rawCompletionPct: rawPct,
        cappedCompletionPct: cappedPct,
        maxCapPct,
        includedInScore: true,
        verificationStatus: 'verified',
        status: cappedPct >= 100 ? 'completed' : goal.status,
        explanation:
          rawPct > maxCapPct
            ? `Verified ${verifiedMeasurement.measuredValue}/${goal.targetValue} (${rawPct}%), capped at ${maxCapPct}% policy maximum × weight ${goal.weight}.`
            : `Verified ${verifiedMeasurement.measuredValue}/${goal.targetValue} (${cappedPct}%) × weight ${goal.weight}.`,
      });
    }

    const weightedCompletionPct =
      evaluatedWeight > 0 ? roundPct(weightedSum / evaluatedWeight) : null;
    const dataCoveragePct =
      totalWeightAssigned > 0 ? roundPct((evaluatedWeight / totalWeightAssigned) * 100) : 0;

    let improvementDeltaPct: number | null = null;
    if (includePreviousDelta && weightedCompletionPct !== null) {
      const prevMonth = getPreviousPeriodMonth(periodMonth);
      const prevSummary = this.calculateEmployeePerformanceForUser(
        state,
        org,
        settings,
        employee,
        prevMonth,
        false
      );
      if (prevSummary.weightedCompletionPct !== null) {
        improvementDeltaPct = roundPct(weightedCompletionPct - prevSummary.weightedCompletionPct);
      }
    }

    const roleGroup = `${employee.role}:${employee.structureId ?? 'general'}`;
    if (applicableGoals.length === 0) {
      fairnessNotes.push('No goals assigned for this period; employee cannot be scored automatically.');
    } else if (dataCoveragePct < 100 && evaluatedWeight > 0) {
      fairnessNotes.push(
        `Weighted score normalized across ${evaluatedWeight} verified weight units (${dataCoveragePct}% coverage); missing or unverified items were not treated as zero.`
      );
    }

    const formulaSummary =
      weightedCompletionPct !== null
        ? `Weighted Score = Σ(min(Verified/Target × 100, Cap) × Weight) / ${evaluatedWeight} = ${weightedCompletionPct}%`
        : 'No verified goal measurements available yet for weighted calculation.';

    return {
      userId: employee.id,
      displayName: employee.displayName,
      role: employee.role,
      structureId: employee.structureId,
      structureName,
      roleGroup,
      periodMonth,
      weightedCompletionPct,
      roleNormalizedIndex: null,
      totalGoalsAssigned: applicableGoals.length,
      completedGoalsCount,
      verifiedGoalsCount,
      pendingVerificationCount,
      missingMeasurementCount,
      excusedGoalsCount,
      totalWeightAssigned,
      evaluatedWeight,
      dataCoveragePct,
      improvementDeltaPct,
      verifiedFocusMinutesInPeriod,
      eligibleForRecommendation: weightedCompletionPct !== null && verifiedGoalsCount > 0,
      goalsBreakdown: breakdown,
      warnings,
      fairnessNotes,
      formulaSummary,
    };
  }

  private calculateCohortPerformance(
    state: FocusDatabaseSchema,
    org: OrganizationRecord,
    settings: BonusSettingsRecord,
    employees: UserAccountRecord[],
    periodMonth: string
  ): EmployeePerformanceSummary[] {
    const summaries = employees.map((emp) =>
      this.calculateEmployeePerformanceForUser(state, org, settings, emp, periodMonth, true)
    );

    // Role-cohort normalization: only normalize within identical roleGroup (never raw cross-role comparison)
    const cohortScores = new Map<string, number[]>();
    for (const s of summaries) {
      if (s.weightedCompletionPct !== null) {
        const list = cohortScores.get(s.roleGroup) ?? [];
        list.push(s.weightedCompletionPct);
        cohortScores.set(s.roleGroup, list);
      }
    }

    for (const s of summaries) {
      if (s.weightedCompletionPct === null) {
        s.roleNormalizedIndex = null;
        continue;
      }
      const cohort = cohortScores.get(s.roleGroup) ?? [];
      if (cohort.length < 2) {
        s.roleNormalizedIndex = 100;
      } else {
        const mean = cohort.reduce((a, b) => a + b, 0) / cohort.length;
        s.roleNormalizedIndex = mean > 0 ? roundPct((s.weightedCompletionPct / mean) * 100) : 100;
      }
    }

    return summaries;
  }

  // ==================== DASHBOARD & SETTINGS ====================

  getDashboard(
    actorUserId: string,
    params?: { periodMonth?: string; structureId?: string }
  ): BonusDashboardPayload {
    const state = this.db.read();
    ensureBonusCollections(state);
    const { actor, org, perms, authorizedStructureIds, isTeamScoped } =
      this.resolveActorAndOrg(state, actorUserId);
    this.assertPermission(perms, 'bonus:view', 'Bonus Management access is required.');

    const periodMonth = normalizePeriodMonth(params?.periodMonth);
    const filterStructureId = params?.structureId?.trim() || undefined;
    if (filterStructureId && isTeamScoped && !authorizedStructureIds.includes(filterStructureId)) {
      throw new ApiHttpError(
        403,
        'TEAM_SCOPE_DENIED',
        'Requested department or team is outside your authorized scope.'
      );
    }

    const settings = getOrCreateOrgSettings(state, org.id);
    const orgBudgets = state.bonusBudgets!
      .filter((b) => b.organizationId === org.id)
      .sort((a, b) => b.periodMonth.localeCompare(a.periodMonth));

    const budgetSnapshots = orgBudgets.map((b) => this.computeBudgetUtilizationSnapshot(state, b));
    const activeBudget =
      budgetSnapshots.find((s) => s.budget.periodMonth === periodMonth) ?? null;

    // Employees in scope (excluding suspended & customers)
    const scopeEmployees = state.users.filter((u) => {
      if (u.organizationId !== org.id || u.status !== 'active') return false;
      if (u.role === 'work:customer' || u.role === 'platform:platform_admin') return false;
      if (filterStructureId && u.structureId !== filterStructureId) return false;
      if (isTeamScoped) {
        return Boolean(u.structureId && authorizedStructureIds.includes(u.structureId));
      }
      return true;
    });

    const employeePerformance = this.calculateCohortPerformance(
      state,
      org,
      settings,
      scopeEmployees,
      periodMonth
    );

    const orgGoals = state.bonusGoals!.filter((g) => {
      if (g.organizationId !== org.id) return false;
      if (filterStructureId) {
        if (g.scope === 'organization') return true;
        if (g.assignedStructureId === filterStructureId) return true;
        if (g.assignedUserId) {
          const emp = scopeEmployees.find((e) => e.id === g.assignedUserId);
          return Boolean(emp);
        }
        return false;
      }
      if (!isTeamScoped) return true;
      if (g.scope === 'organization') return true;
      if (g.assignedStructureId && authorizedStructureIds.includes(g.assignedStructureId)) {
        return true;
      }
      if (g.assignedUserId) {
        return scopeEmployees.some((e) => e.id === g.assignedUserId);
      }
      return false;
    });

    const periodGoals = orgGoals.filter(
      (g) => g.measurementPeriod === periodMonth && g.status !== 'archived'
    );
    const goalIdsInScope = new Set(orgGoals.map((g) => g.id));

    const measurements = state.bonusGoalMeasurements!.filter(
      (m) => m.organizationId === org.id && goalIdsInScope.has(m.goalId)
    );
    const goalRevisions = state.bonusGoalRevisions!.filter(
      (r) => r.organizationId === org.id && goalIdsInScope.has(r.goalId)
    );

    const cycles = state.bonusCycles!
      .filter((c) => c.organizationId === org.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const recommendations = state.bonusRecommendations!
      .filter((r) => {
        if (r.organizationId !== org.id) return false;
        if (filterStructureId && r.structureId !== filterStructureId) return false;
        if (isTeamScoped) {
          return Boolean(r.structureId && authorizedStructureIds.includes(r.structureId));
        }
        return true;
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    const recIdsInScope = new Set(recommendations.map((r) => r.id));
    const approvals = state.bonusApprovals!
      .filter((a) => a.organizationId === org.id && recIdsInScope.has(a.recommendationId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const distributions = state.bonusDistributions!
      .filter((d) => {
        if (d.organizationId !== org.id) return false;
        if (filterStructureId && d.structureId !== filterStructureId) return false;
        if (isTeamScoped) {
          return Boolean(d.structureId && authorizedStructureIds.includes(d.structureId));
        }
        return true;
      })
      .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));

    const auditEvents = state.bonusAuditEvents!
      .filter((e) => e.organizationId === org.id)
      .slice(0, 100);

    // Period-specific KPIs
    const periodRecs = recommendations.filter((r) => r.periodMonth === periodMonth);
    const periodDists = distributions.filter((d) => d.periodMonth === periodMonth);
    const pendingApprovalAmount = roundMoney(
      periodRecs
        .filter((r) => isReservedStatus(r.status))
        .reduce((sum, r) => sum + getRecommendationMoney(r), 0)
    );
    const approvedNotYetDistAmount = roundMoney(
      periodRecs
        .filter((r) => r.status === 'approved')
        .reduce((sum, r) => sum + getRecommendationMoney(r), 0)
    );
    const distributedInPeriod = roundMoney(
      periodDists.reduce((sum, d) => sum + d.monetaryAmount, 0)
    );
    const allocatedBudget = roundMoney(approvedNotYetDistAmount + distributedInPeriod);
    const monthlyBudget = activeBudget?.effectiveMonthlyMonetaryCap ?? 0;
    const remainingAvailableBudget = activeBudget
      ? activeBudget.remainingMonetary
      : Math.max(0, roundMoney(monthlyBudget - allocatedBudget - pendingApprovalAmount));

    const completedGoalsCount = periodGoals.filter((g) => g.status === 'completed').length;
    const pendingGoalVerificationsCount = measurements.filter(
      (m) => m.periodMonth === periodMonth && m.verificationStatus === 'pending'
    ).length;
    const pendingApprovalsCount = periodRecs.filter((r) => isReservedStatus(r.status)).length;

    // Department breakdown
    const orgStructures = state.structures.filter(
      (s) =>
        s.organizationId === org.id &&
        (!isTeamScoped || authorizedStructureIds.includes(s.id)) &&
        (!filterStructureId || s.id === filterStructureId)
    );
    const departmentBreakdown = orgStructures.map((st) => {
      const alloc = activeBudget?.allocations.find((a) => a.structureId === st.id);
      const deptRecs = periodRecs.filter((r) => r.structureId === st.id);
      const deptDists = periodDists.filter((d) => d.structureId === st.id);
      const deptPerf = employeePerformance.filter((p) => p.structureId === st.id);
      const scored = deptPerf.filter((p) => p.weightedCompletionPct !== null);
      const avgCompletionPct =
        scored.length > 0
          ? roundPct(
              scored.reduce((sum, p) => sum + (p.weightedCompletionPct ?? 0), 0) / scored.length
            )
          : null;
      return {
        structureId: st.id,
        structureName: st.name,
        budgetAllocated: alloc?.totalMonetaryAllocated ?? 0,
        approvedAmount: roundMoney(
          deptRecs
            .filter((r) => r.status === 'approved')
            .reduce((s, r) => s + getRecommendationMoney(r), 0)
        ),
        distributedAmount: roundMoney(deptDists.reduce((s, d) => s + d.monetaryAmount, 0)),
        pendingAmount: roundMoney(
          deptRecs
            .filter((r) => isReservedStatus(r.status))
            .reduce((s, r) => s + getRecommendationMoney(r), 0)
        ),
        focusCoinsAwarded: deptDists.reduce((s, d) => s + d.focusCoinsAmount, 0),
        avgCompletionPct,
        employeesCount: deptPerf.length,
      };
    });

    // Monthly history (up to 6 real periods with budgets or distributions)
    const monthsSet = new Set<string>();
    for (const b of orgBudgets) monthsSet.add(b.periodMonth);
    for (const d of distributions) monthsSet.add(d.periodMonth);
    const sortedMonths = Array.from(monthsSet).sort().slice(-6);
    const monthlyHistory = sortedMonths.map((pm) => {
      const snap = budgetSnapshots.find((b) => b.budget.periodMonth === pm);
      const pmDists = distributions.filter((d) => d.periodMonth === pm);
      const pmGoals = orgGoals.filter((g) => g.measurementPeriod === pm && g.status === 'completed');
      return {
        periodMonth: pm,
        budgetLimit: snap?.effectiveMonthlyMonetaryCap ?? 0,
        approvedAmount: snap?.approvedMonetary ?? 0,
        distributedAmount: roundMoney(pmDists.reduce((s, d) => s + d.monetaryAmount, 0)),
        utilizationPct: snap?.utilizationPct ?? 0,
        completedGoals: pmGoals.length,
        focusCoinsDistributed: pmDists.reduce((s, d) => s + d.focusCoinsAmount, 0),
      };
    });

    // Reward type breakdown (real distributions + approved in period)
    const rtMap = new Map<
      BonusRewardType,
      { rewardType: BonusRewardType; count: number; monetaryTotal: number; focusCoinsTotal: number }
    >();
    for (const rt of ['cash', 'gift_card', 'physical_reward', 'focus_coins'] as BonusRewardType[]) {
      rtMap.set(rt, { rewardType: rt, count: 0, monetaryTotal: 0, focusCoinsTotal: 0 });
    }
    for (const d of periodDists) {
      const entry = rtMap.get(d.rewardType)!;
      entry.count += 1;
      entry.monetaryTotal = roundMoney(entry.monetaryTotal + d.monetaryAmount);
      entry.focusCoinsTotal += d.focusCoinsAmount;
    }

    const entSnap = evaluateOrganizationEntitlements(state, org);

    return {
      organizationId: org.id,
      currency: activeBudget?.budget.currency ?? org.currency,
      periodMonth,
      settings,
      kpis: {
        monthlyBudget,
        allocatedBudget,
        pendingApprovalAmount,
        remainingAvailableBudget,
        utilizationPct: activeBudget?.utilizationPct ?? 0,
        focusCoinsBudget: activeBudget?.budget.pools.focusCoins ?? 0,
        focusCoinsAllocated:
          (activeBudget?.approvedFocusCoins ?? 0) + (activeBudget?.distributedFocusCoins ?? 0),
        focusCoinsRemaining: activeBudget?.remainingFocusCoins ?? 0,
        eligibleEmployeesCount: employeePerformance.filter((p) => p.eligibleForRecommendation)
          .length,
        totalEmployeesInScope: employeePerformance.length,
        completedGoalsCount,
        totalGoalsCount: periodGoals.length,
        pendingGoalVerificationsCount,
        pendingApprovalsCount,
        distributedRewardsCount: periodDists.length,
      },
      activeBudget,
      budgets: budgetSnapshots,
      departmentBreakdown,
      monthlyHistory,
      rewardTypeBreakdown: Array.from(rtMap.values()),
      cycles,
      goals: orgGoals,
      measurements,
      goalRevisions,
      employeePerformance,
      recommendations,
      approvals,
      distributions,
      auditEvents: org.domain === 'work' && !entSnap.featureMap.enterprise_audit_logs ? [] : auditEvents,
      authorizedStructureIds,
      isTeamScoped,
      effectivePermissions: Array.from(perms),
    };
  }

  async updateSettings(
    actorUserId: string,
    payload: Partial<BonusSettingsRecord>
  ): Promise<BonusSettingsRecord> {
    return this.db.transact((draft) => {
      ensureBonusCollections(draft);
      const { actor, org, perms } = this.resolveActorAndOrg(draft, actorUserId);
      this.assertPermission(
        perms,
        'bonus:manage_settings',
        'You do not have permission to update Bonus Management settings.'
      );
      if (payload.requireHrReview === true) {
        this.assertBonusFeature(
          draft,
          org,
          actor,
          'enterprise_approval_workflows',
          'api_guard',
          'Multi-stage HR approval workflows require FOCUS Enterprise.'
        );
      }

      const current = getOrCreateOrgSettings(draft, org.id);
      const nextStrategy =
        payload.defaultStrategy && VALID_STRATEGIES.has(payload.defaultStrategy)
          ? payload.defaultStrategy
          : current.defaultStrategy;

      const weights = payload.combinationWeights ?? current.combinationWeights;
      const gPct = Math.max(0, Math.min(100, Number(weights.goalAchievementPct ?? 50)));
      const iPct = Math.max(0, Math.min(100, Number(weights.individualImprovementPct ?? 25)));
      const bPct = Math.max(0, Math.min(100, Number(weights.businessResultsPct ?? 25)));
      if (Math.round(gPct + iPct + bPct) !== 100) {
        throw new ApiHttpError(
          400,
          'INVALID_STRATEGY_WEIGHTS',
          'Configured combination weights must sum to exactly 100%.'
        );
      }

      const sigThreshold = Number(
        payload.significantChangeThresholdPct ?? current.significantChangeThresholdPct
      );
      if (!Number.isFinite(sigThreshold) || sigThreshold < 0 || sigThreshold > 100) {
        throw new ApiHttpError(400, 'INVALID_THRESHOLD', 'Significant change threshold must be between 0 and 100.');
      }

      const maxCap = Number(payload.maxAchievementCapPct ?? current.maxAchievementCapPct);
      if (!Number.isFinite(maxCap) || maxCap < 100 || maxCap > 300) {
        throw new ApiHttpError(400, 'INVALID_CAP', 'Maximum achievement cap must be between 100% and 300%.');
      }

      const retentionDays = Math.round(Number(payload.retentionDays ?? current.retentionDays));
      if (!Number.isFinite(retentionDays) || retentionDays < 30 || retentionDays > 3650) {
        throw new ApiHttpError(400, 'INVALID_RETENTION', 'Retention policy must be between 30 and 3650 days.');
      }

      // Validate HR reviewer IDs belong strictly to the same org
      const hrIds = Array.isArray(payload.hrReviewerUserIds)
        ? payload.hrReviewerUserIds.filter((uid) =>
            draft.users.some((u) => u.id === uid && u.organizationId === org.id && u.status === 'active')
          )
        : current.hrReviewerUserIds;

      const next: BonusSettingsRecord = {
        organizationId: org.id,
        defaultStrategy: nextStrategy,
        combinationWeights: {
          goalAchievementPct: gPct,
          individualImprovementPct: iPct,
          businessResultsPct: bPct,
        },
        requireManagerReview:
          typeof payload.requireManagerReview === 'boolean'
            ? payload.requireManagerReview
            : current.requireManagerReview,
        requireHrReview:
          typeof payload.requireHrReview === 'boolean'
            ? payload.requireHrReview
            : current.requireHrReview,
        hrReviewerUserIds: hrIds,
        requireFinalOwnerApproval: true, // Always enforce explicit final approval for financial bonuses
        significantChangeThresholdPct: sigThreshold,
        maxAchievementCapPct: maxCap,
        requireQualitativeReviewer:
          typeof payload.requireQualitativeReviewer === 'boolean'
            ? payload.requireQualitativeReviewer
            : current.requireQualitativeReviewer,
        allowFocusSessionsAsCriterion:
          typeof payload.allowFocusSessionsAsCriterion === 'boolean'
            ? payload.allowFocusSessionsAsCriterion
            : current.allowFocusSessionsAsCriterion,
        retentionDays,
        payrollIntegration: {
          configured: Boolean(
            payload.payrollIntegration?.configured ?? current.payrollIntegration.configured
          ),
          providerName:
            payload.payrollIntegration?.providerName !== undefined
              ? String(payload.payrollIntegration.providerName).trim().slice(0, 80) || undefined
              : current.payrollIntegration.providerName,
          webhookEndpointConfigured: Boolean(
            payload.payrollIntegration?.webhookEndpointConfigured ??
              current.payrollIntegration.webhookEndpointConfigured
          ),
          exportFormatDefault:
            payload.payrollIntegration?.exportFormatDefault === 'json' ? 'json' : 'csv',
          lastExportedAt: current.payrollIntegration.lastExportedAt,
          notes:
            payload.payrollIntegration?.notes !== undefined
              ? String(payload.payrollIntegration.notes).trim().slice(0, 300) || undefined
              : current.payrollIntegration.notes,
        },
        updatedById: actor.id,
        updatedByName: actor.displayName,
        updatedAt: new Date().toISOString(),
      };

      const idx = draft.bonusSettings!.findIndex((s) => s.organizationId === org.id);
      if (idx >= 0) {
        draft.bonusSettings![idx] = next;
      } else {
        draft.bonusSettings!.push(next);
      }

      appendBonusAudit(draft, actor, {
        action: 'settings_updated',
        entityType: 'settings',
        entityId: org.id,
        summary: `Updated bonus policy settings (strategy: ${next.defaultStrategy}, HR review: ${next.requireHrReview}).`,
        beforeState: {
          defaultStrategy: current.defaultStrategy,
          requireHrReview: current.requireHrReview,
          maxAchievementCapPct: current.maxAchievementCapPct,
        },
        afterState: {
          defaultStrategy: next.defaultStrategy,
          requireHrReview: next.requireHrReview,
          maxAchievementCapPct: next.maxAchievementCapPct,
        },
      });

      return next;
    });
  }

  // ==================== BUDGET MANAGEMENT ====================

  async upsertBudget(
    actorUserId: string,
    payload: {
      periodMonth?: string;
      monthlyLimit: number;
      quarterlyLimit?: number;
      annualLimit?: number;
      pools?: {
        cash?: number;
        giftCards?: number;
        physicalRewards?: number;
        focusCoins?: number;
      };
      employeeMinReward?: number;
      employeeMaxReward?: number;
      employeeMaxFocusCoins?: number;
      rolloverPolicy?: BonusRolloverPolicy;
      rolloverCapAmount?: number;
      warningThresholdPct?: number;
      criticalThresholdPct?: number;
      notes?: string;
    }
  ): Promise<BonusBudgetUtilizationSnapshot> {
    return this.db.transact((draft) => {
      ensureBonusCollections(draft);
      const { actor, org, perms } = this.resolveActorAndOrg(draft, actorUserId);
      this.assertPermission(
        perms,
        'bonus:manage_budgets',
        'You do not have permission to create or update bonus budgets.'
      );
      this.assertBonusFeature(
        draft,
        org,
        actor,
        'monthly_coin_budgets',
        'api_guard',
        'Monthly bonus & coin budgets require FOCUS Growth or FOCUS Enterprise.'
      );

      const periodMonth = normalizePeriodMonth(payload.periodMonth);
      const monthlyLimit = roundMoney(Number(payload.monthlyLimit));
      const quarterlyLimit = roundMoney(Number(payload.quarterlyLimit ?? 0));
      const annualLimit = roundMoney(Number(payload.annualLimit ?? 0));
      const cashPool = roundMoney(Number(payload.pools?.cash ?? monthlyLimit));
      const giftCardsPool = roundMoney(Number(payload.pools?.giftCards ?? 0));
      const physicalPool = roundMoney(Number(payload.pools?.physicalRewards ?? 0));
      const focusCoinsPool = Math.round(Number(payload.pools?.focusCoins ?? 0));
      const employeeMinReward = roundMoney(Number(payload.employeeMinReward ?? 0));
      const employeeMaxReward = roundMoney(Number(payload.employeeMaxReward ?? monthlyLimit));
      const employeeMaxFocusCoins = Math.round(Number(payload.employeeMaxFocusCoins ?? focusCoinsPool));
      const rolloverPolicy: BonusRolloverPolicy =
        payload.rolloverPolicy && VALID_ROLLOVER_POLICIES.has(payload.rolloverPolicy)
          ? payload.rolloverPolicy
          : 'none';
      const rolloverCapAmount = roundMoney(Number(payload.rolloverCapAmount ?? 0));
      const warningThresholdPct = Math.round(Number(payload.warningThresholdPct ?? 80));
      const criticalThresholdPct = Math.round(Number(payload.criticalThresholdPct ?? 95));

      const numericChecks = [
        monthlyLimit,
        quarterlyLimit,
        annualLimit,
        cashPool,
        giftCardsPool,
        physicalPool,
        focusCoinsPool,
        employeeMinReward,
        employeeMaxReward,
        employeeMaxFocusCoins,
        rolloverCapAmount,
      ];
      if (numericChecks.some((v) => !Number.isFinite(v) || v < 0)) {
        throw new ApiHttpError(400, 'INVALID_MONETARY_VALUE', 'All budget amounts must be valid non-negative numbers.');
      }
      if (employeeMaxReward > 0 && employeeMinReward > employeeMaxReward) {
        throw new ApiHttpError(
          400,
          'INVALID_EMPLOYEE_LIMITS',
          'Minimum employee reward cannot exceed maximum employee reward.'
        );
      }
      if (warningThresholdPct < 1 || criticalThresholdPct > 100 || warningThresholdPct >= criticalThresholdPct) {
        throw new ApiHttpError(
          400,
          'INVALID_THRESHOLDS',
          'Warning threshold must be lower than critical threshold (1-100%).'
        );
      }
      if (quarterlyLimit > 0 && monthlyLimit > quarterlyLimit) {
        throw new ApiHttpError(
          400,
          'INVALID_QUARTERLY_LIMIT',
          'Monthly budget limit cannot exceed the configured quarterly limit.'
        );
      }
      if (annualLimit > 0 && (monthlyLimit > annualLimit || (quarterlyLimit > 0 && quarterlyLimit > annualLimit))) {
        throw new ApiHttpError(
          400,
          'INVALID_ANNUAL_LIMIT',
          'Monthly and quarterly limits cannot exceed the configured annual limit.'
        );
      }

      // Calculate rollover from previous month if configured
      let rolledOverFromPrevious = 0;
      if (rolloverPolicy !== 'none') {
        const prevMonth = getPreviousPeriodMonth(periodMonth);
        const prevBudget = draft.bonusBudgets!.find(
          (b) => b.organizationId === org.id && b.periodMonth === prevMonth
        );
        if (prevBudget) {
          const prevSnap = this.computeBudgetUtilizationSnapshot(draft, prevBudget);
          rolledOverFromPrevious =
            rolloverPolicy === 'carry_unused_capped'
              ? roundMoney(Math.min(prevSnap.remainingMonetary, rolloverCapAmount))
              : prevSnap.remainingMonetary;
        }
      }

      const effectiveMonthlyCap = roundMoney(monthlyLimit + rolledOverFromPrevious);
      const monetaryPoolsTotal = roundMoney(cashPool + giftCardsPool + physicalPool);
      if (monetaryPoolsTotal > effectiveMonthlyCap) {
        throw new ApiHttpError(
          400,
          'POOLS_EXCEED_MONTHLY_LIMIT',
          `Combined monetary pools (${monetaryPoolsTotal} ${org.currency}) exceed the monthly budget limit (${effectiveMonthlyCap} ${org.currency}).`
        );
      }

      const existingIdx = draft.bonusBudgets!.findIndex(
        (b) => b.organizationId === org.id && b.periodMonth === periodMonth
      );
      const existing = existingIdx >= 0 ? draft.bonusBudgets![existingIdx] : null;

      // Ensure reducing budget does not drop below already approved/distributed commitments
      if (existing) {
        const currentSnap = this.computeBudgetUtilizationSnapshot(draft, existing);
        const alreadyCommitted = roundMoney(
          currentSnap.approvedMonetary + currentSnap.distributedMonetary
        );
        if (effectiveMonthlyCap < alreadyCommitted) {
          throw new ApiHttpError(
            409,
            'BUDGET_BELOW_COMMITTED',
            `Cannot reduce monthly budget below already approved and distributed commitments (${alreadyCommitted} ${existing.currency}).`
          );
        }
      }

      const nowIso = new Date().toISOString();
      const record: BonusBudgetRecord = {
        id: existing?.id ?? generateId('bbud'),
        organizationId: org.id,
        periodMonth,
        fiscalQuarter: getFiscalQuarter(periodMonth),
        fiscalYear: getFiscalYear(periodMonth),
        currency: org.currency,
        monthlyLimit,
        quarterlyLimit,
        annualLimit,
        pools: {
          cash: cashPool,
          giftCards: giftCardsPool,
          physicalRewards: physicalPool,
          focusCoins: focusCoinsPool,
        },
        employeeMinReward,
        employeeMaxReward,
        employeeMaxFocusCoins,
        rolloverPolicy,
        rolloverCapAmount,
        rolledOverFromPrevious,
        warningThresholdPct,
        criticalThresholdPct,
        status: existing?.status ?? 'active',
        notes: payload.notes ? String(payload.notes).trim().slice(0, 400) : existing?.notes,
        createdById: existing?.createdById ?? actor.id,
        createdByName: existing?.createdByName ?? actor.displayName,
        createdAt: existing?.createdAt ?? nowIso,
        updatedAt: nowIso,
      };

      if (existingIdx >= 0) {
        draft.bonusBudgets![existingIdx] = record;
      } else {
        draft.bonusBudgets!.push(record);
      }

      appendBonusAudit(draft, actor, {
        action: existing ? 'budget_updated' : 'budget_created',
        entityType: 'budget',
        entityId: record.id,
        summary: `${existing ? 'Updated' : 'Created'} ${periodMonth} bonus budget: ${monthlyLimit} ${record.currency} (+ ${focusCoinsPool} FocusCoins pool).`,
        beforeState: existing
          ? { monthlyLimit: existing.monthlyLimit, focusCoins: existing.pools.focusCoins }
          : undefined,
        afterState: { monthlyLimit: record.monthlyLimit, focusCoins: record.pools.focusCoins },
      });

      return this.computeBudgetUtilizationSnapshot(draft, record);
    });
  }

  async upsertBudgetAllocation(
    actorUserId: string,
    budgetId: string,
    payload: {
      structureId: string;
      cashAllocated: number;
      giftCardsAllocated?: number;
      physicalRewardsAllocated?: number;
      focusCoinsAllocated?: number;
      employeeMaxRewardOverride?: number | null;
    }
  ): Promise<BonusBudgetUtilizationSnapshot> {
    return this.db.transact((draft) => {
      ensureBonusCollections(draft);
      const { actor, org, perms } = this.resolveActorAndOrg(draft, actorUserId);
      this.assertPermission(
        perms,
        'bonus:manage_budgets',
        'You do not have permission to allocate department or team budgets.'
      );
      this.assertBonusFeature(
        draft,
        org,
        actor,
        'enterprise_department_budgets',
        'api_guard',
        'Per-department budget allocations require FOCUS Enterprise.'
      );

      const budget = draft.bonusBudgets!.find(
        (b) => b.id === budgetId && b.organizationId === org.id
      );
      if (!budget) {
        throw new ApiHttpError(404, 'BUDGET_NOT_FOUND', 'Bonus budget not found.');
      }
      const structure = draft.structures.find(
        (s) => s.id === payload.structureId && s.organizationId === org.id
      );
      if (!structure) {
        throw new ApiHttpError(404, 'STRUCTURE_NOT_FOUND', 'Department or team not found.');
      }

      const cashAllocated = roundMoney(Number(payload.cashAllocated ?? 0));
      const giftCardsAllocated = roundMoney(Number(payload.giftCardsAllocated ?? 0));
      const physicalRewardsAllocated = roundMoney(Number(payload.physicalRewardsAllocated ?? 0));
      const focusCoinsAllocated = Math.round(Number(payload.focusCoinsAllocated ?? 0));
      const employeeMaxRewardOverride =
        payload.employeeMaxRewardOverride === null || payload.employeeMaxRewardOverride === undefined
          ? undefined
          : roundMoney(Number(payload.employeeMaxRewardOverride));

      if (
        [cashAllocated, giftCardsAllocated, physicalRewardsAllocated, focusCoinsAllocated].some(
          (n) => !Number.isFinite(n) || n < 0
        ) ||
        (employeeMaxRewardOverride !== undefined &&
          (!Number.isFinite(employeeMaxRewardOverride) || employeeMaxRewardOverride < 0))
      ) {
        throw new ApiHttpError(400, 'INVALID_ALLOCATION', 'Allocation values must be non-negative.');
      }

      // Check sum across all structures in this budget does not exceed parent budget pools
      const otherAllocations = draft.bonusBudgetAllocations!.filter(
        (a) =>
          a.organizationId === org.id &&
          a.budgetId === budget.id &&
          a.structureId !== structure.id
      );
      const totalCash = roundMoney(
        otherAllocations.reduce((s, a) => s + a.cashAllocated, 0) + cashAllocated
      );
      const totalGift = roundMoney(
        otherAllocations.reduce((s, a) => s + a.giftCardsAllocated, 0) + giftCardsAllocated
      );
      const totalPhys = roundMoney(
        otherAllocations.reduce((s, a) => s + a.physicalRewardsAllocated, 0) +
          physicalRewardsAllocated
      );
      const totalCoins =
        otherAllocations.reduce((s, a) => s + a.focusCoinsAllocated, 0) + focusCoinsAllocated;

      if (totalCash > budget.pools.cash) {
        throw new ApiHttpError(
          409,
          'ALLOCATION_EXCEEDS_CASH_POOL',
          `Department cash allocations (${totalCash} ${budget.currency}) exceed cash pool (${budget.pools.cash} ${budget.currency}).`
        );
      }
      if (totalGift > budget.pools.giftCards) {
        throw new ApiHttpError(
          409,
          'ALLOCATION_EXCEEDS_GIFT_POOL',
          `Department gift card allocations (${totalGift} ${budget.currency}) exceed gift card pool (${budget.pools.giftCards} ${budget.currency}).`
        );
      }
      if (totalPhys > budget.pools.physicalRewards) {
        throw new ApiHttpError(
          409,
          'ALLOCATION_EXCEEDS_PHYSICAL_POOL',
          `Department physical reward allocations (${totalPhys} ${budget.currency}) exceed physical reward pool (${budget.pools.physicalRewards} ${budget.currency}).`
        );
      }
      if (totalCoins > budget.pools.focusCoins) {
        throw new ApiHttpError(
          409,
          'ALLOCATION_EXCEEDS_COINS_POOL',
          `Department FocusCoins allocations (${totalCoins}) exceed FocusCoins pool (${budget.pools.focusCoins}).`
        );
      }

      const existingIdx = draft.bonusBudgetAllocations!.findIndex(
        (a) =>
          a.organizationId === org.id &&
          a.budgetId === budget.id &&
          a.structureId === structure.id
      );
      const existing = existingIdx >= 0 ? draft.bonusBudgetAllocations![existingIdx] : null;
      const nowIso = new Date().toISOString();

      const record: BonusBudgetAllocationRecord = {
        id: existing?.id ?? generateId('balloc'),
        organizationId: org.id,
        budgetId: budget.id,
        periodMonth: budget.periodMonth,
        structureId: structure.id,
        structureName: structure.name,
        structureType: structure.structureType,
        cashAllocated,
        giftCardsAllocated,
        physicalRewardsAllocated,
        focusCoinsAllocated,
        employeeMaxRewardOverride,
        updatedById: actor.id,
        updatedByName: actor.displayName,
        updatedAt: nowIso,
      };

      if (existingIdx >= 0) {
        draft.bonusBudgetAllocations![existingIdx] = record;
      } else {
        draft.bonusBudgetAllocations!.push(record);
      }

      appendBonusAudit(draft, actor, {
        action: 'budget_allocation_saved',
        entityType: 'budget_allocation',
        entityId: record.id,
        summary: `Allocated ${roundMoney(cashAllocated + giftCardsAllocated + physicalRewardsAllocated)} ${budget.currency} and ${focusCoinsAllocated} FocusCoins to ${structure.name} (${budget.periodMonth}).`,
        afterState: {
          structureId: structure.id,
          cashAllocated,
          giftCardsAllocated,
          physicalRewardsAllocated,
          focusCoinsAllocated,
        },
      });

      return this.computeBudgetUtilizationSnapshot(draft, budget);
    });
  }

  // ==================== GOAL MANAGEMENT & VERIFICATION ====================

  async createGoal(
    actorUserId: string,
    payload: {
      name: string;
      description?: string;
      category: BonusGoalCategory;
      mode: BonusGoalMode;
      scope: BonusGoalScope;
      assignedUserId?: string;
      assignedStructureId?: string;
      roleBaselineGroup?: string;
      measurementType: BonusGoalMeasurementType;
      unitLabel?: string;
      targetValue: number;
      baselineValue?: number;
      measurementPeriod?: string;
      deadline: string;
      weight: number;
      maxAchievementPct?: number;
      dataSource: BonusGoalDataSource;
      qualitativeAssessmentMethod?: string;
      qualitativeReviewerId?: string;
      status?: BonusGoalStatus;
      managerNotes?: string;
    }
  ): Promise<PerformanceGoalRecord> {
    return this.db.transact((draft) => {
      ensureBonusCollections(draft);
      const { actor, org, perms, authorizedStructureIds, isTeamScoped } =
        this.resolveActorAndOrg(draft, actorUserId);
      this.assertPermission(
        perms,
        'bonus:manage_goals',
        'You do not have permission to create performance goals.'
      );

      const settings = getOrCreateOrgSettings(draft, org.id);
      const name = String(payload.name ?? '').trim();
      if (name.length < 2 || name.length > 160) {
        throw new ApiHttpError(400, 'INVALID_GOAL_NAME', 'Goal name must be between 2 and 160 characters.');
      }
      if (!VALID_GOAL_CATEGORIES.has(payload.category)) {
        throw new ApiHttpError(400, 'INVALID_GOAL_CATEGORY', 'Unsupported goal category.');
      }
      if (!VALID_GOAL_MODES.has(payload.mode)) {
        throw new ApiHttpError(400, 'INVALID_GOAL_MODE', 'Goal mode must be quantitative or qualitative.');
      }
      if (!VALID_GOAL_SCOPES.has(payload.scope)) {
        throw new ApiHttpError(400, 'INVALID_GOAL_SCOPE', 'Unsupported goal scope.');
      }
      if (!VALID_MEASUREMENT_TYPES.has(payload.measurementType)) {
        throw new ApiHttpError(400, 'INVALID_MEASUREMENT_TYPE', 'Unsupported measurement type.');
      }
      if (!VALID_DATA_SOURCES.has(payload.dataSource)) {
        throw new ApiHttpError(400, 'INVALID_DATA_SOURCE', 'Unsupported data source.');
      }
      if (
        (payload.category === 'verified_focus_sessions' || payload.dataSource === 'focus_sessions') &&
        !settings.allowFocusSessionsAsCriterion
      ) {
        throw new ApiHttpError(
          400,
          'FOCUS_CRITERION_DISABLED',
          'Verified focus sessions are currently disabled as a bonus criterion in Bonus Settings.'
        );
      }

      const targetValue = Number(payload.targetValue);
      const weight = Number(payload.weight);
      if (!Number.isFinite(targetValue) || targetValue <= 0) {
        throw new ApiHttpError(400, 'INVALID_TARGET_VALUE', 'Target value must be greater than zero.');
      }
      if (!Number.isFinite(weight) || weight <= 0 || weight > 100) {
        throw new ApiHttpError(400, 'INVALID_WEIGHT', 'Goal weight must be between 1 and 100.');
      }

      let assignedUser: UserAccountRecord | undefined;
      let assignedStructure: StructureUnitRecord | undefined;

      if (payload.scope === 'individual') {
        if (!payload.assignedUserId) {
          throw new ApiHttpError(400, 'ASSIGNEE_REQUIRED', 'Individual goals must be assigned to an employee.');
        }
        assignedUser = this.assertEmployeeInScope(
          draft,
          actor,
          authorizedStructureIds,
          isTeamScoped,
          payload.assignedUserId
        );
        if (assignedUser.structureId) {
          assignedStructure = draft.structures.find(
            (s) => s.id === assignedUser!.structureId && s.organizationId === org.id
          );
        }
      } else if (payload.scope === 'team' || payload.scope === 'department') {
        if (!payload.assignedStructureId) {
          throw new ApiHttpError(
            400,
            'STRUCTURE_REQUIRED',
            'Team and department goals must be assigned to a team or department.'
          );
        }
        assignedStructure = draft.structures.find(
          (s) => s.id === payload.assignedStructureId && s.organizationId === org.id
        );
        if (!assignedStructure) {
          throw new ApiHttpError(404, 'STRUCTURE_NOT_FOUND', 'Assigned team or department not found.');
        }
        if (isTeamScoped && !authorizedStructureIds.includes(assignedStructure.id)) {
          throw new ApiHttpError(
            403,
            'TEAM_SCOPE_DENIED',
            'You cannot create goals for teams outside your authorized scope.'
          );
        }
      } else if (payload.scope === 'organization' && isTeamScoped) {
        throw new ApiHttpError(
          403,
          'ORG_GOAL_ADMIN_ONLY',
          'Only organization-wide admins or owners can create organization-wide goals.'
        );
      }

      let qualitativeReviewer: UserAccountRecord | undefined;
      if (payload.mode === 'qualitative') {
        const method = String(payload.qualitativeAssessmentMethod ?? '').trim();
        if (method.length < 4) {
          throw new ApiHttpError(
            400,
            'QUALITATIVE_METHOD_REQUIRED',
            'Qualitative goals require an explicit assessment method / rubric.'
          );
        }
        if (settings.requireQualitativeReviewer) {
          if (!payload.qualitativeReviewerId) {
            throw new ApiHttpError(
              400,
              'QUALITATIVE_REVIEWER_REQUIRED',
              'Qualitative goals require an explicitly assigned authorized reviewer.'
            );
          }
          qualitativeReviewer = draft.users.find(
            (u) =>
              u.id === payload.qualitativeReviewerId &&
              u.organizationId === org.id &&
              u.status === 'active'
          );
          if (!qualitativeReviewer) {
            throw new ApiHttpError(
              404,
              'REVIEWER_NOT_FOUND',
              'Assigned qualitative reviewer was not found in this organization.'
            );
          }
        }
      }

      const measurementPeriod = normalizePeriodMonth(payload.measurementPeriod);
      const deadline = String(payload.deadline ?? `${measurementPeriod}-28`).trim();
      const nowIso = new Date().toISOString();

      const goal: PerformanceGoalRecord = {
        id: generateId('bgoal'),
        organizationId: org.id,
        name,
        description: String(payload.description ?? '').trim().slice(0, 800),
        category: payload.category,
        mode: payload.mode,
        scope: payload.scope,
        assignedUserId: assignedUser?.id,
        assignedUserName: assignedUser?.displayName,
        assignedStructureId: assignedStructure?.id,
        assignedStructureName: assignedStructure?.name,
        roleBaselineGroup: payload.roleBaselineGroup?.trim() || undefined,
        measurementType: payload.measurementType,
        unitLabel: payload.unitLabel?.trim() || undefined,
        targetValue,
        currentValue: 0,
        baselineValue:
          payload.baselineValue !== undefined && Number.isFinite(Number(payload.baselineValue))
            ? Number(payload.baselineValue)
            : undefined,
        measurementPeriod,
        deadline,
        weight,
        maxAchievementPct:
          payload.maxAchievementPct !== undefined && Number.isFinite(Number(payload.maxAchievementPct))
            ? Math.max(100, Math.min(300, Number(payload.maxAchievementPct)))
            : undefined,
        dataSource: payload.mode === 'qualitative' ? 'qualitative_review' : payload.dataSource,
        qualitativeAssessmentMethod: payload.qualitativeAssessmentMethod?.trim() || undefined,
        qualitativeReviewerId: qualitativeReviewer?.id,
        qualitativeReviewerName: qualitativeReviewer?.displayName,
        verificationStatus: 'unverified',
        status: payload.status && VALID_GOAL_STATUSES.has(payload.status) ? payload.status : 'active',
        managerNotes: payload.managerNotes?.trim().slice(0, 800) || undefined,
        version: 1,
        createdById: actor.id,
        createdByName: actor.displayName,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      draft.bonusGoals!.push(goal);

      appendBonusAudit(draft, actor, {
        action: 'goal_created',
        entityType: 'goal',
        entityId: goal.id,
        summary: `Created ${goal.mode} ${goal.scope} goal "${goal.name}" (target ${goal.targetValue}, weight ${goal.weight}%, period ${goal.measurementPeriod}).`,
        afterState: {
          name: goal.name,
          category: goal.category,
          targetValue: goal.targetValue,
          weight: goal.weight,
          period: goal.measurementPeriod,
        },
      });

      return goal;
    });
  }

  async updateGoal(
    actorUserId: string,
    goalId: string,
    payload: {
      name?: string;
      description?: string;
      targetValue?: number;
      weight?: number;
      deadline?: string;
      status?: BonusGoalStatus;
      excusedReason?: string;
      managerNotes?: string;
      qualitativeAssessmentMethod?: string;
      qualitativeReviewerId?: string;
      changeReason: string;
    }
  ): Promise<{ goal: PerformanceGoalRecord; revision: GoalRevisionRecord }> {
    return this.db.transact((draft) => {
      ensureBonusCollections(draft);
      const { actor, org, perms, authorizedStructureIds, isTeamScoped } =
        this.resolveActorAndOrg(draft, actorUserId);
      this.assertPermission(
        perms,
        'bonus:manage_goals',
        'You do not have permission to modify performance goals.'
      );

      const goal = draft.bonusGoals!.find((g) => g.id === goalId && g.organizationId === org.id);
      if (!goal) {
        throw new ApiHttpError(404, 'GOAL_NOT_FOUND', 'Performance goal not found.');
      }
      if (isTeamScoped) {
        const inScope =
          (goal.assignedStructureId && authorizedStructureIds.includes(goal.assignedStructureId)) ||
          (goal.assignedUserId &&
            draft.users.some(
              (u) =>
                u.id === goal.assignedUserId &&
                u.structureId &&
                authorizedStructureIds.includes(u.structureId)
            ));
        if (!inScope) {
          throw new ApiHttpError(403, 'TEAM_SCOPE_DENIED', 'Goal is outside your authorized scope.');
        }
      }

      const changeReason = String(payload.changeReason ?? '').trim();
      if (changeReason.length < 4) {
        throw new ApiHttpError(
          400,
          'CHANGE_REASON_REQUIRED',
          'An audit explanation is required when editing a goal definition, weight, target, or status.'
        );
      }

      const previousSnapshot = {
        name: goal.name,
        targetValue: goal.targetValue,
        weight: goal.weight,
        deadline: goal.deadline,
        status: goal.status,
        excusedReason: goal.excusedReason ?? null,
        qualitativeAssessmentMethod: goal.qualitativeAssessmentMethod ?? null,
      };

      if (payload.name !== undefined) {
        const clean = String(payload.name).trim();
        if (clean.length < 2) throw new ApiHttpError(400, 'INVALID_GOAL_NAME', 'Goal name is too short.');
        goal.name = clean;
      }
      if (payload.description !== undefined) {
        goal.description = String(payload.description).trim().slice(0, 800);
      }
      if (payload.targetValue !== undefined) {
        const tv = Number(payload.targetValue);
        if (!Number.isFinite(tv) || tv <= 0) {
          throw new ApiHttpError(400, 'INVALID_TARGET_VALUE', 'Target value must be positive.');
        }
        goal.targetValue = tv;
      }
      if (payload.weight !== undefined) {
        const wt = Number(payload.weight);
        if (!Number.isFinite(wt) || wt <= 0 || wt > 100) {
          throw new ApiHttpError(400, 'INVALID_WEIGHT', 'Weight must be between 1 and 100.');
        }
        goal.weight = wt;
      }
      if (payload.deadline !== undefined) {
        goal.deadline = String(payload.deadline).trim();
      }
      if (payload.status !== undefined) {
        if (!VALID_GOAL_STATUSES.has(payload.status)) {
          throw new ApiHttpError(400, 'INVALID_STATUS', 'Unsupported goal status.');
        }
        goal.status = payload.status;
      }
      if (payload.excusedReason !== undefined) {
        goal.excusedReason = String(payload.excusedReason).trim().slice(0, 300) || undefined;
      }
      if (payload.managerNotes !== undefined) {
        goal.managerNotes = String(payload.managerNotes).trim().slice(0, 800) || undefined;
      }
      if (payload.qualitativeAssessmentMethod !== undefined) {
        goal.qualitativeAssessmentMethod = String(payload.qualitativeAssessmentMethod).trim() || undefined;
      }
      if (payload.qualitativeReviewerId !== undefined) {
        const rev = draft.users.find(
          (u) => u.id === payload.qualitativeReviewerId && u.organizationId === org.id
        );
        if (!rev) {
          throw new ApiHttpError(404, 'REVIEWER_NOT_FOUND', 'Qualitative reviewer not found.');
        }
        goal.qualitativeReviewerId = rev.id;
        goal.qualitativeReviewerName = rev.displayName;
      }

      goal.version += 1;
      goal.updatedAt = new Date().toISOString();

      const newSnapshot = {
        name: goal.name,
        targetValue: goal.targetValue,
        weight: goal.weight,
        deadline: goal.deadline,
        status: goal.status,
        excusedReason: goal.excusedReason ?? null,
        qualitativeAssessmentMethod: goal.qualitativeAssessmentMethod ?? null,
      };

      const revision: GoalRevisionRecord = {
        id: generateId('grev'),
        organizationId: org.id,
        goalId: goal.id,
        version: goal.version,
        changedById: actor.id,
        changedByName: actor.displayName,
        reason: changeReason,
        previousSnapshot,
        newSnapshot,
        createdAt: goal.updatedAt,
      };
      draft.bonusGoalRevisions!.unshift(revision);

      appendBonusAudit(draft, actor, {
        action: 'goal_updated',
        entityType: 'goal',
        entityId: goal.id,
        summary: `Updated goal "${goal.name}" (v${goal.version}): ${changeReason}`,
        beforeState: previousSnapshot,
        afterState: newSnapshot,
      });

      return { goal, revision };
    });
  }

  async recordMeasurement(
    actorUserId: string,
    goalId: string,
    payload: {
      employeeUserId?: string;
      measuredValue?: number;
      evidenceSummary?: string;
      rubricAssessment?: string;
      syncFromFocusSessions?: boolean;
    }
  ): Promise<GoalMeasurementRecord> {
    return this.db.transact((draft) => {
      ensureBonusCollections(draft);
      const { actor, org, perms, authorizedStructureIds, isTeamScoped } =
        this.resolveActorAndOrg(draft, actorUserId);
      this.assertPermission(
        perms,
        'bonus:manage_goals',
        'You do not have permission to record goal measurements.'
      );

      const goal = draft.bonusGoals!.find((g) => g.id === goalId && g.organizationId === org.id);
      if (!goal) {
        throw new ApiHttpError(404, 'GOAL_NOT_FOUND', 'Performance goal not found.');
      }

      let targetUserId = payload.employeeUserId || goal.assignedUserId;
      if (targetUserId) {
        this.assertEmployeeInScope(draft, actor, authorizedStructureIds, isTeamScoped, targetUserId);
      } else if (
        isTeamScoped &&
        goal.assignedStructureId &&
        !authorizedStructureIds.includes(goal.assignedStructureId)
      ) {
        throw new ApiHttpError(403, 'TEAM_SCOPE_DENIED', 'Goal is outside your authorized scope.');
      }

      let measuredValue = Number(payload.measuredValue);
      let evidenceSummary = String(payload.evidenceSummary ?? '').trim();
      let dataSource = goal.dataSource;

      if (payload.syncFromFocusSessions || goal.dataSource === 'focus_sessions') {
        const settings = getOrCreateOrgSettings(draft, org.id);
        if (!settings.allowFocusSessionsAsCriterion) {
          throw new ApiHttpError(
            400,
            'FOCUS_CRITERION_DISABLED',
            'Focus sessions are disabled as a bonus measurement criterion.'
          );
        }
        // Compute verified focus minutes strictly from real completed & validated focusSessions
        const matchingSessions = draft.focusSessions.filter((s) => {
          if (s.organizationId !== org.id || s.status !== 'completed' || !s.validatedAt) {
            return false;
          }
          if (!s.startedAt.startsWith(goal.measurementPeriod)) return false;
          if (targetUserId) return s.userId === targetUserId;
          if (goal.assignedStructureId) {
            const member = draft.users.find((u) => u.id === s.userId);
            return member?.structureId === goal.assignedStructureId;
          }
          return true;
        });
        measuredValue = Math.round(
          matchingSessions.reduce((sum, s) => sum + s.elapsedFocusedSeconds, 0) / 60
        );
        dataSource = 'focus_sessions';
        evidenceSummary =
          evidenceSummary ||
          `Synced ${measuredValue} verified focus minutes from ${matchingSessions.length} validated FOCUS sessions in ${goal.measurementPeriod}.`;
      } else {
        if (!Number.isFinite(measuredValue) || measuredValue < 0) {
          throw new ApiHttpError(
            400,
            'INVALID_MEASUREMENT',
            'Measured value must be a valid non-negative number.'
          );
        }
        if (evidenceSummary.length < 3) {
          throw new ApiHttpError(
            400,
            'EVIDENCE_REQUIRED',
            'Provide a concise evidence summary or data reference for this measurement.'
          );
        }
      }

      const isObjective = goal.mode === 'quantitative';
      if (!isObjective && (!payload.rubricAssessment || payload.rubricAssessment.trim().length < 4)) {
        throw new ApiHttpError(
          400,
          'RUBRIC_REQUIRED',
          'Qualitative measurements require a structured assessment explanation matching the configured method.'
        );
      }

      const nowIso = new Date().toISOString();
      const measurement: GoalMeasurementRecord = {
        id: generateId('gmeas'),
        organizationId: org.id,
        goalId: goal.id,
        employeeUserId: targetUserId,
        periodMonth: goal.measurementPeriod,
        measuredValue: roundMoney(measuredValue),
        unitLabel: goal.unitLabel,
        dataSource,
        isObjective,
        evidenceSummary: evidenceSummary.slice(0, 600),
        rubricAssessment: payload.rubricAssessment?.trim().slice(0, 800) || undefined,
        submittedById: actor.id,
        submittedByName: actor.displayName,
        submittedAt: nowIso,
        // Never auto-verify qualitative ratings; require explicit verification step
        verificationStatus: 'pending',
      };

      draft.bonusGoalMeasurements!.unshift(measurement);
      goal.verificationStatus = 'pending_verification';
      goal.updatedAt = nowIso;

      appendBonusAudit(draft, actor, {
        action: 'measurement_recorded',
        entityType: 'measurement',
        entityId: measurement.id,
        summary: `Recorded ${measurement.measuredValue} for goal "${goal.name}" (${measurement.dataSource}, awaiting verification).`,
        afterState: {
          goalId: goal.id,
          measuredValue: measurement.measuredValue,
          isObjective: measurement.isObjective,
          verificationStatus: measurement.verificationStatus,
        },
      });

      return measurement;
    });
  }

  async verifyMeasurement(
    actorUserId: string,
    measurementId: string,
    payload: {
      decision: 'verified' | 'rejected' | 'needs_revision';
      verificationNote?: string;
    }
  ): Promise<GoalMeasurementRecord> {
    return this.db.transact((draft) => {
      ensureBonusCollections(draft);
      const { actor, org, perms, authorizedStructureIds, isTeamScoped } =
        this.resolveActorAndOrg(draft, actorUserId);
      this.assertPermission(
        perms,
        'bonus:verify_goals',
        'You do not have permission to verify goal measurements.'
      );

      const measurement = draft.bonusGoalMeasurements!.find(
        (m) => m.id === measurementId && m.organizationId === org.id
      );
      if (!measurement) {
        throw new ApiHttpError(404, 'MEASUREMENT_NOT_FOUND', 'Goal measurement not found.');
      }
      const goal = draft.bonusGoals!.find(
        (g) => g.id === measurement.goalId && g.organizationId === org.id
      );
      if (!goal) {
        throw new ApiHttpError(404, 'GOAL_NOT_FOUND', 'Linked goal not found.');
      }

      if (measurement.employeeUserId) {
        this.assertEmployeeInScope(
          draft,
          actor,
          authorizedStructureIds,
          isTeamScoped,
          measurement.employeeUserId
        );
      }

      // Qualitative goals require the designated authorized reviewer or an Organization Admin / Owner
      if (goal.mode === 'qualitative' && goal.qualitativeReviewerId) {
        const isDesignated = actor.id === goal.qualitativeReviewerId;
        const isAdminOverride = isFullOrgLeader(actor);
        if (!isDesignated && !isAdminOverride) {
          throw new ApiHttpError(
            403,
            'QUALITATIVE_REVIEWER_MISMATCH',
            `This qualitative goal must be verified by its designated reviewer (${goal.qualitativeReviewerName ?? 'authorized reviewer'}) or an Organization Admin.`
          );
        }
      }

      const validDecisions = new Set(['verified', 'rejected', 'needs_revision']);
      if (!validDecisions.has(payload.decision)) {
        throw new ApiHttpError(400, 'INVALID_VERIFICATION_DECISION', 'Invalid verification decision.');
      }
      const note = String(payload.verificationNote ?? '').trim();
      if (payload.decision !== 'verified' && note.length < 3) {
        throw new ApiHttpError(
          400,
          'VERIFICATION_NOTE_REQUIRED',
          'Provide a verification note when rejecting or requesting revision.'
        );
      }

      const prevStatus = measurement.verificationStatus;
      const nowIso = new Date().toISOString();
      measurement.verificationStatus = payload.decision;
      measurement.verifiedById = actor.id;
      measurement.verifiedByName = actor.displayName;
      measurement.verifiedAt = nowIso;
      measurement.verificationNote = note || undefined;

      goal.verificationStatus = payload.decision;
      if (payload.decision === 'verified') {
        goal.currentValue = measurement.measuredValue;
        if (measurement.measuredValue >= goal.targetValue && goal.status === 'active') {
          goal.status = 'completed';
        }
      }
      goal.updatedAt = nowIso;

      appendBonusAudit(draft, actor, {
        action: `measurement_${payload.decision}`,
        entityType: 'measurement',
        entityId: measurement.id,
        summary: `Marked measurement for "${goal.name}" as ${payload.decision} (${measurement.measuredValue}).`,
        beforeState: { verificationStatus: prevStatus },
        afterState: { verificationStatus: payload.decision, measuredValue: measurement.measuredValue },
      });

      return measurement;
    });
  }

  // ==================== SMART RECOMMENDATION ENGINE ====================

  async generateRecommendations(
    actorUserId: string,
    payload: {
      periodMonth?: string;
      cycleName?: string;
      strategy?: BonusAllocationStrategy;
      defaultRewardType?: BonusRewardType;
      rewardStoreItemId?: string;
      structureId?: string;
    }
  ): Promise<{
    cycle: BonusCycleRecord;
    recommendations: BonusRecommendationRecord[];
    skippedEmployees: Array<{ userId: string; displayName: string; reason: string }>;
  }> {
    return this.db.transact((draft) => {
      ensureBonusCollections(draft);
      const { actor, org, perms, authorizedStructureIds, isTeamScoped } =
        this.resolveActorAndOrg(draft, actorUserId);
      this.assertPermission(
        perms,
        'bonus:generate_recommendations',
        'You do not have permission to generate bonus recommendations.'
      );

      const settings = getOrCreateOrgSettings(draft, org.id);
      if (settings.requireHrReview) {
        this.assertBonusFeature(
          draft,
          org,
          actor,
          'enterprise_approval_workflows',
          'api_guard',
          'Multi-stage HR bonus approval workflows require FOCUS Enterprise.'
        );
      }
      const periodMonth = normalizePeriodMonth(payload.periodMonth);
      const strategy: BonusAllocationStrategy =
        payload.strategy && VALID_STRATEGIES.has(payload.strategy)
          ? payload.strategy
          : settings.defaultStrategy;
      const defaultRewardType: BonusRewardType =
        payload.defaultRewardType && VALID_REWARD_TYPES.has(payload.defaultRewardType)
          ? payload.defaultRewardType
          : 'cash';

      const budget = draft.bonusBudgets!.find(
        (b) => b.organizationId === org.id && b.periodMonth === periodMonth
      );
      if (!budget) {
        throw new ApiHttpError(
          400,
          'BUDGET_REQUIRED',
          `No bonus budget is configured for ${periodMonth}. Create a monthly budget first.`
        );
      }

      const budgetSnap = this.computeBudgetUtilizationSnapshot(draft, budget);

      // Optional catalog item for gift_card or physical_reward
      let selectedStoreItem = payload.rewardStoreItemId
        ? draft.storeItems.find(
            (i) =>
              i.id === payload.rewardStoreItemId &&
              i.organizationId === org.id &&
              i.active &&
              !i.archived
          )
        : undefined;

      if ((defaultRewardType === 'gift_card' || defaultRewardType === 'physical_reward') && !selectedStoreItem) {
        selectedStoreItem = draft.storeItems.find(
          (i) => i.organizationId === org.id && i.active && !i.archived && i.stock > 0
        );
        if (!selectedStoreItem) {
          throw new ApiHttpError(
            400,
            'REWARD_ITEM_REQUIRED',
            'Select an active in-stock item from the Rewards Catalog for gift card or physical reward recommendations.'
          );
        }
      }

      const filterStructureId = payload.structureId?.trim() || undefined;
      if (filterStructureId && isTeamScoped && !authorizedStructureIds.includes(filterStructureId)) {
        throw new ApiHttpError(403, 'TEAM_SCOPE_DENIED', 'Department/team is outside your scope.');
      }

      const candidateEmployees = draft.users.filter((u) => {
        if (u.organizationId !== org.id || u.status !== 'active') return false;
        if (u.role === 'work:customer' || u.role === 'platform:platform_admin') return false;
        if (filterStructureId && u.structureId !== filterStructureId) return false;
        if (isTeamScoped) {
          return Boolean(u.structureId && authorizedStructureIds.includes(u.structureId));
        }
        return true;
      });

      const cohortPerf = this.calculateCohortPerformance(
        draft,
        org,
        settings,
        candidateEmployees,
        periodMonth
      );

      // Compute org-wide business results multiplier from organization/department goals
      const businessGoals = draft.bonusGoals!.filter(
        (g) =>
          g.organizationId === org.id &&
          g.measurementPeriod === periodMonth &&
          (g.scope === 'organization' || g.scope === 'department') &&
          g.verificationStatus === 'verified' &&
          g.targetValue > 0
      );
      const businessResultsPct =
        businessGoals.length > 0
          ? roundPct(
              businessGoals.reduce(
                (s, g) => s + Math.min(settings.maxAchievementCapPct, (g.currentValue / g.targetValue) * 100),
                0
              ) / businessGoals.length
            )
          : 100;

      const nowIso = new Date().toISOString();
      const cycle: BonusCycleRecord = {
        id: generateId('bcyc'),
        organizationId: org.id,
        periodMonth,
        name:
          payload.cycleName?.trim() ||
          `${periodMonth} ${strategy.replace(/_/g, ' ')} Bonus Cycle`,
        budgetId: budget.id,
        currency: budget.currency,
        strategy,
        status: 'in_review',
        createdById: actor.id,
        createdByName: actor.displayName,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      draft.bonusCycles!.unshift(cycle);

      const skippedEmployees: Array<{ userId: string; displayName: string; reason: string }> = [];
      const eligibleEntries: Array<{
        perf: EmployeePerformanceSummary;
        strategyScore: number;
      }> = [];

      for (const perf of cohortPerf) {
        if (!perf.eligibleForRecommendation || perf.weightedCompletionPct === null) {
          skippedEmployees.push({
            userId: perf.userId,
            displayName: perf.displayName,
            reason:
              perf.totalGoalsAssigned === 0
                ? 'No goals assigned for this period.'
                : 'No verified goal measurements available yet (unverified/missing data excluded).',
          });
          continue;
        }

        let strategyScore = perf.weightedCompletionPct;
        if (strategy === 'individual_improvement') {
          const deltaBoost = perf.improvementDeltaPct !== null ? Math.max(0, perf.improvementDeltaPct) : 0;
          strategyScore = roundPct(perf.weightedCompletionPct * 0.65 + (100 + deltaBoost) * 0.35);
        } else if (strategy === 'business_results') {
          strategyScore = roundPct(perf.weightedCompletionPct * 0.45 + businessResultsPct * 0.55);
        } else if (strategy === 'configured_combination') {
          const w = settings.combinationWeights;
          const impScore =
            perf.improvementDeltaPct !== null
              ? Math.max(0, Math.min(settings.maxAchievementCapPct, 100 + perf.improvementDeltaPct))
              : perf.weightedCompletionPct;
          strategyScore = roundPct(
            (perf.weightedCompletionPct * w.goalAchievementPct +
              impScore * w.individualImprovementPct +
              businessResultsPct * w.businessResultsPct) /
              100
          );
        }

        eligibleEntries.push({ perf, strategyScore });
      }

      // Determine available pool capacity
      const poolCapacityMonetary =
        defaultRewardType === 'cash'
          ? Math.min(budgetSnap.remainingMonetary, budgetSnap.poolsUsage.cash.remaining)
          : defaultRewardType === 'gift_card'
          ? Math.min(budgetSnap.remainingMonetary, budgetSnap.poolsUsage.giftCards.remaining)
          : defaultRewardType === 'physical_reward'
          ? Math.min(budgetSnap.remainingMonetary, budgetSnap.poolsUsage.physicalRewards.remaining)
          : 0;
      const poolCapacityCoins =
        defaultRewardType === 'focus_coins' ? budgetSnap.remainingFocusCoins : 0;

      const totalScoreWeight = eligibleEntries.reduce((s, e) => s + Math.max(1, e.strategyScore), 0);
      const createdRecs: BonusRecommendationRecord[] = [];
      let remainingMonetaryInRun = poolCapacityMonetary;
      let remainingCoinsInRun = poolCapacityCoins;
      let remainingStockInRun = selectedStoreItem ? selectedStoreItem.stock : 0;

      const initialStage: BonusRecommendationRecord['currentStage'] = settings.requireManagerReview
        ? 'manager'
        : settings.requireHrReview
        ? 'hr'
        : 'final';
      const initialStatus: BonusRecommendationRecord['status'] =
        initialStage === 'manager'
          ? 'manager_review'
          : initialStage === 'hr'
          ? 'hr_review'
          : 'final_approval';

      for (const { perf, strategyScore } of eligibleEntries) {
        const deptAlloc = budgetSnap.allocations.find((a) => a.structureId === perf.structureId);
        const empMaxMonetary =
          deptAlloc?.employeeMaxRewardOverride ??
          (budget.employeeMaxReward > 0 ? budget.employeeMaxReward : poolCapacityMonetary);
        const empMinMonetary = budget.employeeMinReward;

        const warnings = [...perf.warnings];
        let recAmount = 0;
        let recCoins = 0;
        let rewardQuantity: number | undefined;

        if (defaultRewardType === 'focus_coins') {
          const share =
            totalScoreWeight > 0 ? (Math.max(1, strategyScore) / totalScoreWeight) * poolCapacityCoins : 0;
          const cap = budget.employeeMaxFocusCoins > 0 ? budget.employeeMaxFocusCoins : poolCapacityCoins;
          recCoins = Math.max(0, Math.min(Math.round(share), cap, remainingCoinsInRun));
          remainingCoinsInRun = Math.max(0, remainingCoinsInRun - recCoins);
          if (recCoins === 0) {
            warnings.push('FocusCoins budget pool has no remaining allocation for this period.');
          }
        } else if (defaultRewardType === 'gift_card' || defaultRewardType === 'physical_reward') {
          const unitCost = roundMoney(selectedStoreItem?.recordedCostUsd ?? Math.min(empMaxMonetary, 100));
          if (remainingStockInRun <= 0) {
            warnings.push(`Catalog item "${selectedStoreItem?.title}" has insufficient stock.`);
            recAmount = 0;
            rewardQuantity = 1;
          } else {
            rewardQuantity = 1;
            const capped = Math.min(unitCost, empMaxMonetary, remainingMonetaryInRun);
            recAmount = roundMoney(Math.max(0, capped));
            remainingMonetaryInRun = roundMoney(Math.max(0, remainingMonetaryInRun - recAmount));
            remainingStockInRun -= 1;
          }
        } else {
          // Cash recommendation proportional to verified strategyScore within budget & employee caps
          const share =
            totalScoreWeight > 0
              ? (Math.max(1, strategyScore) / totalScoreWeight) * poolCapacityMonetary
              : 0;
          let proposed = roundMoney(share);
          if (empMaxMonetary > 0 && proposed > empMaxMonetary) {
            proposed = empMaxMonetary;
            warnings.push(`Clamped to individual employee cap (${empMaxMonetary} ${budget.currency}).`);
          }
          if (deptAlloc && proposed > deptAlloc.remainingMonetary) {
            proposed = deptAlloc.remainingMonetary;
            warnings.push(`Clamped to remaining department allocation (${deptAlloc.remainingMonetary} ${budget.currency}).`);
          }
          if (proposed > remainingMonetaryInRun) {
            proposed = remainingMonetaryInRun;
            warnings.push('Clamped to remaining monthly budget pool.');
          }
          if (empMinMonetary > 0 && proposed > 0 && proposed < empMinMonetary) {
            if (empMinMonetary <= remainingMonetaryInRun && empMinMonetary <= empMaxMonetary) {
              proposed = empMinMonetary;
            } else {
              warnings.push(`Calculated amount is below minimum reward policy (${empMinMonetary} ${budget.currency}).`);
            }
          }
          recAmount = roundMoney(Math.max(0, proposed));
          remainingMonetaryInRun = roundMoney(Math.max(0, remainingMonetaryInRun - recAmount));
        }

        const verifiedSources = Array.from(
          new Set(
            perf.goalsBreakdown
              .filter((g) => g.includedInScore)
              .map((g) => g.dataSource)
          )
        );

        const fairnessChecks: BonusFairnessCheck[] = [
          {
            code: 'VERIFIED_GOALS_ONLY',
            passed: perf.verifiedGoalsCount > 0,
            message: 'Calculated exclusively from verified goal measurements; unverified items excluded.',
          },
          {
            code: 'NO_PROTECTED_ATTRIBUTES',
            passed: true,
            message: 'Scoring uses zero protected personal characteristics or unrelated personal attributes.',
          },
          {
            code: 'ROLE_NORMALIZED',
            passed: true,
            message: `Normalized within peer role cohort (index: ${perf.roleNormalizedIndex ?? 100}%).`,
          },
          {
            code: 'WITHIN_POLICY_CAPS',
            passed:
              defaultRewardType === 'focus_coins'
                ? budget.employeeMaxFocusCoins === 0 || recCoins <= budget.employeeMaxFocusCoins
                : empMaxMonetary === 0 || recAmount <= empMaxMonetary,
            message: 'Proposed allocation complies with configured employee and budget caps.',
          },
        ];

        const explanation =
          defaultRewardType === 'focus_coins'
            ? `Advisory recommendation of ${recCoins} FocusCoins based on ${perf.weightedCompletionPct}% verified weighted goal completion (${perf.verifiedGoalsCount}/${perf.totalGoalsAssigned} verified goals) using "${strategy.replace(/_/g, ' ')}" strategy. Requires explicit approval.`
            : `Advisory recommendation of ${recAmount} ${budget.currency} (${defaultRewardType.replace('_', ' ')}) based on ${perf.weightedCompletionPct}% verified weighted goal completion (${perf.verifiedGoalsCount}/${perf.totalGoalsAssigned} verified goals, strategy score ${strategyScore}%) using "${strategy.replace(/_/g, ' ')}" strategy. Requires explicit approval.`;

        const rec: BonusRecommendationRecord = {
          id: generateId('brec'),
          organizationId: org.id,
          cycleId: cycle.id,
          budgetId: budget.id,
          periodMonth,
          employeeUserId: perf.userId,
          employeeName: perf.displayName,
          employeeRole: perf.role,
          structureId: perf.structureId,
          structureName: perf.structureName,
          strategyUsed: strategy,
          performanceSnapshot: {
            weightedCompletionPct: perf.weightedCompletionPct,
            roleNormalizedIndex: perf.roleNormalizedIndex,
            dataCoveragePct: perf.dataCoveragePct,
            verifiedGoalsCount: perf.verifiedGoalsCount,
            totalGoalsCount: perf.totalGoalsAssigned,
            improvementDeltaPct: perf.improvementDeltaPct,
            goalSummaries: perf.goalsBreakdown.map((g) => ({
              goalId: g.goalId,
              goalName: g.goalName,
              category: g.category,
              weight: g.weight,
              completionPct: g.cappedCompletionPct,
              dataSource: g.dataSource,
              verificationStatus: g.verificationStatus,
              includedInScore: g.includedInScore,
            })),
          },
          verifiedDataSources: verifiedSources,
          rewardType: defaultRewardType,
          currency: budget.currency,
          recommendedAmount: recAmount,
          proposedAmount: recAmount,
          recommendedCoins: recCoins,
          proposedCoins: recCoins,
          rewardStoreItemId:
            defaultRewardType === 'gift_card' || defaultRewardType === 'physical_reward'
              ? selectedStoreItem?.id
              : undefined,
          rewardStoreItemTitle:
            defaultRewardType === 'gift_card' || defaultRewardType === 'physical_reward'
              ? selectedStoreItem?.title
              : undefined,
          rewardQuantity,
          explanation,
          warnings,
          fairnessChecks,
          status: initialStatus,
          currentStage: initialStage,
          requiresHrReview: settings.requireHrReview,
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        draft.bonusRecommendations!.unshift(rec);
        createdRecs.push(rec);
      }

      appendBonusAudit(draft, actor, {
        action: 'recommendations_generated',
        entityType: 'cycle',
        entityId: cycle.id,
        summary: `Generated ${createdRecs.length} advisory bonus recommendations for ${periodMonth} (${strategy}, ${skippedEmployees.length} skipped due to missing/unverified goals).`,
        afterState: {
          cycleId: cycle.id,
          strategy,
          generatedCount: createdRecs.length,
          skippedCount: skippedEmployees.length,
        },
      });

      return { cycle, recommendations: createdRecs, skippedEmployees };
    });
  }

  // ==================== MULTI-STAGE APPROVAL WORKFLOW ====================

  private validateBudgetFitForRecommendation(
    draft: FocusDatabaseSchema,
    rec: BonusRecommendationRecord,
    nextRewardType: BonusRewardType,
    nextAmount: number,
    nextCoins: number
  ): void {
    const budget = draft.bonusBudgets!.find(
      (b) => b.id === rec.budgetId && b.organizationId === rec.organizationId
    );
    if (!budget) {
      throw new ApiHttpError(404, 'BUDGET_NOT_FOUND', 'Associated bonus budget no longer exists.');
    }

    // Temporarily evaluate delta relative to current recommendation's already-counted amount
    const snap = this.computeBudgetUtilizationSnapshot(draft, budget);
    const currentlyCounted = isReservedStatus(rec.status) || rec.status === 'approved';
    const currentMoney = currentlyCounted ? getRecommendationMoney(rec) : 0;
    const currentCoins = currentlyCounted ? getRecommendationCoins(rec) : 0;
    const targetMoney = nextRewardType === 'focus_coins' ? 0 : roundMoney(nextAmount);
    const targetCoins = nextRewardType === 'focus_coins' ? Math.round(nextCoins) : 0;

    const deltaMoney = roundMoney(targetMoney - currentMoney);
    const deltaCoins = targetCoins - currentCoins;

    if (nextRewardType === 'focus_coins') {
      if (budget.employeeMaxFocusCoins > 0 && targetCoins > budget.employeeMaxFocusCoins) {
        throw new ApiHttpError(
          409,
          'EMPLOYEE_COIN_CAP_EXCEEDED',
          `Proposed FocusCoins (${targetCoins}) exceed per-employee limit (${budget.employeeMaxFocusCoins}).`
        );
      }
      if (deltaCoins > snap.remainingFocusCoins) {
        throw new ApiHttpError(
          409,
          'FOCUS_COINS_BUDGET_EXCEEDED',
          `Proposed FocusCoins exceed remaining FocusCoins budget (${snap.remainingFocusCoins} remaining).`
        );
      }
      return;
    }

    // Monetary validation
    const deptAlloc = snap.allocations.find((a) => a.structureId === rec.structureId);
    const empMax = deptAlloc?.employeeMaxRewardOverride ?? budget.employeeMaxReward;
    if (empMax > 0 && targetMoney > empMax) {
      throw new ApiHttpError(
        409,
        'EMPLOYEE_REWARD_CAP_EXCEEDED',
        `Proposed reward (${targetMoney} ${budget.currency}) exceeds per-employee maximum (${empMax} ${budget.currency}).`
      );
    }
    if (deltaMoney > snap.remainingMonetary) {
      throw new ApiHttpError(
        409,
        'MONTHLY_BUDGET_EXCEEDED',
        `Proposed reward exceeds remaining monthly budget (${snap.remainingMonetary} ${budget.currency} available).`
      );
    }

    const poolRem =
      nextRewardType === 'cash'
        ? snap.poolsUsage.cash.remaining
        : nextRewardType === 'gift_card'
        ? snap.poolsUsage.giftCards.remaining
        : snap.poolsUsage.physicalRewards.remaining;
    const samePoolDelta =
      rec.rewardType === nextRewardType && currentlyCounted ? deltaMoney : targetMoney;
    if (samePoolDelta > poolRem) {
      throw new ApiHttpError(
        409,
        'REWARD_POOL_EXCEEDED',
        `Proposed amount exceeds remaining ${nextRewardType.replace('_', ' ')} pool (${poolRem} ${budget.currency} available).`
      );
    }

    if (deptAlloc && deltaMoney > deptAlloc.remainingMonetary) {
      throw new ApiHttpError(
        409,
        'DEPARTMENT_BUDGET_EXCEEDED',
        `Proposed reward exceeds remaining budget for ${deptAlloc.structureName} (${deptAlloc.remainingMonetary} ${budget.currency} available).`
      );
    }

    if (budget.quarterlyLimit > 0 && roundMoney(snap.quarterlyUsedMonetary + deltaMoney) > budget.quarterlyLimit) {
      throw new ApiHttpError(
        409,
        'QUARTERLY_BUDGET_EXCEEDED',
        `Approval would exceed the quarterly budget cap (${budget.quarterlyLimit} ${budget.currency}).`
      );
    }
    if (budget.annualLimit > 0 && roundMoney(snap.annualUsedMonetary + deltaMoney) > budget.annualLimit) {
      throw new ApiHttpError(
        409,
        'ANNUAL_BUDGET_EXCEEDED',
        `Approval would exceed the annual budget cap (${budget.annualLimit} ${budget.currency}).`
      );
    }
  }

  async reviewRecommendation(
    actorUserId: string,
    recommendationId: string,
    payload: {
      action: BonusApprovalAction;
      comment?: string;
      modifiedAmount?: number;
      modifiedCoins?: number;
      modifiedRewardType?: BonusRewardType;
      modifiedStoreItemId?: string;
      internalManagerNotes?: string;
      idempotencyKey?: string;
    }
  ): Promise<{
    recommendation: BonusRecommendationRecord;
    approvalStep: BonusApprovalStepRecord;
  }> {
    return this.db.transact((draft) => {
      ensureBonusCollections(draft);
      const { actor, org, perms, authorizedStructureIds, isTeamScoped } =
        this.resolveActorAndOrg(draft, actorUserId);

      const rec = draft.bonusRecommendations!.find(
        (r) => r.id === recommendationId && r.organizationId === org.id
      );
      if (!rec) {
        throw new ApiHttpError(404, 'RECOMMENDATION_NOT_FOUND', 'Bonus recommendation not found.');
      }

      // Idempotency guard for duplicate approval submissions
      const idempKey = payload.idempotencyKey?.trim();
      if (idempKey) {
        const dup = draft.bonusApprovals!.find(
          (a) => a.organizationId === org.id && a.idempotencyKey === idempKey
        );
        if (dup) {
          return { recommendation: rec, approvalStep: dup };
        }
      }

      if (rec.status === 'issued' || rec.status === 'completed') {
        throw new ApiHttpError(
          409,
          'RECOMMENDATION_ALREADY_DISTRIBUTED',
          'Cannot modify or re-approve a recommendation that has already been distributed.'
        );
      }
      if (rec.status === 'rejected' && payload.action !== 'return_for_revision') {
        throw new ApiHttpError(
          409,
          'RECOMMENDATION_REJECTED',
          'This recommendation has already been rejected.'
        );
      }
      if (rec.status === 'approved' && payload.action === 'approve') {
        throw new ApiHttpError(
          409,
          'DUPLICATE_APPROVAL',
          'This recommendation has already received final approval.'
        );
      }

      // Team scope check for team-scoped reviewers
      if (isTeamScoped) {
        if (!rec.structureId || !authorizedStructureIds.includes(rec.structureId)) {
          throw new ApiHttpError(
            403,
            'TEAM_SCOPE_DENIED',
            'You can only review recommendations within your authorized teams or departments.'
          );
        }
      }

      // Prevent self-approval of one's own bonus for separation of duties
      if (rec.employeeUserId === actor.id && payload.action === 'approve' && actor.role !== 'work:owner') {
        throw new ApiHttpError(
          403,
          'SELF_APPROVAL_BLOCKED',
          'You cannot approve your own bonus recommendation.'
        );
      }

      const settings = getOrCreateOrgSettings(draft, org.id);
      const comment = String(payload.comment ?? '').trim();

      // Stage-level authorization check
      if (rec.currentStage === 'manager') {
        if (!perms.has('bonus:review_manager') && !perms.has('bonus:approve_final')) {
          throw new ApiHttpError(
            403,
            'MANAGER_REVIEW_REQUIRED',
            'Manager review permission is required at this stage.'
          );
        }
      } else if (rec.currentStage === 'hr') {
        if (payload.action === 'approve') {
          this.assertBonusFeature(
            draft,
            org,
            actor,
            'enterprise_approval_workflows',
            'api_guard',
            'HR-stage bonus approval workflows require FOCUS Enterprise.'
          );
        }
        const isDesignatedHr =
          settings.hrReviewerUserIds.length === 0 ||
          settings.hrReviewerUserIds.includes(actor.id) ||
          actor.role === 'work:owner';
        if (!perms.has('bonus:review_hr') && !perms.has('bonus:approve_final')) {
          throw new ApiHttpError(403, 'HR_REVIEW_REQUIRED', 'HR reviewer permission is required at this stage.');
        }
        if (!isDesignatedHr) {
          throw new ApiHttpError(
            403,
            'DESIGNATED_HR_REQUIRED',
            'Only designated HR reviewers or the Business Owner can complete the HR review stage.'
          );
        }
      } else if (rec.currentStage === 'final') {
        this.assertPermission(
          perms,
          'bonus:approve_final',
          'Final financial approval permission (Business Owner or authorized Admin) is required.'
        );
      } else if (rec.currentStage === 'approved' && payload.action !== 'return_for_revision') {
        throw new ApiHttpError(409, 'INVALID_STAGE', 'Recommendation is already approved.');
      }

      const prevAmount = rec.proposedAmount;
      const prevCoins = rec.proposedCoins;
      const prevRewardType = rec.rewardType;
      const nowIso = new Date().toISOString();

      let nextRewardType = rec.rewardType;
      let nextAmount = rec.proposedAmount;
      let nextCoins = rec.proposedCoins;

      if (payload.action === 'modify_amount') {
        if (payload.modifiedRewardType && VALID_REWARD_TYPES.has(payload.modifiedRewardType)) {
          nextRewardType = payload.modifiedRewardType;
        }
        if (nextRewardType === 'focus_coins') {
          const parsedCoins = Math.round(Number(payload.modifiedCoins ?? prevCoins));
          if (!Number.isFinite(parsedCoins) || parsedCoins < 0) {
            throw new ApiHttpError(400, 'INVALID_COINS', 'FocusCoins amount must be non-negative.');
          }
          nextCoins = parsedCoins;
          nextAmount = 0;
        } else {
          const parsedAmt = roundMoney(Number(payload.modifiedAmount ?? prevAmount));
          if (!Number.isFinite(parsedAmt) || parsedAmt < 0) {
            throw new ApiHttpError(400, 'INVALID_AMOUNT', 'Monetary amount must be non-negative.');
          }
          nextAmount = parsedAmt;
          nextCoins = 0;
        }

        if (nextRewardType === 'gift_card' || nextRewardType === 'physical_reward') {
          const targetItemId = payload.modifiedStoreItemId ?? rec.rewardStoreItemId;
          const item = draft.storeItems.find(
            (i) => i.id === targetItemId && i.organizationId === org.id && i.active && !i.archived
          );
          if (!item) {
            throw new ApiHttpError(400, 'STORE_ITEM_REQUIRED', 'Select a valid active catalog item.');
          }
          rec.rewardStoreItemId = item.id;
          rec.rewardStoreItemTitle = item.title;
          rec.rewardQuantity = rec.rewardQuantity ?? 1;
        }

        // Check significant change threshold -> mandatory explanation!
        const baselineVal =
          nextRewardType === 'focus_coins' ? Math.max(1, rec.recommendedCoins) : Math.max(1, rec.recommendedAmount);
        const nextVal = nextRewardType === 'focus_coins' ? nextCoins : nextAmount;
        const pctDelta = Math.abs(((nextVal - baselineVal) / baselineVal) * 100);
        if (pctDelta >= settings.significantChangeThresholdPct && comment.length < 5) {
          throw new ApiHttpError(
            400,
            'EXPLANATION_REQUIRED',
            `Changes of ${settings.significantChangeThresholdPct}% or more require a written justification.`
          );
        }

        this.validateBudgetFitForRecommendation(draft, rec, nextRewardType, nextAmount, nextCoins);
        rec.rewardType = nextRewardType;
        rec.proposedAmount = nextAmount;
        rec.proposedCoins = nextCoins;
        if (comment) {
          rec.significantModificationReason = comment;
        }
      } else if (payload.action === 'reject') {
        if (comment.length < 4) {
          throw new ApiHttpError(400, 'REJECTION_REASON_REQUIRED', 'Provide a reason when rejecting a recommendation.');
        }
        rec.status = 'rejected';
        rec.currentStage = 'closed';
      } else if (payload.action === 'return_for_revision') {
        if (comment.length < 4) {
          throw new ApiHttpError(400, 'REVISION_REASON_REQUIRED', 'Provide revision instructions when returning a recommendation.');
        }
        rec.status = 'returned_for_revision';
        rec.currentStage = settings.requireManagerReview ? 'manager' : 'final';
      } else if (payload.action === 'request_verification') {
        if (comment.length < 4) {
          throw new ApiHttpError(
            400,
            'VERIFICATION_REQUEST_REASON_REQUIRED',
            'Specify what additional verification is needed.'
          );
        }
        rec.status = 'verification_requested';
        rec.warnings = Array.from(new Set([...rec.warnings, `Verification requested: ${comment}`]));
      } else if (payload.action === 'approve') {
        // Re-validate budget constraints before advancing/approving
        this.validateBudgetFitForRecommendation(draft, rec, rec.rewardType, rec.proposedAmount, rec.proposedCoins);

        // Prevent same stage double-approval by same actor
        const alreadyApprovedStage = draft.bonusApprovals!.some(
          (a) =>
            a.recommendationId === rec.id &&
            a.stage === rec.currentStage &&
            a.action === 'approve' &&
            a.createdAt >= rec.updatedAt &&
            rec.status !== 'returned_for_revision'
        );
        if (alreadyApprovedStage) {
          throw new ApiHttpError(409, 'DUPLICATE_STAGE_APPROVAL', 'This approval stage was already completed.');
        }

        if (rec.currentStage === 'manager') {
          if (rec.requiresHrReview) {
            rec.currentStage = 'hr';
            rec.status = 'hr_review';
          } else {
            rec.currentStage = 'final';
            rec.status = 'final_approval';
          }
        } else if (rec.currentStage === 'hr') {
          rec.currentStage = 'final';
          rec.status = 'final_approval';
        } else if (rec.currentStage === 'final') {
          rec.currentStage = 'approved';
          rec.status = 'approved';
          rec.finalApprovedById = actor.id;
          rec.finalApprovedByName = actor.displayName;
          rec.finalApprovedAt = nowIso;
        }
      } else {
        throw new ApiHttpError(400, 'INVALID_ACTION', 'Unsupported approval workflow action.');
      }

      if (payload.internalManagerNotes !== undefined) {
        rec.internalManagerNotes = String(payload.internalManagerNotes).trim().slice(0, 800) || undefined;
      }
      rec.updatedAt = nowIso;

      // Update cycle status
      const cycle = draft.bonusCycles!.find((c) => c.id === rec.cycleId);
      if (cycle) {
        const cycleRecs = draft.bonusRecommendations!.filter((r) => r.cycleId === cycle.id);
        if (cycleRecs.every((r) => r.status === 'approved' || r.status === 'rejected' || r.status === 'issued' || r.status === 'completed')) {
          cycle.status = cycleRecs.some((r) => r.status === 'issued' || r.status === 'completed')
            ? 'partially_distributed'
            : 'approved';
        } else {
          cycle.status = 'in_review';
        }
        cycle.updatedAt = nowIso;
      }

      const stageForStep: BonusApprovalStepRecord['stage'] =
        payload.action === 'return_for_revision'
          ? 'revision'
          : payload.action === 'request_verification'
          ? 'verification'
          : rec.currentStage === 'approved'
          ? 'final'
          : rec.currentStage === 'closed'
          ? 'final'
          : rec.currentStage === 'hr' && payload.action === 'approve'
          ? 'manager'
          : rec.currentStage === 'final' && payload.action === 'approve'
          ? rec.requiresHrReview
            ? 'hr'
            : 'manager'
          : (rec.currentStage as 'manager' | 'hr' | 'final');

      const approvalStep: BonusApprovalStepRecord = {
        id: generateId('bapp'),
        organizationId: org.id,
        recommendationId: rec.id,
        cycleId: rec.cycleId,
        stage: stageForStep,
        action: payload.action,
        actorId: actor.id,
        actorName: actor.displayName,
        actorRole: actor.role,
        previousAmount: prevAmount,
        newAmount: rec.proposedAmount,
        previousCoins: prevCoins,
        newCoins: rec.proposedCoins,
        previousRewardType: prevRewardType,
        newRewardType: rec.rewardType,
        comment: comment || `Action '${payload.action}' recorded.`,
        idempotencyKey: idempKey,
        createdAt: nowIso,
      };
      draft.bonusApprovals!.unshift(approvalStep);

      appendBonusAudit(draft, actor, {
        action: `recommendation_${payload.action}`,
        entityType: 'approval',
        entityId: rec.id,
        summary: `${actor.displayName} executed "${payload.action}" on ${rec.employeeName}'s bonus recommendation (status: ${rec.status}).`,
        beforeState: { amount: prevAmount, coins: prevCoins, rewardType: prevRewardType },
        afterState: {
          amount: rec.proposedAmount,
          coins: rec.proposedCoins,
          rewardType: rec.rewardType,
          status: rec.status,
        },
      });

      return { recommendation: rec, approvalStep };
    });
  }

  // ==================== IDEMPOTENT REWARD DISTRIBUTION ====================

  async distributeRecommendation(
    actorUserId: string,
    recommendationId: string,
    payload?: { idempotencyKey?: string; rewardExpiresAt?: string; redemptionConditions?: string }
  ): Promise<BonusDistributionRecord> {
    return this.db.transact((draft) => {
      ensureBonusCollections(draft);
      const { actor, org, perms } = this.resolveActorAndOrg(draft, actorUserId);
      this.assertPermission(
        perms,
        'bonus:distribute',
        'You do not have permission to issue or distribute approved rewards.'
      );

      const rec = draft.bonusRecommendations!.find(
        (r) => r.id === recommendationId && r.organizationId === org.id
      );
      if (!rec) {
        throw new ApiHttpError(404, 'RECOMMENDATION_NOT_FOUND', 'Bonus recommendation not found.');
      }

      const requestedKey = payload?.idempotencyKey?.trim() || `dist:${rec.id}`;
      // Strict idempotency & duplicate issuance prevention
      const existingByKey = draft.bonusDistributions!.find(
        (d) => d.organizationId === org.id && d.idempotencyKey === requestedKey
      );
      if (existingByKey) {
        if (existingByKey.recommendationId === rec.id) {
          throw new ApiHttpError(
            409,
            'DUPLICATE_REWARD_ISSUANCE',
            'This approved bonus has already been distributed and cannot be issued twice.'
          );
        }
        throw new ApiHttpError(409, 'IDEMPOTENCY_KEY_CONFLICT', 'Idempotency key already used.');
      }

      const existingByRec = draft.bonusDistributions!.find(
        (d) => d.organizationId === org.id && d.recommendationId === rec.id
      );
      if (existingByRec || rec.distributionId || rec.status === 'issued' || rec.status === 'completed') {
        throw new ApiHttpError(
          409,
          'DUPLICATE_REWARD_ISSUANCE',
          'This approved bonus has already been distributed and cannot be issued twice.'
        );
      }

      if (rec.status !== 'approved') {
        throw new ApiHttpError(
          409,
          'APPROVAL_REQUIRED_BEFORE_DISTRIBUTION',
          'Rewards can only be distributed after explicit final approval.'
        );
      }

      const employee = draft.users.find(
        (u) => u.id === rec.employeeUserId && u.organizationId === org.id
      );
      if (!employee) {
        throw new ApiHttpError(404, 'EMPLOYEE_NOT_FOUND', 'Recipient employee not found.');
      }

      // Final budget check prior to distribution
      this.validateBudgetFitForRecommendation(draft, rec, rec.rewardType, rec.proposedAmount, rec.proposedCoins);

      const nowIso = new Date().toISOString();
      let payoutStatus: BonusPayoutStatus = 'issued';
      let redemptionId: string | undefined;
      let redemptionCode: string | undefined;
      let rewardExpiresAt = payload?.rewardExpiresAt?.trim() || undefined;
      let redemptionConditions = payload?.redemptionConditions?.trim() || undefined;
      let ledgerEntryId: string | undefined;

      if (rec.rewardType === 'focus_coins') {
        // Credit existing FocusCoins ledger — strictly separate from cash balances!
        const coinsToCredit = Math.max(0, Math.round(rec.proposedCoins));
        if (coinsToCredit <= 0) {
          throw new ApiHttpError(400, 'INVALID_COIN_AMOUNT', 'FocusCoins bonus amount must be positive.');
        }
        employee.coinsBalance += coinsToCredit;
        employee.lifetimeCoinsEarned += coinsToCredit;
        const ledgerEntry = {
          id: generateId('led'),
          organizationId: org.id,
          domain: org.domain,
          userId: employee.id,
          userName: employee.displayName,
          entryType: 'credit' as const,
          source: 'bonus_award' as const,
          amount: coinsToCredit,
          reason: `Approved goal-based FocusCoins bonus (${rec.periodMonth})`,
          actorId: actor.id,
          actorName: actor.displayName,
          createdAt: nowIso,
        };
        draft.ledger.unshift(ledgerEntry);
        ledgerEntryId = ledgerEntry.id;
        payoutStatus = 'credited';
      } else if (rec.rewardType === 'gift_card' || rec.rewardType === 'physical_reward') {
        const qty = Math.max(1, rec.rewardQuantity ?? 1);
        const item = draft.storeItems.find(
          (i) => i.id === rec.rewardStoreItemId && i.organizationId === org.id && i.active && !i.archived
        );
        if (!item) {
          throw new ApiHttpError(
            404,
            'STORE_ITEM_NOT_FOUND',
            'Linked Rewards Catalog item is missing or inactive.'
          );
        }
        if (item.stock < qty) {
          throw new ApiHttpError(
            409,
            'INSUFFICIENT_STOCK',
            `Insufficient inventory for "${item.title}" (${item.stock} available, ${qty} required).`
          );
        }
        item.stock -= qty;
        item.updatedAt = nowIso;
        item.updatedBy = actor.displayName;

        redemptionId = generateId('red');
        redemptionCode = `BNS-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
        rewardExpiresAt = rewardExpiresAt ?? item.expiresAt;
        redemptionConditions = redemptionConditions ?? item.redemptionTerms;

        draft.redemptions.unshift({
          id: redemptionId,
          organizationId: org.id,
          domain: org.domain,
          userId: employee.id,
          userName: employee.displayName,
          structureId: employee.structureId,
          structureName: rec.structureName,
          rewardId: item.id,
          rewardTitle: item.title,
          rewardImageUrl: item.imageUrl,
          category: item.category,
          benefitType: item.benefitType ?? 'employer_funded',
          requiresApproval: false,
          recordedCostUsd: rec.proposedAmount,
          coinCost: 0, // Bonus-awarded perk does not debit employee's FocusCoins balance
          status: rec.rewardType === 'gift_card' ? 'ready' : 'approved',
          redemptionCode,
          idempotencyKey: requestedKey,
          requestedAt: nowIso,
          resolvedAt: nowIso,
          resolvedBy: actor.displayName,
        });

        payoutStatus = rec.rewardType === 'gift_card' ? 'issued' : 'fulfillment_pending';
      } else {
        // Cash bonus: separate financial payout record (never touches FocusCoins ledger)
        if (rec.proposedAmount <= 0) {
          throw new ApiHttpError(400, 'INVALID_CASH_AMOUNT', 'Cash bonus amount must be positive.');
        }
        payoutStatus = 'issued';
      }

      const dist: BonusDistributionRecord = {
        id: generateId('bdist'),
        organizationId: org.id,
        recommendationId: rec.id,
        cycleId: rec.cycleId,
        budgetId: rec.budgetId,
        periodMonth: rec.periodMonth,
        employeeUserId: employee.id,
        employeeName: employee.displayName,
        structureId: rec.structureId,
        structureName: rec.structureName,
        rewardType: rec.rewardType,
        currency: rec.currency,
        monetaryAmount: rec.rewardType === 'focus_coins' ? 0 : roundMoney(rec.proposedAmount),
        focusCoinsAmount: rec.rewardType === 'focus_coins' ? Math.round(rec.proposedCoins) : 0,
        rewardStoreItemId: rec.rewardStoreItemId,
        rewardStoreItemTitle: rec.rewardStoreItemTitle,
        rewardQuantity: rec.rewardQuantity,
        redemptionId,
        redemptionCode,
        rewardExpiresAt,
        redemptionConditions,
        ledgerEntryId,
        payoutStatus,
        eligibilityExplanation: `Earned from ${rec.performanceSnapshot.weightedCompletionPct ?? 0}% verified goal achievement (${rec.performanceSnapshot.verifiedGoalsCount} verified goals) in ${rec.periodMonth}.`,
        idempotencyKey: requestedKey,
        issuedById: actor.id,
        issuedByName: actor.displayName,
        issuedAt: nowIso,
        updatedAt: nowIso,
      };

      draft.bonusDistributions!.unshift(dist);
      rec.distributionId = dist.id;
      rec.status = payoutStatus === 'credited' ? 'completed' : 'issued';
      rec.currentStage = 'closed';
      rec.updatedAt = nowIso;

      // Update cycle status
      const cycle = draft.bonusCycles!.find((c) => c.id === rec.cycleId);
      if (cycle) {
        const cycleRecs = draft.bonusRecommendations!.filter((r) => r.cycleId === cycle.id);
        const allClosed = cycleRecs.every(
          (r) => r.status === 'issued' || r.status === 'completed' || r.status === 'rejected'
        );
        cycle.status = allClosed ? 'completed' : 'partially_distributed';
        cycle.updatedAt = nowIso;
      }

      // Notify recipient employee
      draft.notifications.unshift({
        id: generateId('ntf'),
        userId: employee.id,
        organizationId: org.id,
        title:
          rec.rewardType === 'focus_coins'
            ? `Goal Bonus Awarded: +${dist.focusCoinsAmount} FocusCoins`
            : rec.rewardType === 'cash'
            ? `Approved Cash Bonus (${rec.periodMonth})`
            : `Approved Corporate Reward: ${dist.rewardStoreItemTitle ?? 'Bonus Reward'}`,
        message:
          rec.rewardType === 'focus_coins'
            ? `${dist.focusCoinsAmount} FocusCoins were credited to your balance for ${rec.periodMonth} goal achievement.`
            : rec.rewardType === 'cash'
            ? `Your goal-based bonus of ${dist.monetaryAmount} ${dist.currency} for ${rec.periodMonth} has been approved and queued for payroll.`
            : `Your approved reward (${dist.rewardStoreItemTitle}) is ready with code ${redemptionCode}.`,
        kind: 'reward',
        read: false,
        createdAt: nowIso,
      });

      appendBonusAudit(draft, actor, {
        action: 'reward_distributed',
        entityType: 'distribution',
        entityId: dist.id,
        summary: `Distributed ${rec.rewardType} bonus to ${employee.displayName} (${dist.rewardType === 'focus_coins' ? `${dist.focusCoinsAmount} FocusCoins` : `${dist.monetaryAmount} ${dist.currency}`}).`,
        afterState: {
          recommendationId: rec.id,
          rewardType: dist.rewardType,
          monetaryAmount: dist.monetaryAmount,
          focusCoinsAmount: dist.focusCoinsAmount,
          payoutStatus: dist.payoutStatus,
          idempotencyKey: dist.idempotencyKey,
        },
      });

      return dist;
    });
  }

  async updateDistributionStatus(
    actorUserId: string,
    distributionId: string,
    payload: {
      payoutStatus: BonusPayoutStatus;
      paymentReference?: string;
    }
  ): Promise<BonusDistributionRecord> {
    return this.db.transact((draft) => {
      ensureBonusCollections(draft);
      const { actor, org, perms } = this.resolveActorAndOrg(draft, actorUserId);
      this.assertPermission(
        perms,
        'bonus:distribute',
        'You do not have permission to update payout or fulfillment status.'
      );

      const dist = draft.bonusDistributions!.find(
        (d) => d.id === distributionId && d.organizationId === org.id
      );
      if (!dist) {
        throw new ApiHttpError(404, 'DISTRIBUTION_NOT_FOUND', 'Distribution record not found.');
      }

      const prevStatus = dist.payoutStatus;
      const nowIso = new Date().toISOString();
      dist.payoutStatus = payload.payoutStatus;
      if (payload.paymentReference !== undefined) {
        dist.paymentReference = String(payload.paymentReference).trim().slice(0, 120) || undefined;
      }
      if (payload.payoutStatus === 'paid') {
        dist.paidAt = nowIso;
      }
      if (payload.payoutStatus === 'payroll_exported') {
        dist.payrollExportedAt = nowIso;
      }
      dist.updatedAt = nowIso;

      // Sync linked redemption & recommendation completion
      if (dist.redemptionId && payload.payoutStatus === 'fulfilled') {
        const red = draft.redemptions.find(
          (r) => r.id === dist.redemptionId && r.organizationId === org.id
        );
        if (red) {
          red.status = 'fulfilled';
          red.resolvedAt = nowIso;
          red.resolvedBy = actor.displayName;
        }
      }
      if (payload.payoutStatus === 'paid' || payload.payoutStatus === 'fulfilled' || payload.payoutStatus === 'credited') {
        const rec = draft.bonusRecommendations!.find((r) => r.id === dist.recommendationId);
        if (rec) {
          rec.status = 'completed';
          rec.updatedAt = nowIso;
        }
      }

      appendBonusAudit(draft, actor, {
        action: 'distribution_status_updated',
        entityType: 'distribution',
        entityId: dist.id,
        summary: `Updated payout status for ${dist.employeeName} from ${prevStatus} to ${dist.payoutStatus}.`,
        beforeState: { payoutStatus: prevStatus },
        afterState: { payoutStatus: dist.payoutStatus, paymentReference: dist.paymentReference ?? null },
      });

      return dist;
    });
  }

  async exportPayroll(
    actorUserId: string,
    params: { periodMonth?: string; format?: 'csv' | 'json'; markExported?: boolean }
  ): Promise<{ filename: string; contentType: string; content: string; count: number; batchId: string }> {
    return this.db.transact((draft) => {
      ensureBonusCollections(draft);
      const { actor, org, perms } = this.resolveActorAndOrg(draft, actorUserId);
      this.assertPermission(
        perms,
        'bonus:distribute',
        'You do not have permission to export payroll files.'
      );
      this.assertBonusFeature(
        draft,
        org,
        actor,
        'csv_json_exports',
        'api_guard',
        'CSV and JSON payroll exports require FOCUS Growth or FOCUS Enterprise.'
      );

      const periodMonth = params.periodMonth ? normalizePeriodMonth(params.periodMonth) : undefined;
      const format = params.format === 'json' ? 'json' : 'csv';
      const cashDists = draft.bonusDistributions!.filter(
        (d) =>
          d.organizationId === org.id &&
          d.rewardType === 'cash' &&
          (!periodMonth || d.periodMonth === periodMonth)
      );

      const batchId = generateId('paybatch');
      const nowIso = new Date().toISOString();

      if (params.markExported !== false && cashDists.length > 0) {
        for (const d of cashDists) {
          if (d.payoutStatus === 'issued') {
            d.payoutStatus = 'payroll_exported';
            d.payrollExportBatchId = batchId;
            d.payrollExportedAt = nowIso;
            d.updatedAt = nowIso;
          }
        }
        const settings = getOrCreateOrgSettings(draft, org.id);
        settings.payrollIntegration.lastExportedAt = nowIso;
        const sIdx = draft.bonusSettings!.findIndex((s) => s.organizationId === org.id);
        if (sIdx >= 0) draft.bonusSettings![sIdx] = settings;
        else draft.bonusSettings!.push(settings);
      }

      const rows = cashDists.map((d) => {
        const emp = draft.users.find((u) => u.id === d.employeeUserId);
        return {
          batchId,
          distributionId: d.id,
          periodMonth: d.periodMonth,
          employeeId: d.employeeUserId,
          employeeName: d.employeeName,
          employeeEmail: emp?.email ?? '',
          department: d.structureName ?? '',
          amount: d.monetaryAmount,
          currency: d.currency,
          payoutStatus: d.payoutStatus,
          paymentReference: d.paymentReference ?? '',
          issuedAt: d.issuedAt,
        };
      });

      appendBonusAudit(draft, actor, {
        action: 'payroll_exported',
        entityType: 'payroll_export',
        entityId: batchId,
        summary: `Exported ${rows.length} approved cash bonus payroll entries (${format.toUpperCase()}) for ${periodMonth ?? 'all periods'}.`,
        afterState: { count: rows.length, format, periodMonth: periodMonth ?? 'all' },
      });

      const slug = org.name.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40) || 'org';
      if (format === 'json') {
        return {
          filename: `focus-payroll-${slug}-${periodMonth ?? 'all'}.json`,
          contentType: 'application/json; charset=utf-8',
          content: JSON.stringify({ batchId, organization: org.name, exportedAt: nowIso, rows }, null, 2),
          count: rows.length,
          batchId,
        };
      }

      const headers = [
        'Batch ID',
        'Distribution ID',
        'Period',
        'Employee ID',
        'Employee Name',
        'Email',
        'Department',
        'Cash Bonus Amount',
        'Currency',
        'Payout Status',
        'Payment Reference',
        'Issued At',
      ];
      const csvLines = [
        headers.map(sanitizeCsvCell).join(','),
        ...rows.map((r) =>
          [
            r.batchId,
            r.distributionId,
            r.periodMonth,
            r.employeeId,
            r.employeeName,
            r.employeeEmail,
            r.department,
            r.amount,
            r.currency,
            r.payoutStatus,
            r.paymentReference,
            r.issuedAt,
          ]
            .map(sanitizeCsvCell)
            .join(',')
        ),
      ];
      return {
        filename: `focus-payroll-${slug}-${periodMonth ?? 'all'}.csv`,
        contentType: 'text/csv; charset=utf-8',
        content: csvLines.join('\n'),
        count: rows.length,
        batchId,
      };
    });
  }

  // ==================== REPORTS & ANALYTICS ====================

  async getReports(
    actorUserId: string,
    filters?: {
      startMonth?: string;
      endMonth?: string;
      structureId?: string;
      rewardType?: BonusRewardType | 'all';
    }
  ): Promise<BonusReportsPayload> {
    const state = this.db.read();
    ensureBonusCollections(state);
    const { actor, org, perms, authorizedStructureIds, isTeamScoped } = this.resolveActorAndOrg(
      state,
      actorUserId
    );
    this.assertPermission(
      perms,
      'bonus:view_reports',
      'You do not have permission to view Bonus Management reports.'
    );
    if (org.domain === 'work') {
      const snap = evaluateOrganizationEntitlements(state, org);
      if (!snap.featureMap.full_analytics_center) {
        await this.db.transact((draft) => {
          const dOrg = draft.organizations.find((o) => o.id === org.id);
          const dActor = draft.users.find((u) => u.id === actor.id);
          if (dOrg && dActor) {
            this.assertBonusFeature(
              draft,
              dOrg,
              dActor,
              'full_analytics_center',
              'api_guard',
              'Bonus forecast and detailed reports require FOCUS Growth or FOCUS Enterprise.'
            );
          }
        });
      }
    }

    const startMonth = filters?.startMonth?.trim() || undefined;
    const endMonth = filters?.endMonth?.trim() || undefined;
    const structureId = filters?.structureId?.trim() || undefined;
    const rewardType = filters?.rewardType && filters.rewardType !== 'all' ? filters.rewardType : 'all';

    if (structureId && isTeamScoped && !authorizedStructureIds.includes(structureId)) {
      throw new ApiHttpError(403, 'TEAM_SCOPE_DENIED', 'Department/team is outside your scope.');
    }

    const inMonthRange = (pm: string) => {
      if (startMonth && pm < startMonth) return false;
      if (endMonth && pm > endMonth) return false;
      return true;
    };

    const inScopeStruct = (sid?: string) => {
      if (structureId && sid !== structureId) return false;
      if (isTeamScoped) return Boolean(sid && authorizedStructureIds.includes(sid));
      return true;
    };

    const budgets = state.bonusBudgets!
      .filter((b) => b.organizationId === org.id && inMonthRange(b.periodMonth))
      .sort((a, b) => a.periodMonth.localeCompare(b.periodMonth));

    const dists = state.bonusDistributions!.filter(
      (d) =>
        d.organizationId === org.id &&
        inMonthRange(d.periodMonth) &&
        inScopeStruct(d.structureId) &&
        (rewardType === 'all' || d.rewardType === rewardType)
    );

    const recs = state.bonusRecommendations!.filter(
      (r) =>
        r.organizationId === org.id &&
        inMonthRange(r.periodMonth) &&
        inScopeStruct(r.structureId) &&
        (rewardType === 'all' || r.rewardType === rewardType)
    );

    // 1. Monthly distribution
    const monthKeys = Array.from(
      new Set([...budgets.map((b) => b.periodMonth), ...dists.map((d) => d.periodMonth)])
    ).sort();

    const monthlyDistribution = monthKeys.map((pm) => {
      const mDists = dists.filter((d) => d.periodMonth === pm);
      const cashTotal = roundMoney(
        mDists.filter((d) => d.rewardType === 'cash').reduce((s, d) => s + d.monetaryAmount, 0)
      );
      const giftCardsTotal = roundMoney(
        mDists.filter((d) => d.rewardType === 'gift_card').reduce((s, d) => s + d.monetaryAmount, 0)
      );
      const physicalTotal = roundMoney(
        mDists
          .filter((d) => d.rewardType === 'physical_reward')
          .reduce((s, d) => s + d.monetaryAmount, 0)
      );
      const focusCoinsTotal = mDists.reduce((s, d) => s + d.focusCoinsAmount, 0);
      return {
        periodMonth: pm,
        cashTotal,
        giftCardsTotal,
        physicalTotal,
        totalMonetary: roundMoney(cashTotal + giftCardsTotal + physicalTotal),
        focusCoinsTotal,
        distributionsCount: mDists.length,
      };
    });

    // 2. Budget utilization
    const budgetUtilization = budgets.map((b) => {
      const snap = this.computeBudgetUtilizationSnapshot(state, b);
      return {
        periodMonth: b.periodMonth,
        monthlyLimit: snap.effectiveMonthlyMonetaryCap,
        reserved: snap.reservedMonetary,
        approved: snap.approvedMonetary,
        distributed: snap.distributedMonetary,
        remaining: snap.remainingMonetary,
        utilizationPct: snap.utilizationPct,
      };
    });

    // 3. Employee goal achievement
    const settings = getOrCreateOrgSettings(state, org.id);
    const activePeriod = endMonth ?? budgets[budgets.length - 1]?.periodMonth ?? currentPeriodMonth();
    const scopeEmps = state.users.filter(
      (u) =>
        u.organizationId === org.id &&
        u.status === 'active' &&
        u.role !== 'work:customer' &&
        u.role !== 'platform:platform_admin' &&
        inScopeStruct(u.structureId)
    );
    const perfList = this.calculateCohortPerformance(state, org, settings, scopeEmps, activePeriod);

    const employeeGoalAchievement = perfList.map((p) => {
      const empDists = dists.filter((d) => d.employeeUserId === p.userId);
      const empApproved = recs.filter(
        (r) => r.employeeUserId === p.userId && r.status === 'approved'
      );
      return {
        userId: p.userId,
        displayName: p.displayName,
        structureName: p.structureName ?? '—',
        weightedCompletionPct: p.weightedCompletionPct,
        verifiedGoalsCount: p.verifiedGoalsCount,
        totalGoalsCount: p.totalGoalsAssigned,
        improvementDeltaPct: p.improvementDeltaPct,
        approvedMonetary: roundMoney(
          empDists.reduce((s, d) => s + d.monetaryAmount, 0) +
            empApproved.reduce((s, r) => s + getRecommendationMoney(r), 0)
        ),
        approvedFocusCoins:
          empDists.reduce((s, d) => s + d.focusCoinsAmount, 0) +
          empApproved.reduce((s, r) => s + getRecommendationCoins(r), 0),
      };
    });

    // 4. Department performance
    const orgStructs = state.structures.filter(
      (s) => s.organizationId === org.id && inScopeStruct(s.id)
    );
    const departmentPerformance = orgStructs.map((st) => {
      const stPerf = perfList.filter((p) => p.structureId === st.id);
      const scored = stPerf.filter((p) => p.weightedCompletionPct !== null);
      const stDists = dists.filter((d) => d.structureId === st.id);
      return {
        structureId: st.id,
        structureName: st.name,
        employeesCount: stPerf.length,
        avgCompletionPct:
          scored.length > 0
            ? roundPct(
                scored.reduce((s, p) => s + (p.weightedCompletionPct ?? 0), 0) / scored.length
              )
            : null,
        completedGoals: stPerf.reduce((s, p) => s + p.completedGoalsCount, 0),
        totalMonetaryDistributed: roundMoney(stDists.reduce((s, d) => s + d.monetaryAmount, 0)),
        totalFocusCoinsDistributed: stDists.reduce((s, d) => s + d.focusCoinsAmount, 0),
      };
    });

    // 5. Reward type distribution
    const rewardTypeDistribution = (
      ['cash', 'gift_card', 'physical_reward', 'focus_coins'] as BonusRewardType[]
    ).map((rt) => {
      const items = dists.filter((d) => d.rewardType === rt);
      return {
        rewardType: rt,
        count: items.length,
        monetaryTotal: roundMoney(items.reduce((s, d) => s + d.monetaryAmount, 0)),
        focusCoinsTotal: items.reduce((s, d) => s + d.focusCoinsAmount, 0),
      };
    });

    // 6. Pending approvals summary
    const pendingRecs = recs.filter((r) => isReservedStatus(r.status));
    const stageCounts = new Map<string, { stage: string; count: number; monetaryAmount: number }>();
    for (const r of pendingRecs) {
      const cur = stageCounts.get(r.currentStage) ?? {
        stage: r.currentStage,
        count: 0,
        monetaryAmount: 0,
      };
      cur.count += 1;
      cur.monetaryAmount = roundMoney(cur.monetaryAmount + getRecommendationMoney(r));
      stageCounts.set(r.currentStage, cur);
    }

    // 7. Unverified measurements summary
    const orgGoalsById = new Map(
      state.bonusGoals!.filter((g) => g.organizationId === org.id).map((g) => [g.id, g])
    );
    const unverifiedMeasurements = state.bonusGoalMeasurements!.filter((m) => {
      if (m.organizationId !== org.id || m.verificationStatus === 'verified') return false;
      if (!inMonthRange(m.periodMonth)) return false;
      const g = orgGoalsById.get(m.goalId);
      if (!g) return false;
      if (g.assignedStructureId && !inScopeStruct(g.assignedStructureId)) return false;
      return true;
    });

    // 8. Budget forecast
    const avgMonthlySpend =
      monthlyDistribution.length > 0
        ? roundMoney(
            monthlyDistribution.reduce((s, m) => s + m.totalMonetary, 0) / monthlyDistribution.length
          )
        : 0;
    const latestAnnualLimit = budgets[budgets.length - 1]?.annualLimit ?? 0;
    const projectedAnnualSpend = roundMoney(avgMonthlySpend * 12);

    return {
      organizationId: org.id,
      currency: budgets[budgets.length - 1]?.currency ?? org.currency,
      filters: { startMonth, endMonth, structureId, rewardType },
      monthlyDistribution,
      budgetUtilization,
      employeeGoalAchievement,
      departmentPerformance,
      rewardTypeDistribution,
      pendingApprovalsSummary: {
        totalCount: pendingRecs.length,
        totalMonetaryPending: roundMoney(
          pendingRecs.reduce((s, r) => s + getRecommendationMoney(r), 0)
        ),
        totalFocusCoinsPending: pendingRecs.reduce((s, r) => s + getRecommendationCoins(r), 0),
        byStage: Array.from(stageCounts.values()),
      },
      unverifiedMeasurementsSummary: {
        pendingCount: unverifiedMeasurements.filter((m) => m.verificationStatus === 'pending').length,
        needsRevisionCount: unverifiedMeasurements.filter((m) => m.verificationStatus === 'needs_revision').length,
        rejectedCount: unverifiedMeasurements.filter((m) => m.verificationStatus === 'rejected').length,
        items: unverifiedMeasurements.slice(0, 50).map((m) => {
          const g = orgGoalsById.get(m.goalId);
          const emp = m.employeeUserId ? state.users.find((u) => u.id === m.employeeUserId) : undefined;
          return {
            measurementId: m.id,
            goalId: m.goalId,
            goalName: g?.name ?? 'Goal',
            employeeName: emp?.displayName ?? g?.assignedStructureName ?? 'Organization',
            periodMonth: m.periodMonth,
            status: m.verificationStatus,
            submittedAt: m.submittedAt,
          };
        }),
      },
      budgetForecast: {
        currentMonthlyRunRate: avgMonthlySpend,
        projectedQuarterSpend: roundMoney(avgMonthlySpend * 3),
        projectedAnnualSpend,
        configuredAnnualLimit: latestAnnualLimit,
        projectedAnnualVariance:
          latestAnnualLimit > 0 ? roundMoney(latestAnnualLimit - projectedAnnualSpend) : 0,
      },
      historicalAllocations: dists.sort((a, b) => b.issuedAt.localeCompare(a.issuedAt)),
    };
  }

  async exportReports(
    actorUserId: string,
    params: {
      format?: 'csv' | 'json';
      startMonth?: string;
      endMonth?: string;
      structureId?: string;
      rewardType?: BonusRewardType | 'all';
    }
  ): Promise<{ filename: string; contentType: string; content: string }> {
    await this.db.transact((draft) => {
      const { actor, org, perms } = this.resolveActorAndOrg(draft, actorUserId);
      this.assertPermission(
        perms,
        'bonus:view_reports',
        'You do not have permission to export Bonus Management reports.'
      );
      this.assertBonusFeature(
        draft,
        org,
        actor,
        'csv_json_exports',
        'api_guard',
        'CSV and JSON bonus report exports require FOCUS Growth or FOCUS Enterprise.'
      );
    });
    const report = await this.getReports(actorUserId, params);
    const format = params.format === 'json' ? 'json' : 'csv';
    if (format === 'json') {
      return {
        filename: `focus-bonus-report-${currentPeriodMonth()}.json`,
        contentType: 'application/json; charset=utf-8',
        content: JSON.stringify(report, null, 2),
      };
    }

    const headers = [
      'Period',
      'Employee',
      'Department',
      'Reward Type',
      'Monetary Amount',
      'Currency',
      'FocusCoins',
      'Catalog Reward',
      'Payout Status',
      'Issued At',
    ];
    const lines = [
      headers.map(sanitizeCsvCell).join(','),
      ...report.historicalAllocations.map((d) =>
        [
          d.periodMonth,
          d.employeeName,
          d.structureName ?? '',
          d.rewardType,
          d.monetaryAmount,
          d.currency,
          d.focusCoinsAmount,
          d.rewardStoreItemTitle ?? '',
          d.payoutStatus,
          d.issuedAt,
        ]
          .map(sanitizeCsvCell)
          .join(',')
      ),
    ];
    return {
      filename: `focus-bonus-report-${currentPeriodMonth()}.csv`,
      contentType: 'text/csv; charset=utf-8',
      content: lines.join('\n'),
    };
  }

  // ==================== EMPLOYEE SELF-SERVICE (STRICT ISOLATION) ====================

  getEmployeeBonusSummary(
    actorUserId: string,
    periodMonthParam?: string
  ): EmployeeBonusSummaryPayload {
    const state = this.db.read();
    ensureBonusCollections(state);
    const { actor, org } = this.resolveActorAndOrg(state, actorUserId);

    const periodMonth = normalizePeriodMonth(periodMonthParam);
    const settings = getOrCreateOrgSettings(state, org.id);

    // Calculate ONLY this employee's performance (zero peer data, zero internal manager notes)
    const perf = this.calculateEmployeePerformanceForUser(
      state,
      org,
      settings,
      actor,
      periodMonth,
      true
    );
    // Strip roleNormalizedIndex so employees never see comparative peer rankings!
    perf.roleNormalizedIndex = null;

    const orgStructures = state.structures.filter((s) => s.organizationId === org.id);
    const ancestorIds = new Set(getAncestorStructureIds(orgStructures, actor.structureId));

    const myGoals = state.bonusGoals!
      .filter((g) => {
        if (g.organizationId !== org.id || g.status === 'draft' || g.status === 'archived') {
          return false;
        }
        if (g.scope === 'organization') return true;
        if (g.scope === 'individual') return g.assignedUserId === actor.id;
        return Boolean(g.assignedStructureId && ancestorIds.has(g.assignedStructureId));
      })
      .sort((a, b) => b.measurementPeriod.localeCompare(a.measurementPeriod))
      .map((g) => {
        const bd = perf.goalsBreakdown.find((item) => item.goalId === g.id);
        return {
          id: g.id,
          name: g.name,
          description: g.description,
          category: g.category,
          mode: g.mode,
          scope: g.scope,
          measurementType: g.measurementType,
          unitLabel: g.unitLabel,
          targetValue: g.targetValue,
          currentValue: g.currentValue,
          weight: g.weight,
          measurementPeriod: g.measurementPeriod,
          deadline: g.deadline,
          dataSource: g.dataSource,
          verificationStatus: g.verificationStatus,
          status: g.status,
          excusedReason: g.excusedReason,
          completionPct: bd?.cappedCompletionPct ?? (g.verificationStatus === 'verified' && g.targetValue > 0 ? roundPct((g.currentValue / g.targetValue) * 100) : null),
        };
      });

    // Strictly return ONLY approved/distributed rewards for this exact employee
    const myDistributions = state.bonusDistributions!
      .filter((d) => d.organizationId === org.id && d.employeeUserId === actor.id)
      .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));

    const myApprovedPendingIssue = state.bonusRecommendations!
      .filter(
        (r) =>
          r.organizationId === org.id &&
          r.employeeUserId === actor.id &&
          r.status === 'approved' &&
          !r.distributionId
      )
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    const approvedRewards: EmployeeBonusSummaryPayload['approvedRewards'] = [
      ...myDistributions.map((d) => ({
        id: d.id,
        periodMonth: d.periodMonth,
        rewardType: d.rewardType,
        currency: d.currency,
        monetaryAmount: d.monetaryAmount,
        focusCoinsAmount: d.focusCoinsAmount,
        rewardStoreItemTitle: d.rewardStoreItemTitle,
        rewardQuantity: d.rewardQuantity,
        redemptionCode: d.redemptionCode,
        rewardExpiresAt: d.rewardExpiresAt,
        redemptionConditions: d.redemptionConditions,
        payoutStatus: d.payoutStatus,
        eligibilityExplanation:
          d.eligibilityExplanation ??
          `Approved reward based on verified goal achievement for ${d.periodMonth}.`,
        issuedAt: d.issuedAt,
        paidAt: d.paidAt,
      })),
      ...myApprovedPendingIssue.map((r) => ({
        id: r.id,
        periodMonth: r.periodMonth,
        rewardType: r.rewardType,
        currency: r.currency,
        monetaryAmount: r.rewardType === 'focus_coins' ? 0 : r.proposedAmount,
        focusCoinsAmount: r.rewardType === 'focus_coins' ? r.proposedCoins : 0,
        rewardStoreItemTitle: r.rewardStoreItemTitle,
        rewardQuantity: r.rewardQuantity,
        payoutStatus: 'issued' as BonusPayoutStatus,
        eligibilityExplanation: `Approved for ${r.periodMonth} based on ${r.performanceSnapshot.weightedCompletionPct ?? 0}% verified goal completion. Distribution in progress.`,
        issuedAt: r.finalApprovedAt ?? r.updatedAt,
      })),
    ];

    const approvedCashTotal = roundMoney(
      approvedRewards
        .filter((r) => r.rewardType === 'cash')
        .reduce((s, r) => s + r.monetaryAmount, 0)
    );
    const approvedBenefitsCount = approvedRewards.filter(
      (r) => r.rewardType === 'gift_card' || r.rewardType === 'physical_reward'
    ).length;
    const approvedFocusCoinsTotal = approvedRewards.reduce((s, r) => s + r.focusCoinsAmount, 0);

    return {
      organizationId: org.id,
      currency: org.currency,
      periodMonth,
      employeeId: actor.id,
      employeeName: actor.displayName,
      performanceSummary: perf,
      myGoals,
      approvedRewards,
      totals: {
        approvedCashTotal,
        approvedBenefitsCount,
        approvedFocusCoinsTotal,
        completedGoalsCount: myGoals.filter((g) => g.status === 'completed').length,
        activeGoalsCount: myGoals.filter((g) => g.status === 'active').length,
      },
    };
  }
}
