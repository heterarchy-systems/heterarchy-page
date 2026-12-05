import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  DiscussionContextPreset,
  DiscussionHarnessContextBudgets,
} from '../../api/types';
import { AlertIcon } from '../icons/MonolineIcons';
import {
  resolveDiscussionBudgetSpec,
  type DiscussionCallAndSkillSummary,
} from './discussionBudgetEstimator';

export interface DiscussionContextPresetControlProps {
  readonly contextPreset: DiscussionContextPreset;
  readonly contextBudgets?: DiscussionHarnessContextBudgets | null | undefined;
  readonly onSelectContextPreset?: ((preset: DiscussionContextPreset) => void) | undefined;
  readonly summary: DiscussionCallAndSkillSummary;
}

const CONTEXT_PRESET_ITEMS = [
  {
    value: 'standard',
    testId: 'discussion-context-preset-standard',
    labelKey: 'discussionSetup.setup.contextPresetStandard',
    hintKey: 'discussionSetup.setup.contextPresetStandardHint',
  },
  {
    value: 'deep',
    testId: 'discussion-context-preset-deep',
    labelKey: 'discussionSetup.setup.contextPresetDeep',
    hintKey: 'discussionSetup.setup.contextPresetDeepHint',
  },
] as const;

export function DiscussionContextPresetControl({
  contextPreset,
  contextBudgets,
  onSelectContextPreset,
  summary,
}: DiscussionContextPresetControlProps): ReactElement {
  const { t } = useTranslation();
  const activeBudgetSpec =
    contextBudgets !== undefined && contextBudgets !== null
      ? resolveDiscussionBudgetSpec(contextPreset, contextBudgets)
      : null;
  const promptBudgetK =
    activeBudgetSpec !== null ? activeBudgetSpec.promptTokens / 1_000 : summary.promptBudgetK;
  const seatSkillCapK =
    activeBudgetSpec !== null ? activeBudgetSpec.perSeatSkillTokens / 1_000 : summary.seatSkillCapK;
  const sessionSkillCapK =
    activeBudgetSpec !== null
      ? activeBudgetSpec.sessionUniqueSkillTokens / 1_000
      : summary.sessionSkillCapK;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div
        role="group"
        aria-label={t('discussionSetup.setup.contextPresetAria')}
        data-testid="discussion-context-preset-toggle"
        className="inline-flex items-center gap-0.5 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] p-0.5"
      >
        {CONTEXT_PRESET_ITEMS.map((item) => {
          const isSelected = contextPreset === item.value;
          return (
            <button
              key={item.value}
              type="button"
              data-testid={item.testId}
              data-active={isSelected ? 'true' : 'false'}
              aria-pressed={isSelected}
              title={t(item.hintKey)}
              onClick={() => {
                onSelectContextPreset?.(item.value);
              }}
              className={`rounded-lg px-2 py-1 text-[11px] font-medium tabular-nums transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--link)] ${
                isSelected
                  ? 'bg-[var(--card)] text-[var(--foreground)] shadow-xs'
                  : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
            >
              {t(item.labelKey)}
            </button>
          );
        })}
      </div>

      <span
        data-testid="discussion-call-estimate-badge"
        title={t('discussionSetup.setup.callEstimateTitle', {
          minCalls: String(summary.minCalls),
          maxCalls: String(summary.maxCalls),
          promptBudgetK: String(promptBudgetK),
          seatSkillCapK: String(seatSkillCapK),
          sessionSkillCapK: String(sessionSkillCapK),
        })}
        className="inline-flex items-center gap-1.5 rounded-full border border-[var(--card-border)] bg-[var(--card)] px-2.5 py-1 text-[11px] font-medium text-[var(--muted-foreground)] tabular-nums"
      >
        {t('discussionSetup.setup.callEstimateBadge', {
          minCalls: String(summary.minCalls),
          maxCalls: String(summary.maxCalls),
          seatSkillCap: String(seatSkillCapK),
        })}
      </span>
    </div>
  );
}

export interface DiscussionDuplicateSkillHintBannerProps {
  readonly duplicateSkillIds: readonly string[];
}

export function DiscussionDuplicateSkillHintBanner({
  duplicateSkillIds,
}: DiscussionDuplicateSkillHintBannerProps): ReactElement | null {
  const { t } = useTranslation();

  if (duplicateSkillIds.length === 0) {
    return null;
  }

  return (
    <div
      role="note"
      data-testid="discussion-duplicate-skill-hint"
      className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--warning)]/35 bg-[var(--warning-soft)] px-3 py-2 text-xs text-[var(--foreground)]"
    >
      <AlertIcon className="size-3.5 shrink-0 text-[var(--warning)]" />
      <span className="leading-relaxed">{t('discussionSetup.setup.duplicateSkillHint')}</span>
      <div className="flex flex-wrap items-center gap-1">
        {duplicateSkillIds.map((skillId) => (
          <span
            key={skillId}
            className="inline-flex items-center rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--foreground)]"
          >
            {`$${skillId}`}
          </span>
        ))}
      </div>
    </div>
  );
}
