import { Globe } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';

interface LanguageSwitcherProps {
  variant?: 'compact' | 'expanded';
}

export function LanguageSwitcher({ variant = 'compact' }: LanguageSwitcherProps) {
  const { t, locale, setLocale, availableLocales } = useI18n();

  if (variant === 'expanded') {
    return (
      <div>
        <p className="mb-2 text-xs font-medium text-slate-500 dark:text-[#A3A3A3]">
          {t.nav.languageLabel}
        </p>
        <div className="grid grid-cols-3 gap-2">
          {availableLocales.map((loc) => {
            const selected = loc.code === locale;
            return (
              <button
                key={loc.code}
                type="button"
                onClick={() => setLocale(loc.code)}
                className={`min-h-[44px] rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                  selected
                    ? 'btn-gold-luxury border-[#FFE26A]'
                    : 'border-[#E2DED5] bg-white text-slate-700 hover:bg-[#F7F6F2] dark:border-white/[0.1] dark:bg-[#141414] dark:text-[#FFFFFF] dark:hover:bg-[#1E1E1E]'
                }`}
              >
                {loc.nativeName}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div
      role="group"
      aria-label={t.nav.languageLabel}
      className="hidden items-center gap-0.5 rounded-xl border border-[#E2DED5] bg-[#F7F6F2] p-1 dark:border-white/[0.1] dark:bg-[#121212] sm:flex"
    >
      <Globe className="ms-1.5 me-1 h-3.5 w-3.5 text-slate-500 dark:text-[#A3A3A3]" aria-hidden="true" />
      {availableLocales.map((loc) => {
        const selected = loc.code === locale;
        return (
          <button
            key={loc.code}
            type="button"
            onClick={() => setLocale(loc.code)}
            title={loc.nativeName}
            className={`shrink-0 whitespace-nowrap rounded-lg px-2 py-1 text-xs font-semibold transition-colors duration-150 ${
              selected
                ? 'btn-gold-luxury'
                : 'text-slate-600 hover:text-slate-950 dark:text-[#A3A3A3] dark:hover:text-[#FFFFFF]'
            }`}
          >
            {loc.shortLabel}
          </button>
        );
      })}
    </div>
  );
}
