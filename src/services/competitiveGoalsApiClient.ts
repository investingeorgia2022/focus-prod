import type {
  CompetitiveGoalAssignmentRecord,
  CompetitiveGoalAssignmentView,
  CompetitiveGoalRecord,
  CompetitiveGoalRewardAwardRecord,
  CompetitiveGoalsDashboardPayload,
  CreateCompetitiveGoalInput,
  ReviewCompetitiveGoalInput,
} from '../server/types';
import { FocusApiError } from './focusApiClient';

let inMemoryGoalsAuthToken: string | null = null;

export function setCompetitiveGoalsAuthToken(token: string | null): void {
  inMemoryGoalsAuthToken = token;
}

function buildHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
    ...(extra ?? {}),
  };
  if (inMemoryGoalsAuthToken) {
    headers['Authorization'] = `Bearer ${inMemoryGoalsAuthToken}`;
  }
  return headers;
}

async function goalsRequest<T>(
  path: string,
  options: { method?: string; body?: unknown } = {}
): Promise<T> {
  const res = await fetch(path, {
    method: options.method ?? 'GET',
    credentials: 'same-origin',
    headers: buildHeaders(
      options.body !== undefined ? { 'Content-Type': 'application/json' } : undefined
    ),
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
      errObj?.error ?? 'GOALS_API_ERROR',
      errObj?.message ?? `Request failed with status ${res.status}`
    );
  }

  return data as T;
}

export const competitiveGoalsApi = {
  getDashboard: () => goalsRequest<CompetitiveGoalsDashboardPayload>('/api/competitive-goals'),

  createGoal: (payload: CreateCompetitiveGoalInput) =>
    goalsRequest<{
      goal: CompetitiveGoalRecord;
      assignments: CompetitiveGoalAssignmentRecord[];
    }>('/api/competitive-goals', {
      method: 'POST',
      body: payload,
    }),

  startGoal: (assignmentId: string) =>
    goalsRequest<CompetitiveGoalAssignmentView>(
      `/api/competitive-goals/assignments/${encodeURIComponent(assignmentId)}/start`,
      { method: 'POST' }
    ),

  pauseGoal: (assignmentId: string, reason?: string) =>
    goalsRequest<CompetitiveGoalAssignmentView>(
      `/api/competitive-goals/assignments/${encodeURIComponent(assignmentId)}/pause`,
      { method: 'POST', body: { reason } }
    ),

  resumeGoal: (assignmentId: string) =>
    goalsRequest<CompetitiveGoalAssignmentView>(
      `/api/competitive-goals/assignments/${encodeURIComponent(assignmentId)}/resume`,
      { method: 'POST' }
    ),

  submitGoal: (assignmentId: string, payload?: { note?: string; evidenceUrl?: string }) =>
    goalsRequest<CompetitiveGoalAssignmentView>(
      `/api/competitive-goals/assignments/${encodeURIComponent(assignmentId)}/submit`,
      { method: 'POST', body: payload ?? {} }
    ),

  reviewGoal: (assignmentId: string, payload: ReviewCompetitiveGoalInput) =>
    goalsRequest<{
      assignment: CompetitiveGoalAssignmentView;
      rewardAward?: CompetitiveGoalRewardAwardRecord;
    }>(`/api/competitive-goals/assignments/${encodeURIComponent(assignmentId)}/review`, {
      method: 'POST',
      body: payload,
    }),

  deleteGoal: (goalId: string) =>
    goalsRequest<{ deleted: true }>(`/api/competitive-goals/${encodeURIComponent(goalId)}`, {
      method: 'DELETE',
    }),
};
