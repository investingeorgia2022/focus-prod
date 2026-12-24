import { useFocusApp } from '../../context/FocusAppContext';
import { APP_EXTENDED_COPY } from '../../i18n/appCopy';
import { PUBLIC_LANDING_COPY } from '../../i18n/landingCopy';
import { useI18n } from '../../i18n/I18nContext';
import type { PlatformSection } from '../../types/navigation';

interface FooterProps {
  onNavigate: (section: PlatformSection) => void;
}

export function Footer({ onNavigate }: FooterProps) {
  const { t, locale, localeConfig } = useI18n();
  const ext = APP_EXTENDED_COPY[locale];
  const landingCopy = PUBLIC_LANDING_COPY[locale];
  const { effectiveCurrency } = useFocusApp();

  return (
    <footer className="border-t border-[#E2DED5] bg-white pb-20 dark:border-white/[0.08] dark:bg-[#050505] md:pb-0">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-8 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-3">
            <span className="font-display text-base font-bold tracking-[0.14em] text-slate-950 dark:text-[#FFFFFF]">
              VAN<span className="dark:gold-text-metallic text-[#8B6D1B]">TA</span>
            </span>
            <span aria-hidden="true" className="text-slate-300 dark:text-[#303030]">
              ·
            </span>
            <span className="text-xs text-slate-500 dark:text-[#A3A3A3]">
              Reward What Matters. — {landingCopy.footerSubtitle}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-[#A3A3A3]">{t.footer.copyright}</p>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600 dark:text-[#A3A3A3]">
          <button
            type="button"
            onClick={() => onNavigate('overview')}
            className="whitespace-nowrap transition-colors hover:text-[#8B6D1B] dark:hover:text-[#FFE26A]"
          >
            {t.nav.overview}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="whitespace-nowrap transition-colors hover:text-[#8B6D1B] dark:hover:text-[#FFE26A]"
          >
            {t.ui.topNav.home}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('focus')}
            className="whitespace-nowrap transition-colors hover:text-[#8B6D1B] dark:hover:text-[#FFE26A]"
          >
            {t.ui.topNav.focus}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('rewards')}
            className="whitespace-nowrap transition-colors hover:text-[#8B6D1B] dark:hover:text-[#FFE26A]"
          >
            {ext.nav.store}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('pricing')}
            className="whitespace-nowrap transition-colors hover:text-[#8B6D1B] dark:hover:text-[#FFE26A]"
          >
            {t.ui.topNav.pricing}
          </button>
          <span aria-hidden="true" className="hidden text-slate-300 dark:text-[#303030] sm:inline">
            ·
          </span>
          <span className="font-mono tabular-nums text-slate-500 dark:text-[#A3A3A3]">
            {effectiveCurrency} · {localeConfig.nativeName}
          </span>
        </div>
      </div>
    </footer>
  );
}
