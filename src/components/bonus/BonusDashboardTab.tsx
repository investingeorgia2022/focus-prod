import {
  AlertTriangle,
  ArrowUpRight,
  Award,
  CheckCircle2,
  ClipboardCheck,
  Coins,
  ShieldCheck,
  Target,
  Users,
  Wallet,
} from 'lucide-react';
import type { BonusDashboardPayload } from '../../server/types';
import type { BonusSectionTab } from '../../types/navigation';
import type { BonusCopyDictionary } from '../../i18n/bonusCopy';
import { formatBonusMoney } from '../../i18n/bonusCopy';
import type { Locale } from '../../i18n/locales';
import {
  ChartCard,
  DonutBreakdownChart,
  GroupedBarChart,
  HorizontalBarChart,
} from '../analytics/InteractiveCharts';

interface BonusDashboardTabProps {
  dashboard: BonusDashboardPayload;
  copy: BonusCopyDictionary;
  locale: Locale;
  canManageBudgets: boolean;
  canManageGoals: boolean;
  onSwitchTab: (tab: BonusSectionTab) => void;
}

export function BonusDashboardTab({
  dashboard,
  copy,
  locale,
  canManageBudgets,
  canManageGoals,
  onSwitchTab,
}: BonusDashboardTabProps) {
  const { kpis, currency, activeBudget, departmentBreakdown, monthlyHistory, rewardTypeBreakdown, auditEvents } =
    dashboard;

  const fmt = (amount: number) => formatBonusMoney(amount, currency, locale);
  const isEmptyProgram =
    !activeBudget && dashboard.goals.length === 0 && dashboard.recommendations.length === 0;

  const deptChartItems = departmentBreakdown
    .filter((d) => d.budgetAllocated > 0 || d.approvedAmount > 0 || d.distributedAmount > 0 || d.pendingAmount > 0)
    .map((d) => ({
      label: d.structureName,
      value: Math.round(d.approvedAmount + d.distributedAmount),
      secondaryText: `${copy.budgets.remaining}: ${fmt(Math.max(0, d.budgetAllocated - (d.approvedAmount + d.distributedAmount)))}`,
    }));

  const trendSeries = monthlyHistory.map((m) => ({
    label: m.periodMonth.slice(2),
    primary: Math.round(m.budgetLimit),
    secondary: Math.round(m.distributedAmount + m.approvedAmount),
  }));

  const rewardSegments = rewardTypeBreakdown
    .filter((r) => r.count > 0)
    .map((r) => ({
      label: copy.enums.rewardTypes[r.rewardType],
      value: r.count,
    }));

  return (
    <div className="space-y-6">
      {activeBudget && activeBudget.alerts.length > 0 && (
        <div className="space-y-2">
          {activeBudget.alerts.map((alert) => (
            <div
              key={`${alert.code}-${alert.message}`}
              className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${
                alert.severity === 'critical'
                  ? 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300'
                  : 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300'
              }`}
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{alert.message}</span>
            </div>
          ))}
        </div>
      )}

      {isEmptyProgram && (
        <section className="luxury-card-gold rounded-2xl p-6 sm:p-8">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-2xl space-y-2">
              <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white sm:text-xl">
                {copy.dashboard.emptyTitle}
              </h2>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-[#CFCFCF]">
                {copy.dashboard.emptyBody}
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              {canManageBudgets && (
                <button
                  type="button"
                  onClick={() => onSwitchTab('budgets')}
                  className="btn-gold-luxury inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold"
                >
                  <Wallet className="h-4 w-4" />
                  {copy.dashboard.setupFirstBudgetCta}
                </button>
              )}
              {canManageGoals && (
                <button
                  type="button"
                  onClick={() => onSwitchTab('goals')}
                  className="inline-flex items-center gap-2 rounded-xl border border-[#D8D3C8] bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 transition hover:border-[#C5A028] dark:border-white/15 dark:bg-[#141414] dark:text-white dark:hover:border-[#F5C518]/60"
                >
                  <Target className="h-4 w-4" />
                  {copy.dashboard.createFirstGoalCta}
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="luxury-card rounded-2xl p-5">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500 dark:text-[#A3A3A3]">
            <span>{copy.kpis.monthlyBudget}</span>
            <Wallet className="h-4 w-4 text-[#B8901F] dark:text-[#F5C518]" />
          </div>
          <p className="mt-3 font-mono text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
            {fmt(kpis.monthlyBudget)}
          </p>
          <div className="mt-3 flex items-center justify-between text-xs text-slate-500 dark:text-[#A3A3A3]">
            <span>{copy.kpis.utilization}</span>
            <span className="font-mono font-semibold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
              {kpis.utilizationPct}%
            </span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#E2DED5] dark:bg-white/[0.08]">
            <div
              className="h-full rounded-full bg-[#D4AF37] transition-all duration-300"
              style={{ width: `${Math.min(100, Math.max(0, kpis.utilizationPct))}%` }}
            />
          </div>
        </div>

        <div className="luxury-card rounded-2xl p-5">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500 dark:text-[#A3A3A3]">
            <span>{copy.kpis.allocatedBudget}</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="mt-3 font-mono text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
            {fmt(kpis.allocatedBudget)}
          </p>
          <p className="mt-2 text-xs text-slate-500 dark:text-[#A3A3A3]">
            {copy.kpis.remainingBudget}:{' '}
            <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
              {fmt(kpis.remainingAvailableBudget)}
            </span>
          </p>
        </div>

        <div className="luxury-card rounded-2xl p-5">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500 dark:text-[#A3A3A3]">
            <span>{copy.kpis.pendingApproval}</span>
            <ClipboardCheck className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          </div>
          <p className="mt-3 font-mono text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
            {fmt(kpis.pendingApprovalAmount)}
          </p>
          <p className="mt-2 text-xs text-slate-500 dark:text-[#A3A3A3]">
            <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
              {kpis.pendingApprovalsCount}
            </span>{' '}
            {copy.tabs.approvals}
          </p>
        </div>

        <div className="luxury-card rounded-2xl p-5">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500 dark:text-[#A3A3A3]">
            <span>{copy.kpis.focusCoinsPool}</span>
            <Coins className="h-4 w-4 text-[#B8901F] dark:text-[#F5C518]" />
          </div>
          <p className="mt-3 font-mono text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
            {kpis.focusCoinsAllocated.toLocaleString()}{' '}
            <span className="text-sm font-normal text-slate-500 dark:text-[#A3A3A3]">
              / {kpis.focusCoinsBudget.toLocaleString()}
            </span>
          </p>
          <p className="mt-2 text-xs text-slate-500 dark:text-[#A3A3A3]">
            {copy.budgets.remaining}:{' '}
            <span className="font-mono font-semibold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
              {kpis.focusCoinsRemaining.toLocaleString()} FC
            </span>
          </p>
        </div>
      </div>

      {/* Operational Counters */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="luxury-card flex items-center justify-between rounded-2xl p-5">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-[#A3A3A3]">
              {copy.kpis.eligibleEmployees}
            </p>
            <p className="mt-1.5 font-mono text-xl font-bold tabular-nums text-slate-950 dark:text-white">
              {kpis.eligibleEmployeesCount}{' '}
              <span className="text-xs font-normal text-slate-500 dark:text-[#A3A3A3]">
                {copy.kpis.ofTotal} {kpis.totalEmployeesInScope}
              </span>
            </p>
          </div>
          <Users className="h-5 w-5 text-slate-400 dark:text-[#8A8A8A]" />
        </div>

        <div className="luxury-card flex items-center justify-between rounded-2xl p-5">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-[#A3A3A3]">
              {copy.kpis.completedGoals}
            </p>
            <p className="mt-1.5 font-mono text-xl font-bold tabular-nums text-slate-950 dark:text-white">
              {kpis.completedGoalsCount}{' '}
              <span className="text-xs font-normal text-slate-500 dark:text-[#A3A3A3]">
                {copy.kpis.ofTotal} {kpis.totalGoalsCount}
              </span>
            </p>
          </div>
          <Target className="h-5 w-5 text-slate-400 dark:text-[#8A8A8A]" />
        </div>

        <div className="luxury-card flex items-center justify-between rounded-2xl p-5">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-[#A3A3A3]">
              {copy.kpis.pendingVerifications}
            </p>
            <p className="mt-1.5 font-mono text-xl font-bold tabular-nums text-slate-950 dark:text-white">
              {kpis.pendingGoalVerificationsCount}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSwitchTab('goals')}
            className="inline-flex items-center gap-1 rounded-lg border border-[#E2DED5] px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-[#C5A028] hover:text-slate-950 dark:border-white/15 dark:text-[#CFCFCF] dark:hover:border-[#F5C518]/60 dark:hover:text-white"
          >
            {copy.tabs.goals}
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ChartCard
          title={copy.dashboard.deptAllocationTitle}
          subtitle={copy.dashboard.deptAllocationSubtitle}
          emptyLabel={copy.dashboard.chartEmpty}
          isEmpty={deptChartItems.length === 0}
        >
          <HorizontalBarChart items={deptChartItems} unit={` ${currency}`} />
        </ChartCard>

        <ChartCard
          title={copy.dashboard.monthlyTrendTitle}
          subtitle={copy.dashboard.monthlyTrendSubtitle}
          emptyLabel={copy.dashboard.chartEmpty}
          isEmpty={trendSeries.length === 0}
        >
          <GroupedBarChart
            data={trendSeries}
            primaryLabel={copy.kpis.monthlyBudget}
            secondaryLabel={copy.kpis.allocatedBudget}
            unit={` ${currency}`}
          />
        </ChartCard>
      </div>

      {/* Reward Mix + Quick Actions & Audit */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <ChartCard
          title={copy.dashboard.rewardMixTitle}
          subtitle={copy.dashboard.rewardMixSubtitle}
          emptyLabel={copy.dashboard.chartEmpty}
          isEmpty={rewardSegments.length === 0}
        >
          <DonutBreakdownChart segments={rewardSegments} />
        </ChartCard>

        <section className="luxury-card flex flex-col justify-between rounded-2xl p-5">
          <div>
            <h3 className="font-display text-sm font-bold text-slate-950 dark:text-white">
              {copy.dashboard.quickActionsTitle}
            </h3>
            <div className="mt-4 grid grid-cols-1 gap-2">
              {(
                [
                  { tab: 'budgets' as BonusSectionTab, label: copy.tabs.budgets, icon: Wallet },
                  { tab: 'goals' as BonusSectionTab, label: copy.tabs.goals, icon: Target },
                  {
                    tab: 'recommendations' as BonusSectionTab,
                    label: copy.tabs.recommendations,
                    icon: Award,
                  },
                  { tab: 'approvals' as BonusSectionTab, label: copy.tabs.approvals, icon: ClipboardCheck },
                  { tab: 'allocation' as BonusSectionTab, label: copy.tabs.allocation, icon: ShieldCheck },
                ]
              ).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.tab}
                    type="button"
                    onClick={() => onSwitchTab(item.tab)}
                    className="flex items-center justify-between rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3.5 py-2.5 text-start text-xs font-semibold text-slate-800 transition hover:border-[#C5A028] dark:border-white/[0.08] dark:bg-[#0D0D0D] dark:text-[#E5E5E5] dark:hover:border-[#F5C518]/50"
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4 text-[#B8901F] dark:text-[#F5C518]" />
                      {item.label}
                    </span>
                    <ArrowUpRight className="h-3.5 w-3.5 opacity-70" />
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        <section className="luxury-card rounded-2xl p-5">
          <h3 className="font-display text-sm font-bold text-slate-950 dark:text-white">
            {copy.dashboard.recentAuditTitle}
          </h3>
          {auditEvents.length === 0 ? (
            <p className="mt-4 text-xs text-slate-500 dark:text-[#A3A3A3]">
              {copy.dashboard.noAuditYet}
            </p>
          ) : (
            <div className="mt-3 space-y-2.5">
              {auditEvents.slice(0, 6).map((evt) => (
                <div
                  key={evt.id}
                  className="border-b border-[#E2DED5]/70 pb-2.5 last:border-b-0 last:pb-0 dark:border-white/[0.06]"
                >
                  <p className="text-xs font-medium text-slate-900 dark:text-white">
                    {evt.summary}
                  </p>
                  <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                    <span className="truncate">{evt.actorName}</span>
                    <span className="shrink-0 font-mono tabular-nums">
                      {new Date(evt.createdAt).toLocaleDateString(
                        locale === 'he' ? 'he-IL' : locale === 'ka' ? 'ka-GE' : 'en-US'
                      )}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
