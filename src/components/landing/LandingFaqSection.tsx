import React, { useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import {
  LANDING_INTERACTIVE_COPY,
  type FaqTopicId,
} from '../../i18n/landingInteractiveCopy';

/**
 * Comprehensive 15-question FAQ section with interactive topic filtering
 * and accessible accordion controls.
 */
export function LandingFaqSection() {
  const { locale } = useI18n();
  const faq = LANDING_INTERACTIVE_COPY[locale].faq;
  const [selectedTopic, setSelectedTopic] = useState<FaqTopicId>('all');
  const [openItemId, setOpenItemId] = useState<string>(faq.items[0]?.id ?? 'faq-01');

  const visibleItems = useMemo(() => {
    if (selectedTopic === 'all') {
      return faq.items;
    }
    return faq.items.filter((item) => item.topic === selectedTopic);
  }, [faq.items, selectedTopic]);

  const handleSelectTopic = (topicId: FaqTopicId) => {
    setSelectedTopic(topicId);
    const nextVisible =
      topicId === 'all'
        ? faq.items
        : faq.items.filter((item) => item.topic === topicId);
    if (nextVisible.length > 0 && !nextVisible.some((item) => item.id === openItemId)) {
      setOpenItemId(nextVisible[0].id);
    }
  };

  return (
    <section
      id="faq"
      className="scroll-mt-20 border-b border-[#E2DED5] bg-[#F7F6F2] py-16 dark:border-white/[0.08] dark:bg-[#080808] sm:py-24"
    >
      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#8B6D1B] dark:text-[#FFE26A]">
            {faq.eyebrow}
          </p>
          <h2 className="font-display mt-3 text-[clamp(1.85rem,3.3vw,2.75rem)] font-bold leading-[1.12] tracking-tight text-slate-950 dark:text-[#FFFFFF] [text-wrap:balance]">
            {faq.headline}
          </h2>
          <p className="mt-4 text-base leading-relaxed text-slate-600 dark:text-[#A3A3A3] sm:text-lg">
            {faq.subtitle}
          </p>
        </div>

        {/* Topic Filter Segmented Control */}
        <div
          role="tablist"
          aria-label={faq.eyebrow}
          className="mt-8 flex flex-wrap gap-2"
        >
          {faq.topics.map((topic) => {
            const isActive = topic.id === selectedTopic;
            return (
              <button
                key={topic.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => handleSelectTopic(topic.id)}
                className={`min-h-[40px] whitespace-nowrap rounded-xl border px-4 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5C518] sm:text-sm ${
                  isActive
                    ? 'border-[#0B0B0B] bg-[#0B0B0B] text-[#FFE26A] dark:border-[#F5C518]/50 dark:bg-[#171717]'
                    : 'border-[#E2DED5] bg-white text-slate-700 hover:border-[#8B6D1B]/40 hover:text-slate-950 dark:border-white/[0.1] dark:bg-[#111111] dark:text-[#B5B5B5] dark:hover:border-[#F5C518]/30 dark:hover:text-[#FFFFFF]'
                }`}
              >
                {topic.label}
              </button>
            );
          })}
        </div>

        {/* Accordion List */}
        <div className="mt-7 divide-y divide-[#E2DED5] rounded-2xl border border-[#E2DED5] bg-white dark:divide-white/[0.08] dark:border-white/[0.08] dark:bg-[#0E0E0E]">
          {visibleItems.map((item, idx) => {
            const isOpen = openItemId === item.id;
            const globalNumber = faq.items.findIndex((entry) => entry.id === item.id) + 1;
            const numLabel = String(globalNumber || idx + 1).padStart(2, '0');
            return (
              <div
                key={item.id}
                className={`px-5 py-4 transition-colors sm:px-7 sm:py-5 ${
                  isOpen ? 'bg-[#FBF9F4]/60 dark:bg-white/[0.02]' : ''
                }`}
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={`faq-answer-${item.id}`}
                  onClick={() => setOpenItemId(isOpen ? '' : item.id)}
                  className="flex w-full items-start justify-between gap-4 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5C518]"
                >
                  <span className="flex items-start gap-3.5">
                    <span className="font-mono mt-0.5 text-xs font-semibold text-[#8B6D1B] tabular-nums dark:text-[#F5C518]">
                      {numLabel}
                    </span>
                    <span className="text-base font-semibold leading-snug text-slate-950 dark:text-[#FFFFFF]">
                      {item.question}
                    </span>
                  </span>
                  <ChevronDown
                    aria-hidden="true"
                    className={`mt-1 h-4 w-4 shrink-0 text-slate-500 transition-transform duration-150 dark:text-[#9A9A9A] ${
                      isOpen ? 'rotate-180 text-[#8B6D1B] dark:text-[#FFE26A]' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div
                    id={`faq-answer-${item.id}`}
                    className="mt-3 ps-7 pe-4 text-sm leading-relaxed text-slate-600 dark:text-[#B5B5B5] sm:text-[15px]"
                  >
                    {item.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
