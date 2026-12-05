import { useMemo, useState, type ReactElement } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import type {
  DiscussionContextPreset,
  DiscussionHarnessContextBudgets,
  DiscussionPersonaItem,
  ModeratorSystemPromptItem,
  SkillPackageItem,
  UpsertDiscussionPersonaRequest,
} from '../../api/types';
import type { AgentProfileView, WorkspaceSkillView } from '../types/uiModels';
import type { ModelAvailability, QuotaGroupSummary } from '../../config/modelAvailability';
import type { BenchmarkModelSpec } from '../../config/modelCatalog';
import {
  AlertIcon,
  CheckIcon,
  DiscussionIcon,
  FolderClosedIcon,
  RefreshIcon,
  SettingsIcon,
  WebSearchScanIcon,
} from '../icons/MonolineIcons';
import { LayoutMockupIcon } from '../icons/MockupIcons';
import {
  DiscussionContextPresetControl,
  DiscussionDuplicateSkillHintBanner,
} from './DiscussionBudgetControls';
import {
  computeDiscussionCallAndSkillSummary,
  type DiscussionCallAndSkillSummary,
} from './discussionBudgetEstimator';
import { DiscussionCouncilDebaterCard } from './DiscussionCouncilDebaterCard';
import { DiscussionCouncilModeratorCard } from './DiscussionCouncilModeratorCard';
import { DiscussionPackBuilderModal } from './DiscussionPackBuilderModal';
import {
  DiscussionPersonaBrowserPanel,
  type PersonaBrowserTab,
  type PersonaRoleFilter,
} from './DiscussionPersonaBrowserPanel';
import {
  createEmptyPackBuilderDraft,
  currentSetupToPackBuilderDraft,
  personaItemToPackBuilderDraft,
  type DiscussionPackBuilderDraft,
} from './discussionPackSerializer';
import type {
  DiscussionAssistantCount,
  DiscussionAssistantsMap,
  DiscussionDebaterRole,
} from './discussionAssistantConfig';
import type { DiscussionHarnessTemplate, DiscussionParticipantRole } from './runDiscussion';

const MAX_ROUND_OPTIONS = [2, 3, 4, 5, 6] as const;

export interface DiscussionCouncilSetupViewProps {
  readonly activeWorkspaceName: string | null | undefined;
  readonly activeWorkspacePath: string | null;
  readonly harness: DiscussionHarnessTemplate | null;
  readonly harnessError: string | null;
  readonly hasDiscussionClient: boolean;
  readonly selectedPresetId: string | null;
  readonly effectiveMaxRounds: number;
  readonly enableWebSearch: boolean;
  readonly webSearchBurstKey: number;
  readonly enableUiMockups?: boolean | undefined;
  readonly contextPreset?: DiscussionContextPreset | undefined;
  readonly contextBudgets?: DiscussionHarnessContextBudgets | null | undefined;
  readonly onSelectPreset: (presetId: string, defaultMaxRounds: number) => void;
  readonly onSelectMaxRounds: (rounds: number) => void;
  readonly onToggleWebSearch: () => void;
  readonly onToggleUiMockups?: (() => void) | undefined;
  readonly onSelectContextPreset?: ((preset: DiscussionContextPreset) => void) | undefined;
  readonly onRetryHarness: () => void;
  readonly hasKnownAvailability: boolean;
  readonly quotaSummaries: readonly QuotaGroupSummary[];
  readonly quotaBusy: boolean;
  readonly hasBlockedSeats: boolean;
  readonly onAutoReplaceBlockedSeats: () => void;
  readonly onRefreshAvailability?: (() => void) | undefined;
  readonly triadPersonas: readonly DiscussionPersonaItem[];
  readonly selectedTriadPersonaId: string | null;
  readonly onApplyTriadPersona: (triad: DiscussionPersonaItem) => void;
  readonly onUpsertPersona?: ((request: UpsertDiscussionPersonaRequest) => Promise<void>) | undefined;
  readonly onDeletePersona?: ((personaId: string) => Promise<void>) | undefined;
  readonly onOpenPersonaSettings?: (() => void) | undefined;
  readonly moderatorPrompts: readonly ModeratorSystemPromptItem[];
  readonly selectedModeratorPromptId: string;
  readonly onSelectModeratorPrompt: (promptId: string) => void;
  readonly moderatorSkillIds: readonly string[];
  readonly onChangeModeratorSkills: (skills: readonly string[]) => void;
  readonly seatASkills: readonly string[];
  readonly seatBSkills: readonly string[];
  readonly onChangeCoreSeatSkills: (role: DiscussionDebaterRole, skills: readonly string[]) => void;
  readonly commonSkillCount: number;
  readonly commonSkillIds?: readonly string[] | undefined;
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly skillPackages?: readonly SkillPackageItem[] | undefined;
  readonly personas: readonly DiscussionPersonaItem[];
  readonly moderatorPersonaId: string | null;
  readonly seatAPersonaId: string | null;
  readonly seatBPersonaId: string | null;
  readonly onChangeCoreSeatPersona: (
    seatId: 'moderator' | 'seat-1' | 'seat-2',
    personaId: string | null,
  ) => void;
  readonly models: Readonly<Record<DiscussionParticipantRole, BenchmarkModelSpec>>;
  readonly effects: Readonly<Record<DiscussionParticipantRole, string>>;
  readonly seatProfileIds?: Readonly<Record<DiscussionParticipantRole, string | null>> | undefined;
  readonly profiles?: readonly AgentProfileView[] | undefined;
  readonly assistants: DiscussionAssistantsMap;
  readonly availabilityMap: ReadonlyMap<string, ModelAvailability>;
  readonly onSelectSeatProfile?:
    | ((
        role: DiscussionParticipantRole,
        profileId: string,
        model: BenchmarkModelSpec,
        effect: string,
      ) => void)
    | undefined;
  readonly onChangeSeatModel: (role: DiscussionParticipantRole, model: BenchmarkModelSpec) => void;
  readonly onChangeSeatEffect: (role: DiscussionParticipantRole, effect: string) => void;
  readonly onChangeSeatAssistantCount: (
    role: DiscussionDebaterRole,
    count: DiscussionAssistantCount,
  ) => void;
  readonly onChangeSeatAssistantModel: (
    role: DiscussionDebaterRole,
    model: BenchmarkModelSpec,
  ) => void;
  readonly onChangeSeatAssistantEffect: (role: DiscussionDebaterRole, effect: string) => void;
  readonly onChangeSeatAssistantSkills: (
    role: DiscussionDebaterRole,
    skills: readonly string[],
  ) => void;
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

function resolveHarnessContextBudgets(
  props: Pick<DiscussionCouncilSetupViewProps, 'contextBudgets' | 'harness'>,
): DiscussionHarnessContextBudgets | null {
  return props.contextBudgets ?? props.harness?.contextBudgets ?? null;
}

function buildSetupBudgetSummary(
  props: DiscussionCouncilSetupViewProps,
): DiscussionCallAndSkillSummary {
  return computeDiscussionCallAndSkillSummary({
    maxRounds: props.effectiveMaxRounds,
    assistantCounts: {
      a: props.assistants.a.count,
      b: props.assistants.b.count,
    },
    contextPreset: props.contextPreset ?? 'standard',
    contextBudgets: resolveHarnessContextBudgets(props),
    commonSkills: props.commonSkillIds,
    moderatorSkills: props.moderatorSkillIds,
    seatASkills: props.seatASkills,
    seatAAssistantSkills: props.assistants.a.count > 0 ? props.assistants.a.attachedSkills : [],
    seatBSkills: props.seatBSkills,
    seatBAssistantSkills: props.assistants.b.count > 0 ? props.assistants.b.attachedSkills : [],
  });
}

function SetupHeaderAndControls({
  props,
  hasWorkspace,
  budgetSummary,
  resolvedContextBudgets,
}: {
  readonly props: DiscussionCouncilSetupViewProps;
  readonly hasWorkspace: boolean;
  readonly budgetSummary: DiscussionCallAndSkillSummary;
  readonly resolvedContextBudgets: DiscussionHarnessContextBudgets | null;
}): ReactElement {
  const {
    activeWorkspaceName,
    harness,
    selectedPresetId,
    effectiveMaxRounds,
    enableWebSearch,
    webSearchBurstKey,
    enableUiMockups = false,
    contextPreset = 'standard',
    onSelectPreset,
    onSelectMaxRounds,
    onToggleWebSearch,
    onToggleUiMockups,
    onSelectContextPreset,
    onOpenPersonaSettings,
    hasKnownAvailability,
    quotaSummaries,
    quotaBusy,
    hasBlockedSeats,
    onAutoReplaceBlockedSeats,
    onRefreshAvailability,
  } = props;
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
            <span>{t(hasWorkspace ? 'discussionSetup.setup.scopeReadOnly' : 'discussionSetup.setup.scopeIsolated')}</span>
          </span>
        </div>
      </nav>

      <header className="space-y-1">
        <h1 className="text-xl font-bold tracking-tight text-[var(--foreground)]">{t('discussionSetup.setup.title')}</h1>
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

function formatPersonaTargetLabel(seatId: string | null, t: TFunction): string | null {
  if (seatId === 'moderator') return t('discussionSetup.shared.moderator');
  if (seatId === 'seat-1') return t('discussionSetup.shared.participantA');
  if (seatId === 'seat-2') return t('discussionSetup.shared.participantB');
  return seatId;
}

function DebaterRosterCards({
  props,
  expandedSeatId,
  personaTargetSeatId,
  onToggleSeat,
  onFocusPersonaPicker,
}: {
  readonly props: DiscussionCouncilSetupViewProps;
  readonly expandedSeatId: string | null;
  readonly personaTargetSeatId: string | null;
  readonly onToggleSeat: (seatId: string) => void;
  readonly onFocusPersonaPicker: (seatId: string, nextRole: PersonaRoleFilter) => void;
}): ReactElement {
  const {
    enableWebSearch,
    models,
    effects,
    seatProfileIds,
    profiles = [],
    assistants,
    availabilityMap,
    personas,
    seatAPersonaId,
    seatBPersonaId,
    seatASkills,
    seatBSkills,
    availableSkills,
    skillPackages,
    onSelectSeatProfile,
    onChangeSeatModel,
    onChangeSeatEffect,
    onChangeCoreSeatPersona,
    onChangeCoreSeatSkills,
    onChangeSeatAssistantCount,
    onChangeSeatAssistantModel,
    onChangeSeatAssistantEffect,
    onChangeSeatAssistantSkills,
  } = props;
  const { t } = useTranslation();

  return (
    <div data-testid="discussion-debater-grid" className="space-y-2.5">
      <DiscussionCouncilDebaterCard
        seatKey="a"
        participantId="seat-1"
        pickerLabel={t('discussionSetup.shared.participantA')}
        displayName={t('discussionSetup.shared.participantA')}
        removable={false}
        expanded={expandedSeatId === 'seat-1'}
        isPersonaTarget={personaTargetSeatId === 'seat-1'}
        enableWebSearch={enableWebSearch}
        onToggleExpanded={() => {
          onToggleSeat('seat-1');
        }}
        onFocusPersonaPicker={() => {
          onFocusPersonaPicker('seat-1', 'debater');
        }}
        model={models.a}
        selectedEffect={effects.a}
        selectedProfileId={seatProfileIds?.a ?? null}
        profiles={profiles}
        personaId={seatAPersonaId}
        attachedSkills={seatASkills}
        availableSkills={availableSkills}
        skillPackages={skillPackages}
        allPersonas={personas}
        assistantConfig={assistants.a}
        availabilityMap={availabilityMap}
        onSelectProfile={
          onSelectSeatProfile !== undefined
            ? (profileId, model, effect) => {
                onSelectSeatProfile('a', profileId, model, effect);
              }
            : undefined
        }
        onChangeModel={(model) => {
          onChangeSeatModel('a', model);
        }}
        onChangeEffect={(effect) => {
          onChangeSeatEffect('a', effect);
        }}
        onChangePersona={(personaId) => {
          onChangeCoreSeatPersona('seat-1', personaId);
        }}
        onChangeSkills={(skills) => {
          onChangeCoreSeatSkills('a', skills);
        }}
        onChangeAssistantCount={(count) => {
          onChangeSeatAssistantCount('a', count);
        }}
        onChangeAssistantModel={(model) => {
          onChangeSeatAssistantModel('a', model);
        }}
        onChangeAssistantEffect={(effect) => {
          onChangeSeatAssistantEffect('a', effect);
        }}
        onChangeAssistantSkills={(skills) => {
          onChangeSeatAssistantSkills('a', skills);
        }}
      />

      <DiscussionCouncilDebaterCard
        seatKey="b"
        participantId="seat-2"
        pickerLabel={t('discussionSetup.shared.participantB')}
        displayName={t('discussionSetup.shared.participantB')}
        removable={false}
        expanded={expandedSeatId === 'seat-2'}
        isPersonaTarget={personaTargetSeatId === 'seat-2'}
        enableWebSearch={enableWebSearch}
        onToggleExpanded={() => {
          onToggleSeat('seat-2');
        }}
        onFocusPersonaPicker={() => {
          onFocusPersonaPicker('seat-2', 'debater');
        }}
        model={models.b}
        selectedEffect={effects.b}
        selectedProfileId={seatProfileIds?.b ?? null}
        profiles={profiles}
        personaId={seatBPersonaId}
        attachedSkills={seatBSkills}
        availableSkills={availableSkills}
        skillPackages={skillPackages}
        allPersonas={personas}
        assistantConfig={assistants.b}
        availabilityMap={availabilityMap}
        onSelectProfile={
          onSelectSeatProfile !== undefined
            ? (profileId, model, effect) => {
                onSelectSeatProfile('b', profileId, model, effect);
              }
            : undefined
        }
        onChangeModel={(model) => {
          onChangeSeatModel('b', model);
        }}
        onChangeEffect={(effect) => {
          onChangeSeatEffect('b', effect);
        }}
        onChangePersona={(personaId) => {
          onChangeCoreSeatPersona('seat-2', personaId);
        }}
        onChangeSkills={(skills) => {
          onChangeCoreSeatSkills('b', skills);
        }}
        onChangeAssistantCount={(count) => {
          onChangeSeatAssistantCount('b', count);
        }}
        onChangeAssistantModel={(model) => {
          onChangeSeatAssistantModel('b', model);
        }}
        onChangeAssistantEffect={(effect) => {
          onChangeSeatAssistantEffect('b', effect);
        }}
        onChangeAssistantSkills={(skills) => {
          onChangeSeatAssistantSkills('b', skills);
        }}
      />
    </div>
  );
}

export function DiscussionCouncilSetupView(props: DiscussionCouncilSetupViewProps): ReactElement {
  const {
    activeWorkspacePath,
    harnessError,
    hasDiscussionClient,
    onRetryHarness,
    triadPersonas,
    selectedTriadPersonaId,
    onApplyTriadPersona,
    onUpsertPersona,
    onDeletePersona,
    onOpenPersonaSettings,
    moderatorPrompts,
    selectedModeratorPromptId,
    onSelectModeratorPrompt,
    moderatorSkillIds,
    onChangeModeratorSkills,
    seatASkills,
    seatBSkills,
    commonSkillCount,
    availableSkills,
    skillPackages,
    personas,
    moderatorPersonaId,
    seatAPersonaId,
    seatBPersonaId,
    onChangeCoreSeatPersona,
    models,
    effects,
    seatProfileIds,
    profiles = [],
    assistants,
    availabilityMap,
    onSelectSeatProfile,
    onChangeSeatModel,
    onChangeSeatEffect,
  } = props;
  const { t } = useTranslation();

  const [expandedSeatId, setExpandedSeatId] = useState<string | null>('seat-1');
  const [rightTab, setRightTab] = useState<PersonaBrowserTab>('personas');
  const [roleFilter, setRoleFilter] = useState<PersonaRoleFilter>('debater');
  const [personaTargetSeatId, setPersonaTargetSeatId] = useState<string | null>(null);
  const [packModalDraft, setPackModalDraft] = useState<DiscussionPackBuilderDraft | null>(null);

  const individualPersonas = useMemo(
    () => personas.filter((item) => item.seats === null),
    [personas],
  );
  const filteredTriadPersonas = useMemo(
    () => triadPersonas.filter((item) => (item.seats?.extraDebaters?.length ?? 0) === 0),
    [triadPersonas],
  );
  const assignedPersonaIds = useMemo(() => {
    const ids = new Set<string>();
    if (moderatorPersonaId !== null) ids.add(moderatorPersonaId);
    if (seatAPersonaId !== null) ids.add(seatAPersonaId);
    if (seatBPersonaId !== null) ids.add(seatBPersonaId);
    return ids;
  }, [moderatorPersonaId, seatAPersonaId, seatBPersonaId]);

  const totalDebaters = 2;
  const canAssignOpenDebater = seatAPersonaId === null || seatBPersonaId === null;
  const hasWorkspace = activeWorkspacePath !== null && activeWorkspacePath.trim().length > 0;
  const totalSkillBindings =
    commonSkillCount +
    moderatorSkillIds.length +
    seatASkills.length +
    seatBSkills.length +
    (assistants.a.attachedSkills?.length ?? 0) +
    (assistants.b.attachedSkills?.length ?? 0);
  const budgetSummary = buildSetupBudgetSummary(props);
  const resolvedContextBudgets = resolveHarnessContextBudgets(props);

  const toggleSeat = (seatId: string): void => {
    setExpandedSeatId((prev) => (prev === seatId ? null : seatId));
  };

  const focusPersonaPicker = (seatId: string, nextRole: PersonaRoleFilter): void => {
    setPersonaTargetSeatId(seatId);
    setRightTab('personas');
    setRoleFilter(nextRole);
  };

  const handleAssignPersonaFromBrowser = (persona: DiscussionPersonaItem): void => {
    if (persona.roleScope === 'moderator' || personaTargetSeatId === 'moderator') {
      onChangeCoreSeatPersona('moderator', persona.personaId);
      setPersonaTargetSeatId(null);
      return;
    }
    const target =
      personaTargetSeatId === 'seat-1' || personaTargetSeatId === 'seat-2'
        ? personaTargetSeatId
        : seatAPersonaId === null
          ? 'seat-1'
          : seatBPersonaId === null
            ? 'seat-2'
            : null;
    if (target !== null) {
      onChangeCoreSeatPersona(target, persona.personaId);
      setExpandedSeatId(target);
      setPersonaTargetSeatId(null);
    }
  };

  return (
    <div className="space-y-5">
      <SetupHeaderAndControls
        props={props}
        hasWorkspace={hasWorkspace}
        budgetSummary={budgetSummary}
        resolvedContextBudgets={resolvedContextBudgets}
      />

      {harnessError !== null && hasDiscussionClient ? (
        <div
          role="alert"
          data-testid="discussion-harness-error"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--error)]/35 bg-[var(--error-soft)] px-3.5 py-2 text-xs text-[var(--error)]"
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <AlertIcon className="size-4 shrink-0" />
            <span>{harnessError}</span>
          </span>
          <button
            type="button"
            onClick={onRetryHarness}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--error)]/40 px-2.5 py-1 text-[11px] font-semibold hover:opacity-85"
          >
            <RefreshIcon className="size-3" />
            <span>{t('discussionSetup.setup.reloadHarness')}</span>
          </button>
        </div>
      ) : null}

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <section
          aria-label={t('discussionSetup.setup.compositionTitle')}
          data-testid="discussion-triad-stage"
          className="space-y-4 rounded-2xl border border-[var(--card-border)] bg-[var(--sidebar)]/70 p-4 lg:col-span-5"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">{t('discussionSetup.setup.compositionTitle')}</h2>
              <p className="text-xs text-[var(--muted-foreground)] tabular-nums">
                {t('discussionSetup.setup.compositionLead')}{' '}
                <span data-testid="discussion-debater-count">{String(totalDebaters)}</span>
                {t('discussionSetup.setup.compositionUnit')}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {onUpsertPersona !== undefined ? (
                <button
                  type="button"
                  data-testid="discussion-save-current-pack-btn"
                  onClick={() => {
                    setPackModalDraft(
                      currentSetupToPackBuilderDraft({
                        moderatorPersonaId,
                        seatAPersonaId,
                        seatBPersonaId,
                        models,
                        effects,
                        seatProfileIds,
                        assistants,
                        moderatorSkillIds,
                        seatASkills,
                        seatBSkills,
                        selectedModeratorPromptId,
                        effectiveMaxRounds: props.effectiveMaxRounds,
                        enableWebSearch: props.enableWebSearch,
                        existingIds: new Set(personas.map((item) => item.personaId)),
                      }),
                    );
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-2 py-1 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--secondary)]"
                >
                  <span>{t('discussionSetup.setup.saveAsPack')}</span>
                </button>
              ) : null}
              <button
                type="button"
                data-testid="discussion-load-pack-btn"
                onClick={() => {
                  setRightTab('packs');
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-[var(--muted-foreground)] transition-colors hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
              >
                <FolderClosedIcon className="size-3.5 shrink-0" />
                <span>{t('discussionSetup.setup.loadPack')}</span>
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
              <span>{t('discussionSetup.shared.moderator')}</span>
              <span data-testid="discussion-seat-assistants-locked-moderator">{t('discussionSetup.shared.noAssistants')}</span>
            </div>
            <DiscussionCouncilModeratorCard
              expanded={expandedSeatId === 'moderator'}
              isPersonaTarget={personaTargetSeatId === 'moderator'}
              onToggleExpanded={() => {
                toggleSeat('moderator');
              }}
              onFocusPersonaPicker={() => {
                focusPersonaPicker('moderator', 'moderator');
              }}
              model={models.moderator}
              selectedEffect={effects.moderator}
              selectedProfileId={seatProfileIds?.moderator ?? null}
              profiles={profiles}
              availabilityMap={availabilityMap}
              moderatorPrompts={moderatorPrompts}
              selectedModeratorPromptId={selectedModeratorPromptId}
              onSelectModeratorPrompt={onSelectModeratorPrompt}
              personas={personas}
              moderatorPersonaId={moderatorPersonaId}
              onChangeModeratorPersona={(personaId) => {
                onChangeCoreSeatPersona('moderator', personaId);
              }}
              moderatorSkillIds={moderatorSkillIds}
              onChangeModeratorSkills={onChangeModeratorSkills}
              availableSkills={availableSkills}
              skillPackages={skillPackages}
              totalSkillBindings={totalSkillBindings}
              onSelectProfile={
                onSelectSeatProfile !== undefined
                  ? (profileId, model, effect) => {
                      onSelectSeatProfile('moderator', profileId, model, effect);
                    }
                  : undefined
              }
              onChangeModel={(model) => {
                onChangeSeatModel('moderator', model);
              }}
              onChangeEffect={(effect) => {
                onChangeSeatEffect('moderator', effect);
              }}
            />
          </div>

          <div className="space-y-2.5" data-testid="discussion-roster-panel">
            <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
              <span>{t('discussionSetup.setup.debaters')}</span>
              <span className="tabular-nums">{t('discussionSetup.setup.debaterTotal', { total: String(totalDebaters) })}</span>
            </div>

            <DebaterRosterCards
              props={props}
              expandedSeatId={expandedSeatId}
              personaTargetSeatId={personaTargetSeatId}
              onToggleSeat={toggleSeat}
              onFocusPersonaPicker={focusPersonaPicker}
            />
          </div>
        </section>

        <div className="lg:col-span-7">
          <DiscussionPersonaBrowserPanel
            activeTab={rightTab}
            onChangeTab={setRightTab}
            roleFilter={roleFilter}
            onChangeRoleFilter={setRoleFilter}
            activeTargetLabel={formatPersonaTargetLabel(personaTargetSeatId, t)}
            onClearTarget={() => {
              setPersonaTargetSeatId(null);
            }}
            individualPersonas={individualPersonas}
            triadPersonas={filteredTriadPersonas}
            profiles={profiles}
            assignedPersonaIds={assignedPersonaIds}
            selectedTriadPersonaId={selectedTriadPersonaId}
            canAddMoreDebaters={canAssignOpenDebater}
            onAssignPersona={handleAssignPersonaFromBrowser}
            onApplyTriadPersona={onApplyTriadPersona}
            onCreatePack={
              onUpsertPersona !== undefined
                ? () => {
                    setPackModalDraft(
                      createEmptyPackBuilderDraft({
                        catalog: personas,
                        profiles,
                        existingIds: new Set(personas.map((item) => item.personaId)),
                      }),
                    );
                  }
                : undefined
            }
            onEditPack={
              onUpsertPersona !== undefined
                ? (pack) => {
                    setPackModalDraft(
                      personaItemToPackBuilderDraft(pack, {
                        cloneAsNew: false,
                        catalog: personas,
                        profiles,
                      }),
                    );
                  }
                : undefined
            }
            onClonePack={
              onUpsertPersona !== undefined
                ? (pack) => {
                    setPackModalDraft(
                      personaItemToPackBuilderDraft(pack, {
                        cloneAsNew: true,
                        catalog: personas,
                        profiles,
                      }),
                    );
                  }
                : undefined
            }
            onDeletePack={onDeletePersona}
            onOpenPersonaSettings={onOpenPersonaSettings}
          />
        </div>
      </div>

      {onUpsertPersona !== undefined ? (
        <DiscussionPackBuilderModal
          draft={packModalDraft}
          personas={personas}
          profiles={profiles}
          moderatorPrompts={moderatorPrompts}
          availableSkills={availableSkills}
          skillPackages={skillPackages}
          availabilityMap={availabilityMap}
          onSave={onUpsertPersona}
          onClose={() => {
            setPackModalDraft(null);
          }}
        />
      ) : null}
    </div>
  );
}
