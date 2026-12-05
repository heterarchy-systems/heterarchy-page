import { useMemo, useState, type ReactElement } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import type {
  DiscussionContextPreset,
  DiscussionExtraDebaterRole,
  DiscussionHarnessContextBudgets,
  DiscussionPersonaItem,
  DiscussionRound1Mode,
  ModeratorSystemPromptItem,
  SkillPackageItem,
  UpsertDiscussionPersonaRequest,
} from '../../api/types';
import type { AgentProfileView, WorkspaceSkillView } from '../types/uiModels';
import type { ModelAvailability, QuotaGroupSummary } from '../../config/modelAvailability';
import type { BenchmarkModelSpec } from '../../config/modelCatalog';
import {
  AlertIcon,
  FolderClosedIcon,
  PlusIcon,
  RefreshIcon,
} from '../icons/MonolineIcons';
import {
  computeDiscussionCallAndSkillSummary,
  type DiscussionCallAndSkillSummary,
} from './discussionBudgetEstimator';
import { DiscussionCouncilDebaterCard } from './DiscussionCouncilDebaterCard';
import { DiscussionCouncilModeratorCard } from './DiscussionCouncilModeratorCard';
import { DiscussionCouncilSetupHeader } from './DiscussionCouncilSetupHeader';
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
import {
  createDefaultSeatAssistantConfig,
  type DiscussionAssistantCount,
  type DiscussionAssistantsMap,
  type DiscussionDebaterRole,
} from './discussionAssistantConfig';
import {
  getActiveDebaterRoles,
  getActiveExtraDebaterRoles,
  pickNextOpenDebaterSeatId,
  resolveSeatModelFromMap,
  roleToSeatId,
  seatIdToRole,
  type DiscussionCoreSeatId,
  type DiscussionEffectsMap,
  type DiscussionModelsMap,
  type DiscussionSeatProfileIdsMap,
} from './discussionRoundtableSeats';
import type { DiscussionHarnessTemplate, DiscussionParticipantRole } from './runDiscussion';

const MAX_DEBATER_SEATS = 5;

const DEBATER_LABEL_KEYS: Readonly<Record<DiscussionDebaterRole, `discussionSetup.shared.participant${'A' | 'B' | 'C' | 'D' | 'E'}`>> = {
  a: 'discussionSetup.shared.participantA',
  b: 'discussionSetup.shared.participantB',
  c: 'discussionSetup.shared.participantC',
  d: 'discussionSetup.shared.participantD',
  e: 'discussionSetup.shared.participantE',
};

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
  readonly round1Mode?: DiscussionRound1Mode | undefined;
  readonly onSelectPreset: (presetId: string, defaultMaxRounds: number) => void;
  readonly onSelectMaxRounds: (rounds: number) => void;
  readonly onSelectRound1Mode?: ((mode: DiscussionRound1Mode) => void) | undefined;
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
  readonly seatCSkills?: readonly string[] | undefined;
  readonly seatDSkills?: readonly string[] | undefined;
  readonly seatESkills?: readonly string[] | undefined;
  readonly onChangeCoreSeatSkills: (role: DiscussionDebaterRole, skills: readonly string[]) => void;
  readonly commonSkillCount: number;
  readonly commonSkillIds?: readonly string[] | undefined;
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly skillPackages?: readonly SkillPackageItem[] | undefined;
  readonly personas: readonly DiscussionPersonaItem[];
  readonly moderatorPersonaId: string | null;
  readonly seatAPersonaId: string | null;
  readonly seatBPersonaId: string | null;
  readonly seatCPersonaId?: string | null | undefined;
  readonly seatDPersonaId?: string | null | undefined;
  readonly seatEPersonaId?: string | null | undefined;
  readonly onChangeCoreSeatPersona: (
    seatId: DiscussionCoreSeatId,
    personaId: string | null,
  ) => void;
  readonly onAddDebaterSeat?: (() => void) | undefined;
  readonly onRemoveDebaterSeat?: ((role: DiscussionExtraDebaterRole) => void) | undefined;
  readonly models: DiscussionModelsMap;
  readonly effects: DiscussionEffectsMap;
  readonly seatProfileIds?: DiscussionSeatProfileIdsMap | undefined;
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

function resolveHarnessContextBudgets(
  props: Pick<DiscussionCouncilSetupViewProps, 'contextBudgets' | 'harness'>,
): DiscussionHarnessContextBudgets | null {
  return props.contextBudgets ?? props.harness?.contextBudgets ?? null;
}

function resolveAssistantBudgetSlice(
  props: DiscussionCouncilSetupViewProps,
  role: DiscussionExtraDebaterRole,
  isActive: boolean,
): {
  readonly count?: DiscussionAssistantCount | undefined;
  readonly seatSkills?: readonly string[] | undefined;
  readonly assistantSkills?: readonly string[] | undefined;
} {
  if (!isActive) {
    return {};
  }
  const asst = props.assistants[role];
  const count = asst?.count ?? 0;
  return {
    count,
    seatSkills: resolveDebaterSkillsByRole(props, role),
    assistantSkills: count > 0 ? (asst?.attachedSkills ?? []) : [],
  };
}

function buildSetupBudgetSummary(
  props: DiscussionCouncilSetupViewProps,
): DiscussionCallAndSkillSummary {
  const activeExtras = getActiveExtraDebaterRoles(props.models);
  const cSlice = resolveAssistantBudgetSlice(props, 'c', activeExtras.includes('c'));
  const dSlice = resolveAssistantBudgetSlice(props, 'd', activeExtras.includes('d'));
  const eSlice = resolveAssistantBudgetSlice(props, 'e', activeExtras.includes('e'));
  return computeDiscussionCallAndSkillSummary({
    maxRounds: props.effectiveMaxRounds,
    activeDebaterCount: 2 + activeExtras.length,
    assistantCounts: {
      a: props.assistants.a.count,
      b: props.assistants.b.count,
      c: cSlice.count,
      d: dSlice.count,
      e: eSlice.count,
    },
    contextPreset: props.contextPreset ?? 'standard',
    contextBudgets: resolveHarnessContextBudgets(props),
    commonSkills: props.commonSkillIds,
    moderatorSkills: props.moderatorSkillIds,
    seatASkills: props.seatASkills,
    seatAAssistantSkills: props.assistants.a.count > 0 ? props.assistants.a.attachedSkills : [],
    seatBSkills: props.seatBSkills,
    seatBAssistantSkills: props.assistants.b.count > 0 ? props.assistants.b.attachedSkills : [],
    seatCSkills: cSlice.seatSkills,
    seatCAssistantSkills: cSlice.assistantSkills,
    seatDSkills: dSlice.seatSkills,
    seatDAssistantSkills: dSlice.assistantSkills,
    seatESkills: eSlice.seatSkills,
    seatEAssistantSkills: eSlice.assistantSkills,
  });
}

function formatPersonaTargetLabel(seatId: string | null, t: TFunction): string | null {
  const role = seatIdToRole(seatId);
  if (role === 'moderator') return t('discussionSetup.shared.moderator');
  if (role !== null) return t(DEBATER_LABEL_KEYS[role]);
  return seatId;
}

function resolveDebaterSkillsByRole(
  props: DiscussionCouncilSetupViewProps,
  role: DiscussionDebaterRole,
): readonly string[] {
  if (role === 'a') return props.seatASkills;
  if (role === 'b') return props.seatBSkills;
  if (role === 'c') return props.seatCSkills ?? [];
  if (role === 'd') return props.seatDSkills ?? [];
  return props.seatESkills ?? [];
}

function resolveDebaterPersonaByRole(
  props: DiscussionCouncilSetupViewProps,
  role: DiscussionDebaterRole,
): string | null {
  if (role === 'a') return props.seatAPersonaId;
  if (role === 'b') return props.seatBPersonaId;
  if (role === 'c') return props.seatCPersonaId ?? null;
  if (role === 'd') return props.seatDPersonaId ?? null;
  return props.seatEPersonaId ?? null;
}

function DebaterRosterCards({
  props,
  expandedSeatId,
  personaTargetSeatId,
  onToggleSeat,
  onFocusPersonaPicker,
  onRemoveExtraSeat,
}: {
  readonly props: DiscussionCouncilSetupViewProps;
  readonly expandedSeatId: string | null;
  readonly personaTargetSeatId: string | null;
  readonly onToggleSeat: (seatId: string) => void;
  readonly onFocusPersonaPicker: (seatId: string, nextRole: PersonaRoleFilter) => void;
  readonly onRemoveExtraSeat: (role: DiscussionExtraDebaterRole) => void;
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
    onAddDebaterSeat,
    onRemoveDebaterSeat,
  } = props;
  const { t } = useTranslation();
  const activeDebaters = getActiveDebaterRoles(models);
  const canAddSeat = activeDebaters.length < MAX_DEBATER_SEATS;
  const fallbackAssistant = useMemo(() => createDefaultSeatAssistantConfig(), []);

  return (
    <div data-testid="discussion-debater-grid" className="space-y-2.5">
      {activeDebaters.map((role) => {
        const seatId = roleToSeatId(role);
        const label = t(DEBATER_LABEL_KEYS[role]);
        const model = resolveSeatModelFromMap(models, role);
        const effect = effects[role] ?? model.defaultEffect;
        const isExtra = role === 'c' || role === 'd' || role === 'e';
        return (
          <DiscussionCouncilDebaterCard
            key={role}
            seatKey={role}
            participantId={seatId}
            pickerLabel={label}
            displayName={label}
            removable={isExtra && onRemoveDebaterSeat !== undefined}
            expanded={expandedSeatId === seatId}
            isPersonaTarget={personaTargetSeatId === seatId}
            enableWebSearch={enableWebSearch}
            onToggleExpanded={() => {
              onToggleSeat(seatId);
            }}
            onFocusPersonaPicker={() => {
              onFocusPersonaPicker(seatId, 'debater');
            }}
            onRemove={
              isExtra && onRemoveDebaterSeat !== undefined
                ? () => {
                    onRemoveExtraSeat(role);
                  }
                : undefined
            }
            model={model}
            selectedEffect={effect}
            selectedProfileId={seatProfileIds?.[role] ?? null}
            profiles={profiles}
            personaId={resolveDebaterPersonaByRole(props, role)}
            attachedSkills={resolveDebaterSkillsByRole(props, role)}
            availableSkills={availableSkills}
            skillPackages={skillPackages}
            allPersonas={personas}
            assistantConfig={assistants[role] ?? fallbackAssistant}
            availabilityMap={availabilityMap}
            onSelectProfile={
              onSelectSeatProfile !== undefined
                ? (profileId, nextModel, nextEffect) => {
                    onSelectSeatProfile(role, profileId, nextModel, nextEffect);
                  }
                : undefined
            }
            onChangeModel={(nextModel) => {
              onChangeSeatModel(role, nextModel);
            }}
            onChangeEffect={(nextEffect) => {
              onChangeSeatEffect(role, nextEffect);
            }}
            onChangePersona={(personaId) => {
              onChangeCoreSeatPersona(seatId, personaId);
            }}
            onChangeSkills={(skills) => {
              onChangeCoreSeatSkills(role, skills);
            }}
            onChangeAssistantCount={(count) => {
              onChangeSeatAssistantCount(role, count);
            }}
            onChangeAssistantModel={(nextModel) => {
              onChangeSeatAssistantModel(role, nextModel);
            }}
            onChangeAssistantEffect={(nextEffect) => {
              onChangeSeatAssistantEffect(role, nextEffect);
            }}
            onChangeAssistantSkills={(skills) => {
              onChangeSeatAssistantSkills(role, skills);
            }}
          />
        );
      })}

      {onAddDebaterSeat !== undefined ? (
        <button
          type="button"
          data-testid="discussion-add-debater-btn"
          disabled={!canAddSeat}
          onClick={onAddDebaterSeat}
          className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-dashed border-[var(--border)] bg-[var(--card)]/70 px-3 py-2 text-xs font-medium text-[var(--muted-foreground)] transition-colors hover:border-[var(--link)] hover:bg-[var(--card)] hover:text-[var(--foreground)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <PlusIcon className="size-3.5 shrink-0" />
          <span>{t('discussionSetup.setup.addDebater')}</span>
          {!canAddSeat ? (
            <span className="text-[11px] text-[var(--muted-foreground)]">
              · {t('discussionSetup.setup.maxDebatersHint')}
            </span>
          ) : null}
        </button>
      ) : null}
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
    seatCSkills = [],
    seatDSkills = [],
    seatESkills = [],
    commonSkillCount,
    availableSkills,
    skillPackages,
    personas,
    moderatorPersonaId,
    seatAPersonaId,
    seatBPersonaId,
    seatCPersonaId = null,
    seatDPersonaId = null,
    seatEPersonaId = null,
    onChangeCoreSeatPersona,
    onRemoveDebaterSeat,
    round1Mode = 'parallel',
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

  const activeDebaters = useMemo(() => getActiveDebaterRoles(models), [models]);
  const seatPersonaIdsMap = useMemo(
    () => ({
      a: seatAPersonaId,
      moderator: moderatorPersonaId,
      b: seatBPersonaId,
      c: seatCPersonaId,
      d: seatDPersonaId,
      e: seatEPersonaId,
    }),
    [moderatorPersonaId, seatAPersonaId, seatBPersonaId, seatCPersonaId, seatDPersonaId, seatEPersonaId],
  );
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
    for (const role of activeDebaters) {
      const assignedId = seatPersonaIdsMap[role];
      if (assignedId !== null) {
        ids.add(assignedId);
      }
    }
    return ids;
  }, [moderatorPersonaId, activeDebaters, seatPersonaIdsMap]);

  const totalDebaters = activeDebaters.length;
  const canAssignOpenDebater = pickNextOpenDebaterSeatId(activeDebaters, seatPersonaIdsMap) !== null;
  const hasWorkspace = activeWorkspacePath !== null && activeWorkspacePath.trim().length > 0;
  const totalSkillBindings =
    commonSkillCount +
    moderatorSkillIds.length +
    activeDebaters.reduce(
      (sum, role) =>
        sum +
        resolveDebaterSkillsByRole(props, role).length +
        (assistants[role]?.attachedSkills?.length ?? 0),
      0,
    );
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

  const handleRemoveExtraSeat = (role: DiscussionExtraDebaterRole): void => {
    const removedSeatId = roleToSeatId(role);
    if (personaTargetSeatId === removedSeatId) {
      setPersonaTargetSeatId(null);
    }
    if (expandedSeatId === removedSeatId) {
      setExpandedSeatId('seat-1');
    }
    onRemoveDebaterSeat?.(role);
  };

  const handleAssignPersonaFromBrowser = (persona: DiscussionPersonaItem): void => {
    if (persona.roleScope === 'moderator' || personaTargetSeatId === 'moderator') {
      onChangeCoreSeatPersona('moderator', persona.personaId);
      setPersonaTargetSeatId(null);
      return;
    }
    const targetRole = seatIdToRole(personaTargetSeatId);
    const activeTarget: DiscussionCoreSeatId | null =
      targetRole !== null && targetRole !== 'moderator' && activeDebaters.includes(targetRole)
        ? roleToSeatId(targetRole)
        : pickNextOpenDebaterSeatId(activeDebaters, seatPersonaIdsMap);
    if (activeTarget !== null) {
      onChangeCoreSeatPersona(activeTarget, persona.personaId);
      setExpandedSeatId(activeTarget);
      setPersonaTargetSeatId(null);
    }
  };

  return (
    <div className="space-y-5">
      <DiscussionCouncilSetupHeader
        activeWorkspaceName={props.activeWorkspaceName}
        harness={props.harness}
        selectedPresetId={props.selectedPresetId}
        effectiveMaxRounds={props.effectiveMaxRounds}
        enableWebSearch={props.enableWebSearch}
        webSearchBurstKey={props.webSearchBurstKey}
        enableUiMockups={props.enableUiMockups}
        contextPreset={props.contextPreset}
        round1Mode={props.round1Mode}
        models={props.models}
        hasWorkspace={hasWorkspace}
        budgetSummary={budgetSummary}
        resolvedContextBudgets={resolvedContextBudgets}
        hasKnownAvailability={props.hasKnownAvailability}
        quotaSummaries={props.quotaSummaries}
        quotaBusy={props.quotaBusy}
        hasBlockedSeats={props.hasBlockedSeats}
        onSelectPreset={props.onSelectPreset}
        onSelectMaxRounds={props.onSelectMaxRounds}
        onSelectRound1Mode={props.onSelectRound1Mode}
        onToggleWebSearch={props.onToggleWebSearch}
        onToggleUiMockups={props.onToggleUiMockups}
        onSelectContextPreset={props.onSelectContextPreset}
        onOpenPersonaSettings={props.onOpenPersonaSettings}
        onAutoReplaceBlockedSeats={props.onAutoReplaceBlockedSeats}
        onRefreshAvailability={props.onRefreshAvailability}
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
                        seatCPersonaId,
                        seatDPersonaId,
                        seatEPersonaId,
                        models,
                        effects,
                        seatProfileIds,
                        assistants,
                        moderatorSkillIds,
                        seatASkills,
                        seatBSkills,
                        seatCSkills,
                        seatDSkills,
                        seatESkills,
                        selectedModeratorPromptId,
                        effectiveMaxRounds: props.effectiveMaxRounds,
                        enableWebSearch: props.enableWebSearch,
                        round1Mode,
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
              onRemoveExtraSeat={handleRemoveExtraSeat}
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
