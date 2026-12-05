import {
  memo,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type SubmitEvent,
} from 'react';
import { Command } from 'cmdk';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { motion, useReducedMotion } from 'motion/react';
import type { ComposerDagTarget, ComposerSwarmAuthority } from '../../api/runComposerSwarm';
import { ComposerAgentSlotRow } from './ComposerAgentSlotRow';
import { ComposerDocumentAttachmentsBar } from './ComposerDocumentAttachmentsBar';
import {
  COMPOSER_ATTACH_DOCUMENT_ACTION_ID,
  composerFormSurfaceClassName,
  hasComposerSubmittableContent,
  mergeExpandedAttachmentIntoDraft,
  submitComposerWithAttachments,
  useComposerDocumentAttachments,
  type ComposerSubmitMeta,
} from './composerDocumentAttachments';
import type { ConsoleMediaUploader } from '../common/imageAttachments';
import { toggleSlotSubagentsByIndex } from './dagNodeSubagentSlots';
import { DagExecutionPreview } from './DagExecutionPreview';
import { ExcludedModelsPicker } from './ExcludedModelsPicker';
import {
  ExecutionModelModePicker,
  type ExecutionModelModeControl,
} from './ExecutionModelModePicker';
import { executionModelExclusions } from '../../config/executionModelMode';
import { resolveCoordinatorSelectionForExclusions } from '../../config/modelPromptSanitizer';
import {
  ElectricBoltIcon,
  ModelEffectPicker,
  type ElectricBoltIconProps,
} from './ModelEffectPicker';
import { SwarmCollaborationStage } from './SwarmCollaborationStage';
import {
  ComposerPromptTextarea,
  SwarmCoordinatorCard,
} from './SwarmComposerControls';
import { SubagentPolicyToggle } from './SubagentPolicyToggle';
import type { SkillPackageItem } from '../../api/types';
import {
  ArrowUpIcon,
  AutoSparkIcon,
  ChevronDownIcon,
  CloseIcon,
  GitBranchIcon,
  PlusIcon,
  ShieldIcon,
  StopSquareIcon,
  SwarmNodesIcon,
} from '../icons/MonolineIcons';
import type {
  AgentProfileView,
  ApprovalMode,
  ComposerSlashAction,
  WorkspaceSkillView,
} from '../types/uiModels';
import {
  formatNativeEffectTitle,
  useModelCatalog,
  type BenchmarkModelSpec,
  type ModelProviderFamilyTab,
} from '../../config/modelCatalog';
import type { ModelAvailability } from '../../config/modelAvailability';
import {
  EXECUTION_AGENT_COUNT_OPTIONS,
  applySlotRoleUpdate,
  areAllSlotsAutoSelected,
  autoAssignAgentSlots,
  buildDefaultAgentSlots,
  clampModelEffect,
  formatAgentCountTopologySummary,
  isModelExcluded,
  reconcileAgentSlots,
  resolveAllowedBenchmarkModel,
  validateDagFileHazards,
  type ComposerAgentSlotSpec,
  type ComposerSlotRole,
  type DagHazardNodeInput,
} from './orchestrationPromptBuilders';
import { APPROVAL_MODE_LABEL_KEYS } from '../../api/approvalModeStorage';
import { FullAccessConfirmModal } from '../common/FullAccessConfirmModal';
import { formatChatPromptWithUiMockupDirective } from '../common/uiMockupUtils';
import { UiMockupPillToggle } from './UiMockupPillToggle';

export { ElectricBoltIcon, type ElectricBoltIconProps };
export type { BenchmarkModelSpec, ModelProviderFamilyTab };

export type ComposerExecutionMode = 'chat' | 'dag' | 'swarm';

export interface FloatingComposerProps {
  readonly draftText: string;
  readonly activeWorkspaceName: string | null;
  readonly branchName: string;
  readonly worktreeIsolated: boolean;
  readonly approvalMode: ApprovalMode;
  readonly executionMode?: ComposerExecutionMode | undefined;
  readonly modelMode?: ExecutionModelModeControl | undefined;
  readonly modelAvailability?: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly dagAgentCount?: number | undefined;
  readonly swarmAgentCount?: number | undefined;
  readonly swarmAuthority?: ComposerSwarmAuthority | undefined;
  readonly onSwarmAuthorityChange?: ((authority: ComposerSwarmAuthority) => void) | undefined;
  readonly dagTarget?: ComposerDagTarget | undefined;
  readonly onDagTargetChange?: ((target: ComposerDagTarget) => void) | undefined;
  readonly excludedModelIds?: readonly string[] | undefined;
  readonly onChangeExcludedModelIds?: ((next: readonly string[]) => void) | undefined;
  readonly agentSlots?: readonly ComposerAgentSlotSpec[] | undefined;
  readonly onChangeAgentSlots?: ((next: readonly ComposerAgentSlotSpec[]) => void) | undefined;
  readonly equippedSkillIds: readonly string[];
  readonly skills: readonly WorkspaceSkillView[];
  readonly skillPackages?: readonly SkillPackageItem[] | undefined;
  readonly profiles: readonly AgentProfileView[];
  readonly selectedProfileId: string | null;
  readonly isSubmitting: boolean;
  readonly mutationsLocked: boolean;
  readonly onChangeDraftText: (nextText: string) => void;
  readonly onToggleWorktree: (isolated: boolean) => void;
  readonly enableUiMockups?: boolean | undefined;
  readonly onToggleUiMockups?: (() => void) | undefined;
  readonly onCycleApprovalMode: () => void;
  readonly onDelegateFullAccess?: (() => void) | undefined;
  readonly onChangeExecutionMode?: ((mode: ComposerExecutionMode) => void) | undefined;
  readonly onChangeDagAgentCount?: ((count: number) => void) | undefined;
  readonly onChangeSwarmAgentCount?: ((count: number) => void) | undefined;
  readonly onSelectProfile: (profileId: string) => void;
  readonly onAttachSkill: (skillId: string) => void;
  readonly onRemoveSkill: (skillId: string) => void;
  readonly onRunSlashAction: (actionId: string) => void;
  readonly onUploadMedia?: ConsoleMediaUploader | undefined;
  readonly onSubmitPrompt: (overridePromptText?: string, meta?: ComposerSubmitMeta) => Promise<void>;
  readonly onCancelSubmit?: (() => void) | undefined;
  /** Controlled Fast Mode. When omitted the composer keeps its own internal state. */
  readonly fastMode?: boolean | undefined;
  readonly onToggleFastMode?: ((next: boolean) => void) | undefined;
  /** Fired on mount and whenever model, provider tab, effect or Fast Mode changes. */
  readonly onSelectionChange?: ((selection: ComposerSelection) => void) | undefined;
}

export interface ComposerSelection {
  readonly modelId: string;
  readonly provider: string;
  readonly effect: string;
  readonly fastMode: boolean;
}

/** Slash actions with labels resolved for the active UI language. */
function buildSlashActions(t: TFunction): readonly ComposerSlashAction[] {
  return [
    {
      id: COMPOSER_ATTACH_DOCUMENT_ACTION_ID,
      command: 'attach',
      label: t('composer.actions.attachLabel'),
      description: t('composer.actions.attachDescription'),
    },
    { id: 'action:plan', command: 'plan', label: '/plan (/dag)', description: t('composer.actions.planDescription') },
    { id: 'action:swarm', command: 'swarm', label: '/swarm', description: t('composer.actions.swarmDescription') },
    { id: 'action:clear', command: 'clear', label: '/clear', description: t('composer.actions.clearDescription') },
  ];
}

interface TriggerMatch {
  readonly prefix: '$' | '/';
  readonly query: string;
  readonly startIndex: number;
}

function detectTrigger(text: string): TriggerMatch | null {
  const match = /(?:^|\s)([$])([^\s]*)$|(?:^|\s)(\/)([^\s]*)$/.exec(text);
  if (match === null) {
    return null;
  }
  const fullMatch = match[0];
  const leadingWhitespaceOffset = fullMatch.startsWith(' ') || fullMatch.startsWith('\n') || fullMatch.startsWith('\t') ? 1 : 0;
  const startIndex = match.index + leadingWhitespaceOffset;
  const dollarPrefix = match[1];
  if (dollarPrefix === '$') {
    return {
      prefix: '$',
      query: match[2] ?? '',
      startIndex,
    };
  }
  const slashPrefix = match[3];
  if (slashPrefix === '/') {
    return {
      prefix: '/',
      query: match[4] ?? '',
      startIndex,
    };
  }
  return null;
}

function buildHazardNodesFromSlots(
  slots: readonly ComposerAgentSlotSpec[],
): readonly DagHazardNodeInput[] {
  if (slots.length === 0) {
    return [];
  }
  const coordinatorId = `slot-${String(slots[0]?.slotIndex ?? 1)}`;
  const workerIds = slots
    .filter((s) => s.role === 'WORKER' || s.role === 'LEADER_CANDIDATE')
    .map((s) => `slot-${String(s.slotIndex)}`);

  return slots.map((slot, idx): DagHazardNodeInput => {
    const id = `slot-${String(slot.slotIndex)}`;
    const dependencies: string[] =
      idx === 0
        ? []
        : slot.role === 'VERIFIER' && workerIds.length > 0
          ? workerIds
          : [coordinatorId];
    const writeFiles =
      slot.writeFiles !== undefined && slot.writeFiles.length > 0
        ? slot.writeFiles
        : slot.role === 'WORKER'
          ? [`src/slice-${String(slot.slotIndex)}`]
          : [];
    return {
      id,
      dependencies,
      readFiles: [],
      writeFiles,
    };
  });
}

type PopoverOption =
  | { readonly kind: 'package'; readonly value: string; readonly pkg: SkillPackageItem }
  | { readonly kind: 'skill'; readonly value: string; readonly skill: WorkspaceSkillView }
  | { readonly kind: 'action'; readonly value: string; readonly action: ComposerSlashAction };

function createChatUiMockupSubmitCallback(
  executionMode: ComposerExecutionMode,
  enableUiMockups: boolean,
  draftText: string,
  onSubmitPrompt: (overridePromptText?: string, meta?: ComposerSubmitMeta) => Promise<void>,
): (overridePromptText?: string, meta?: ComposerSubmitMeta) => Promise<void> {
  if (executionMode !== 'chat' || !enableUiMockups) {
    return onSubmitPrompt;
  }
  return async (overridePromptText?: string, meta?: ComposerSubmitMeta): Promise<void> => {
    const baseText = overridePromptText ?? draftText;
    const decorated = formatChatPromptWithUiMockupDirective(baseText);
    if (meta !== undefined) {
      await onSubmitPrompt(decorated, meta);
    } else {
      await onSubmitPrompt(decorated);
    }
  };
}

/** Codex floating bottom composer with unified `$` and `/` cmdk Skill & Action popover. */
function canSubmitComposerPrompt(params: {
  readonly catalogLoaded: boolean;
  readonly mutationsLocked: boolean;
  readonly isSubmitting: boolean;
  readonly hasModelMode: boolean;
  readonly allowedModelCount: number;
  readonly hasContent: boolean;
}): boolean {
  if (!params.catalogLoaded || params.mutationsLocked || params.isSubmitting || !params.hasContent) {
    return false;
  }
  return !params.hasModelMode || params.allowedModelCount > 0;
}

function FloatingComposerImpl({
  draftText,
  activeWorkspaceName,
  branchName,
  worktreeIsolated,
  approvalMode,
  executionMode: executionModeProp,
  modelMode,
  modelAvailability,
  dagAgentCount: dagAgentCountProp,
  swarmAgentCount: swarmAgentCountProp,
  excludedModelIds: excludedModelIdsProp,
  onChangeExcludedModelIds,
  agentSlots: agentSlotsProp,
  onChangeAgentSlots,
  equippedSkillIds,
  skills,
  skillPackages = [],
  profiles,
  isSubmitting,
  mutationsLocked,
  onChangeDraftText,
  onToggleWorktree,
  enableUiMockups: enableUiMockupsProp,
  onToggleUiMockups,
  onCycleApprovalMode,
  onDelegateFullAccess,
  onChangeExecutionMode,
  onChangeDagAgentCount,
  onChangeSwarmAgentCount,
  onSelectProfile,
  onAttachSkill,
  onRemoveSkill,
  onRunSlashAction,
  onUploadMedia,
  onSubmitPrompt,
  onCancelSubmit,
  fastMode: fastModeProp,
  onToggleFastMode,
  onSelectionChange,
}: FloatingComposerProps): ReactElement {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const documentFileInputRef = useRef<HTMLInputElement | null>(null);
  const popoverContainerRef = useRef<HTMLDivElement | null>(null);
  const plusButtonRef = useRef<HTMLButtonElement | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [dismissedForText, setDismissedForText] = useState<string | null>(null);
  const [selectedValue, setSelectedValue] = useState<string>('');
  const [internalExecutionMode, setInternalExecutionMode] = useState<ComposerExecutionMode>(
    executionModeProp ?? 'chat',
  );
  const [internalDagAgentCount, setInternalDagAgentCount] = useState<number>(
    dagAgentCountProp ?? 3,
  );
  const [internalSwarmAgentCount, setInternalSwarmAgentCount] = useState<number>(
    swarmAgentCountProp ?? 4,
  );
  const [internalUiMockups, setInternalUiMockups] = useState(false);
  const executionMode = executionModeProp ?? internalExecutionMode;
  const effectiveUiMockups = enableUiMockupsProp ?? internalUiMockups;
  const handleToggleUiMockups = (): void => {
    if (onToggleUiMockups !== undefined) {
      onToggleUiMockups();
    } else {
      setInternalUiMockups((prev) => !prev);
    }
  };
  const dagAgentCount = dagAgentCountProp ?? internalDagAgentCount;
  const swarmAgentCount = swarmAgentCountProp ?? internalSwarmAgentCount;
  const activeAgentCount = executionMode === 'dag' ? dagAgentCount : swarmAgentCount;

  const modelCatalog = useModelCatalog();
  const catalogLoaded = modelCatalog.loaded;

  // Benchmarked Codex / AGY Model & Native Effect state
  const [selectedModelId, setSelectedModelId] = useState<string | null>(null);
  const effectiveSelectedModelId = selectedModelId ?? modelCatalog.defaultModelId;
  const [selectedEffectByModel, setSelectedEffectByModel] = useState<Readonly<Record<string, string>>>({});
  const [pendingFullAccessTrigger, setPendingFullAccessTrigger] = useState<'ultra' | 'shield' | null>(null);
  const [ultraAccessConfirmed, setUltraAccessConfirmed] = useState<boolean>(
    approvalMode === 'full_access',
  );

  // Per-Agent Slots (`1..12`) & Excluded Models state (controlled or internal fallback)
  const [internalExcludedModelIds, setInternalExcludedModelIds] = useState<readonly string[]>([]);
  const manualExclusions = excludedModelIdsProp ?? internalExcludedModelIds;
  const modelModeValue = modelMode?.value;
  const lockedExclusions = useMemo(
    () => modelModeValue === undefined ? [] : executionModelExclusions(modelModeValue, []),
    [modelModeValue],
  );
  const effectiveExcludedModelIds = useMemo(
    () => [...manualExclusions, ...lockedExclusions],
    [manualExclusions, lockedExclusions],
  );
  const [excludedModelsPanelOpen, setExcludedModelsPanelOpen] = useState(false);
  const [slotsPanelOpen, setSlotsPanelOpen] = useState(true);
  const [modeBurstKey, setModeBurstKey] = useState(0);
  const reduceMotion = useReducedMotion();
  const modeSelectionId = useId();

  const resolvedActive = resolveCoordinatorSelectionForExclusions(
    effectiveSelectedModelId,
    selectedEffectByModel[effectiveSelectedModelId],
    effectiveExcludedModelIds,
    modelCatalog,
  );
  const activeModel = resolvedActive.model;
  const activeEffect = clampModelEffect(
    activeModel,
    selectedEffectByModel[activeModel.id] ?? resolvedActive.effect,
  );

  const [internalAgentSlots, setInternalAgentSlots] = useState<readonly ComposerAgentSlotSpec[]>(
    () =>
      catalogLoaded
        ? buildDefaultAgentSlots(
            activeAgentCount,
            modelCatalog.defaultModelId,
            modelCatalog.defaultModel.defaultEffect,
            effectiveExcludedModelIds,
            modelCatalog,
          )
        : [],
  );

  const effectiveAgentSlots = useMemo(
    () =>
      reconcileAgentSlots(
        agentSlotsProp ?? internalAgentSlots,
        activeAgentCount,
        activeModel.id,
        activeEffect,
        effectiveExcludedModelIds,
        modelCatalog,
      ),
    [
      activeAgentCount,
      activeEffect,
      activeModel.id,
      agentSlotsProp,
      effectiveExcludedModelIds,
      internalAgentSlots,
      modelCatalog,
    ],
  );

  const commitAgentSlots = (nextSlots: readonly ComposerAgentSlotSpec[]): void => {
    setInternalAgentSlots(nextSlots);
    onChangeAgentSlots?.(nextSlots);
  };

  const handleSelectExecutionMode = (nextMode: ComposerExecutionMode): void => {
    setInternalExecutionMode(nextMode);
    onChangeExecutionMode?.(nextMode);
    if (nextMode === 'dag' || nextMode === 'swarm') {
      if (nextMode !== executionMode) setModeBurstKey((prev) => prev + 1);
      if (onChangeAgentSlots !== undefined) return;
      const targetCount = nextMode === 'dag' ? dagAgentCount : swarmAgentCount;
      const reconciled = reconcileAgentSlots(
        agentSlotsProp ?? internalAgentSlots,
        targetCount,
        activeModel.id,
        activeEffect,
        effectiveExcludedModelIds,
      );
      commitAgentSlots(reconciled);
    }
  };

  const allSlotsAuto = areAllSlotsAutoSelected(effectiveAgentSlots);
  const isDagCoordinatorAutoMode =
    executionMode === 'dag' &&
    effectiveAgentSlots.length > 0 &&
    (effectiveAgentSlots.length === 1
      ? effectiveAgentSlots[0]?.selectionMode === 'auto'
      : effectiveAgentSlots.slice(1).every((slot) => slot.selectionMode === 'auto'));

  const handleToggleAutoAssignAllSlots = (): void => {
    if (allSlotsAuto || isDagCoordinatorAutoMode) {
      commitAgentSlots(
        effectiveAgentSlots.map((slot): ComposerAgentSlotSpec => ({
          ...slot,
          selectionMode: 'manual',
          selectionReason: undefined,
        })),
      );
      return;
    }
    commitAgentSlots(autoAssignAgentSlots(effectiveAgentSlots, effectiveExcludedModelIds));
  };

  const handleToggleSlotAutoMode = (slotIndex: number): void => {
    const toggled = effectiveAgentSlots.map((slot): ComposerAgentSlotSpec => {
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
    commitAgentSlots(
      reconcileAgentSlots(
        toggled,
        activeAgentCount,
        activeModel.id,
        activeEffect,
        effectiveExcludedModelIds,
      ),
    );
  };

  const handleSelectAgentCount = (count: number): void => {
    if (executionMode === 'dag') {
      setInternalDagAgentCount(count);
      onChangeDagAgentCount?.(count);
    } else if (executionMode === 'swarm') {
      setInternalSwarmAgentCount(count);
      onChangeSwarmAgentCount?.(count);
    }
    const nextSlots = reconcileAgentSlots(
      effectiveAgentSlots,
      count,
      activeModel.id,
      activeEffect,
      effectiveExcludedModelIds,
    );
    commitAgentSlots(nextSlots);
  };

  const handleToggleExcludedModel = (targetModelId: string): void => {
    if (!catalogLoaded || isModelExcluded(targetModelId, lockedExclusions)) return;
    const currentlyExcluded = isModelExcluded(targetModelId, effectiveExcludedModelIds);
    let nextExcluded: readonly string[];
    if (currentlyExcluded) {
      nextExcluded = manualExclusions.filter(
        (item) => item.trim().toLowerCase() !== targetModelId.trim().toLowerCase(),
      );
    } else {
      const candidateExcluded = [...manualExclusions, targetModelId];
      const remainingAllowed = modelCatalog.models.filter(
        (m) => !isModelExcluded(m.id, [...candidateExcluded, ...lockedExclusions]),
      );
      if (remainingAllowed.length === 0) {
        return;
      }
      nextExcluded = candidateExcluded;
    }

    if (excludedModelIdsProp === undefined) {
      setInternalExcludedModelIds(nextExcluded);
    }
    onChangeExcludedModelIds?.(nextExcluded);

    const nextEffectiveExclusions = [...nextExcluded, ...lockedExclusions];
    const nextActiveModel = resolveAllowedBenchmarkModel(
      effectiveSelectedModelId,
      nextEffectiveExclusions,
      modelCatalog,
    );
    if (nextActiveModel.id !== effectiveSelectedModelId) {
      setSelectedModelId(nextActiveModel.id);
    }

    const nextSlots = reconcileAgentSlots(
      effectiveAgentSlots,
      activeAgentCount,
      nextActiveModel.id,
      clampModelEffect(
        nextActiveModel,
        selectedEffectByModel[nextActiveModel.id] ?? nextActiveModel.defaultEffect,
      ),
      nextEffectiveExclusions,
      modelCatalog,
    );
    commitAgentSlots(nextSlots);
  };

  const handleUpdateSlotRole = (slotIndex: number, nextRole: ComposerSlotRole): void => {
    const updated = applySlotRoleUpdate(effectiveAgentSlots, slotIndex, nextRole);
    commitAgentSlots(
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
    const nextSlots = effectiveAgentSlots.map((slot): ComposerAgentSlotSpec => {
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
    commitAgentSlots(nextSlots);
  };

  const handleUpdateSlotEffect = (slotIndex: number, nextEffect: string): void => {
    const nextSlots = effectiveAgentSlots.map((slot): ComposerAgentSlotSpec => {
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
    commitAgentSlots(nextSlots);
  };

  const handleToggleSlotSubagents = (slotIndex: number): void => {
    commitAgentSlots(toggleSlotSubagentsByIndex(effectiveAgentSlots, slotIndex));
  };

  const dagCoordinatorSlot = effectiveAgentSlots[0];
  const dagCoordinatorModel = resolveAllowedBenchmarkModel(
    dagCoordinatorSlot?.modelId ?? activeModel.id,
    effectiveExcludedModelIds,
  );
  const dagCoordinatorEffect = clampModelEffect(
    dagCoordinatorModel,
    dagCoordinatorSlot?.effect ?? dagCoordinatorModel.defaultEffect,
  );

  const handleSelectDagAutoCoordinatorModel = (model: BenchmarkModelSpec): void => {
    const keepSingleAuto = effectiveAgentSlots.length === 1;
    commitAgentSlots(
      effectiveAgentSlots.map((slot, idx): ComposerAgentSlotSpec => {
        if (idx !== 0) {
          return slot;
        }
        return {
          ...slot,
          provider: model.provider,
          modelId: model.id,
          effect: clampModelEffect(model, slot.effect),
          selectionMode: keepSingleAuto ? 'auto' : 'manual',
          selectionReason: undefined,
        };
      }),
    );
  };

  const handleSelectDagAutoCoordinatorEffect = (nextEffect: string): void => {
    const keepSingleAuto = effectiveAgentSlots.length === 1;
    commitAgentSlots(
      effectiveAgentSlots.map((slot, idx): ComposerAgentSlotSpec => {
        if (idx !== 0) {
          return slot;
        }
        return {
          ...slot,
          effect: clampModelEffect(dagCoordinatorModel, nextEffect),
          selectionMode: keepSingleAuto ? 'auto' : 'manual',
          selectionReason: undefined,
        };
      }),
    );
  };

  const [internalFastMode, setInternalFastMode] = useState(false);
  const [sparkBurstKey, setSparkBurstKey] = useState(0);
  const fastMode = fastModeProp ?? internalFastMode;
  const fastModeControlled = fastModeProp !== undefined;

  const resetFastModeState = (): void => {
    if (!fastModeControlled) {
      setInternalFastMode(false);
    }
    if (fastMode) {
      onToggleFastMode?.(false);
    }
  };

  const handleToggleFastMode = (): void => {
    const next = !fastMode;
    if (!fastModeControlled) {
      setInternalFastMode(next);
    }
    if (next) {
      setSparkBurstKey((prev) => prev + 1);
    }
    onToggleFastMode?.(next);
  };

  const isUltraActive = activeEffect === 'ultra';
  const supportsFastMode = activeModel.supportsFastMode && executionMode !== 'swarm';
  const effectiveFastMode = supportsFastMode && fastMode;
  const isPendingFullAccessWarning = pendingFullAccessTrigger !== null;
  const allowedBenchmarkModels = modelCatalog.models.filter(
    (m) => !isModelExcluded(m.id, effectiveExcludedModelIds),
  );

  // Single source of truth: parent `approvalMode` prop always governs the shield state
  const effectiveApprovalMode: ApprovalMode = approvalMode;
  const isFullAccessActive = effectiveApprovalMode === 'full_access';

  const handleClickApprovalShield = (): void => {
    if (isFullAccessActive) {
      onCycleApprovalMode();
      return;
    }
    if (approvalMode === 'ask_for_approval') {
      setPendingFullAccessTrigger('shield');
      return;
    }
    onCycleApprovalMode();
  };

  const handleRequestEffectChange = (eff: string): void => {
    if (eff === 'ultra' && !ultraAccessConfirmed && approvalMode !== 'full_access') {
      setPendingFullAccessTrigger('ultra');
      return;
    }
    setPendingFullAccessTrigger(null);
    setSelectedEffectByModel((prev) => ({
      ...prev,
      [activeModel.id]: eff,
    }));
  };

  const handleSelectBenchmarkModel = (model: BenchmarkModelSpec): void => {
    if (model.id !== activeModel.id) {
      resetFastModeState();
    }
    setSelectedModelId(model.id);
    const matchedProfile = profiles.find(
      (p) =>
        p.preferredModel?.toLowerCase() === model.id.toLowerCase() ||
        p.displayName.toLowerCase().includes(model.displayName.toLowerCase()),
    );
    if (matchedProfile !== undefined) {
      onSelectProfile(matchedProfile.profileId);
    }
  };

  const handleResetModelEffect = (): void => {
    setPendingFullAccessTrigger(null);
    setSelectedEffectByModel((prev) => ({
      ...prev,
      [activeModel.id]: activeModel.defaultEffect,
    }));
    if (executionMode !== 'swarm') {
      resetFastModeState();
    }
  };

  const handleApproveFullAccessModal = (): void => {
    const triggerKind = pendingFullAccessTrigger;
    setPendingFullAccessTrigger(null);
    if (triggerKind === 'ultra') {
      setUltraAccessConfirmed(true);
      setSelectedEffectByModel((prev) => ({
        ...prev,
        [activeModel.id]: 'ultra',
      }));
    }
    if (onDelegateFullAccess !== undefined) {
      onDelegateFullAccess();
    } else if (triggerKind === 'shield') {
      onCycleApprovalMode();
    }
  };

  const handleRejectFullAccessModal = (): void => {
    setPendingFullAccessTrigger(null);
  };

  const onSelectionChangeRef = useRef(onSelectionChange);
  useEffect(() => {
    onSelectionChangeRef.current = onSelectionChange;
  }, [onSelectionChange]);

  useEffect(() => {
    onSelectionChangeRef.current?.({
      modelId: activeModel.id,
      provider: activeModel.provider,
      effect: activeEffect,
      fastMode: effectiveFastMode,
    });
  }, [activeModel.id, activeModel.provider, activeEffect, effectiveFastMode]);

  useEffect(() => {
    if (!manualOpen) {
      return;
    }
    const handlePointerDown = (event: PointerEvent): void => {
      const target = event.target;
      if (!(target instanceof Node)) {
        return;
      }
      const insidePopover = popoverContainerRef.current?.contains(target) ?? false;
      const onToggleButton = plusButtonRef.current?.contains(target) ?? false;
      if (!insidePopover && !onToggleButton) {
        setManualOpen(false);
      }
    };
    const handleKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setManualOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [manualOpen]);

  const trigger = detectTrigger(draftText);
  const popoverOpen =
    manualOpen || (trigger !== null && dismissedForText !== draftText);
  const filterQuery = trigger !== null ? trigger.query.trim().toLowerCase() : '';

  const matchingPackages = skillPackages.filter((pkg) => {
    if (filterQuery.length === 0) {
      return true;
    }
    return (
      pkg.packageId.toLowerCase().includes(filterQuery) ||
      pkg.displayName.toLowerCase().includes(filterQuery) ||
      pkg.description.toLowerCase().includes(filterQuery)
    );
  });

  const matchingSkills = skills.filter((skill) => {
    if (filterQuery.length === 0) {
      return true;
    }
    return (
      skill.id.toLowerCase().includes(filterQuery) ||
      skill.name.toLowerCase().includes(filterQuery) ||
      skill.description.toLowerCase().includes(filterQuery)
    );
  });

  const matchingActions = buildSlashActions(t).filter((action) => {
    if (filterQuery.length === 0) {
      return true;
    }
    return (
      action.command.toLowerCase().includes(filterQuery) ||
      action.description.toLowerCase().includes(filterQuery)
    );
  });

  const orderedOptions: readonly PopoverOption[] = [
    ...matchingPackages.map(
      (pkg): PopoverOption => ({ kind: 'package', value: `package:${pkg.packageId}`, pkg }),
    ),
    ...matchingSkills.map(
      (skill): PopoverOption => ({ kind: 'skill', value: `skill:${skill.id}`, skill }),
    ),
    ...matchingActions.map(
      (action): PopoverOption => ({ kind: 'action', value: action.id, action }),
    ),
  ];

  const activeValue =
    orderedOptions.some((opt) => opt.value === selectedValue)
      ? selectedValue
      : (orderedOptions.at(0)?.value ?? '');

  useEffect(() => {
    if (!popoverOpen || popoverContainerRef.current === null || activeValue.length === 0) {
      return;
    }
    const listEl = popoverContainerRef.current.querySelector<HTMLElement>('[cmdk-list]');
    const activeItem = popoverContainerRef.current.querySelector<HTMLElement>(
      '[data-popover-active="true"]',
    );
    if (activeItem === null) {
      return;
    }
    if (listEl !== null && listEl.clientHeight > 0) {
      const listRect = listEl.getBoundingClientRect();
      const itemRect = activeItem.getBoundingClientRect();
      if (itemRect.bottom > listRect.bottom) {
        listEl.scrollTop += itemRect.bottom - listRect.bottom + 8;
      } else if (itemRect.top < listRect.top) {
        listEl.scrollTop = Math.max(0, listEl.scrollTop - (listRect.top - itemRect.top + 8));
      }
    } else if (typeof activeItem.scrollIntoView === 'function') {
      activeItem.scrollIntoView({ block: 'nearest' });
    }
  }, [activeValue, popoverOpen]);

  const closePopoverAndStripTrigger = (): void => {
    setManualOpen(false);
    if (trigger !== null) {
      const stripped = draftText.slice(0, trigger.startIndex).trimEnd();
      const nextValue = stripped.length > 0 ? `${stripped} ` : '';
      onChangeDraftText(nextValue);
      setDismissedForText(null);
    } else {
      setDismissedForText(draftText);
    }
    inputRef.current?.focus();
  };

  const handleSelectPackage = (pkg: SkillPackageItem): void => {
    for (const sid of pkg.skillIds) {
      onAttachSkill(sid);
    }
    closePopoverAndStripTrigger();
  };

  const handleSelectSkill = (skillId: string): void => {
    onAttachSkill(skillId);
    closePopoverAndStripTrigger();
  };

  const handleSelectAction = (actionId: string): void => {
    closePopoverAndStripTrigger();
    documentAttachments.handleSlashActionOrForward(actionId, onRunSlashAction);
  };

  const handleInputKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (!popoverOpen) {
      if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
        event.preventDefault();
        event.currentTarget.form?.requestSubmit();
      }
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      setManualOpen(false);
      setDismissedForText(draftText);
      return;
    }
    if (orderedOptions.length === 0) {
      return;
    }
    const currentIndex = orderedOptions.findIndex((opt) => opt.value === activeValue);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const nextIndex = currentIndex >= 0 ? (currentIndex + 1) % orderedOptions.length : 0;
      const nextOption = orderedOptions.at(nextIndex);
      if (nextOption !== undefined) {
        setSelectedValue(nextOption.value);
      }
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      const nextIndex =
        currentIndex >= 0
          ? (currentIndex - 1 + orderedOptions.length) % orderedOptions.length
          : orderedOptions.length - 1;
      const nextOption = orderedOptions.at(nextIndex);
      if (nextOption !== undefined) {
        setSelectedValue(nextOption.value);
      }
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      const chosen = orderedOptions.find((opt) => opt.value === activeValue) ?? orderedOptions.at(0);
      if (chosen !== undefined) {
        if (chosen.kind === 'package') {
          handleSelectPackage(chosen.pkg);
        } else if (chosen.kind === 'skill') {
          handleSelectSkill(chosen.skill.id);
        } else {
          handleSelectAction(chosen.action.id);
        }
      }
    }
  };

  const documentAttachments = useComposerDocumentAttachments(
    mutationsLocked || isSubmitting,
    documentFileInputRef,
  );

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (!catalogLoaded || mutationsLocked || isSubmitting || (modelMode !== undefined && allowedBenchmarkModels.length === 0)) {
      return;
    }
    if (
      !hasComposerSubmittableContent(
        draftText,
        equippedSkillIds,
        documentAttachments.items,
        documentAttachments.images,
      )
    ) {
      return;
    }
    setManualOpen(false);
    await submitComposerWithAttachments(
      draftText,
      documentAttachments,
      createChatUiMockupSubmitCallback(
        executionMode,
        effectiveUiMockups,
        draftText,
        onSubmitPrompt,
      ),
      onUploadMedia,
    );
  };

  const canSubmit = canSubmitComposerPrompt({
    catalogLoaded,
    mutationsLocked,
    isSubmitting,
    hasModelMode: modelMode !== undefined,
    allowedModelCount: allowedBenchmarkModels.length,
    hasContent: hasComposerSubmittableContent(
      draftText,
      equippedSkillIds,
      documentAttachments.items,
      documentAttachments.images,
    ),
  });

  const dagHazardCheck = validateDagFileHazards(
    buildHazardNodesFromSlots(effectiveAgentSlots),
  );

  return (
    <div className="px-8 pb-5 pt-2 shrink-0">
      <div
        className={`relative mx-auto w-full space-y-1.5 ${executionMode === 'chat' ? 'max-w-5xl 2xl:max-w-6xl' : 'max-w-6xl 2xl:max-w-7xl'}`}
      >
        {popoverOpen ? (
          <div
            ref={popoverContainerRef}
            data-testid="unified-skill-popover"
            className="absolute left-0 bottom-full mb-2 w-96 max-w-full rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-[var(--shadow-floating)] p-1.5 z-30"
          >
            <Command
              label={t('composer.popoverLabel')}
              shouldFilter={false}
              value={activeValue}
              onValueChange={setSelectedValue}
            >
              <div className="px-2.5 py-1 text-[11px] font-mono text-[var(--muted-foreground)] border-b border-[var(--card-border)] flex items-center justify-between">
                <span>{t('composer.popoverTitle')}</span>
                {trigger !== null ? <span>trigger: {trigger.prefix}{trigger.query}</span> : null}
              </div>

              <Command.List className="max-h-64 overflow-y-auto codex-scroll py-1 space-y-1">
                {orderedOptions.length === 0 ? (
                  <Command.Empty className="px-3 py-3 text-xs text-[var(--muted-foreground)] text-center">
                    {t('composer.noMatches')}
                  </Command.Empty>
                ) : null}

                {matchingPackages.length > 0 ? (
                  <Command.Group
                    heading={t('composer.packagesHeading')}
                    className="[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-mono [&_[cmdk-group-heading]]:text-[var(--muted-foreground)]"
                  >
                    {matchingPackages.map((pkg) => {
                      const itemValue = `package:${pkg.packageId}`;
                      const isActive = activeValue === itemValue;
                      return (
                        <Command.Item
                          key={itemValue}
                          value={itemValue}
                          data-popover-active={isActive ? 'true' : 'false'}
                          onSelect={() => {
                            handleSelectPackage(pkg);
                          }}
                          className={
                            isActive
                              ? 'px-2.5 py-2 rounded-xl bg-[var(--secondary)] cursor-pointer flex items-center justify-between gap-2'
                              : 'px-2.5 py-2 rounded-xl hover:bg-[var(--secondary)] cursor-pointer flex items-center justify-between gap-2'
                          }
                        >
                          <div className="min-w-0">
                            <div className="font-mono text-xs font-semibold text-[var(--foreground)] truncate">
                              ${pkg.packageId}{' '}
                              <span className="font-normal text-[var(--muted-foreground)]">
                                · {pkg.displayName}
                              </span>
                            </div>
                            <div className="text-xs text-[var(--muted-foreground)] truncate">
                              {pkg.skillIds.map((s) => `$${s}`).join(', ')}
                            </div>
                          </div>
                          <span className="font-mono text-[11px] px-1.5 py-0.5 rounded-lg bg-[var(--card)] border border-[var(--card-border)] text-[var(--foreground)] shrink-0">
                            {pkg.skillIds.length} skills
                          </span>
                        </Command.Item>
                      );
                    })}
                  </Command.Group>
                ) : null}

                {matchingSkills.length > 0 ? (
                  <Command.Group
                    heading={t('composer.skillsHeading')}
                    className="[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-mono [&_[cmdk-group-heading]]:text-[var(--muted-foreground)]"
                  >
                    {matchingSkills.map((skill) => {
                      const itemValue = `skill:${skill.id}`;
                      const isActive = activeValue === itemValue;
                      return (
                        <Command.Item
                          key={itemValue}
                          value={itemValue}
                          data-popover-active={isActive ? 'true' : 'false'}
                          onSelect={() => {
                            handleSelectSkill(skill.id);
                          }}
                          className={
                            isActive
                              ? 'px-2.5 py-2 rounded-xl bg-[var(--secondary)] cursor-pointer flex items-center justify-between gap-2'
                              : 'px-2.5 py-2 rounded-xl hover:bg-[var(--secondary)] cursor-pointer flex items-center justify-between gap-2'
                          }
                        >
                          <div className="min-w-0">
                            <div className="font-mono text-xs font-semibold text-[var(--foreground)] truncate">
                              ${skill.id}{' '}
                              <span className="font-normal text-[var(--muted-foreground)]">
                                / {skill.id}
                              </span>
                            </div>
                            <div className="text-xs text-[var(--muted-foreground)] truncate">
                              {skill.description.length > 0 ? skill.description : skill.name}
                            </div>
                          </div>
                          <span className="font-mono text-[11px] text-[var(--muted-foreground)] shrink-0">
                            {skill.scope}
                          </span>
                        </Command.Item>
                      );
                    })}
                  </Command.Group>
                ) : null}

                {matchingActions.length > 0 ? (
                  <Command.Group
                    heading={t('composer.actionsHeading')}
                    className="[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-mono [&_[cmdk-group-heading]]:text-[var(--muted-foreground)]"
                  >
                    {matchingActions.map((action) => {
                      const isActive = activeValue === action.id;
                      return (
                        <Command.Item
                          key={action.id}
                          value={action.id}
                          data-popover-active={isActive ? 'true' : 'false'}
                          onSelect={() => {
                            handleSelectAction(action.id);
                          }}
                          className={
                            isActive
                              ? 'px-2.5 py-1.5 rounded-xl bg-[var(--secondary)] cursor-pointer flex items-center justify-between gap-2'
                              : 'px-2.5 py-1.5 rounded-xl hover:bg-[var(--secondary)] cursor-pointer flex items-center justify-between gap-2'
                          }
                        >
                          <span className="font-mono text-xs font-medium text-[var(--foreground)]">
                            {action.label}
                          </span>
                          <span className="text-xs text-[var(--muted-foreground)] truncate">
                            {action.description}
                          </span>
                        </Command.Item>
                      );
                    })}
                  </Command.Group>
                ) : null}
              </Command.List>
            </Command>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-[var(--muted-foreground)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="font-medium text-[var(--foreground)] truncate">
              {activeWorkspaceName ?? t('composer.noProject')}
            </span>
            <span className="font-mono">{branchName}</span>
            <span className="hidden sm:inline">{t('composer.onMyComputer')}</span>
          </div>

          <div
            data-testid="composer-execution-mode-bar"
            className={`flex min-w-0 flex-wrap items-center gap-2 ${executionMode === 'chat' ? '' : 'w-full'}`}
          >
            <div className="inline-flex items-center gap-0.5 p-0.5 rounded-xl bg-[var(--sidebar)] border border-[var(--card-border)] shrink-0">
              {(
                [
                  { id: 'chat', label: t('composer.mode.chat') },
                  { id: 'dag', label: t('composer.mode.dag') },
                  { id: 'swarm', label: t('composer.mode.swarm') },
                ] as const
              ).map((m) => {
                const active = executionMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={active}
                    data-execution-mode={m.id}
                  data-swarm-theme={m.id === 'swarm' ? modelModeValue ?? 'mixed' : undefined}
                    onClick={() => {
                      handleSelectExecutionMode(m.id);
                    }}
                    className="execution-mode-choice relative isolate inline-flex shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[var(--link)]"
                  >
                    {active ? (
                      <motion.span
                        {...(reduceMotion ? {} : { layoutId: modeSelectionId })}
                        initial={false}
                        transition={{ type: 'spring', stiffness: 370, damping: 34 }}
                        className="execution-mode-highlight absolute inset-0 rounded-lg"
                        aria-hidden="true"
                      />
                    ) : null}
                    <span className="execution-mode-label relative inline-flex items-center gap-1">
                      {m.id === 'dag' ? (
                        <GitBranchIcon
                          className="w-3.5 h-3.5 shrink-0"
                          active={active}
                          burstKey={active ? modeBurstKey : 0}
                        />
                      ) : null}
                      {m.id === 'swarm' ? (
                        <SwarmNodesIcon
                          className="w-3.5 h-3.5 shrink-0"
                          active={active}
                          burstKey={active ? modeBurstKey : 0}
                        />
                      ) : null}
                      <span>{m.label}</span>
                    </span>
                  </button>
                );
              })}
            </div>

            {modelMode !== undefined && executionMode !== 'chat' ? (
              <motion.div
                className="min-w-0 max-w-full"
                initial={reduceMotion ? false : { opacity: 0, x: -4 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
              >
                <ExecutionModelModePicker
                  {...modelMode}
                  scope={executionMode === 'dag' ? 'DAG' : 'Swarm'}
                  disabled={mutationsLocked || isSubmitting}
                />
              </motion.div>
            ) : null}

            {executionMode === 'dag' || executionMode === 'swarm' ? (
              <motion.div
                key={`agent-count-${executionMode}-${String(modeBurstKey)}`}
                data-testid="execution-agent-count-selector"
              data-swarm-theme={executionMode === 'swarm' ? modelModeValue ?? 'mixed' : undefined}
                initial={reduceMotion ? false : { opacity: 0, y: 3 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
                className={
                  executionMode === 'swarm'
                    ? 'swarm-emerald-subbox inline-flex flex-wrap items-center gap-1.5 px-2.5 py-0.5 rounded-xl border shrink-0'
                    : 'inline-flex flex-wrap items-center gap-1.5 px-2 py-0.5 rounded-xl bg-[var(--sidebar)] border border-[var(--card-border)] shrink-0'
                }
              >
                <span
                  className={
                    executionMode === 'swarm'
                    ? 'text-[11px] font-semibold text-[var(--swarm-ink)] whitespace-nowrap'
                      : 'text-[11px] font-semibold text-[var(--muted-foreground)] whitespace-nowrap'
                  }
                >
                  {t(executionMode === 'dag' ? 'composer.dagAgents' : 'composer.maxAgents')}
                </span>
                <div className="inline-flex flex-wrap items-center gap-0.5">
                  {EXECUTION_AGENT_COUNT_OPTIONS.map((count) => {
                    const isSelectedCount = activeAgentCount === count;
                    return (
                      <button
                        key={count}
                        type="button"
                        data-testid={`agent-count-option-${String(count)}`}
                        aria-pressed={isSelectedCount}
                        aria-label={t('composer.agentCountAria', { count })}
                        onClick={() => {
                          handleSelectAgentCount(count);
                        }}
                        className={
                          isSelectedCount && executionMode === 'swarm'
                          ? 'px-1.5 py-0.5 rounded-lg bg-[var(--swarm-ink)] text-[var(--primary-foreground)] text-[11px] font-bold tabular-nums transition-colors duration-150 motion-reduce:transition-none'
                            : isSelectedCount
                              ? 'px-1.5 py-0.5 rounded-lg bg-[var(--foreground)] text-[var(--background)] text-[11px] font-bold tabular-nums transition-colors duration-150'
                              : 'px-1.5 py-0.5 rounded-lg text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] text-[11px] font-medium tabular-nums transition-colors duration-150'
                        }
                      >
                        {t('composer.agentCount', { count })}
                      </button>
                    );
                  })}
                </div>
                <span
                  data-testid="agent-count-topology-summary"
                  className={
                    executionMode === 'swarm'
                      ? 'px-1.5 py-0.5 rounded-lg bg-[var(--card)]/85 font-mono text-[11px] font-semibold text-[var(--swarm-ink)] whitespace-nowrap'
                      : 'px-1.5 py-0.5 rounded-lg bg-[var(--secondary)] font-mono text-[11px] text-[var(--foreground)] whitespace-nowrap'
                  }
                >
                  {formatAgentCountTopologySummary(executionMode, activeAgentCount)}
                </span>
              </motion.div>
            ) : null}

            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none whitespace-nowrap shrink-0">
              <input
                type="checkbox"
                checked={worktreeIsolated}
                onChange={(event) => {
                  onToggleWorktree(event.target.checked);
                }}
                className="accent-[var(--foreground)]"
              />
              <span>{t('composer.worktreeIsolated')}</span>
            </label>
          </div>
        </div>

        <form
          key={executionMode === 'swarm' ? `swarm-form-${String(modeBurstKey)}` : 'default-form'}
          data-swarm={executionMode === 'swarm' ? 'true' : 'false'}
        data-swarm-theme={executionMode === 'swarm' ? modelModeValue ?? 'mixed' : undefined}
          onSubmit={(event) => {
            void handleSubmit(event);
          }}
          onDragOver={documentAttachments.handleDragOver}
          onDragLeave={documentAttachments.handleDragLeave}
          onDrop={documentAttachments.handleDrop}
          onPaste={documentAttachments.handlePaste}
          data-execution-mode={executionMode}
          className={composerFormSurfaceClassName(documentAttachments.isDragOver)}
        >
          {modelMode !== undefined && allowedBenchmarkModels.length === 0 ? (
            <p role="status" className="text-xs text-[var(--error)]">{t('composer.noAllowedModels')}</p>
          ) : null}
        {/* Swarm preview and coordinator selection */}
          {executionMode === 'swarm' ? (
            <motion.div
              key={`composer-slots-bar-swarm-${String(modeBurstKey)}`}
              data-testid="composer-agent-slots-bar"
              data-mode-motion="swarm"
              initial={reduceMotion ? false : { opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.34, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-2.5"
            >
              <SwarmCollaborationStage
                maxAgents={swarmAgentCount}
                mode={modelModeValue}
                burstKey={modeBurstKey}
                rightAction={
                  <div className="inline-flex items-center gap-1.5">
                    <span
                      data-testid="composer-swarm-quorum-badge"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--card)]/90 border border-[var(--swarm-border)] text-[var(--swarm-ink)] font-mono text-[11px] font-semibold"
                    >
                      <SwarmNodesIcon
                        className="w-3.5 h-3.5 shrink-0"
                        active
                        burstKey={modeBurstKey}
                      />
                      <span>{t('composer.swarmBoardBadge')}</span>
                    </span>

                    <button
                      type="button"
                      data-testid="composer-excluded-models-toggle"
                      aria-expanded={excludedModelsPanelOpen}
                      onClick={() => {
                        setExcludedModelsPanelOpen((prev) => !prev);
                      }}
                      className={
                        manualExclusions.length > 0
                          ? 'inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-[var(--error)]/40 bg-[var(--error-soft)] text-[11px] font-semibold text-[var(--error)] transition-colors duration-150'
                          : 'inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-[var(--swarm-border)] bg-[var(--card)]/90 hover:bg-[var(--card)] text-[11px] text-[var(--foreground)] transition-colors duration-150'
                      }
                    >
                      <span>{t('composer.excludedModels', { count: manualExclusions.length })}</span>
                      <ChevronDownIcon className="w-3 h-3 shrink-0" />
                    </button>
                  </div>
                }
              />

              <SwarmCoordinatorCard
                swarmAgentCount={swarmAgentCount}
                activeModel={activeModel}
                activeEffect={activeEffect}
                allowedModels={allowedBenchmarkModels}
                modelAvailability={modelAvailability}
                coordinatorAllowSubagents={effectiveAgentSlots[0]?.allowSubagents === true}
                suspendOutsideDismiss={isPendingFullAccessWarning}
                disabled={mutationsLocked || isSubmitting}
                onToggleCoordinatorSubagents={() => {
                  handleToggleSlotSubagents(effectiveAgentSlots[0]?.slotIndex ?? 1);
                }}
                onSelectModel={handleSelectBenchmarkModel}
                onRequestEffectChange={handleRequestEffectChange}
                onResetEffect={handleResetModelEffect}
                onPopoverClose={() => {
                  setPendingFullAccessTrigger(null);
                }}
              />

              {excludedModelsPanelOpen ? (
                <motion.div
                  data-testid="composer-excluded-models-panel"
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  className="p-2.5 rounded-xl border border-[var(--card-border)] bg-[var(--card)] space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--muted-foreground)]">
                    <span>{t('composer.excludedSwarmHint')}</span>
                    <span className="tabular-nums shrink-0">
                      {t('composer.allowedCount', { allowed: allowedBenchmarkModels.length, total: modelCatalog.models.length })}
                    </span>
                  </div>
                  <ExcludedModelsPicker
                    excludedModelIds={effectiveExcludedModelIds}
                    lockedExcludedModelIds={lockedExclusions}
                    onToggleModel={(model) => {
                      handleToggleExcludedModel(model.id);
                    }}
                    chipTestIdPrefix="composer-exclude-model-"
                    groupTestIdPrefix="composer-excluded-models-group"
                    disabled={mutationsLocked || isSubmitting}
                    variant="compact"
                    surfaceTone="sidebar"
                  />
                </motion.div>
              ) : null}
            </motion.div>
          ) : null}

          {/* DAG Mode: 1..12 Per-Agent Slot & Excluded Model Configurator + Heterarchy DAG Harness Badge */}
          {executionMode === 'dag' ? (
            <motion.div
              key={`composer-slots-bar-dag-${String(modeBurstKey)}`}
              data-testid="composer-agent-slots-bar"
              data-mode-motion="dag"
              initial={reduceMotion ? false : { opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.34, ease: [0.16, 1, 0.3, 1] }}
              className="dag-mode-wave-surface p-2.5 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] space-y-2"
            >
              <DagExecutionPreview />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    data-testid="composer-dag-hazard-badge"
                    className={
                      dagHazardCheck.valid
                        ? 'inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--link-soft)] text-[var(--link)] font-mono text-[11px] font-semibold'
                        : 'inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--error-soft)] text-[var(--error)] font-mono text-[11px] font-semibold'
                    }
                  >
                    <GitBranchIcon
                      className="w-3.5 h-3.5 shrink-0"
                      active
                      burstKey={modeBurstKey}
                    />
                    <span>
                      {dagHazardCheck.valid
                        ? t('composer.dagHazardFree', { waves: dagHazardCheck.waves.length })
                        : t('composer.dagHazardConflicts', { count: dagHazardCheck.hazards.length })}
                    </span>
                  </span>

                  <span className="px-2 py-0.5 rounded-lg bg-[var(--card)] border border-[var(--card-border)] text-[11px] text-[var(--muted-foreground)]">
                    {t('composer.forgeLeaseAuto')}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="composer-excluded-models-toggle"
                    aria-expanded={excludedModelsPanelOpen}
                    onClick={() => {
                      setExcludedModelsPanelOpen((prev) => !prev);
                    }}
                    className={
                      manualExclusions.length > 0
                        ? 'inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-[var(--error)]/40 bg-[var(--error-soft)] text-[11px] font-semibold text-[var(--error)] transition-colors duration-150'
                        : 'inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-[var(--card-border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[11px] text-[var(--foreground)] transition-colors duration-150'
                    }
                  >
                    <span>{t('composer.excludedModels', { count: manualExclusions.length })}</span>
                    <ChevronDownIcon className="w-3 h-3 shrink-0" />
                  </button>

                  <button
                    type="button"
                    data-testid="composer-agent-slots-toggle"
                    aria-expanded={slotsPanelOpen}
                    onClick={() => {
                      setSlotsPanelOpen((prev) => !prev);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-[var(--card-border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[11px] text-[var(--foreground)] transition-colors duration-150"
                  >
                    <span>{t('composer.slotSettings', { count: effectiveAgentSlots.length })}</span>
                    <ChevronDownIcon className="w-3 h-3 shrink-0" />
                  </button>
                </div>
              </div>

              {excludedModelsPanelOpen ? (
                <motion.div
                  data-testid="composer-excluded-models-panel"
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  className="p-2.5 rounded-xl border border-[var(--card-border)] bg-[var(--card)] space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--muted-foreground)]">
                    <span>{t('composer.excludedDagHint')}</span>
                    <span className="tabular-nums shrink-0">
                      {t('composer.allowedCount', { allowed: allowedBenchmarkModels.length, total: modelCatalog.models.length })}
                    </span>
                  </div>
                  <ExcludedModelsPicker
                    excludedModelIds={effectiveExcludedModelIds}
                    lockedExcludedModelIds={lockedExclusions}
                    onToggleModel={(model) => {
                      handleToggleExcludedModel(model.id);
                    }}
                    chipTestIdPrefix="composer-exclude-model-"
                    groupTestIdPrefix="composer-excluded-models-group"
                    disabled={mutationsLocked || isSubmitting}
                    variant="compact"
                    surfaceTone="sidebar"
                  />
                </motion.div>
              ) : null}

              {slotsPanelOpen ? (
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-1.5 px-1">
                    <span className="text-[11px] text-[var(--muted-foreground)]">
                      {t(isDagCoordinatorAutoMode ? 'composer.dagAutoHint' : 'composer.dagManualHint')}
                    </span>
                    <button
                      type="button"
                      data-testid="composer-slots-auto-select-btn"
                      aria-pressed={isDagCoordinatorAutoMode || allSlotsAuto}
                      disabled={mutationsLocked || isSubmitting}
                      onClick={handleToggleAutoAssignAllSlots}
                      className={
                        isDagCoordinatorAutoMode || allSlotsAuto
                          ? 'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--foreground)] text-[var(--background)] font-mono text-[11px] font-semibold transition-colors duration-150'
                          : 'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-[var(--card-border)] bg-[var(--card)] hover:bg-[var(--secondary)] font-mono text-[11px] font-medium text-[var(--foreground)] transition-colors duration-150'
                      }
                    >
                      <AutoSparkIcon className="w-3 h-3 shrink-0" />
                      <span>{t(isDagCoordinatorAutoMode ? 'composer.manualSlots' : 'composer.autoSlots')}</span>
                    </button>
                  </div>

                  {isDagCoordinatorAutoMode ? (
                    <div
                      data-testid="composer-dag-coordinator-card"
                      className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-[var(--card-border)] bg-[var(--card)]"
                    >
                      <div className="flex-1 min-w-0 space-y-0.5">
                        <div className="text-sm font-semibold text-[var(--foreground)]">{t('composer.pickCoordinator')}</div>
                        <p className="text-[11px] text-[var(--muted-foreground)] leading-snug">
                          {t('composer.coordinatorAutoHint', { count: effectiveAgentSlots.length })}
                        </p>
                      </div>

                      <div className="inline-flex flex-wrap items-center gap-2 shrink-0">
                        <SubagentPolicyToggle
                          role="COORDINATOR"
                          enabled={dagCoordinatorSlot?.allowSubagents === true}
                          disabled={mutationsLocked || isSubmitting}
                          size="sm"
                          testId="dag-coordinator-subagents-toggle"
                          ariaLabel={t('composer.dagCoordinatorSubagents')}
                          onToggle={() => {
                            handleToggleSlotSubagents(dagCoordinatorSlot?.slotIndex ?? 1);
                          }}
                        />

                        <ModelEffectPicker
                          activeModel={dagCoordinatorModel}
                          activeEffect={dagCoordinatorEffect}
                          allowedModels={allowedBenchmarkModels}
                          modelAvailability={modelAvailability}
                          allowFastMode={false}
                          size="lg"
                          popoverPlacement="top-right"
                          testIdPrefix="dag-coordinator-"
                          triggerAriaLabel={t('composer.dagCoordinatorModel')}
                          disabled={mutationsLocked || isSubmitting}
                          onSelectModel={handleSelectDagAutoCoordinatorModel}
                          onRequestEffectChange={handleSelectDagAutoCoordinatorEffect}
                          onResetEffect={() => {
                            handleSelectDagAutoCoordinatorEffect(dagCoordinatorModel.defaultEffect);
                          }}
                        />
                      </div>
                    </div>
                  ) : (
                    <div
                      data-testid="composer-agent-slots-list"
                      className="max-h-44 overflow-y-auto codex-scroll space-y-1 pr-0.5"
                    >
                      {effectiveAgentSlots.map((slot, rowIdx) => (
                        <ComposerAgentSlotRow
                          key={slot.slotIndex}
                          slot={slot}
                          rowIdx={rowIdx}
                          allowedModels={allowedBenchmarkModels}
                          effectiveExcludedModelIds={effectiveExcludedModelIds}
                          disabled={mutationsLocked || isSubmitting}
                          onToggleAuto={handleToggleSlotAutoMode}
                          onChangeRole={handleUpdateSlotRole}
                          onChangeModel={handleUpdateSlotModel}
                          onChangeEffect={handleUpdateSlotEffect}
                          onToggleSubagents={handleToggleSlotSubagents}
                        />
                      ))}
                    </div>
                  )}
                </div>
              ) : null}
            </motion.div>
          ) : null}

          {equippedSkillIds.length > 0 ? (
            <div className="flex items-center gap-1.5 flex-wrap">
              {equippedSkillIds.map((skillId) => (
                <span
                  key={skillId}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--secondary)] font-mono text-xs text-[var(--foreground)]"
                >
                  <span>${skillId}</span>
                  <button
                    type="button"
                    onClick={() => {
                      onRemoveSkill(skillId);
                    }}
                    aria-label={t('composer.removeSkill', { skill: skillId })}
                    className="text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                  >
                    <CloseIcon className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          ) : null}

          <ComposerDocumentAttachmentsBar
            fileInputRef={documentFileInputRef}
            items={documentAttachments.items}
            images={documentAttachments.images}
            error={documentAttachments.error}
            isDragOver={documentAttachments.isDragOver}
            disabled={mutationsLocked || isSubmitting}
            onFileInputChange={documentAttachments.handleFileInputChange}
            onRemoveItem={documentAttachments.removeItem}
            onExpandItemToTextField={(doc) => {
              onChangeDraftText(mergeExpandedAttachmentIntoDraft(draftText, doc.content));
              documentAttachments.removeItem(doc.id);
            }}
            onRemoveImage={documentAttachments.removeImage}
            onDismissError={documentAttachments.dismissError}
          />

          <ComposerPromptTextarea
            textareaRef={inputRef}
            value={draftText}
            executionMode={executionMode}
            activeAgentCount={activeAgentCount}
            swarmAgentCount={swarmAgentCount}
            onChange={(nextValue) => {
              setDismissedForText(null);
              onChangeDraftText(nextValue);
            }}
            onKeyDown={handleInputKeyDown}
            onPaste={documentAttachments.handlePaste}
          />

          <div className="flex items-center justify-between pt-0.5 gap-2">
            <div className="flex items-center gap-1.5 text-[var(--muted-foreground)]">
              <button
                ref={plusButtonRef}
                type="button"
                onClick={() => {
                  setManualOpen((prev) => !prev);
                }}
                title={t('composer.openSkillsTitle')}
                aria-label={t('composer.openSkills')}
                aria-expanded={popoverOpen}
                className="w-7 h-7 rounded-full hover:bg-[var(--secondary)] hover:text-[var(--foreground)] flex items-center justify-center transition-colors duration-150"
              >
                <PlusIcon className="w-4 h-4" />
              </button>

              <button
                type="button"
                data-testid="approval-mode-button"
                onClick={handleClickApprovalShield}
                aria-label={t('approval.modeAria', { label: t(APPROVAL_MODE_LABEL_KEYS[effectiveApprovalMode]) })}
                data-full-access={isFullAccessActive ? 'true' : 'false'}
                data-ultra={isUltraActive ? 'true' : 'false'}
                className={
                  isFullAccessActive
                    ? 'full-access-shield-pill inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--full-access-purple-soft)] text-xs font-semibold text-[var(--full-access-purple)] transition-colors duration-150'
                    : 'inline-flex items-center gap-1.5 px-2 py-1 rounded-lg hover:bg-[var(--secondary)] hover:text-[var(--foreground)] text-xs text-[var(--muted-foreground)] transition-colors duration-150'
                }
              >
                <ShieldIcon
                  className={
                    isFullAccessActive
                      ? 'w-3.5 h-3.5 text-[var(--full-access-purple)]'
                      : effectiveApprovalMode === 'approve_for_me'
                        ? 'w-3.5 h-3.5 text-[var(--link)]'
                        : 'w-3.5 h-3.5 text-[var(--muted-foreground)]'
                  }
                />
                <span>{t(APPROVAL_MODE_LABEL_KEYS[effectiveApprovalMode])}</span>
              </button>
            </div>

            <div className="flex items-center gap-2.5">
              <FullAccessConfirmModal
                open={isPendingFullAccessWarning}
                badgeLabel={
                  pendingFullAccessTrigger === 'ultra'
                    ? t('fullAccess.ultraBadge')
                    : t('fullAccess.badge', { provider: activeModel.provider.toUpperCase() })
                }
                providerLabel={
                  activeModel.provider === 'agy'
                    ? 'Antigravity (AGY)'
                    : activeModel.provider === 'claude'
                      ? 'Claude Code'
                      : 'Codex'
                }
                onCancel={handleRejectFullAccessModal}
                onConfirm={handleApproveFullAccessModal}
              />

              {executionMode === 'chat' ? (
                <>
                  <UiMockupPillToggle
                    active={effectiveUiMockups}
                    onToggle={handleToggleUiMockups}
                    testId="composer-ui-mockup-toggle"
                    labelKey="composer.uiMockup"
                    titleKey="composer.uiMockupTitle"
                    disabled={mutationsLocked || isSubmitting}
                    compact
                  />
                  <ModelEffectPicker
                    activeModel={activeModel}
                    activeEffect={activeEffect}
                    allowedModels={allowedBenchmarkModels}
                    modelAvailability={modelAvailability}
                    allowFastMode
                    fastMode={fastMode}
                    sparkBurstKey={sparkBurstKey}
                    onToggleFastMode={handleToggleFastMode}
                    onSelectModel={handleSelectBenchmarkModel}
                    onRequestEffectChange={handleRequestEffectChange}
                    onResetEffect={handleResetModelEffect}
                    onPopoverClose={() => {
                      setPendingFullAccessTrigger(null);
                    }}
                    suspendOutsideDismiss={isPendingFullAccessWarning}
                    disabled={!catalogLoaded}
                    size="md"
                    popoverPlacement="top-right"
                    testIdPrefix=""
                  />
                </>
              ) : executionMode === 'swarm' ? (
                <span className="font-mono text-[11px] text-[var(--muted-foreground)] whitespace-nowrap">
                  Coordinator · {activeModel.displayName} ({formatNativeEffectTitle(activeEffect)})
                </span>
              ) : null}

              <ComposerSubmitOrStopButton
                isSubmitting={isSubmitting}
                canSubmit={canSubmit}
                catalogLoaded={catalogLoaded}
                executionMode={executionMode}
                onCancelSubmit={onCancelSubmit}
                stopLabel={t('composer.stop')}
                sendLabel={t('composer.send')}
                catalogLoadingTitle={t('gateway.catalogLoading')}
              />
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

function ComposerSubmitOrStopButton({
  isSubmitting,
  canSubmit,
  catalogLoaded,
  executionMode,
  onCancelSubmit,
  stopLabel,
  sendLabel,
  catalogLoadingTitle,
}: {
  readonly isSubmitting: boolean;
  readonly canSubmit: boolean;
  readonly catalogLoaded: boolean;
  readonly executionMode: ComposerExecutionMode;
  readonly onCancelSubmit: (() => void) | undefined;
  readonly stopLabel: string;
  readonly sendLabel: string;
  readonly catalogLoadingTitle: string;
}): ReactElement {
  if (isSubmitting && onCancelSubmit !== undefined) {
    return (
      <button
        type="button"
        data-testid="composer-stop-button"
        onClick={onCancelSubmit}
        aria-label={stopLabel}
        title={stopLabel}
        className="w-7 h-7 rounded-full bg-[var(--error)] text-white flex items-center justify-center hover:opacity-90 transition-opacity duration-150"
      >
        <StopSquareIcon className="w-3.5 h-3.5" />
      </button>
    );
  }
  return (
    <button
      type="submit"
      disabled={!canSubmit}
      aria-label={sendLabel}
      title={catalogLoaded ? undefined : catalogLoadingTitle}
      className={
        executionMode === 'swarm'
          ? 'w-7 h-7 rounded-full bg-[var(--swarm-ink)] text-[var(--primary-foreground)] flex items-center justify-center disabled:opacity-35 hover:opacity-90 transition-colors duration-150 motion-reduce:transition-none'
          : 'w-7 h-7 rounded-full bg-[var(--foreground)] text-[var(--background)] flex items-center justify-center disabled:opacity-35 hover:opacity-90 transition-opacity duration-150'
      }
    >
      <ArrowUpIcon className="w-4 h-4" />
    </button>
  );
}

export const FloatingComposer = memo(FloatingComposerImpl);
