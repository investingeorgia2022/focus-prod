import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Award,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  Gift,
  LayoutDashboard,
  RefreshCw,
  Settings,
  Sparkles,
  Target,
  Wallet,
} from 'lucide-react';
import { useFocusApp } from '../../context/FocusAppContext';
import { useI18n } from '../../i18n/I18nContext';
import { BONUS_COPY } from '../../i18n/bonusCopy';
import type { BonusDashboardPayload } from '../../server/types';
import type { BonusSectionTab } from '../../types/navigation';
import { bonusApi } from '../../services/bonusApiClient';
import { BonusDashboardTab } from '../bonus/BonusDashboardTab';
import { BonusBudgetsTab } from '../bonus/BonusBudgetsTab';
import { BonusGoalsTab } from '../bonus/BonusGoalsTab';
import {
  BonusApprovalsTab,
  BonusRecommendationsTab,
} from '../bonus/BonusRecommendationsAndApprovalsTabs';
import {
  BonusAllocationTab,
  BonusReportsTab,
} from '../bonus/BonusAllocationAndReportsTabs';
import { BonusSettingsTab } from '../bonus/BonusSettingsTab';

function currentYearMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function BonusManagementView() {
  const { workspace, hasEntitlement } = useFocusApp();
  const { locale } = useI18n();
  const copy = BONUS_COPY[locale];

  const canManageMonthlyBudgets = hasEntitlement('monthly_coin_budgets');
  const canUseDepartmentBudgets = hasEntitlement('enterprise_department_budgets');
  const canExportCsvJson = hasEntitlement('csv_json_exports');
  const canViewFullReports = hasEntitlement('full_analytics_center');
  const canViewAuditLogs = hasEntitlement('enterprise_audit_logs');
  const canUseEnterpriseWorkflows = hasEntitlement('enterprise_approval_workflows');

  const [activeTab, setActiveTab] = useState<BonusSectionTab>('dashboard');
  const [periodMonth, setPeriodMonth] = useState<string>(currentYearMonth);
  const [selectedStructureId, setSelectedStructureId] = useState<string>('');
  const [dashboard, setDashboard] = useState<BonusDashboardPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await bonusApi.getDashboard({
        periodMonth,
        structureId: selectedStructureId || undefined,
      });
      setDashboard(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load Bonus Management data.');
    } finally {
      setLoading(false);
    }
  }, [periodMonth, selectedStructureId]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const handleRefreshAll = useCallback(async () => {
    await loadDashboard();
  }, [loadDashboard]);

  const handleNotice = useCallback((msg: string) => {
    setErrorMsg(null);
    setNoticeMsg(msg);
    window.setTimeout(() => setNoticeMsg((curr) => (curr === msg ? null : curr)), 4500);
  }, []);

  const handleError = useCallback((msg: string) => {
    setNoticeMsg(null);
    setErrorMsg(msg);
  }, []);

  const perms = new Set(dashboard?.effectivePermissions ?? []);
  const canManageBudgets = perms.has('bonus:manage_budgets');
  const canManageGoals = perms.has('bonus:manage_goals');
  const canVerifyGoals = perms.has('bonus:verify_goals');
  const canGenerate = perms.has('bonus:generate_recommendations');
  const canReviewManager = perms.has('bonus:review_manager');
  const canReviewHr = perms.has('bonus:review_hr');
  const canApproveFinal = perms.has('bonus:approve_final');
  const canDistribute = perms.has('bonus:distribute');
  const canManageSettings = perms.has('bonus:manage_settings');

  const tabs: Array<{
    id: BonusSectionTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'dashboard', label: copy.tabs.dashboard, icon: LayoutDashboard },
    { id: 'budgets', label: copy.tabs.budgets, icon: Wallet },
    {
      id: 'goals',
      label: copy.tabs.goals,
      icon: Target,
      badge: dashboard?.kpis.pendingGoalVerificationsCount || undefined,
    },
    { id: 'recommendations', label: copy.tabs.recommendations, icon: Sparkles },
    { id: 'allocation', label: copy.tabs.allocation, icon: Gift },
    {
      id: 'approvals',
      label: copy.tabs.approvals,
      icon: ClipboardCheck,
      badge: dashboard?.kpis.pendingApprovalsCount || undefined,
    },
    { id: 'reports', label: copy.tabs.reports, icon: BarChart3 },
    { id: 'settings', label: copy.tabs.settings, icon: Settings },
  ];

  const structures = workspace?.structures ?? [];
  const employees = workspace?.adminUsers ?? [];
  const storeItems = workspace?.storeItems ?? [];

  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      {/* Header Bar */}
      <header className="flex flex-col gap-4 border-b border-[#E2DED5] pb-5 dark:border-white/[0.08] lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#C5A028]/40 bg-[#F5C518]/12 text-[#B8901F] dark:text-[#F5C518]">
              <Award className="h-5 w-5" />
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
              {copy.pageTitle}
            </h1>
            {dashboard?.isTeamScoped && (
              <span className="rounded-lg border border-[#C5A028]/40 bg-[#F5C518]/12 px-2.5 py-0.5 text-[11px] font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
                {copy.teamScopedBadge}
              </span>
            )}
          </div>
          <p className="mt-1.5 max-w-3xl text-sm text-slate-600 dark:text-[#A3A3A3]">
            {copy.pageSubtitle}
          </p>
        </div>

        {/* Period & Structure Scope Controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          <label className="flex items-center gap-2 rounded-xl border border-[#E2DED5] bg-white px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-white/12 dark:bg-[#141414] dark:text-[#CFCFCF]">
            <span>{copy.periodLabel}</span>
            <input
              type="month"
              value={periodMonth}
              onChange={(e) => setPeriodMonth(e.target.value)}
              className="bg-transparent font-mono text-xs font-semibold text-slate-950 outline-none dark:text-white"
            />
          </label>

          {structures.length > 0 && (
            <select
              aria-label={copy.allDepartments}
              value={selectedStructureId}
              onChange={(e) => setSelectedStructureId(e.target.value)}
              className="rounded-xl border border-[#E2DED5] bg-white px-3 py-2 text-xs font-medium text-slate-800 outline-none focus:border-[#C5A028] dark:border-white/12 dark:bg-[#141414] dark:text-white"
            >
              <option value="">{copy.allDepartments}</option>
              {structures.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => void handleRefreshAll()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2DED5] bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition hover:border-[#C5A028] disabled:opacity-60 dark:border-white/12 dark:bg-[#141414] dark:text-white"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {copy.refresh}
          </button>
        </div>
      </header>

      {/* Feedback Banners */}
      {errorMsg && (
        <div className="flex items-center gap-2.5 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs font-medium text-red-700 dark:text-red-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
      {noticeMsg && (
        <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{noticeMsg}</span>
        </div>
      )}

      {/* 8-Section Navigation Bar */}
      <nav
        aria-label={copy.pageTitle}
        className="flex items-center gap-1.5 overflow-x-auto border-b border-[#E2DED5] pb-2 dark:border-white/[0.08]"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                isActive
                  ? 'btn-gold-luxury shadow-sm'
                  : 'text-slate-600 hover:bg-black/[0.04] hover:text-slate-950 dark:text-[#A3A3A3] dark:hover:bg-white/[0.05] dark:hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
              {tab.badge !== undefined && tab.badge > 0 && (
                <span
                  className={`font-mono text-[10px] font-bold tabular-nums ${
                    isActive ? 'text-black/80' : 'text-[#8B6D1B] dark:text-[#FFE26A]'
                  }`}
                >
                  ({tab.badge})
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Active Section */}
      {loading && !dashboard ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="luxury-card h-32 animate-pulse rounded-2xl bg-[#F0EDE6] dark:bg-[#141414]"
            />
          ))}
        </div>
      ) : dashboard ? (
        <>
          {activeTab === 'dashboard' && (
            <BonusDashboardTab
              dashboard={dashboard}
              copy={copy}
              locale={locale}
              canManageBudgets={canManageBudgets}
              canManageGoals={canManageGoals}
              onSwitchTab={setActiveTab}
            />
          )}
          {activeTab === 'budgets' && (
            <BonusBudgetsTab
              dashboard={dashboard}
              structures={structures}
              copy={copy}
              locale={locale}
              canManageBudgets={canManageBudgets}
              canManageMonthlyBudgets={canManageMonthlyBudgets}
              canUseDepartmentBudgets={canUseDepartmentBudgets}
              onRefresh={handleRefreshAll}
              onError={handleError}
              onNotice={handleNotice}
            />
          )}
          {activeTab === 'goals' && (
            <BonusGoalsTab
              dashboard={dashboard}
              employees={employees}
              structures={structures}
              copy={copy}
              locale={locale}
              canManageGoals={canManageGoals}
              canVerifyGoals={canVerifyGoals}
              onRefresh={handleRefreshAll}
              onError={handleError}
              onNotice={handleNotice}
            />
          )}
          {activeTab === 'recommendations' && (
            <BonusRecommendationsTab
              dashboard={dashboard}
              storeItems={storeItems}
              selectedStructureId={selectedStructureId}
              copy={copy}
              locale={locale}
              canGenerate={canGenerate}
              onRefresh={handleRefreshAll}
              onError={handleError}
              onNotice={handleNotice}
            />
          )}
          {activeTab === 'allocation' && (
            <BonusAllocationTab
              dashboard={dashboard}
              copy={copy}
              locale={locale}
              canDistribute={canDistribute}
              canExportCsvJson={canExportCsvJson}
              onRefresh={handleRefreshAll}
              onError={handleError}
              onNotice={handleNotice}
            />
          )}
          {activeTab === 'approvals' && (
            <BonusApprovalsTab
              dashboard={dashboard}
              copy={copy}
              locale={locale}
              canReviewManager={canReviewManager}
              canReviewHr={canReviewHr}
              canApproveFinal={canApproveFinal}
              onRefresh={handleRefreshAll}
              onError={handleError}
              onNotice={handleNotice}
            />
          )}
          {activeTab === 'reports' && (
            <BonusReportsTab
              dashboard={dashboard}
              structures={structures}
              copy={copy}
              locale={locale}
              canViewFullReports={canViewFullReports}
              canExportCsvJson={canExportCsvJson}
              canViewAuditLogs={canViewAuditLogs}
              onError={handleError}
              onNotice={handleNotice}
            />
          )}
          {activeTab === 'settings' && (
            <BonusSettingsTab
              dashboard={dashboard}
              employees={employees}
              copy={copy}
              canManageSettings={canManageSettings}
              canUseEnterpriseWorkflows={canUseEnterpriseWorkflows}
              onRefresh={handleRefreshAll}
              onError={handleError}
              onNotice={handleNotice}
            />
          )}
        </>
      ) : null}
    </div>
  );
}
