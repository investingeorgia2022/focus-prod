import { LayoutGrid } from 'lucide-react';
import { DashboardAreaPlaceholder } from '../../i18n/types';
import { useI18n } from '../../i18n/I18nContext';

interface PlaceholderPanelProps {
  slot: DashboardAreaPlaceholder;
  variant?: 'primary' | 'secondary';
  accent?: 'work';
}

export function PlaceholderPanel({
  slot,
  variant = 'secondary',
  accent = 'work',
}: PlaceholderPanelProps) {
  const { t } = useI18n();
  const isPrimary = variant === 'primary';

  const iconBgClass =
    accent === 'work'
      ? 'bg-[#D4AF37]/12 text-[#8B6D1B] dark:bg-[#F5C518]/15 dark:text-[#FFE26A] dark:border dark:border-[#F5C518]/25'
      : 'bg-[#D4AF37]/12 text-[#8B6D1B] dark:bg-[#F5C518]/15 dark:text-[#FFE26A] dark:border dark:border-[#F5C518]/25';

  return (
    <section
      aria-labelledby={slot.id}
      className={`luxury-card flex flex-col justify-between rounded-xl border-dashed p-6 ${
        isPrimary ? 'min-h-[260px]' : 'min-h-[180px]'
      }`}
    >
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-[#A3A3A3]">
          <span>{slot.reservedSlotLabel}</span>
          <span>{t.common.placeholderBadgeText}</span>
        </div>

        <div className="mt-4 flex items-start gap-3">
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${iconBgClass}`}
          >
            <LayoutGrid className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h3
              id={slot.id}
              className="font-display text-base font-semibold text-slate-900 dark:text-[#FFFFFF]"
            >
              {slot.title}
            </h3>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-[#A3A3A3]">
              {slot.description}
            </p>
          </div>
        </div>
      </div>

      {/* Structural Wireframe Guides — strictly non-functional layout slots */}
      <div className="mt-6 border-t border-[#E2DED5] pt-4 dark:border-white/[0.08]">
        <div
          aria-hidden="true"
          className={`grid gap-3 ${isPrimary ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2'}`}
        >
          <div className="h-10 rounded-lg border border-[#E2DED5] bg-[#F7F6F2] dark:border-white/[0.08] dark:bg-[#0A0A0A]" />
          <div className="h-10 rounded-lg border border-[#E2DED5] bg-[#F7F6F2] dark:border-white/[0.08] dark:bg-[#0A0A0A]" />
          {isPrimary && (
            <div className="h-10 rounded-lg border border-[#E2DED5] bg-[#F7F6F2] dark:border-white/[0.08] dark:bg-[#0A0A0A]" />
          )}
        </div>
        <p className="mt-3 text-xs text-slate-400 dark:text-[#A3A3A3]">
          {t.common.notImplementedNote}
        </p>
      </div>
    </section>
  );
}
