import { useEffect, useState } from 'react';
import { AlertTriangle, Building2, Coins, Lock, Save, Wallet } from 'lucide-react';
import type {
  BonusDashboardPayload,
  BonusRolloverPolicy,
  StructureUnitRecord,
} from '../../server/types';
import type { BonusCopyDictionary } from '../../i18n/bonusCopy';
import { formatBonusMoney } from '../../i18n/bonusCopy';
import type { Locale } from '../../i18n/locales';
import { bonusApi } from '../../services/bonusApiClient';

interface BonusBudgetsTabProps {
  dashboard: BonusDashboardPayload;
  structures: StructureUnitRecord[];
  copy: BonusCopyDictionary;
  locale: Locale;
  canManageBudgets: boolean;
  canManageMonthlyBudgets: boolean;
  canUseDepartmentBudgets: boolean;
  onRefresh: () => Promise<void>;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

const inputCls =
  'w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#C5A028] dark:border-white/[0.12] dark:bg-[#0D0D0D] dark:text-white dark:focus:border-[#F5C518]';

export function BonusBudgetsTab({
  dashboard,
  structures,
  copy,
  locale,
  canManageBudgets,
  canManageMonthlyBudgets,
  canUseDepartmentBudgets,
  onRefresh,
  onError,
  onNotice,
}: BonusBudgetsTabProps) {
  const { activeBudget, currency, periodMonth } = dashboard;
  const fmt = (n: number) => formatBonusMoney(n, currency, locale);

  const [monthlyLimit, setMonthlyLimit] = useState(activeBudget?.budget.monthlyLimit ?? 0);
  const [quarterlyLimit, setQuarterlyLimit] = useState(activeBudget?.budget.quarterlyLimit ?? 0);
  const [annualLimit, setAnnualLimit] = useState(activeBudget?.budget.annualLimit ?? 0);
  const [cashPool, setCashPool] = useState(activeBudget?.budget.pools.cash ?? 0);
  const [giftCardsPool, setGiftCardsPool] = useState(activeBudget?.budget.pools.giftCards ?? 0);
  const [physicalPool, setPhysicalPool] = useState(activeBudget?.budget.pools.physicalRewards ?? 0);
  const [focusCoinsPool, setFocusCoinsPool] = useState(activeBudget?.budget.pools.focusCoins ?? 0);
  const [employeeMin, setEmployeeMin] = useState(activeBudget?.budget.employeeMinReward ?? 0);
  const [employeeMax, setEmployeeMax] = useState(activeBudget?.budget.employeeMaxReward ?? 0);
  const [employeeMaxCoins, setEmployeeMaxCoins] = useState(
    activeBudget?.budget.employeeMaxFocusCoins ?? 5000
  );
  const [rolloverPolicy, setRolloverPolicy] = useState<BonusRolloverPolicy>(
    activeBudget?.budget.rolloverPolicy ?? 'none'
  );
  const [rolloverCap, setRolloverCap] = useState(activeBudget?.budget.rolloverCapAmount ?? 0);
  const [warningThreshold, setWarningThreshold] = useState(
    activeBudget?.budget.warningThresholdPct ?? 75
  );
  const [criticalThreshold, setCriticalThreshold] = useState(
    activeBudget?.budget.criticalThresholdPct ?? 90
  );
  const [notes, setNotes] = useState(activeBudget?.budget.notes ?? '');
  const [savingBudget, setSavingBudget] = useState(false);

  // Department sub-budget allocation form
  const [allocStructureId, setAllocStructureId] = useState(structures[0]?.id ?? '');
  const [allocCash, setAllocCash] = useState(0);
  const [allocGift, setAllocGift] = useState(0);
  const [allocPhysical, setAllocPhysical] = useState(0);
  const [allocCoins, setAllocCoins] = useState(0);
  const [allocMaxOverride, setAllocMaxOverride] = useState('');
  const [savingAlloc, setSavingAlloc] = useState(false);

  useEffect(() => {
    setMonthlyLimit(activeBudget?.budget.monthlyLimit ?? 0);
    setQuarterlyLimit(activeBudget?.budget.quarterlyLimit ?? 0);
    setAnnualLimit(activeBudget?.budget.annualLimit ?? 0);
    setCashPool(activeBudget?.budget.pools.cash ?? 0);
    setGiftCardsPool(activeBudget?.budget.pools.giftCards ?? 0);
    setPhysicalPool(activeBudget?.budget.pools.physicalRewards ?? 0);
    setFocusCoinsPool(activeBudget?.budget.pools.focusCoins ?? 0);
    setEmployeeMin(activeBudget?.budget.employeeMinReward ?? 0);
    setEmployeeMax(activeBudget?.budget.employeeMaxReward ?? 0);
    setEmployeeMaxCoins(activeBudget?.budget.employeeMaxFocusCoins ?? 5000);
    setRolloverPolicy(activeBudget?.budget.rolloverPolicy ?? 'none');
    setRolloverCap(activeBudget?.budget.rolloverCapAmount ?? 0);
    setWarningThreshold(activeBudget?.budget.warningThresholdPct ?? 75);
    setCriticalThreshold(activeBudget?.budget.criticalThresholdPct ?? 90);
    setNotes(activeBudget?.budget.notes ?? '');
  }, [activeBudget, periodMonth]);

  useEffect(() => {
    if (!allocStructureId && structures.length > 0) {
      setAllocStructureId(structures[0].id);
      return;
    }
    const existing = activeBudget?.allocations.find((a) => a.structureId === allocStructureId);
    if (existing) {
      setAllocCash(existing.cashAllocated);
      setAllocGift(existing.giftCardsAllocated);
      setAllocPhysical(existing.physicalRewardsAllocated);
      setAllocCoins(existing.focusCoinsAllocated);
      setAllocMaxOverride(
        existing.employeeMaxRewardOverride !== undefined
          ? String(existing.employeeMaxRewardOverride)
          : ''
      );
    } else {
      setAllocCash(0);
      setAllocGift(0);
      setAllocPhysical(0);
      setAllocCoins(0);
      setAllocMaxOverride('');
    }
  }, [allocStructureId, activeBudget, structures]);

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageBudgets) return;
    setSavingBudget(true);
    try {
      await bonusApi.upsertBudget({
        periodMonth,
        monthlyLimit: Number(monthlyLimit) || 0,
        quarterlyLimit: Number(quarterlyLimit) || 0,
        annualLimit: Number(annualLimit) || 0,
        pools: {
          cash: Number(cashPool) || 0,
          giftCards: Number(giftCardsPool) || 0,
          physicalRewards: Number(physicalPool) || 0,
          focusCoins: Number(focusCoinsPool) || 0,
        },
        employeeMinReward: Number(employeeMin) || 0,
        employeeMaxReward: Number(employeeMax) || 0,
        employeeMaxFocusCoins: Number(employeeMaxCoins) || 0,
        rolloverPolicy,
        rolloverCapAmount: Number(rolloverCap) || 0,
        warningThresholdPct: Number(warningThreshold) || 75,
        criticalThresholdPct: Number(criticalThreshold) || 90,
        notes: notes.trim() || undefined,
      });
      await onRefresh();
      onNotice(`${copy.budgets.configureBudgetBtn} (${periodMonth})`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save budget.');
    } finally {
      setSavingBudget(false);
    }
  };

  const handleSaveAllocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageBudgets || !activeBudget || !allocStructureId) return;
    setSavingAlloc(true);
    try {
      await bonusApi.upsertBudgetAllocation(activeBudget.budget.id, {
        structureId: allocStructureId,
        cashAllocated: Number(allocCash) || 0,
        giftCardsAllocated: Number(allocGift) || 0,
        physicalRewardsAllocated: Number(allocPhysical) || 0,
        focusCoinsAllocated: Number(allocCoins) || 0,
        employeeMaxRewardOverride:
          allocMaxOverride.trim() !== '' ? Number(allocMaxOverride) : null,
      });
      await onRefresh();
      onNotice(copy.budgets.saveAllocationBtn);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save department allocation.');
    } finally {
      setSavingAlloc(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white">
          {copy.budgets.heading}
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-[#A3A3A3]">{copy.budgets.subtitle}</p>
      </div>

      {/* Live Pool Utilization Summary */}
      {activeBudget && (
        <div className="space-y-4">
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

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {(
              [
                {
                  key: 'cash',
                  label: copy.budgets.cashPool,
                  data: activeBudget.poolsUsage.cash,
                  isCoins: false,
                },
                {
                  key: 'giftCards',
                  label: copy.budgets.giftCardsPool,
                  data: activeBudget.poolsUsage.giftCards,
                  isCoins: false,
                },
                {
                  key: 'physicalRewards',
                  label: copy.budgets.physicalPool,
                  data: activeBudget.poolsUsage.physicalRewards,
                  isCoins: false,
                },
                {
                  key: 'focusCoins',
                  label: copy.budgets.focusCoinsPoolLabel,
                  data: activeBudget.poolsUsage.focusCoins,
                  isCoins: true,
                },
              ] as const
            ).map((pool) => {
              const used = pool.data.reserved + pool.data.approved + pool.data.distributed;
              const pct = pool.data.limit > 0 ? Math.min(100, Math.round((used / pool.data.limit) * 100)) : 0;
              const show = (val: number) =>
                pool.isCoins ? `${val.toLocaleString()} FC` : fmt(val);
              return (
                <div key={pool.key} className="luxury-card rounded-2xl p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-600 dark:text-[#CFCFCF]">
                      {pool.label}
                    </span>
                    {pool.isCoins ? (
                      <Coins className="h-4 w-4 text-[#B8901F] dark:text-[#F5C518]" />
                    ) : (
                      <Wallet className="h-4 w-4 text-[#B8901F] dark:text-[#F5C518]" />
                    )}
                  </div>
                  <p className="mt-2 font-mono text-lg font-bold tabular-nums text-slate-950 dark:text-white">
                    {show(pool.data.limit)}
                  </p>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#E2DED5] dark:bg-white/[0.08]">
                    <div
                      className="h-full rounded-full bg-[#D4AF37]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <dl className="mt-3 grid grid-cols-2 gap-x-2 gap-y-1 text-[11px]">
                    <div className="flex justify-between gap-1 text-slate-500 dark:text-[#A3A3A3]">
                      <dt>{copy.budgets.reserved}</dt>
                      <dd className="font-mono tabular-nums text-slate-900 dark:text-white">
                        {show(pool.data.reserved)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-1 text-slate-500 dark:text-[#A3A3A3]">
                      <dt>{copy.budgets.approved}</dt>
                      <dd className="font-mono tabular-nums text-slate-900 dark:text-white">
                        {show(pool.data.approved)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-1 text-slate-500 dark:text-[#A3A3A3]">
                      <dt>{copy.budgets.distributed}</dt>
                      <dd className="font-mono tabular-nums text-slate-900 dark:text-white">
                        {show(pool.data.distributed)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-1 text-slate-500 dark:text-[#A3A3A3]">
                      <dt>{copy.budgets.remaining}</dt>
                      <dd className="font-mono font-semibold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                        {show(pool.data.remaining)}
                      </dd>
                    </div>
                  </dl>
                </div>
              );
            })}
          </div>

          {activeBudget.budget.rolledOverFromPrevious > 0 && (
            <p className="text-xs text-slate-600 dark:text-[#CFCFCF]">
              {copy.budgets.rolledOverNote}:{' '}
              <span className="font-mono font-semibold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                +{fmt(activeBudget.budget.rolledOverFromPrevious)}
              </span>
            </p>
          )}
        </div>
      )}

      {/* Monthly Budget Configuration Form */}
      <form onSubmit={handleSaveBudget} className="luxury-card space-y-5 rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2DED5] pb-4 dark:border-white/[0.08]">
          <div>
            <h3 className="font-display text-base font-bold text-slate-950 dark:text-white">
              {copy.periodLabel}: <span className="font-mono">{periodMonth}</span> ({currency})
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-[#A3A3A3]">
              {copy.budgets.focusCoinsSeparateNote}
            </p>
          </div>
          {canManageBudgets && canManageMonthlyBudgets && (
            <button
              type="submit"
              disabled={savingBudget}
              className="btn-gold-luxury inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {savingBudget ? copy.saving : copy.budgets.configureBudgetBtn}
            </button>
          )}
        </div>

        {!canManageMonthlyBudgets && (
          <div className="flex items-center gap-2.5 rounded-xl border border-[#F5C518]/35 bg-[#F5C518]/10 px-4 py-3 text-xs font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
            <Lock className="h-4 w-4 shrink-0" />
            <span>
              {locale === 'he'
                ? 'ניהול תקציבי מטבעות חודשיים זמין החל מחבילת Growth.'
                : locale === 'ka'
                ? 'ყოველთვიური მონეტების ბიუჯეტები ხელმისაწვდომია Growth გეგმიდან.'
                : 'Monthly coin & reward budgets are available starting on the Growth plan.'}
            </span>
          </div>
        )}

        <fieldset
          disabled={!canManageBudgets || !canManageMonthlyBudgets}
          className="space-y-5 disabled:opacity-65"
        >
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <label className="space-y-1.5 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
              <span>
                {copy.budgets.monthlyLimit} ({currency})
              </span>
              <input
                type="number"
                min={0}
                step="any"
                value={monthlyLimit}
                onChange={(e) => setMonthlyLimit(Number(e.target.value))}
                className={inputCls}
              />
            </label>
            <label className="space-y-1.5 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
              <span>
                {copy.budgets.quarterlyLimit} ({currency})
              </span>
              <input
                type="number"
                min={0}
                step="any"
                value={quarterlyLimit}
                onChange={(e) => setQuarterlyLimit(Number(e.target.value))}
                className={inputCls}
              />
            </label>
            <label className="space-y-1.5 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
              <span>
                {copy.budgets.annualLimit} ({currency})
              </span>
              <input
                type="number"
                min={0}
                step="any"
                value={annualLimit}
                onChange={(e) => setAnnualLimit(Number(e.target.value))}
                className={inputCls}
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="space-y-1.5 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
              <span>
                {copy.budgets.cashPool} ({currency})
              </span>
              <input
                type="number"
                min={0}
                step="any"
                value={cashPool}
                onChange={(e) => setCashPool(Number(e.target.value))}
                className={inputCls}
              />
            </label>
            <label className="space-y-1.5 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
              <span>
                {copy.budgets.giftCardsPool} ({currency})
              </span>
              <input
                type="number"
                min={0}
                step="any"
                value={giftCardsPool}
                onChange={(e) => setGiftCardsPool(Number(e.target.value))}
                className={inputCls}
              />
            </label>
            <label className="space-y-1.5 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
              <span>
                {copy.budgets.physicalPool} ({currency})
              </span>
              <input
                type="number"
                min={0}
                step="any"
                value={physicalPool}
                onChange={(e) => setPhysicalPool(Number(e.target.value))}
                className={inputCls}
              />
            </label>
            <label className="space-y-1.5 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
              <span>{copy.budgets.focusCoinsPoolLabel}</span>
              <input
                type="number"
                min={0}
                step={1}
                value={focusCoinsPool}
                onChange={(e) => setFocusCoinsPool(Number(e.target.value))}
                className={inputCls}
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <label className="space-y-1.5 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
              <span>
                {copy.budgets.employeeMin} ({currency})
              </span>
              <input
                type="number"
                min={0}
                step="any"
                value={employeeMin}
                onChange={(e) => setEmployeeMin(Number(e.target.value))}
                className={inputCls}
              />
            </label>
            <label className="space-y-1.5 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
              <span>
                {copy.budgets.employeeMax} ({currency})
              </span>
              <input
                type="number"
                min={0}
                step="any"
                value={employeeMax}
                onChange={(e) => setEmployeeMax(Number(e.target.value))}
                className={inputCls}
              />
            </label>
            <label className="space-y-1.5 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
              <span>{copy.budgets.employeeMaxCoins}</span>
              <input
                type="number"
                min={0}
                step={1}
                value={employeeMaxCoins}
                onChange={(e) => setEmployeeMaxCoins(Number(e.target.value))}
                className={inputCls}
              />
            </label>
            <label className="space-y-1.5 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
              <span>{copy.budgets.warningThreshold}</span>
              <input
                type="number"
                min={1}
                max={100}
                value={warningThreshold}
                onChange={(e) => setWarningThreshold(Number(e.target.value))}
                className={inputCls}
              />
            </label>
            <label className="space-y-1.5 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
              <span>{copy.budgets.criticalThreshold}</span>
              <input
                type="number"
                min={1}
                max={100}
                value={criticalThreshold}
                onChange={(e) => setCriticalThreshold(Number(e.target.value))}
                className={inputCls}
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <label className="space-y-1.5 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
              <span>{copy.budgets.rolloverPolicy}</span>
              <select
                value={rolloverPolicy}
                onChange={(e) => setRolloverPolicy(e.target.value as BonusRolloverPolicy)}
                className={inputCls}
              >
                {(['none', 'carry_unused_capped', 'carry_unused_full'] as BonusRolloverPolicy[]).map(
                  (policy) => (
                    <option key={policy} value={policy}>
                      {copy.enums.rolloverPolicies[policy]}
                    </option>
                  )
                )}
              </select>
            </label>

            <label className="space-y-1.5 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
              <span>
                {copy.budgets.rolloverCap} ({currency})
              </span>
              <input
                type="number"
                min={0}
                step="any"
                value={rolloverCap}
                onChange={(e) => setRolloverCap(Number(e.target.value))}
                disabled={rolloverPolicy !== 'carry_unused_capped'}
                className={inputCls}
              />
            </label>

            <label className="space-y-1.5 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
              <span>{copy.budgets.notes}</span>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className={inputCls}
              />
            </label>
          </div>
        </fieldset>
      </form>

      {/* Department / Team Sub-Budgets */}
      <section className="luxury-card space-y-5 rounded-2xl p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-display flex items-center gap-2 text-base font-bold text-slate-950 dark:text-white">
              <Building2 className="h-4 w-4 text-[#B8901F] dark:text-[#F5C518]" />
              {copy.budgets.deptAllocationsTitle}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-[#A3A3A3]">
              {copy.budgets.deptAllocationsSubtitle}
            </p>
          </div>
          {!canUseDepartmentBudgets && (
            <span className="rounded-lg border border-[#F5C518]/40 bg-[#F5C518]/10 px-2.5 py-0.5 text-[11px] font-bold text-[#8B6D1B] dark:text-[#FFE26A]">
              Enterprise
            </span>
          )}
        </div>

        {!canUseDepartmentBudgets ? (
          <div className="flex items-center gap-2.5 rounded-xl border border-dashed border-[#F5C518]/40 bg-[#F5C518]/5 p-4 text-xs text-[#8B6D1B] dark:text-[#FFE26A]">
            <Lock className="h-4 w-4 shrink-0" />
            <span>
              {locale === 'he'
                ? 'הקצאת תקציבי משנה לפי מחלקה זמינה למנויי Enterprise בלבד.'
                : locale === 'ka'
                ? 'დეპარტამენტების ქვებიუჯეტები ხელმისაწვდომია მხოლოდ Enterprise გეგმაში.'
                : 'Department-level sub-budget allocations require an active Enterprise subscription.'}
            </span>
          </div>
        ) : !activeBudget ? (
          <p className="rounded-xl border border-dashed border-[#E2DED5] bg-[#F7F6F2] p-4 text-xs text-slate-600 dark:border-white/10 dark:bg-[#0B0B0B] dark:text-[#A3A3A3]">
            {copy.budgets.noBudgetForMonth}
          </p>
        ) : (
          <>
            {canManageBudgets && structures.length > 0 && (
              <form
                onSubmit={handleSaveAllocation}
                className="grid grid-cols-1 gap-3 rounded-xl border border-[#E2DED5] bg-[#F7F6F2]/70 p-4 dark:border-white/[0.08] dark:bg-[#0C0C0C] sm:grid-cols-2 lg:grid-cols-6"
              >
                <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
                  <span>{copy.goals.assigneeStructure}</span>
                  <select
                    value={allocStructureId}
                    onChange={(e) => setAllocStructureId(e.target.value)}
                    className={inputCls}
                  >
                    {structures.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
                  <span>{copy.budgets.cashPool}</span>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={allocCash}
                    onChange={(e) => setAllocCash(Number(e.target.value))}
                    className={inputCls}
                  />
                </label>

                <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
                  <span>{copy.budgets.giftCardsPool}</span>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={allocGift}
                    onChange={(e) => setAllocGift(Number(e.target.value))}
                    className={inputCls}
                  />
                </label>

                <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
                  <span>{copy.budgets.physicalPool}</span>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={allocPhysical}
                    onChange={(e) => setAllocPhysical(Number(e.target.value))}
                    className={inputCls}
                  />
                </label>

                <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
                  <span>FocusCoins</span>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={allocCoins}
                    onChange={(e) => setAllocCoins(Number(e.target.value))}
                    className={inputCls}
                  />
                </label>

                <div className="flex flex-col justify-end gap-2">
                  <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
                    <span>{copy.budgets.employeeMaxOverride}</span>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      placeholder="-"
                      value={allocMaxOverride}
                      onChange={(e) => setAllocMaxOverride(e.target.value)}
                      className={inputCls}
                    />
                  </label>
                </div>

                <div className="sm:col-span-2 lg:col-span-6 flex justify-end">
                  <button
                    type="submit"
                    disabled={savingAlloc}
                    className="btn-gold-luxury inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-60"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {savingAlloc ? copy.saving : copy.budgets.saveAllocationBtn}
                  </button>
                </div>
              </form>
            )}

            {activeBudget.allocations.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-start text-xs">
                  <thead>
                    <tr className="border-b border-[#E2DED5] text-slate-500 dark:border-white/[0.08] dark:text-[#A3A3A3]">
                      <th className="py-2.5 pe-3 text-start font-semibold">
                        {copy.goals.assigneeStructure}
                      </th>
                      <th className="py-2.5 px-3 text-end font-semibold">{copy.budgets.cashPool}</th>
                      <th className="py-2.5 px-3 text-end font-semibold">
                        {copy.budgets.giftCardsPool}
                      </th>
                      <th className="py-2.5 px-3 text-end font-semibold">
                        {copy.budgets.physicalPool}
                      </th>
                      <th className="py-2.5 px-3 text-end font-semibold">
                        {copy.budgets.remaining}
                      </th>
                      <th className="py-2.5 ps-3 text-end font-semibold">FocusCoins</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2DED5]/60 dark:divide-white/[0.06]">
                    {activeBudget.allocations.map((alloc) => (
                      <tr key={alloc.id} className="text-slate-800 dark:text-[#E5E5E5]">
                        <td className="py-3 pe-3 font-medium text-slate-950 dark:text-white">
                          {alloc.structureName}
                        </td>
                        <td className="py-3 px-3 text-end font-mono tabular-nums">
                          {fmt(alloc.cashAllocated)}
                        </td>
                        <td className="py-3 px-3 text-end font-mono tabular-nums">
                          {fmt(alloc.giftCardsAllocated)}
                        </td>
                        <td className="py-3 px-3 text-end font-mono tabular-nums">
                          {fmt(alloc.physicalRewardsAllocated)}
                        </td>
                        <td className="py-3 px-3 text-end font-mono font-semibold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                          {fmt(alloc.remainingMonetary)}
                        </td>
                        <td className="py-3 ps-3 text-end font-mono tabular-nums">
                          {alloc.remainingFocusCoins.toLocaleString()} /{' '}
                          {alloc.focusCoinsAllocated.toLocaleString()} FC
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
