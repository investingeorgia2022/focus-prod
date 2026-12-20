import type {
  BusinessPerformanceForecastPayload,
  BusinessRoiAssumptionsRecord,
  BusinessRoiDashboardPayload,
  ForecastPeriodType,
  NotificationPreferenceRecord,
  PerformanceTargetRecord,
  RoiPeriodGranularity,
  SendManagerNoticeInput,
  SmartNotificationRecord,
  SmartNotificationsPayload,
  UpdateNotificationPreferencesInput,
  UpdateRoiAssumptionsInput,
  UpsertPerformanceTargetInput,
} from '../server/threeModulesTypes';

let activeToken: string | null = null;

export function setThreeModulesAuthToken(token: string | null): void {
  activeToken = token;
}

async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (activeToken) {
    headers['Authorization'] = `Bearer ${activeToken}`;
  }
  if (init?.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(path, {
    ...init,
    headers,
    credentials: 'same-origin',
  });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const err = (await res.json()) as { message?: string };
      if (err.message) msg = err.message;
    } catch {
      // ignore non-JSON body
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

export const roiApi = {
  getDashboard: (period: RoiPeriodGranularity) =>
    apiRequest<BusinessRoiDashboardPayload>(`/api/roi?period=${encodeURIComponent(period)}`),
  updateAssumptions: (payload: UpdateRoiAssumptionsInput) =>
    apiRequest<BusinessRoiAssumptionsRecord>('/api/roi/assumptions', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  downloadExport: async (period: RoiPeriodGranularity, format: 'csv' | 'excel') => {
    const headers: Record<string, string> = { 'X-Requested-With': 'XMLHttpRequest' };
    if (activeToken) headers['Authorization'] = `Bearer ${activeToken}`;
    const res = await fetch(
      `/api/roi/export?period=${encodeURIComponent(period)}&format=${encodeURIComponent(format)}`,
      { headers, credentials: 'same-origin' }
    );
    if (!res.ok) {
      throw new Error(`Export failed (${res.status})`);
    }
    const blob = await res.blob();
    const ext = format === 'excel' ? 'xls' : 'csv';
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `focus-roi-${period}.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};

export const smartNotificationsApi = {
  list: () => apiRequest<SmartNotificationsPayload>('/api/smart-notifications'),
  sync: () =>
    apiRequest<{ generatedCount: number }>('/api/smart-notifications/sync', { method: 'POST' }),
  markRead: (id: string) =>
    apiRequest<SmartNotificationRecord>(`/api/smart-notifications/${encodeURIComponent(id)}/read`, {
      method: 'POST',
    }),
  markAllRead: () =>
    apiRequest<{ updatedCount: number }>('/api/smart-notifications/read-all', { method: 'POST' }),
  updatePreferences: (payload: UpdateNotificationPreferencesInput) =>
    apiRequest<NotificationPreferenceRecord>('/api/smart-notifications/preferences', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  sendNotice: (payload: SendManagerNoticeInput) =>
    apiRequest<{ sentCount: number }>('/api/smart-notifications/send', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

export const forecastApi = {
  getForecast: (periodType: ForecastPeriodType) =>
    apiRequest<BusinessPerformanceForecastPayload>(
      `/api/forecast?periodType=${encodeURIComponent(periodType)}`
    ),
  upsertTarget: (payload: UpsertPerformanceTargetInput) =>
    apiRequest<PerformanceTargetRecord>('/api/forecast/targets', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
};
