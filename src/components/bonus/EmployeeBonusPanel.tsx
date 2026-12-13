import { useCallback, useEffect, useState } from 'react';
import { Award, Coins, Gift, Lock, Target, Wallet } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import { BONUS_COPY, formatBonusMoney } from '../../i18n/bonusCopy';
import type { EmployeeBonusSummaryPayload } from '../../server/types';
import { bonusApi } from '../../services/bonusApiClient';

interface EmployeeBonusPanelProps {
  compact?: boolean;
}

export function EmployeeBonusPanel({ compact = false }: EmployeeBonusPanelProps) {
  const { locale } = useI18n();
  const copy = BONUS_COPY[locale];

  const [summary, setSummary] = useState<EmployeeBonusSummaryPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      const data = await bonusApi.getEmployeeSummary();
      setSummary(data);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  if (loading) {
    return (
      <section className="luxury-card rounded-2xl p-5">
        <div className="h-24 animate-pulse rounded-xl bg-[#F0EDE6] dark:bg-[#141414]" />
      </section>
    );
  }

  if (failed || !summary) {
    return null;
  }

  const fmt = (n: number, curr = summary.currency) => formatBonusMoney(n, curr, locale);
  const goalsToShow = compact ? summary.myGoals.slice(0, 4) : summary.myGoals;
  const rewardsToShow = compact ? summary.approvedRewards.slice(0, 4) : summary.approvedRewards;

  return (
    <section className="luxury-card space-y-5 rounded-2xl p-5 sm:p-6">
      <div className="flex flex-col justify-between gap-2 border-b border-[#E2DED5] pb-4 dark:border-white/[0.08] sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-[#B8901F] dark:text-[#F5C518]" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-slate-950 dark:text-white sm:text-lg">
              {copy.employeePortal.sectionTitle}
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-600 dark:text-[#A3A3A3]">
            {copy.employeePortal.sectionSubtitle}
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-[#A3A3A3]">
          <Lock className="h-3 w-3 text-[#B8901F] dark:text-[#F5C518]" aria-hidden="true" />
          {copy.employeePortal.privacyNote}
        </span>
      </div>

      {/* Personal Summary KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E2DED5] bg-[#F7F6F2] p-3.5 dark:border-white/[0.08] dark:bg-[#0D0D0D]">
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-[#A3A3A3]">
            <span>{copy.employeePortal.weightedCompletion}</span>
            <Target className="h-3.5 w-3.5 text-[#B8901F] dark:text-[#F5C518]" />
          </div>
          <p className="mt-1.5 font-mono text-lg font-bold tabular-nums text-slate-950 dark:text-white">
            {summary.performanceSummary?.weightedCompletionPct !== null &&
            summary.performanceSummary?.weightedCompletionPct !== undefined
              ? `${summary.performanceSummary.weightedCompletionPct}%`
              : '—'}
          </p>
        </div>

        <div className="rounded-xl border border-[#E2DED5] bg-[#F7F6F2] p-3.5 dark:border-white/[0.08] dark:bg-[#0D0D0D]">
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-[#A3A3A3]">
            <span>{copy.employeePortal.approvedCash}</span>
            <Wallet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="mt-1.5 font-mono text-lg font-bold tabular-nums text-slate-950 dark:text-white">
            {fmt(summary.totals.approvedCashTotal)}
          </p>
        </div>

        <div className="rounded-xl border border-[#E2DED5] bg-[#F7F6F2] p-3.5 dark:border-white/[0.08] dark:bg-[#0D0D0D]">
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-[#A3A3A3]">
            <span>{copy.employeePortal.approvedPerks}</span>
            <Gift className="h-3.5 w-3.5 text-[#B8901F] dark:text-[#F5C518]" />
          </div>
          <p className="mt-1.5 font-mono text-lg font-bold tabular-nums text-slate-950 dark:text-white">
            {summary.totals.approvedBenefitsCount}
          </p>
        </div>

        <div className="rounded-xl border border-[#E2DED5] bg-[#F7F6F2] p-3.5 dark:border-white/[0.08] dark:bg-[#0D0D0D]">
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-[#A3A3A3]">
            <span>{copy.employeePortal.focusCoinsAwarded}</span>
            <Coins className="h-3.5 w-3.5 text-[#B8901F] dark:text-[#F5C518]" />
          </div>
          <p className="mt-1.5 font-mono text-lg font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
            {summary.totals.approvedFocusCoinsTotal.toLocaleString()} FC
          </p>
        </div>
      </div>

      {/* Two-Column Personal Goals & Approved Rewards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Personal & Team Goals */}
        <div className="space-y-3">
          <h3 className="font-display text-sm font-bold text-slate-950 dark:text-white">
            {copy.employeePortal.myPerformanceGoals} ({summary.myGoals.length})
          </h3>
          {goalsToShow.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[#E2DED5] bg-[#F7F6F2] p-4 text-xs text-slate-500 dark:border-white/10 dark:bg-[#0B0B0B] dark:text-[#A3A3A3]">
              {copy.employeePortal.noBonusGoalsYet}
            </p>
          ) : (
            <div className="space-y-2.5">
              {goalsToShow.map((g) => (
                <div
                  key={g.id}
                  className="rounded-xl border border-[#E2DED5] bg-[#F7F6F2]/70 p-3.5 text-xs dark:border-white/[0.08] dark:bg-[#0D0D0D]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-950 dark:text-white">{g.name}</span>
                    <span className="font-mono font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                      {g.status === 'excused_leave' || g.status === 'not_applicable'
                        ? copy.employeePortal.excusedBadge
                        : g.completionPct !== null
                        ? `${g.completionPct}%`
                        : copy.enums.verificationStatuses[g.verificationStatus]}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                    {copy.enums.categories[g.category]} · {copy.enums.scopes[g.scope]} ·{' '}
                    <span className="font-mono tabular-nums">
                      {g.currentValue.toLocaleString()} / {g.targetValue.toLocaleString()}{' '}
                      {g.unitLabel ?? ''}
                    </span>{' '}
                    · w={g.weight}
                  </p>
                  {g.completionPct !== null &&
                    g.status !== 'excused_leave' &&
                    g.status !== 'not_applicable' && (
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#E2DED5] dark:bg-white/[0.08]">
                        <div
                          className="h-full rounded-full bg-[#D4AF37]"
                          style={{ width: `${Math.min(100, Math.max(0, g.completionPct))}%` }}
                        />
                      </div>
                    )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Approved Rewards */}
        <div className="space-y-3">
          <h3 className="font-display text-sm font-bold text-slate-950 dark:text-white">
            {copy.employeePortal.myApprovedRewards} ({summary.approvedRewards.length})
          </h3>
          {rewardsToShow.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[#E2DED5] bg-[#F7F6F2] p-4 text-xs text-slate-500 dark:border-white/10 dark:bg-[#0B0B0B] dark:text-[#A3A3A3]">
              {copy.employeePortal.noApprovedRewardsYet}
            </p>
          ) : (
            <div className="space-y-2.5">
              {rewardsToShow.map((rw) => (
                <div
                  key={rw.id}
                  className="rounded-xl border border-[#E2DED5] bg-[#F7F6F2]/70 p-3.5 text-xs dark:border-white/[0.08] dark:bg-[#0D0D0D]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-950 dark:text-white">
                      {copy.enums.rewardTypes[rw.rewardType]}
                      {rw.rewardStoreItemTitle ? ` · ${rw.rewardStoreItemTitle}` : ''}
                    </span>
                    <span className="font-mono font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                      {rw.rewardType === 'focus_coins'
                        ? `${rw.focusCoinsAmount.toLocaleString()} FC`
                        : fmt(rw.monetaryAmount, rw.currency)}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-600 dark:text-[#CFCFCF]">
                    {rw.periodMonth} · {copy.enums.payoutStatuses[rw.payoutStatus]}
                  </p>
                  {rw.eligibilityExplanation && (
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                      <strong className="font-medium text-slate-700 dark:text-[#CFCFCF]">
                        {copy.employeePortal.eligibilityLabel}:
                      </strong>{' '}
                      {rw.eligibilityExplanation}
                    </p>
                  )}
                  {rw.redemptionCode && (
                    <p className="mt-1 font-mono text-[11px] text-slate-800 dark:text-[#FFE26A]">
                      {copy.employeePortal.redemptionCode}: {rw.redemptionCode}
                    </p>
                  )}
                  {rw.redemptionConditions && (
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                      {copy.employeePortal.conditionsLabel}: {rw.redemptionConditions}
                    </p>
                  )}
                  {rw.rewardExpiresAt && (
                    <p className="mt-0.5 font-mono text-[10px] text-slate-500 dark:text-[#8A8A8A]">
                      {copy.employeePortal.expiresLabel}:{' '}
                      {new Date(rw.rewardExpiresAt).toLocaleDateString(
                        locale === 'he' ? 'he-IL' : locale === 'ka' ? 'ka-GE' : 'en-US'
                      )}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
