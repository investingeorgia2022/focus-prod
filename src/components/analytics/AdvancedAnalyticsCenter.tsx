import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Download,
  Filter,
  Info,
  RefreshCw,
  TrendingUp,
} from 'lucide-react';
import { useFocusApp } from '../../context/FocusAppContext';
import { APP_EXTENDED_COPY } from '../../i18n/appCopy';
import {
  localizeBenefitType,
  localizeCategory,
  localizeRewardTitle,
  localizeStatus,
  localizeStructureName,
} from '../../i18n/entityLocalizer';
import { useI18n } from '../../i18n/I18nContext';
import type {
  AdvancedAnalyticsPayload,
  AnalyticsDateRangePreset,
  AnalyticsFilterParams,
  BenefitsAnalyticsSummary,
} from '../../server/types';
import {
  AreaLineChart,
  ChartCard,
  DonutBreakdownChart,
  GroupedBarChart,
  HorizontalBarChart,
  WeekdayActivityChart,
} from './InteractiveCharts';

interface AdvancedAnalyticsCenterProps {
  scopedOnly?: boolean;
  initialData?: AdvancedAnalyticsPayload | null;
}

const DATE_PRESETS: readonly AnalyticsDateRangePreset[] = [
  'today',
  'week',
  'month',
  'quarter',
  'year',
  'custom',
];

function shortDateLabel(isoDate: string): string {
  return isoDate.length >= 10 ? isoDate.slice(5, 10) : isoDate;
}

function interpolateTemplate(
  template: string,
  params?: Record<string, string | number>
): string {
  if (!params) return template;
  let out = template;
  for (const [k, v] of Object.entries(params)) {
    out = out.replaceAll(`{${k}}`, String(v));
  }
  return out;
}

export function AdvancedAnalyticsCenter({
  scopedOnly = false,
  initialData = null,
}: AdvancedAnalyticsCenterProps) {
  const { locale } = useI18n();
  const ext = APP_EXTENDED_COPY[locale];
  const {
    workspace,
    busy,
    hasEntitlement,
    fetchAdvancedAnalytics,
    fetchBenefitsAnalytics,
    downloadReportExport,
  } = useFocusApp();

  const hasFullAnalytics = hasEntitlement('full_analytics_center');
  const hasCsvJsonExport = hasEntitlement('csv_json_exports');
  const hasEnterpriseAnalytics = hasEntitlement('enterprise_analytics');

  const [preset, setPreset] = useState<AnalyticsDateRangePreset>(
    hasFullAnalytics ? 'month' : 'week'
  );
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [structureId, setStructureId] = useState<string>('');
  const [memberUserId, setMemberUserId] = useState<string>('');
  const [analyticsData, setAnalyticsData] = useState<AdvancedAnalyticsPayload | null>(
    initialData ?? workspace?.advancedAnalytics ?? null
  );
  const [benefitsData, setBenefitsData] = useState<BenefitsAnalyticsSummary | null>(
    workspace?.benefitsAnalytics ?? null
  );
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);

  useEffect(() => {
    setAnalyticsData(initialData ?? workspace?.advancedAnalytics ?? null);
    setBenefitsData(workspace?.benefitsAnalytics ?? null);
  }, [
    initialData,
    workspace?.advancedAnalytics,
    workspace?.benefitsAnalytics,
    workspace?.organization.id,
  ]);

  useEffect(() => {
    if (!hasFullAnalytics && preset !== 'today' && preset !== 'week') {
      setPreset('week');
      setMemberUserId('');
    }
  }, [hasFullAnalytics, preset]);

  const authorizedIds = workspace?.authorizedStructureIds;
  const filterStructures = useMemo(() => {
    const all = workspace?.structures ?? [];
    if (!scopedOnly || !authorizedIds || authorizedIds.length === 0) return all;
    const set = new Set(authorizedIds);
    return all.filter((s) => set.has(s.id));
  }, [workspace?.structures, scopedOnly, authorizedIds]);

  const filterMembers = useMemo(() => {
    const base =
      workspace?.adminUsers && workspace.adminUsers.length > 0
        ? workspace.adminUsers
        : workspace?.teacherRoster ?? [];
    if (!structureId) return base;
    return base.filter((m) => m.structureId === structureId);
  }, [workspace?.adminUsers, workspace?.teacherRoster, structureId]);

  const activeFilters: Omit<AnalyticsFilterParams, 'orgId'> = useMemo(
    () => ({
      preset,
      startDate: preset === 'custom' && startDate ? startDate : undefined,
      endDate: preset === 'custom' && endDate ? endDate : undefined,
      structureId: structureId || undefined,
      memberUserId: memberUserId || undefined,
    }),
    [preset, startDate, endDate, structureId, memberUserId]
  );

  const runFilterQuery = async (override: Partial<Omit<AnalyticsFilterParams, 'orgId'>> = {}) => {
    const nextFilters: Omit<AnalyticsFilterParams, 'orgId'> = {
      preset: override.preset ?? preset,
      startDate:
        (override.preset ?? preset) === 'custom'
          ? override.startDate ?? (startDate || undefined)
          : undefined,
      endDate:
        (override.preset ?? preset) === 'custom'
          ? override.endDate ?? (endDate || undefined)
          : undefined,
      structureId:
        override.structureId !== undefined
          ? override.structureId || undefined
          : structureId || undefined,
      memberUserId:
        override.memberUserId !== undefined
          ? override.memberUserId || undefined
          : memberUserId || undefined,
    };
    setLoadingAnalytics(true);
    try {
      const [next, nextBenefits] = await Promise.all([
        fetchAdvancedAnalytics(nextFilters),
        hasFullAnalytics ? fetchBenefitsAnalytics().catch(() => null) : Promise.resolve(null),
      ]);
      if (next) setAnalyticsData(next);
      if (nextBenefits) setBenefitsData(nextBenefits);
    } finally {
      setLoadingAnalytics(false);
    }
  };

  const presetLabels: Record<AnalyticsDateRangePreset, string> = {
    today: ext.analyticsCenter.presetToday,
    week: ext.analyticsCenter.presetWeek,
    month: ext.analyticsCenter.presetMonth,
    quarter: ext.analyticsCenter.presetQuarter,
    year: ext.analyticsCenter.presetYear,
    custom: ext.analyticsCenter.presetCustom,
  };

  const kpis = analyticsData?.kpis;
  const charts = analyticsData?.charts;
  const hasAnyActivity = Boolean(
    kpis &&
      (kpis.totalFocusMinutes > 0 ||
        kpis.tasksCreatedCount > 0 ||
        kpis.tasksCompletedCount > 0 ||
        kpis.redemptionsTotal > 0 ||
        kpis.coinsEarnedTotal > 0)
  );

  const kpiCards: Array<{ label: string; value: string; sub?: string }> = kpis
    ? [
        { label: ext.analyticsCenter.kpiDau, value: kpis.dauCount.toLocaleString() },
        { label: ext.analyticsCenter.kpiWau, value: kpis.wauCount.toLocaleString() },
        { label: ext.analyticsCenter.kpiMau, value: kpis.mauCount.toLocaleString() },
        {
          label: `${ext.analyticsCenter.kpiActiveMembers} / ${ext.analyticsCenter.kpiInactiveMembers}`,
          value: `${kpis.activeMembersInPeriod} / ${kpis.inactiveMembersInPeriod}`,
        },
        {
          label: ext.analyticsCenter.kpiTotalMinutes,
          value: `${kpis.totalFocusMinutes.toLocaleString()}${ext.dashboard.minuteShort}`,
          sub: `${kpis.totalFocusHours} ${ext.orgAnalytics.hoursUnit}`,
        },
        {
          label: ext.analyticsCenter.kpiCompletedSessions,
          value: kpis.completedSessionsCount.toLocaleString(),
        },
        {
          label: ext.analyticsCenter.kpiInterruptedSessions,
          value: kpis.interruptedOrCancelledSessionsCount.toLocaleString(),
        },
        {
          label: ext.analyticsCenter.kpiAvgSession,
          value: `${kpis.avgSessionMinutes} ${ext.orgAnalytics.minutesUnit}`,
        },
        {
          label: ext.analyticsCenter.kpiTasksCreated,
          value: kpis.tasksCreatedCount.toLocaleString(),
        },
        {
          label: ext.analyticsCenter.kpiTasksCompleted,
          value: kpis.tasksCompletedCount.toLocaleString(),
        },
        {
          label: ext.analyticsCenter.kpiCompletionRate,
          value: `${kpis.taskCompletionRatePct}%`,
        },
        {
          label: ext.analyticsCenter.kpiOverdueTasks,
          value: kpis.overdueTasksCount.toLocaleString(),
        },
        {
          label: ext.analyticsCenter.kpiGoalsAchieved,
          value: `${kpis.goalsAchievedCount} / ${kpis.totalGoalsCount}`,
        },
        {
          label: ext.analyticsCenter.kpiCoinsFlow,
          value: `+${kpis.coinsEarnedTotal.toLocaleString()} / -${kpis.coinsSpentTotal.toLocaleString()}`,
        },
        {
          label: ext.analyticsCenter.kpiRedemptions,
          value: `${kpis.redemptionsFulfilledCount} / ${kpis.redemptionsTotal}`,
        },
        {
          label: ext.analyticsCenter.kpiBreakCompliance,
          value: `${kpis.avgBreakCompliancePct}%`,
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
            <BarChart3 className="h-4 w-4" aria-hidden="true" />
            <span>{ext.analyticsCenter.heading}</span>
          </div>
          <p className="mt-1 text-sm text-slate-600 dark:text-[#A3A3A3]">
            {ext.analyticsCenter.subheading}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy || loadingAnalytics || !hasCsvJsonExport}
            onClick={() => void downloadReportExport('csv', activeFilters)}
            className="luxury-card inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-[#F7F6F2] disabled:opacity-45 dark:text-[#FFFFFF] dark:hover:border-[#F5C518]/30"
          >
            <Download className="h-3.5 w-3.5 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
            <span>{ext.teacher.exportCsvBtn}</span>
          </button>
          <button
            type="button"
            disabled={busy || loadingAnalytics || !hasCsvJsonExport}
            onClick={() => void downloadReportExport('json', activeFilters)}
            className="luxury-card inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-[#F7F6F2] disabled:opacity-45 dark:text-[#FFFFFF] dark:hover:border-[#F5C518]/30"
          >
            <Download className="h-3.5 w-3.5 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
            <span>{ext.teacher.exportJsonBtn}</span>
          </button>
        </div>
      </div>

      {!hasFullAnalytics && (
        <div className="luxury-card-gold rounded-xl px-4 py-3 text-xs font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
          {locale === 'he'
            ? 'תוכנית Starter כוללת דוח בסיסי ליום או לשבוע. שדרגו ל-Growth או Enterprise לטווחים מותאמים, סינון עובדים וייצוא CSV/JSON.'
            : locale === 'ka'
            ? 'Starter გეგმა მოიცავს საბაზისო (დღის/კვირის) ანალიტიკას. სრული ანალიტიკის, თანამშრომელთა ფილტრისა და CSV/JSON ექსპორტისთვის განაახლეთ Growth ან Enterprise გეგმაზე.'
            : 'Starter includes basic today/week reporting. Upgrade to FOCUS Growth or Enterprise for month/quarter/year/custom ranges, member drill-down, benefits analytics, and CSV/JSON exports.'}
        </div>
      )}

      {scopedOnly && (
        <div className="luxury-card-gold rounded-xl px-4 py-3 text-xs font-medium text-slate-900 dark:text-[#FFE26A]">
          {ext.analyticsCenter.scopedNotice}
        </div>
      )}

      {/* Filter Bar */}
      <div className="luxury-card rounded-2xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[#E2DED5] bg-[#F7F6F2] p-1 dark:border-white/[0.08] dark:bg-[#0A0A0A]">
            {DATE_PRESETS.map((p) => {
              const active = preset === p;
              const locked = !hasFullAnalytics && p !== 'today' && p !== 'week';
              return (
                <button
                  key={p}
                  type="button"
                  disabled={locked}
                  onClick={() => {
                    if (locked) return;
                    setPreset(p);
                    if (p !== 'custom') {
                      void runFilterQuery({ preset: p });
                    }
                  }}
                  className={`min-h-[34px] whitespace-nowrap rounded-lg px-3 py-1 text-xs font-semibold transition-all disabled:opacity-40 ${
                    active
                      ? 'btn-gold-luxury'
                      : 'text-slate-600 hover:text-slate-950 dark:text-[#A3A3A3] dark:hover:text-[#FFFFFF]'
                  }`}
                >
                  {presetLabels[p]}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label={ext.analyticsCenter.allUnitsOption}
              value={structureId}
              onChange={(e) => {
                const nextUnit = e.target.value;
                setStructureId(nextUnit);
                setMemberUserId('');
                void runFilterQuery({ structureId: nextUnit, memberUserId: '' });
              }}
              className="min-h-[40px] rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-xs font-medium text-slate-800 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
            >
              <option value="">{ext.analyticsCenter.allUnitsOption}</option>
              {filterStructures.map((unit) => (
                <option key={unit.id} value={unit.id}>
                  {localizeStructureName(unit, locale)}
                </option>
              ))}
            </select>

            {hasFullAnalytics && (
            <select
              aria-label={ext.analyticsCenter.allMembersOption}
              value={memberUserId}
              onChange={(e) => {
                const nextMember = e.target.value;
                setMemberUserId(nextMember);
                void runFilterQuery({ memberUserId: nextMember });
              }}
              className="min-h-[40px] rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-xs font-medium text-slate-800 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
            >
              <option value="">{ext.analyticsCenter.allMembersOption}</option>
              {filterMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.displayName}
                </option>
              ))}
            </select>
            )}

            <button
              type="button"
              disabled={loadingAnalytics}
              onClick={() => void runFilterQuery()}
              aria-label={ext.analyticsCenter.heading}
              className="btn-gold-luxury inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loadingAnalytics ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{ext.analyticsCenter.refreshBtn}</span>
            </button>
          </div>
        </div>

        {preset === 'custom' && (
          <div className="mt-3 flex flex-wrap items-end gap-3 border-t border-[#E2DED5] pt-3 dark:border-white/[0.08]">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-[#A3A3A3]">
                {ext.analyticsCenter.fromDateLabel}
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="mt-1 min-h-[40px] rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 font-mono text-xs text-slate-900 focus:border-[#F5C518] focus:outline-none dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-[#A3A3A3]">
                {ext.analyticsCenter.toDateLabel}
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="mt-1 min-h-[40px] rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 font-mono text-xs text-slate-900 focus:border-[#F5C518] focus:outline-none dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
              />
            </div>
            <button
              type="button"
              disabled={loadingAnalytics}
              onClick={() => void runFilterQuery({ preset: 'custom', startDate, endDate })}
              className="btn-gold-luxury inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl px-4 text-xs"
            >
              <Filter className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{ext.analyticsCenter.presetCustom}</span>
            </button>
          </div>
        )}
      </div>

      {/* 16 KPI Grid */}
      {kpis && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-4">
          {kpiCards.map((kpi, idx) => (
            <div
              key={`${kpi.label}-${idx}`}
              className="luxury-card rounded-2xl p-4"
            >
              <p className="truncate text-[11px] font-medium text-slate-500 dark:text-[#A3A3A3]">
                {kpi.label}
              </p>
              <p className="mt-1.5 font-mono text-lg font-bold tabular-nums text-slate-950 dark:text-[#FFFFFF]">
                {kpi.value}
              </p>
              {kpi.sub && (
                <p className="mt-0.5 font-mono text-[11px] tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                  {kpi.sub}
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {!hasAnyActivity && analyticsData && (
        <div className="luxury-card rounded-2xl p-6 text-center">
          <p className="font-display text-sm font-bold text-slate-900 dark:text-[#FFFFFF]">
            {ext.analyticsCenter.emptyDataTitle}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-[#A3A3A3]">
            {ext.analyticsCenter.emptyDataBody}
          </p>
        </div>
      )}

      {/* Traceable Deterministic Insights */}
      {analyticsData && (
        <section className="luxury-card rounded-2xl p-5">
          <h3 className="font-display text-sm font-bold text-slate-950 dark:text-[#FFFFFF]">
            {ext.analyticsCenter.insightsHeading}
          </h3>
          {analyticsData.insights.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500 dark:text-[#A3A3A3]">
              {ext.analyticsCenter.noInsightsNote}
            </p>
          ) : (
            <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {analyticsData.insights.map((ins) => {
                const title = ext.analyticsCenter.insightTitles[ins.code] ?? ins.code;
                const rawBody = ext.analyticsCenter.insightBodies[ins.code] ?? '';
                const localizedParams = { ...(ins.params ?? {}) };
                if (typeof localizedParams.title === 'string') {
                  localizedParams.title = localizeRewardTitle('', localizedParams.title, locale);
                }
                const body = interpolateTemplate(rawBody, localizedParams);
                const Icon =
                  ins.severity === 'attention'
                    ? AlertTriangle
                    : ins.severity === 'positive'
                    ? TrendingUp
                    : Info;
                const tone =
                  ins.severity === 'attention'
                    ? 'border-[#F5C518]/35 bg-[#D4AF37]/10 text-slate-900 dark:border-[#F5C518]/30 dark:bg-[#171307]/80 dark:text-[#FFE26A]'
                    : ins.severity === 'positive'
                    ? 'border-[#F5C518]/40 bg-[#D4AF37]/10 text-slate-900 dark:border-[#F5C518]/35 dark:bg-[#181408]/90 dark:text-[#FFFFFF]'
                    : 'border-[#E2DED5] bg-[#F7F6F2] text-slate-800 dark:border-white/[0.08] dark:bg-[#0A0A0A] dark:text-[#A3A3A3]';
                return (
                  <div key={ins.id} className={`rounded-xl border p-3.5 ${tone}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                        <Icon className="h-3.5 w-3.5 shrink-0 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
                        <span>{title}</span>
                      </span>
                      <span className="font-mono text-xs font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                        {ins.metricValue}
                      </span>
                    </div>
                    <p className="mt-1 text-xs opacity-90">{body}</p>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* 12 Real-Data Charts Grid */}
      {charts && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <ChartCard
            title={ext.analyticsCenter.chartFocusOverTime}
            emptyLabel={ext.analyticsCenter.emptyDataTitle}
            isEmpty={charts.focusMinutesOverTime.every((d) => d.minutes === 0)}
          >
            <AreaLineChart
              data={charts.focusMinutesOverTime.map((d) => ({
                label: shortDateLabel(d.date),
                primary: d.minutes,
                secondary: d.interruptions,
              }))}
              primaryLabel={ext.orgAnalytics.minutesUnit}
              secondaryLabel={ext.personalAnalytics.interruptionsLabel}
              unit={` ${ext.dashboard.minuteShort}`}
            />
          </ChartCard>

          <ChartCard
            title={ext.analyticsCenter.chartActiveUsers}
            emptyLabel={ext.analyticsCenter.emptyDataTitle}
            isEmpty={charts.activeUsersOverTime.every((d) => d.activeUsers === 0)}
          >
            <AreaLineChart
              data={charts.activeUsersOverTime.map((d) => ({
                label: shortDateLabel(d.date),
                primary: d.activeUsers,
              }))}
              primaryLabel={ext.orgAnalytics.activeUsers}
              strokeColor="#E8D59A"
            />
          </ChartCard>

          <ChartCard
            title={ext.analyticsCenter.chartTasksCreatedCompleted}
            emptyLabel={ext.analyticsCenter.emptyDataTitle}
            isEmpty={charts.tasksCreatedVsCompleted.every(
              (d) => d.created === 0 && d.completed === 0
            )}
          >
            <GroupedBarChart
              data={charts.tasksCreatedVsCompleted.map((d) => ({
                label: shortDateLabel(d.date),
                primary: d.created,
                secondary: d.completed,
              }))}
              primaryLabel={ext.analyticsCenter.kpiTasksCreated}
              secondaryLabel={ext.analyticsCenter.kpiTasksCompleted}
            />
          </ChartCard>

          <ChartCard
            title={ext.analyticsCenter.chartTaskStatus}
            emptyLabel={ext.analyticsCenter.emptyDataTitle}
            isEmpty={charts.taskStatusDistribution.every((d) => d.count === 0)}
          >
            <DonutBreakdownChart
              segments={charts.taskStatusDistribution.map((d) => ({
                label: localizeStatus(d.status, locale),
                value: d.count,
              }))}
            />
          </ChartCard>

          <ChartCard
            title={ext.analyticsCenter.chartFocusByGroup}
            emptyLabel={ext.analyticsCenter.emptyDataTitle}
            isEmpty={charts.focusSessionsByGroup.every((d) => d.minutes === 0)}
          >
            <HorizontalBarChart
              items={charts.focusSessionsByGroup.map((g) => ({
                label: g.name,
                value: g.minutes,
                secondaryText: `${g.sessions} ${ext.analyticsCenter.kpiCompletedSessions}`,
              }))}
              unit={` ${ext.dashboard.minuteShort}`}
            />
          </ChartCard>

          <ChartCard
            title={ext.analyticsCenter.chartCompletionByGroup}
            emptyLabel={ext.analyticsCenter.emptyDataTitle}
            isEmpty={charts.taskCompletionByGroup.every((d) => d.total === 0)}
          >
            <HorizontalBarChart
              items={charts.taskCompletionByGroup.map((g) => ({
                label: g.name,
                value: g.ratePct,
                secondaryText: `${g.completed}/${g.total}`,
              }))}
              unit="%"
              barColor="#E8D59A"
            />
          </ChartCard>

          <ChartCard
            title={ext.analyticsCenter.chartCoinsFlow}
            emptyLabel={ext.analyticsCenter.emptyDataTitle}
            isEmpty={charts.coinsEarnedVsSpent.every((d) => d.earned === 0 && d.spent === 0)}
          >
            <GroupedBarChart
              data={charts.coinsEarnedVsSpent.map((d) => ({
                label: shortDateLabel(d.date),
                primary: d.earned,
                secondary: d.spent,
              }))}
              primaryLabel={ext.personalAnalytics.coinsEarnedWeekLabel}
              secondaryLabel={ext.personalAnalytics.coinsSpentWeekLabel}
              primaryColor="#F5C518"
              secondaryColor="#A3A3A3"
            />
          </ChartCard>

          <ChartCard
            title={ext.analyticsCenter.chartPopularRewards}
            emptyLabel={ext.analyticsCenter.emptyDataTitle}
            isEmpty={charts.popularRewards.length === 0}
          >
            <HorizontalBarChart
              items={charts.popularRewards.map((r) => ({
                label: localizeRewardTitle('', r.title, locale),
                value: r.count,
                secondaryText: `${r.coinsSpent} ${ext.store.coinsUnit}`,
              }))}
              barColor="#F5C518"
            />
          </ChartCard>

          <ChartCard
            title={ext.analyticsCenter.chartRedemptionStatus}
            emptyLabel={ext.analyticsCenter.emptyDataTitle}
            isEmpty={charts.redemptionStatusBreakdown.every((s) => s.count === 0)}
          >
            <DonutBreakdownChart
              segments={charts.redemptionStatusBreakdown.map((s) => ({
                label: localizeStatus(s.status, locale),
                value: s.count,
              }))}
            />
          </ChartCard>

          <ChartCard
            title={ext.analyticsCenter.chartDurationDistribution}
            emptyLabel={ext.analyticsCenter.emptyDataTitle}
            isEmpty={charts.focusDurationDistribution.every((b) => b.count === 0)}
          >
            <GroupedBarChart
              data={charts.focusDurationDistribution.map((b) => ({
                label: b.bucket,
                primary: b.count,
              }))}
              primaryLabel={ext.analyticsCenter.kpiCompletedSessions}
              primaryColor="#F5C518"
            />
          </ChartCard>

          <ChartCard
            title={ext.analyticsCenter.chartBreakActivity}
            emptyLabel={ext.analyticsCenter.emptyDataTitle}
            isEmpty={charts.breakActivityOverTime.every(
              (b) => b.breakMinutes === 0 && b.breakSessions === 0
            )}
          >
            <AreaLineChart
              data={charts.breakActivityOverTime.map((b) => ({
                label: shortDateLabel(b.date),
                primary: b.breakMinutes,
                secondary: b.breakSessions,
              }))}
              primaryLabel={ext.orgAnalytics.minutesUnit}
              secondaryLabel={ext.analyticsCenter.kpiCompletedSessions}
              strokeColor="#FFE26A"
              secondaryColor="#C9A227"
            />
          </ChartCard>

          <ChartCard
            title={ext.analyticsCenter.chartWeekdayHeatmap}
            emptyLabel={ext.analyticsCenter.emptyDataTitle}
            isEmpty={charts.weekdayActivityHeatmap.every(
              (d) => d.minutes === 0 && d.tasksCompleted === 0
            )}
          >
            <WeekdayActivityChart
              days={charts.weekdayActivityHeatmap}
              weekdayLabels={ext.analyticsCenter.weekdayShort}
              unit={ext.dashboard.minuteShort}
              sessionUnit={locale === 'he' ? ' מפ׳' : locale === 'ka' ? ' ს' : 's'}
              taskUnit={locale === 'he' ? ' מש׳' : locale === 'ka' ? ' დ' : 't'}
            />
          </ChartCard>
        </div>
      )}

      {/* Corporate Benefits & Incentives Analytics (Strictly Organization-Scoped) */}
      {benefitsData && (
        <section className="luxury-card rounded-2xl p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold text-slate-950 dark:text-[#FFFFFF]">
                {locale === 'he'
                  ? 'אנליטיקת הטבות ותמריצים ארגונית'
                  : locale === 'ka'
                  ? 'კორპორაციული ბენეფიტების და წახალისების ანალიტიკა'
                  : 'Corporate Benefits & Incentives Analytics'}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-[#A3A3A3]">
                {locale === 'he'
                  ? 'נתוני מימוש אמיתיים בלבד — התחייבויות כספיות מוצגות אך ורק כאשר הוזנה עלות מעסיק בפועל.'
                  : locale === 'ka'
                  ? 'მხოლოდ რეალური მოთხოვნების მონაცემები — ფინანსური ვალდებულებები ჩანს მხოლოდ დაფიქსირებული ხარჯების არსებობისას.'
                  : 'Derived strictly from real claim records — financial liabilities display only when actual employer costs are recorded.'}
              </p>
            </div>
            <span className="font-mono text-xs font-semibold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
              {benefitsData.totalRedemptions}{' '}
              {locale === 'he' ? 'מימושים' : locale === 'ka' ? 'მოთხოვნა' : 'claims'}
              {benefitsData.pendingApprovalCount > 0
                ? ` · ${benefitsData.pendingApprovalCount} ${
                    locale === 'he'
                      ? 'ממתינים לאישור'
                      : locale === 'ka'
                      ? 'ელოდება დამტკიცებას'
                      : 'pending approval'
                  }`
                : ''}
            </span>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-[#E2DED5] bg-[#F7F6F2]/70 p-3.5 dark:border-white/[0.08] dark:bg-[#0A0A0A]">
              <p className="text-[11px] font-medium text-slate-500 dark:text-[#A3A3A3]">
                {locale === 'he'
                  ? 'סה״כ מימושים (מאושר / ממתין)'
                  : locale === 'ka'
                  ? 'სულ მოთხოვნები (დასრულებული / მოლოდინში)'
                  : 'Total Benefit Claims'}
              </p>
              <p className="mt-1 font-mono text-xl font-extrabold tabular-nums text-slate-950 dark:text-[#FFFFFF]">
                {benefitsData.totalRedemptions}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                {benefitsData.fulfilledCount}{' '}
                {locale === 'he' ? 'הושלמו' : locale === 'ka' ? 'დასრულებული' : 'fulfilled'} ·{' '}
                {benefitsData.pendingApprovalCount}{' '}
                {locale === 'he' ? 'ממתינים' : locale === 'ka' ? 'მოლოდინში' : 'pending'}
              </p>
            </div>

            <div className="rounded-xl border border-[#E2DED5] bg-[#F7F6F2]/70 p-3.5 dark:border-white/[0.08] dark:bg-[#0A0A0A]">
              <p className="text-[11px] font-medium text-slate-500 dark:text-[#A3A3A3]">
                {locale === 'he'
                  ? 'FocusCoins שמומשו'
                  : locale === 'ka'
                  ? 'გამოყენებული FocusCoins'
                  : 'FocusCoins Claimed'}
              </p>
              <p className="mt-1 font-mono text-xl font-extrabold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                {benefitsData.totalCoinsRedeemed.toLocaleString()}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                {benefitsData.cancelledOrRejectedCount}{' '}
                {locale === 'he' ? 'בוטלו / נדחו' : locale === 'ka' ? 'გაუქმებული / უარყოფილი' : 'cancelled / declined'}
              </p>
            </div>

            <div className="rounded-xl border border-[#E2DED5] bg-[#F7F6F2]/70 p-3.5 dark:border-white/[0.08] dark:bg-[#0A0A0A]">
              <p className="text-[11px] font-medium text-slate-500 dark:text-[#A3A3A3]">
                {locale === 'he'
                  ? 'התחייבויות כספיות מתועדות'
                  : locale === 'ka'
                  ? 'დაფიქსირებული ფინანსური ვალდებულებები'
                  : 'Recorded Monetary Liabilities'}
              </p>
              <p className="mt-1 font-mono text-xl font-extrabold tabular-nums text-slate-950 dark:text-[#FFFFFF]">
                {benefitsData.hasRecordedFinancialCosts
                  ? `$${benefitsData.outstandingLiabilitiesUsd.toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}`
                  : '—'}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                {benefitsData.hasRecordedFinancialCosts
                  ? `${
                      locale === 'he' ? 'מומש בפועל:' : locale === 'ka' ? 'გაცემული:' : 'Fulfilled:'
                    } $${benefitsData.fulfilledSpendUsd.toFixed(2)}`
                  : locale === 'he'
                  ? 'לא הוזנו עלויות כספיות'
                  : locale === 'ka'
                  ? 'ფინანსური ხარჯები არ არის დაფიქსირებული'
                  : 'No monetary costs recorded'}
              </p>
            </div>

            <div className="rounded-xl border border-[#E2DED5] bg-[#F7F6F2]/70 p-3.5 dark:border-white/[0.08] dark:bg-[#0A0A0A]">
              <p className="text-[11px] font-medium text-slate-500 dark:text-[#A3A3A3]">
                {locale === 'he'
                  ? 'ניצול תקציב חודשי'
                  : locale === 'ka'
                  ? 'ყოველთვიური ბიუჯეტის ათვისება'
                  : 'Monthly Budget Utilization'}
              </p>
              <p className="mt-1 font-mono text-xl font-extrabold tabular-nums text-slate-950 dark:text-[#FFFFFF]">
                {benefitsData.budgetUtilizationPct !== null
                  ? `${benefitsData.budgetUtilizationPct}%`
                  : '—'}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                {benefitsData.monthlyCashBudgetUsd
                  ? `${locale === 'he' ? 'תקרה:' : locale === 'ka' ? 'ლიმიტი:' : 'Cap:'} $${benefitsData.monthlyCashBudgetUsd.toLocaleString()}`
                  : locale === 'he'
                  ? 'לא הוגדרה תקרת תקציב'
                  : locale === 'ka'
                  ? 'ბიუჯეტის ლიმიტი არ არის მითითებული'
                  : 'No monthly cap configured'}
              </p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
            {/* Popular Corporate Benefits */}
            <div className="rounded-xl border border-[#E2DED5] bg-[#F7F6F2]/50 p-4 dark:border-white/[0.08] dark:bg-[#0A0A0A]">
              <h4 className="text-xs font-bold text-slate-900 dark:text-[#FFFFFF]">
                {locale === 'he'
                  ? 'ההטבות המבוקשות ביותר'
                  : locale === 'ka'
                  ? 'ყველაზე მოთხოვნადი ბენეფიტები'
                  : 'Most Claimed Corporate Benefits'}
              </h4>
              {benefitsData.mostPopularBenefits.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500 dark:text-[#A3A3A3]">
                  {ext.analyticsCenter.emptyDataTitle}
                </p>
              ) : (
                <ul className="mt-2.5 divide-y divide-[#E2DED5] dark:divide-white/[0.06]">
                  {benefitsData.mostPopularBenefits.slice(0, 5).map((item) => (
                    <li key={item.rewardId} className="flex items-center justify-between gap-2 py-2 text-xs">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900 dark:text-[#FFFFFF]">
                          {localizeRewardTitle(item.rewardId, item.title, locale)}
                        </p>
                        <p className="truncate text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                          {localizeCategory(item.category, locale)} ·{' '}
                          {localizeBenefitType(item.benefitType, locale)}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                        {item.claimCount}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Department Participation */}
            <div className="rounded-xl border border-[#E2DED5] bg-[#F7F6F2]/50 p-4 dark:border-white/[0.08] dark:bg-[#0A0A0A]">
              <h4 className="text-xs font-bold text-slate-900 dark:text-[#FFFFFF]">
                {locale === 'he'
                  ? 'השתתפות לפי מחלקה / צוות'
                  : locale === 'ka'
                  ? 'ჩართულობა დეპარტამენტების მიხედვით'
                  : 'Department-Level Participation'}
              </h4>
              {benefitsData.departmentParticipation.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500 dark:text-[#A3A3A3]">
                  {ext.analyticsCenter.emptyDataTitle}
                </p>
              ) : (
                <ul className="mt-2.5 divide-y divide-[#E2DED5] dark:divide-white/[0.06]">
                  {benefitsData.departmentParticipation.map((dept) => (
                    <li
                      key={dept.structureId ?? dept.structureName}
                      className="flex items-center justify-between gap-2 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900 dark:text-[#FFFFFF]">
                          {dept.structureName}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                          {dept.uniqueClaimants}{' '}
                          {locale === 'he' ? 'עובדים' : locale === 'ka' ? 'თანამშრომელი' : 'employees'} ·{' '}
                          {dept.claimCount}{' '}
                          {locale === 'he' ? 'מימושים' : locale === 'ka' ? 'მოთხოვნა' : 'claims'}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                        {dept.coinsSpent.toLocaleString()}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Funding Classification Breakdown */}
            <div className="rounded-xl border border-[#E2DED5] bg-[#F7F6F2]/50 p-4 dark:border-white/[0.08] dark:bg-[#0A0A0A]">
              <h4 className="text-xs font-bold text-slate-900 dark:text-[#FFFFFF]">
                {locale === 'he'
                  ? 'פילוח לפי סוג מימון'
                  : locale === 'ka'
                  ? 'დაფინანსების ტიპების განაწილება'
                  : 'Claims by Funding Type'}
              </h4>
              <ul className="mt-2.5 divide-y divide-[#E2DED5] dark:divide-white/[0.06]">
                {benefitsData.fundingTypeBreakdown.map((row) => (
                  <li key={row.benefitType} className="flex items-center justify-between gap-2 py-2 text-xs">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900 dark:text-[#FFFFFF]">
                        {localizeBenefitType(row.benefitType, locale)}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                        {row.coinsSpent.toLocaleString()} {ext.store.coinsUnit}
                        {row.recordedCostUsd > 0 ? ` · $${row.recordedCostUsd.toFixed(2)}` : ''}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                      {row.count}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* Enterprise Executive Analytics Summary */}
      {hasEnterpriseAnalytics && analyticsData?.enterpriseAnalyticsSummary && (
        <section className="luxury-card-gold rounded-2xl p-5 sm:p-6">
          <h3 className="font-display text-base font-bold text-slate-950 dark:text-[#FFE26A]">
            {locale === 'he'
              ? 'סיכום אנליטיקה וממשל Enterprise'
              : locale === 'ka'
              ? 'Enterprise ანალიტიკა და მართვის შეჯამება'
              : 'Enterprise Intelligence & Governance Summary'}
          </h3>
          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="rounded-xl border border-[#E2DED5] bg-[#F7F6F2]/75 p-4 dark:border-white/[0.1] dark:bg-[#0A0A0A]">
              <p className="text-xs font-bold text-slate-900 dark:text-[#FFFFFF]">
                {locale === 'he' ? 'השוואת סניפים ומחלקות' : locale === 'ka' ? 'ფილიალების შედარება' : 'Branch & Unit Comparison'}
              </p>
              <ul className="mt-2.5 divide-y divide-[#E2DED5] text-xs dark:divide-white/[0.06]">
                {analyticsData.enterpriseAnalyticsSummary.branchComparison.slice(0, 5).map((b) => (
                  <li key={b.structureId} className="flex items-center justify-between gap-2 py-1.5">
                    <span className="truncate text-slate-700 dark:text-[#E5E5E5]">{b.name}</span>
                    <span className="font-mono font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                      {b.focusMinutes}m · {b.taskCompletionRatePct}%
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-[#E2DED5] bg-[#F7F6F2]/75 p-4 dark:border-white/[0.1] dark:bg-[#0A0A0A]">
              <p className="text-xs font-bold text-slate-900 dark:text-[#FFFFFF]">
                {locale === 'he' ? 'יעדי SLA ותמיכה' : locale === 'ka' ? 'SLA კონფიგურაცია' : 'Configured Enterprise SLA'}
              </p>
              {analyticsData.enterpriseAnalyticsSummary.slaConfig ? (
                <div className="mt-2 space-y-1 text-xs text-slate-700 dark:text-[#CFCFCF]">
                  <p className="font-mono font-bold text-[#8B6D1B] dark:text-[#FFE26A]">
                    {analyticsData.enterpriseAnalyticsSummary.slaConfig.uptimeCommitmentPct}% Uptime ·{' '}
                    {analyticsData.enterpriseAnalyticsSummary.slaConfig.responseTargetHours}h SLA
                  </p>
                  <p>{analyticsData.enterpriseAnalyticsSummary.slaConfig.dedicatedSupportChannel}</p>
                  <p className="font-mono text-[11px] opacity-80">
                    {analyticsData.enterpriseAnalyticsSummary.slaConfig.escalationEmail}
                  </p>
                </div>
              ) : (
                <p className="mt-2 text-xs text-slate-500 dark:text-[#A3A3A3]">
                  {locale === 'he' ? 'SLA מותאם לא הוגדר עדיין.' : locale === 'ka' ? 'SLA არ არის კონფიგურირებული.' : 'Custom SLA not configured yet.'}
                </p>
              )}
            </div>

            <div className="rounded-xl border border-[#E2DED5] bg-[#F7F6F2]/75 p-4 dark:border-white/[0.1] dark:bg-[#0A0A0A]">
              <p className="text-xs font-bold text-slate-900 dark:text-[#FFFFFF]">
                {locale === 'he' ? 'תקציבים מחלקתיים פעילים' : locale === 'ka' ? 'დეპარტამენტების ბიუჯეტები' : 'Department Budgets'}
              </p>
              {analyticsData.enterpriseAnalyticsSummary.departmentBudgets.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500 dark:text-[#A3A3A3]">
                  {locale === 'he' ? 'לא הוגדרו תקציבים מחלקתיים.' : locale === 'ka' ? 'ბიუჯეტები არ არის დამატებული.' : 'No department budgets configured yet.'}
                </p>
              ) : (
                <ul className="mt-2.5 divide-y divide-[#E2DED5] text-xs dark:divide-white/[0.06]">
                  {analyticsData.enterpriseAnalyticsSummary.departmentBudgets.slice(0, 5).map((dbud) => (
                    <li key={dbud.id} className="flex items-center justify-between gap-2 py-1.5">
                      <span className="truncate text-slate-700 dark:text-[#E5E5E5]">{dbud.structureName}</span>
                      <span className="font-mono font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                        {dbud.monthlyCoinBudget.toLocaleString()} FC
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
