import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, Layers, ShieldCheck, UserCheck } from 'lucide-react';
import { PUBLIC_LANDING_COPY } from '../../i18n/landingCopy';
import { useI18n } from '../../i18n/I18nContext';

/**
 * Interactive 5-stage operational workflow section for the FOCUS Rewards homepage.
 * Allows first-time visitors to step through the complete goal-to-recognition lifecycle
 * without fabricated metrics or decorative clutter.
 */
export function HowItWorksSection() {
  const { locale } = useI18n();
  const section = PUBLIC_LANDING_COPY[locale].howItWorks;
  const [activeIndex, setActiveIndex] = useState(0);

  const activeStage = section.stages[activeIndex] ?? section.stages[0];

  return (
    <section
      id="how-it-works"
      className="scroll-mt-20 border-b border-[#E2DED5] bg-[#F7F6F2] py-16 dark:border-white/[0.08] dark:bg-[#080808] sm:py-20"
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

        {/* Interactive 5-Stage Process Rail */}
        <div
          role="tablist"
          aria-label={section.eyebrow}
          className="mt-10 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5"
        >
          {section.stages.map((stage, index) => {
            const isSelected = index === activeIndex;
            const isPast = index < activeIndex;
            return (
              <button
                key={stage.stepNum}
                type="button"
                role="tab"
                id={`workflow-tab-${stage.stepNum}`}
                aria-selected={isSelected}
                aria-controls={`workflow-panel-${stage.stepNum}`}
                onClick={() => setActiveIndex(index)}
                className={`group relative flex min-h-[84px] flex-col justify-between rounded-2xl border p-4 text-start transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5C518] ${
                  isSelected
                    ? 'border-[#8B6D1B]/50 bg-[#0B0B0B] text-[#FFFFFF] shadow-[0_14px_34px_-16px_rgba(0,0,0,0.45)] dark:border-[#F5C518]/55 dark:bg-[#141414]'
                    : 'border-[#E2DED5] bg-white text-slate-900 hover:border-[#8B6D1B]/40 dark:border-white/[0.08] dark:bg-[#0E0E0E] dark:text-[#E5E5E5] dark:hover:border-[#F5C518]/30 dark:hover:bg-[#121212]'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span
                    className={`font-mono text-xs font-bold tabular-nums ${
                      isSelected
                        ? 'text-[#FFE26A]'
                        : isPast
                        ? 'text-[#8B6D1B] dark:text-[#F5C518]'
                        : 'text-slate-500 dark:text-[#7A7A7A]'
                    }`}
                  >
                    {stage.stepNum}
                  </span>
                  {index < section.stages.length - 1 && (
                    <ArrowRight
                      aria-hidden="true"
                      className={`h-3.5 w-3.5 shrink-0 rtl:rotate-180 ${
                        isSelected
                          ? 'text-[#F5C518]'
                          : 'text-slate-400 dark:text-white/25'
                      }`}
                    />
                  )}
                </div>
                <span
                  className={`mt-3 text-sm font-semibold leading-snug ${
                    isSelected ? 'text-[#FFFFFF]' : 'text-slate-900 dark:text-[#EDEDED]'
                  }`}
                >
                  {stage.shortLabel}
                </span>
              </button>
            );
          })}
        </div>

        {/* Active Stage Detail Panel */}
        <div
          role="tabpanel"
          id={`workflow-panel-${activeStage.stepNum}`}
          aria-labelledby={`workflow-tab-${activeStage.stepNum}`}
          className="mt-6 rounded-2xl border border-[#E2DED5] bg-white p-6 dark:border-white/[0.09] dark:bg-[#0E0E0E] sm:p-8 lg:p-10"
        >
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
            {/* Narrative & Governance Metadata */}
            <div className="lg:col-span-7">
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[#8B6D1B] tabular-nums dark:text-[#FFE26A]">
                {activeStage.stepNum} · {activeStage.shortLabel}
              </p>
              <h3 className="font-display mt-3 text-2xl font-bold leading-snug text-slate-950 dark:text-[#FFFFFF] sm:text-[1.65rem]">
                {activeStage.title}
              </h3>
              <p className="mt-4 text-base leading-relaxed text-slate-700 dark:text-[#B5B5B5]">
                {activeStage.summary}
              </p>

              <div className="mt-6 grid grid-cols-1 gap-4 border-t border-[#E2DED5] pt-6 dark:border-white/[0.08] sm:grid-cols-2">
                <div className="flex items-start gap-3">
                  <UserCheck
                    aria-hidden="true"
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#8B6D1B] dark:text-[#F5C518]"
                  />
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-[#8A8A8A]">
                      {section.ownerLabel}
                    </p>
                    <p className="mt-1 text-sm font-medium text-slate-900 dark:text-[#F0F0F0]">
                      {activeStage.roleOwner}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Layers
                    aria-hidden="true"
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#8B6D1B] dark:text-[#F5C518]"
                  />
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-[#8A8A8A]">
                      {section.outcomeLabel}
                    </p>
                    <p className="mt-1 text-sm font-medium text-slate-900 dark:text-[#F0F0F0]">
                      {activeStage.outcome}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Built-In Safeguard Checkpoints */}
            <div className="rounded-xl border border-[#E2DED5] bg-[#F7F6F2] p-5 dark:border-white/[0.08] dark:bg-[#141414] sm:p-6 lg:col-span-5">
              <div className="flex items-center gap-2.5">
                <ShieldCheck
                  aria-hidden="true"
                  className="h-4 w-4 shrink-0 text-[#8B6D1B] dark:text-[#F5C518]"
                />
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-[#FFE26A]">
                  {section.checkpointsLabel}
                </p>
              </div>
              <ul className="mt-4 space-y-3.5">
                {activeStage.checkpoints.map((checkpoint, idx) => (
                  <li key={idx} className="flex items-start gap-3 text-sm leading-relaxed text-slate-700 dark:text-[#CFCFCF]">
                    <CheckCircle2
                      aria-hidden="true"
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#8B6D1B] dark:text-[#F5C518]"
                    />
                    <span>{checkpoint}</span>
                  </li>
                ))}
              </ul>

              {/* Stepper Footer Navigation */}
              <div className="mt-6 flex items-center justify-between border-t border-[#E2DED5] pt-4 dark:border-white/[0.08]">
                <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-[#8A8A8A]">
                  {activeStage.stepNum} / 0{section.stages.length}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={activeIndex === 0}
                    onClick={() => setActiveIndex((prev) => Math.max(0, prev - 1))}
                    className="inline-flex min-h-[36px] items-center justify-center rounded-lg border border-[#E2DED5] px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-[#F7F6F2] disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/[0.12] dark:text-[#D4D4D4] dark:hover:bg-white/[0.06]"
                  >
                    <ArrowRight aria-hidden="true" className="h-3.5 w-3.5 rotate-180 rtl:rotate-0" />
                  </button>
                  <button
                    type="button"
                    disabled={activeIndex === section.stages.length - 1}
                    onClick={() =>
                      setActiveIndex((prev) => Math.min(section.stages.length - 1, prev + 1))
                    }
                    className="inline-flex min-h-[36px] items-center justify-center rounded-lg border border-[#8B6D1B]/35 bg-[#F5C518]/15 px-3 text-xs font-semibold text-[#8B6D1B] transition-colors hover:bg-[#F5C518]/25 disabled:cursor-not-allowed disabled:opacity-40 dark:border-[#F5C518]/40 dark:text-[#FFE26A]"
                  >
                    <ArrowRight aria-hidden="true" className="h-3.5 w-3.5 rtl:rotate-180" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
