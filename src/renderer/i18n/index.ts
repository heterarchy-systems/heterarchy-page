import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { en } from './resources/en';
import { ko } from './resources/ko';

export type AppLocale = 'ko' | 'en';

export const APP_LOCALES: readonly AppLocale[] = ['ko', 'en'];
export const DEFAULT_LOCALE: AppLocale = 'ko';
const LOCALE_STORAGE_KEY = 'heterarchy.ui.locale';

function isAppLocale(value: unknown): value is AppLocale {
  return value === 'ko' || value === 'en';
}

function readStoredLocale(): AppLocale | null {
  try {
    const stored = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    return isAppLocale(stored) ? stored : null;
  } catch {
    return null;
  }
}

function syncDocumentLang(locale: AppLocale): void {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = locale;
  }
}

const initialLocale = readStoredLocale() ?? DEFAULT_LOCALE;

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, ko: { translation: ko } },
  lng: initialLocale,
  fallbackLng: DEFAULT_LOCALE,
  supportedLngs: APP_LOCALES,
  interpolation: { escapeValue: false },
  returnNull: false,
  initAsync: false,
});
syncDocumentLang(initialLocale);

export function currentLocale(): AppLocale {
  return isAppLocale(i18n.language) ? i18n.language : DEFAULT_LOCALE;
}

/** Switches the UI language, persists the choice and updates `<html lang>`. */
export function setAppLocale(locale: AppLocale): void {
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Storage can be unavailable (private mode); the in-memory switch still applies.
  }
  syncDocumentLang(locale);
  void i18n.changeLanguage(locale);
}

export { i18n };
