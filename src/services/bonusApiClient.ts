import type {
  BonusAllocationStrategy,
  BonusApprovalAction,
  BonusApprovalStepRecord,
  BonusBudgetUtilizationSnapshot,
  BonusCycleRecord,
  BonusDashboardPayload,
  BonusDistributionRecord,
  BonusGoalCategory,
  BonusGoalDataSource,
  BonusGoalMeasurementType,
  BonusGoalMode,
  BonusGoalScope,
  BonusGoalStatus,
  BonusPayoutStatus,
  BonusRecommendationRecord,
  BonusReportsPayload,
  BonusRewardType,
  BonusRolloverPolicy,
  BonusSettingsRecord,
  EmployeeBonusSummaryPayload,
  GoalMeasurementRecord,
  GoalRevisionRecord,
  PerformanceGoalRecord,
} from '../server/types';
import { FocusApiError } from './focusApiClient';

let inMemoryBonusAuthToken: string | null = null;

export function setBonusAuthToken(token: string | null): void {
  inMemoryBonusAuthToken = token;
}

function buildBonusHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
    ...(extra ?? {}),
  };
  if (inMemoryBonusAuthToken) {
    headers['Authorization'] = `Bearer ${inMemoryBonusAuthToken}`;
  }
  return headers;
}

async function bonusRequest<T>(
  path: string,
  options: { method?: string; body?: unknown } = {}
): Promise<T> {
  const headers = buildBonusHeaders(
    options.body !== undefined ? { 'Content-Type': 'application/json' } : undefined
  );
  const res = await fetch(path, {
    method: options.method ?? 'GET',
    credentials: 'same-origin',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const errObj = data as { error?: string; message?: string } | null;
    throw new FocusApiError(
      res.status,
      errObj?.error ?? 'BONUS_API_ERROR',
      errObj?.message ?? `Request failed with status ${res.status}`
    );
  }

  return data as T;
}

function triggerFileDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const bonusApi = {
  getDashboard: (params?: { periodMonth?: string; structureId?: string }) => {
    const q = new URLSearchParams();
    if (params?.periodMonth) q.set('periodMonth', params.periodMonth);
    if (params?.structureId) q.set('structureId', params.structureId);
    const qs = q.toString();
    return bonusRequest<BonusDashboardPayload>(
      qs ? `/api/bonus/dashboard?${qs}` : '/api/bonus/dashboard'
    );
  },

  updateSettings: (payload: Partial<BonusSettingsRecord>) =>
    bonusRequest<BonusSettingsRecord>('/api/bonus/settings', {
      method: 'PATCH',
      body: payload,
    }),

  upsertBudget: (payload: {
    periodMonth: string;
    monthlyLimit: number;
    quarterlyLimit?: number;
    annualLimit?: number;
    pools: {
      cash: number;
      giftCards: number;
      physicalRewards: number;
      focusCoins: number;
    };
    employeeMinReward?: number;
    employeeMaxReward?: number;
    employeeMaxFocusCoins?: number;
    rolloverPolicy?: BonusRolloverPolicy;
    rolloverCapAmount?: number;
    warningThresholdPct?: number;
    criticalThresholdPct?: number;
    notes?: string;
  }) =>
    bonusRequest<BonusBudgetUtilizationSnapshot>('/api/bonus/budgets', {
      method: 'POST',
      body: payload,
    }),

  upsertBudgetAllocation: (
    budgetId: string,
    payload: {
      structureId: string;
      cashAllocated: number;
      giftCardsAllocated: number;
      physicalRewardsAllocated: number;
      focusCoinsAllocated: number;
      employeeMaxRewardOverride?: number | null;
    }
  ) =>
    bonusRequest<BonusBudgetUtilizationSnapshot>(
      `/api/bonus/budgets/${encodeURIComponent(budgetId)}/allocations`,
      {
        method: 'POST',
        body: payload,
      }
    ),

  createGoal: (payload: {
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
    measurementPeriod: string;
    deadline: string;
    weight: number;
    maxAchievementPct?: number;
    dataSource: BonusGoalDataSource;
    qualitativeAssessmentMethod?: string;
    qualitativeReviewerId?: string;
    status?: BonusGoalStatus;
    managerNotes?: string;
  }) =>
    bonusRequest<PerformanceGoalRecord>('/api/bonus/goals', {
      method: 'POST',
      body: payload,
    }),

  updateGoal: (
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
  ) =>
    bonusRequest<{ goal: PerformanceGoalRecord; revision: GoalRevisionRecord }>(
      `/api/bonus/goals/${encodeURIComponent(goalId)}`,
      {
        method: 'PATCH',
        body: payload,
      }
    ),

  recordMeasurement: (
    goalId: string,
    payload: {
      employeeUserId?: string;
      measuredValue?: number;
      evidenceSummary?: string;
      rubricAssessment?: string;
      syncFromFocusSessions?: boolean;
    }
  ) =>
    bonusRequest<GoalMeasurementRecord>(
      `/api/bonus/goals/${encodeURIComponent(goalId)}/measurements`,
      {
        method: 'POST',
        body: payload,
      }
    ),

  verifyMeasurement: (
    measurementId: string,
    payload: {
      decision: 'verified' | 'rejected' | 'needs_revision';
      verificationNote?: string;
    }
  ) =>
    bonusRequest<GoalMeasurementRecord>(
      `/api/bonus/measurements/${encodeURIComponent(measurementId)}/verify`,
      {
        method: 'POST',
        body: payload,
      }
    ),

  generateRecommendations: (payload: {
    periodMonth: string;
    cycleName?: string;
    strategy: BonusAllocationStrategy;
    defaultRewardType: BonusRewardType;
    rewardStoreItemId?: string;
    structureId?: string;
  }) =>
    bonusRequest<{
      cycle: BonusCycleRecord;
      recommendations: BonusRecommendationRecord[];
      skippedEmployees: Array<{ userId: string; displayName: string; reason: string }>;
    }>('/api/bonus/recommendations/generate', {
      method: 'POST',
      body: payload,
    }),

  reviewRecommendation: (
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
  ) =>
    bonusRequest<{
      recommendation: BonusRecommendationRecord;
      approvalStep: BonusApprovalStepRecord;
    }>(`/api/bonus/recommendations/${encodeURIComponent(recommendationId)}/review`, {
      method: 'POST',
      body: payload,
    }),

  distributeRecommendation: (
    recommendationId: string,
    payload?: {
      idempotencyKey?: string;
      rewardExpiresAt?: string;
      redemptionConditions?: string;
    }
  ) =>
    bonusRequest<BonusDistributionRecord>(
      `/api/bonus/recommendations/${encodeURIComponent(recommendationId)}/distribute`,
      {
        method: 'POST',
        body: payload ?? {},
      }
    ),

  updateDistributionStatus: (
    distributionId: string,
    payload: {
      payoutStatus: BonusPayoutStatus;
      paymentReference?: string;
    }
  ) =>
    bonusRequest<BonusDistributionRecord>(
      `/api/bonus/distributions/${encodeURIComponent(distributionId)}/status`,
      {
        method: 'PATCH',
        body: payload,
      }
    ),

  exportPayroll: async (payload: {
    periodMonth?: string;
    format: 'csv' | 'json';
    markExported?: boolean;
  }) => {
    const res = await fetch('/api/bonus/payroll/export', {
      method: 'POST',
      credentials: 'same-origin',
      headers: buildBonusHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      let msg = 'Failed to export payroll.';
      try {
        const j = (await res.json()) as { message?: string };
        if (j?.message) msg = j.message;
      } catch {
        // ignore
      }
      throw new FocusApiError(res.status, 'PAYROLL_EXPORT_FAILED', msg);
    }
    const blob = await res.blob();
    const disp = res.headers.get('Content-Disposition') ?? '';
    const match = /filename="([^"]+)"/.exec(disp);
    const filename = match?.[1] ?? `focus-payroll.${payload.format}`;
    triggerFileDownload(blob, filename);
    return {
      filename,
      batchId: res.headers.get('X-Payroll-Batch-Id') ?? '',
      count: Number(res.headers.get('X-Payroll-Row-Count') ?? 0),
    };
  },

  getReports: (filters?: {
    startMonth?: string;
    endMonth?: string;
    structureId?: string;
    rewardType?: BonusRewardType | 'all';
  }) => {
    const q = new URLSearchParams();
    if (filters?.startMonth) q.set('startMonth', filters.startMonth);
    if (filters?.endMonth) q.set('endMonth', filters.endMonth);
    if (filters?.structureId) q.set('structureId', filters.structureId);
    if (filters?.rewardType) q.set('rewardType', filters.rewardType);
    const qs = q.toString();
    return bonusRequest<BonusReportsPayload>(
      qs ? `/api/bonus/reports?${qs}` : '/api/bonus/reports'
    );
  },

  exportReports: async (params: {
    format: 'csv' | 'json';
    startMonth?: string;
    endMonth?: string;
    structureId?: string;
    rewardType?: BonusRewardType | 'all';
  }) => {
    const q = new URLSearchParams({ format: params.format });
    if (params.startMonth) q.set('startMonth', params.startMonth);
    if (params.endMonth) q.set('endMonth', params.endMonth);
    if (params.structureId) q.set('structureId', params.structureId);
    if (params.rewardType) q.set('rewardType', params.rewardType);
    const res = await fetch(`/api/bonus/reports/export?${q.toString()}`, {
      credentials: 'same-origin',
      headers: buildBonusHeaders(),
    });
    if (!res.ok) {
      throw new FocusApiError(res.status, 'REPORT_EXPORT_FAILED', 'Failed to export bonus report.');
    }
    const blob = await res.blob();
    const disp = res.headers.get('Content-Disposition') ?? '';
    const match = /filename="([^"]+)"/.exec(disp);
    const filename = match?.[1] ?? `focus-bonus-report.${params.format}`;
    triggerFileDownload(blob, filename);
    return { filename };
  },

  getEmployeeSummary: (periodMonth?: string) => {
    const qs = periodMonth ? `?periodMonth=${encodeURIComponent(periodMonth)}` : '';
    return bonusRequest<EmployeeBonusSummaryPayload>(`/api/bonus/my-summary${qs}`);
  },
};
