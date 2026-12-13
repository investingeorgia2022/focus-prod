import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Coins,
  Download,
  FileSpreadsheet,
  Gift,
  Info,
  Lock,
  Send,
  ShieldCheck,
} from 'lucide-react';
import type {
  BonusDashboardPayload,
  BonusReportsPayload,
  BonusRewardType,
  StructureUnitRecord,
} from '../../server/types';
import type { BonusCopyDictionary } from '../../i18n/bonusCopy';
import { formatBonusMoney } from '../../i18n/bonusCopy';
import type { Locale } from '../../i18n/locales';
import { bonusApi } from '../../services/bonusApiClient';

const inputCls =
  'w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#C5A028] dark:border-white/[0.12] dark:bg-[#0D0D0D] dark:text-white dark:focus:border-[#F5C518]';

interface BonusAllocationTabProps {
  dashboard: BonusDashboardPayload;
  copy: BonusCopyDictionary;
  locale: Locale;
  canDistribute: boolean;
  canExportCsvJson: boolean;
  onRefresh: () => Promise<void>;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

export function BonusAllocationTab({
  dashboard,
  copy,
  locale,
  canDistribute,
  canExportCsvJson,
  onRefresh,
  onError,
  onNotice,
}: BonusAllocationTabProps) {
  const { recommendations, distributions, settings, currency, periodMonth } = dashboard;
  const fmt = (n: number) => formatBonusMoney(n, currency, locale);

  const readyToIssue = recommendations.filter(
    (r) => r.status === 'approved' && !r.distributionId
  );

  const [busyId, setBusyId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [paymentRefs, setPaymentRefs] = useState<Record<string, string>>({});

  const handleIssue = async (recommendationId: string) => {
    if (!canDistribute) return;
    setBusyId(recommendationId);
    try {
      await bonusApi.distributeRecommendation(recommendationId, {
        idempotencyKey: `issue:${recommendationId}`,
      });
      await onRefresh();
      onNotice(copy.allocation.issueRewardBtn);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to issue reward.');
    } finally {
      setBusyId(null);
    }
  };

  const handleStatusUpdate = async (
    distributionId: string,
    payoutStatus: 'paid' | 'fulfilled'
  ) => {
    if (!canDistribute) return;
    setBusyId(distributionId);
    try {
      await bonusApi.updateDistributionStatus(distributionId, {
        payoutStatus,
        paymentReference: paymentRefs[distributionId]?.trim() || undefined,
      });
      await onRefresh();
      onNotice(copy.enums.payoutStatuses[payoutStatus]);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update payout status.');
    } finally {
      setBusyId(null);
    }
  };

  const handlePayrollExport = async (format: 'csv' | 'json') => {
    if (!canDistribute) return;
    setExporting(true);
    try {
      const res = await bonusApi.exportPayroll({
        periodMonth,
        format,
        markExported: true,
      });
      await onRefresh();
      onNotice(`${res.filename} (${res.count})`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Payroll export failed.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white">
            {copy.allocation.heading}
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-[#A3A3A3]">
            {copy.allocation.subtitle}
          </p>
        </div>

        {canDistribute && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={exporting || !canExportCsvJson}
              onClick={() => handlePayrollExport('csv')}
              className="btn-gold-luxury inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-45"
            >
              <FileSpreadsheet className="h-4 w-4" />
              {copy.allocation.exportPayrollCsvBtn}
            </button>
            <button
              type="button"
              disabled={exporting || !canExportCsvJson}
              onClick={() => handlePayrollExport('json')}
              className="inline-flex items-center gap-2 rounded-xl border border-[#E2DED5] bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:border-[#C5A028] disabled:opacity-45 dark:border-white/15 dark:bg-[#141414] dark:text-white"
            >
              <Download className="h-4 w-4" />
              {copy.allocation.exportPayrollJsonBtn}
            </button>
          </div>
        )}
      </div>

      {/* Payroll Integration Connector Status */}
      <div className="luxury-card flex flex-col gap-2 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <ShieldCheck
            className={`mt-0.5 h-5 w-5 shrink-0 ${
              settings.payrollIntegration.configured
                ? 'text-emerald-500'
                : 'text-amber-500'
            }`}
          />
          <div className="text-xs">
            <p className="font-semibold text-slate-950 dark:text-white">
              {copy.allocation.payrollConnectorTitle}
              {settings.payrollIntegration.providerName
                ? ` · ${settings.payrollIntegration.providerName}`
                : ''}
            </p>
            <p className="mt-0.5 text-slate-600 dark:text-[#A3A3A3]">
              {settings.payrollIntegration.configured
                ? copy.allocation.payrollConfigured
                : copy.allocation.payrollNotConfigured}
            </p>
          </div>
        </div>
      </div>

      {/* Ready to Distribute Queue */}
      <section className="luxury-card rounded-2xl p-5">
        <h3 className="font-display text-sm font-bold text-slate-950 dark:text-white">
          {copy.allocation.readyToDistributeTitle} ({readyToIssue.length})
        </h3>
        {readyToIssue.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500 dark:text-[#A3A3A3]">
            {copy.allocation.noApprovedReady}
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {readyToIssue.map((rec) => (
              <div
                key={rec.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-[#E2DED5] bg-[#F7F6F2] p-4 dark:border-white/[0.08] dark:bg-[#0D0D0D] sm:flex-row sm:items-center"
              >
                <div className="text-xs">
                  <p className="font-semibold text-slate-950 dark:text-white">
                    {rec.employeeName} ·{' '}
                    <span className="font-mono text-[#8B6D1B] dark:text-[#FFE26A]">
                      {rec.rewardType === 'focus_coins'
                        ? `${rec.proposedCoins.toLocaleString()} FC`
                        : fmt(rec.proposedAmount)}
                    </span>
                  </p>
                  <p className="mt-0.5 text-slate-600 dark:text-[#A3A3A3]">
                    {copy.enums.rewardTypes[rec.rewardType]}
                    {rec.rewardStoreItemTitle ? ` · ${rec.rewardStoreItemTitle}` : ''} ·{' '}
                    {rec.finalApprovedByName ?? ''}
                  </p>
                </div>
                {canDistribute && (
                  <button
                    type="button"
                    disabled={busyId === rec.id}
                    onClick={() => handleIssue(rec.id)}
                    className="btn-gold-luxury inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-60"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {busyId === rec.id ? copy.saving : copy.allocation.issueRewardBtn}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Distributed History & Payout Tracking */}
      <section className="luxury-card rounded-2xl p-5">
        <h3 className="font-display text-sm font-bold text-slate-950 dark:text-white">
          {copy.allocation.distributedHistoryTitle} ({distributions.length})
        </h3>
        {distributions.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500 dark:text-[#A3A3A3]">
            {copy.allocation.noDistributionsYet}
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {distributions.map((dist) => (
              <div
                key={dist.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-[#E2DED5] p-4 dark:border-white/[0.08] lg:flex-row lg:items-center"
              >
                <div className="space-y-1 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-950 dark:text-white">
                      {dist.employeeName}
                    </span>
                    <span className="font-mono font-bold text-[#8B6D1B] dark:text-[#FFE26A]">
                      {dist.rewardType === 'focus_coins'
                        ? `${dist.focusCoinsAmount.toLocaleString()} FC`
                        : fmt(dist.monetaryAmount)}
                    </span>
                    <span className="text-slate-500 dark:text-[#A3A3A3]">
                      · {copy.enums.rewardTypes[dist.rewardType]} ·{' '}
                      {copy.enums.payoutStatuses[dist.payoutStatus]}
                    </span>
                  </div>

                  {dist.redemptionCode && (
                    <p className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 dark:text-[#CFCFCF]">
                      <Gift className="h-3.5 w-3.5 text-[#B8901F] dark:text-[#F5C518]" />
                      {copy.allocation.redemptionCodeLabel}:{' '}
                      <span className="font-mono font-bold">{dist.redemptionCode}</span>
                      {dist.rewardStoreItemTitle ? ` (${dist.rewardStoreItemTitle})` : ''}
                    </p>
                  )}

                  {dist.ledgerEntryId && (
                    <p className="inline-flex items-center gap-1.5 text-[11px] text-emerald-600 dark:text-emerald-400">
                      <Coins className="h-3.5 w-3.5" />
                      {copy.allocation.ledgerCreditedLabel}
                    </p>
                  )}

                  {dist.paymentReference && (
                    <p className="font-mono text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                      Ref: {dist.paymentReference}
                    </p>
                  )}
                </div>

                {canDistribute &&
                  (dist.payoutStatus === 'issued' ||
                    dist.payoutStatus === 'payroll_exported' ||
                    dist.payoutStatus === 'fulfillment_pending') && (
                    <div className="flex flex-wrap items-center gap-2">
                      {dist.rewardType === 'cash' && (
                        <>
                          <input
                            type="text"
                            placeholder={copy.allocation.paymentRefPlaceholder}
                            value={paymentRefs[dist.id] ?? ''}
                            onChange={(e) =>
                              setPaymentRefs((prev) => ({
                                ...prev,
                                [dist.id]: e.target.value,
                              }))
                            }
                            className="w-44 rounded-lg border border-[#E2DED5] bg-[#F7F6F2] px-2.5 py-1.5 text-xs text-slate-900 dark:border-white/15 dark:bg-[#0D0D0D] dark:text-white"
                          />
                          <button
                            type="button"
                            disabled={busyId === dist.id}
                            onClick={() => handleStatusUpdate(dist.id, 'paid')}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {copy.allocation.markPaidBtn}
                          </button>
                        </>
                      )}

                      {(dist.rewardType === 'gift_card' ||
                        dist.rewardType === 'physical_reward') && (
                        <button
                          type="button"
                          disabled={busyId === dist.id}
                          onClick={() => handleStatusUpdate(dist.id, 'fulfilled')}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {copy.allocation.markFulfilledBtn}
                        </button>
                      )}
                    </div>
                  )}
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="flex items-start gap-2.5 rounded-xl border border-[#E2DED5] bg-[#F7F6F2] p-3.5 text-xs text-slate-600 dark:border-white/[0.08] dark:bg-[#0B0B0B] dark:text-[#A3A3A3]">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        <span>{copy.allocation.complianceNotice}</span>
      </div>
    </div>
  );
}

interface BonusReportsTabProps {
  dashboard: BonusDashboardPayload;
  structures: StructureUnitRecord[];
  copy: BonusCopyDictionary;
  locale: Locale;
  canViewFullReports: boolean;
  canExportCsvJson: boolean;
  canViewAuditLogs: boolean;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

export function BonusReportsTab({
  dashboard,
  structures,
  copy,
  locale,
  canViewFullReports,
  canExportCsvJson,
  canViewAuditLogs,
  onError,
  onNotice,
}: BonusReportsTabProps) {
  const [startMonth, setStartMonth] = useState('');
  const [endMonth, setEndMonth] = useState('');
  const [structureId, setStructureId] = useState('');
  const [rewardType, setRewardType] = useState<BonusRewardType | 'all'>('all');
  const [report, setReport] = useState<BonusReportsPayload | null>(null);
  const [loading, setLoading] = useState(false);

  const loadReports = useCallback(async () => {
    if (!canViewFullReports) return;
    setLoading(true);
    try {
      const data = await bonusApi.getReports({
        startMonth: startMonth || undefined,
        endMonth: endMonth || undefined,
        structureId: structureId || undefined,
        rewardType,
      });
      setReport(data);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load bonus reports.');
    } finally {
      setLoading(false);
    }
  }, [canViewFullReports, startMonth, endMonth, structureId, rewardType, onError]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const currency = report?.currency ?? dashboard.currency;
  const fmt = (n: number) => formatBonusMoney(n, currency, locale);

  const handleExport = async (format: 'csv' | 'json') => {
    if (!canExportCsvJson) return;
    try {
      const res = await bonusApi.exportReports({
        format,
        startMonth: startMonth || undefined,
        endMonth: endMonth || undefined,
        structureId: structureId || undefined,
        rewardType,
      });
      onNotice(res.filename);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Report export failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white">
            {copy.reports.heading}
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-[#A3A3A3]">
            {copy.reports.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!canExportCsvJson}
            onClick={() => handleExport('csv')}
            className="btn-gold-luxury inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-45"
          >
            <FileSpreadsheet className="h-4 w-4" />
            {copy.reports.exportCsvBtn}
          </button>
          <button
            type="button"
            disabled={!canExportCsvJson}
            onClick={() => handleExport('json')}
            className="inline-flex items-center gap-2 rounded-xl border border-[#E2DED5] bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:border-[#C5A028] disabled:opacity-45 dark:border-white/15 dark:bg-[#141414] dark:text-white"
          >
            <Download className="h-4 w-4" />
            {copy.reports.exportJsonBtn}
          </button>
        </div>
      </div>

      {!canViewFullReports && (
        <div className="flex items-center gap-2.5 rounded-xl border border-[#F5C518]/35 bg-[#F5C518]/10 px-4 py-3 text-xs font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
          <Lock className="h-4 w-4 shrink-0" />
          <span>
            {locale === 'he'
              ? 'דוחות תגמול מתקדמים וייצוא CSV/JSON זמינים החל מחבילת Growth.'
              : locale === 'ka'
              ? 'საბონუსე ანალიტიკის სრული ანგარიშები და CSV/JSON ექსპორტი ხელმისაწვდომია Growth გეგმიდან.'
              : 'Full bonus forecasting reports and CSV/JSON exports require the Growth plan or higher.'}
          </span>
        </div>
      )}

      {/* Filters */}
      <div className="luxury-card grid grid-cols-1 gap-3 rounded-2xl p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
          <span>{copy.reports.startMonth}</span>
          <input
            type="month"
            value={startMonth}
            onChange={(e) => setStartMonth(e.target.value)}
            className={inputCls}
          />
        </label>
        <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
          <span>{copy.reports.endMonth}</span>
          <input
            type="month"
            value={endMonth}
            onChange={(e) => setEndMonth(e.target.value)}
            className={inputCls}
          />
        </label>
        <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
          <span>{copy.goals.assigneeStructure}</span>
          <select
            value={structureId}
            onChange={(e) => setStructureId(e.target.value)}
            className={inputCls}
          >
            <option value="">{copy.allDepartments}</option>
            {structures.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
          <span>{copy.reports.rewardTypeFilter}</span>
          <select
            value={rewardType}
            onChange={(e) => setRewardType(e.target.value as BonusRewardType | 'all')}
            className={inputCls}
          >
            <option value="all">{copy.reports.allRewardTypes}</option>
            {(['cash', 'gift_card', 'physical_reward', 'focus_coins'] as BonusRewardType[]).map(
              (rt) => (
                <option key={rt} value={rt}>
                  {copy.enums.rewardTypes[rt]}
                </option>
              )
            )}
          </select>
        </label>
      </div>

      {loading || !report ? (
        <div className="luxury-card rounded-2xl p-8 text-center text-xs text-slate-500 dark:text-[#A3A3A3]">
          ...
        </div>
      ) : (
        <>
          {/* Forecast Cards */}
          <section className="space-y-3">
            <h3 className="font-display text-sm font-bold text-slate-950 dark:text-white">
              {copy.reports.forecastTitle}
            </h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="luxury-card rounded-2xl p-4">
                <p className="text-xs text-slate-500 dark:text-[#A3A3A3]">
                  {copy.reports.monthlyRunRate}
                </p>
                <p className="mt-2 font-mono text-xl font-bold tabular-nums text-slate-950 dark:text-white">
                  {fmt(report.budgetForecast.currentMonthlyRunRate)}
                </p>
              </div>
              <div className="luxury-card rounded-2xl p-4">
                <p className="text-xs text-slate-500 dark:text-[#A3A3A3]">
                  {copy.reports.projectedQuarter}
                </p>
                <p className="mt-2 font-mono text-xl font-bold tabular-nums text-slate-950 dark:text-white">
                  {fmt(report.budgetForecast.projectedQuarterSpend)}
                </p>
              </div>
              <div className="luxury-card rounded-2xl p-4">
                <p className="text-xs text-slate-500 dark:text-[#A3A3A3]">
                  {copy.reports.projectedAnnual}
                </p>
                <p className="mt-2 font-mono text-xl font-bold tabular-nums text-slate-950 dark:text-white">
                  {fmt(report.budgetForecast.projectedAnnualSpend)}
                </p>
              </div>
              <div className="luxury-card rounded-2xl p-4">
                <p className="text-xs text-slate-500 dark:text-[#A3A3A3]">
                  {copy.reports.annualVariance}
                </p>
                <p className="mt-2 font-mono text-xl font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                  {fmt(report.budgetForecast.projectedAnnualVariance)}
                </p>
              </div>
            </div>
          </section>

          {/* Department Performance & Pending Summaries */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <section className="luxury-card rounded-2xl p-5">
              <h3 className="font-display text-sm font-bold text-slate-950 dark:text-white">
                {copy.reports.deptPerfTitle}
              </h3>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-start text-xs">
                  <thead>
                    <tr className="border-b border-[#E2DED5] text-slate-500 dark:border-white/[0.08] dark:text-[#A3A3A3]">
                      <th className="py-2 pe-2 text-start font-semibold">
                        {copy.goals.assigneeStructure}
                      </th>
                      <th className="py-2 px-2 text-end font-semibold">{copy.goals.weightedScore}</th>
                      <th className="py-2 ps-2 text-end font-semibold">{copy.budgets.distributed}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2DED5]/60 dark:divide-white/[0.06]">
                    {report.departmentPerformance.map((d) => (
                      <tr key={d.structureId} className="text-slate-800 dark:text-[#E5E5E5]">
                        <td className="py-2.5 pe-2 font-medium">{d.structureName}</td>
                        <td className="py-2.5 px-2 text-end font-mono tabular-nums">
                          {d.avgCompletionPct !== null ? `${d.avgCompletionPct}%` : '—'}
                        </td>
                        <td className="py-2.5 ps-2 text-end font-mono font-semibold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                          {fmt(d.totalMonetaryDistributed)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="luxury-card space-y-4 rounded-2xl p-5">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-950 dark:text-white">
                  {copy.reports.pendingSummaryTitle}
                </h3>
                <p className="mt-1 font-mono text-xs tabular-nums text-slate-600 dark:text-[#CFCFCF]">
                  {report.pendingApprovalsSummary.totalCount} ·{' '}
                  {fmt(report.pendingApprovalsSummary.totalMonetaryPending)} ·{' '}
                  {report.pendingApprovalsSummary.totalFocusCoinsPending.toLocaleString()} FC
                </p>
              </div>
              <div className="border-t border-[#E2DED5] pt-3 dark:border-white/[0.08]">
                <h3 className="font-display text-sm font-bold text-slate-950 dark:text-white">
                  {copy.reports.unverifiedSummaryTitle}
                </h3>
                <p className="mt-1 font-mono text-xs tabular-nums text-slate-600 dark:text-[#CFCFCF]">
                  Pending: {report.unverifiedMeasurementsSummary.pendingCount} · Revision:{' '}
                  {report.unverifiedMeasurementsSummary.needsRevisionCount} · Rejected:{' '}
                  {report.unverifiedMeasurementsSummary.rejectedCount}
                </p>
              </div>
            </section>
          </div>

          {/* Historical Allocations */}
          <section className="luxury-card rounded-2xl p-5">
            <h3 className="font-display text-sm font-bold text-slate-950 dark:text-white">
              {copy.reports.historyTableTitle} ({report.historicalAllocations.length})
            </h3>
            {report.historicalAllocations.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500 dark:text-[#A3A3A3]">
                {copy.allocation.noDistributionsYet}
              </p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[680px] text-start text-xs">
                  <thead>
                    <tr className="border-b border-[#E2DED5] text-slate-500 dark:border-white/[0.08] dark:text-[#A3A3A3]">
                      <th className="py-2 pe-3 text-start font-semibold">{copy.periodLabel}</th>
                      <th className="py-2 px-3 text-start font-semibold">
                        {copy.recommendations.employeeCol}
                      </th>
                      <th className="py-2 px-3 text-start font-semibold">
                        {copy.reports.rewardTypeFilter}
                      </th>
                      <th className="py-2 px-3 text-end font-semibold">Amount</th>
                      <th className="py-2 ps-3 text-start font-semibold">
                        {copy.recommendations.statusCol}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2DED5]/60 dark:divide-white/[0.06]">
                    {report.historicalAllocations.map((h) => (
                      <tr key={h.id} className="text-slate-800 dark:text-[#E5E5E5]">
                        <td className="py-2.5 pe-3 font-mono">{h.periodMonth}</td>
                        <td className="py-2.5 px-3 font-medium">{h.employeeName}</td>
                        <td className="py-2.5 px-3">{copy.enums.rewardTypes[h.rewardType]}</td>
                        <td className="py-2.5 px-3 text-end font-mono font-semibold tabular-nums">
                          {h.rewardType === 'focus_coins'
                            ? `${h.focusCoinsAmount.toLocaleString()} FC`
                            : fmt(h.monetaryAmount)}
                        </td>
                        <td className="py-2.5 ps-3">{copy.enums.payoutStatuses[h.payoutStatus]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Tamper-Evident Audit Log */}
          <section className="luxury-card rounded-2xl p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-slate-950 dark:text-white">
                {copy.reports.auditLogTitle} ({canViewAuditLogs ? dashboard.auditEvents.length : 0})
              </h3>
              {!canViewAuditLogs && (
                <span className="rounded-lg border border-[#F5C518]/40 bg-[#F5C518]/10 px-2.5 py-0.5 text-[11px] font-bold text-[#8B6D1B] dark:text-[#FFE26A]">
                  Enterprise
                </span>
              )}
            </div>
            {!canViewAuditLogs ? (
              <p className="mt-3 text-xs text-slate-500 dark:text-[#A3A3A3]">
                {locale === 'he'
                  ? 'יומן ביקורת בונוסים שמור למנויי Enterprise.'
                  : locale === 'ka'
                  ? 'ბონუსების აუდიტის ჟურნალი ხელმისაწვდომია Enterprise გეგმაში.'
                  : 'Bonus audit event history is restricted to the Enterprise plan.'}
              </p>
            ) : dashboard.auditEvents.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500 dark:text-[#A3A3A3]">
                {copy.dashboard.noAuditYet}
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                {dashboard.auditEvents.slice(0, 20).map((evt) => (
                  <div
                    key={evt.id}
                    className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2DED5]/60 pb-2 text-xs last:border-b-0 dark:border-white/[0.06]"
                  >
                    <div>
                      <span className="font-mono text-[11px] text-[#8B6D1B] dark:text-[#FFE26A]">
                        #{evt.sequence}
                      </span>{' '}
                      <span className="font-medium text-slate-900 dark:text-white">
                        {evt.summary}
                      </span>{' '}
                      <span className="text-slate-500 dark:text-[#A3A3A3]">({evt.actorName})</span>
                    </div>
                    <span className="font-mono text-[10px] text-slate-500 dark:text-[#8A8A8A]">
                      {evt.entryHash.slice(0, 12)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
