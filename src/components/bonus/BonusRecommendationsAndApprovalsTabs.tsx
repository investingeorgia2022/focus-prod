import { useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Eye,
  Info,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import type {
  BonusAllocationStrategy,
  BonusApprovalAction,
  BonusDashboardPayload,
  BonusRecommendationRecord,
  BonusRewardType,
  RewardStoreItemRecord,
} from '../../server/types';
import type { BonusCopyDictionary } from '../../i18n/bonusCopy';
import { formatBonusMoney } from '../../i18n/bonusCopy';
import type { Locale } from '../../i18n/locales';
import { bonusApi } from '../../services/bonusApiClient';

const inputCls =
  'w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#C5A028] dark:border-white/[0.12] dark:bg-[#0D0D0D] dark:text-white dark:focus:border-[#F5C518]';

const STRATEGIES: BonusAllocationStrategy[] = [
  'goal_achievement',
  'individual_improvement',
  'business_results',
  'configured_combination',
];

const REWARD_TYPES: BonusRewardType[] = ['cash', 'gift_card', 'physical_reward', 'focus_coins'];

interface BonusRecommendationsTabProps {
  dashboard: BonusDashboardPayload;
  storeItems: RewardStoreItemRecord[];
  selectedStructureId: string;
  copy: BonusCopyDictionary;
  locale: Locale;
  canGenerate: boolean;
  onRefresh: () => Promise<void>;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

export function BonusRecommendationsTab({
  dashboard,
  storeItems,
  selectedStructureId,
  copy,
  locale,
  canGenerate,
  onRefresh,
  onError,
  onNotice,
}: BonusRecommendationsTabProps) {
  const { recommendations, currency, periodMonth, settings } = dashboard;
  const fmt = (n: number) => formatBonusMoney(n, currency, locale);

  const [strategy, setStrategy] = useState<BonusAllocationStrategy>(settings.defaultStrategy);
  const [rewardType, setRewardType] = useState<BonusRewardType>('cash');
  const [storeItemId, setStoreItemId] = useState('');
  const [cycleName, setCycleName] = useState('');
  const [generating, setGenerating] = useState(false);
  const [skipped, setSkipped] = useState<Array<{ userId: string; displayName: string; reason: string }>>(
    []
  );
  const [inspected, setInspected] = useState<BonusRecommendationRecord | null>(null);

  const activeCatalogItems = storeItems.filter((item) => item.active && !item.archived);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canGenerate) return;
    setGenerating(true);
    try {
      const res = await bonusApi.generateRecommendations({
        periodMonth,
        cycleName: cycleName.trim() || undefined,
        strategy,
        defaultRewardType: rewardType,
        rewardStoreItemId:
          (rewardType === 'gift_card' || rewardType === 'physical_reward') && storeItemId
            ? storeItemId
            : undefined,
        structureId: selectedStructureId || undefined,
      });
      setSkipped(res.skippedEmployees);
      await onRefresh();
      onNotice(`${copy.recommendations.generateBtn} (${res.recommendations.length})`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to generate recommendations.');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white">
          {copy.recommendations.heading}
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-[#A3A3A3]">
          {copy.recommendations.subtitle}
        </p>
      </div>

      {/* Advisory governance banner */}
      <div className="flex items-start gap-3 rounded-xl border border-[#C5A028]/40 bg-[#F5C518]/10 px-4 py-3 text-xs text-slate-800 dark:text-[#FFE26A]">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#B8901F] dark:text-[#F5C518]" />
        <span>{copy.recommendations.advisoryNotice}</span>
      </div>

      {/* Generator Controls */}
      {canGenerate && (
        <form
          onSubmit={handleGenerate}
          className="luxury-card grid grid-cols-1 gap-4 rounded-2xl p-5 md:grid-cols-2 lg:grid-cols-5"
        >
          <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
            <span>{copy.recommendations.strategyLabel}</span>
            <select
              value={strategy}
              onChange={(e) => setStrategy(e.target.value as BonusAllocationStrategy)}
              className={inputCls}
            >
              {STRATEGIES.map((s) => (
                <option key={s} value={s}>
                  {copy.enums.strategies[s]}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
            <span>{copy.recommendations.rewardTypeLabel}</span>
            <select
              value={rewardType}
              onChange={(e) => setRewardType(e.target.value as BonusRewardType)}
              className={inputCls}
            >
              {REWARD_TYPES.map((rt) => (
                <option key={rt} value={rt}>
                  {copy.enums.rewardTypes[rt]}
                </option>
              ))}
            </select>
          </label>

          {(rewardType === 'gift_card' || rewardType === 'physical_reward') && (
            <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
              <span>{copy.recommendations.catalogItemLabel}</span>
              <select
                value={storeItemId}
                onChange={(e) => setStoreItemId(e.target.value)}
                className={inputCls}
              >
                <option value="">—</option>
                {activeCatalogItems.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title} (stock: {item.stock})
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
            <span>{copy.recommendations.cycleNameLabel}</span>
            <input
              value={cycleName}
              onChange={(e) => setCycleName(e.target.value)}
              placeholder={`${periodMonth}`}
              className={inputCls}
            />
          </label>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={generating}
              className="btn-gold-luxury inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4" />
              {generating ? copy.saving : copy.recommendations.generateBtn}
            </button>
          </div>
        </form>
      )}

      {skipped.length > 0 && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 text-xs text-amber-800 dark:text-amber-300">
          <p className="font-semibold">
            {copy.recommendations.skippedNotice} ({skipped.length})
          </p>
          <ul className="mt-2 space-y-1">
            {skipped.map((s) => (
              <li key={s.userId}>
                • <span className="font-semibold">{s.displayName}</span>: {s.reason}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Recommendations Table */}
      <section className="luxury-card rounded-2xl p-5">
        {recommendations.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#E2DED5] bg-[#F7F6F2] px-4 py-10 text-center dark:border-white/10 dark:bg-[#0B0B0B]">
            <Award className="h-6 w-6 text-[#B8901F] dark:text-[#F5C518]" />
            <p className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">
              {copy.recommendations.emptyTitle}
            </p>
            <p className="mt-1 max-w-lg text-xs text-slate-500 dark:text-[#A3A3A3]">
              {copy.recommendations.emptyBody}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-start text-xs">
              <thead>
                <tr className="border-b border-[#E2DED5] text-slate-500 dark:border-white/[0.08] dark:text-[#A3A3A3]">
                  <th className="py-2.5 pe-3 text-start font-semibold">
                    {copy.recommendations.employeeCol}
                  </th>
                  <th className="py-2.5 px-3 text-end font-semibold">
                    {copy.recommendations.scoreCol}
                  </th>
                  <th className="py-2.5 px-3 text-start font-semibold">
                    {copy.recommendations.sourcesCol}
                  </th>
                  <th className="py-2.5 px-3 text-end font-semibold">
                    {copy.recommendations.rewardCol}
                  </th>
                  <th className="py-2.5 px-3 text-start font-semibold">
                    {copy.recommendations.statusCol}
                  </th>
                  <th className="py-2.5 ps-3 text-end font-semibold">
                    {copy.recommendations.inspectBtn}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2DED5]/60 dark:divide-white/[0.06]">
                {recommendations.map((rec) => (
                  <tr key={rec.id} className="text-slate-800 dark:text-[#E5E5E5]">
                    <td className="py-3 pe-3">
                      <p className="font-semibold text-slate-950 dark:text-white">
                        {rec.employeeName}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                        {rec.structureName ?? copy.allDepartments} ·{' '}
                        {copy.enums.strategies[rec.strategyUsed]}
                      </p>
                    </td>
                    <td className="py-3 px-3 text-end font-mono font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                      {rec.performanceSnapshot.weightedCompletionPct !== null
                        ? `${rec.performanceSnapshot.weightedCompletionPct}%`
                        : '—'}
                    </td>
                    <td className="py-3 px-3 text-[11px] text-slate-600 dark:text-[#CFCFCF]">
                      {rec.verifiedDataSources
                        .map((src) => copy.enums.dataSources[src])
                        .join(' · ')}
                    </td>
                    <td className="py-3 px-3 text-end font-mono tabular-nums">
                      <p className="font-semibold text-slate-950 dark:text-white">
                        {rec.rewardType === 'focus_coins'
                          ? `${rec.proposedCoins.toLocaleString()} FC`
                          : fmt(rec.proposedAmount)}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                        {copy.enums.rewardTypes[rec.rewardType]}
                        {rec.rewardStoreItemTitle ? ` · ${rec.rewardStoreItemTitle}` : ''}
                      </p>
                    </td>
                    <td className="py-3 px-3">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {copy.enums.recommendationStatuses[rec.status]}
                      </span>
                      {rec.warnings.length > 0 && (
                        <p className="mt-0.5 flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400">
                          <AlertTriangle className="h-3 w-3" />
                          {rec.warnings.length}
                        </p>
                      )}
                    </td>
                    <td className="py-3 ps-3 text-end">
                      <button
                        type="button"
                        onClick={() => setInspected(rec)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E2DED5] px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:border-[#C5A028] dark:border-white/15 dark:text-[#E5E5E5]"
                      >
                        <Eye className="h-3 w-3" />
                        {copy.recommendations.inspectBtn}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Explainability Drawer / Modal */}
      {inspected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="luxury-card max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-2 border-b border-[#E2DED5] pb-3 dark:border-white/[0.08]">
              <div>
                <h3 className="font-display text-base font-bold text-slate-950 dark:text-white">
                  {inspected.employeeName} — {copy.recommendations.explanationTitle}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-[#A3A3A3]">
                  {copy.enums.rewardTypes[inspected.rewardType]} ·{' '}
                  {inspected.rewardType === 'focus_coins'
                    ? `${inspected.proposedCoins.toLocaleString()} FC`
                    : fmt(inspected.proposedAmount)}
                </p>
              </div>
              <button type="button" onClick={() => setInspected(null)} className="p-1">
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="rounded-xl border border-[#E2DED5] bg-[#F7F6F2] p-3.5 text-xs leading-relaxed text-slate-800 dark:border-white/[0.08] dark:bg-[#0D0D0D] dark:text-[#E5E5E5]">
              {inspected.explanation}
            </p>

            <div>
              <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                {copy.recommendations.fairnessTitle}
              </h4>
              <div className="mt-2 space-y-1.5">
                {inspected.fairnessChecks.map((fc) => (
                  <div
                    key={fc.code}
                    className="flex items-start gap-2 text-xs text-slate-700 dark:text-[#CFCFCF]"
                  >
                    <CheckCircle2
                      className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                        fc.passed ? 'text-emerald-500' : 'text-amber-500'
                      }`}
                    />
                    <span>{fc.message}</span>
                  </div>
                ))}
              </div>
            </div>

            {inspected.warnings.length > 0 && (
              <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-300">
                <p className="font-semibold">{copy.recommendations.warningsTitle}</p>
                <ul className="mt-1.5 space-y-1">
                  {inspected.warnings.map((w, i) => (
                    <li key={i}>• {w}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="space-y-2">
              {inspected.performanceSnapshot.goalSummaries.map((gs) => (
                <div
                  key={gs.goalId}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#E2DED5] px-3 py-2 text-xs dark:border-white/[0.08]"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-900 dark:text-white">
                      {gs.goalName}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                      {copy.enums.dataSources[gs.dataSource]} ·{' '}
                      {copy.enums.verificationStatuses[gs.verificationStatus]}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono font-semibold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                    {gs.completionPct !== null ? `${gs.completionPct}%` : '—'} (w={gs.weight})
                  </span>
                </div>
              ))}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setInspected(null)}
                className="btn-gold-luxury rounded-xl px-4 py-2 text-xs font-semibold"
              >
                {copy.close}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface BonusApprovalsTabProps {
  dashboard: BonusDashboardPayload;
  copy: BonusCopyDictionary;
  locale: Locale;
  canReviewManager: boolean;
  canReviewHr: boolean;
  canApproveFinal: boolean;
  onRefresh: () => Promise<void>;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

export function BonusApprovalsTab({
  dashboard,
  copy,
  locale,
  canReviewManager,
  canReviewHr,
  canApproveFinal,
  onRefresh,
  onError,
  onNotice,
}: BonusApprovalsTabProps) {
  const { recommendations, approvals, currency } = dashboard;
  const fmt = (n: number) => formatBonusMoney(n, currency, locale);

  const pendingRecs = recommendations.filter((r) =>
    [
      'generated',
      'manager_review',
      'hr_review',
      'final_approval',
      'returned_for_revision',
      'verification_requested',
    ].includes(r.status)
  );

  const [activeRec, setActiveRec] = useState<BonusRecommendationRecord | null>(null);
  const [comment, setComment] = useState('');
  const [internalNotes, setInternalNotes] = useState('');
  const [modifiedAmount, setModifiedAmount] = useState<number>(0);
  const [modifiedCoins, setModifiedCoins] = useState<number>(0);
  const [submitting, setSubmitting] = useState(false);

  const stageLabel = (stage: BonusRecommendationRecord['currentStage']) => {
    if (stage === 'manager') return copy.approvals.stageManager;
    if (stage === 'hr') return copy.approvals.stageHr;
    if (stage === 'final') return copy.approvals.stageFinal;
    if (stage === 'approved') return copy.approvals.stageApproved;
    return copy.approvals.stageClosed;
  };

  const canActOn = (rec: BonusRecommendationRecord) => {
    if (rec.currentStage === 'manager') return canReviewManager || canApproveFinal;
    if (rec.currentStage === 'hr') return canReviewHr || canApproveFinal;
    if (rec.currentStage === 'final') return canApproveFinal;
    return false;
  };

  const openActionModal = (rec: BonusRecommendationRecord) => {
    setActiveRec(rec);
    setComment('');
    setInternalNotes(rec.internalManagerNotes ?? '');
    setModifiedAmount(rec.proposedAmount);
    setModifiedCoins(rec.proposedCoins);
  };

  const submitAction = async (action: BonusApprovalAction) => {
    if (!activeRec) return;
    setSubmitting(true);
    try {
      await bonusApi.reviewRecommendation(activeRec.id, {
        action,
        comment: comment.trim() || undefined,
        internalManagerNotes: internalNotes.trim() || undefined,
        modifiedAmount:
          activeRec.rewardType !== 'focus_coins' ? Number(modifiedAmount) : undefined,
        modifiedCoins:
          activeRec.rewardType === 'focus_coins' ? Number(modifiedCoins) : undefined,
        idempotencyKey: `${activeRec.id}:${activeRec.currentStage}:${action}:${Date.now()}`,
      });
      setActiveRec(null);
      await onRefresh();
      onNotice(`${action} — ${activeRec.employeeName}`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Approval action failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white">
          {copy.approvals.heading}
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-[#A3A3A3]">
          {copy.approvals.subtitle}
        </p>
      </div>

      {/* Pending Queue */}
      <section className="luxury-card rounded-2xl p-5">
        {pendingRecs.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500 dark:text-[#A3A3A3]">
            {copy.approvals.noPendingApprovals}
          </p>
        ) : (
          <div className="space-y-3">
            {pendingRecs.map((rec) => {
              const allowed = canActOn(rec);
              return (
                <div
                  key={rec.id}
                  className="flex flex-col justify-between gap-4 rounded-xl border border-[#E2DED5] bg-[#F7F6F2] p-4 dark:border-white/[0.08] dark:bg-[#0D0D0D] lg:flex-row lg:items-center"
                >
                  <div className="space-y-1 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-sm font-bold text-slate-950 dark:text-white">
                        {rec.employeeName}
                      </span>
                      <span className="font-mono font-bold text-[#8B6D1B] dark:text-[#FFE26A]">
                        {rec.rewardType === 'focus_coins'
                          ? `${rec.proposedCoins.toLocaleString()} FC`
                          : fmt(rec.proposedAmount)}
                      </span>
                      <span className="text-slate-500 dark:text-[#A3A3A3]">
                        · {copy.enums.rewardTypes[rec.rewardType]}
                      </span>
                    </div>
                    <p className="text-slate-600 dark:text-[#CFCFCF]">
                      {copy.approvals.stageLabel}:{' '}
                      <strong className="text-slate-900 dark:text-white">
                        {stageLabel(rec.currentStage)}
                      </strong>{' '}
                      ({copy.enums.recommendationStatuses[rec.status]})
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                      {rec.explanation}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={!allowed}
                      onClick={() => openActionModal(rec)}
                      className="btn-gold-luxury rounded-xl px-4 py-2 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      {copy.approvals.approveBtn} / {copy.approvals.modifyBtn}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Immutable Approval History */}
      <section className="luxury-card rounded-2xl p-5">
        <h3 className="font-display text-sm font-bold text-slate-950 dark:text-white">
          {copy.approvals.historyTitle} ({approvals.length})
        </h3>
        {approvals.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500 dark:text-[#A3A3A3]">
            {copy.dashboard.noAuditYet}
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[680px] text-start text-xs">
              <thead>
                <tr className="border-b border-[#E2DED5] text-slate-500 dark:border-white/[0.08] dark:text-[#A3A3A3]">
                  <th className="py-2 pe-3 text-start font-semibold">{copy.approvals.stageLabel}</th>
                  <th className="py-2 px-3 text-start font-semibold">Reviewer</th>
                  <th className="py-2 px-3 text-end font-semibold">Amount</th>
                  <th className="py-2 px-3 text-start font-semibold">
                    {copy.approvals.commentLabel}
                  </th>
                  <th className="py-2 ps-3 text-end font-semibold">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2DED5]/60 dark:divide-white/[0.06]">
                {approvals.slice(0, 30).map((step) => (
                  <tr key={step.id} className="text-slate-800 dark:text-[#E5E5E5]">
                    <td className="py-2.5 pe-3 font-medium">
                      {step.stage} · {step.action}
                    </td>
                    <td className="py-2.5 px-3">{step.actorName}</td>
                    <td className="py-2.5 px-3 text-end font-mono tabular-nums">
                      {step.newCoins > 0
                        ? `${step.previousCoins} → ${step.newCoins} FC`
                        : `${fmt(step.previousAmount)} → ${fmt(step.newAmount)}`}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-[#CFCFCF]">
                      {step.comment || '—'}
                    </td>
                    <td className="py-2.5 ps-3 text-end font-mono text-[11px] tabular-nums text-slate-500 dark:text-[#A3A3A3]">
                      {new Date(step.createdAt).toLocaleString(
                        locale === 'he' ? 'he-IL' : locale === 'ka' ? 'ka-GE' : 'en-US'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Review Action Modal */}
      {activeRec && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="luxury-card w-full max-w-xl rounded-2xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-2 border-b border-[#E2DED5] pb-3 dark:border-white/[0.08]">
              <div>
                <h3 className="font-display text-base font-bold text-slate-950 dark:text-white">
                  {activeRec.employeeName} — {stageLabel(activeRec.currentStage)}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-[#A3A3A3]">
                  {copy.enums.rewardTypes[activeRec.rewardType]} · Recommended:{' '}
                  {activeRec.rewardType === 'focus_coins'
                    ? `${activeRec.recommendedCoins} FC`
                    : fmt(activeRec.recommendedAmount)}
                </p>
              </div>
              <button type="button" onClick={() => setActiveRec(null)} className="p-1">
                <X className="h-4 w-4" />
              </button>
            </div>

            {activeRec.rewardType === 'focus_coins' ? (
              <label className="block space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
                <span>{copy.approvals.modifiedCoinsLabel}</span>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={modifiedCoins}
                  onChange={(e) => setModifiedCoins(Number(e.target.value))}
                  className={inputCls}
                />
              </label>
            ) : (
              <label className="block space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
                <span>
                  {copy.approvals.modifiedAmountLabel} ({currency})
                </span>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={modifiedAmount}
                  onChange={(e) => setModifiedAmount(Number(e.target.value))}
                  className={inputCls}
                />
              </label>
            )}

            <label className="block space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
              <span>{copy.approvals.commentLabel}</span>
              <textarea
                rows={2}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                className={inputCls}
              />
              <span className="text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                {copy.approvals.commentRequiredHint}
              </span>
            </label>

            <label className="block space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
              <span>{copy.approvals.internalNotesLabel}</span>
              <textarea
                rows={2}
                value={internalNotes}
                onChange={(e) => setInternalNotes(e.target.value)}
                className={inputCls}
              />
            </label>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => submitAction('request_verification')}
                className="inline-flex items-center gap-1 rounded-xl border border-[#E2DED5] px-3 py-2 text-xs font-semibold text-slate-700 dark:border-white/15 dark:text-[#CFCFCF]"
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                {copy.approvals.requestVerificationBtn}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => submitAction('return_for_revision')}
                className="inline-flex items-center gap-1 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-800 dark:text-amber-300"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {copy.approvals.returnBtn}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => submitAction('reject')}
                className="inline-flex items-center gap-1 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-700 dark:text-red-300"
              >
                <XCircle className="h-3.5 w-3.5" />
                {copy.approvals.rejectBtn}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => submitAction('modify_amount')}
                className="inline-flex items-center gap-1 rounded-xl border border-[#C5A028]/50 bg-[#F5C518]/10 px-3 py-2 text-xs font-semibold text-[#8B6D1B] dark:text-[#FFE26A]"
              >
                {copy.approvals.modifyBtn}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => submitAction('approve')}
                className="btn-gold-luxury inline-flex items-center gap-1 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-60"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {copy.approvals.approveBtn}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
