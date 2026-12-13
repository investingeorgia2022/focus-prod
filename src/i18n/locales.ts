import { LocaleCode, LocaleConfig } from './types';

export type Locale = LocaleCode;

export const SUPPORTED_LOCALES: Record<LocaleCode, LocaleConfig> = {
  en: {
    code: 'en',
    name: 'English',
    nativeName: 'English',
    shortLabel: 'EN',
    dir: 'ltr',
  },
  he: {
    code: 'he',
    name: 'Hebrew',
    nativeName: 'עברית',
    shortLabel: 'עב',
    dir: 'rtl',
  },
  ka: {
    code: 'ka',
    name: 'Georgian',
    nativeName: 'ქართული',
    shortLabel: 'ქარ',
    dir: 'ltr',
  },
};

export const LOCALE_LIST: LocaleConfig[] = [
  SUPPORTED_LOCALES.en,
  SUPPORTED_LOCALES.he,
  SUPPORTED_LOCALES.ka,
];

export const DEFAULT_LOCALE: LocaleCode = 'en';
