import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Coins,
  FileCheck2,
  Info,
  Lock,
  ShieldCheck,
  Target,
  Wallet,
} from 'lucide-react';
import { useFocusApp } from '../../context/FocusAppContext';
import { useI18n } from '../../i18n/I18nContext';
import {
  LANDING_INTERACTIVE_COPY,
  type InsightsPreviewTabId,
} from '../../i18n/landingInteractiveCopy';

/**
 * Interactive 4-tab Business Insights & Product Walkthrough showcase.
 * Clearly labeled as illustrative scenarios modeled directly on the actual
 * FOCUS Rewards Bonus Management and Employee Recognition workspaces.
 */
export function BusinessInsightsPreview() {
  const { locale } = useI18n();
  const { formatMoney } = useFocusApp();
  const section = LANDING_INTERACTIVE_COPY[locale].insights;
  const [activeTab, setActiveTab] = useState<InsightsPreviewTabId>('budgets');

  const activeTabMeta = section.tabs.find((tab) => tab.id === activeTab) ?? section.tabs[0];

  const monetaryCapUsd = 12000;
  const allocatedUsd = 5600;
  const pendingUsd = 1400;
  const remainingUsd = monetaryCapUsd - allocatedUsd - pendingUsd;

  const formatIllustrativeValue = (rawValue: string) => {
    if (rawValue === '$1,250') {
      return formatMoney(1250);
    }
    return rawValue;
  };

  return (
    <section
      id="business-insights"
      className="scroll-mt-20 border-b border-[#E2DED5] bg-[#FFFFFF] py-16 dark:border-white/[0.08] dark:bg-[#050505] sm:py-24"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#8B6D1B] dark:text-[#FFE26A]">
            {section.eyebrow}
          </p>
          <h2 className="font-display mt-3 text-[clamp(1.85rem,3.3vw,2.75rem)] font-bold leading-[1.12] tracking-tight text-slate-950 dark:text-[#FFFFFF] [text-wrap:balance]">
            {section.headline}
          </h2>
          <p className="mt-4 text-base leading-relaxed text-slate-600 dark:text-[#A3A3A3] sm:text-lg">
            {section.subtitle}
          </p>
        </div>

        {/* Explicit Honest Illustrative Disclosure */}
        <div className="mt-6 flex items-start gap-2.5 text-xs leading-relaxed text-slate-600 dark:text-[#9A9A9A]">
          <Info
            aria-hidden="true"
            className="mt-0.5 h-4 w-4 shrink-0 text-[#8B6D1B] dark:text-[#F5C518]"
          />
          <span>{section.illustrativeDisclosure}</span>
        </div>

        {/* Interactive Tab Switcher */}
        <div
          role="tablist"
          aria-label={section.eyebrow}
          className="mt-8 grid grid-cols-1 gap-2 rounded-2xl border border-[#E2DED5] bg-[#F7F6F2] p-2 dark:border-white/[0.08] dark:bg-[#0E0E0E] sm:grid-cols-2 lg:grid-cols-4"
        >
          {section.tabs.map((tab) => {
            const isSelected = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`insights-tab-${tab.id}`}
                aria-selected={isSelected}
                aria-controls={`insights-panel-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={`flex min-h-[52px] flex-col items-start justify-center rounded-xl px-4 py-3 text-start transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5C518] ${
                  isSelected
                    ? 'bg-[#0B0B0B] text-[#FFFFFF] shadow-sm dark:bg-[#1B1B1B] dark:ring-1 dark:ring-[#F5C518]/40'
                    : 'text-slate-700 hover:bg-white dark:text-[#A8A8A8] dark:hover:bg-white/[0.05] dark:hover:text-[#FFFFFF]'
                }`}
              >
                <span
                  className={`text-sm font-semibold ${
                    isSelected ? 'text-[#FFE26A]' : 'text-slate-900 dark:text-[#E5E5E5]'
                  }`}
                >
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>

        <p className="mt-3 text-sm text-slate-600 dark:text-[#A3A3A3]">
          {activeTabMeta.caption}
        </p>

        {/* Preview Workspace Surface */}
        <div
          role="tabpanel"
          id={`insights-panel-${activeTab}`}
          aria-labelledby={`insights-tab-${activeTab}`}
          className="mt-5 overflow-hidden rounded-2xl border border-[#E2DED5] bg-[#F7F6F2] p-5 dark:border-white/[0.09] dark:bg-[#0E0E0E] sm:p-7 lg:p-8"
        >
          {activeTab === 'budgets' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#E2DED5] pb-4 dark:border-white/[0.08]">
                <div className="flex items-center gap-2.5">
                  <Wallet
                    aria-hidden="true"
                    className="h-5 w-5 shrink-0 text-[#8B6D1B] dark:text-[#F5C518]"
                  />
                  <h3 className="font-display text-lg font-bold text-slate-950 dark:text-[#FFFFFF]">
                    {section.budgetsPanel.title}
                  </h3>
                </div>
                <span className="font-mono text-xs text-slate-500 dark:text-[#9A9A9A]">
                  {section.budgetsPanel.periodLabel}
                </span>
              </div>

              {/* 4 Executive Budget KPIs */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  {
                    label: section.budgetsPanel.monthlyBudgetLabel,
                    value: formatMoney(monetaryCapUsd),
                    accent: 'text-slate-950 dark:text-[#FFFFFF]',
                  },
                  {
                    label: section.budgetsPanel.allocatedLabel,
                    value: formatMoney(allocatedUsd),
                    accent: 'text-[#8B6D1B] dark:text-[#FFE26A]',
                  },
                  {
                    label: section.budgetsPanel.pendingLabel,
                    value: formatMoney(pendingUsd),
                    accent: 'text-slate-900 dark:text-[#E5E5E5]',
                  },
                  {
                    label: section.budgetsPanel.remainingLabel,
                    value: formatMoney(remainingUsd),
                    accent: 'text-emerald-700 dark:text-emerald-400',
                  },
                ].map((metric) => (
                  <div
                    key={metric.label}
                    className="rounded-xl border border-[#E2DED5] bg-white p-4 dark:border-white/[0.08] dark:bg-[#141414]"
                  >
                    <p className="text-xs font-medium text-slate-500 dark:text-[#949494]">
                      {metric.label}
                    </p>
                    <p className={`font-mono mt-2 text-2xl font-bold tabular-nums ${metric.accent}`}>
                      {metric.value}
                    </p>
                  </div>
                ))}
              </div>

              {/* Separate FocusCoins Ledger Note */}
              <div className="flex items-center gap-2.5 text-xs font-medium text-slate-700 dark:text-[#C4C4C4]">
                <Coins
                  aria-hidden="true"
                  className="h-4 w-4 shrink-0 text-[#8B6D1B] dark:text-[#F5C518]"
                />
                <span className="font-mono tabular-nums">{section.budgetsPanel.separatePoolNote}</span>
              </div>

              {/* Reward Type Pools & Department Sub-Budgets */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="rounded-xl border border-[#E2DED5] bg-white p-5 dark:border-white/[0.08] dark:bg-[#141414]">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-[#9A9A9A]">
                    {section.budgetsPanel.poolsHeading}
                  </p>
                  <div className="mt-4 space-y-4">
                    {section.budgetsPanel.pools.map((pool) => {
                      const pct = Math.min(100, Math.round((pool.used / pool.amount) * 100));
                      return (
                        <div key={pool.label}>
                          <div className="flex items-baseline justify-between gap-2 text-sm">
                            <span className="font-medium text-slate-900 dark:text-[#EDEDED]">
                              {pool.label}
                            </span>
                            <span className="font-mono text-xs text-slate-600 tabular-nums dark:text-[#A3A3A3]">
                              {pool.isCoins
                                ? `${pool.used.toLocaleString()} / ${pool.amount.toLocaleString()} FC`
                                : `${formatMoney(pool.used)} / ${formatMoney(pool.amount)}`}
                            </span>
                          </div>
                          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#ECE8DF] dark:bg-white/[0.08]">
                            <div
                              className={`h-full rounded-full ${
                                pool.isCoins
                                  ? 'bg-[#8B6D1B]/70 dark:bg-[#FFE26A]/70'
                                  : 'bg-[#8B6D1B] dark:bg-[#F5C518]'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-xl border border-[#E2DED5] bg-white p-5 dark:border-white/[0.08] dark:bg-[#141414]">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-[#9A9A9A]">
                    {section.budgetsPanel.departmentsHeading}
                  </p>
                  <div className="mt-4 space-y-4">
                    {section.budgetsPanel.departments.map((dept) => (
                      <div key={dept.name}>
                        <div className="flex items-baseline justify-between gap-2 text-sm">
                          <span className="font-medium text-slate-900 dark:text-[#EDEDED]">
                            {dept.name}
                          </span>
                          <span className="font-mono text-xs text-slate-600 tabular-nums dark:text-[#A3A3A3]">
                            {formatMoney(dept.allocated)} · {dept.utilizedPct}%
                          </span>
                        </div>
                        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#ECE8DF] dark:bg-white/[0.08]">
                          <div
                            className="h-full rounded-full bg-[#8B6D1B] dark:bg-[#F5C518]"
                            style={{ width: `${dept.utilizedPct}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'goals' && (
            <div className="space-y-5">
              <div className="border-b border-[#E2DED5] pb-4 dark:border-white/[0.08]">
                <div className="flex items-center gap-2.5">
                  <Target
                    aria-hidden="true"
                    className="h-5 w-5 shrink-0 text-[#8B6D1B] dark:text-[#F5C518]"
                  />
                  <h3 className="font-display text-lg font-bold text-slate-950 dark:text-[#FFFFFF]">
                    {section.goalsPanel.title}
                  </h3>
                </div>
                <p className="mt-1.5 text-sm text-slate-600 dark:text-[#A3A3A3]">
                  {section.goalsPanel.subtitle}
                </p>
              </div>

              <div className="overflow-x-auto rounded-xl border border-[#E2DED5] bg-white dark:border-white/[0.08] dark:bg-[#141414]">
                <table className="w-full min-w-[600px] border-collapse text-start text-sm">
                  <thead>
                    <tr className="border-b border-[#E2DED5] text-xs font-semibold uppercase tracking-wider text-slate-500 dark:border-white/[0.08] dark:text-[#8E8E8E]">
                      <th className="px-4 py-3 text-start">{section.goalsPanel.colGoal}</th>
                      <th className="px-4 py-3 text-start">{section.goalsPanel.colType}</th>
                      <th className="px-4 py-3 text-start">{section.goalsPanel.colWeight}</th>
                      <th className="px-4 py-3 text-start">{section.goalsPanel.colStatus}</th>
                      <th className="px-4 py-3 text-end">{section.goalsPanel.colScore}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE4] dark:divide-white/[0.06]">
                    {section.goalsPanel.rows.map((row) => (
                      <tr
                        key={row.goal}
                        className={row.isExcused ? 'bg-[#F7F6F2]/70 dark:bg-white/[0.02]' : undefined}
                      >
                        <td className="px-4 py-3.5 font-medium text-slate-900 dark:text-[#FFFFFF]">
                          {row.goal}
                        </td>
                        <td className="px-4 py-3.5 text-slate-600 dark:text-[#A3A3A3]">
                          {row.type}
                        </td>
                        <td className="font-mono px-4 py-3.5 text-slate-700 tabular-nums dark:text-[#CFCFCF]">
                          {row.weight}
                        </td>
                        <td className="px-4 py-3.5 text-slate-700 dark:text-[#CFCFCF]">
                          {row.status}
                        </td>
                        <td
                          className={`font-mono px-4 py-3.5 text-end font-semibold tabular-nums ${
                            row.isExcused
                              ? 'text-slate-400 dark:text-[#737373]'
                              : 'text-[#8B6D1B] dark:text-[#FFE26A]'
                          }`}
                        >
                          {row.score}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-col justify-between gap-3 rounded-xl border border-[#E2DED5] bg-white p-4 dark:border-white/[0.08] dark:bg-[#141414] sm:flex-row sm:items-center">
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-[#FFFFFF]">
                    {section.goalsPanel.weightedSummaryLabel}
                  </p>
                  <p className="mt-1 text-xs text-slate-600 dark:text-[#9A9A9A]">
                    {section.goalsPanel.excusedFootnote}
                  </p>
                </div>
                <p className="font-mono text-2xl font-bold text-[#8B6D1B] tabular-nums dark:text-[#FFE26A]">
                  104%
                </p>
              </div>
            </div>
          )}

          {activeTab === 'approvals' && (
            <div className="space-y-6">
              <div className="border-b border-[#E2DED5] pb-4 dark:border-white/[0.08]">
                <div className="flex items-center gap-2.5">
                  <FileCheck2
                    aria-hidden="true"
                    className="h-5 w-5 shrink-0 text-[#8B6D1B] dark:text-[#F5C518]"
                  />
                  <h3 className="font-display text-lg font-bold text-slate-950 dark:text-[#FFFFFF]">
                    {section.approvalsPanel.title}
                  </h3>
                </div>
                <p className="mt-1.5 text-sm text-slate-600 dark:text-[#A3A3A3]">
                  {section.approvalsPanel.subtitle}
                </p>
                <p className="mt-2 text-xs font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
                  {section.approvalsPanel.advisoryNote}
                </p>
              </div>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                {/* Advisory Recommendation Summary */}
                <div className="rounded-xl border border-[#E2DED5] bg-white p-5 dark:border-white/[0.08] dark:bg-[#141414] lg:col-span-6">
                  <p className="text-xs font-semibold text-slate-500 dark:text-[#949494]">
                    {section.approvalsPanel.employeeRole}
                  </p>
                  <div className="mt-4 grid grid-cols-2 gap-4 border-b border-[#EFECE4] pb-4 dark:border-white/[0.08]">
                    <div>
                      <p className="text-xs text-slate-500 dark:text-[#949494]">
                        {section.approvalsPanel.verifiedScoreLabel}
                      </p>
                      <p className="font-mono mt-1 text-2xl font-bold text-slate-950 tabular-nums dark:text-[#FFFFFF]">
                        104%
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500 dark:text-[#949494]">
                        {section.approvalsPanel.suggestedAmountLabel}
                      </p>
                      <p className="font-mono mt-1 text-2xl font-bold text-[#8B6D1B] tabular-nums dark:text-[#FFE26A]">
                        {formatMoney(1250)}
                      </p>
                    </div>
                  </div>
                  <div className="mt-4">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-[#949494]">
                      {section.approvalsPanel.rationaleLabel}
                    </p>
                    <p className="mt-2 text-sm leading-relaxed text-slate-700 dark:text-[#CFCFCF]">
                      {section.approvalsPanel.rationaleText}
                    </p>
                  </div>
                </div>

                {/* Multi-Stage Human Approval Trail */}
                <div className="rounded-xl border border-[#E2DED5] bg-white p-5 dark:border-white/[0.08] dark:bg-[#141414] lg:col-span-6">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-[#949494]">
                    {section.approvalsPanel.workflowHeading}
                  </p>
                  <ol className="mt-4 space-y-4">
                    {section.approvalsPanel.stages.map((stage) => (
                      <li
                        key={stage.step}
                        className="flex items-start justify-between gap-3 border-b border-[#EFECE4] pb-3.5 last:border-b-0 last:pb-0 dark:border-white/[0.06]"
                      >
                        <div className="flex items-start gap-3">
                          {stage.completed ? (
                            <CheckCircle2
                              aria-hidden="true"
                              className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                            />
                          ) : (
                            <Clock
                              aria-hidden="true"
                              className="mt-0.5 h-4 w-4 shrink-0 text-[#8B6D1B] dark:text-[#F5C518]"
                            />
                          )}
                          <div>
                            <p className="text-sm font-semibold text-slate-900 dark:text-[#FFFFFF]">
                              {stage.step}
                            </p>
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-[#949494]">
                              {stage.actor}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`text-xs font-medium ${
                            stage.completed
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-[#8B6D1B] dark:text-[#FFE26A]'
                          }`}
                        >
                          {stage.state}
                        </span>
                      </li>
                    ))}
                  </ol>
                  <p className="mt-4 border-t border-[#EFECE4] pt-3.5 text-xs leading-relaxed text-slate-600 dark:border-white/[0.08] dark:text-[#9A9A9A]">
                    {section.approvalsPanel.payrollNote}
                  </p>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'employee' && (
            <div className="space-y-6">
              <div className="border-b border-[#E2DED5] pb-4 dark:border-white/[0.08]">
                <div className="flex items-center gap-2.5">
                  <ShieldCheck
                    aria-hidden="true"
                    className="h-5 w-5 shrink-0 text-[#8B6D1B] dark:text-[#F5C518]"
                  />
                  <h3 className="font-display text-lg font-bold text-slate-950 dark:text-[#FFFFFF]">
                    {section.employeePanel.title}
                  </h3>
                </div>
                <div className="mt-2 flex items-start gap-2 text-xs text-slate-600 dark:text-[#9A9A9A]">
                  <Lock aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8B6D1B] dark:text-[#F5C518]" />
                  <span>{section.employeePanel.privacyNotice}</span>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="rounded-xl border border-[#E2DED5] bg-white p-4 dark:border-white/[0.08] dark:bg-[#141414]">
                  <p className="text-xs font-medium text-slate-500 dark:text-[#949494]">
                    {section.employeePanel.goalScoreLabel}
                  </p>
                  <p className="font-mono mt-2 text-2xl font-bold text-slate-950 tabular-nums dark:text-[#FFFFFF]">
                    104%
                  </p>
                </div>
                <div className="rounded-xl border border-[#E2DED5] bg-white p-4 dark:border-white/[0.08] dark:bg-[#141414]">
                  <p className="text-xs font-medium text-slate-500 dark:text-[#949494]">
                    {section.employeePanel.approvedBonusLabel}
                  </p>
                  <p className="font-mono mt-2 text-2xl font-bold text-[#8B6D1B] tabular-nums dark:text-[#FFE26A]">
                    {formatMoney(1250)}
                  </p>
                </div>
                <div className="rounded-xl border border-[#E2DED5] bg-white p-4 dark:border-white/[0.08] dark:bg-[#141414]">
                  <p className="text-xs font-medium text-slate-500 dark:text-[#949494]">
                    {section.employeePanel.focusCoinsLabel}
                  </p>
                  <p className="font-mono mt-2 text-2xl font-bold text-slate-950 tabular-nums dark:text-[#FFFFFF]">
                    400 FC
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-[#E2DED5] bg-white p-5 dark:border-white/[0.08] dark:bg-[#141414]">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-[#949494]">
                  {section.employeePanel.historyHeading}
                </p>
                <div className="mt-4 divide-y divide-[#EFECE4] dark:divide-white/[0.06]">
                  {section.employeePanel.records.map((record) => (
                    <div
                      key={record.title}
                      className="flex flex-col justify-between gap-2 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center"
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-[#FFFFFF]">
                          {record.title}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-[#949494]">
                          {record.category} · {record.status}
                        </p>
                      </div>
                      <span className="font-mono text-sm font-bold text-[#8B6D1B] tabular-nums dark:text-[#FFE26A]">
                        {formatIllustrativeValue(record.value)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
