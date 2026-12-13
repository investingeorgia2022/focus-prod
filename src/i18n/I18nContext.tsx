import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { DEFAULT_LOCALE, LOCALE_LIST, SUPPORTED_LOCALES } from './locales';
import { TRANSLATIONS } from './translations';
import { LocaleCode, LocaleConfig, TextDirection, TranslationDictionary } from './types';

interface I18nContextValue {
  locale: LocaleCode;
  localeConfig: LocaleConfig;
  dir: TextDirection;
  t: TranslationDictionary;
  setLocale: (nextLocale: LocaleCode) => void;
  availableLocales: LocaleConfig[];
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocale] = useState<LocaleCode>(DEFAULT_LOCALE);

  const localeConfig = SUPPORTED_LOCALES[locale];
  const dir = localeConfig.dir;

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = dir;
  }, [locale, dir]);

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      localeConfig,
      dir,
      t: TRANSLATIONS[locale],
      setLocale,
      availableLocales: LOCALE_LIST,
    }),
    [locale, localeConfig, dir]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const context = useContext(I18nContext);
  if (!context) {
    throw new Error('useI18n must be used within an I18nProvider');
  }
  return context;
}
