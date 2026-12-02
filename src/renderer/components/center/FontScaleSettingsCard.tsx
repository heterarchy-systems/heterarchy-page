import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  FONT_SCALE_DEFAULT,
  FONT_SCALE_MAX,
  FONT_SCALE_MIN,
  setFontScale,
  stepFontScale,
  useFontScale,
} from '../../config/uiFontScale';

// Limits use `aria-disabled` instead of `disabled` so keyboard focus stays on the control
// that was just activated rather than falling back to <body>.
const STEP_BUTTON_CLASS =
  'flex size-7 items-center justify-center rounded-lg text-sm text-[var(--foreground)] transition-colors duration-150 hover:bg-[var(--card)] focus-visible:outline-2 focus-visible:outline-[var(--link)] aria-disabled:cursor-not-allowed aria-disabled:opacity-40 aria-disabled:hover:bg-transparent';

/** UI text size control; the scale persists locally and applies app-wide. */
export function FontScaleSettingsCard(): ReactElement {
  const { t } = useTranslation();
  const scale = useFontScale();
  const atMin = scale <= FONT_SCALE_MIN;
  const atMax = scale >= FONT_SCALE_MAX;
  const atDefault = scale === FONT_SCALE_DEFAULT;

  return (
    <div
      data-testid="font-scale-settings-card"
      className="flex w-full flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--card-border)] bg-[var(--card)] px-4 py-3.5"
    >
      <div className="min-w-0 space-y-0.5">
        <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('settings.fontScaleTitle')}</h3>
        <p className="text-xs text-[var(--muted-foreground)]">{t('settings.fontScaleDescription')}</p>
      </div>
      <div className="flex items-center gap-2">
        <div role="group" aria-label={t('settings.fontSize')} className="inline-flex items-center gap-0.5 rounded-xl bg-[var(--sidebar)] p-0.5">
          <button
            type="button"
            aria-label={t('settings.fontDecrease')}
            aria-disabled={atMin}
            onClick={() => {
              if (!atMin) stepFontScale(-1);
            }}
            className={STEP_BUTTON_CLASS}
          >
            −
          </button>
          <output className="w-12 text-center text-xs font-medium text-[var(--foreground)] tabular-nums">
            {`${String(scale)}%`}
          </output>
          <button
            type="button"
            aria-label={t('settings.fontIncrease')}
            aria-disabled={atMax}
            onClick={() => {
              if (!atMax) stepFontScale(1);
            }}
            className={STEP_BUTTON_CLASS}
          >
            +
          </button>
        </div>
        <button
          type="button"
          aria-disabled={atDefault}
          onClick={() => {
            if (!atDefault) setFontScale(FONT_SCALE_DEFAULT);
          }}
          className="rounded-xl px-2.5 py-1.5 text-xs text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-[var(--link)] aria-disabled:cursor-not-allowed aria-disabled:opacity-40 aria-disabled:hover:bg-transparent aria-disabled:hover:text-[var(--muted-foreground)]"
        >
          {t('settings.fontReset')}
        </button>
      </div>
    </div>
  );
}
