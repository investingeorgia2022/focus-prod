import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Download,
  Lock,
  RefreshCw,
  Settings2,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { useFocusApp } from '../../context/FocusAppContext';
import { useI18n } from '../../i18n/I18nContext';
import { THREE_MODULES_COPY } from '../../i18n/threeModulesCopy';
import { roiApi } from '../../services/threeModulesApiClient';
import type {
  BusinessRoiDashboardPayload,
  RoiPeriodGranularity,
} from '../../server/threeModulesTypes';
import { formatDurationDHM } from '../goals/goalFormatters';

const ROI_ALLOWED_ROLES = new Set([
  'work:owner',
  'work:admin',
  'work:branch_admin',
  'work:manager',
  'school:admin',
  'school:branch_admin',
]);

function formatMoney(value: number | null, currency: string): string {
  if (value === null || !Number.isFinite(value)) return '—';
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(value);
  } catch {
    return `${currency} ${value.toLocaleString()}`;
  }
}

export function BusinessRoiView() {
  const { locale } = useI18n();
  const c = THREE_MODULES_COPY[locale];
  const { workspace } = useFocusApp();
  const role = workspace?.currentUser.role ?? 'work:employee';
  const isPlatformOwner = role === 'platform:platform_admin';
  const canAccess = ROI_ALLOWED_ROLES.has(role);

  const [period, setPeriod] = useState<RoiPeriodGranularity>('monthly');
  const [data, setData] = useState<BusinessRoiDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exportBusy, setExportBusy] = useState<string | null>(null);

  const [editOpen, setEditOpen] = useState(false);
  const [formCurrency, setFormCurrency] = useState('USD');
  const [formValuePerGoal, setFormValuePerGoal] = useState('');
  const [formHourly, setFormHourly] = useState('');
  const [formOpCost, setFormOpCost] = useState('0');
  const [formRewardOverride, setFormRewardOverride] = useState('');
  const [formSubOverride, setFormSubOverride] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!canAccess || isPlatformOwner) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await roiApi.getDashboard(period);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load ROI dashboard.');
    } finally {
      setLoading(false);
    }
  }, [period, canAccess, isPlatformOwner]);

  useEffect(() => {
    void load();
  }, [load]);

  const openAssumptions = () => {
    if (!data) return;
    setFormCurrency(data.assumptions.currency);
    setFormValuePerGoal(
      data.assumptions.estimatedValuePerCompletedGoal !== null
        ? String(data.assumptions.estimatedValuePerCompletedGoal)
        : ''
    );
    setFormHourly(
      data.assumptions.hourlyLaborValue !== null ? String(data.assumptions.hourlyLaborValue) : ''
    );
    setFormOpCost(String(data.assumptions.monthlyOperationalCost ?? 0));
    setFormRewardOverride(
      data.assumptions.monthlyRewardCostOverride !== null
        ? String(data.assumptions.monthlyRewardCostOverride)
        : ''
    );
    setFormSubOverride(
      data.assumptions.monthlySubscriptionCostOverride !== null
        ? String(data.assumptions.monthlySubscriptionCostOverride)
        : ''
    );
    setFormNotes(data.assumptions.notes ?? '');
    setEditOpen(true);
  };

  const handleSaveAssumptions = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await roiApi.updateAssumptions({
        currency: formCurrency.trim().toUpperCase(),
        estimatedValuePerCompletedGoal: formValuePerGoal.trim() === '' ? null : Number(formValuePerGoal),
        hourlyLaborValue: formHourly.trim() === '' ? null : Number(formHourly),
        monthlyOperationalCost: Number(formOpCost) || 0,
        monthlyRewardCostOverride:
          formRewardOverride.trim() === '' ? null : Number(formRewardOverride),
        monthlySubscriptionCostOverride:
          formSubOverride.trim() === '' ? null : Number(formSubOverride),
        notes: formNotes.trim(),
      });
      setEditOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save assumptions.');
    } finally {
      setSaving(false);
    }
  };

  const handleExport = async (format: 'csv' | 'excel') => {
    setExportBusy(format);
    setError(null);
    try {
      await roiApi.downloadExport(period, format);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExportBusy(null);
    }
  };

  if (isPlatformOwner || !canAccess) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="luxury-card rounded-2xl border border-[#F5C518]/30 p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#D4AF37]/15 text-[#8B6D1B] dark:text-[#FFE26A]">
            <Lock className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="font-display mt-4 text-xl font-bold text-slate-950 dark:text-white">
            {isPlatformOwner ? c.common.privacyWallTitle : c.common.restrictedTitle}
          </h2>
          <p className="mx-auto mt-2 max-w-xl text-sm text-slate-600 dark:text-[#A3A3A3]">
            {isPlatformOwner ? c.common.privacyWallBody : c.common.restrictedBody}
          </p>
        </div>
      </div>
    );
  }

  const maxGoalsInSeries = Math.max(
    1,
    ...(data?.series.map((s) => Math.max(s.goalsAssigned, s.goalsCompletedApproved)) ?? [1])
  );

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-[#E2DED5] pb-5 dark:border-white/[0.08] lg:flex-row lg:items-end">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <BarChart3 className="h-5 w-5 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-3xl">
              {c.roi.title}
            </h1>
            {data?.isTeamScoped && (
              <span className="rounded-md border border-[#F5C518]/40 bg-[#D4AF37]/10 px-2 py-0.5 text-[11px] font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
                {c.common.teamScopedBadge}
              </span>
            )}
          </div>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-[#A3A3A3]">{c.roi.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-[#E2DED5] bg-[#FAF9F6] p-1 dark:border-white/[0.1] dark:bg-white/[0.03]">
            {(['monthly', 'quarterly', 'yearly'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  period === p
                    ? 'btn-gold-luxury'
                    : 'text-slate-600 hover:text-slate-950 dark:text-[#A3A3A3] dark:hover:text-white'
                }`}
              >
                {c.roi.periods[p]}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void handleExport('csv')}
            disabled={exportBusy !== null}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#E2DED5] px-3 text-xs font-semibold text-slate-800 hover:border-[#F5C518]/50 dark:border-white/[0.12] dark:text-white"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{c.roi.exportCsv}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleExport('excel')}
            disabled={exportBusy !== null}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#E2DED5] px-3 text-xs font-semibold text-slate-800 hover:border-[#F5C518]/50 dark:border-white/[0.12] dark:text-white"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{c.roi.exportExcel}</span>
          </button>

          {data?.canEditAssumptions && (
            <button
              type="button"
              onClick={openAssumptions}
              className="btn-gold-luxury inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 text-xs"
            >
              <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{c.roi.editAssumptions}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void load()}
            aria-label={c.common.refresh}
            className="inline-flex min-h-[38px] items-center rounded-xl border border-[#E2DED5] px-2.5 text-slate-700 hover:border-[#F5C518]/50 dark:border-white/[0.12] dark:text-white"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && !data ? (
        <div className="luxury-card rounded-2xl p-10 text-center text-sm text-slate-500 dark:text-[#A3A3A3]">
          {c.common.loading}
        </div>
      ) : data ? (
        <>
          {/* Insufficient Data Banner */}
          {data.current.insufficientData && (
            <div className="rounded-2xl border border-amber-500/45 bg-amber-50 p-4 dark:border-amber-500/35 dark:bg-amber-950/30">
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-300" />
                <div>
                  <p className="text-sm font-bold text-amber-900 dark:text-amber-200">
                    {c.common.insufficientData}
                  </p>
                  <p className="mt-1 text-xs text-amber-800 dark:text-amber-200/90">
                    {c.roi.insufficientBanner}
                  </p>
                  <ul className="mt-2 list-disc space-y-1 ps-5 text-xs text-amber-800 dark:text-amber-200/90">
                    {data.current.missingRequirements.map((m) => (
                      <li key={m}>{c.roi.missingLabels[m] ?? m}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}

          {/* Measured Operational Results */}
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                {c.roi.sections.measuredTitle}
              </h2>
              <span className="rounded border border-emerald-500/40 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                {c.common.measuredBadge}
              </span>
              <span className="text-xs text-slate-500 dark:text-[#A3A3A3]">
                {data.current.label} {c.roi.sections.vsPrevious} ({data.previous.label})
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <div className="luxury-card rounded-2xl p-4">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-[#A3A3A3]">
                  {c.roi.kpis.goalsAssigned}
                </p>
                <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
                  {data.current.goalsAssigned}
                </p>
                <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-[#A3A3A3]">
                  {data.comparison.goalsAssignedDelta >= 0 ? '+' : ''}
                  {data.comparison.goalsAssignedDelta}
                </p>
              </div>
              <div className="luxury-card rounded-2xl p-4">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-[#A3A3A3]">
                  {c.roi.kpis.goalsCompleted}
                </p>
                <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
                  {data.current.goalsCompletedApproved}
                </p>
                <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-[#A3A3A3]">
                  {data.comparison.goalsCompletedDelta >= 0 ? '+' : ''}
                  {data.comparison.goalsCompletedDelta}
                </p>
              </div>
              <div className="luxury-card rounded-2xl p-4">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-[#A3A3A3]">
                  {c.roi.kpis.completionRate}
                </p>
                <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                  {data.current.goalCompletionRatePct !== null
                    ? `${data.current.goalCompletionRatePct}%`
                    : '—'}
                </p>
                <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-[#A3A3A3]">
                  {data.comparison.completionRateDeltaPct !== null
                    ? `${data.comparison.completionRateDeltaPct >= 0 ? '+' : ''}${data.comparison.completionRateDeltaPct}%`
                    : '—'}
                </p>
              </div>
              <div className="luxury-card rounded-2xl p-4">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-[#A3A3A3]">
                  {c.roi.kpis.avgCompletionTime}
                </p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-950 dark:text-white">
                  {data.current.averageCompletionSeconds !== null
                    ? formatDurationDHM(data.current.averageCompletionSeconds, c.common)
                    : '—'}
                </p>
              </div>
              <div className="luxury-card rounded-2xl p-4">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-[#A3A3A3]">
                  {c.roi.kpis.timeImprovement}
                </p>
                <p className="mt-1 flex items-center gap-1 font-mono text-xl font-bold tabular-nums">
                  {data.comparison.completionTimeImprovementPct !== null ? (
                    <>
                      {data.comparison.completionTimeImprovementPct >= 0 ? (
                        <TrendingUp className="h-4 w-4 text-emerald-500" />
                      ) : (
                        <TrendingDown className="h-4 w-4 text-rose-500" />
                      )}
                      <span
                        className={
                          data.comparison.completionTimeImprovementPct >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }
                      >
                        {Math.abs(data.comparison.completionTimeImprovementPct)}%
                      </span>
                    </>
                  ) : (
                    <span className="text-slate-400">—</span>
                  )}
                </p>
                {data.comparison.completionTimeImprovementPct !== null && (
                  <p className="mt-0.5 text-[10px] text-slate-500 dark:text-[#A3A3A3]">
                    {data.comparison.completionTimeImprovementPct >= 0 ? c.roi.faster : c.roi.slower}
                  </p>
                )}
              </div>
              <div className="luxury-card rounded-2xl p-4">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-[#A3A3A3]">
                  {c.roi.kpis.coinsAwarded}
                </p>
                <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                  {data.current.totalFocusCoinsAwarded.toLocaleString()}
                </p>
              </div>
            </div>
          </section>

          {/* Financial Breakdown & Estimated ROI */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                {c.roi.sections.estimatesTitle}
              </h2>
              <span className="rounded border border-[#F5C518]/45 bg-[#D4AF37]/15 px-2 py-0.5 text-[10px] font-bold text-[#8B6D1B] dark:text-[#FFE26A]">
                {c.common.estimateBadge}
              </span>
              <span className="font-mono text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                {c.roi.formulaHint}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <div className="luxury-card rounded-2xl p-4">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-[#A3A3A3]">
                  {c.roi.kpis.rewardsValue}
                </p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-950 dark:text-white">
                  {formatMoney(data.current.approvedRewardsMonetaryValue, data.currency)}
                </p>
                <p className="mt-0.5 text-[10px] text-slate-500 dark:text-[#A3A3A3]">
                  {c.roi.sourceLabels[data.current.approvedRewardsSource] ?? ''}
                </p>
              </div>
              <div className="luxury-card rounded-2xl p-4">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-[#A3A3A3]">
                  {c.roi.kpis.subscriptionCost}
                </p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-950 dark:text-white">
                  {formatMoney(data.current.subscriptionCost, data.currency)}
                </p>
                <p className="mt-0.5 text-[10px] text-slate-500 dark:text-[#A3A3A3]">
                  {c.roi.sourceLabels[data.current.subscriptionCostSource] ?? ''}
                </p>
              </div>
              <div className="luxury-card rounded-2xl p-4">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-[#A3A3A3]">
                  {c.roi.kpis.totalCosts}
                </p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-950 dark:text-white">
                  {formatMoney(data.current.totalFocusCosts, data.currency)}
                </p>
              </div>
              <div className="luxury-card rounded-2xl p-4">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-[#A3A3A3]">
                  {c.roi.kpis.estimatedValue}
                </p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatMoney(data.current.estimatedBusinessValue, data.currency)}
                </p>
              </div>
              <div className="luxury-card-gold col-span-2 rounded-2xl p-4 lg:col-span-1">
                <p className="text-[11px] font-bold text-[#8B6D1B] dark:text-[#FFE26A]">
                  {c.roi.kpis.estimatedRoi}
                </p>
                <p className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-slate-950 dark:text-white">
                  {data.current.estimatedRoiPct !== null
                    ? `${data.current.estimatedRoiPct >= 0 ? '+' : ''}${data.current.estimatedRoiPct}%`
                    : c.common.insufficientData}
                </p>
              </div>
            </div>
          </section>

          {/* 6-Period SVG Bar Chart */}
          <section className="luxury-card rounded-2xl p-5">
            <h3 className="font-display text-sm font-bold text-slate-950 dark:text-white">
              {c.roi.sections.trendChartTitle}
            </h3>
            <div className="mt-4 grid grid-cols-6 items-end gap-2 sm:gap-4" aria-label={c.roi.sections.trendChartTitle}>
              {data.series.map((pt) => {
                const assignedH = Math.round((pt.goalsAssigned / maxGoalsInSeries) * 120);
                const doneH = Math.round((pt.goalsCompletedApproved / maxGoalsInSeries) * 120);
                return (
                  <div key={pt.periodKey} className="flex flex-col items-center gap-2">
                    <div className="flex h-32 items-end gap-1.5">
                      <div
                        title={`${c.roi.columns.assigned}: ${pt.goalsAssigned}`}
                        style={{ height: `${Math.max(4, assignedH)}px` }}
                        className="w-3.5 rounded-t bg-slate-300 dark:bg-white/20 sm:w-5"
                      />
                      <div
                        title={`${c.roi.columns.completed}: ${pt.goalsCompletedApproved}`}
                        style={{ height: `${Math.max(4, doneH)}px` }}
                        className="w-3.5 rounded-t bg-gradient-to-t from-[#B88714] to-[#FFE26A] sm:w-5"
                      />
                    </div>
                    <div className="text-center">
                      <p className="font-mono text-[10px] font-semibold tabular-nums text-slate-700 dark:text-[#D4D4D4]">
                        {pt.label}
                      </p>
                      <p className="font-mono text-[10px] tabular-nums text-slate-500 dark:text-[#A3A3A3]">
                        {pt.completionRatePct !== null ? `${pt.completionRatePct}%` : '—'}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="mt-3 flex items-center gap-4 text-[11px] text-slate-500 dark:text-[#A3A3A3]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-slate-300 dark:bg-white/20" />
                {c.roi.columns.assigned}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#D4AF37]" />
                {c.roi.columns.completed}
              </span>
            </div>
          </section>

          {/* Teams Table */}
          <section className="luxury-card overflow-hidden rounded-2xl">
            <div className="border-b border-[#E2DED5] px-5 py-3.5 dark:border-white/[0.08]">
              <h3 className="font-display text-sm font-bold text-slate-950 dark:text-white">
                {c.roi.sections.teamsTitle}
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead className="border-b border-[#E2DED5] bg-[#FAF9F6] text-[11px] font-semibold text-slate-600 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-[#A3A3A3]">
                  <tr>
                    <th className="px-4 py-2.5 text-start">{c.roi.columns.team}</th>
                    <th className="px-4 py-2.5 text-end">{c.roi.columns.assigned}</th>
                    <th className="px-4 py-2.5 text-end">{c.roi.columns.completed}</th>
                    <th className="px-4 py-2.5 text-end">{c.roi.columns.rate}</th>
                    <th className="px-4 py-2.5 text-end">{c.roi.columns.prevRate}</th>
                    <th className="px-4 py-2.5 text-end">{c.roi.columns.timeSaved}</th>
                    <th className="px-4 py-2.5 text-end">{c.roi.columns.coins}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2DED5] dark:divide-white/[0.06]">
                  {data.teams.map((t) => (
                    <tr key={t.structureId}>
                      <td className="px-4 py-3 font-semibold text-slate-950 dark:text-white">
                        {t.structureName}
                      </td>
                      <td className="px-4 py-3 text-end font-mono tabular-nums">{t.currentAssigned}</td>
                      <td className="px-4 py-3 text-end font-mono tabular-nums">{t.currentCompleted}</td>
                      <td className="px-4 py-3 text-end font-mono font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                        {t.currentCompletionRatePct !== null ? `${t.currentCompletionRatePct}%` : '—'}
                      </td>
                      <td className="px-4 py-3 text-end font-mono tabular-nums text-slate-500">
                        {t.previousCompletionRatePct !== null ? `${t.previousCompletionRatePct}%` : '—'}
                      </td>
                      <td className="px-4 py-3 text-end font-mono tabular-nums">
                        {t.timeImprovementPct !== null
                          ? `${t.timeImprovementPct >= 0 ? '+' : ''}${t.timeImprovementPct}%`
                          : '—'}
                      </td>
                      <td className="px-4 py-3 text-end font-mono font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                        {t.coinsAwarded.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Employee Improvements Table */}
          {data.employees.length > 0 && (
            <section className="luxury-card overflow-hidden rounded-2xl">
              <div className="border-b border-[#E2DED5] px-5 py-3.5 dark:border-white/[0.08]">
                <h3 className="font-display text-sm font-bold text-slate-950 dark:text-white">
                  {c.roi.sections.employeesTitle}
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-start text-xs">
                  <thead className="border-b border-[#E2DED5] bg-[#FAF9F6] text-[11px] font-semibold text-slate-600 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-[#A3A3A3]">
                    <tr>
                      <th className="px-4 py-2.5 text-start">{c.roi.columns.employee}</th>
                      <th className="px-4 py-2.5 text-end">{c.roi.columns.completed}</th>
                      <th className="px-4 py-2.5 text-end">{c.roi.columns.rate}</th>
                      <th className="px-4 py-2.5 text-end">{c.roi.columns.delta}</th>
                      <th className="px-4 py-2.5 text-end">{c.roi.columns.avgTime}</th>
                      <th className="px-4 py-2.5 text-end">{c.roi.columns.quality}</th>
                      <th className="px-4 py-2.5 text-end">{c.roi.columns.coins}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2DED5] dark:divide-white/[0.06]">
                    {data.employees.map((e) => (
                      <tr key={e.userId}>
                        <td className="px-4 py-3 font-semibold text-slate-950 dark:text-white">
                          {e.userName}
                          {e.structureName && (
                            <span className="ms-1.5 text-[11px] font-normal text-slate-500">
                              ({e.structureName})
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-end font-mono tabular-nums">
                          {e.currentCompleted}/{e.currentAssigned}
                        </td>
                        <td className="px-4 py-3 text-end font-mono font-bold tabular-nums">
                          {e.currentCompletionRatePct !== null ? `${e.currentCompletionRatePct}%` : '—'}
                        </td>
                        <td className="px-4 py-3 text-end font-mono tabular-nums">
                          {e.completionRateDeltaPct !== null
                            ? `${e.completionRateDeltaPct >= 0 ? '+' : ''}${e.completionRateDeltaPct}%`
                            : '—'}
                        </td>
                        <td className="px-4 py-3 text-end font-mono tabular-nums">
                          {e.currentAvgActiveSeconds !== null
                            ? formatDurationDHM(e.currentAvgActiveSeconds, c.common)
                            : '—'}
                        </td>
                        <td className="px-4 py-3 text-end font-mono tabular-nums">
                          {e.avgQualityScore !== null ? `${e.avgQualityScore}/100` : '—'}
                        </td>
                        <td className="px-4 py-3 text-end font-mono font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                          {e.coinsAwarded.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      ) : null}

      {/* Assumptions Modal */}
      {editOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="luxury-card w-full max-w-lg rounded-2xl border border-[#F5C518]/30 bg-white p-6 dark:bg-[#0B0B0B]">
            <div className="flex items-center justify-between border-b border-[#E2DED5] pb-3 dark:border-white/[0.08]">
              <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white">
                {c.roi.assumptionsTitle}
              </h2>
              <button type="button" onClick={() => setEditOpen(false)} aria-label={c.common.cancel}>
                <X className="h-5 w-5 text-slate-500" />
              </button>
            </div>
            <form onSubmit={handleSaveAssumptions} className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs font-semibold text-slate-700 dark:text-[#D4D4D4]">
                  {c.roi.assumptionsFields.currency}
                  <input
                    type="text"
                    maxLength={8}
                    value={formCurrency}
                    onChange={(e) => setFormCurrency(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#E2DED5] bg-white px-3 py-2 text-sm dark:border-white/[0.12] dark:bg-[#0D0D0D] dark:text-white"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700 dark:text-[#D4D4D4]">
                  {c.roi.assumptionsFields.monthlyOperationalCost}
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={formOpCost}
                    onChange={(e) => setFormOpCost(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#E2DED5] bg-white px-3 py-2 font-mono text-sm tabular-nums dark:border-white/[0.12] dark:bg-[#0D0D0D] dark:text-white"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700 dark:text-[#D4D4D4]">
                  {c.roi.assumptionsFields.valuePerGoal}
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={formValuePerGoal}
                    onChange={(e) => setFormValuePerGoal(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#E2DED5] bg-white px-3 py-2 font-mono text-sm tabular-nums dark:border-white/[0.12] dark:bg-[#0D0D0D] dark:text-white"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700 dark:text-[#D4D4D4]">
                  {c.roi.assumptionsFields.hourlyLaborValue}
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={formHourly}
                    onChange={(e) => setFormHourly(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#E2DED5] bg-white px-3 py-2 font-mono text-sm tabular-nums dark:border-white/[0.12] dark:bg-[#0D0D0D] dark:text-white"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700 dark:text-[#D4D4D4]">
                  {c.roi.assumptionsFields.monthlyRewardOverride}
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={formRewardOverride}
                    onChange={(e) => setFormRewardOverride(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#E2DED5] bg-white px-3 py-2 font-mono text-sm tabular-nums dark:border-white/[0.12] dark:bg-[#0D0D0D] dark:text-white"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700 dark:text-[#D4D4D4]">
                  {c.roi.assumptionsFields.monthlySubOverride}
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={formSubOverride}
                    onChange={(e) => setFormSubOverride(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#E2DED5] bg-white px-3 py-2 font-mono text-sm tabular-nums dark:border-white/[0.12] dark:bg-[#0D0D0D] dark:text-white"
                  />
                </label>
              </div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-[#D4D4D4]">
                {c.roi.assumptionsFields.notes}
                <textarea
                  rows={2}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#E2DED5] bg-white px-3 py-2 text-sm dark:border-white/[0.12] dark:bg-[#0D0D0D] dark:text-white"
                />
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditOpen(false)}
                  className="rounded-xl border border-[#E2DED5] px-4 py-2 text-xs font-semibold text-slate-700 dark:border-white/[0.12] dark:text-[#D4D4D4]"
                >
                  {c.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="btn-gold-luxury rounded-xl px-5 py-2 text-xs"
                >
                  {saving ? '…' : c.common.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
