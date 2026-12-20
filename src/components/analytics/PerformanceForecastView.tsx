import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Lock,
  RefreshCw,
  Target,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { useFocusApp } from '../../context/FocusAppContext';
import { useI18n } from '../../i18n/I18nContext';
import { THREE_MODULES_COPY } from '../../i18n/threeModulesCopy';
import { forecastApi } from '../../services/threeModulesApiClient';
import type {
  BusinessPerformanceForecastPayload,
  ForecastPeriodType,
  ForecastStatus,
} from '../../server/threeModulesTypes';
import { formatDurationDHM, formatUtcTimestamp } from '../goals/goalFormatters';

const FORECAST_ALLOWED_ROLES = new Set([
  'work:owner',
  'work:admin',
  'work:branch_admin',
  'work:manager',
  'school:admin',
  'school:branch_admin',
]);

function statusClasses(status: ForecastStatus): string {
  switch (status) {
    case 'on_track':
      return 'border-emerald-500/40 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300';
    case 'at_risk':
      return 'border-amber-500/40 bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200';
    case 'below_target':
      return 'border-rose-500/40 bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300';
    default:
      return 'border-[#E2DED5] bg-[#F7F6F2] text-slate-600 dark:border-white/[0.12] dark:bg-white/[0.05] dark:text-[#A3A3A3]';
  }
}

export function PerformanceForecastView() {
  const { locale } = useI18n();
  const c = THREE_MODULES_COPY[locale];
  const { workspace } = useFocusApp();
  const role = workspace?.currentUser.role ?? 'work:employee';
  const isPlatformOwner = role === 'platform:platform_admin';
  const canAccess = FORECAST_ALLOWED_ROLES.has(role);

  const [periodType, setPeriodType] = useState<ForecastPeriodType>('monthly');
  const [data, setData] = useState<BusinessPerformanceForecastPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [targetOpen, setTargetOpen] = useState(false);
  const [targetRate, setTargetRate] = useState('80');
  const [targetGoals, setTargetGoals] = useState('10');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!canAccess || isPlatformOwner) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await forecastApi.getForecast(periodType);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load forecast.');
    } finally {
      setLoading(false);
    }
  }, [periodType, canAccess, isPlatformOwner]);

  useEffect(() => {
    void load();
  }, [load]);

  const openTargetModal = () => {
    if (!data) return;
    setTargetRate(String(data.target?.targetCompletionRatePct ?? 80));
    setTargetGoals(String(data.target?.targetCompletedGoals ?? 10));
    setTargetOpen(true);
  };

  const handleSaveTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data) return;
    setSaving(true);
    setError(null);
    try {
      await forecastApi.upsertTarget({
        periodType,
        periodKey: data.periodKey,
        targetCompletionRatePct: Number(targetRate),
        targetCompletedGoals: Number(targetGoals),
      });
      setTargetOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save target.');
    } finally {
      setSaving(false);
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

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-[#E2DED5] pb-5 dark:border-white/[0.08] lg:flex-row lg:items-end">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <TrendingUp className="h-5 w-5 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-3xl">
              {c.forecast.title}
            </h1>
            {data && (
              <span
                className={`rounded-md border px-2.5 py-0.5 text-[11px] font-bold ${statusClasses(
                  data.status
                )}`}
              >
                {c.forecast.statuses[data.status]}
              </span>
            )}
          </div>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-[#A3A3A3]">
            {c.forecast.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-[#E2DED5] bg-[#FAF9F6] p-1 dark:border-white/[0.1] dark:bg-white/[0.03]">
            <button
              type="button"
              onClick={() => setPeriodType('monthly')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                periodType === 'monthly'
                  ? 'btn-gold-luxury'
                  : 'text-slate-600 dark:text-[#A3A3A3]'
              }`}
            >
              {c.forecast.periodMonthly}
            </button>
            <button
              type="button"
              onClick={() => setPeriodType('quarterly')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                periodType === 'quarterly'
                  ? 'btn-gold-luxury'
                  : 'text-slate-600 dark:text-[#A3A3A3]'
              }`}
            >
              {c.forecast.periodQuarterly}
            </button>
          </div>
          {data?.canEditTargets && (
            <button
              type="button"
              onClick={openTargetModal}
              className="btn-gold-luxury inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 text-xs"
            >
              <Target className="h-3.5 w-3.5" />
              <span>{c.forecast.editTargetBtn}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void load()}
            aria-label={c.common.refresh}
            className="inline-flex min-h-[38px] items-center rounded-xl border border-[#E2DED5] px-2.5 text-slate-700 dark:border-white/[0.12] dark:text-white"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Non-guarantee Disclaimer */}
      <div className="rounded-xl border border-[#F5C518]/30 bg-[#D4AF37]/[0.06] px-4 py-2.5 text-xs text-slate-700 dark:text-[#D4D4D4]">
        {c.forecast.disclaimerBanner}
        {data && (
          <span className="ms-2 font-mono font-bold text-[#8B6D1B] dark:text-[#FFE26A]">
            {c.forecast.confidenceLabel}: {c.forecast.confidenceLevels[data.confidence]}
          </span>
        )}
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && !data ? (
        <div className="luxury-card rounded-2xl p-10 text-center text-sm text-slate-500">
          {c.common.loading}
        </div>
      ) : data ? (
        <>
          {data.insufficientData && (
            <div className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{c.forecast.insufficientBanner}</span>
            </div>
          )}

          {/* KPI Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="luxury-card-gold rounded-2xl p-4">
              <p className="text-[11px] font-bold text-[#8B6D1B] dark:text-[#FFE26A]">
                {c.forecast.kpis.expectedRate}
              </p>
              <p className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-slate-950 dark:text-white">
                {data.forecast.expectedCompletionRatePct !== null
                  ? `${data.forecast.expectedCompletionRatePct}%`
                  : '—'}
              </p>
            </div>
            <div className="luxury-card rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-[#A3A3A3]">
                {c.forecast.kpis.expectedCompleted}
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
                {data.forecast.expectedCompletedGoals !== null
                  ? data.forecast.expectedCompletedGoals
                  : '—'}
                <span className="text-xs font-normal text-slate-500">
                  {' '}
                  / {data.currentProgress.assignedGoals}
                </span>
              </p>
            </div>
            <div className="luxury-card rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-[#A3A3A3]">
                {c.forecast.kpis.expectedAvgTime}
              </p>
              <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-950 dark:text-white">
                {data.forecast.expectedAvgCompletionSeconds !== null
                  ? formatDurationDHM(data.forecast.expectedAvgCompletionSeconds, c.common)
                  : '—'}
              </p>
            </div>
            <div className="luxury-card rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-[#A3A3A3]">
                {c.forecast.kpis.targetProgress}
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                {data.forecast.targetProgressPct !== null
                  ? `${data.forecast.targetProgressPct}%`
                  : '—'}
              </p>
            </div>
            <div className="luxury-card rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-[#A3A3A3]">
                {c.forecast.kpis.overdueNow}
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-rose-600 dark:text-rose-400">
                {data.currentProgress.overdueGoals}
              </p>
            </div>
            <div className="luxury-card rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-[#A3A3A3]">
                {c.forecast.kpis.daysRemaining}
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
                {data.currentProgress.daysRemaining}
              </p>
            </div>
          </div>

          {/* Factors + Actual vs Predicted */}
          <div className="grid gap-5 lg:grid-cols-3">
            <section className="luxury-card rounded-2xl p-5 lg:col-span-2">
              <h2 className="font-display text-sm font-bold text-slate-950 dark:text-white">
                {c.forecast.sections.comparisonTitle}
              </h2>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-start text-xs">
                  <thead className="border-b border-[#E2DED5] text-[11px] font-semibold text-slate-500 dark:border-white/[0.08] dark:text-[#A3A3A3]">
                    <tr>
                      <th className="py-2 text-start">{c.forecast.columns.period}</th>
                      <th className="py-2 text-end">{c.forecast.columns.actual}</th>
                      <th className="py-2 text-end">{c.forecast.columns.predicted}</th>
                      <th className="py-2 text-end">{c.forecast.columns.variance}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2DED5] dark:divide-white/[0.06]">
                    {data.historicalComparison.map((row) => (
                      <tr key={row.periodKey}>
                        <td className="py-2.5 font-mono font-semibold text-slate-900 dark:text-white">
                          {row.label}
                        </td>
                        <td className="py-2.5 text-end font-mono tabular-nums">
                          {row.actualCompletionRatePct !== null
                            ? `${row.actualCompletionRatePct}% (${row.actualCompleted}/${row.actualAssigned})`
                            : '—'}
                        </td>
                        <td className="py-2.5 text-end font-mono tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                          {row.predictedCompletionRatePct !== null
                            ? `${row.predictedCompletionRatePct}%`
                            : '—'}
                        </td>
                        <td className="py-2.5 text-end font-mono tabular-nums">
                          {row.variancePct !== null
                            ? `${row.variancePct >= 0 ? '+' : ''}${row.variancePct}%`
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="luxury-card rounded-2xl p-5">
              <h2 className="font-display text-sm font-bold text-slate-950 dark:text-white">
                {c.forecast.sections.factorsTitle}
              </h2>
              <ul className="mt-3 space-y-2 text-xs text-slate-700 dark:text-[#D4D4D4]">
                {data.factors.map((f) => (
                  <li
                    key={f}
                    className="rounded-xl border border-[#E2DED5] bg-[#FAF9F6] px-3 py-2 dark:border-white/[0.08] dark:bg-white/[0.03]"
                  >
                    {c.forecast.factorLabels[f] ?? f}
                  </li>
                ))}
              </ul>
            </section>
          </div>

          {/* Teams at Risk */}
          <section className="luxury-card overflow-hidden rounded-2xl">
            <div className="border-b border-[#E2DED5] px-5 py-3.5 dark:border-white/[0.08]">
              <h2 className="font-display text-sm font-bold text-slate-950 dark:text-white">
                {c.forecast.sections.teamsRiskTitle}
              </h2>
            </div>
            {data.teamsAtRisk.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-500">{c.forecast.emptyTeams}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-start text-xs">
                  <thead className="border-b border-[#E2DED5] bg-[#FAF9F6] text-[11px] font-semibold text-slate-600 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-[#A3A3A3]">
                    <tr>
                      <th className="px-4 py-2.5 text-start">{c.forecast.columns.team}</th>
                      <th className="px-4 py-2.5 text-end">{c.forecast.columns.actual}</th>
                      <th className="px-4 py-2.5 text-end">{c.forecast.columns.projected}</th>
                      <th className="px-4 py-2.5 text-end">{c.forecast.columns.overdue}</th>
                      <th className="px-4 py-2.5 text-end">{c.forecast.columns.atRisk}</th>
                      <th className="px-4 py-2.5 text-start">{c.forecast.columns.status}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2DED5] dark:divide-white/[0.06]">
                    {data.teamsAtRisk.map((t) => (
                      <tr key={t.structureId}>
                        <td className="px-4 py-3 font-semibold text-slate-950 dark:text-white">
                          {t.structureName}
                        </td>
                        <td className="px-4 py-3 text-end font-mono tabular-nums">
                          {t.currentCompletionRatePct !== null ? `${t.currentCompletionRatePct}%` : '—'}
                        </td>
                        <td className="px-4 py-3 text-end font-mono font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                          {t.projectedCompletionRatePct !== null
                            ? `${t.projectedCompletionRatePct}%`
                            : '—'}
                        </td>
                        <td className="px-4 py-3 text-end font-mono tabular-nums text-rose-600 dark:text-rose-400">
                          {t.overdueCount}
                        </td>
                        <td className="px-4 py-3 text-end font-mono tabular-nums">{t.atRiskCount}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded border px-2 py-0.5 text-[10px] font-bold ${statusClasses(
                              t.status
                            )}`}
                          >
                            {c.forecast.statuses[t.status]}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Goals Likely to Be Delayed */}
          <section className="luxury-card overflow-hidden rounded-2xl">
            <div className="border-b border-[#E2DED5] px-5 py-3.5 dark:border-white/[0.08]">
              <h2 className="font-display text-sm font-bold text-slate-950 dark:text-white">
                {c.forecast.sections.delayedGoalsTitle}
              </h2>
            </div>
            {data.goalsLikelyDelayed.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-500">{c.forecast.emptyDelayed}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-start text-xs">
                  <thead className="border-b border-[#E2DED5] bg-[#FAF9F6] text-[11px] font-semibold text-slate-600 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-[#A3A3A3]">
                    <tr>
                      <th className="px-4 py-2.5 text-start">{c.forecast.columns.goal}</th>
                      <th className="px-4 py-2.5 text-start">{c.forecast.columns.employee}</th>
                      <th className="px-4 py-2.5 text-start">{c.forecast.columns.deadline}</th>
                      <th className="px-4 py-2.5 text-end">{c.forecast.columns.delayHours}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2DED5] dark:divide-white/[0.06]">
                    {data.goalsLikelyDelayed.map((g) => (
                      <tr key={g.assignmentId}>
                        <td className="px-4 py-3 font-semibold text-slate-950 dark:text-white">
                          {g.goalTitle}
                        </td>
                        <td className="px-4 py-3 text-slate-700 dark:text-[#D4D4D4]">
                          {g.userName}
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums text-slate-600 dark:text-[#A3A3A3]">
                          {formatUtcTimestamp(g.deadlineAt)}
                        </td>
                        <td className="px-4 py-3 text-end font-mono font-bold tabular-nums text-rose-600 dark:text-rose-400">
                          +{g.projectedDelayHours}h
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Employee Trends */}
          <section className="luxury-card overflow-hidden rounded-2xl">
            <div className="border-b border-[#E2DED5] px-5 py-3.5 dark:border-white/[0.08]">
              <h2 className="font-display text-sm font-bold text-slate-950 dark:text-white">
                {c.forecast.sections.employeeTrendsTitle}
              </h2>
            </div>
            {data.employeeTrends.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-500">{c.forecast.emptyEmployees}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-start text-xs">
                  <thead className="border-b border-[#E2DED5] bg-[#FAF9F6] text-[11px] font-semibold text-slate-600 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-[#A3A3A3]">
                    <tr>
                      <th className="px-4 py-2.5 text-start">{c.forecast.columns.employee}</th>
                      <th className="px-4 py-2.5 text-end">{c.forecast.columns.actual}</th>
                      <th className="px-4 py-2.5 text-start">{c.forecast.columns.trend}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2DED5] dark:divide-white/[0.06]">
                    {data.employeeTrends.map((e) => (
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
                          {e.completedCurrent}/{e.assignedCurrent} (
                          {e.completionRatePct !== null ? `${e.completionRatePct}%` : '—'})
                        </td>
                        <td className="px-4 py-3">
                          <span className="inline-flex items-center gap-1 text-xs font-semibold">
                            {e.trendDirection === 'improving' && (
                              <TrendingUp className="h-3.5 w-3.5 text-emerald-500" />
                            )}
                            {e.trendDirection === 'declining' && (
                              <TrendingDown className="h-3.5 w-3.5 text-rose-500" />
                            )}
                            {c.forecast.trends[e.trendDirection]}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}

      {/* Target Config Modal */}
      {targetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="luxury-card w-full max-w-md rounded-2xl border border-[#F5C518]/30 bg-white p-6 dark:bg-[#0B0B0B]">
            <div className="flex items-center justify-between border-b border-[#E2DED5] pb-3 dark:border-white/[0.08]">
              <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white">
                {c.forecast.targetModalTitle}
              </h2>
              <button type="button" onClick={() => setTargetOpen(false)} aria-label={c.common.cancel}>
                <X className="h-5 w-5 text-slate-500" />
              </button>
            </div>
            <form onSubmit={handleSaveTarget} className="mt-4 space-y-4">
              <label className="block text-xs font-semibold text-slate-700 dark:text-[#D4D4D4]">
                {c.forecast.targetRateLabel}
                <input
                  type="number"
                  min={0}
                  max={100}
                  required
                  value={targetRate}
                  onChange={(e) => setTargetRate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#E2DED5] bg-white px-3 py-2 font-mono text-sm tabular-nums dark:border-white/[0.12] dark:bg-[#0D0D0D] dark:text-white"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700 dark:text-[#D4D4D4]">
                {c.forecast.targetGoalsLabel}
                <input
                  type="number"
                  min={0}
                  required
                  value={targetGoals}
                  onChange={(e) => setTargetGoals(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#E2DED5] bg-white px-3 py-2 font-mono text-sm tabular-nums dark:border-white/[0.12] dark:bg-[#0D0D0D] dark:text-white"
                />
              </label>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setTargetOpen(false)}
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
