import { useId, useState, type ReactElement } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import {
  EXECUTION_MODE_FAMILIES,
  type ExecutionModelFamily,
  type ExecutionModelMode,
} from '../../config/executionModelMode';
import { ClaudeBadgeIcon, CodexBadgeIcon, GeminiBadgeIcon } from '../icons/MonolineIcons';

const OPTIONS: readonly ExecutionModelMode[] = ['gpt', 'gemini', 'claude', 'mixed'];

const FAMILY_ICONS: Readonly<Record<ExecutionModelFamily, typeof CodexBadgeIcon>> = {
  gpt: CodexBadgeIcon,
  gemini: GeminiBadgeIcon,
  claude: ClaudeBadgeIcon,
};

export interface ExecutionModelModeControl {
  readonly value: ExecutionModelMode;
  readonly onChange: (value: ExecutionModelMode) => void;
}

interface ExecutionModelModePickerProps extends ExecutionModelModeControl {
  readonly scope?: 'DAG' | undefined;
  readonly disabled?: boolean | undefined;
  readonly disabledModes?: ReadonlySet<ExecutionModelMode> | undefined;
}

export function ExecutionModelModePicker({
  value,
  onChange,
  scope = 'DAG',
  disabled = false,
  disabledModes,
}: ExecutionModelModePickerProps): ReactElement {
  const [feedback, setFeedback] = useState<{ mode: ExecutionModelMode; revision: number } | null>(null);
  const selectionId = useId();
  const reduceMotion = useReducedMotion();
  const { t } = useTranslation();

  return (
    <div role="group" aria-label={t('discussionSetup.executionMode.groupAria', { scope })} className="flex flex-wrap items-center gap-2">
      <span className="text-xs font-medium text-[var(--muted-foreground)]">{t('discussionSetup.executionMode.nextRunModel')}</span>
      <div className="inline-flex flex-wrap items-center gap-0.5 p-0.5 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)]">
        {OPTIONS.map((mode) => {
          const label = t(`discussionSetup.executionMode.${mode}`);
          const selected = mode === value;
          const play = selected && feedback?.mode === mode;
          const modeUnavailable = disabledModes?.has(mode) === true;
          const buttonTitle = modeUnavailable
            ? t('discussionSetup.executionMode.modeUnavailableTitle', { mode: label })
            : mode === 'mixed'
              ? t('discussionSetup.executionMode.mixedTitle')
              : label;
          return (
            <button
              key={mode}
              type="button"
              aria-pressed={selected}
              disabled={disabled || modeUnavailable}
              title={buttonTitle}
              className="execution-mode-choice relative isolate inline-flex rounded-lg px-2.5 py-1 text-xs font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[var(--link)] disabled:opacity-50"
              onClick={() => {
                setFeedback((previous) => ({ mode, revision: (previous?.revision ?? 0) + 1 }));
                onChange(mode);
              }}
            >
              {selected ? (
                <motion.span
                  {...(reduceMotion ? {} : { layoutId: selectionId })}
                  initial={false}
                  transition={{ type: 'spring', stiffness: 370, damping: 34 }}
                  className="execution-mode-highlight absolute inset-0 rounded-lg"
                  aria-hidden="true"
                />
              ) : null}
              <span className="execution-mode-label relative inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  key={play ? feedback.revision : 'idle'}
                  className={play ? 'execution-model-icon-pop inline-flex shrink-0 gap-0.5' : 'inline-flex shrink-0 gap-0.5'}
                  onAnimationEnd={() => {
                    if (play) setFeedback((current) => current === feedback ? null : current);
                  }}
                >
                  {EXECUTION_MODE_FAMILIES[mode].map((family) => {
                    const Icon = FAMILY_ICONS[family];
                    return <Icon key={family} className="size-3.5" />;
                  })}
                </span>
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
