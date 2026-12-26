import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  executionModelExclusions,
  type ExecutionModelMode,
} from '../../config/executionModelMode';
import {
  collectUnavailableExecutionModelModes,
  collectUnavailableModelIds,
  type ModelAvailability,
} from '../../config/modelAvailability';
import type {
  BenchmarkModelSpec,
  LoadedModelCatalogSnapshot,
  ModelCatalogSnapshot,
} from '../../config/modelCatalog';
import { resolveCoordinatorSelectionForExclusions } from '../../config/modelPromptSanitizer';
import type { ApprovalMode } from '../types/uiModels';
import { computeProviderExclusionBatch } from './excludedModelBatch';
import {
  buildDefaultHandoffSelection,
  resolveHandoffTeams,
  type DiscussionHandoffLocalSnapshot,
  type DiscussionHandoffPanelProps,
} from './discussionHandoffTypes';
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
import {
  isDagCoordinatorAutonomousSlots,
  toggleCoordinatorSlotSubagents,
  toggleSlotSubagentsByIndex,
} from './dagNodeSubagentSlots';
import {
  resolvePlanRerunGuard,
  type PlanRerunGuardState,
} from './planExecutionStatus';
import { unwrapPlanPromptText } from './synthesisMarkdownUtils';

function withModelSelection(
  selection: ComposerSelection,
  model: BenchmarkModelSpec,
  effect: string,
): ComposerSelection {
  return {
    ...selection,
    modelId: model.id,
    provider: model.provider,
    effect,
  };
}

function resolveSeedSelection(
  saved: DiscussionHandoffLocalSnapshot | null,
  defaults: DiscussionHandoffPanelProps['defaults'],
  modelCatalog: LoadedModelCatalogSnapshot,
): ComposerSelection {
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
}

function applyCoordinatorSlotPatch(
  reconciledSlots: readonly ComposerAgentSlotSpec[],
  targetIndex: number,
  patch: Partial<Pick<ComposerAgentSlotSpec, 'provider' | 'modelId' | 'effect'>>,
): readonly ComposerAgentSlotSpec[] {
  return reconciledSlots.map((slot): ComposerAgentSlotSpec =>
    slot.slotIndex === targetIndex
      ? { ...slot, ...patch, selectionMode: 'manual', selectionReason: undefined }
      : slot,
  );
}

function resolveNextManualExclusionsForToggle(params: {
  readonly targetModelId: string;
  readonly activeManualExclusions: readonly string[];
  readonly effectiveExcludedModelIds: readonly string[];
  readonly lockedExclusions: readonly string[];
  readonly catalogModels: readonly BenchmarkModelSpec[];
}): readonly string[] | null {
  const { targetModelId, activeManualExclusions, effectiveExcludedModelIds, lockedExclusions, catalogModels } = params;
  if (isModelExcluded(targetModelId, lockedExclusions)) {
    return null;
  }
  if (isModelExcluded(targetModelId, effectiveExcludedModelIds)) {
    return activeManualExclusions.filter(
      (item) => item.trim().toLowerCase() !== targetModelId.trim().toLowerCase(),
    );
  }
  const candidate = [...activeManualExclusions, targetModelId];
  const remaining = catalogModels.filter(
    (m) => !isModelExcluded(m.id, [...candidate, ...lockedExclusions]),
  );
  return remaining.length === 0 ? null : candidate;
}

function buildHandoffSnapshot(
  draftKey: string,
  base: Omit<DiscussionHandoffLocalSnapshot, 'draftKey'>,
  patch: Partial<Omit<DiscussionHandoffLocalSnapshot, 'draftKey'>>,
): DiscussionHandoffLocalSnapshot {
  return {
    draftKey,
    editedPrompt: patch.editedPrompt ?? base.editedPrompt,
    additionalInstructions: patch.additionalInstructions ?? base.additionalInstructions,
    executionMode: 'dag',
    dagModelMode: patch.dagModelMode ?? base.dagModelMode,
    dagAgentCount: patch.dagAgentCount ?? base.dagAgentCount,
    worktreeIsolated: patch.worktreeIsolated ?? base.worktreeIsolated,
    approvalMode: patch.approvalMode ?? base.approvalMode,
    dagExcludedModelIds: patch.dagExcludedModelIds ?? base.dagExcludedModelIds,
    dagAgentSlots: patch.dagAgentSlots ?? base.dagAgentSlots,
    equippedSkillIds: patch.equippedSkillIds ?? base.equippedSkillIds,
    selection: patch.selection ?? base.selection,
    traceExpanded: patch.traceExpanded ?? base.traceExpanded,
    slotsExpanded: patch.slotsExpanded ?? base.slotsExpanded,
    teamId: patch.teamId !== undefined ? patch.teamId : base.teamId,
    planViewMode: patch.planViewMode ?? base.planViewMode,
  };
}

function buildExclusionReconciledUpdate(params: {
  readonly selection: ComposerSelection;
  readonly rawSlots: readonly ComposerAgentSlotSpec[];
  readonly agentCount: number;
  readonly nextEffectiveExclusions: readonly string[];
}): { readonly selection: ComposerSelection; readonly slots: readonly ComposerAgentSlotSpec[] } {
  const resolved = resolveCoordinatorSelectionForExclusions(
    params.selection.modelId,
    params.selection.effect,
    params.nextEffectiveExclusions,
  );
  const nextSelection = withModelSelection(params.selection, resolved.model, resolved.effect);
  const nextSlots = reconcileAgentSlots(
    params.rawSlots,
    params.agentCount,
    resolved.model.id,
    resolved.effect,
    params.nextEffectiveExclusions,
  );
  return { selection: nextSelection, slots: nextSlots };
}

function buildSlotUpdateOutcome(params: {
  readonly nextSlots: readonly ComposerAgentSlotSpec[];
  readonly slotIndex: number;
  readonly selection: ComposerSelection;
}): { readonly slots: readonly ComposerAgentSlotSpec[]; readonly selection?: ComposerSelection } {
  const updatedCoordinator = params.nextSlots.find(
    (slot) => slot.slotIndex === params.slotIndex && slot.role === 'COORDINATOR',
  );
  if (updatedCoordinator === undefined) {
    return { slots: params.nextSlots };
  }
  return {
    slots: params.nextSlots,
    selection: {
      ...params.selection,
      modelId: updatedCoordinator.modelId,
      provider: updatedCoordinator.provider,
      effect: updatedCoordinator.effect,
    },
  };
}

type HandoffSlotActionsParams = {
  readonly modelCatalog: ModelCatalogSnapshot;
  readonly selection: ComposerSelection;
  readonly setSelection: (next: ComposerSelection) => void;
  readonly dagModelMode: ExecutionModelMode;
  readonly setDagModelMode: (next: ExecutionModelMode) => void;
  readonly dagAgentCount: number;
  readonly setDagAgentCount: (next: number) => void;
  readonly dagExcludedModelIds: readonly string[];
  readonly setDagExcludedModelIds: (next: readonly string[]) => void;
  readonly dagAgentSlots: readonly ComposerAgentSlotSpec[];
  readonly setDagAgentSlots: (next: readonly ComposerAgentSlotSpec[]) => void;
  readonly reconciledSlots: readonly ComposerAgentSlotSpec[];
  readonly activeModel: BenchmarkModelSpec;
  readonly activeEffect: string;
  readonly lockedExclusions: readonly string[];
  readonly effectiveExcludedModelIds: readonly string[];
  readonly allSlotsAuto: boolean;
  readonly dagCoordinatorSlot: ComposerAgentSlotSpec | undefined;
  readonly dagCoordinatorModel: BenchmarkModelSpec;
  readonly dagCoordinatorEffect: string;
  readonly emitSnapshot: (patch: Partial<Omit<DiscussionHandoffLocalSnapshot, 'draftKey'>>) => void;
};

function useHandoffExclusionActions(params: HandoffSlotActionsParams) {
  const commitExclusionChange = (
    nextManual: readonly string[],
    nextEffective: readonly string[],
    nextMode?: ExecutionModelMode,
  ): void => {
    const updated = buildExclusionReconciledUpdate({
      selection: params.selection,
      rawSlots: nextMode !== undefined ? params.dagAgentSlots : params.reconciledSlots,
      agentCount: params.dagAgentCount,
      nextEffectiveExclusions: nextEffective,
    });
    params.setSelection(updated.selection);
    if (nextMode !== undefined) {
      params.setDagModelMode(nextMode);
    } else {
      params.setDagExcludedModelIds(nextManual);
    }
    params.setDagAgentSlots(updated.slots);
    params.emitSnapshot({
      ...(nextMode !== undefined ? { dagModelMode: nextMode } : { dagExcludedModelIds: nextManual }),
      dagAgentSlots: updated.slots,
      selection: updated.selection,
    });
  };
  return {
    handleSelectModelMode: (nextMode: ExecutionModelMode, unavailableExclusions: readonly string[]): void => {
      const nextLocked = Array.from(new Set([...executionModelExclusions(nextMode, []), ...unavailableExclusions]));
      commitExclusionChange(params.dagExcludedModelIds, Array.from(new Set([...params.dagExcludedModelIds, ...nextLocked])), nextMode);
    },
    handleSelectAgentCount: (count: number): void => {
      const nextSlots = reconcileAgentSlots(params.reconciledSlots, count, params.activeModel.id, params.activeEffect, params.effectiveExcludedModelIds);
      params.setDagAgentCount(count); params.setDagAgentSlots(nextSlots);
      params.emitSnapshot({ dagAgentCount: count, dagAgentSlots: nextSlots });
    },
    handleToggleExcludedModel: (targetModelId: string): void => {
      const nextManual = resolveNextManualExclusionsForToggle({
        targetModelId, activeManualExclusions: params.dagExcludedModelIds,
        effectiveExcludedModelIds: params.effectiveExcludedModelIds, lockedExclusions: params.lockedExclusions,
        catalogModels: params.modelCatalog.models,
      });
      if (nextManual !== null) commitExclusionChange(nextManual, [...nextManual, ...params.lockedExclusions]);
    },
    handleToggleProviderModels: (modelIds: readonly string[], include: boolean): void => {
      const idSet = new Set(modelIds.map((id) => id.trim().toLowerCase()));
      const batch = computeProviderExclusionBatch({
        allModels: params.modelCatalog.models, currentManualExclusions: params.dagExcludedModelIds,
        lockedExcludedModelIds: params.lockedExclusions,
        providerModels: params.modelCatalog.models.filter((m) => idSet.has(m.id.trim().toLowerCase())),
        nextExclude: !include,
      });
      if (batch.changed && !batch.blockedByMinOne) {
        commitExclusionChange(batch.nextManualExclusions, Array.from(new Set([...batch.nextManualExclusions, ...params.lockedExclusions])));
      }
    },
    handleAllowAllModels: (): void => {
      const nextModel = resolveAllowedBenchmarkModel(params.selection.modelId, params.lockedExclusions);
      const nextEffect = clampModelEffect(nextModel, params.selection.effect);
      const nextSelection = withModelSelection(params.selection, nextModel, nextEffect);
      const nextSlots = reconcileAgentSlots(params.reconciledSlots, params.dagAgentCount, nextModel.id, nextEffect, params.lockedExclusions);
      params.setSelection(nextSelection); params.setDagExcludedModelIds([]); params.setDagAgentSlots(nextSlots);
      params.emitSnapshot({ dagExcludedModelIds: [], dagAgentSlots: nextSlots, selection: nextSelection });
    },
  };
}

function useHandoffSlotMutators(params: HandoffSlotActionsParams) {
  const commitSlotOutcome = (outcome: { readonly slots: readonly ComposerAgentSlotSpec[]; readonly selection?: ComposerSelection }): void => {
    if (outcome.selection !== undefined) params.setSelection(outcome.selection);
    params.setDagAgentSlots(outcome.slots);
    params.emitSnapshot({ dagAgentSlots: outcome.slots, ...(outcome.selection !== undefined ? { selection: outcome.selection } : {}) });
  };
  const commitSlotsOnly = (nextSlots: readonly ComposerAgentSlotSpec[]): void => {
    params.setDagAgentSlots(nextSlots);
    params.emitSnapshot({ dagAgentSlots: nextSlots });
  };
  const reconcileAndCommitSlots = (draftSlots: readonly ComposerAgentSlotSpec[]): void => {
    commitSlotsOnly(reconcileAgentSlots(draftSlots, params.dagAgentCount, params.activeModel.id, params.activeEffect, params.effectiveExcludedModelIds));
  };
  return {
    handleToggleAutoAssignAllSlots: (): void => {
      if (params.allSlotsAuto) {
        commitSlotsOnly(params.reconciledSlots.map((slot) => ({ ...slot, selectionMode: 'manual' as const, selectionReason: undefined })));
        return;
      }
      const assigned = autoAssignAgentSlots(params.reconciledSlots, params.effectiveExcludedModelIds);
      const coord = assigned.find((s) => s.role === 'COORDINATOR') ?? assigned[0];
      commitSlotOutcome({ slots: assigned, ...(coord !== undefined ? { selection: { ...params.selection, modelId: coord.modelId, provider: coord.provider, effect: coord.effect } } : {}) });
    },
    handleToggleSlotAutoMode: (slotIndex: number): void => {
      reconcileAndCommitSlots(params.reconciledSlots.map((slot) => slot.slotIndex !== slotIndex ? slot : slot.selectionMode === 'auto' ? { ...slot, selectionMode: 'manual' as const, selectionReason: undefined } : { ...slot, selectionMode: 'auto' as const }));
    },
    handleUpdateSlotRole: (slotIndex: number, nextRole: ComposerSlotRole): void => {
      reconcileAndCommitSlots(applySlotRoleUpdate(params.reconciledSlots, slotIndex, nextRole));
    },
    handleUpdateSlotModel: (slotIndex: number, nextModelId: string): void => {
      const allowedModel = resolveAllowedBenchmarkModel(nextModelId, params.effectiveExcludedModelIds);
      const nextSlots = params.reconciledSlots.map((slot): ComposerAgentSlotSpec =>
        slot.slotIndex !== slotIndex ? slot : { ...slot, provider: allowedModel.provider, modelId: allowedModel.id, effect: clampModelEffect(allowedModel, slot.effect), selectionMode: 'manual', selectionReason: undefined },
      );
      commitSlotOutcome(buildSlotUpdateOutcome({ nextSlots, slotIndex, selection: params.selection }));
    },
    handleUpdateSlotEffect: (slotIndex: number, nextEffect: string): void => {
      const nextSlots = params.reconciledSlots.map((slot): ComposerAgentSlotSpec => {
        if (slot.slotIndex !== slotIndex) return slot;
        const slotModel = resolveAllowedBenchmarkModel(slot.modelId, params.effectiveExcludedModelIds);
        return { ...slot, effect: clampModelEffect(slotModel, nextEffect), selectionMode: 'manual', selectionReason: undefined };
      });
      commitSlotOutcome(buildSlotUpdateOutcome({ nextSlots, slotIndex, selection: params.selection }));
    },
    handleToggleSlotSubagents: (slotIndex: number): void => { commitSlotsOnly(toggleSlotSubagentsByIndex(params.reconciledSlots, slotIndex)); },
    handleToggleCoordinatorSubagents: (): void => { commitSlotsOnly(toggleCoordinatorSlotSubagents(params.reconciledSlots)); },
    handleSelectCoordinatorModel: (model: BenchmarkModelSpec): void => {
      const clampedEffect = clampModelEffect(model, params.dagCoordinatorEffect);
      const nextSelection = withModelSelection(params.selection, model, clampedEffect);
      const nextSlots = applyCoordinatorSlotPatch(params.reconciledSlots, params.dagCoordinatorSlot?.slotIndex ?? 1, { provider: model.provider, modelId: model.id, effect: clampedEffect });
      commitSlotOutcome({ slots: nextSlots, selection: nextSelection });
    },
    handleSelectCoordinatorEffect: (nextEffect: string): void => {
      const clampedEffect = clampModelEffect(params.dagCoordinatorModel, nextEffect);
      const nextSelection = withModelSelection(params.selection, params.dagCoordinatorModel, clampedEffect);
      const nextSlots = applyCoordinatorSlotPatch(params.reconciledSlots, params.dagCoordinatorSlot?.slotIndex ?? 1, { effect: clampedEffect });
      commitSlotOutcome({ slots: nextSlots, selection: nextSelection });
    },
  };
}

function useHandoffSlotActions(params: HandoffSlotActionsParams) {
  const exclusions = useHandoffExclusionActions(params);
  const mutators = useHandoffSlotMutators(params);
  return { ...exclusions, ...mutators };
}

function useHandoffPoolDerived(params: {
  readonly modelCatalog: ModelCatalogSnapshot;
  readonly modelAvailability: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly dagModelMode: ExecutionModelMode;
  readonly dagExcludedModelIds: readonly string[];
  readonly dagAgentCount: number;
  readonly dagAgentSlots: readonly ComposerAgentSlotSpec[];
  readonly selection: ComposerSelection;
}) {
  const unavailableExclusions = useMemo(() => collectUnavailableModelIds(params.modelCatalog.models, params.modelAvailability), [params.modelCatalog.models, params.modelAvailability]);
  const unavailableModes = useMemo(() => collectUnavailableExecutionModelModes(params.modelCatalog.models, params.modelAvailability), [params.modelCatalog.models, params.modelAvailability]);
  const lockedExclusions = useMemo(() => Array.from(new Set([...executionModelExclusions(params.dagModelMode, []), ...unavailableExclusions])), [params.dagModelMode, unavailableExclusions]);
  const effectiveExcludedModelIds = useMemo(() => Array.from(new Set([...params.dagExcludedModelIds, ...lockedExclusions])), [params.dagExcludedModelIds, lockedExclusions]);
  const activeModel = resolveAllowedBenchmarkModel(params.selection.modelId, effectiveExcludedModelIds, params.modelCatalog);
  const activeEffect = clampModelEffect(activeModel, params.selection.effect);
  const allowedBenchmarkModels = useMemo(() => params.modelCatalog.models.filter((m) => !isModelExcluded(m.id, effectiveExcludedModelIds)), [params.modelCatalog.models, effectiveExcludedModelIds]);
  const unlockedPoolCount = useMemo(() => params.modelCatalog.models.filter((m) => !isModelExcluded(m.id, lockedExclusions)).length, [params.modelCatalog.models, lockedExclusions]);
  const reconciledSlots = useMemo(
    () => reconcileAgentSlots(params.dagAgentSlots, params.dagAgentCount, activeModel.id, activeEffect, effectiveExcludedModelIds, params.modelCatalog),
    [params.dagAgentSlots, params.dagAgentCount, activeModel.id, activeEffect, effectiveExcludedModelIds, params.modelCatalog],
  );
  const dagCoordinatorSlot = reconciledSlots.find((s) => s.role === 'COORDINATOR') ?? reconciledSlots[0];
  const dagCoordinatorModel = resolveAllowedBenchmarkModel(dagCoordinatorSlot?.modelId ?? activeModel.id, effectiveExcludedModelIds);
  const dagCoordinatorEffect = clampModelEffect(dagCoordinatorModel, dagCoordinatorSlot?.effect ?? dagCoordinatorModel.defaultEffect);
  return {
    unavailableExclusions, unavailableModes, lockedExclusions, effectiveExcludedModelIds,
    activeModel, activeEffect, allowedBenchmarkModels, unlockedPoolCount, reconciledSlots,
    allSlotsAuto: isDagCoordinatorAutonomousSlots(reconciledSlots),
    dagCoordinatorSlot, dagCoordinatorModel, dagCoordinatorEffect,
  };
}

export function useDiscussionHandoffState(
  props: DiscussionHandoffPanelProps,
  modelCatalog: LoadedModelCatalogSnapshot,
) {
  const { t } = useTranslation();
  const {
    sessionId, planDraft, activePlanId = null, defaults, attachedSkillIds,
    modelAvailability, mutationsLocked = false, organizationTeams = [],
    persistedState = null, onPersistedStateChange, planHistory, executionStatusIndex, onLaunchPlannedExecution,
  } = props;
  const draftKey = `${sessionId}:${activePlanId ?? planDraft.planId ?? ''}:${String(planDraft.generatedAtMs)}`;
  const saved = persistedState !== null && persistedState.draftKey === draftKey ? persistedState : null;
  const unwrappedDraft = useMemo(() => unwrapPlanPromptText(planDraft.planPrompt), [planDraft.planPrompt]);
  const resolvedPlanTitle = unwrappedDraft.planTitle ?? planDraft.planTitle;
  const resolvedCitedPaths = planDraft.citedPaths.length > 0 ? planDraft.citedPaths : (unwrappedDraft.citedPaths ?? []);

  const [editedPrompt, setEditedPrompt] = useState(() => unwrapPlanPromptText(saved?.editedPrompt ?? unwrappedDraft.planPrompt).planPrompt);
  const [planViewMode, setPlanViewMode] = useState<'preview' | 'edit'>(() => saved?.planViewMode ?? 'preview');
  const [execPromptViewMode, setExecPromptViewMode] = useState<'preview' | 'edit'>('preview');
  const [additionalInstructions, setAdditionalInstructions] = useState(() => saved?.additionalInstructions ?? '');
  const [dagModelMode, setDagModelMode] = useState<ExecutionModelMode>(() => saved?.dagModelMode ?? defaults.dagModelMode);
  const [dagAgentCount, setDagAgentCount] = useState<number>(() => saved?.dagAgentCount ?? defaults.dagAgentCount);
  const [worktreeIsolated, setWorktreeIsolated] = useState<boolean>(() => saved?.worktreeIsolated ?? defaults.worktreeIsolated);
  const [approvalMode, setApprovalMode] = useState<ApprovalMode>(() => saved?.approvalMode ?? defaults.approvalMode);
  const [pendingFullAccessConfirm, setPendingFullAccessConfirm] = useState(false);
  const prevDefaultApprovalRef = useRef<ApprovalMode>(defaults.approvalMode);
  useEffect(() => {
    if (defaults.approvalMode !== prevDefaultApprovalRef.current) {
      prevDefaultApprovalRef.current = defaults.approvalMode;
      setApprovalMode(defaults.approvalMode);
    }
  }, [defaults.approvalMode]);

  const [dagExcludedModelIds, setDagExcludedModelIds] = useState<readonly string[]>(() => saved?.dagExcludedModelIds ?? defaults.dagExcludedModelIds);
  const [dagAgentSlots, setDagAgentSlots] = useState<readonly ComposerAgentSlotSpec[]>(() =>
    resolveInitialCoordinatorLedDagSlots({ savedSlots: saved?.dagAgentSlots, defaultSlots: defaults.dagAgentSlots, count: defaults.dagAgentCount, excludedModelIds: defaults.dagExcludedModelIds, catalog: modelCatalog }),
  );
  const [equippedSkillIds, setEquippedSkillIds] = useState<readonly string[]>(() => saved?.equippedSkillIds ?? attachedSkillIds);
  const [citedPathsOpen, setCitedPathsOpen] = useState(false);
  const [traceCitedPathsOpen, setTraceCitedPathsOpen] = useState(false);
  const [selection, setSelection] = useState<ComposerSelection>(() => resolveSeedSelection(saved, defaults, modelCatalog));
  const [launching, setLaunching] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [traceExpanded, setTraceExpanded] = useState(() => saved?.traceExpanded ?? false);
  const [slotsExpanded, setSlotsExpanded] = useState(() => saved?.slotsExpanded ?? false);
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(() => saved?.teamId ?? null);
  const [modelPoolExpanded, setModelPoolExpanded] = useState(false);
  const [pendingRerunGuard, setPendingRerunGuard] = useState<PlanRerunGuardState | null>(null);

  const handoffTeams = resolveHandoffTeams(organizationTeams, selectedTeamId);
  const emitSnapshot = (patch: Partial<Omit<DiscussionHandoffLocalSnapshot, 'draftKey'>>): void => {
    onPersistedStateChange?.(
      buildHandoffSnapshot(draftKey, {
        editedPrompt, additionalInstructions, executionMode: 'dag', dagModelMode, dagAgentCount,
        worktreeIsolated, approvalMode, dagExcludedModelIds, dagAgentSlots, equippedSkillIds,
        selection, traceExpanded, slotsExpanded, teamId: selectedTeamId, planViewMode,
      }, patch),
    );
  };

  const pool = useHandoffPoolDerived({ modelCatalog, modelAvailability, dagModelMode, dagExcludedModelIds, dagAgentCount, dagAgentSlots, selection });
  const slotActions = useHandoffSlotActions({
    modelCatalog, selection, setSelection, dagModelMode, setDagModelMode, dagAgentCount, setDagAgentCount,
    dagExcludedModelIds, setDagExcludedModelIds, dagAgentSlots, setDagAgentSlots,
    ...pool, emitSnapshot,
  });

  const handleCycleApproval = (): void => {
    if (approvalMode === 'ask_for_approval') { setPendingFullAccessConfirm(true); return; }
    const next: ApprovalMode = approvalMode === 'approve_for_me' ? 'ask_for_approval' : 'approve_for_me';
    setApprovalMode(next);
    emitSnapshot({ approvalMode: next });
  };

  const executePlannedLaunch = async (guard: PlanRerunGuardState | null): Promise<void> => {
    const trimmedPrompt = editedPrompt.trim();
    if (trimmedPrompt.length === 0 || launching || mutationsLocked || pool.allowedBenchmarkModels.length === 0) return;
    setPendingRerunGuard(null); setLaunching(true); setLaunchError(null);
    const resolvedPlanId = activePlanId ?? planDraft.planId ?? undefined;
    try {
      await onLaunchPlannedExecution({
        sessionId, ...(resolvedPlanId !== undefined ? { planId: resolvedPlanId } : {}), executionMode: 'dag',
        modelMode: dagModelMode, agentCount: dagAgentCount, worktreeIsolated,
        excludedModelIds: Array.from(new Set([...dagExcludedModelIds, ...pool.unavailableExclusions])),
        agentSlots: pool.reconciledSlots, equippedSkillIds,
        selection: { ...selection, modelId: pool.dagCoordinatorModel.id, provider: pool.dagCoordinatorModel.provider, effect: pool.dagCoordinatorEffect },
        approvalMode, promptText: trimmedPrompt, planTitle: resolvedPlanTitle,
        ...(handoffTeams.target !== null ? { team: handoffTeams.target } : {}),
        ...(guard !== null ? { replaceExistingExecution: true, replaceRunIds: guard.runIds, replaceThreadIds: guard.threadIds } : {}),
      });
    } catch (error: unknown) {
      setLaunchError(error instanceof Error && error.message.trim().length > 0 ? error.message : t('discussionOutcome.handoff.launchFailed'));
    } finally {
      setLaunching(false);
    }
  };

  const handleSubmitExecution = async (): Promise<void> => {
    if (editedPrompt.trim().length === 0 || launching || mutationsLocked || pool.allowedBenchmarkModels.length === 0) return;
    const resolvedPlanId = activePlanId ?? planDraft.planId ?? null;
    const targetPlan = planHistory?.find((item) =>
      resolvedPlanId !== null ? item.planId === resolvedPlanId : item.generatedAtMs === planDraft.generatedAtMs && item.planTitle === planDraft.planTitle,
    ) ?? null;
    const rerunGuard = resolvePlanRerunGuard({ sessionId, targetPlan, requestedMode: 'dag', index: executionStatusIndex });
    if (rerunGuard !== null) { setPendingRerunGuard(rerunGuard); return; }
    await executePlannedLaunch(null);
  };

  return {
    resolvedPlanTitle, resolvedCitedPaths, editedPrompt, setEditedPrompt, planViewMode, setPlanViewMode,
    execPromptViewMode, setExecPromptViewMode, additionalInstructions, setAdditionalInstructions,
    dagModelMode, dagAgentCount, worktreeIsolated, setWorktreeIsolated, approvalMode, setApprovalMode,
    pendingFullAccessConfirm, setPendingFullAccessConfirm, dagExcludedModelIds, equippedSkillIds, setEquippedSkillIds,
    citedPathsOpen, setCitedPathsOpen, traceCitedPathsOpen, setTraceCitedPathsOpen, launching, launchError,
    traceExpanded, setTraceExpanded, slotsExpanded, setSlotsExpanded, setSelectedTeamId,
    modelPoolExpanded, setModelPoolExpanded, pendingRerunGuard, setPendingRerunGuard, handoffTeams,
    emitSnapshot, pool, slotActions, handleCycleApproval, executePlannedLaunch, handleSubmitExecution,
  };
}
