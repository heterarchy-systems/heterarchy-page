import { useId, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { APP_LOCALES, currentLocale, setAppLocale, type AppLocale } from '../../i18n';

const LOCALE_LABEL_KEYS = {
  ko: 'settings.languageKo',
  en: 'settings.languageEn',
} as const satisfies Record<AppLocale, string>;

/** UI language picker; the choice persists locally and re-renders every translated label. */
export function LanguageSettingsCard(): ReactElement {
  const { t } = useTranslation();
  const active = currentLocale();
  const groupName = useId();
  const titleId = `${groupName}-title`;

  return (
    <div
      data-testid="language-settings-card"
      className="flex w-full flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--card-border)] bg-[var(--card)] px-4 py-3.5"
    >
      <div className="min-w-0 space-y-0.5">
        <h3 id={titleId} className="text-sm font-semibold text-[var(--foreground)]">
          {t('settings.languageTitle')}
        </h3>
        <p className="text-xs text-[var(--muted-foreground)]">{t('settings.languageDescription')}</p>
      </div>
      {/* Native radios give the radio-group keyboard contract (arrow keys, single tab stop) for free. */}
      <div
        role="radiogroup"
        aria-labelledby={titleId}
        className="inline-flex items-center gap-0.5 rounded-xl bg-[var(--sidebar)] p-0.5"
      >
        {APP_LOCALES.map((locale) => (
          <label
            key={locale}
            lang={locale}
            className="cursor-pointer rounded-lg px-3.5 py-1.5 text-xs text-[var(--muted-foreground)] transition-colors duration-150 hover:text-[var(--foreground)] has-checked:bg-[var(--card)] has-checked:font-semibold has-checked:text-[var(--foreground)] has-checked:shadow-xs has-focus-visible:outline-2 has-focus-visible:outline-[var(--link)]"
          >
            <input
              type="radio"
              name={groupName}
              value={locale}
              checked={locale === active}
              onChange={() => {
                setAppLocale(locale);
              }}
              className="sr-only"
            />
            {t(LOCALE_LABEL_KEYS[locale])}
          </label>
        ))}
      </div>
    </div>
  );
}
