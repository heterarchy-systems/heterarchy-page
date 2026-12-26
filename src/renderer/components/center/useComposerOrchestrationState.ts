import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { executionModelExclusions } from '../../config/executionModelMode';
import {
  collectUnavailableExecutionModelModes,
  collectUnavailableModelIds,
  type ModelAvailability,
} from '../../config/modelAvailability';
import {
  useModelCatalog,
  type BenchmarkModelSpec,
  type ModelCatalogSnapshot,
  type ModelProviderFamilyTab,
} from '../../config/modelCatalog';
import { resolveCoordinatorSelectionForExclusions } from '../../config/modelPromptSanitizer';
import type { AgentProfileView, ApprovalMode } from '../types/uiModels';
import type { ComposerExecutionMode } from './composerTypes';
import { toggleSlotSubagentsByIndex } from './dagNodeSubagentSlots';
import { computeProviderExclusionBatch } from './excludedModelBatch';
import { type ExecutionModelModeControl } from './ExecutionModelModePicker';
import {
  applySlotRoleUpdate,
  areAllSlotsAutoSelected,
  autoAssignAgentSlots,
  buildDefaultAgentSlots,
  clampModelEffect,
  isModelExcluded,
  reconcileAgentSlots,
  resolveAllowedBenchmarkModel,
  type ComposerAgentSlotSpec,
  type ComposerSlotRole,
} from './orchestrationPromptBuilders';
import type { PendingFullAccessTrigger } from './ComposerFullAccessModal';

export interface ComposerSelectionSnapshot {
  readonly modelId: string;
  readonly provider: string;
  readonly effect: string;
  readonly fastMode: boolean;
}

function toggleSlotSelectionMode(
  slots: readonly ComposerAgentSlotSpec[],
  slotIndex: number,
): ComposerAgentSlotSpec[] {
  return slots.map((slot): ComposerAgentSlotSpec => {
    if (slot.slotIndex !== slotIndex) return slot;
    if (slot.selectionMode === 'auto') {
      return { ...slot, selectionMode: 'manual', selectionReason: undefined };
    }
    return { ...slot, selectionMode: 'auto' };
  });
}

function updateSlotModelEntry(
  slots: readonly ComposerAgentSlotSpec[],
  slotIndex: number,
  nextModelId: string,
  excludedModelIds: readonly string[],
): ComposerAgentSlotSpec[] {
  const allowedModel = resolveAllowedBenchmarkModel(nextModelId, excludedModelIds);
  return slots.map((slot): ComposerAgentSlotSpec => {
    if (slot.slotIndex !== slotIndex) return slot;
    return {
      ...slot,
      provider: allowedModel.provider,
      modelId: allowedModel.id,
      effect: clampModelEffect(allowedModel, slot.effect),
      selectionMode: 'manual',
      selectionReason: undefined,
    };
  });
}

function updateSlotEffectEntry(
  slots: readonly ComposerAgentSlotSpec[],
  slotIndex: number,
  nextEffect: string,
  excludedModelIds: readonly string[],
): ComposerAgentSlotSpec[] {
  return slots.map((slot): ComposerAgentSlotSpec => {
    if (slot.slotIndex !== slotIndex) return slot;
    const slotModel = resolveAllowedBenchmarkModel(slot.modelId, excludedModelIds);
    return {
      ...slot,
      effect: clampModelEffect(slotModel, nextEffect),
      selectionMode: 'manual',
      selectionReason: undefined,
    };
  });
}

function updateCoordinatorSlotModel(
  slots: readonly ComposerAgentSlotSpec[],
  model: BenchmarkModelSpec,
): ComposerAgentSlotSpec[] {
  const keepSingleAuto = slots.length === 1;
  return slots.map((slot, idx): ComposerAgentSlotSpec => {
    if (idx !== 0) return slot;
    return {
      ...slot,
      provider: model.provider,
      modelId: model.id,
      effect: clampModelEffect(model, slot.effect),
      selectionMode: keepSingleAuto ? 'auto' : 'manual',
      selectionReason: undefined,
    };
  });
}

function updateCoordinatorSlotEffect(
  slots: readonly ComposerAgentSlotSpec[],
  coordinatorModel: BenchmarkModelSpec,
  nextEffect: string,
): ComposerAgentSlotSpec[] {
  const keepSingleAuto = slots.length === 1;
  return slots.map((slot, idx): ComposerAgentSlotSpec => {
    if (idx !== 0) return slot;
    return {
      ...slot,
      effect: clampModelEffect(coordinatorModel, nextEffect),
      selectionMode: keepSingleAuto ? 'auto' : 'manual',
      selectionReason: undefined,
    };
  });
}

function computeIsDagCoordinatorAutoMode(
  executionMode: ComposerExecutionMode,
  slots: readonly ComposerAgentSlotSpec[],
): boolean {
  if (executionMode !== 'dag' || slots.length === 0) {
    return false;
  }
  return slots.length === 1
    ? slots[0]?.selectionMode === 'auto'
    : slots.slice(1).every((slot) => slot.selectionMode === 'auto');
}

function useComposerModelExclusions(params: {
  readonly modelCatalog: ModelCatalogSnapshot;
  readonly modelMode: ExecutionModelModeControl | undefined;
  readonly modelAvailability: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly excludedModelIdsProp: readonly string[] | undefined;
}) {
  const [selectedModelId, setSelectedModelId] = useState<string | null>(null);
  const [selectedEffectByModel, setSelectedEffectByModel] = useState<Readonly<Record<string, string>>>({});
  const [internalExcludedModelIds, setInternalExcludedModelIds] = useState<readonly string[]>([]);

  const effectiveSelectedModelId = selectedModelId ?? params.modelCatalog.defaultModelId;
  const manualExclusions = params.excludedModelIdsProp ?? internalExcludedModelIds;
  const modelModeValue = params.modelMode?.value;

  const modeLockedExclusions = useMemo(
    () => (modelModeValue === undefined ? [] : executionModelExclusions(modelModeValue, [])),
    [modelModeValue],
  );
  const unavailableExclusions = useMemo(
    () => collectUnavailableModelIds(params.modelCatalog.models, params.modelAvailability),
    [params.modelCatalog.models, params.modelAvailability],
  );
  const unavailableModes = useMemo(
    () => collectUnavailableExecutionModelModes(params.modelCatalog.models, params.modelAvailability),
    [params.modelCatalog.models, params.modelAvailability],
  );
  const lockedExclusions = useMemo(
    () => Array.from(new Set([...modeLockedExclusions, ...unavailableExclusions])),
    [modeLockedExclusions, unavailableExclusions],
  );
  const nonAvailabilityExclusions = useMemo(
    () => [...manualExclusions, ...modeLockedExclusions],
    [manualExclusions, modeLockedExclusions],
  );
  const effectiveExcludedModelIds = useMemo(
    () => Array.from(new Set([...manualExclusions, ...lockedExclusions])),
    [manualExclusions, lockedExclusions],
  );

  const resolvedActive =
    params.modelCatalog.loaded && effectiveSelectedModelId !== null
      ? resolveCoordinatorSelectionForExclusions(
          effectiveSelectedModelId,
          selectedEffectByModel[effectiveSelectedModelId],
          effectiveExcludedModelIds,
          params.modelCatalog,
        )
      : null;
  const activeModel = resolvedActive?.model ?? null;
  const activeEffect =
    activeModel !== null && resolvedActive !== null
      ? clampModelEffect(activeModel, selectedEffectByModel[activeModel.id] ?? resolvedActive.effect)
      : '';

  const allowedBenchmarkModels = params.modelCatalog.models.filter(
    (m) => !isModelExcluded(m.id, effectiveExcludedModelIds),
  );
  const pickerCandidateModels = params.modelCatalog.models.filter(
    (m) => !isModelExcluded(m.id, nonAvailabilityExclusions),
  );

  return {
    effectiveSelectedModelId,
    setSelectedModelId,
    selectedEffectByModel,
    setSelectedEffectByModel,
    setInternalExcludedModelIds,
    manualExclusions,
    lockedExclusions,
    unavailableModes,
    effectiveExcludedModelIds,
    activeModel,
    activeEffect,
    allowedBenchmarkModels,
    pickerCandidateModels,
  };
}

function markSlotsManual(slots: readonly ComposerAgentSlotSpec[]): ComposerAgentSlotSpec[] {
  return slots.map((slot): ComposerAgentSlotSpec => ({
    ...slot,
    selectionMode: 'manual',
    selectionReason: undefined,
  }));
}

function computeNextManualExclusions(params: {
  readonly targetModelId: string;
  readonly catalog: ModelCatalogSnapshot;
  readonly manualExclusions: readonly string[];
  readonly lockedExclusions: readonly string[];
  readonly effectiveExcludedModelIds: readonly string[];
}): readonly string[] | null {
  if (!params.catalog.loaded || isModelExcluded(params.targetModelId, params.lockedExclusions)) {
    return null;
  }
  if (isModelExcluded(params.targetModelId, params.effectiveExcludedModelIds)) {
    const targetLower = params.targetModelId.trim().toLowerCase();
    return params.manualExclusions.filter((item) => item.trim().toLowerCase() !== targetLower);
  }
  const candidate = [...params.manualExclusions, params.targetModelId];
  const combined = [...candidate, ...params.lockedExclusions];
  const hasRemaining = params.catalog.models.some((m) => !isModelExcluded(m.id, combined));
  return hasRemaining ? candidate : null;
}

function useComposerSlotState(params: {
  readonly modelCatalog: ModelCatalogSnapshot;
  readonly executionMode: ComposerExecutionMode;
  readonly activeAgentCount: number;
  readonly activeModel: BenchmarkModelSpec | null;
  readonly activeEffect: string;
  readonly effectiveExcludedModelIds: readonly string[];
  readonly agentSlotsProp: readonly ComposerAgentSlotSpec[] | undefined;
  readonly onChangeAgentSlots: ((next: readonly ComposerAgentSlotSpec[]) => void) | undefined;
  readonly onChangeDagAgentCount: ((count: number) => void) | undefined;
  readonly setInternalDagAgentCount: (count: number) => void;
}) {
  const [internalAgentSlots, setInternalAgentSlots] = useState<readonly ComposerAgentSlotSpec[]>(
    () =>
      params.modelCatalog.loaded
        ? buildDefaultAgentSlots(
            params.activeAgentCount,
            params.modelCatalog.defaultModelId,
            params.modelCatalog.defaultModel.defaultEffect,
            params.effectiveExcludedModelIds,
            params.modelCatalog,
          )
        : [],
  );
  const activeModel = params.activeModel;
  const effectiveAgentSlots = useMemo(
    () =>
      params.modelCatalog.loaded && activeModel !== null
        ? reconcileAgentSlots(
            params.agentSlotsProp ?? internalAgentSlots,
            params.activeAgentCount,
            activeModel.id,
            params.activeEffect,
            params.effectiveExcludedModelIds,
            params.modelCatalog,
          )
        : (params.agentSlotsProp ?? internalAgentSlots),
    [
      params.activeAgentCount,
      params.activeEffect,
      activeModel,
      params.agentSlotsProp,
      params.effectiveExcludedModelIds,
      internalAgentSlots,
      params.modelCatalog,
    ],
  );
  const commitAgentSlots = (nextSlots: readonly ComposerAgentSlotSpec[]): void => {
    setInternalAgentSlots(nextSlots);
    params.onChangeAgentSlots?.(nextSlots);
  };
  const allSlotsAuto = areAllSlotsAutoSelected(effectiveAgentSlots);
  const isDagCoordinatorAutoMode = computeIsDagCoordinatorAutoMode(
    params.executionMode,
    effectiveAgentSlots,
  );
  const dagCoordinatorSlot = effectiveAgentSlots[0];
  const dagCoordinatorModel =
    params.modelCatalog.loaded && activeModel !== null
      ? resolveAllowedBenchmarkModel(
          dagCoordinatorSlot?.modelId ?? activeModel.id,
          params.effectiveExcludedModelIds,
          params.modelCatalog,
        )
      : null;
  const dagCoordinatorEffect =
    dagCoordinatorModel !== null
      ? clampModelEffect(
          dagCoordinatorModel,
          dagCoordinatorSlot?.effect ?? dagCoordinatorModel.defaultEffect,
        )
      : '';
  const reconcileCurrent = (slots: readonly ComposerAgentSlotSpec[], count = params.activeAgentCount) =>
    params.modelCatalog.loaded && activeModel !== null
      ? reconcileAgentSlots(slots, count, activeModel.id, params.activeEffect, params.effectiveExcludedModelIds, params.modelCatalog)
      : slots;

  return {
    internalAgentSlots,
    effectiveAgentSlots,
    commitAgentSlots,
    allSlotsAuto,
    isDagCoordinatorAutoMode,
    dagCoordinatorSlot,
    dagCoordinatorModel,
    dagCoordinatorEffect,
    handleToggleAutoAssignAllSlots: (): void => {
      if (!params.modelCatalog.loaded) return;
      const next = allSlotsAuto || isDagCoordinatorAutoMode
        ? markSlotsManual(effectiveAgentSlots)
        : autoAssignAgentSlots(effectiveAgentSlots, params.effectiveExcludedModelIds, params.modelCatalog);
      commitAgentSlots(next);
    },
    handleToggleSlotAutoMode: (slotIndex: number): void =>
      commitAgentSlots(reconcileCurrent(toggleSlotSelectionMode(effectiveAgentSlots, slotIndex))),
    handleSelectAgentCount: (count: number): void => {
      if (params.executionMode === 'dag') {
        params.setInternalDagAgentCount(count);
        params.onChangeDagAgentCount?.(count);
      }
      commitAgentSlots(reconcileCurrent(effectiveAgentSlots, count));
    },
    handleUpdateSlotRole: (slotIndex: number, nextRole: ComposerSlotRole): void =>
      commitAgentSlots(reconcileCurrent(applySlotRoleUpdate(effectiveAgentSlots, slotIndex, nextRole))),
    handleUpdateSlotModel: (slotIndex: number, nextModelId: string): void => {
      if (!params.modelCatalog.loaded) return;
      commitAgentSlots(updateSlotModelEntry(effectiveAgentSlots, slotIndex, nextModelId, params.effectiveExcludedModelIds));
    },
    handleUpdateSlotEffect: (slotIndex: number, nextEffect: string): void => {
      if (!params.modelCatalog.loaded) return;
      commitAgentSlots(updateSlotEffectEntry(effectiveAgentSlots, slotIndex, nextEffect, params.effectiveExcludedModelIds));
    },
    handleToggleSlotSubagents: (slotIndex: number): void =>
      commitAgentSlots(toggleSlotSubagentsByIndex(effectiveAgentSlots, slotIndex)),
    handleSelectDagAutoCoordinatorModel: (model: BenchmarkModelSpec): void =>
      commitAgentSlots(updateCoordinatorSlotModel(effectiveAgentSlots, model)),
    handleSelectDagAutoCoordinatorEffect: (nextEffect: string): void => {
      if (dagCoordinatorModel === null) return;
      commitAgentSlots(updateCoordinatorSlotEffect(effectiveAgentSlots, dagCoordinatorModel, nextEffect));
    },
  };
}

function useComposerAccessAndFastMode(params: {
  readonly activeModel: BenchmarkModelSpec | null;
  readonly activeEffect: string;
  readonly approvalMode: ApprovalMode;
  readonly profiles: readonly AgentProfileView[];
  readonly fastModeProp: boolean | undefined;
  readonly onToggleFastMode: ((next: boolean) => void) | undefined;
  readonly onCycleApprovalMode: () => void;
  readonly onDelegateFullAccess: (() => void) | undefined;
  readonly onSelectProfile: (profileId: string) => void;
  readonly onSelectionChange: ((selection: ComposerSelectionSnapshot) => void) | undefined;
  readonly setSelectedModelId: (modelId: string) => void;
  readonly setSelectedEffectByModel: (
    updater: (prev: Readonly<Record<string, string>>) => Readonly<Record<string, string>>,
  ) => void;
}) {
  const [pendingFullAccessTrigger, setPendingFullAccessTrigger] =
    useState<PendingFullAccessTrigger>(null);
  const [ultraAccessConfirmed, setUltraAccessConfirmed] = useState<boolean>(
    params.approvalMode === 'full_access',
  );
  const [internalFastMode, setInternalFastMode] = useState(false);
  const [sparkBurstKey, setSparkBurstKey] = useState(0);
  const fastMode = params.fastModeProp ?? internalFastMode;
  const fastModeControlled = params.fastModeProp !== undefined;
  const effectiveFastMode = params.activeModel?.supportsFastMode === true && fastMode;

  const onSelectionChangeRef = useRef(params.onSelectionChange);
  useEffect(() => {
    onSelectionChangeRef.current = params.onSelectionChange;
  }, [params.onSelectionChange]);

  const activeModelId = params.activeModel?.id ?? null;
  const activeModelProvider = params.activeModel?.provider ?? null;
  useEffect(() => {
    if (activeModelId === null || activeModelProvider === null) return;
    onSelectionChangeRef.current?.({
      modelId: activeModelId,
      provider: activeModelProvider,
      effect: params.activeEffect,
      fastMode: effectiveFastMode,
    });
  }, [activeModelId, activeModelProvider, params.activeEffect, effectiveFastMode]);

  const resetFastModeState = (): void => {
    if (!fastModeControlled) setInternalFastMode(false);
    if (fastMode) params.onToggleFastMode?.(false);
  };

  return {
    fastMode,
    sparkBurstKey,
    pendingFullAccessTrigger,
    isPendingFullAccessWarning: pendingFullAccessTrigger !== null,
    isUltraActive: params.activeEffect === 'ultra',
    clearPendingFullAccessTrigger: (): void => setPendingFullAccessTrigger(null),
    handleToggleFastMode: (): void => {
      const next = !fastMode;
      if (!fastModeControlled) setInternalFastMode(next);
      if (next) setSparkBurstKey((prev) => prev + 1);
      params.onToggleFastMode?.(next);
    },
    handleClickApprovalShield: (): void => {
      if (params.approvalMode === 'ask_for_approval') {
        setPendingFullAccessTrigger('shield');
        return;
      }
      params.onCycleApprovalMode();
    },
    handleRequestEffectChange: (eff: string): void => {
      if (params.activeModel === null) return;
      if (eff === 'ultra' && !ultraAccessConfirmed && params.approvalMode !== 'full_access') {
        setPendingFullAccessTrigger('ultra');
        return;
      }
      const targetModelId = params.activeModel.id;
      setPendingFullAccessTrigger(null);
      params.setSelectedEffectByModel((prev) => ({ ...prev, [targetModelId]: eff }));
    },
    handleSelectBenchmarkModel: (model: BenchmarkModelSpec): void => {
      if (params.activeModel !== null && model.id !== params.activeModel.id) resetFastModeState();
      params.setSelectedModelId(model.id);
      const matchedProfile = params.profiles.find(
        (p) =>
          p.preferredModel?.toLowerCase() === model.id.toLowerCase() ||
          p.displayName.toLowerCase().includes(model.displayName.toLowerCase()),
      );
      if (matchedProfile !== undefined) params.onSelectProfile(matchedProfile.profileId);
    },
    handleResetModelEffect: (): void => {
      if (params.activeModel === null) return;
      const targetModel = params.activeModel;
      setPendingFullAccessTrigger(null);
      params.setSelectedEffectByModel((prev) => ({
        ...prev,
        [targetModel.id]: targetModel.defaultEffect,
      }));
      resetFastModeState();
    },
    handleApproveFullAccessModal: (): void => {
      const triggerKind = pendingFullAccessTrigger;
      setPendingFullAccessTrigger(null);
      if (triggerKind === 'ultra' && params.activeModel !== null) {
        const targetModelId = params.activeModel.id;
        setUltraAccessConfirmed(true);
        params.setSelectedEffectByModel((prev) => ({ ...prev, [targetModelId]: 'ultra' }));
      }
      if (params.onDelegateFullAccess !== undefined) {
        params.onDelegateFullAccess();
      } else if (triggerKind === 'shield') {
        params.onCycleApprovalMode();
      }
    },
  };
}

export interface UseComposerOrchestrationStateParams {
  readonly approvalMode: ApprovalMode;
  readonly executionModeProp: ComposerExecutionMode | undefined;
  readonly dagAgentCountProp: number | undefined;
  readonly modelMode: ExecutionModelModeControl | undefined;
  readonly modelAvailability: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly excludedModelIdsProp: readonly string[] | undefined;
  readonly onChangeExcludedModelIds: ((next: readonly string[]) => void) | undefined;
  readonly agentSlotsProp: readonly ComposerAgentSlotSpec[] | undefined;
  readonly onChangeAgentSlots: ((next: readonly ComposerAgentSlotSpec[]) => void) | undefined;
  readonly enableUiMockupsProp: boolean | undefined;
  readonly onToggleUiMockups: (() => void) | undefined;
  readonly onChangeExecutionMode: ((mode: ComposerExecutionMode) => void) | undefined;
  readonly onChangeDagAgentCount: ((count: number) => void) | undefined;
  readonly profiles: readonly AgentProfileView[];
  readonly onSelectProfile: (profileId: string) => void;
  readonly onCycleApprovalMode: () => void;
  readonly onDelegateFullAccess: (() => void) | undefined;
  readonly fastModeProp: boolean | undefined;
  readonly onToggleFastMode: ((next: boolean) => void) | undefined;
  readonly onSelectionChange: ((selection: ComposerSelectionSnapshot) => void) | undefined;
}

/** Coordinates FloatingComposer execution mode, model exclusions, agent slots, fast mode, and approval state. */
export function useComposerOrchestrationState(params: UseComposerOrchestrationStateParams) {
  const modelCatalog = useModelCatalog();
  const [internalExecutionMode, setInternalExecutionMode] = useState<ComposerExecutionMode>(
    params.executionModeProp ?? 'chat',
  );
  const [internalDagAgentCount, setInternalDagAgentCount] = useState<number>(
    params.dagAgentCountProp ?? 3,
  );
  const [internalUiMockups, setInternalUiMockups] = useState(false);
  const [modeBurstKey, setModeBurstKey] = useState(0);
  const modeSelectionId = useId();
  const executionMode = params.executionModeProp ?? internalExecutionMode;
  const activeAgentCount = params.dagAgentCountProp ?? internalDagAgentCount;
  const effectiveUiMockups = params.enableUiMockupsProp ?? internalUiMockups;

  const exclusions = useComposerModelExclusions({
    modelCatalog,
    modelMode: params.modelMode,
    modelAvailability: params.modelAvailability,
    excludedModelIdsProp: params.excludedModelIdsProp,
  });

  const slots = useComposerSlotState({
    modelCatalog,
    executionMode,
    activeAgentCount,
    activeModel: exclusions.activeModel,
    activeEffect: exclusions.activeEffect,
    effectiveExcludedModelIds: exclusions.effectiveExcludedModelIds,
    agentSlotsProp: params.agentSlotsProp,
    onChangeAgentSlots: params.onChangeAgentSlots,
    onChangeDagAgentCount: params.onChangeDagAgentCount,
    setInternalDagAgentCount,
  });

  const access = useComposerAccessAndFastMode({
    activeModel: exclusions.activeModel,
    activeEffect: exclusions.activeEffect,
    approvalMode: params.approvalMode,
    profiles: params.profiles,
    fastModeProp: params.fastModeProp,
    onToggleFastMode: params.onToggleFastMode,
    onCycleApprovalMode: params.onCycleApprovalMode,
    onDelegateFullAccess: params.onDelegateFullAccess,
    onSelectProfile: params.onSelectProfile,
    onSelectionChange: params.onSelectionChange,
    setSelectedModelId: exclusions.setSelectedModelId,
    setSelectedEffectByModel: exclusions.setSelectedEffectByModel,
  });

  const commitManualExclusions = (nextExcluded: readonly string[]): void => {
    if (params.excludedModelIdsProp === undefined) exclusions.setInternalExcludedModelIds(nextExcluded);
    params.onChangeExcludedModelIds?.(nextExcluded);
    if (!modelCatalog.loaded || exclusions.effectiveSelectedModelId === null) return;
    const nextEffective = Array.from(new Set([...nextExcluded, ...exclusions.lockedExclusions]));
    const nextActive = resolveAllowedBenchmarkModel(exclusions.effectiveSelectedModelId, nextEffective, modelCatalog);
    if (nextActive.id !== exclusions.effectiveSelectedModelId) exclusions.setSelectedModelId(nextActive.id);
    const nextEffect = clampModelEffect(nextActive, exclusions.selectedEffectByModel[nextActive.id] ?? nextActive.defaultEffect);
    slots.commitAgentSlots(
      reconcileAgentSlots(slots.effectiveAgentSlots, activeAgentCount, nextActive.id, nextEffect, nextEffective, modelCatalog),
    );
  };

  const handleToggleExcludedModel = (targetModelId: string): void => {
    const next = computeNextManualExclusions({
      targetModelId,
      catalog: modelCatalog,
      manualExclusions: exclusions.manualExclusions,
      lockedExclusions: exclusions.lockedExclusions,
      effectiveExcludedModelIds: exclusions.effectiveExcludedModelIds,
    });
    if (next !== null) commitManualExclusions(next);
  };

  const handleToggleExcludedProvider = (
    _provider: ModelProviderFamilyTab,
    nextExclude: boolean,
    providerModels: readonly BenchmarkModelSpec[],
  ): void => {
    if (!modelCatalog.loaded) return;
    const batch = computeProviderExclusionBatch({
      allModels: modelCatalog.models,
      currentManualExclusions: exclusions.manualExclusions,
      lockedExcludedModelIds: exclusions.lockedExclusions,
      providerModels,
      nextExclude,
    });
    if (batch.changed && !batch.blockedByMinOne) commitManualExclusions(batch.nextManualExclusions);
  };

  const handleSelectExecutionMode = (nextMode: ComposerExecutionMode): void => {
    setInternalExecutionMode(nextMode);
    params.onChangeExecutionMode?.(nextMode);
    if (nextMode !== 'dag') return;
    if (nextMode !== executionMode) setModeBurstKey((prev) => prev + 1);
    if (params.onChangeAgentSlots !== undefined || !modelCatalog.loaded || exclusions.activeModel === null) {
      return;
    }
    slots.commitAgentSlots(
      reconcileAgentSlots(
        params.agentSlotsProp ?? slots.internalAgentSlots,
        activeAgentCount,
        exclusions.activeModel.id,
        exclusions.activeEffect,
        exclusions.effectiveExcludedModelIds,
        modelCatalog,
      ),
    );
  };

  return {
    modelCatalog,
    executionMode,
    activeAgentCount,
    effectiveUiMockups,
    modeBurstKey,
    modeSelectionId,
    handleToggleUiMockups: (): void =>
      params.onToggleUiMockups !== undefined
        ? params.onToggleUiMockups()
        : setInternalUiMockups((prev) => !prev),
    handleSelectExecutionMode,
    handleToggleExcludedModel,
    handleToggleExcludedProvider,
    exclusions,
    slots,
    access,
  };
}
