import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { FullAccessConfirmModal } from '../common/FullAccessConfirmModal';
import { ModelCatalogLoadingPlaceholder } from '../common/ModelCatalogLoadingPlaceholder';
import type {
  DagBlueprintDraftItem,
  DiscussionPlanHandoffResponse,
  SkillPackageItem,
} from '../../api/types';
import {
  EXECUTION_MODE_FAMILIES,
  executionModelExclusions,
  type ExecutionModelFamily,
  type ExecutionModelMode,
} from '../../config/executionModelMode';
import {
  collectUnavailableExecutionModelModes,
  collectUnavailableModelIds,
  type ModelAvailability,
} from '../../config/modelAvailability';
import {
  formatNativeEffectTitle,
  useModelCatalog,
  type BenchmarkModelSpec,
  type ModelCatalogSnapshot,
} from '../../config/modelCatalog';
import {
  resolveCoordinatorSelectionForExclusions,
} from '../../config/modelPromptSanitizer';
import { TW_BTN_PRIMARY } from '../../styles/twTokens';
import { MarkdownContent } from '../common/MarkdownContent';
import {
  AlertIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  AutoSparkIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ClaudeBadgeIcon,
  CloseIcon,
  CodexBadgeIcon,
  EditPencilIcon,
  FolderClosedIcon,
  GeminiBadgeIcon,
  GitBranchIcon,
  PlanCheckIcon,
  PlayIcon,
  RefreshIcon,
} from '../icons/MonolineIcons';
import type { AgentProfileView, ApprovalMode, WorkspaceSkillView } from '../types/uiModels';
import {
  HandoffAllowedModelsPanel,
  HandoffCoordinatorAndPoolBar,
  HandoffDagSlotsPanel,
} from './DiscussionHandoffExecutionControls';
import { computeProviderExclusionBatch } from './excludedModelBatch';
import { launchableTeamOptions, type OrganizationTeamOption } from './organizationTeamExecution';
import {
  DiscussionLivePlanningInspector,
  PlanningActionKindIcon,
  type DiscussionPlanningProgress,
  type DiscussionPlanningTrace,
} from './DiscussionLivePlanningInspector';
import type { ComposerSelection } from './FloatingComposer';
import {
  applySlotRoleUpdate,
  autoAssignAgentSlots,
  clampModelEffect,
  isModelExcluded,
  reconcileAgentSlots,
  resolveAllowedBenchmarkModel,
  resolveInitialCoordinatorLedDagSlots,
  type ComposerAgentSlotSpec,
  type ComposerSlotRole,
} from './orchestrationPromptBuilders';
import { PlanHistoryStrip, PlanRerunConfirmDialog } from './PlanExecutionHistoryUi';
import {
  resolvePlanRerunGuard,
  type PlanExecutionStatusIndex,
  type PlanRerunGuardState,
} from './planExecutionStatus';
import { unwrapPlanPromptText } from './synthesisMarkdownUtils';
import {
  isDagCoordinatorAutonomousSlots,
  resolveCoordinatorSlotAllowSubagents,
  toggleCoordinatorSlotSubagents,
  toggleSlotSubagentsByIndex,
} from './dagNodeSubagentSlots';

export type DiscussionHandoffStage = 'planning_review' | 'execution_setup';

export interface DiscussionPlannedExecutionPayload {
  readonly sessionId: string;
  readonly planId?: string | undefined;
  readonly executionMode: 'dag';
  readonly modelMode: ExecutionModelMode;
  readonly agentCount: number;
  readonly worktreeIsolated: boolean;
  readonly excludedModelIds: readonly string[];
  readonly agentSlots: readonly ComposerAgentSlotSpec[];
  readonly equippedSkillIds: readonly string[];
  readonly selection: ComposerSelection;
  readonly approvalMode?: ApprovalMode | undefined;
  readonly promptText: string;
  readonly planTitle?: string | undefined;
  /** The chosen native organization team; absent when the run is staffed automatically. */
  readonly team?: { readonly organizationId: string; readonly teamId: string } | undefined;
  readonly replaceExistingExecution?: boolean | undefined;
  readonly replaceRunIds?: readonly string[] | undefined;
  readonly replaceThreadIds?: readonly string[] | undefined;
}

export interface DiscussionHandoffDefaults {
  readonly dagModelMode: ExecutionModelMode;
  readonly dagAgentCount: number;
  readonly worktreeIsolated: boolean;
  readonly dagExcludedModelIds: readonly string[];
  readonly dagAgentSlots: readonly ComposerAgentSlotSpec[];
  readonly approvalMode: ApprovalMode;
  readonly selectedProfileId: string | null;
}

export interface DiscussionHandoffLocalSnapshot {
  readonly draftKey: string;
  readonly editedPrompt: string;
  readonly additionalInstructions: string;
  readonly executionMode: 'dag';
  readonly dagModelMode: ExecutionModelMode;
  readonly dagAgentCount: number;
  readonly worktreeIsolated: boolean;
  readonly approvalMode: ApprovalMode;
  readonly dagExcludedModelIds: readonly string[];
  readonly dagAgentSlots: readonly ComposerAgentSlotSpec[];
  readonly equippedSkillIds: readonly string[];
  readonly selection: ComposerSelection;
  readonly traceExpanded: boolean;
  readonly slotsExpanded: boolean;
  readonly teamId?: string | null | undefined;
  readonly planViewMode?: 'preview' | 'edit' | undefined;
}

export interface DiscussionPlanLaunchRecord {
  readonly runId: string;
  readonly executionMode: string;
  readonly title: string;
  readonly launchedAtMs: number;
}

export interface DiscussionPlanHistoryEntry {
  readonly planId: string;
  readonly planTitle: string;
  readonly planPrompt: string;
  readonly recommendedMode: 'dag';
  readonly moderatorModel: string;
  readonly generatedAtMs: number;
  readonly launches?: readonly DiscussionPlanLaunchRecord[] | undefined;
}

export interface DiscussionHandoffPanelProps {
  readonly sessionId: string;
  readonly planDraft: DiscussionPlanHandoffResponse;
  readonly stage: DiscussionHandoffStage;
  readonly regenerating: boolean;
  readonly errorMessage: string | null;
  readonly activeWorkspaceName: string | null;
  readonly attachedSkillIds: readonly string[];
  readonly skills: readonly WorkspaceSkillView[];
  readonly skillPackages: readonly SkillPackageItem[];
  readonly profiles: readonly AgentProfileView[];
  readonly modelAvailability?: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly mutationsLocked?: boolean | undefined;
  readonly defaults: DiscussionHandoffDefaults;
  readonly organizationTeams?: readonly OrganizationTeamOption[] | undefined;
  readonly planningProgress?: DiscussionPlanningProgress | null | undefined;
  readonly planningTrace?: DiscussionPlanningTrace | null | undefined;
  readonly persistedState?: DiscussionHandoffLocalSnapshot | null | undefined;
  readonly onPersistedStateChange?: ((snapshot: DiscussionHandoffLocalSnapshot) => void) | undefined;
  readonly activePlanId?: string | null | undefined;
  readonly planHistory?: readonly DiscussionPlanHistoryEntry[] | undefined;
  readonly executionStatusIndex?: PlanExecutionStatusIndex | undefined;
  readonly onSelectHistoryPlan?: ((planId: string) => void) | undefined;
  readonly onCancelPlanning?: (() => void) | undefined;
  readonly onChangeStage: (stage: DiscussionHandoffStage) => void;
  readonly onRegeneratePlan: (additionalInstructions?: string) => Promise<void>;
  readonly onPreviewCitedPath?: ((relativePath: string) => void) | undefined;
  readonly onLaunchPlannedExecution: (payload: DiscussionPlannedExecutionPayload) => Promise<void>;
  readonly onOpenBlueprintInStudio?: ((draft: DagBlueprintDraftItem) => void) | undefined;
  readonly onDismiss: () => void;
}

function buildDefaultHandoffSelection(catalog: ModelCatalogSnapshot): ComposerSelection {
  return {
    modelId: catalog.defaultModel.id,
    provider: catalog.defaultModel.provider,
    effect: catalog.defaultModel.defaultEffect,
    fastMode: false,
  };
}

/**
 * Native teams the handoff may staff, and the chosen one. A remembered choice that is no longer offered
 * (another organization selected, team retired or emptied) resolves to no team.
 */
function resolveHandoffTeams(
  teams: readonly OrganizationTeamOption[],
  selectedTeamId: string | null,
): {
  readonly launchable: readonly OrganizationTeamOption[];
  readonly selected: OrganizationTeamOption | null;
  readonly target: NonNullable<DiscussionPlannedExecutionPayload['team']> | null;
} {
  const launchable = launchableTeamOptions(teams);
  const selected = launchable.find((team) => team.teamId === selectedTeamId) ?? null;
  const target = selected === null ? null : { organizationId: selected.organizationId, teamId: selected.teamId };
  return { launchable, selected, target };
}

function HandoffTeamStaffingSelect({
  teams,
  selectedTeam,
  disabled,
  onChange,
}: {
  readonly teams: readonly OrganizationTeamOption[];
  readonly selectedTeam: OrganizationTeamOption | null;
  readonly disabled: boolean;
  readonly onChange: (nextTeamId: string | null) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <label
      data-testid="handoff-team-staffing-control"
      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--card-border)] bg-[var(--sidebar)] px-2.5 py-0.5 text-[11px]"
    >
      <span className="font-medium text-[var(--muted-foreground)]">
        {t('discussionOutcome.handoffExec.teamStaffingLabel')}
      </span>
      <select
        data-testid="handoff-team-staffing-select"
        aria-label={t('discussionOutcome.handoffExec.teamStaffingAria')}
        value={selectedTeam?.teamId ?? ''}
        disabled={disabled}
        onChange={(event) => {
          const next = event.target.value.trim();
          onChange(next.length > 0 ? next : null);
        }}
        className="bg-transparent font-medium text-[var(--foreground)] focus:outline-none disabled:opacity-50"
      >
        <option value="">{t('discussionOutcome.handoffExec.teamStaffingAuto')}</option>
        {teams.map((team) => (
          <option key={team.teamId} value={team.teamId}>
            {t('composer.teamStaffingMembers', { name: team.name, count: team.activeMemberCount })}
          </option>
        ))}
      </select>
    </label>
  );
}

const COMPACT_AGENT_COUNTS = [2, 3, 4, 5, 6, 7, 8] as const;

const MODEL_MODE_PILLS = [
  { value: 'mixed', labelKey: 'discussionOutcome.handoff.modelModeMixed' },
  { value: 'gpt', labelKey: 'discussionOutcome.handoff.modelModeGpt' },
  { value: 'gemini', labelKey: 'discussionOutcome.handoff.modelModeGemini' },
  { value: 'claude', labelKey: 'discussionOutcome.handoff.modelModeClaude' },
] as const satisfies readonly { readonly value: ExecutionModelMode; readonly labelKey: string }[];

const FAMILY_ICON_MAP: Readonly<Record<ExecutionModelFamily, typeof CodexBadgeIcon>> = {
  gpt: CodexBadgeIcon,
  gemini: GeminiBadgeIcon,
  claude: ClaudeBadgeIcon,
};

function HandoffPanelBody({
  sessionId,
  planDraft,
  stage,
  regenerating,
  errorMessage,
  activeWorkspaceName,
  attachedSkillIds,
  modelAvailability,
  mutationsLocked = false,
  defaults,
  organizationTeams = [],
  planningProgress = null,
  planningTrace = null,
  persistedState = null,
  onPersistedStateChange,
  activePlanId = null,
  planHistory,
  executionStatusIndex,
  onSelectHistoryPlan,
  onCancelPlanning,
  onChangeStage,
  onRegeneratePlan,
  onPreviewCitedPath,
  onLaunchPlannedExecution,
  onOpenBlueprintInStudio,
  onDismiss,
}: DiscussionHandoffPanelProps): ReactElement {
  const { t } = useTranslation();
  const modelCatalog = useModelCatalog();
  const reduceMotion = useReducedMotion() === true;
  const draftKey = `${sessionId}:${activePlanId ?? planDraft.planId ?? ''}:${String(planDraft.generatedAtMs)}`;
  const saved =
    persistedState !== null && persistedState.draftKey === draftKey ? persistedState : null;

  const unwrappedDraft = useMemo(
    () => unwrapPlanPromptText(planDraft.planPrompt),
    [planDraft.planPrompt],
  );
  const resolvedPlanTitle = unwrappedDraft.planTitle ?? planDraft.planTitle;
  const resolvedCitedPaths =
    planDraft.citedPaths.length > 0
      ? planDraft.citedPaths
      : (unwrappedDraft.citedPaths ?? []);

  const [editedPrompt, setEditedPrompt] = useState(() =>
    unwrapPlanPromptText(saved?.editedPrompt ?? unwrappedDraft.planPrompt).planPrompt,
  );
  const [planViewMode, setPlanViewMode] = useState<'preview' | 'edit'>(
    () => saved?.planViewMode ?? 'preview',
  );
  const [execPromptViewMode, setExecPromptViewMode] = useState<'preview' | 'edit'>('preview');
  const [additionalInstructions, setAdditionalInstructions] = useState(
    () => saved?.additionalInstructions ?? '',
  );
  const executionMode = 'dag' as const;
  const [dagModelMode, setDagModelMode] = useState<ExecutionModelMode>(
    () => saved?.dagModelMode ?? defaults.dagModelMode,
  );
  const [dagAgentCount, setDagAgentCount] = useState<number>(
    () => saved?.dagAgentCount ?? defaults.dagAgentCount,
  );
  const [worktreeIsolated, setWorktreeIsolated] = useState<boolean>(
    () => saved?.worktreeIsolated ?? defaults.worktreeIsolated,
  );
  const [approvalMode, setApprovalMode] = useState<ApprovalMode>(
    () => saved?.approvalMode ?? defaults.approvalMode,
  );
  const [pendingFullAccessConfirm, setPendingFullAccessConfirm] = useState(false);
  const prevDefaultApprovalRef = useRef<ApprovalMode>(defaults.approvalMode);
  useEffect(() => {
    if (defaults.approvalMode !== prevDefaultApprovalRef.current) {
      prevDefaultApprovalRef.current = defaults.approvalMode;
      setApprovalMode(defaults.approvalMode);
    }
  }, [defaults.approvalMode]);
  const [dagExcludedModelIds, setDagExcludedModelIds] = useState<readonly string[]>(
    () => saved?.dagExcludedModelIds ?? defaults.dagExcludedModelIds,
  );
  const [dagAgentSlots, setDagAgentSlots] = useState<readonly ComposerAgentSlotSpec[]>(() =>
    resolveInitialCoordinatorLedDagSlots({
      savedSlots: saved?.dagAgentSlots, defaultSlots: defaults.dagAgentSlots,
      count: defaults.dagAgentCount, excludedModelIds: defaults.dagExcludedModelIds,
      catalog: modelCatalog,
    }),
  );
  const [equippedSkillIds, setEquippedSkillIds] = useState<readonly string[]>(
    () => saved?.equippedSkillIds ?? attachedSkillIds,
  );
  const [citedPathsOpen, setCitedPathsOpen] = useState<boolean>(false);
  const [traceCitedPathsOpen, setTraceCitedPathsOpen] = useState<boolean>(false);
  const [selection, setSelection] = useState<ComposerSelection>(() => {
    if (saved?.selection !== undefined) {
      return saved.selection;
    }
    const seedSlot = defaults.dagAgentSlots[0];
    if (seedSlot !== undefined) {
      return {
        modelId: seedSlot.modelId,
        provider: seedSlot.provider,
        effect: seedSlot.effect,
        fastMode: false,
      };
    }
    return buildDefaultHandoffSelection(modelCatalog);
  });
  const [launching, setLaunching] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [traceExpanded, setTraceExpanded] = useState(() => saved?.traceExpanded ?? false);
  const [slotsExpanded, setSlotsExpanded] = useState(() => saved?.slotsExpanded ?? false);
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(
    () => saved?.teamId ?? null,
  );
  const handoffTeams = resolveHandoffTeams(organizationTeams, selectedTeamId);
  const [modelPoolExpanded, setModelPoolExpanded] = useState(false);
  const [pendingRerunGuard, setPendingRerunGuard] = useState<PlanRerunGuardState | null>(null);

  const emitSnapshot = (
    patch: Partial<Omit<DiscussionHandoffLocalSnapshot, 'draftKey'>>,
  ): void => {
    onPersistedStateChange?.({
      draftKey,
      editedPrompt: patch.editedPrompt ?? editedPrompt,
      additionalInstructions: patch.additionalInstructions ?? additionalInstructions,
      executionMode: 'dag',
      dagModelMode: patch.dagModelMode ?? dagModelMode,
      dagAgentCount: patch.dagAgentCount ?? dagAgentCount,
      worktreeIsolated: patch.worktreeIsolated ?? worktreeIsolated,
      approvalMode: patch.approvalMode ?? approvalMode,
      dagExcludedModelIds: patch.dagExcludedModelIds ?? dagExcludedModelIds,
      dagAgentSlots: patch.dagAgentSlots ?? dagAgentSlots,
      equippedSkillIds: patch.equippedSkillIds ?? equippedSkillIds,
      selection: patch.selection ?? selection,
      traceExpanded: patch.traceExpanded ?? traceExpanded,
      slotsExpanded: patch.slotsExpanded ?? slotsExpanded,
      teamId: patch.teamId !== undefined ? patch.teamId : selectedTeamId,
      planViewMode: patch.planViewMode ?? planViewMode,
    });
  };

  const activeModelMode = dagModelMode;
  const activeManualExclusions = dagExcludedModelIds;
  const activeAgentCount = dagAgentCount;
  const rawActiveSlots = dagAgentSlots;

  const unavailableExclusions = useMemo(
    () => collectUnavailableModelIds(modelCatalog.models, modelAvailability),
    [modelCatalog.models, modelAvailability],
  );
  const unavailableModes = useMemo(
    () => collectUnavailableExecutionModelModes(modelCatalog.models, modelAvailability),
    [modelCatalog.models, modelAvailability],
  );
  const lockedExclusions = useMemo(
    () => Array.from(new Set([...executionModelExclusions(activeModelMode, []), ...unavailableExclusions])),
    [activeModelMode, unavailableExclusions],
  );
  const effectiveExcludedModelIds = useMemo(
    () => Array.from(new Set([...activeManualExclusions, ...lockedExclusions])),
    [activeManualExclusions, lockedExclusions],
  );

  const activeModel = resolveAllowedBenchmarkModel(
    selection.modelId,
    effectiveExcludedModelIds,
    modelCatalog,
  );
  const activeEffect = clampModelEffect(activeModel, selection.effect);
  const allowedBenchmarkModels = useMemo(
    () => modelCatalog.models.filter((m) => !isModelExcluded(m.id, effectiveExcludedModelIds)),
    [modelCatalog.models, effectiveExcludedModelIds],
  );
  const unlockedPoolCount = useMemo(
    () => modelCatalog.models.filter((m) => !isModelExcluded(m.id, lockedExclusions)).length,
    [modelCatalog.models, lockedExclusions],
  );

  const reconciledSlots = useMemo(
    () =>
      reconcileAgentSlots(
        rawActiveSlots,
        activeAgentCount,
        activeModel.id,
        activeEffect,
        effectiveExcludedModelIds,
        modelCatalog,
      ),
    [rawActiveSlots, activeAgentCount, activeModel.id, activeEffect, effectiveExcludedModelIds, modelCatalog],
  );

  const allSlotsAuto = isDagCoordinatorAutonomousSlots(reconciledSlots);

  const commitModeSlots = (
    _mode: 'dag',
    nextSlots: readonly ComposerAgentSlotSpec[],
  ): void => {
    setDagAgentSlots(nextSlots);
    emitSnapshot({ dagAgentSlots: nextSlots });
  };

  const handleSelectModelMode = (nextModelMode: ExecutionModelMode): void => {
    const nextLocked = Array.from(
      new Set([...executionModelExclusions(nextModelMode, []), ...unavailableExclusions]),
    );
    const nextEffectiveExclusions = Array.from(new Set([...activeManualExclusions, ...nextLocked]));
    const resolvedCoord = resolveCoordinatorSelectionForExclusions(
      selection.modelId,
      selection.effect,
      nextEffectiveExclusions,
    );
    const nextModel = resolvedCoord.model;
    const nextEffect = resolvedCoord.effect;
    const nextSelection: ComposerSelection = {
      ...selection,
      modelId: nextModel.id,
      provider: nextModel.provider,
      effect: nextEffect,
    };
    const nextSlots = reconcileAgentSlots(
      rawActiveSlots,
      activeAgentCount,
      nextModel.id,
      nextEffect,
      nextEffectiveExclusions,
    );
    setSelection(nextSelection);
    setDagModelMode(nextModelMode);
    setDagAgentSlots(nextSlots);
    emitSnapshot({
      dagModelMode: nextModelMode,
      dagAgentSlots: nextSlots,
      selection: nextSelection,
    });
  };

  const handleSelectAgentCount = (count: number): void => {
    const nextSlots = reconcileAgentSlots(
      reconciledSlots,
      count,
      activeModel.id,
      activeEffect,
      effectiveExcludedModelIds,
    );
    setDagAgentCount(count);
    setDagAgentSlots(nextSlots);
    emitSnapshot({ dagAgentCount: count, dagAgentSlots: nextSlots });
  };

  const handleCycleApproval = (): void => {
    if (approvalMode === 'ask_for_approval') {
      setPendingFullAccessConfirm(true);
      return;
    }
    const next: ApprovalMode =
      approvalMode === 'approve_for_me' ? 'ask_for_approval' : 'approve_for_me';
    setApprovalMode(next);
    emitSnapshot({ approvalMode: next });
  };

  const handleToggleExcludedModel = (targetModelId: string): void => {
    if (isModelExcluded(targetModelId, lockedExclusions)) {
      return;
    }
    const currentlyExcluded = isModelExcluded(targetModelId, effectiveExcludedModelIds);
    let nextManual: readonly string[];
    if (currentlyExcluded) {
      nextManual = activeManualExclusions.filter(
        (item) => item.trim().toLowerCase() !== targetModelId.trim().toLowerCase(),
      );
    } else {
      const candidate = [...activeManualExclusions, targetModelId];
      const remaining = modelCatalog.models.filter(
        (m) => !isModelExcluded(m.id, [...candidate, ...lockedExclusions]),
      );
      if (remaining.length === 0) {
        return;
      }
      nextManual = candidate;
    }
    const nextEffective = [...nextManual, ...lockedExclusions];
    const resolvedCoord = resolveCoordinatorSelectionForExclusions(
      selection.modelId,
      selection.effect,
      nextEffective,
    );
    const nextModel = resolvedCoord.model;
    const nextEffect = resolvedCoord.effect;
    const nextSelection: ComposerSelection = {
      ...selection,
      modelId: nextModel.id,
      provider: nextModel.provider,
      effect: nextEffect,
    };
    const nextSlots = reconcileAgentSlots(
      reconciledSlots,
      activeAgentCount,
      nextModel.id,
      nextEffect,
      nextEffective,
    );
    setSelection(nextSelection);
    setDagExcludedModelIds(nextManual);
    setDagAgentSlots(nextSlots);
    emitSnapshot({
      dagExcludedModelIds: nextManual,
      dagAgentSlots: nextSlots,
      selection: nextSelection,
    });
  };

  const handleToggleProviderModels = (modelIds: readonly string[], include: boolean): void => {
    const idSet = new Set(modelIds.map((id) => id.trim().toLowerCase()));
    const targetModels = modelCatalog.models.filter((m) => idSet.has(m.id.trim().toLowerCase()));
    const batch = computeProviderExclusionBatch({
      allModels: modelCatalog.models,
      currentManualExclusions: activeManualExclusions,
      lockedExcludedModelIds: lockedExclusions,
      providerModels: targetModels,
      nextExclude: !include,
    });
    if (!batch.changed || batch.blockedByMinOne) {
      return;
    }
    const nextManual = batch.nextManualExclusions;
    const nextEffective = Array.from(new Set([...nextManual, ...lockedExclusions]));
    const resolvedCoord = resolveCoordinatorSelectionForExclusions(
      selection.modelId,
      selection.effect,
      nextEffective,
    );
    const nextSelection: ComposerSelection = {
      ...selection,
      modelId: resolvedCoord.model.id,
      provider: resolvedCoord.model.provider,
      effect: resolvedCoord.effect,
    };
    const nextSlots = reconcileAgentSlots(
      reconciledSlots,
      activeAgentCount,
      resolvedCoord.model.id,
      resolvedCoord.effect,
      nextEffective,
    );
    setSelection(nextSelection);
    setDagExcludedModelIds(nextManual);
    setDagAgentSlots(nextSlots);
    emitSnapshot({
      dagExcludedModelIds: nextManual,
      dagAgentSlots: nextSlots,
      selection: nextSelection,
    });
  };

  const handleAllowAllModels = (): void => {
    const nextModel = resolveAllowedBenchmarkModel(selection.modelId, lockedExclusions);
    const nextEffect = clampModelEffect(nextModel, selection.effect);
    const nextSelection: ComposerSelection = {
      ...selection,
      modelId: nextModel.id,
      provider: nextModel.provider,
      effect: nextEffect,
    };
    const nextSlots = reconcileAgentSlots(
      reconciledSlots,
      activeAgentCount,
      nextModel.id,
      nextEffect,
      lockedExclusions,
    );
    setSelection(nextSelection);
    setDagExcludedModelIds([]);
    setDagAgentSlots(nextSlots);
    emitSnapshot({
      dagExcludedModelIds: [],
      dagAgentSlots: nextSlots,
      selection: nextSelection,
    });
  };

  const handleToggleAutoAssignAllSlots = (): void => {
    if (allSlotsAuto) {
      commitModeSlots(
        executionMode,
        reconciledSlots.map((slot): ComposerAgentSlotSpec => ({
          ...slot,
          selectionMode: 'manual',
          selectionReason: undefined,
        })),
      );
      return;
    }
    const assigned = autoAssignAgentSlots(reconciledSlots, effectiveExcludedModelIds);
    const assignedCoordinator = assigned.find((s) => s.role === 'COORDINATOR') ?? assigned[0];
    if (assignedCoordinator !== undefined) {
      const nextSelection: ComposerSelection = {
        ...selection,
        modelId: assignedCoordinator.modelId,
        provider: assignedCoordinator.provider,
        effect: assignedCoordinator.effect,
      };
      setSelection(nextSelection);
      setDagAgentSlots(assigned);
      emitSnapshot({ dagAgentSlots: assigned, selection: nextSelection });
      return;
    }
    commitModeSlots(executionMode, assigned);
  };

  const handleToggleSlotAutoMode = (slotIndex: number): void => {
    const toggled = reconciledSlots.map((slot): ComposerAgentSlotSpec => {
      if (slot.slotIndex !== slotIndex) {
        return slot;
      }
      if (slot.selectionMode === 'auto') {
        return {
          ...slot,
          selectionMode: 'manual',
          selectionReason: undefined,
        };
      }
      return {
        ...slot,
        selectionMode: 'auto',
      };
    });
    commitModeSlots(
      executionMode,
      reconcileAgentSlots(
        toggled,
        activeAgentCount,
        activeModel.id,
        activeEffect,
        effectiveExcludedModelIds,
      ),
    );
  };

  const handleUpdateSlotRole = (slotIndex: number, nextRole: ComposerSlotRole): void => {
    const updated = applySlotRoleUpdate(reconciledSlots, slotIndex, nextRole);
    commitModeSlots(
      executionMode,
      reconcileAgentSlots(
        updated,
        activeAgentCount,
        activeModel.id,
        activeEffect,
        effectiveExcludedModelIds,
      ),
    );
  };

  const handleUpdateSlotModel = (slotIndex: number, nextModelId: string): void => {
    const allowedModel = resolveAllowedBenchmarkModel(nextModelId, effectiveExcludedModelIds);
    const nextSlots = reconciledSlots.map((slot): ComposerAgentSlotSpec => {
      if (slot.slotIndex !== slotIndex) {
        return slot;
      }
      return {
        ...slot,
        provider: allowedModel.provider,
        modelId: allowedModel.id,
        effect: clampModelEffect(allowedModel, slot.effect),
        selectionMode: 'manual',
        selectionReason: undefined,
      };
    });
    const updatedCoordinator = nextSlots.find(
      (slot) => slot.slotIndex === slotIndex && slot.role === 'COORDINATOR',
    );
    if (updatedCoordinator !== undefined) {
      const nextSelection: ComposerSelection = {
        ...selection,
        modelId: updatedCoordinator.modelId,
        provider: updatedCoordinator.provider,
        effect: updatedCoordinator.effect,
      };
      setSelection(nextSelection);
      setDagAgentSlots(nextSlots);
      emitSnapshot({ dagAgentSlots: nextSlots, selection: nextSelection });
      return;
    }
    commitModeSlots(executionMode, nextSlots);
  };

  const handleUpdateSlotEffect = (slotIndex: number, nextEffect: string): void => {
    const nextSlots = reconciledSlots.map((slot): ComposerAgentSlotSpec => {
      if (slot.slotIndex !== slotIndex) {
        return slot;
      }
      const slotModel = resolveAllowedBenchmarkModel(slot.modelId, effectiveExcludedModelIds);
      return {
        ...slot,
        effect: clampModelEffect(slotModel, nextEffect),
        selectionMode: 'manual',
        selectionReason: undefined,
      };
    });
    const updatedCoordinator = nextSlots.find(
      (slot) => slot.slotIndex === slotIndex && slot.role === 'COORDINATOR',
    );
    if (updatedCoordinator !== undefined) {
      const nextSelection: ComposerSelection = {
        ...selection,
        modelId: updatedCoordinator.modelId,
        provider: updatedCoordinator.provider,
        effect: updatedCoordinator.effect,
      };
      setSelection(nextSelection);
      setDagAgentSlots(nextSlots);
      emitSnapshot({ dagAgentSlots: nextSlots, selection: nextSelection });
      return;
    }
    commitModeSlots(executionMode, nextSlots);
  };

  const handleToggleSlotSubagents = (slotIndex: number): void => {
    commitModeSlots(executionMode, toggleSlotSubagentsByIndex(reconciledSlots, slotIndex));
  };

  const handleToggleCoordinatorSubagents = (): void => {
    commitModeSlots(executionMode, toggleCoordinatorSlotSubagents(reconciledSlots));
  };

  const dagCoordinatorSlot =
    reconciledSlots.find((s) => s.role === 'COORDINATOR') ?? reconciledSlots[0];
  const dagCoordinatorModel = resolveAllowedBenchmarkModel(
    dagCoordinatorSlot?.modelId ?? activeModel.id,
    effectiveExcludedModelIds,
  );
  const dagCoordinatorEffect = clampModelEffect(
    dagCoordinatorModel,
    dagCoordinatorSlot?.effect ?? dagCoordinatorModel.defaultEffect,
  );

  const handleSelectCoordinatorModel = (model: BenchmarkModelSpec): void => {
    const clampedEffect = clampModelEffect(model, dagCoordinatorEffect);
    const nextSelection: ComposerSelection = {
      ...selection,
      modelId: model.id,
      provider: model.provider,
      effect: clampedEffect,
    };
    setSelection(nextSelection);
    const targetIndex = dagCoordinatorSlot?.slotIndex ?? 1;
    const nextSlots = reconciledSlots.map((slot): ComposerAgentSlotSpec =>
      slot.slotIndex === targetIndex
        ? {
            ...slot,
            provider: model.provider,
            modelId: model.id,
            effect: clampedEffect,
            selectionMode: 'manual',
            selectionReason: undefined,
          }
        : slot,
    );
    setDagAgentSlots(nextSlots);
    emitSnapshot({ dagAgentSlots: nextSlots, selection: nextSelection });
  };

  const handleSelectCoordinatorEffect = (nextEffect: string): void => {
    const clampedEffect = clampModelEffect(dagCoordinatorModel, nextEffect);
    const nextSelection: ComposerSelection = {
      ...selection,
      modelId: dagCoordinatorModel.id,
      provider: dagCoordinatorModel.provider,
      effect: clampedEffect,
    };
    setSelection(nextSelection);
    const targetIndex = dagCoordinatorSlot?.slotIndex ?? 1;
    const nextSlots = reconciledSlots.map((slot): ComposerAgentSlotSpec =>
      slot.slotIndex === targetIndex
        ? {
            ...slot,
            effect: clampedEffect,
            selectionMode: 'manual',
            selectionReason: undefined,
          }
        : slot,
    );
    setDagAgentSlots(nextSlots);
    emitSnapshot({ dagAgentSlots: nextSlots, selection: nextSelection });
  };

  const executePlannedLaunch = async (guard: PlanRerunGuardState | null): Promise<void> => {
    const trimmedPrompt = editedPrompt.trim();
    if (
      trimmedPrompt.length === 0 ||
      launching ||
      mutationsLocked ||
      allowedBenchmarkModels.length === 0
    ) {
      return;
    }
    setPendingRerunGuard(null);
    setLaunching(true);
    setLaunchError(null);
    const resolvedPlanId = activePlanId ?? planDraft.planId ?? undefined;
    const effectiveLaunchSelection: ComposerSelection = {
      ...selection,
      modelId: dagCoordinatorModel.id,
      provider: dagCoordinatorModel.provider,
      effect: dagCoordinatorEffect,
    };
    try {
      await onLaunchPlannedExecution({
        sessionId,
        ...(resolvedPlanId !== undefined ? { planId: resolvedPlanId } : {}),
        executionMode,
        modelMode: activeModelMode,
        agentCount: activeAgentCount,
        worktreeIsolated,
        excludedModelIds: Array.from(new Set([...activeManualExclusions, ...unavailableExclusions])),
        agentSlots: reconciledSlots,
        equippedSkillIds,
        selection: effectiveLaunchSelection,
        approvalMode,
        promptText: trimmedPrompt,
        planTitle: resolvedPlanTitle,
        ...(handoffTeams.target !== null ? { team: handoffTeams.target } : {}),
        ...(guard !== null
          ? {
              replaceExistingExecution: true,
              replaceRunIds: guard.runIds,
              replaceThreadIds: guard.threadIds,
            }
          : {}),
      });
    } catch (error: unknown) {
      setLaunchError(
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : t('discussionOutcome.handoff.launchFailed'),
      );
    } finally {
      setLaunching(false);
    }
  };

  const handleSubmitExecution = async (): Promise<void> => {
    if (
      editedPrompt.trim().length === 0 ||
      launching ||
      mutationsLocked ||
      allowedBenchmarkModels.length === 0
    ) {
      return;
    }
    const resolvedPlanId = activePlanId ?? planDraft.planId ?? null;
    const targetPlan =
      planHistory?.find((item) =>
        resolvedPlanId !== null
          ? item.planId === resolvedPlanId
          : item.generatedAtMs === planDraft.generatedAtMs &&
            item.planTitle === planDraft.planTitle,
      ) ?? null;
    const rerunGuard = resolvePlanRerunGuard({
      sessionId,
      targetPlan,
      requestedMode: executionMode,
      index: executionStatusIndex,
    });
    if (rerunGuard !== null) {
      setPendingRerunGuard(rerunGuard);
      return;
    }
    await executePlannedLaunch(null);
  };

  const combinedError = launchError ?? errorMessage;
  const traceDurationSeconds =
    planningTrace !== null ? (Math.max(0, planningTrace.durationMs) / 1000).toFixed(1) : '0.0';
  const regenProgress: DiscussionPlanningProgress = planningProgress ?? {
    startedAtMs: planDraft.generatedAtMs,
    elapsedMs: 0,
    moderatorModelId: planDraft.moderatorModel,
    moderatorModelName: planDraft.moderatorModel,
    effect: 'high',
    turnCount: 0,
    citedPaths: resolvedCitedPaths,
    promptChars: 0,
    liveEvents: [],
    latestActionKind: 'thinking',
    latestActionLabel: t('discussionOutcome.handoff.regenPreparing'),
    latestDetail: null,
    latestReasoning: null,
    latestDraftPreview: null,
  };

  const canLaunch =
    modelCatalog.loaded &&
    !launching &&
    !mutationsLocked &&
    editedPrompt.trim().length > 0 &&
    allowedBenchmarkModels.length > 0;

  return (
    <section
      aria-label={t('discussionOutcome.handoff.aria')}
      data-testid="discussion-handoff-panel"
      data-stage={stage}
      className="w-full space-y-4 border-t border-[var(--border)]/60 pt-5"
    >
      <div className="mx-auto w-full space-y-4 px-1 @xl:w-[92%]">
        {/* Slim Frameless Header */}
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <PlanCheckIcon className="size-4 shrink-0 text-[var(--foreground)]" />
              <h3 className="text-sm font-bold tracking-tight text-[var(--foreground)]">
                {t(stage === 'planning_review' ? 'discussionOutcome.handoff.reviewTitle' : 'discussionOutcome.handoff.setupTitle')}
              </h3>
              <span className="rounded-full bg-[var(--secondary)] px-2 py-0.5 text-[11px] font-medium text-[var(--foreground)]">
                {t('discussionOutcome.handoff.recommendedDag')}
              </span>
              <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
                {planDraft.moderatorModel}
              </span>
            </div>
            <p className="text-xs text-[var(--muted-foreground)]">{resolvedPlanTitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {planningTrace !== null ? (
              <button
                type="button"
                data-testid="toggle-planning-trace-btn"
                aria-expanded={traceExpanded}
                onClick={() => {
                  const next = !traceExpanded;
                  setTraceExpanded(next);
                  emitSnapshot({ traceExpanded: next });
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
              >
                <ChevronRightIcon
                  className={`size-3 shrink-0 transition-transform duration-150 ${
                    traceExpanded ? 'rotate-90' : ''
                  }`}
                />
                <AutoSparkIcon className="size-3 shrink-0 text-[var(--debate-lavender-accent)]" />
                <span className="tabular-nums">
                  {t('discussionOutcome.handoff.traceToggle', { seconds: traceDurationSeconds, count: planningTrace.liveEvents.length })}
                </span>
              </button>
            ) : null}

            <button
              type="button"
              aria-label={t('discussionOutcome.handoff.closeAria')}
              disabled={launching || regenerating}
              onClick={onDismiss}
              className="cursor-pointer rounded-full p-1.5 text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-45"
            >
              <CloseIcon className="size-4" />
            </button>
          </div>
        </div>

        {/* Frameless Durable Plan History Strip */}
        {planHistory !== undefined ? (
          <PlanHistoryStrip
            sessionId={sessionId}
            planHistory={planHistory}
            activePlanId={activePlanId}
            currentDraftGeneratedAtMs={planDraft.generatedAtMs}
            currentDraftTitle={planDraft.planTitle}
            executionStatusIndex={executionStatusIndex}
            disabled={launching || regenerating}
            onSelectHistoryPlan={onSelectHistoryPlan}
          />
        ) : null}

        {/* Frameless Moderator Planning Trace Disclosure */}
        {planningTrace !== null && traceExpanded ? (
          <div
            data-testid="planning-trace-panel"
            className="space-y-3 border-y border-[var(--border)]/50 py-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--muted-foreground)]">
              <span className="font-semibold text-[var(--foreground)]">
                {planningTrace.moderatorModel} · {formatNativeEffectTitle(planningTrace.effect)}
              </span>
              <span className="tabular-nums">
                {t('discussionOutcome.handoff.traceStats', { seconds: traceDurationSeconds, count: planningTrace.citedPathsCount })}
                {planningTrace.promptChars > 0
                  ? t('discussionOutcome.handoff.traceChars', { chars: planningTrace.promptChars.toLocaleString() })
                  : ''}
              </span>
            </div>

            {planningTrace.reasoningSummary !== null &&
            planningTrace.reasoningSummary.trim().length > 0 ? (
              <div className="space-y-1">
                <span className="block text-[11px] font-semibold text-[var(--muted-foreground)]">
                  {t('discussionOutcome.handoff.reasoningSummary')}
                </span>
                <p className="codex-scroll max-h-40 overflow-y-auto whitespace-pre-wrap break-words text-xs leading-relaxed text-[var(--foreground)]">
                  {planningTrace.reasoningSummary}
                </p>
              </div>
            ) : null}

            {planningTrace.liveEvents.length > 0 ? (
              <div className="space-y-1.5 border-t border-[var(--border)]/40 pt-2.5">
                <span className="block text-[11px] font-semibold text-[var(--muted-foreground)]">
                  {t('discussionOutcome.handoff.toolLog', { count: planningTrace.liveEvents.length })}
                </span>
                <ul className="codex-scroll max-h-44 space-y-1.5 overflow-y-auto pr-1">
                  {planningTrace.liveEvents.map((ev, idx) => (
                    <li
                      key={`${String(ev.sequence)}-${ev.eventType}-${String(idx)}`}
                      className="flex items-start gap-2 text-xs"
                    >
                      <span className="mt-0.5 shrink-0">
                        <PlanningActionKindIcon actionKind={ev.actionKind} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <span className="font-medium text-[var(--foreground)]">
                          {ev.actionLabel}
                        </span>
                        {ev.detail !== null && ev.detail.trim().length > 0 ? (
                          <span className="ml-1.5 break-all font-mono text-[11px] text-[var(--muted-foreground)]">
                            {ev.detail}
                          </span>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {planningTrace.citedPaths !== undefined && planningTrace.citedPaths.length > 0 ? (
              <div className="space-y-1.5 border-t border-[var(--border)]/40 pt-2.5">
                <button
                  type="button"
                  data-testid="trace-cited-paths-toggle"
                  aria-expanded={traceCitedPathsOpen}
                  onClick={() => {
                    setTraceCitedPathsOpen((prev) => !prev);
                  }}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg py-0.5 text-[11px] font-semibold text-[var(--muted-foreground)] transition-colors duration-150 hover:text-[var(--foreground)]"
                >
                  <FolderClosedIcon className="size-3.5 shrink-0 text-[var(--debate-sage-accent)]" />
                  <span>{t('discussionOutcome.handoff.citedPathsCount', { count: planningTrace.citedPaths.length })}</span>
                  <ChevronDownIcon
                    className={`size-3 shrink-0 transition-transform duration-150 ${
                      traceCitedPathsOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {traceCitedPathsOpen ? (
                  <div className="codex-scroll flex max-h-40 flex-wrap items-center gap-1.5 overflow-y-auto">
                    {planningTrace.citedPaths.map((citedPath) => (
                      <span
                        key={citedPath}
                        className="inline-flex items-center gap-1 rounded-lg bg-[var(--secondary)]/70 px-2 py-0.5 font-mono text-[11px] text-[var(--foreground)]"
                      >
                        <FolderClosedIcon className="size-3 shrink-0 text-[var(--debate-sage-accent)]" />
                        <span>{citedPath}</span>
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}

        {regenerating ? (
          <DiscussionLivePlanningInspector
            progress={regenProgress}
            onCancel={() => {
              onCancelPlanning?.();
            }}
            embedded={true}
          />
        ) : null}

        {combinedError !== null ? (
          <div
            role="alert"
            className="flex items-start gap-2 border-l border-[var(--error)] pl-3 text-xs text-[var(--error)]"
          >
            <AlertIcon className="mt-0.5 size-4 shrink-0" />
            <span>{combinedError}</span>
          </div>
        ) : null}

        <AnimatePresence mode="wait" initial={false}>
          {stage === 'planning_review' ? (
            <motion.div
              key="handoff-stage-planning-review"
              data-testid="discussion-handoff-planning-stage"
              initial={reduceMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={{ duration: reduceMotion ? 0 : 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-4 pt-1"
            >
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="discussion-handoff-plan-prompt"
                    className="text-xs font-semibold text-[var(--foreground)]"
                  >
                    {t('discussionOutcome.handoff.planPromptLabel')}
                  </label>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] text-[var(--muted-foreground)] tabular-nums">
                      {t('discussionOutcome.handoff.charCount', { count: editedPrompt.trim().length })}
                    </span>
                    <div
                      role="group"
                      aria-label={t('discussionOutcome.handoff.planViewToggleAria')}
                      className="inline-flex items-center gap-1 rounded-full bg-[var(--secondary)]/80 p-0.5"
                    >
                      <button
                        type="button"
                        data-testid="discussion-handoff-mode-preview"
                        aria-pressed={planViewMode === 'preview'}
                        onClick={() => {
                          setPlanViewMode('preview');
                          emitSnapshot({ planViewMode: 'preview' });
                        }}
                        className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
                          planViewMode === 'preview'
                            ? 'bg-[var(--background)] text-[var(--foreground)]'
                            : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                        }`}
                      >
                        <span>{t('discussionOutcome.modals.adrPreview')}</span>
                      </button>
                      <button
                        type="button"
                        data-testid="discussion-handoff-mode-edit"
                        aria-pressed={planViewMode === 'edit'}
                        onClick={() => {
                          setPlanViewMode('edit');
                          emitSnapshot({ planViewMode: 'edit' });
                        }}
                        className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
                          planViewMode === 'edit'
                            ? 'bg-[var(--background)] text-[var(--foreground)]'
                            : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                        }`}
                      >
                        <EditPencilIcon className="size-3 shrink-0" />
                        <span>{t('discussionOutcome.handoff.editDirect')}</span>
                      </button>
                    </div>
                  </div>
                </div>

                {planViewMode === 'preview' ? (
                  <div
                    data-testid="discussion-handoff-markdown-preview"
                    className="codex-scroll max-h-96 overflow-y-auto border-b border-[var(--border)]/60 py-3"
                  >
                    <MarkdownContent text={editedPrompt} />
                  </div>
                ) : (
                  <textarea
                    id="discussion-handoff-plan-prompt"
                    data-testid="discussion-handoff-plan-textarea"
                    rows={10}
                    disabled={regenerating}
                    value={editedPrompt}
                    onChange={(event) => {
                      const next = event.target.value;
                      setEditedPrompt(next);
                      emitSnapshot({ editedPrompt: next });
                    }}
                    className="codex-scroll w-full resize-y border-0 border-b border-[var(--border)]/70 bg-transparent px-0 py-2 font-mono text-xs leading-relaxed text-[var(--foreground)] placeholder-[var(--placeholder)] focus:border-[var(--link)] focus:outline-none"
                  />
                )}
              </div>

              {resolvedCitedPaths.length > 0 ? (
                <div className="space-y-1.5">
                  <button
                    type="button"
                    data-testid="handoff-cited-paths-toggle"
                    aria-expanded={citedPathsOpen}
                    onClick={() => {
                      setCitedPathsOpen((prev) => !prev);
                    }}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg py-0.5 text-[11px] font-semibold text-[var(--muted-foreground)] transition-colors duration-150 hover:text-[var(--foreground)]"
                  >
                    <FolderClosedIcon className="size-3.5 shrink-0 text-[var(--debate-sage-accent)]" />
                    <span>{t('discussionOutcome.handoff.citedPaths')}</span>
                    <span className="rounded-full bg-[var(--secondary)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--foreground)] tabular-nums">
                      {t('discussionOutcome.issues.itemCount', { count: resolvedCitedPaths.length })}
                    </span>
                    <span className="text-[10px]">{t(citedPathsOpen ? 'discussionOutcome.compaction.collapse' : 'discussionOutcome.compaction.expand')}</span>
                    <ChevronDownIcon
                      className={`size-3 shrink-0 transition-transform duration-150 ${
                        citedPathsOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {citedPathsOpen ? (
                    <div
                      data-testid="handoff-cited-paths-list"
                      className="codex-scroll flex max-h-44 flex-wrap items-center gap-1.5 overflow-y-auto"
                    >
                      {resolvedCitedPaths.map((citedPath) =>
                        onPreviewCitedPath !== undefined ? (
                          <button
                            key={citedPath}
                            type="button"
                            onClick={() => {
                              onPreviewCitedPath(citedPath);
                            }}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[var(--secondary)]/70 px-2 py-0.5 font-mono text-[11px] text-[var(--link)] transition-colors duration-150 hover:bg-[var(--secondary)]"
                          >
                            <FolderClosedIcon className="size-3 shrink-0" />
                            <span>{citedPath}</span>
                          </button>
                        ) : (
                          <span
                            key={citedPath}
                            className="inline-flex items-center gap-1 rounded-lg bg-[var(--secondary)]/70 px-2 py-0.5 font-mono text-[11px] text-[var(--foreground)]"
                          >
                            <FolderClosedIcon className="size-3 shrink-0 text-[var(--muted-foreground)]" />
                            <span>{citedPath}</span>
                          </span>
                        ),
                      )}
                    </div>
                  ) : null}
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                  <input
                    type="text"
                    disabled={regenerating}
                    value={additionalInstructions}
                    onChange={(event) => {
                      const next = event.target.value;
                      setAdditionalInstructions(next);
                      emitSnapshot({ additionalInstructions: next });
                    }}
                    placeholder={t('discussionOutcome.handoff.extraPlaceholder')}
                    aria-label={t('discussionOutcome.handoff.extraAria')}
                    className="min-w-0 max-w-sm flex-1 border-0 border-b border-[var(--border)]/70 bg-transparent px-0 py-1.5 text-xs text-[var(--foreground)] placeholder-[var(--placeholder)] focus:border-[var(--link)] focus:outline-none"
                  />
                  <button
                    type="button"
                    data-testid="discussion-handoff-regenerate-button"
                    disabled={regenerating}
                    onClick={() => {
                      const extra = additionalInstructions.trim();
                      void onRegeneratePlan(extra.length > 0 ? extra : undefined);
                    }}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-45"
                  >
                    <RefreshIcon
                      className={
                        regenerating ? 'size-3.5 animate-spin motion-reduce:animate-none' : 'size-3.5'
                      }
                    />
                    <span>{t(regenerating ? 'discussionOutcome.handoff.regenerating' : 'discussionOutcome.handoff.regenerate')}</span>
                  </button>
                </div>

                {planDraft.dagBlueprint !== undefined &&
                planDraft.dagBlueprint !== null &&
                onOpenBlueprintInStudio !== undefined ? (
                  <button
                    type="button"
                    data-testid="discussion-open-blueprint-studio-btn"
                    onClick={() => {
                      const planId = planDraft.planId ?? String(planDraft.generatedAtMs);
                      onOpenBlueprintInStudio({
                        id: `${sessionId}:${planId}`,
                        sessionId,
                        planId,
                        title: resolvedPlanTitle,
                        promptText: editedPrompt,
                        blueprint: planDraft.dagBlueprint ?? null,
                        generatedAtMs: planDraft.generatedAtMs,
                        launchedRunId: null,
                      });
                    }}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)] transition-colors duration-150 hover:bg-[var(--secondary)]"
                  >
                    <span>{t('discussionOutcome.handoff.openBlueprintStudio')}</span>
                  </button>
                ) : null}

                <button
                  type="button"
                  data-testid="discussion-handoff-approve-plan-button"
                  disabled={regenerating || editedPrompt.trim().length === 0}
                  onClick={() => {
                    onChangeStage('execution_setup');
                  }}
                  className={`${TW_BTN_PRIMARY} cursor-pointer px-4 py-2`}
                >
                  <span>{t('discussionOutcome.handoff.approvePlan')}</span>
                  <ArrowRightIcon className="size-3.5 shrink-0" />
                </button>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="handoff-stage-execution-setup"
              data-testid="discussion-handoff-execution-stage"
              initial={reduceMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={{ duration: reduceMotion ? 0 : 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-4 pt-1"
            >
              {/* Row 1: Sleek Frameless Inline Execution Strip */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 border-y border-[var(--border)]/60 py-3">
                {/* DAG Execution Mode Pill */}
                <div
                  role="group"
                  aria-label={t('discussionOutcome.handoff.execModeAria')}
                  className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[var(--secondary)]/80 p-0.5"
                >
                  <span
                    data-execution-mode="dag"
                    className="inline-flex items-center gap-1 rounded-full bg-[var(--foreground)] px-3 py-1 text-xs font-semibold text-[var(--primary-foreground)]"
                  >
                    <GitBranchIcon className="size-3.5 shrink-0" active />
                    <span>{t('discussionOutcome.handoff.execModeDag')}</span>
                  </span>
                </div>

                {/* Model Mode Pills */}
                <div
                  role="group"
                  aria-label={t('discussionOutcome.handoff.modelPoolAria')}
                  className="inline-flex flex-wrap items-center gap-1"
                >
                  {MODEL_MODE_PILLS.map((pill) => {
                    const selected = activeModelMode === pill.value;
                    const pillUnavailable = unavailableModes.has(pill.value);
                    return (
                      <button
                        key={pill.value}
                        type="button"
                        aria-pressed={selected}
                        disabled={launching || pillUnavailable}
                        title={
                          pillUnavailable
                            ? t('discussionSetup.executionMode.modeUnavailableTitle', {
                                mode: t(pill.labelKey),
                              })
                            : undefined
                        }
                        onClick={() => {
                          handleSelectModelMode(pill.value);
                        }}
                        className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-45 ${
                          selected
                            ? 'bg-[var(--secondary)] font-semibold text-[var(--foreground)]'
                            : 'text-[var(--muted-foreground)] hover:bg-[var(--secondary)]/60 hover:text-[var(--foreground)]'
                        }`}
                      >
                        <span aria-hidden="true" className="inline-flex shrink-0 items-center gap-0.5">
                          {EXECUTION_MODE_FAMILIES[pill.value].map((family) => {
                            const Icon = FAMILY_ICON_MAP[family];
                            return <Icon key={family} className="size-3 shrink-0" />;
                          })}
                        </span>
                        <span>{t(pill.labelKey)}</span>
                      </button>
                    );
                  })}
                </div>

                {handoffTeams.launchable.length > 0 ? (
                  <HandoffTeamStaffingSelect
                    teams={handoffTeams.launchable}
                    selectedTeam={handoffTeams.selected}
                    disabled={mutationsLocked || launching}
                    onChange={(nextTeamId) => {
                      setSelectedTeamId(nextTeamId);
                      emitSnapshot({ teamId: nextTeamId });
                    }}
                  />
                ) : null}

                {/* Agent Count Pills (2..8인) */}
                <div
                  role="group"
                  aria-label={t('discussionOutcome.handoff.agentCountAria')}
                  className="inline-flex flex-wrap items-center gap-1"
                >
                  {COMPACT_AGENT_COUNTS.map((count) => {
                    const selected = activeAgentCount === count;
                    return (
                      <button
                        key={count}
                        type="button"
                        data-testid={`agent-count-option-${String(count)}`}
                        aria-pressed={selected}
                        disabled={launching}
                        onClick={() => {
                          handleSelectAgentCount(count);
                        }}
                        className={`cursor-pointer rounded-full px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums transition-colors duration-150 ${
                          selected
                            ? 'bg-[var(--foreground)] font-semibold text-[var(--background)]'
                            : 'text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)]'
                        }`}
                      >
                        {t('discussionOutcome.handoff.agentCount', { count })}
                      </button>
                    );
                  })}
                </div>

                {/* Worktree Isolation Toggle */}
                <label className="inline-flex cursor-pointer select-none items-center gap-1.5 text-xs font-medium text-[var(--foreground)]">
                  <input
                    type="checkbox"
                    checked={worktreeIsolated}
                    disabled={launching}
                    onChange={(event) => {
                      const next = event.target.checked;
                      setWorktreeIsolated(next);
                      emitSnapshot({ worktreeIsolated: next });
                    }}
                    className="accent-[var(--foreground)]"
                  />
                  <span>{t('discussionOutcome.handoff.worktreeIsolation')}</span>
                </label>

                {/* Collapsible Slot Detail Settings Toggle */}
                <button
                  type="button"
                  data-testid="discussion-handoff-slots-toggle"
                  aria-expanded={slotsExpanded}
                  onClick={() => {
                    const next = !slotsExpanded;
                    setSlotsExpanded(next);
                    emitSnapshot({ slotsExpanded: next });
                  }}
                  className="ml-auto inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
                >
                  <span>{t('discussionOutcome.handoff.slotSettings')}</span>
                  <span className="font-mono tabular-nums">({String(reconciledSlots.length)})</span>
                  <ChevronDownIcon
                    className={`size-3 shrink-0 transition-transform duration-150 ${
                      slotsExpanded ? 'rotate-180' : ''
                    }`}
                  />
                </button>
              </div>

              {/* Always-visible Coordinator Model & Allowed Model Pool Strip */}
              <HandoffCoordinatorAndPoolBar
                executionMode={executionMode}
                agentCount={activeAgentCount}
                coordinatorModel={dagCoordinatorModel}
                coordinatorEffect={dagCoordinatorEffect}
                allowedModels={allowedBenchmarkModels}
                unlockedPoolCount={unlockedPoolCount}
                manualExclusionCount={activeManualExclusions.length}
                modelPoolExpanded={modelPoolExpanded}
                approvalMode={approvalMode}
                equippedSkillIds={equippedSkillIds}
                modelAvailability={modelAvailability}
                disabled={mutationsLocked || launching}
                launching={launching}
                onSelectCoordinatorModel={handleSelectCoordinatorModel}
                onSelectCoordinatorEffect={handleSelectCoordinatorEffect}
                onCycleApproval={handleCycleApproval}
                onToggleModelPool={() => {
                  setModelPoolExpanded((prev) => !prev);
                }}
                onRemoveSkill={(skillId) => {
                  const nextSkills = equippedSkillIds.filter((id) => id !== skillId);
                  setEquippedSkillIds(nextSkills);
                  emitSnapshot({ equippedSkillIds: nextSkills });
                }}
                coordinatorAllowSubagents={resolveCoordinatorSlotAllowSubagents(reconciledSlots)}
                onToggleCoordinatorSubagents={handleToggleCoordinatorSubagents}
              />
              <FullAccessConfirmModal
                open={pendingFullAccessConfirm}
                badgeLabel={t('fullAccess.badge', { provider: 'Codex · AGY · Claude' })}
                providerLabel="Codex / Antigravity / Claude Code"
                testIdPrefix="handoff-full-access"
                titleId="handoff-full-access-modal-title"
                onCancel={() => {
                  setPendingFullAccessConfirm(false);
                }}
                onConfirm={() => {
                  setPendingFullAccessConfirm(false);
                  setApprovalMode('full_access');
                  emitSnapshot({ approvalMode: 'full_access' });
                }}
              />

              {modelPoolExpanded ? (
                <HandoffAllowedModelsPanel
                  executionMode={executionMode}
                  effectiveExcludedModelIds={effectiveExcludedModelIds}
                  lockedExcludedModelIds={lockedExclusions}
                  manualExclusionCount={activeManualExclusions.length}
                  disabled={mutationsLocked || launching}
                  onToggleModel={handleToggleExcludedModel}
                  onToggleProviderModels={handleToggleProviderModels}
                  onAllowAllModels={handleAllowAllModels}
                />
              ) : null}

              {/* Collapsible Per-Slot Role & Model Assignment */}
              {slotsExpanded ? (
                <HandoffDagSlotsPanel
                  slots={reconciledSlots}
                  allowedModels={allowedBenchmarkModels}
                  effectiveExcludedModelIds={effectiveExcludedModelIds}
                  allSlotsAuto={allSlotsAuto}
                  disabled={mutationsLocked || launching}
                  onToggleAutoAll={handleToggleAutoAssignAllSlots}
                  onToggleSlotAuto={handleToggleSlotAutoMode}
                  onChangeSlotRole={handleUpdateSlotRole}
                  onChangeSlotModel={handleUpdateSlotModel}
                  onChangeSlotEffect={handleUpdateSlotEffect}
                  onToggleSlotSubagents={handleToggleSlotSubagents}
                />
              ) : null}

              {allowedBenchmarkModels.length === 0 ? (
                <p role="status" className="text-xs text-[var(--error)]">
                  {t('discussionOutcome.handoff.noAllowedModels')}
                </p>
              ) : null}

              {/* Row 2: Clean Borderless Prompt Preview + Launch Actions */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="discussion-handoff-exec-prompt"
                    className="text-xs font-semibold text-[var(--foreground)]"
                  >
                    {t('discussionOutcome.handoff.execPromptLabel')}
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] text-[var(--muted-foreground)] tabular-nums">
                      {activeWorkspaceName ?? modelCatalog.defaultModel.provider} · DAG · {t('discussionOutcome.handoff.agentCount', { count: activeAgentCount })}
                    </span>
                    <div
                      role="group"
                      aria-label={t('discussionOutcome.handoff.execPromptViewToggleAria')}
                      className="inline-flex items-center gap-1 rounded-full bg-[var(--secondary)]/80 p-0.5"
                    >
                      <button
                        type="button"
                        data-testid="discussion-handoff-exec-mode-preview"
                        aria-pressed={execPromptViewMode === 'preview'}
                        onClick={() => {
                          setExecPromptViewMode('preview');
                        }}
                        className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
                          execPromptViewMode === 'preview'
                            ? 'bg-[var(--background)] text-[var(--foreground)]'
                            : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                        }`}
                      >
                        <span>{t('discussionOutcome.modals.adrPreview')}</span>
                      </button>
                      <button
                        type="button"
                        data-testid="discussion-handoff-exec-mode-edit"
                        aria-pressed={execPromptViewMode === 'edit'}
                        onClick={() => {
                          setExecPromptViewMode('edit');
                        }}
                        className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
                          execPromptViewMode === 'edit'
                            ? 'bg-[var(--background)] text-[var(--foreground)]'
                            : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                        }`}
                      >
                        <EditPencilIcon className="size-3 shrink-0" />
                        <span>{t('discussionOutcome.handoff.editPromptDirect')}</span>
                      </button>
                    </div>
                  </div>
                </div>

                {execPromptViewMode === 'preview' ? (
                  <div
                    data-testid="discussion-handoff-exec-markdown-preview"
                    className="codex-scroll max-h-64 overflow-y-auto border-b border-[var(--border)]/60 py-2.5"
                  >
                    <MarkdownContent text={editedPrompt} />
                  </div>
                ) : (
                  <textarea
                    id="discussion-handoff-exec-prompt"
                    aria-label={t('discussionOutcome.handoff.execPromptLabel')}
                    data-testid="discussion-handoff-exec-textarea"
                    rows={6}
                    disabled={launching}
                    value={editedPrompt}
                    onChange={(event) => {
                      const next = event.target.value;
                      setEditedPrompt(next);
                      emitSnapshot({ editedPrompt: next });
                    }}
                    className="codex-scroll w-full resize-y border-0 border-b border-[var(--border)]/70 bg-transparent px-0 py-1.5 font-mono text-xs leading-relaxed text-[var(--foreground)] placeholder-[var(--placeholder)] focus:border-[var(--link)] focus:outline-none"
                  />
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  data-testid="discussion-handoff-back-to-review"
                  disabled={launching}
                  onClick={() => {
                    onChangeStage('planning_review');
                  }}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-45"
                >
                  <ArrowLeftIcon className="size-3.5 shrink-0" />
                  <span>{t('discussionOutcome.handoff.backToPlan')}</span>
                </button>

                <button
                  type="button"
                  data-testid="discussion-handoff-launch-button"
                  aria-label={t('discussionOutcome.handoff.sendAria')}
                  disabled={!canLaunch}
                  onClick={() => {
                    void handleSubmitExecution();
                  }}
                  className={`${TW_BTN_PRIMARY} cursor-pointer px-4 py-2`}
                >
                  <PlayIcon className="size-3.5 shrink-0" />
                  <span>{t(launching ? 'discussionOutcome.handoff.launching' : 'discussionOutcome.handoff.launch')}</span>
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <PlanRerunConfirmDialog
        guard={pendingRerunGuard}
        busy={launching}
        onCancel={() => {
          setPendingRerunGuard(null);
        }}
        onConfirm={() => {
          const activeGuard = pendingRerunGuard;
          if (activeGuard !== null) {
            void executePlannedLaunch(activeGuard);
          }
        }}
      />
    </section>
  );
}

export function DiscussionHandoffPanel(props: DiscussionHandoffPanelProps): ReactElement {
  const modelCatalog = useModelCatalog();
  if (!modelCatalog.loaded) {
    return <ModelCatalogLoadingPlaceholder testId="discussion-handoff-catalog-loading" />;
  }
  return (
    <HandoffPanelBody
      key={`${props.sessionId}:${props.activePlanId ?? props.planDraft.planId ?? ''}:${String(props.planDraft.generatedAtMs)}`}
      {...props}
    />
  );
}
