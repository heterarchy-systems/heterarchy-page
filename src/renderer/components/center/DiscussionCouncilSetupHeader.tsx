import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  DiscussionContextPreset,
  DiscussionHarnessContextBudgets,
  DiscussionRound1Mode,
} from '../../api/types';
import type { QuotaGroupSummary } from '../../config/modelAvailability';
import { LayoutMockupIcon } from '../icons/MockupIcons';
import {
  CheckIcon,
  DiscussionIcon,
  FolderClosedIcon,
  RefreshIcon,
  SettingsIcon,
  WebSearchScanIcon,
} from '../icons/MonolineIcons';
import {
  DiscussionContextPresetControl,
  DiscussionDuplicateSkillHintBanner,
  DiscussionRound1ModeControl,
} from './DiscussionBudgetControls';
import type { DiscussionCallAndSkillSummary } from './discussionBudgetEstimator';
import { isRoundtableModels, type DiscussionModelsMap } from './discussionRoundtableSeats';
import type { DiscussionHarnessTemplate } from './runDiscussion';

const MAX_ROUND_OPTIONS = [2, 3, 4, 5, 6] as const;

export interface DiscussionCouncilSetupHeaderProps {
  readonly activeWorkspaceName: string | null | undefined;
  readonly harness: DiscussionHarnessTemplate | null;
  readonly selectedPresetId: string | null;
  readonly effectiveMaxRounds: number;
  readonly enableWebSearch: boolean;
  readonly webSearchBurstKey: number;
  readonly enableUiMockups?: boolean | undefined;
  readonly contextPreset?: DiscussionContextPreset | undefined;
  readonly round1Mode?: DiscussionRound1Mode | undefined;
  readonly models: DiscussionModelsMap;
  readonly hasWorkspace: boolean;
  readonly budgetSummary: DiscussionCallAndSkillSummary;
  readonly resolvedContextBudgets: DiscussionHarnessContextBudgets | null;
  readonly hasKnownAvailability: boolean;
  readonly quotaSummaries: readonly QuotaGroupSummary[];
  readonly quotaBusy: boolean;
  readonly hasBlockedSeats: boolean;
  readonly onSelectPreset: (presetId: string, defaultMaxRounds: number) => void;
  readonly onSelectMaxRounds: (rounds: number) => void;
  readonly onSelectRound1Mode?: ((mode: DiscussionRound1Mode) => void) | undefined;
  readonly onToggleWebSearch: () => void;
  readonly onToggleUiMockups?: (() => void) | undefined;
  readonly onSelectContextPreset?: ((preset: DiscussionContextPreset) => void) | undefined;
  readonly onOpenPersonaSettings?: (() => void) | undefined;
  readonly onAutoReplaceBlockedSeats: () => void;
  readonly onRefreshAvailability?: (() => void) | undefined;
}

function resolveQuotaChipTone(item: QuotaGroupSummary): {
  readonly tone: string;
  readonly dot: string;
} {
  if (!item.usable) {
    return {
      tone: 'border-[var(--error)]/35 bg-[var(--error-soft)] text-[var(--error)]',
      dot: 'bg-[var(--error)]',
    };
  }
  if (item.status === 'low') {
    return {
      tone: 'border-[var(--warning)]/35 bg-[var(--warning-soft)] text-[var(--warning)]',
      dot: 'bg-[var(--warning)]',
    };
  }
  if (item.status === 'available') {
    return {
      tone: 'border-[var(--success)]/30 bg-[var(--success-soft)] text-[var(--success)]',
      dot: 'bg-[var(--success)]',
    };
  }
  return {
    tone: 'border-[var(--card-border)] bg-[var(--sidebar)] text-[var(--muted-foreground)]',
    dot: 'bg-[var(--muted-foreground)]',
  };
}

function UiMockupSetupToggleButton({
  enabled,
  onToggle,
}: {
  readonly enabled: boolean;
  readonly onToggle: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      data-testid="discussion-ui-mockup-toggle"
      data-active={enabled ? 'true' : 'false'}
      aria-pressed={enabled}
      title={t('discussionSetup.setup.uiMockupsHint')}
      onClick={onToggle}
      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-1.5 py-1 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--secondary)]"
    >
      <LayoutMockupIcon
        className={`size-4 shrink-0 ${
          enabled ? 'text-[var(--foreground)]' : 'text-[var(--muted-foreground)]'
        }`}
      />
      <span>{t('discussionSetup.setup.uiMockups')}</span>
      <span
        aria-hidden="true"
        className={`ml-0.5 flex size-4 items-center justify-center rounded border transition-colors ${
          enabled
            ? 'border-[var(--foreground)] bg-[var(--foreground)] text-[var(--background)]'
            : 'border-[var(--border)] bg-[var(--card)] text-transparent'
        }`}
      >
        <CheckIcon className="size-3" />
      </span>
      <span data-testid="discussion-ui-mockup-state-badge" className="sr-only">
        {enabled ? 'ON' : 'OFF'}
      </span>
    </button>
  );
}

export function DiscussionCouncilSetupHeader({
  activeWorkspaceName,
  harness,
  selectedPresetId,
  effectiveMaxRounds,
  enableWebSearch,
  webSearchBurstKey,
  enableUiMockups = false,
  contextPreset = 'standard',
  round1Mode = 'parallel',
  models,
  hasWorkspace,
  budgetSummary,
  resolvedContextBudgets,
  hasKnownAvailability,
  quotaSummaries,
  quotaBusy,
  hasBlockedSeats,
  onSelectPreset,
  onSelectMaxRounds,
  onSelectRound1Mode,
  onToggleWebSearch,
  onToggleUiMockups,
  onSelectContextPreset,
  onOpenPersonaSettings,
  onAutoReplaceBlockedSeats,
  onRefreshAvailability,
}: DiscussionCouncilSetupHeaderProps): ReactElement {
  const { t } = useTranslation();

  return (
    <div className="space-y-4">
      <nav
        aria-label={t('discussionSetup.setup.navAria')}
        className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--card-border)] bg-[var(--sidebar)]/70 px-2.5 py-1.5"
      >
        <div className="flex items-center gap-1">
          <span className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--card-border)] bg-[var(--card)] px-3 py-1.5 text-xs font-semibold text-[var(--foreground)] shadow-xs">
            <DiscussionIcon className="size-3.5 shrink-0" />
            <span>{t('discussionSetup.setup.room')}</span>
          </span>
          {onOpenPersonaSettings !== undefined ? (
            <button
              type="button"
              data-testid="discussion-open-persona-settings-btn"
              onClick={onOpenPersonaSettings}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium text-[var(--muted-foreground)] transition-colors hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
            >
              <SettingsIcon className="size-3.5 shrink-0" />
              <span>{t('discussionSetup.shared.personaSettings')}</span>
            </button>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeWorkspaceName != null && activeWorkspaceName.trim().length > 0 ? (
            <span
              data-testid="discussion-workspace-chip"
              className="inline-flex items-center gap-1 rounded-full border border-[var(--card-border)] bg-[var(--card)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)]"
            >
              <FolderClosedIcon className="size-3 shrink-0" />
              <span>{activeWorkspaceName}</span>
            </span>
          ) : null}
          <span
            data-testid="discussion-reference-scope-badge"
            className="inline-flex items-center gap-1 rounded-full border border-[var(--card-border)] bg-[var(--card)] px-2.5 py-0.5 text-[11px] text-[var(--muted-foreground)]"
          >
            <span>
              {t(hasWorkspace ? 'discussionSetup.setup.scopeReadOnly' : 'discussionSetup.setup.scopeIsolated')}
            </span>
          </span>
        </div>
      </nav>

      <header className="space-y-1">
        <h1 className="text-xl font-bold tracking-tight text-[var(--foreground)]">
          {t('discussionSetup.setup.title')}
        </h1>
        <p className="text-xs text-[var(--muted-foreground)]">{t('discussionSetup.setup.subtitle')}</p>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--card-border)] pb-4">
        <div className="flex flex-wrap items-center gap-4">
          <label className="inline-flex items-center gap-2 text-xs text-[var(--muted-foreground)]">
            <span>{t('discussionSetup.setup.rounds')}</span>
            <select
              aria-label={t('discussionSetup.setup.maxRoundsAria')}
              data-testid="discussion-max-rounds-select"
              value={String(effectiveMaxRounds)}
              onChange={(event) => {
                const parsed = Number.parseInt(event.target.value, 10);
                if (Number.isFinite(parsed)) {
                  onSelectMaxRounds(parsed);
                }
              }}
              className="rounded-xl border border-[var(--card-border)] bg-[var(--card)] px-2.5 py-1.5 text-xs font-medium text-[var(--foreground)] focus:border-[var(--link)] focus:outline-none"
            >
              {MAX_ROUND_OPTIONS.map((rounds) => (
                <option key={rounds} value={String(rounds)}>
                  {t('discussionSetup.setup.roundOption', { rounds: String(rounds) })}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            data-testid="discussion-web-search-toggle"
            data-active={enableWebSearch ? 'true' : 'false'}
            data-burst={webSearchBurstKey > 0 ? 'true' : 'false'}
            aria-pressed={enableWebSearch}
            onClick={onToggleWebSearch}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-1.5 py-1 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--secondary)]"
          >
            <WebSearchScanIcon
              className="size-4 shrink-0 text-[var(--muted-foreground)]"
              active={enableWebSearch}
              burstKey={webSearchBurstKey}
            />
            <span>{t('discussionSetup.setup.webSearch')}</span>
            <span
              aria-hidden="true"
              className={`ml-0.5 flex size-4 items-center justify-center rounded border transition-colors ${
                enableWebSearch
                  ? 'border-[var(--foreground)] bg-[var(--foreground)] text-[var(--background)]'
                  : 'border-[var(--border)] bg-[var(--card)] text-transparent'
              }`}
            >
              <CheckIcon className="size-3" />
            </span>
            <span data-testid="discussion-web-search-state-badge" className="sr-only">
              {enableWebSearch ? 'ON' : 'OFF'}
            </span>
          </button>

          {onToggleUiMockups !== undefined ? (
            <UiMockupSetupToggleButton enabled={enableUiMockups} onToggle={onToggleUiMockups} />
          ) : null}

          <DiscussionContextPresetControl
            contextPreset={contextPreset}
            contextBudgets={resolvedContextBudgets}
            onSelectContextPreset={onSelectContextPreset}
            summary={budgetSummary}
          />

          {isRoundtableModels(models) ? (
            <DiscussionRound1ModeControl
              round1Mode={round1Mode}
              onSelectRound1Mode={onSelectRound1Mode}
            />
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {harness !== null && harness.presets.length > 0 ? (
            <div
              data-testid="discussion-preset-selector"
              className="inline-flex items-center gap-1 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] p-0.5"
            >
              {harness.presets.map((preset) => {
                const isSelected = (selectedPresetId ?? harness.activePresetId) === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`discussion-preset-${preset.id}`}
                    aria-pressed={isSelected}
                    title={preset.description}
                    onClick={() => {
                      onSelectPreset(preset.id, preset.defaultMaxRounds);
                    }}
                    className={`cursor-pointer rounded-lg px-2 py-1 text-[11px] font-medium transition-colors ${
                      isSelected
                        ? 'bg-[var(--card)] text-[var(--foreground)] shadow-xs'
                        : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                    }`}
                  >
                    {preset.displayName}
                  </button>
                );
              })}
            </div>
          ) : null}

          {hasKnownAvailability ? (
            <div
              data-testid="discussion-quota-summary-bar"
              className="flex flex-wrap items-center gap-1.5"
            >
              {quotaSummaries.map((item) => {
                const { tone, dot } = resolveQuotaChipTone(item);
                return (
                  <span
                    key={item.group}
                    data-testid={`discussion-quota-chip-${item.group}`}
                    data-usable={item.usable ? 'true' : 'false'}
                    title={item.resetLabel ?? undefined}
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium tabular-nums ${tone}`}
                  >
                    <span className={`size-1.5 rounded-full ${dot}`} />
                    <span>{item.label}</span>
                    <span>{item.badgeLabel}</span>
                  </span>
                );
              })}
              {hasBlockedSeats ? (
                <button
                  type="button"
                  data-testid="discussion-auto-replace-blocked-btn"
                  onClick={onAutoReplaceBlockedSeats}
                  className="cursor-pointer rounded-full border border-[var(--error)]/35 bg-[var(--error-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--error)] hover:opacity-85"
                >
                  {t('discussionSetup.setup.autoReplaceBlocked')}
                </button>
              ) : null}
              {onRefreshAvailability !== undefined ? (
                <button
                  type="button"
                  aria-label={t('discussionSetup.setup.refreshQuotaAria')}
                  disabled={quotaBusy}
                  onClick={onRefreshAvailability}
                  className="inline-flex size-6 cursor-pointer items-center justify-center rounded-lg border border-[var(--card-border)] bg-[var(--card)] text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-45"
                >
                  <RefreshIcon
                    className={
                      quotaBusy
                        ? 'size-3 animate-spin motion-reduce:animate-none'
                        : 'size-3'
                    }
                  />
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      <DiscussionDuplicateSkillHintBanner duplicateSkillIds={budgetSummary.duplicateSkillIds} />
    </div>
  );
}
