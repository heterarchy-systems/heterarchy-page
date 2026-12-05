import {
  memo,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type Ref,
} from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { triggerDesktopNotification } from '../../api/desktopNotifications';
import { GatewayHttpError } from '../../api/gatewayClient';
import {
  defaultDiscussionPersonaAssignmentsStore,
  useDiscussionPersonaAssignments,
} from '../../stores/discussionPersonaAssignmentsStore';
import type {
  CliSettingsResponse,
  DiscussionAdrDraftResponse,
  DiscussionAdrReceipt,
  DiscussionAppliedPersonas,
  DiscussionCompactionItem,
  DiscussionContextPreset,
  DiscussionEpochCompletion,
  DiscussionInterventionReceipt,
  DiscussionMultipartySessionFields,
  DiscussionPendingExtension,
  DiscussionPersonaItem,
  DiscussionPlanHandoffResponse,
  DiscussionPlanHandoffStreamFrame,
  DiscussionPlanHistoryItem,
  DiscussionRequestedPersonas,
  DiscussionSessionResponse,
  DiscussionSourceSnippetResponse,
  DiscussionStreamFrame,
  ModeratorSystemPromptItem,
  PlanDiscussionHandoffRequest,
  ResumeDiscussionSessionRequest,
  SkillPackageItem,
  SubmitDiscussionInterventionOptions,
  UpsertDiscussionPersonaRequest,
  VerifyDiscussionCitationsRequest,
  VerifyDiscussionCitationsResponse,
} from '../../api/types';
import type { DiscussionRightTabId } from '../workspace/discussionPaneHelpers';
import type { DiscussionCitationPreviewParams } from '../workspace/DiscussionSourcesAndRecordsTabContent';
import type { CliQuotaUsage } from '../../api/useCliQuotaUsage';
import {
  buildModelAvailabilityMap,
  buildQuotaGroupSummaries,
  pickReplacementUsableModel,
  type ModelAvailability,
} from '../../config/modelAvailability';
import {
  findBenchmarkModelByIdOrName,
  formatNativeEffectTitle,
  useModelCatalog,
  type BenchmarkModelSpec,
  type ModelCatalogSnapshot,
} from '../../config/modelCatalog';
import { currentLocale, i18n } from '../../i18n';
import { TW_BTN_PRIMARY } from '../../styles/twTokens';
import { ModelCatalogLoadingPlaceholder } from '../common/ModelCatalogLoadingPlaceholder';
import {
  ArrowRightIcon,
  CloseIcon,
  ImageIcon,
  SkillsLayersIcon,
} from '../icons/MonolineIcons';
import {
  composePromptWithUploadedImages,
  extractUploadedImagePaths,
  uploadAttachedImagesOrFallback,
  useImageAttachments,
} from '../common/imageAttachments';
import { DiscussionImageAttachmentsBar } from './DiscussionImageAttachmentsBar';
import { PastedDocumentCardsStrip } from './ComposerDocumentAttachmentsBar';
import { composePromptWithAttachedDocuments, mergeExpandedAttachmentIntoDraft, usePastedTextAttachments } from './composerDocumentAttachments';
import type { AgentProfileView, WorkspaceSkillView } from '../types/uiModels';
import type { PlanExecutionStatusIndex } from './planExecutionStatus';
import {
  DiscussionArenaView,
  type DiscussionPostConclusionMode,
  type DiscussionStepLiveTrace,
} from './DiscussionArenaView';
import { deriveConciseDiscussionTitle } from './discussionArenaPresentation';
import {
  DiscussionHandoffPanel,
  type DiscussionHandoffDefaults,
  type DiscussionHandoffLocalSnapshot,
  type DiscussionHandoffStage,
  type DiscussionPlannedExecutionPayload,
} from './DiscussionHandoffPanel';
import type {
  DiscussionPlanningProgress,
  DiscussionPlanningTrace,
} from './DiscussionLivePlanningInspector';
import {
  DiscussionLongTermMemoryFlow,
  type AdrDraftEditsSnapshot,
} from './DiscussionLongTermMemoryFlow';
import { DiscussionForkModal, DiscussionSourcePreviewDrawer } from './DiscussionModals';
import { DiscussionCouncilSetupView } from './DiscussionCouncilSetupView';
import { UiMockupPillToggle } from './UiMockupPillToggle';
import { collectAvailablePhaseIds } from './discussionMultipartyConfig';
import {
  buildCreateTriadRequestFields,
  buildForkSessionRequestPayload,
  extractActiveMetaFromResponse,
  extractIncompatibleResumeError,
  extractV2MetaFromResponse,
  extractV2MetaFromSnapshot,
  mergeV2MetaForSnapshot,
  resolveDiscussionContextPreset,
  resolveLatestTurnSeq,
  resolveSnapshotBooleanOptionFields,
  useModeratorSystemPromptsCatalog,
  type ActiveSessionMeta,
  type DiscussionSessionV2Meta,
  type IncompatibleResumeErrorInfo,
} from './discussionRoomMultipartyHelpers';
import { resolveExactPackApplication } from './discussionPackApply';
import { resolvePersonaDefaultBinding } from './discussionSeatProfileBinding';
import {
  executeDiscussionStop,
  resolveEffectiveDiscussionStartedAtMs,
} from './discussionStopHelpers';
import { createDefaultDiscussionAssistants, resolveAssistantsOrDefault, spreadOptionalAssistants, updateSeatAssistantCount, updateSeatAssistantEffect, updateSeatAssistantModel, updateSeatAssistantSkills, type DiscussionAssistantCount, type DiscussionAssistantsMap, type DiscussionDebaterRole } from './discussionAssistantConfig';
import { clampModelEffect } from './orchestrationPromptBuilders';
import {
  collectLiveActivities,
  harnessStepsToStepSpecs,
  sessionToActiveStep,
  sessionToActiveSteps,
  sessionToRequest,
  sessionToResult,
  sessionToStepSpecs,
  sessionToTurns,
  toCreateDiscussionSessionRequest,
  toWireDiscussionModels,
  type ConsoleChatLiveEvent,
  type DiscussionActiveStep,
  type DiscussionHarnessTemplate,
  type DiscussionParticipantRole,
  type DiscussionReasoningEntry,
  type DiscussionRequest,
  type DiscussionResult,
  type DiscussionRole,
  type DiscussionRoomClient,
  type DiscussionStepSpec,
  type DiscussionTurn,
} from './runDiscussion';

export type {
  DiscussionActiveStep,
  DiscussionHandoffDefaults,
  DiscussionHandoffStage,
  DiscussionParticipantRole,
  DiscussionPlannedExecutionPayload,
  DiscussionRequest,
  DiscussionResult,
  DiscussionRole,
  DiscussionRoomClient,
  DiscussionStepSpec,
  DiscussionTurn,
};

const DEFAULT_HANDOFF_DEFAULTS: DiscussionHandoffDefaults = {
  dagModelMode: 'mixed',
  swarmModelMode: 'mixed',
  dagAgentCount: 3,
  swarmAgentCount: 3,
  worktreeIsolated: true,
  dagExcludedModelIds: [],
  swarmExcludedModelIds: [],
  dagAgentSlots: [],
  swarmAgentSlots: [],
  approvalMode: 'approve_for_me',
  selectedProfileId: null,
};

function buildDefaultDiscussionEffects(
  catalog: ModelCatalogSnapshot,
): Readonly<Record<DiscussionParticipantRole, string>> {
  return {
    a: catalog.discussionSeatDefaults.a.defaultEffect,
    moderator: catalog.discussionSeatDefaults.moderator.defaultEffect,
    b: catalog.discussionSeatDefaults.b.defaultEffect,
  };
}

const DEFAULT_SEAT_PROFILE_IDS: Readonly<Record<DiscussionParticipantRole, string | null>> = {
  a: null,
  moderator: null,
  b: null,
};

type DiscussionState =
  | { readonly kind: 'idle'; readonly notice?: string | undefined }
  | {
      readonly kind: 'running';
      readonly sessionId: string | null;
      readonly request: DiscussionRequest;
      readonly steps: readonly DiscussionStepSpec[];
      readonly turns: readonly DiscussionTurn[];
      readonly liveEvents: readonly ConsoleChatLiveEvent[];
      readonly liveEventsByStep: Readonly<Record<number, readonly ConsoleChatLiveEvent[]>>;
      readonly startedAtMs: number;
      readonly stepStartedAtMs: number;
      readonly activeStep: DiscussionActiveStep;
      readonly activeSteps: readonly DiscussionActiveStep[];
      readonly roundCounter: number;
      readonly v2?: DiscussionSessionV2Meta | undefined;
    }
  | {
      readonly kind: 'result';
      readonly sessionId: string;
      readonly request: DiscussionRequest;
      readonly steps: readonly DiscussionStepSpec[];
      readonly result: DiscussionResult;
      readonly roundCounter: number;
      readonly v2?: DiscussionSessionV2Meta | undefined;
    }
  | {
      readonly kind: 'unavailable';
      readonly sessionId: string | null;
      readonly request: DiscussionRequest;
      readonly steps: readonly DiscussionStepSpec[];
      readonly message: string;
      readonly stoppedByUser?: boolean | undefined;
      readonly roundCounter: number;
      readonly v2?: DiscussionSessionV2Meta | undefined;
    };

export interface DiscussionSessionSnapshot extends DiscussionMultipartySessionFields {
  readonly sessionId: string;
  readonly requestId?: string | undefined;
  readonly workspaceId: string | null;
  readonly workspaceName: string | null;
  readonly workspacePath: string | null;
  readonly title: string;
  readonly goal: string;
  readonly presetId?: string | undefined;
  readonly maxRounds?: number | undefined;
  readonly enableWebSearch?: boolean | undefined;
  readonly enableUiMockups?: boolean | undefined;
  readonly contextPreset?: DiscussionContextPreset | undefined;
  readonly models: Readonly<Record<DiscussionParticipantRole, BenchmarkModelSpec>>;
  readonly effects: Readonly<Record<DiscussionParticipantRole, string>>;
  readonly assistants?: DiscussionAssistantsMap | undefined;
  readonly personas?: DiscussionAppliedPersonas | undefined;
  readonly attachedSkillIds: readonly string[];
  readonly steps: readonly DiscussionStepSpec[];
  readonly turns: readonly DiscussionTurn[];
  readonly activeStep?: DiscussionActiveStep | null | undefined;
  readonly activeSteps?: readonly DiscussionActiveStep[] | undefined;
  readonly status: 'running' | 'completed' | 'partial' | 'unavailable';
  readonly result: DiscussionResult | null;
  readonly unavailableMessage: string | null;
  readonly stoppedByUser?: boolean | undefined;
  readonly roundCounter: number;
  readonly parentSessionId?: string | null | undefined;
  readonly forkedFromTurnSeq?: number | null | undefined;
  readonly branchLabel?: string | null | undefined;
  readonly quotaExhaustedRole?: DiscussionParticipantRole | null | undefined;
  readonly adrReceipt?: DiscussionAdrReceipt | null | undefined;
  readonly compactions?: readonly DiscussionCompactionItem[] | undefined;
  readonly epochCompletions?: readonly DiscussionEpochCompletion[] | undefined;
  readonly latestCompletion?: DiscussionEpochCompletion | null | undefined;
  readonly pendingExtension?: DiscussionPendingExtension | null | undefined;
  readonly lastInterventionReceipt?: DiscussionInterventionReceipt | null | undefined;
  readonly planHistory?: readonly DiscussionPlanHistoryItem[] | undefined;
  readonly favorite?: boolean | undefined;
  readonly startedAtMs?: number | undefined;
  readonly stepStartedAtMs?: number | undefined;
  readonly updatedAtMs: number;
}

export interface DiscussionRoomHandle {
  readonly restoreSession: (session: DiscussionSessionSnapshot) => void;
  readonly scrollToTurnSeq?: ((turnSeq: number) => void) | undefined;
  readonly updateCompactions?:
    | ((sessionId: string, compactions: readonly DiscussionCompactionItem[]) => void)
    | undefined;
  readonly triggerAdrDraft?: (() => void) | undefined;
  readonly openCitationPreview?:
    | ((params: {
        readonly targetLabel: string;
        readonly relativePath: string;
        readonly startLine: number | null;
        readonly endLine: number | null;
      }) => void)
    | undefined;
}

export interface DiscussionRoomProps {
  readonly active: boolean;
  readonly activeWorkspaceId?: string | null | undefined;
  readonly activeWorkspaceName?: string | null | undefined;
  readonly activeWorkspacePath?: string | null | undefined;
  readonly newSessionNonce?: number | undefined;
  readonly controllerRef?: Ref<DiscussionRoomHandle> | undefined;
  readonly onSessionChange?: ((snapshot: DiscussionSessionSnapshot) => void) | undefined;
  readonly onClearActiveSession?: (() => void) | undefined;
  readonly skills?: readonly WorkspaceSkillView[] | undefined;
  readonly skillPackages?: readonly SkillPackageItem[] | undefined;
  readonly profiles?: readonly AgentProfileView[] | undefined;
  readonly discussionPersonas?: readonly DiscussionPersonaItem[] | undefined;
  readonly moderatorSystemPrompts?: readonly ModeratorSystemPromptItem[] | undefined;
  readonly onUpsertPersona?: ((request: UpsertDiscussionPersonaRequest) => Promise<void>) | undefined;
  readonly onDeletePersona?: ((personaId: string) => Promise<void>) | undefined;
  readonly onOpenPersonaSettings?: (() => void) | undefined;
  readonly onOpenSourcesSidebar?: (() => void) | undefined;
  readonly handoffDefaults?: DiscussionHandoffDefaults | undefined;
  readonly planExecutionStatusIndex?: PlanExecutionStatusIndex | undefined;
  readonly onLaunchPlannedExecution?:
    | ((payload: DiscussionPlannedExecutionPayload) => Promise<void>)
    | undefined;
  readonly quotaUsage?: CliQuotaUsage | undefined;
  readonly cliSettings?: CliSettingsResponse | null | undefined;
  readonly modelAvailability?: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly onRefreshAvailability?: (() => void) | undefined;
  readonly discussionClient?: DiscussionRoomClient | undefined;
  readonly focusTurnSeq?: number | null | undefined;
  readonly focusTurnNonce?: number | undefined;
  readonly allSessions?: readonly DiscussionSessionSnapshot[] | undefined;
  readonly compactionBusy?: boolean | undefined;
  readonly externalRightTabRequest?: { readonly tab: DiscussionRightTabId; readonly nonce: number } | null | undefined;
  readonly onSelectSession?: ((sessionId: string) => void) | undefined;
  readonly onCreateCompaction?: ((sessionId: string, focusNote?: string | null) => Promise<void>) | undefined;
  readonly onVerifyCitations?: ((request: VerifyDiscussionCitationsRequest, signal?: AbortSignal) => Promise<VerifyDiscussionCitationsResponse>) | undefined;
  readonly onOpenCitationPreview?: ((params: DiscussionCitationPreviewParams) => void) | undefined;
}

interface SkillTriggerMatch {
  readonly prefix: '$' | '/';
  readonly query: string;
  readonly startIndex: number;
}

function optionalImagePathsField(
  paths: readonly string[],
): { readonly imagePaths?: readonly string[] | undefined } {
  return paths.length > 0 ? { imagePaths: paths } : {};
}

function detectSkillTrigger(text: string): SkillTriggerMatch | null {
  const match = /(?:^|\s)([$])([^\s]*)$|(?:^|\s)(\/)([^\s]*)$/.exec(text);
  if (match === null) {
    return null;
  }
  const full = match[0];
  const offset = full.startsWith(' ') || full.startsWith('\n') || full.startsWith('\t') ? 1 : 0;
  const startIndex = match.index + offset;
  if (match[1] === '$') {
    return { prefix: '$', query: match[2] ?? '', startIndex };
  }
  if (match[3] === '/') {
    return { prefix: '/', query: match[4] ?? '', startIndex };
  }
  return null;
}

function formatDurationClock(elapsedMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(elapsedMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function buildFallbackActiveStep(
  steps: readonly DiscussionStepSpec[],
  models: Readonly<Record<DiscussionParticipantRole, BenchmarkModelSpec>>,
  effects: Readonly<Record<DiscussionParticipantRole, string>>,
): DiscussionActiveStep {
  const spec = steps[0];
  const role: DiscussionParticipantRole = spec?.role ?? 'moderator';
  const model = models[role];
  return {
    stepIndex: spec?.stepIndex ?? 0,
    totalSteps: Math.max(steps.length, 1),
    round: spec?.round ?? 1,
    role,
    shortLabel: spec?.shortLabel ?? i18n.t('discussionRoom.room.fallbackStepShort'),
    title: spec?.title ?? i18n.t('discussionRoom.room.fallbackStepTitle'),
    modelId: model.id,
    modelDisplayName: model.displayName,
    effect: clampModelEffect(model, effects[role]),
  };
}

function mergeStepActivities(
  existing: readonly DiscussionReasoningEntry[],
  incoming: readonly DiscussionReasoningEntry[],
): readonly DiscussionReasoningEntry[] {
  if (incoming.length === 0) {
    return existing;
  }
  const merged = [...existing];
  for (const item of incoming) {
    const exists = merged.some(
      (prev) =>
        prev.actionKind === item.actionKind &&
        prev.label === item.label &&
        prev.detail === item.detail,
    );
    if (!exists) {
      merged.push(item);
    }
  }
  return merged;
}

function isHttpNotFoundError(error: unknown): boolean {
  if (error instanceof GatewayHttpError) {
    return error.status === 404;
  }
  return typeof error === 'object' && error !== null && 'status' in error && error.status === 404;
}

function mergePlanningLiveEvent(
  events: readonly ConsoleChatLiveEvent[],
  incoming: ConsoleChatLiveEvent,
): readonly ConsoleChatLiveEvent[] {
  const existingIndex = events.findIndex(
    (ev) => ev.sequence === incoming.sequence && ev.eventType === incoming.eventType,
  );
  if (existingIndex !== -1) {
    const updated = [...events];
    updated[existingIndex] = incoming;
    return updated.slice(-40);
  }
  return [...events, incoming].slice(-40);
}

function deriveDiscussionTitle(goalText: string): string {
  return deriveConciseDiscussionTitle(undefined, goalText).title;
}

function planHistoryItemToDraft(
  sessionId: string,
  item: DiscussionPlanHistoryItem,
): DiscussionPlanHandoffResponse {
  return {
    sessionId,
    planId: item.planId,
    moderatorModel: item.moderatorModel,
    planTitle: item.planTitle,
    planPrompt: item.planPrompt,
    recommendedMode: item.recommendedMode,
    citedPaths: item.citedPaths,
    generatedAtMs: item.generatedAtMs,
  };
}

function selectNewestPlanHistoryItem(
  history: readonly DiscussionPlanHistoryItem[] | undefined,
): DiscussionPlanHistoryItem | null {
  if (history === undefined || history.length === 0) {
    return null;
  }
  let newest: DiscussionPlanHistoryItem | null = null;
  for (const entry of history) {
    if (newest === null || entry.generatedAtMs >= newest.generatedAtMs) {
      newest = entry;
    }
  }
  return newest;
}

function buildArenaIntegratedPanelProps(input: {
  readonly requestMaxRounds: number | undefined;
  readonly effectiveMaxRounds: number;
  readonly trimmedWorkspacePath: string;
  readonly contextPreset: DiscussionContextPreset;
  readonly contextBudgets: DiscussionHarnessTemplate['contextBudgets'];
  readonly stateV2: DiscussionSessionV2Meta | undefined;
  readonly discussionClient: DiscussionRoomClient | undefined;
  readonly onCreateCompaction: ((sessionId: string, focusNote?: string | null) => Promise<void>) | undefined;
  readonly onVerifyCitations: DiscussionRoomProps['onVerifyCitations'];
  readonly onOpenCitationPreview: DiscussionRoomProps['onOpenCitationPreview'];
  readonly fallbackOpenPreview: (params: DiscussionCitationPreviewParams) => void;
}): {
  readonly maxRounds: number;
  readonly activeWorkspacePath: string | null;
  readonly parentSessionId: string | null;
  readonly contextPreset: DiscussionContextPreset;
  readonly contextBudgets: DiscussionHarnessTemplate['contextBudgets'];
  readonly compactions: readonly DiscussionCompactionItem[] | undefined;
  readonly onCreateCompaction: ((sessionId: string, focusNote?: string | null) => Promise<void>) | undefined;
  readonly onVerifyCitations: DiscussionRoomProps['onVerifyCitations'];
  readonly onOpenCitationPreview: DiscussionRoomProps['onOpenCitationPreview'];
} {
  return {
    maxRounds: input.requestMaxRounds ?? input.effectiveMaxRounds,
    activeWorkspacePath: input.trimmedWorkspacePath.length > 0 ? input.trimmedWorkspacePath : null,
    parentSessionId: input.stateV2?.parentSessionId ?? null,
    contextPreset: input.contextPreset,
    contextBudgets: input.contextBudgets,
    compactions: input.stateV2?.compactions,
    onCreateCompaction:
      input.discussionClient?.createCompaction !== undefined ? input.onCreateCompaction : undefined,
    onVerifyCitations: input.onVerifyCitations ?? input.discussionClient?.verifyCitations,
    onOpenCitationPreview:
      input.discussionClient?.readSourceSnippet !== undefined
        ? (input.onOpenCitationPreview ?? input.fallbackOpenPreview)
        : undefined,
  };
}

function DiscussionRoomImpl({
  active,
  activeWorkspaceId = null,
  activeWorkspaceName = null,
  activeWorkspacePath = null,
  newSessionNonce = 0,
  controllerRef,
  onSessionChange,
  onClearActiveSession,
  skills = [],
  skillPackages = [],
  profiles = [],
  discussionPersonas,
  moderatorSystemPrompts,
  onUpsertPersona,
  onDeletePersona,
  onOpenPersonaSettings,
  onOpenSourcesSidebar,
  handoffDefaults = DEFAULT_HANDOFF_DEFAULTS,
  planExecutionStatusIndex,
  onLaunchPlannedExecution,
  quotaUsage,
  cliSettings = null,
  modelAvailability,
  onRefreshAvailability,
  discussionClient,
  focusTurnSeq = null,
  focusTurnNonce = 0,
  allSessions,
  compactionBusy = false,
  externalRightTabRequest = null,
  onSelectSession,
  onCreateCompaction,
  onVerifyCitations,
  onOpenCitationPreview,
}: DiscussionRoomProps): ReactElement {
  const { t } = useTranslation();
  const modelCatalog = useModelCatalog();
  const uiLocale = currentLocale();
  const reduceMotion = useReducedMotion() === true;
  const [goal, setGoal] = useState('');
  const [models, setModels] =
    useState<Readonly<Record<DiscussionParticipantRole, BenchmarkModelSpec>>>(
      () => modelCatalog.discussionSeatDefaults,
    );
  const [effects, setEffects] =
    useState<Readonly<Record<DiscussionParticipantRole, string>>>(() =>
      buildDefaultDiscussionEffects(modelCatalog),
    );
  const [seatProfileIds, setSeatProfileIds] =
    useState<Readonly<Record<DiscussionParticipantRole, string | null>>>(DEFAULT_SEAT_PROFILE_IDS);
  const [assistants, setAssistants] = useState<DiscussionAssistantsMap>(() =>
    createDefaultDiscussionAssistants(undefined, modelCatalog),
  );
  const [selectedMaxRoundsOverride, setSelectedMaxRoundsOverride] = useState<number | null>(null);
  const [enableWebSearch, setEnableWebSearch] = useState(true);
  const [webSearchBurstKey, setWebSearchBurstKey] = useState(0);
  const [enableUiMockups, setEnableUiMockups] = useState(false);
  const [contextPreset, setContextPreset] = useState<DiscussionContextPreset>('standard');
  const {
    seatPersonaIds: selectedPersonaIds,
    triadPersonaId: selectedTriadPersonaId,
    moderatorSkillIds,
    moderatorSystemPromptId: storedModeratorPromptId,
  } = useDiscussionPersonaAssignments();
  const selectedModeratorPromptId = storedModeratorPromptId ?? 'inquiry';
  const effectiveModeratorPrompts = useModeratorSystemPromptsCatalog(
    active,
    moderatorSystemPrompts,
    discussionClient,
  );
  const [loadedPersonasRecord, setLoadedPersonasRecord] = useState<{
    readonly client: DiscussionRoomClient;
    readonly items: readonly DiscussionPersonaItem[];
  } | null>(null);
  const [attachedSkillIds, setAttachedSkillIds] = useState<readonly string[]>([]);
  const [seatASkills, setSeatASkills] = useState<readonly string[]>([]);
  const [seatBSkills, setSeatBSkills] = useState<readonly string[]>([]);
  const [skillPopoverManualOpen, setSkillPopoverManualOpen] = useState(false);
  const [state, setState] = useState<DiscussionState>({ kind: 'idle' });
  const [copyMessage, setCopyMessage] = useState('');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [queuedInterventionCount, setQueuedInterventionCount] = useState(0);
  const [harnessRecord, setHarnessRecord] = useState<{
    readonly client: DiscussionRoomClient;
    readonly template: DiscussionHarnessTemplate;
  } | null>(null);
  const [selectedPresetId, setSelectedPresetId] = useState<string | null>(null);
  const [harnessFailure, setHarnessFailure] = useState<{
    readonly client: DiscussionRoomClient;
    readonly message: string;
  } | null>(null);
  const [harnessReloadNonce, setHarnessReloadNonce] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [resumeBusy, setResumeBusy] = useState(false);
  const [incompatibleResumeError, setIncompatibleResumeError] =
    useState<IncompatibleResumeErrorInfo | null>(null);
  const [extensionDecisionBusy, setExtensionDecisionBusy] = useState(false);
  const [forkTargetTurnSeq, setForkTargetTurnSeq] = useState<number | null>(null);
  const [forkBusy, setForkBusy] = useState(false);
  const [forkError, setForkError] = useState<string | null>(null);
  const [adrDraft, setAdrDraft] = useState<DiscussionAdrDraftResponse | null>(null);
  const [adrDraftEdits, setAdrDraftEdits] = useState<AdrDraftEditsSnapshot | null>(null);
  const [adrDraftBusy, setAdrDraftBusy] = useState(false);
  const [adrCommitBusy, setAdrCommitBusy] = useState(false);
  const [adrError, setAdrError] = useState<string | null>(null);
  const [postConclusionMode, setPostConclusionMode] =
    useState<DiscussionPostConclusionMode | null>(null);
  const [planDraft, setPlanDraft] = useState<DiscussionPlanHandoffResponse | null>(null);
  const [activePlanId, setActivePlanId] = useState<string | null>(null);
  const [handoffLocalSnapshot, setHandoffLocalSnapshot] =
    useState<DiscussionHandoffLocalSnapshot | null>(null);
  const [handoffStage, setHandoffStage] = useState<DiscussionHandoffStage>('planning_review');
  const [planningBusy, setPlanningBusy] = useState(false);
  const [planningProgress, setPlanningProgress] = useState<DiscussionPlanningProgress | null>(null);
  const [planningTrace, setPlanningTrace] = useState<DiscussionPlanningTrace | null>(null);
  const [handoffError, setHandoffError] = useState<string | null>(null);
  const stopBusyRef = useRef(false);
  const [stopBusy, setStopBusy] = useState(false);
  const [stopError, setStopError] = useState<string | null>(null);
  const [snippetDrawerOpen, setSnippetDrawerOpen] = useState(false);
  const [snippetLoading, setSnippetLoading] = useState(false);
  const [snippetError, setSnippetError] = useState<string | null>(null);
  const [snippetTargetLabel, setSnippetTargetLabel] = useState<string | null>(null);
  const [snippetData, setSnippetData] = useState<DiscussionSourceSnippetResponse | null>(null);
  const [snippetHighlightLines, setSnippetHighlightLines] = useState<{
    readonly start: number | null;
    readonly end: number | null;
  }>({ start: null, end: null });
  const [scrollTargetRequest, setScrollTargetRequest] = useState<{
    readonly turnSeq: number;
    readonly nonce: number;
  } | null>(null);

  const harness =
    discussionClient !== undefined && harnessRecord?.client === discussionClient
      ? harnessRecord.template
      : null;
  const harnessError =
    discussionClient !== undefined && harnessFailure?.client === discussionClient
      ? harnessFailure.message
      : null;
  const effectivePersonas: readonly DiscussionPersonaItem[] = useMemo(
    () =>
      discussionPersonas !== undefined
        ? discussionPersonas
        : discussionClient !== undefined && loadedPersonasRecord?.client === discussionClient
          ? loadedPersonasRecord.items
          : [],
    [discussionPersonas, discussionClient, loadedPersonasRecord],
  );
  const triadPersonas = useMemo(
    () =>
      effectivePersonas.filter(
        (persona) =>
          (persona.roleScope === 'triad' || persona.roleScope === 'pack') &&
          (persona.seats?.extraDebaters?.length ?? 0) === 0,
      ),
    [effectivePersonas],
  );
  const effectiveMaxRounds = selectedMaxRoundsOverride ?? harness?.defaultMaxRounds ?? 2;

  const viewerStreamAbortRef = useRef<AbortController | null>(null);
  const activeStreamSessionRef = useRef<string | null>(null);
  const planningAbortRef = useRef<AbortController | null>(null);
  const planningRunNonceRef = useRef(0);
  const adrDraftAbortRef = useRef<AbortController | null>(null);
  const adrDraftNonceRef = useRef(0);
  const stepActivitiesRef = useRef<Map<number, readonly DiscussionReasoningEntry[]>>(new Map());
  const isSubmittingRef = useRef(false);
  const goalInput = useRef<HTMLTextAreaElement>(null);
  const skillPickerContainerRef = useRef<HTMLDivElement>(null);
  const lastSessionNonceRef = useRef(newSessionNonce);
  const activeSessionIdRef = useRef<string | null>(null);
  const pendingRequestIdRef = useRef<string | null>(null);
  const skipNextPublishRef = useRef(false);
  const planDraftRef = useRef<DiscussionPlanHandoffResponse | null>(null);
  const dismissedPlanSessionRef = useRef<string | null>(null);
  const previousSessionStatusRef = useRef<{
    readonly sessionId: string;
    readonly status: DiscussionSessionResponse['status'];
  } | null>(null);
  const activeSessionMetaRef = useRef<ActiveSessionMeta>({});
  const onSessionChangeRef = useRef(onSessionChange);

  useEffect(() => {
    onSessionChangeRef.current = onSessionChange;
  }, [onSessionChange]);

  useEffect(() => {
    planDraftRef.current = planDraft;
  }, [planDraft]);

  const running = state.kind === 'running';
  const isArenaMode = state.kind !== 'idle';

  const resolvedAvailabilityMap = useMemo(
    () =>
      modelAvailability ??
      buildModelAvailabilityMap(
        modelCatalog.models,
        quotaUsage?.data ?? null,
        cliSettings,
        uiLocale,
      ),
    [modelAvailability, modelCatalog.models, quotaUsage?.data, cliSettings, uiLocale],
  );
  const quotaSummaries = useMemo(
    () => buildQuotaGroupSummaries(quotaUsage?.data ?? null, cliSettings, uiLocale),
    [quotaUsage?.data, cliSettings, uiLocale],
  );
  const hasKnownAvailability =
    quotaUsage?.data != null ||
    cliSettings !== null ||
    Array.from(resolvedAvailabilityMap.values()).some((item) => item.status !== 'unknown');

  const blockedSeats = useMemo(() => {
    const entries: {
      readonly label: string;
      readonly model: BenchmarkModelSpec;
      readonly availability: ModelAvailability;
    }[] = [];
    const roles: readonly DiscussionParticipantRole[] = ['a', 'moderator', 'b'];
    for (const role of roles) {
      const avail = resolvedAvailabilityMap.get(models[role].id);
      if (avail !== undefined && !avail.usable) {
        entries.push({ label: t(`discussionRoom.role.${role}`), model: models[role], availability: avail });
      }
    }
    return entries;
  }, [models, resolvedAvailabilityMap, t]);
  const hasBlockedSeats = blockedSeats.length > 0;
  const result = state.kind === 'result' ? state.result : null;
  const allTurns = useMemo(
    () => (state.kind === 'running' ? state.turns : (result?.turns ?? [])),
    [state, result],
  );
  const latestCompletionTurnSeq =
    state.kind !== 'idle' ? (state.v2?.latestCompletion?.conclusionTurnSeq ?? null) : null;
  const authoritativeConclusion =
    latestCompletionTurnSeq !== null
      ? allTurns.find((turn) => turn.turnSeq === latestCompletionTurnSeq)
      : undefined;
  const lastTurn = result?.turns.at(-1);
  const conclusion = !running
    ? (authoritativeConclusion ??
      (result?.status === 'completed' && lastTurn?.role === 'moderator' ? lastTurn : undefined))
    : undefined;

  const triggerMatch = useMemo(() => detectSkillTrigger(goal), [goal]);
  const starterImageInputRef = useRef<HTMLInputElement | null>(null);
  const starterImages = useImageAttachments(isSubmitting, starterImageInputRef);
  const starterPastedDocs = usePastedTextAttachments(isSubmitting);
  const skillPopoverOpen = !isArenaMode && (skillPopoverManualOpen || triggerMatch !== null);
  const skillFilterQuery = (triggerMatch?.query ?? '').trim().toLowerCase();

  const matchingPackages = useMemo(
    () =>
      skillPackages.filter((pkg) => {
        if (skillFilterQuery.length === 0) {
          return true;
        }
        return (
          pkg.packageId.toLowerCase().includes(skillFilterQuery) ||
          pkg.displayName.toLowerCase().includes(skillFilterQuery) ||
          pkg.skillIds.some((id) => id.toLowerCase().includes(skillFilterQuery))
        );
      }),
    [skillPackages, skillFilterQuery],
  );

  const matchingSkills = useMemo(
    () =>
      skills.filter((skill) => {
        if (skillFilterQuery.length === 0) {
          return true;
        }
        return (
          skill.id.toLowerCase().includes(skillFilterQuery) ||
          skill.name.toLowerCase().includes(skillFilterQuery) ||
          skill.description.toLowerCase().includes(skillFilterQuery)
        );
      }),
    [skills, skillFilterQuery],
  );

  function detachViewerStream(): void {
    viewerStreamAbortRef.current?.abort();
    viewerStreamAbortRef.current = null;
    activeStreamSessionRef.current = null;
  }

  function resetOverlayModals(): void {
    planningRunNonceRef.current += 1;
    planningAbortRef.current?.abort();
    planningAbortRef.current = null;
    adrDraftNonceRef.current += 1;
    adrDraftAbortRef.current?.abort();
    adrDraftAbortRef.current = null;
    setPlanningBusy(false);
    stopBusyRef.current = false;
    setStopBusy(false);
    setStopError(null);
    setPlanningProgress(null);
    setPlanningTrace(null);
    setForkTargetTurnSeq(null);
    setForkError(null);
    setIncompatibleResumeError(null);
    setAdrDraftBusy(false);
    setAdrCommitBusy(false);
    setAdrDraft(null);
    setAdrDraftEdits(null);
    setAdrError(null);
    setPostConclusionMode(null);
    setPlanDraft(null);
    setActivePlanId(null);
    setHandoffLocalSnapshot(null);
    setHandoffStage('planning_review');
    setHandoffError(null);
    setSnippetDrawerOpen(false);
    setSnippetError(null);
    setSnippetData(null);
    setScrollTargetRequest(null);
  }

  function buildStepActivitiesMap(
    session: DiscussionSessionResponse,
  ): ReadonlyMap<string, readonly DiscussionReasoningEntry[]> {
    const byJobId = new Map<string, readonly DiscussionReasoningEntry[]>();
    const matchedStepIndices = new Set<number>();
    let modelTurnIdx = 0;
    for (const turn of session.turns) {
      if (turn.role === 'human') {
        continue;
      }
      const matchedStep =
        session.steps.find(
          (step) =>
            !matchedStepIndices.has(step.stepIndex) &&
            step.role === turn.role &&
            step.round === turn.roundIndex &&
            (turn.stepLabel === null || step.shortLabel === turn.stepLabel),
        ) ?? session.steps[modelTurnIdx];
      if (matchedStep !== undefined) {
        matchedStepIndices.add(matchedStep.stepIndex);
      }
      const stepIdx = matchedStep?.stepIndex ?? modelTurnIdx;
      const entries = stepActivitiesRef.current.get(stepIdx);
      if (entries !== undefined && entries.length > 0) {
        byJobId.set(turn.jobId, entries);
      }
      modelTurnIdx += 1;
    }
    return byJobId;
  }

  function applySessionSnapshot(session: DiscussionSessionResponse): void {
    const prevStatus = previousSessionStatusRef.current;
    if (
      prevStatus !== null &&
      prevStatus.sessionId === session.sessionId &&
      prevStatus.status === 'running' &&
      session.status !== 'running'
    ) {
      if (session.status === 'completed') {
        const completion = session.latestCompletion ?? null;
        const trimmedHeadline = completion?.summaryHeadline.trim() ?? '';
        void triggerDesktopNotification(
          t('discussionRoom.room.notifyCompletedTitle'),
          trimmedHeadline.length > 0
            ? trimmedHeadline
            : t('discussionRoom.room.notifyCompletedBody', { title: session.title }),
          {
            category: 'discussion',
            tone: 'success',
            targetSessionId: session.sessionId,
            ...(completion !== null
              ? {
                  targetTurnSeq: completion.conclusionTurnSeq,
                  epochNumber: completion.epochNumber,
                  dedupeKey: `disc-epoch:${session.sessionId}:${String(completion.epochNumber)}`,
                }
              : {}),
          },
        );
      } else if (session.pendingExtension != null) {
        const extension = session.pendingExtension;
        const trimmedReason = extension.reason.trim();
        void triggerDesktopNotification(
          t('discussionRoom.room.notifyExtensionTitle'),
          trimmedReason.length > 0
            ? trimmedReason
            : t('discussionRoom.room.notifyExtensionBody', {
                title: session.title,
                rounds: String(extension.suggestedExtraRounds),
              }),
          {
            category: 'discussion',
            tone: 'info',
            targetSessionId: session.sessionId,
            epochNumber: extension.epochNumber,
            dedupeKey: `disc-ext:${session.sessionId}:${String(extension.epochNumber)}`,
          },
        );
      } else if (session.quotaExhaustedRole != null) {
        void triggerDesktopNotification(
          t('discussionRoom.room.notifyPausedTitle'),
          t('discussionRoom.room.notifyPausedBody'),
          {
            category: 'discussion',
            tone: 'warning',
            targetSessionId: session.sessionId,
          },
        );
      } else if (!session.stoppedByUser) {
        void triggerDesktopNotification(
          t('discussionRoom.room.notifyPausedTitle'),
          session.unavailableMessage !== null && session.unavailableMessage.trim().length > 0
            ? session.unavailableMessage
            : t('discussionRoom.room.notifyPausedBody'),
          {
            category: 'discussion',
            tone: 'warning',
            targetSessionId: session.sessionId,
          },
        );
      }
    }
    previousSessionStatusRef.current = {
      sessionId: session.sessionId,
      status: session.status,
    };

    if (session.activeStep !== null && session.liveEvents.length > 0) {
      const existing = stepActivitiesRef.current.get(session.activeStep.stepIndex) ?? [];
      stepActivitiesRef.current.set(
        session.activeStep.stepIndex,
        mergeStepActivities(existing, collectLiveActivities(session.liveEvents)),
      );
    }

    const request = sessionToRequest(session);
    const steps = sessionToStepSpecs(session.steps);
    const turns = sessionToTurns(session, buildStepActivitiesMap(session));
    const v2 = extractV2MetaFromResponse(session);

    activeSessionIdRef.current = session.sessionId;
    pendingRequestIdRef.current = null;
    activeSessionMetaRef.current = extractActiveMetaFromResponse(session);
    setQueuedInterventionCount(session.pendingInterventionsCount);
    setContextPreset(resolveDiscussionContextPreset(session.contextPreset));

    const newestHistoryPlan = selectNewestPlanHistoryItem(session.planHistory);
    if (
      newestHistoryPlan !== null &&
      planDraftRef.current === null &&
      dismissedPlanSessionRef.current !== session.sessionId
    ) {
      setPlanDraft(planHistoryItemToDraft(session.sessionId, newestHistoryPlan));
      setActivePlanId(newestHistoryPlan.planId);
      setPostConclusionMode((prev) => prev ?? 'planning');
    }

    if (session.status === 'running') {
      const activeStep =
        sessionToActiveStep(session) ??
        buildFallbackActiveStep(
          steps,
          request.models,
          request.effects ?? buildDefaultDiscussionEffects(modelCatalog),
        );
      const mappedActiveSteps = sessionToActiveSteps(session);
      const resolvedActiveSteps = mappedActiveSteps.length > 0 ? mappedActiveSteps : [activeStep];
      setNowMs(Date.now());
      setState((previous) => {
        const preservedByStep: Record<number, readonly ConsoleChatLiveEvent[]> =
          previous.kind === 'running' && previous.sessionId === session.sessionId
            ? { ...previous.liveEventsByStep }
            : {};
        if (session.activeStep !== null && session.liveEvents.length > 0) {
          preservedByStep[session.activeStep.stepIndex] = session.liveEvents;
        }
        return {
          kind: 'running',
          sessionId: session.sessionId,
          request,
          steps,
          turns,
          liveEvents: session.liveEvents,
          liveEventsByStep: preservedByStep,
          startedAtMs: resolveEffectiveDiscussionStartedAtMs(session.startedAtMs, session.stepStartedAtMs, session.updatedAtMs),
          stepStartedAtMs: session.stepStartedAtMs ?? session.updatedAtMs,
          activeStep,
          activeSteps: resolvedActiveSteps,
          roundCounter: session.roundCounter,
          v2,
        };
      });
      return;
    }

    if (session.status === 'unavailable') {
      setState({
        kind: 'unavailable',
        sessionId: session.sessionId,
        request,
        steps,
        message: session.unavailableMessage ?? t('discussionRoom.errors.noResult'),
        ...(session.stoppedByUser ? { stoppedByUser: true } : {}),
        roundCounter: session.roundCounter,
        v2,
      });
      return;
    }

    const mappedResult = sessionToResult(session, turns);
    if (mappedResult !== null) {
      setState({
        kind: 'result',
        sessionId: session.sessionId,
        request,
        steps,
        result: mappedResult,
        roundCounter: session.roundCounter,
        v2,
      });
    }
  }

  async function attachStream(sessionId: string): Promise<void> {
    if (discussionClient === undefined) {
      return;
    }
    detachViewerStream();
    const controller = new AbortController();
    viewerStreamAbortRef.current = controller;
    activeStreamSessionRef.current = sessionId;

    const handleFrame = (frame: DiscussionStreamFrame): void => {
      if (controller.signal.aborted || activeSessionIdRef.current !== sessionId) {
        return;
      }
      if (frame.kind === 'snapshot') {
        applySessionSnapshot(frame.session);
        return;
      }
      if (frame.kind === 'live_event') {
        if (frame.liveEvent.sessionId !== sessionId) {
          return;
        }
        const incomingActivities = collectLiveActivities([frame.liveEvent.event]);
        if (incomingActivities.length > 0) {
          const existing = stepActivitiesRef.current.get(frame.liveEvent.stepIndex) ?? [];
          stepActivitiesRef.current.set(
            frame.liveEvent.stepIndex,
            mergeStepActivities(existing, incomingActivities),
          );
        }
        setState((previous) => {
          if (previous.kind !== 'running' || previous.sessionId !== sessionId) {
            return previous;
          }
          const alreadyInGlobal = previous.liveEvents.some(
            (ev) =>
              ev.sequence === frame.liveEvent.event.sequence &&
              ev.eventType === frame.liveEvent.event.eventType,
          );
          const existingStepEvents = previous.liveEventsByStep[frame.liveEvent.stepIndex] ?? [];
          const alreadyInStep = existingStepEvents.some(
            (ev) =>
              ev.sequence === frame.liveEvent.event.sequence &&
              ev.eventType === frame.liveEvent.event.eventType,
          );
          if (alreadyInGlobal && alreadyInStep) {
            return previous;
          }
          return {
            ...previous,
            liveEvents: alreadyInGlobal
              ? previous.liveEvents
              : [...previous.liveEvents.slice(-119), frame.liveEvent.event],
            liveEventsByStep: alreadyInStep
              ? previous.liveEventsByStep
              : {
                  ...previous.liveEventsByStep,
                  [frame.liveEvent.stepIndex]: [
                    ...existingStepEvents.slice(-119),
                    frame.liveEvent.event,
                  ],
                },
          };
        });
      }
    };

    try {
      await discussionClient.streamSession(sessionId, handleFrame, controller.signal);
    } catch (error: unknown) {
      if (controller.signal.aborted || activeSessionIdRef.current !== sessionId) {
        return;
      }
      const message =
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : t('discussionRoom.errors.streamDisconnected');
      setState((previous) => {
        if (previous.kind !== 'running' || previous.sessionId !== sessionId) {
          return previous;
        }
        return {
          kind: 'unavailable',
          sessionId,
          request: previous.request,
          steps: previous.steps,
          message,
          roundCounter: previous.roundCounter,
          v2: previous.v2,
        };
      });
    } finally {
      if (viewerStreamAbortRef.current === controller) {
        viewerStreamAbortRef.current = null;
        activeStreamSessionRef.current = null;
      }
    }
  }

  useEffect(() => () => {
    viewerStreamAbortRef.current?.abort();
    viewerStreamAbortRef.current = null;
    activeStreamSessionRef.current = null;
    planningAbortRef.current?.abort();
    planningAbortRef.current = null;
    adrDraftAbortRef.current?.abort();
    adrDraftAbortRef.current = null;
  }, []);

  useEffect(() => {
    if (!active || discussionClient === undefined) {
      return undefined;
    }
    const activeClient = discussionClient;
    const controller = new AbortController();
    void activeClient
      .fetchHarness(selectedPresetId, controller.signal)
      .then((loaded) => {
        if (controller.signal.aborted) {
          return;
        }
        setHarnessRecord({ client: activeClient, template: loaded });
        setHarnessFailure(null);
        if (selectedPresetId === null) {
          setSelectedPresetId(loaded.activePresetId);
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        setHarnessFailure({
          client: activeClient,
          message:
            error instanceof Error && error.message.trim().length > 0
              ? error.message
              : i18n.t('discussionRoom.errors.harnessLoadFailed'),
        });
      });
    return () => {
      controller.abort();
    };
  }, [active, discussionClient, selectedPresetId, harnessReloadNonce]);

  useEffect(() => {
    if (
      !active ||
      discussionPersonas !== undefined ||
      discussionClient?.listPersonas === undefined
    ) {
      return undefined;
    }
    const activeClient = discussionClient;
    const listPersonasFn = discussionClient.listPersonas;
    const controller = new AbortController();
    void listPersonasFn(controller.signal)
      .then((response) => {
        if (!controller.signal.aborted) {
          setLoadedPersonasRecord({ client: activeClient, items: response.personas });
        }
      })
      .catch(() => {
        // Persona picker remains optional if persona listing fails.
      });
    return () => {
      controller.abort();
    };
  }, [active, discussionPersonas, discussionClient]);

  useEffect(() => {
    if (!running) {
      return undefined;
    }
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [running]);

  useEffect(() => {
    if (!skillPopoverOpen) {
      return undefined;
    }
    const handlePointerDown = (event: PointerEvent): void => {
      const container = skillPickerContainerRef.current;
      const target = event.target;
      if (container !== null && target instanceof Node && !container.contains(target)) {
        setSkillPopoverManualOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [skillPopoverOpen]);

  const stateSessionId = state.kind === 'idle' ? null : state.sessionId;
  const stateKind = state.kind;
  const stateRequest = state.kind === 'idle' ? null : state.request;
  const stateSteps = state.kind === 'idle' ? null : state.steps;
  const stateTurns =
    state.kind === 'running'
      ? state.turns
      : state.kind === 'result'
        ? state.result.turns
        : null;
  const stateResult = state.kind === 'result' ? state.result : null;
  const stateActiveStep = state.kind === 'running' ? state.activeStep : null;
  const stateActiveSteps = state.kind === 'running' ? state.activeSteps : undefined;
  const stateV2 = state.kind === 'idle' ? undefined : state.v2;
  const stateUnavailableMessage = state.kind === 'unavailable' ? state.message : null;
  const stateUnavailableStoppedByUser =
    state.kind === 'unavailable' ? state.stoppedByUser : undefined;
  const stateRoundCounter = state.kind === 'idle' ? 2 : state.roundCounter;

  useEffect(() => {
    if (
      stateKind === 'idle' ||
      stateSessionId === null ||
      stateRequest === null ||
      stateSteps === null
    ) {
      return;
    }

    const snapshotStatus: DiscussionSessionSnapshot['status'] =
      stateKind === 'running'
        ? 'running'
        : stateKind === 'unavailable'
          ? 'unavailable'
          : stateResult?.status === 'completed'
            ? 'completed'
            : 'partial';
    const snapshotStoppedByUser =
      stateKind === 'unavailable'
        ? stateUnavailableStoppedByUser
        : stateKind === 'result'
          ? stateResult?.stoppedByUser
          : undefined;

    const meta = activeSessionMetaRef.current;
    const effectivePersonasMeta = stateV2?.appliedPersonas ?? meta.personas;
    const effectiveParentSessionId = stateV2?.parentSessionId ?? meta.parentSessionId;
    const effectiveForkedFromTurnSeq = stateV2?.forkedFromTurnSeq ?? meta.forkedFromTurnSeq;
    const effectiveBranchLabel = stateV2?.branchLabel ?? meta.branchLabel;
    const effectiveQuotaExhaustedRole =
      stateV2?.quotaExhaustedRole ?? meta.quotaExhaustedRole ?? stateResult?.quotaExhaustedRole;
    const effectiveAdrReceipt = stateV2?.adrReceipt ?? meta.adrReceipt;
    const effectiveCompactions = stateV2?.compactions ?? meta.compactions;
    const effectiveEpochCompletions = stateV2?.epochCompletions ?? meta.epochCompletions;
    const effectiveLatestCompletion = stateV2?.latestCompletion ?? meta.latestCompletion;
    const effectivePendingExtension =
      stateV2?.pendingExtension !== undefined
        ? stateV2.pendingExtension
        : meta.pendingExtension;
    const effectiveLastInterventionReceipt =
      stateV2?.lastInterventionReceipt ?? meta.lastInterventionReceipt;
    const effectivePlanHistory = stateV2?.planHistory ?? meta.planHistory;

    const snapshot: DiscussionSessionSnapshot = {
      sessionId: stateSessionId,
      requestId: stateRequest.requestId,
      workspaceId: stateRequest.workspaceId ?? null,
      workspaceName: stateRequest.workspaceName ?? null,
      workspacePath: stateRequest.workspacePath ?? null,
      title: deriveDiscussionTitle(stateRequest.goal),
      goal: stateRequest.goal,
      ...(meta.presetId !== undefined || stateRequest.presetId !== undefined
        ? { presetId: meta.presetId ?? stateRequest.presetId ?? undefined }
        : {}),
      ...(meta.maxRounds !== undefined || stateRequest.maxRounds !== undefined
        ? { maxRounds: meta.maxRounds ?? stateRequest.maxRounds }
        : {}),
      ...resolveSnapshotBooleanOptionFields(meta, stateRequest),
      models: stateRequest.models,
      effects: {
        a: stateRequest.effects?.a ?? stateRequest.models.a.defaultEffect,
        moderator:
          stateRequest.effects?.moderator ?? stateRequest.models.moderator.defaultEffect,
        b: stateRequest.effects?.b ?? stateRequest.models.b.defaultEffect,
      },
      ...spreadOptionalAssistants(stateRequest.assistants),
      ...(effectivePersonasMeta !== undefined ? { personas: effectivePersonasMeta } : {}),
      attachedSkillIds: stateRequest.attachedSkills ?? [],
      steps: stateSteps,
      turns: stateTurns ?? [],
      activeStep: stateActiveStep,
      ...(stateActiveSteps !== undefined ? { activeSteps: stateActiveSteps } : {}),
      status: snapshotStatus,
      result: stateResult,
      unavailableMessage: stateUnavailableMessage,
      ...(snapshotStoppedByUser === true ? { stoppedByUser: true } : {}),
      roundCounter: stateRoundCounter,
      ...(effectiveParentSessionId !== undefined ? { parentSessionId: effectiveParentSessionId } : {}),
      ...(effectiveForkedFromTurnSeq !== undefined
        ? { forkedFromTurnSeq: effectiveForkedFromTurnSeq }
        : {}),
      ...(effectiveBranchLabel !== undefined ? { branchLabel: effectiveBranchLabel } : {}),
      ...(effectiveQuotaExhaustedRole !== undefined
        ? { quotaExhaustedRole: effectiveQuotaExhaustedRole }
        : {}),
      ...(effectiveAdrReceipt !== undefined ? { adrReceipt: effectiveAdrReceipt } : {}),
      ...(effectiveCompactions !== undefined ? { compactions: effectiveCompactions } : {}),
      ...(effectiveEpochCompletions !== undefined
        ? { epochCompletions: effectiveEpochCompletions }
        : {}),
      ...(effectiveLatestCompletion !== undefined
        ? { latestCompletion: effectiveLatestCompletion }
        : {}),
      ...(effectivePendingExtension !== undefined
        ? { pendingExtension: effectivePendingExtension }
        : {}),
      ...(effectiveLastInterventionReceipt !== undefined
        ? { lastInterventionReceipt: effectiveLastInterventionReceipt }
        : {}),
      ...(effectivePlanHistory !== undefined ? { planHistory: effectivePlanHistory } : {}),
      ...mergeV2MetaForSnapshot(stateV2, meta),
      ...(meta.favorite !== undefined ? { favorite: meta.favorite } : {}),
      ...(meta.startedAtMs !== undefined ? { startedAtMs: meta.startedAtMs } : {}),
      ...(meta.stepStartedAtMs !== undefined ? { stepStartedAtMs: meta.stepStartedAtMs } : {}),
      updatedAtMs: Date.now(),
    };

    if (skipNextPublishRef.current) {
      skipNextPublishRef.current = false;
      return;
    }

    onSessionChangeRef.current?.(snapshot);
  }, [
    stateKind,
    stateSessionId,
    stateRequest,
    stateSteps,
    stateTurns,
    stateResult,
    stateActiveStep,
    stateActiveSteps,
    stateV2,
    stateUnavailableMessage,
    stateUnavailableStoppedByUser,
    stateRoundCounter,
  ]);

  useEffect(() => {
    if (newSessionNonce === lastSessionNonceRef.current) {
      return;
    }
    lastSessionNonceRef.current = newSessionNonce;
    // Only detach this viewer's SSE connection; Orchestration keeps running sessions in the background.
    detachViewerStream();
    activeSessionIdRef.current = null;
    pendingRequestIdRef.current = null;
    previousSessionStatusRef.current = null;
    activeSessionMetaRef.current = {};
    stepActivitiesRef.current.clear();
    resetOverlayModals();
    setQueuedInterventionCount(0);
    setGoal('');
    setCopyMessage('');
    setSkillPopoverManualOpen(false);
    setState({ kind: 'idle' });
    requestAnimationFrame(() => goalInput.current?.focus());
  }, [newSessionNonce]);

  useImperativeHandle(controllerRef, () => ({
    scrollToTurnSeq: (turnSeq: number): void => {
      setScrollTargetRequest((prev) => ({
        turnSeq,
        nonce: (prev?.nonce ?? 0) + 1,
      }));
    },
    updateCompactions: (
      sessionId: string,
      compactions: readonly DiscussionCompactionItem[],
    ): void => {
      if (activeSessionIdRef.current !== sessionId) {
        return;
      }
      activeSessionMetaRef.current = {
        ...activeSessionMetaRef.current,
        compactions,
      };
      skipNextPublishRef.current = true;
      setState((previous) =>
        previous.kind === 'idle'
          ? previous
          : {
              ...previous,
              v2: {
                ...previous.v2,
                compactions,
              },
            },
      );
    },
    triggerAdrDraft: (): void => {
      setPostConclusionMode('memory');
      if (adrDraft === null) {
        void handleRequestAdrDraft();
      }
    },
    openCitationPreview: (params): void => {
      void openSourceSnippetPreview(params);
    },
    restoreSession: (session: DiscussionSessionSnapshot): void => {
      const currentTurnsCount = stateTurns?.length ?? 0;
      const currentStepsCount = stateSteps?.length ?? 0;
      const currentCompactionsCount = stateV2?.compactions?.length ?? 0;
      const currentStatus: DiscussionSessionSnapshot['status'] | null =
        stateKind === 'idle'
          ? null
          : stateKind === 'running'
            ? 'running'
            : stateKind === 'unavailable'
              ? 'unavailable'
              : stateResult?.status === 'completed'
                ? 'completed'
                : 'partial';
      const currentStoppedByUser =
        stateKind === 'unavailable'
          ? stateUnavailableStoppedByUser === true
          : stateKind === 'result'
            ? stateResult?.stoppedByUser === true
            : false;
      const currentUnavailableMessage =
        stateKind === 'unavailable' ? stateUnavailableMessage : (stateResult?.error ?? null);
      const incomingHasStepStatuses = session.steps.some((step) => step.status !== undefined);
      const currentHasStepStatuses = (stateSteps ?? []).some((step) => step.status !== undefined);
      const sameV4State =
        (stateV2?.pendingExtension?.epochNumber ?? null) ===
          (session.pendingExtension?.epochNumber ?? null) &&
        (stateV2?.latestCompletion?.conclusionTurnSeq ?? null) ===
          (session.latestCompletion?.conclusionTurnSeq ?? null) &&
        (stateV2?.lastInterventionReceipt?.requestId ?? null) ===
          (session.lastInterventionReceipt?.requestId ?? null) &&
        (session.planHistory?.length ?? 0) <= (stateV2?.planHistory?.length ?? 0);
      if (
        activeSessionIdRef.current === session.sessionId &&
        currentStatus === session.status &&
        currentStoppedByUser === (session.stoppedByUser === true) &&
        currentUnavailableMessage === session.unavailableMessage &&
        (stateV2?.quotaExhaustedRole ?? null) === (session.quotaExhaustedRole ?? null) &&
        sameV4State &&
        (session.status !== 'running' || activeStreamSessionRef.current === session.sessionId) &&
        session.turns.length <= currentTurnsCount &&
        session.steps.length <= currentStepsCount &&
        (!incomingHasStepStatuses || currentHasStepStatuses) &&
        (session.compactions?.length ?? 0) <= currentCompactionsCount
      ) {
        return;
      }
      detachViewerStream();
      stepActivitiesRef.current.clear();
      dismissedPlanSessionRef.current = null;
      resetOverlayModals();
      setQueuedInterventionCount(0);
      setCopyMessage('');
      setSkillPopoverManualOpen(false);
      pendingRequestIdRef.current = null;
      activeSessionIdRef.current = session.sessionId;
      previousSessionStatusRef.current = {
        sessionId: session.sessionId,
        status: session.status,
      };
      activeSessionMetaRef.current = { ...session };
      const v2Meta: DiscussionSessionV2Meta = extractV2MetaFromSnapshot(session);
      const restoredNewestPlan = selectNewestPlanHistoryItem(session.planHistory);
      if (restoredNewestPlan !== null) {
        setPlanDraft(planHistoryItemToDraft(session.sessionId, restoredNewestPlan));
        setActivePlanId(restoredNewestPlan.planId);
        setPostConclusionMode('planning');
      }
      setGoal(session.goal);
      setModels(session.models); setEffects(session.effects); setAssistants(resolveAssistantsOrDefault(session.assistants));
      setAttachedSkillIds(session.attachedSkillIds);
      if (session.presetId !== undefined) {
        setSelectedPresetId(session.presetId);
      }
      if (session.maxRounds !== undefined) {
        setSelectedMaxRoundsOverride(session.maxRounds);
      }
      if (session.enableWebSearch !== undefined) {
        setEnableWebSearch(session.enableWebSearch);
      }
      setEnableUiMockups(session.enableUiMockups === true);
      setContextPreset(resolveDiscussionContextPreset(session.contextPreset));

      const restoredSteps =
        session.steps.length > 0
          ? session.steps
          : harness !== null
            ? harnessStepsToStepSpecs(harness)
            : [];
      const restoredRequest: DiscussionRequest = {
        requestId: session.result?.requestId ?? session.sessionId,
        goal: session.goal,
        models: session.models,
        effects: session.effects,
        ...spreadOptionalAssistants(session.assistants),
        enableWebSearch: session.enableWebSearch ?? true,
        enableUiMockups: session.enableUiMockups ?? false,
        contextPreset: resolveDiscussionContextPreset(session.contextPreset),
        ...(session.maxRounds !== undefined ? { maxRounds: session.maxRounds } : {}),
        ...(session.presetId !== undefined ? { presetId: session.presetId } : {}),
        ...(session.attachedSkillIds.length > 0
          ? { attachedSkills: session.attachedSkillIds }
          : {}),
        ...(session.workspaceId !== null ? { workspaceId: session.workspaceId } : {}),
        ...(session.workspaceName !== null && session.workspaceName.trim().length > 0
          ? { workspaceName: session.workspaceName }
          : {}),
        ...(session.workspacePath !== null && session.workspacePath.trim().length > 0
          ? { workspacePath: session.workspacePath }
          : {}),
      };

      skipNextPublishRef.current = true;
      if (session.status === 'running') {
        const startedAtMs = resolveEffectiveDiscussionStartedAtMs(session.startedAtMs, session.stepStartedAtMs, session.updatedAtMs);
        const activeStep =
          session.activeStep ??
          buildFallbackActiveStep(restoredSteps, session.models, session.effects);
        const restoredActiveSteps =
          session.activeSteps !== undefined && session.activeSteps.length > 0
            ? session.activeSteps
            : [activeStep];
        setNowMs(Date.now());
        setState({
          kind: 'running',
          sessionId: session.sessionId,
          request: restoredRequest,
          steps: restoredSteps,
          turns: session.turns,
          liveEvents: [],
          liveEventsByStep: {},
          startedAtMs,
          stepStartedAtMs: session.stepStartedAtMs ?? startedAtMs,
          activeStep,
          activeSteps: restoredActiveSteps,
          roundCounter: session.roundCounter,
          v2: v2Meta,
        });
        void attachStream(session.sessionId);
        return;
      }

      if (session.status === 'unavailable') {
        setState({
          kind: 'unavailable',
          sessionId: session.sessionId,
          request: restoredRequest,
          steps: restoredSteps,
          message: session.unavailableMessage ?? t('discussionRoom.errors.noResult'),
          ...(session.stoppedByUser ? { stoppedByUser: true } : {}),
          roundCounter: session.roundCounter,
          v2: v2Meta,
        });
        return;
      }

      const restoredResult: DiscussionResult =
        session.result !== null
          ? session.stoppedByUser === true && session.result.stoppedByUser !== true
            ? { ...session.result, stoppedByUser: true }
            : session.result
          : {
              requestId: restoredRequest.requestId,
              status: session.status === 'completed' ? 'completed' : 'partial',
              turns: session.turns,
              ...(session.stoppedByUser ? { stoppedByUser: true } : {}),
              ...(session.unavailableMessage !== null ? { error: session.unavailableMessage } : {}),
              ...(session.quotaExhaustedRole !== undefined && session.quotaExhaustedRole !== null
                ? { quotaExhaustedRole: session.quotaExhaustedRole }
                : {}),
            };

      setState({
        kind: 'result',
        sessionId: session.sessionId,
        request: restoredRequest,
        steps: restoredSteps,
        result: restoredResult,
        roundCounter: session.roundCounter,
        v2: v2Meta,
      });
    },
  }));

  const totalElapsedLabel =
    state.kind === 'running'
      ? formatDurationClock(nowMs - resolveEffectiveDiscussionStartedAtMs(state.startedAtMs, state.stepStartedAtMs, state.stepStartedAtMs))
      : '00:00';
  const activeStepElapsedLabel =
    state.kind === 'running' ? formatDurationClock(nowMs - state.stepStartedAtMs) : '00:00';
  const activeStep = state.kind === 'running' ? state.activeStep : null;

  const liveTracesByStep = useMemo<ReadonlyMap<number, DiscussionStepLiveTrace>>(() => {
    const map = new Map<number, DiscussionStepLiveTrace>();
    if (state.kind !== 'running') {
      return map;
    }
    for (const [key, stepEvents] of Object.entries(state.liveEventsByStep)) {
      const stepIndex = Number(key);
      if (!Number.isFinite(stepIndex)) {
        continue;
      }
      const activities = collectLiveActivities(stepEvents);
      const reasoningSummary =
        [...stepEvents]
          .reverse()
          .find((ev) => ev.reasoningSummary !== null && ev.reasoningSummary.trim().length > 0)
          ?.reasoningSummary ?? null;
      const textPreview =
        [...stepEvents]
          .reverse()
          .find((ev) => ev.textPreview !== null && ev.textPreview.trim().length > 0)?.textPreview ??
        null;
      const latestActionLabel = stepEvents.at(-1)?.actionLabel ?? null;
      map.set(stepIndex, {
        activities,
        reasoningSummary,
        textPreview,
        latestActionLabel,
      });
    }
    return map;
  }, [state]);

  const effectiveWorkspacePath =
    state.kind === 'idle'
      ? activeWorkspacePath
      : (state.request.workspacePath ?? activeWorkspacePath);
  const effectiveWorkspaceName =
    state.kind === 'idle'
      ? activeWorkspaceName
      : (state.request.workspaceName ?? activeWorkspaceName);
  const trimmedWorkspacePath = effectiveWorkspacePath?.trim() ?? '';

  function handleChangeSeatModel(role: DiscussionParticipantRole, nextModel: BenchmarkModelSpec): void {
    setModels((previous) => ({ ...previous, [role]: nextModel }));
    setEffects((previous) => ({ ...previous, [role]: nextModel.defaultEffect }));
    setSeatProfileIds((previous) => ({ ...previous, [role]: null }));
  }

  function handleChangeSeatEffect(role: DiscussionParticipantRole, nextEffect: string): void {
    setEffects((previous) => ({ ...previous, [role]: clampModelEffect(models[role], nextEffect) }));
    setSeatProfileIds((previous) => ({ ...previous, [role]: null }));
  }

  function handleSelectSeatProfile(
    role: DiscussionParticipantRole,
    profileId: string,
    nextModel: BenchmarkModelSpec,
    nextEffect: string,
  ): void {
    setModels((previous) => ({ ...previous, [role]: nextModel }));
    setEffects((previous) => ({ ...previous, [role]: clampModelEffect(nextModel, nextEffect) }));
    setSeatProfileIds((previous) => ({ ...previous, [role]: profileId }));
  }

  function handleChangeCoreSeatPersona(
    seatId: 'moderator' | 'seat-1' | 'seat-2',
    personaId: string | null,
  ): void {
    defaultDiscussionPersonaAssignmentsStore.setParticipantPersona(seatId, personaId);
    const persona = personaId !== null ? effectivePersonas.find((i) => i.personaId === personaId) : undefined;
    const binding = resolvePersonaDefaultBinding(persona, profiles, resolvedAvailabilityMap);
    if (binding === null) return;
    const role: DiscussionParticipantRole = seatId === 'moderator' ? 'moderator' : seatId === 'seat-1' ? 'a' : 'b';
    setModels((prev) => ({ ...prev, [role]: binding.model }));
    setEffects((prev) => ({ ...prev, [role]: binding.effect }));
    setSeatProfileIds((prev) => ({ ...prev, [role]: binding.profileId }));
  }

  const handleChangeSeatAssistantCount = (role: DiscussionDebaterRole, count: DiscussionAssistantCount): void => { setAssistants((prev) => updateSeatAssistantCount(prev, role, count)); };
  const handleChangeSeatAssistantModel = (role: DiscussionDebaterRole, nextModel: BenchmarkModelSpec): void => { setAssistants((prev) => updateSeatAssistantModel(prev, role, nextModel)); };
  const handleChangeSeatAssistantEffect = (role: DiscussionDebaterRole, nextEffect: string): void => { setAssistants((prev) => updateSeatAssistantEffect(prev, role, nextEffect)); };
  const handleChangeSeatAssistantSkills = (role: DiscussionDebaterRole, nextSkills: readonly string[]): void => { setAssistants((prev) => updateSeatAssistantSkills(prev, role, nextSkills)); };
  const handleChangeCoreSeatSkills = (role: DiscussionDebaterRole, nextSkills: readonly string[]): void => { if (role === 'a') setSeatASkills(nextSkills); else setSeatBSkills(nextSkills); };
  const handleChangeModeratorSkills = (nextSkills: readonly string[]): void => { defaultDiscussionPersonaAssignmentsStore.setModeratorSkills(nextSkills); };

  function handleApplyTriadPersona(triad: DiscussionPersonaItem): void {
    const isDeselecting = selectedTriadPersonaId === triad.personaId;
    defaultDiscussionPersonaAssignmentsStore.applyTriadPersona(triad, effectivePersonas);
    if (isDeselecting) {
      return;
    }
    const applied = resolveExactPackApplication({
      pack: triad,
      catalog: effectivePersonas,
      profiles,
      currentModels: models,
      currentEffects: effects,
      currentSeatProfileIds: seatProfileIds,
      currentAssistants: assistants,
    });
    setModels(applied.models);
    setEffects(applied.effects);
    setSeatProfileIds(applied.seatProfileIds);
    setAssistants(applied.assistants);
    if (applied.moderatorSkillIds !== null) defaultDiscussionPersonaAssignmentsStore.setModeratorSkills(applied.moderatorSkillIds);
    if (applied.seatASkills !== null) setSeatASkills(applied.seatASkills);
    if (applied.seatBSkills !== null) setSeatBSkills(applied.seatBSkills);
    if (applied.moderatorPromptId !== null) defaultDiscussionPersonaAssignmentsStore.setModeratorSystemPrompt(applied.moderatorPromptId);
    if (applied.maxRounds !== null) setSelectedMaxRoundsOverride(applied.maxRounds);
    if (applied.enableWebSearch !== null) setEnableWebSearch(applied.enableWebSearch);
  }

  const handleDeletePackFromSetup =
    onDeletePersona === undefined
      ? undefined
      : async (personaId: string): Promise<void> => {
          await onDeletePersona(personaId);
          defaultDiscussionPersonaAssignmentsStore.evictDeletedPersona(personaId);
        };

  function handleAutoReplaceBlockedSeats(): void {
    const nextModels: Record<DiscussionParticipantRole, BenchmarkModelSpec> = {
      a: models.a,
      moderator: models.moderator,
      b: models.b,
    };
    const nextEffects: Record<DiscussionParticipantRole, string> = {
      a: effects.a,
      moderator: effects.moderator,
      b: effects.b,
    };
    const roles: readonly DiscussionParticipantRole[] = ['a', 'b', 'moderator'];
    for (const role of roles) {
      const currentAvailability = resolvedAvailabilityMap.get(nextModels[role].id);
      if (currentAvailability !== undefined && !currentAvailability.usable) {
        const excludeIds = new Set<string>();
        if (role === 'a') {
          excludeIds.add(nextModels.b.id);
        } else if (role === 'b') {
          excludeIds.add(nextModels.a.id);
        }
        const replacement = pickReplacementUsableModel(
          modelCatalog.models,
          resolvedAvailabilityMap,
          excludeIds,
        );
        if (replacement !== null) {
          nextModels[role] = replacement;
          nextEffects[role] = replacement.defaultEffect;
        }
      }
    }
    setModels(nextModels);
    setEffects(nextEffects);
  }

  function stripTrailingSkillTrigger(): void {
    if (triggerMatch !== null) {
      setGoal((previous) => previous.slice(0, triggerMatch.startIndex).trimEnd());
    }
  }

  function attachSkillId(skillId: string): void {
    setAttachedSkillIds((previous) =>
      previous.includes(skillId) ? previous : [...previous, skillId],
    );
    stripTrailingSkillTrigger();
    setSkillPopoverManualOpen(false);
    requestAnimationFrame(() => goalInput.current?.focus());
  }

  function attachSkillPackage(pkg: SkillPackageItem): void {
    setAttachedSkillIds((previous) => {
      const merged = new Set(previous);
      for (const id of pkg.skillIds) {
        merged.add(id);
      }
      return Array.from(merged);
    });
    stripTrailingSkillTrigger();
    setSkillPopoverManualOpen(false);
    requestAnimationFrame(() => goalInput.current?.focus());
  }

  function removeSkillId(skillId: string): void {
    setAttachedSkillIds((previous) => previous.filter((id) => id !== skillId));
  }

  async function createAndStreamDiscussion(
    goalText: string,
    imagePaths: readonly string[] = [],
  ): Promise<void> {
    if (
      isSubmittingRef.current ||
      running ||
      discussionClient === undefined ||
      hasBlockedSeats ||
      harnessError !== null ||
      goalText.length === 0
    ) {
      return;
    }

    const normalizedEffects: Readonly<Record<DiscussionParticipantRole, string>> = {
      a: clampModelEffect(models.a, effects.a),
      moderator: clampModelEffect(models.moderator, effects.moderator),
      b: clampModelEffect(models.b, effects.b),
    };
    const activePreset = selectedPresetId ?? harness?.activePresetId ?? null;
    const hasSelectedPersonas =
      selectedTriadPersonaId !== null ||
      selectedPersonaIds.a !== null ||
      selectedPersonaIds.moderator !== null ||
      selectedPersonaIds.b !== null;
    const requestedPersonas: DiscussionRequestedPersonas | undefined = hasSelectedPersonas
      ? {
          ...(selectedTriadPersonaId !== null ? { triadPersonaId: selectedTriadPersonaId } : {}),
          ...(selectedPersonaIds.a !== null ? { a: selectedPersonaIds.a } : {}),
          ...(selectedPersonaIds.moderator !== null
            ? { moderator: selectedPersonaIds.moderator }
            : {}),
          ...(selectedPersonaIds.b !== null ? { b: selectedPersonaIds.b } : {}),
        }
      : undefined;

    const triadFields = buildCreateTriadRequestFields({
      moderatorSystemPromptId: selectedModeratorPromptId,
      workspaceId: activeWorkspaceId,
      workspaceName: activeWorkspaceName,
      workspacePath: activeWorkspacePath,
    });

    const request: DiscussionRequest = {
      requestId: crypto.randomUUID(),
      goal: goalText,
      models,
      effects: normalizedEffects,
      assistants,
      seatSkills: {
        moderator: moderatorSkillIds,
        a: seatASkills,
        b: seatBSkills,
      },
      ...triadFields,
      ...(requestedPersonas !== undefined ? { personas: requestedPersonas } : {}),
      enableWebSearch,
      enableUiMockups,
      contextPreset,
      ...(activePreset !== null ? { presetId: activePreset } : {}),
      maxRounds: effectiveMaxRounds,
      ...(attachedSkillIds.length > 0 ? { attachedSkills: attachedSkillIds } : {}),
      ...optionalImagePathsField(imagePaths),
      ...(activeWorkspaceId !== null ? { workspaceId: activeWorkspaceId } : {}),
      ...(activeWorkspaceName !== null && activeWorkspaceName.trim().length > 0
        ? { workspaceName: activeWorkspaceName }
        : {}),
      ...(activeWorkspacePath !== null && activeWorkspacePath.trim().length > 0
        ? { workspacePath: activeWorkspacePath }
        : {}),
    };

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    detachViewerStream();
    stepActivitiesRef.current.clear();
    resetOverlayModals();
    setQueuedInterventionCount(0);
    setSkillPopoverManualOpen(false);
    setCopyMessage('');

    const fallbackSteps = harness !== null ? harnessStepsToStepSpecs(harness) : [];
    const fallbackActiveStep = buildFallbackActiveStep(fallbackSteps, models, normalizedEffects);
    const startedAt = Date.now();
    setNowMs(startedAt);
    activeSessionIdRef.current = null;
    previousSessionStatusRef.current = null;
    pendingRequestIdRef.current = request.requestId;
    setState({
      kind: 'running',
      sessionId: null,
      request,
      steps: fallbackSteps,
      turns: [],
      liveEvents: [],
      liveEventsByStep: {},
      startedAtMs: startedAt,
      stepStartedAtMs: startedAt,
      activeStep: fallbackActiveStep,
      activeSteps: [fallbackActiveStep],
      roundCounter: 1,
    });

    try {
      const created = await discussionClient.createSession(
        toCreateDiscussionSessionRequest(request),
      );
      if (pendingRequestIdRef.current !== request.requestId) {
        return;
      }
      applySessionSnapshot(created);
      if (created.status === 'running') {
        void attachStream(created.sessionId);
      }
    } catch (error: unknown) {
      if (pendingRequestIdRef.current !== request.requestId) {
        return;
      }
      pendingRequestIdRef.current = null;
      const message =
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : t('discussionRoom.errors.startFailed');
      setState({
        kind: 'unavailable',
        sessionId: null,
        request,
        steps: fallbackSteps,
        message,
        roundCounter: 1,
      });
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  async function startDiscussion(): Promise<void> {
    const trimmedGoal = composePromptWithAttachedDocuments(goal.trim(), starterPastedDocs.items);
    const hasImages = starterImages.items.length > 0;
    if (trimmedGoal.length === 0 && !hasImages) return;
    let resolvedGoal = trimmedGoal;
    let imagePaths: readonly string[] = [];
    if (hasImages) {
      try {
        const uploaded = await uploadAttachedImagesOrFallback(starterImages.items, discussionClient?.uploadConsoleMedia);
        resolvedGoal = composePromptWithUploadedImages(trimmedGoal, uploaded);
        imagePaths = extractUploadedImagePaths(uploaded);
        starterImages.clearAll();
      } catch (error: unknown) {
        starterImages.setError(
          error instanceof Error && error.message.trim().length > 0
            ? t('discussionRoom.errors.imageUploadFailedWithReason', { message: error.message })
            : t('discussionRoom.errors.imageUploadFailed'),
        );
        return;
      }
    }
    starterPastedDocs.clearAll();
    await createAndStreamDiscussion(resolvedGoal, imagePaths);
  }

  function stopDiscussion(): void {
    const sessionId = activeSessionIdRef.current;
    if (sessionId === null || discussionClient === undefined) {
      return;
    }
    void executeDiscussionStop({
      sessionId,
      client: discussionClient,
      stopBusyRef,
      isActiveSession: (id) => activeSessionIdRef.current === id,
      detachViewerStream,
      onBusyChange: setStopBusy,
      onErrorChange: setStopError,
      onClearCopyMessage: () => setCopyMessage(''),
      onApplySnapshot: (snapshot) => {
        setStopError(null);
        applySessionSnapshot(snapshot);
      },
    });
  }

  function handleSubmitHumanIntervention(
    message: string,
    options?: SubmitDiscussionInterventionOptions,
  ): void {
    const sessionId = activeSessionIdRef.current;
    const trimmed = message.trim();
    if (sessionId === null || discussionClient === undefined || trimmed.length === 0) {
      return;
    }
    const requestId =
      typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function'
        ? globalThis.crypto.randomUUID()
        : `intv-${String(Date.now())}-${Math.random().toString(36).slice(2, 8)}`;
    const submission =
      options !== undefined
        ? discussionClient.submitIntervention(sessionId, trimmed, undefined, requestId, options)
        : discussionClient.submitIntervention(sessionId, trimmed, undefined, requestId);
    void submission
      .then((updated) => {
        if (activeSessionIdRef.current !== sessionId) {
          return;
        }
        applySessionSnapshot(updated);
        if (updated.status === 'running' && activeStreamSessionRef.current !== updated.sessionId) {
          void attachStream(updated.sessionId);
        }
      })
      .catch((error: unknown) => {
        setCopyMessage(
          error instanceof Error && error.message.trim().length > 0
            ? error.message
            : t('discussionRoom.errors.interventionFailed'),
        );
      });
  }

  async function handleSubmitExtensionDecision(
    approve: boolean,
    extraRounds?: number,
  ): Promise<void> {
    const sessionId = activeSessionIdRef.current;
    if (
      sessionId === null ||
      discussionClient?.submitExtensionDecision === undefined ||
      extensionDecisionBusy
    ) {
      return;
    }
    setExtensionDecisionBusy(true);
    setCopyMessage('');
    try {
      const updated = await discussionClient.submitExtensionDecision(sessionId, {
        approve,
        ...(extraRounds !== undefined ? { extraRounds } : {}),
      });
      if (activeSessionIdRef.current !== sessionId) {
        return;
      }
      applySessionSnapshot(updated);
      if (updated.status === 'running') {
        void attachStream(updated.sessionId);
      }
    } catch (error: unknown) {
      setCopyMessage(
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : t('discussionRoom.errors.extensionFailed'),
      );
    } finally {
      setExtensionDecisionBusy(false);
    }
  }

  async function handleResumeDiscussion(
    nextModels: Readonly<Record<DiscussionParticipantRole, BenchmarkModelSpec>>,
    nextEffects: Readonly<Record<DiscussionParticipantRole, string>>,
  ): Promise<void> {
    const sessionId = activeSessionIdRef.current;
    if (
      sessionId === null ||
      discussionClient?.resumeSession === undefined ||
      resumeBusy
    ) {
      return;
    }
    setResumeBusy(true);
    setIncompatibleResumeError(null);
    setCopyMessage('');
    try {
      const updated = await discussionClient.resumeSession(sessionId, {
        models: toWireDiscussionModels(nextModels, nextEffects, assistants, {
          moderator: moderatorSkillIds,
          a: seatASkills,
          b: seatBSkills,
        }),
      });
      if (activeSessionIdRef.current !== sessionId) {
        return;
      }
      setModels(nextModels);
      setEffects(nextEffects);
      applySessionSnapshot(updated);
      if (updated.status === 'running') {
        void attachStream(updated.sessionId);
      }
    } catch (error: unknown) {
      setIncompatibleResumeError(extractIncompatibleResumeError(error));
      setCopyMessage(
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : t('discussionRoom.errors.resumeStoppedFailed'),
      );
    } finally {
      setResumeBusy(false);
    }
  }

  async function handleResumeMultiparty(request: ResumeDiscussionSessionRequest): Promise<void> {
    const sessionId = activeSessionIdRef.current;
    if (sessionId === null || discussionClient?.resumeSession === undefined || resumeBusy) {
      return;
    }
    setResumeBusy(true);
    setIncompatibleResumeError(null);
    setCopyMessage('');
    try {
      const updated = await discussionClient.resumeSession(sessionId, request);
      if (activeSessionIdRef.current !== sessionId) return;
      applySessionSnapshot(updated);
      if (updated.status === 'running') void attachStream(updated.sessionId);
    } catch (error: unknown) {
      setIncompatibleResumeError(extractIncompatibleResumeError(error));
      setCopyMessage(error instanceof Error && error.message.trim().length > 0 ? error.message : t('discussionRoom.errors.resumeFailed'));
    } finally {
      setResumeBusy(false);
    }
  }

  async function handleForkWithCurrentPromptBundle(): Promise<void> {
    const sessionId = activeSessionIdRef.current;
    if (sessionId === null || discussionClient?.forkSession === undefined || forkBusy) {
      return;
    }
    setForkBusy(true);
    setCopyMessage('');
    try {
      const forked = await discussionClient.forkSession(
        sessionId,
        buildForkSessionRequestPayload({
          upToTurnSeq: resolveLatestTurnSeq(allTurns),
          branchLabel: '최신 프롬프트 번들 분기',
          steeringPrompt: null,
          applyCurrentPromptBundle: true,
          contextPreset,
          hasMultipartySpec: state.kind !== 'idle' && state.v2?.spec != null,
          models,
          effects,
          assistants,
        }),
      );
      detachViewerStream();
      stepActivitiesRef.current.clear();
      resetOverlayModals();
      previousSessionStatusRef.current = { sessionId: forked.sessionId, status: forked.status };
      applySessionSnapshot(forked);
      if (forked.status === 'running') void attachStream(forked.sessionId);
    } catch (error: unknown) {
      setCopyMessage(error instanceof Error && error.message.trim().length > 0 ? error.message : t('discussionRoom.errors.forkBundleFailed'));
    } finally {
      setForkBusy(false);
    }
  }

  async function handleConfirmFork(input: {
    readonly branchLabel: string;
    readonly steeringPrompt: string | null;
    readonly upToPhaseId?: string | null | undefined;
    readonly moderatorSystemPromptId?: string | null | undefined;
  }): Promise<void> {
    const sessionId = activeSessionIdRef.current;
    if (
      sessionId === null ||
      forkTargetTurnSeq === null ||
      discussionClient?.forkSession === undefined ||
      forkBusy
    ) {
      return;
    }
    setForkBusy(true);
    setForkError(null);
    try {
      const forked = await discussionClient.forkSession(
        sessionId,
        buildForkSessionRequestPayload({
          upToTurnSeq: forkTargetTurnSeq,
          branchLabel: input.branchLabel,
          steeringPrompt: input.steeringPrompt,
          upToPhaseId: input.upToPhaseId,
          moderatorSystemPromptId: input.moderatorSystemPromptId,
          contextPreset,
          hasMultipartySpec: state.kind !== 'idle' && state.v2?.spec != null,
          models,
          effects,
          assistants,
        }),
      );
      detachViewerStream();
      stepActivitiesRef.current.clear();
      resetOverlayModals();
      previousSessionStatusRef.current = {
        sessionId: forked.sessionId,
        status: forked.status,
      };
      applySessionSnapshot(forked);
      if (forked.status === 'running') {
        void attachStream(forked.sessionId);
      }
    } catch (error: unknown) {
      setForkError(
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : t('discussionRoom.errors.forkFailed'),
      );
    } finally {
      setForkBusy(false);
    }
  }

  function handleCancelAdrDraft(): void {
    adrDraftNonceRef.current += 1;
    adrDraftAbortRef.current?.abort();
    adrDraftAbortRef.current = null;
    setAdrDraftBusy(false);
    setAdrError(null);
    setCopyMessage('');
    const currentReceipt =
      (state.kind !== 'idle' ? state.v2?.adrReceipt : undefined) ??
      activeSessionMetaRef.current.adrReceipt ??
      null;
    if (adrDraft === null && currentReceipt === null) {
      setPostConclusionMode((prev) => (prev === 'memory' ? null : prev));
    }
  }

  async function handleRequestAdrDraft(): Promise<void> {
    const sessionId = activeSessionIdRef.current;
    if (
      sessionId === null ||
      discussionClient?.createAdrDraft === undefined ||
      adrDraftBusy
    ) {
      return;
    }
    const runNonce = adrDraftNonceRef.current + 1;
    adrDraftNonceRef.current = runNonce;
    adrDraftAbortRef.current?.abort();
    const controller = new AbortController();
    adrDraftAbortRef.current = controller;

    const isStillActiveDraftRun = (): boolean =>
      !controller.signal.aborted &&
      adrDraftNonceRef.current === runNonce &&
      activeSessionIdRef.current === sessionId;

    setPostConclusionMode('memory');
    setAdrDraftBusy(true);
    setAdrDraft(null);
    setAdrDraftEdits(null);
    setAdrError(null);
    setCopyMessage('');
    try {
      const projectSlug =
        effectiveWorkspaceName !== null && effectiveWorkspaceName.trim().length > 0
          ? effectiveWorkspaceName.trim()
          : null;
      const draft = await discussionClient.createAdrDraft(
        sessionId,
        { projectSlug },
        controller.signal,
      );
      if (!isStillActiveDraftRun()) {
        return;
      }
      setAdrDraft(draft);
      void triggerDesktopNotification(
        t('discussionRoom.room.adrReadyTitle'),
        t('discussionRoom.room.adrReadyBody', { title: draft.title }),
        {
          category: 'adr',
          tone: 'info',
          targetSessionId: sessionId,
        },
      );
    } catch (error: unknown) {
      if (!isStillActiveDraftRun()) {
        return;
      }
      const message =
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : t('discussionRoom.errors.adrDraftFailed');
      setAdrError(message);
      setCopyMessage(message);
    } finally {
      if (adrDraftAbortRef.current === controller) {
        adrDraftAbortRef.current = null;
        setAdrDraftBusy(false);
      }
    }
  }

  async function handleApproveAdr(input: {
    readonly title: string;
    readonly path: string;
    readonly tags: readonly string[];
    readonly markdownBody: string;
  }): Promise<void> {
    const sessionId = activeSessionIdRef.current;
    if (
      sessionId === null ||
      adrDraft === null ||
      discussionClient?.commitAdr === undefined ||
      adrCommitBusy
    ) {
      return;
    }
    setAdrCommitBusy(true);
    setAdrError(null);
    try {
      const project =
        effectiveWorkspaceName !== null && effectiveWorkspaceName.trim().length > 0
          ? effectiveWorkspaceName.trim()
          : null;
      const committed = await discussionClient.commitAdr(sessionId, {
        title: input.title,
        path: input.path,
        project,
        tags: input.tags,
        markdownBody: input.markdownBody,
        approvalToken: adrDraft.approvalToken,
        humanApproved: true,
      });
      if (activeSessionIdRef.current !== sessionId) {
        return;
      }
      const nextReceipt: DiscussionAdrReceipt = committed.receipt;
      activeSessionMetaRef.current = {
        ...activeSessionMetaRef.current,
        adrReceipt: nextReceipt,
      };
      setState((previous) =>
        previous.kind === 'idle'
          ? previous
          : {
              ...previous,
              v2: {
                ...previous.v2,
                adrReceipt: nextReceipt,
              },
            },
      );
      setAdrDraft(null);
      setAdrDraftEdits(null);
      setCopyMessage(t('discussionRoom.room.adrSaved', { path: nextReceipt.path }));
    } catch (error: unknown) {
      setAdrError(
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : t('discussionRoom.errors.adrSaveFailed'),
      );
    } finally {
      setAdrCommitBusy(false);
    }
  }

  function handleCancelPlanHandoff(): void {
    planningRunNonceRef.current += 1;
    planningAbortRef.current?.abort();
    planningAbortRef.current = null;
    setPlanningBusy(false);
    setPlanningProgress(null);
    setHandoffError(null);
    setCopyMessage('');
    if (planDraft === null) {
      setPostConclusionMode((prev) => (prev === 'planning' ? null : prev));
    }
  }

  async function handleRequestPlanHandoff(additionalInstructions?: string): Promise<void> {
    const sessionId = activeSessionIdRef.current;
    const client = discussionClient;
    if (
      sessionId === null ||
      client === undefined ||
      (client.streamPlanHandoff === undefined && client.planHandoff === undefined) ||
      planningBusy
    ) {
      return;
    }

    const runNonce = planningRunNonceRef.current + 1;
    planningRunNonceRef.current = runNonce;
    planningAbortRef.current?.abort();
    const controller = new AbortController();
    planningAbortRef.current = controller;

    const clientStartedAtMs = Date.now();
    const fallbackModerator =
      state.kind === 'idle' ? models.moderator : state.request.models.moderator;
    const fallbackModeratorEffect = clampModelEffect(
      fallbackModerator,
      state.kind === 'idle'
        ? effects.moderator
        : (state.request.effects?.moderator ?? fallbackModerator.defaultEffect),
    );
    const trimmedExtra = additionalInstructions?.trim() ?? '';
    const requestPayload: PlanDiscussionHandoffRequest | undefined =
      trimmedExtra.length > 0 ? { additionalInstructions: trimmedExtra } : undefined;

    let latestProgress: DiscussionPlanningProgress = {
      startedAtMs: clientStartedAtMs,
      clientStartedAtMs,
      elapsedMs: 0,
      moderatorModelId: fallbackModerator.id,
      moderatorModelName: fallbackModerator.displayName,
      effect: fallbackModeratorEffect,
      turnCount: allTurns.length,
      citedPaths: [],
      promptChars: 0,
      liveEvents: [],
      latestActionKind: 'lifecycle',
      latestActionLabel: t('discussionRoom.room.planStreamConnecting'),
      latestDetail: null,
      latestReasoning: null,
      latestDraftPreview: null,
    };

    const isStillActiveRun = (): boolean =>
      !controller.signal.aborted &&
      planningRunNonceRef.current === runNonce &&
      activeSessionIdRef.current === sessionId;

    setPostConclusionMode('planning');
    setPlanningBusy(true);
    setPlanningProgress(latestProgress);
    setHandoffError(null);
    setCopyMessage('');

    const onFrame = (frame: DiscussionPlanHandoffStreamFrame): void => {
      if (!isStillActiveRun()) {
        return;
      }
      if (frame.kind === 'started') {
        const matchedModel = findBenchmarkModelByIdOrName(frame.data.moderatorModel);
        latestProgress = {
          ...latestProgress,
          startedAtMs:
            frame.data.startedAtMs > 0 ? frame.data.startedAtMs : latestProgress.startedAtMs,
          moderatorModelId: frame.data.moderatorModel,
          moderatorModelName: matchedModel?.displayName ?? frame.data.moderatorModel,
          effect:
            frame.data.effect.trim().length > 0 ? frame.data.effect : latestProgress.effect,
          turnCount: frame.data.turnCount,
          citedPaths: frame.data.citedPaths,
          promptChars: frame.data.promptChars,
        };
        setPlanningProgress(latestProgress);
        return;
      }
      if (frame.kind === 'live_event') {
        const ev = frame.data.event;
        const nextReasoning =
          ev.reasoningSummary !== null && ev.reasoningSummary.trim().length > 0
            ? ev.reasoningSummary
            : latestProgress.latestReasoning;
        const nextDraftPreview =
          ev.textPreview !== null && ev.textPreview.trim().length > 0
            ? ev.textPreview
            : latestProgress.latestDraftPreview;
        latestProgress = {
          ...latestProgress,
          elapsedMs: Math.max(latestProgress.elapsedMs, frame.data.elapsedMs),
          liveEvents: mergePlanningLiveEvent(latestProgress.liveEvents, ev),
          latestActionKind: ev.actionKind,
          latestActionLabel: ev.actionLabel,
          latestDetail: ev.detail,
          latestReasoning: nextReasoning,
          latestDraftPreview: nextDraftPreview,
        };
        setPlanningProgress(latestProgress);
      }
    };

    try {
      let generated: DiscussionPlanHandoffResponse;
      let usedStream = false;

      if (client.streamPlanHandoff !== undefined) {
        try {
          usedStream = true;
          generated = await client.streamPlanHandoff(
            sessionId,
            requestPayload,
            onFrame,
            controller.signal,
          );
        } catch (streamError: unknown) {
          if (!isStillActiveRun()) {
            return;
          }
          if (isHttpNotFoundError(streamError) && client.planHandoff !== undefined) {
            usedStream = false;
            generated = await client.planHandoff(
              sessionId,
              requestPayload,
              controller.signal,
            );
          } else {
            throw streamError;
          }
        }
      } else if (client.planHandoff !== undefined) {
        generated = await client.planHandoff(
          sessionId,
          requestPayload,
          controller.signal,
        );
      } else {
        return;
      }

      if (!isStillActiveRun()) {
        return;
      }

      const resolvedModelLabel =
        findBenchmarkModelByIdOrName(generated.moderatorModel)?.displayName ??
        (latestProgress.moderatorModelName.trim().length > 0
          ? latestProgress.moderatorModelName
          : generated.moderatorModel);

      if (usedStream) {
        setPlanningTrace({
          durationMs: Math.max(Date.now() - clientStartedAtMs, latestProgress.elapsedMs),
          moderatorModel: resolvedModelLabel,
          effect: latestProgress.effect,
          reasoningSummary: latestProgress.latestReasoning,
          liveEvents: latestProgress.liveEvents,
          citedPathsCount:
            latestProgress.citedPaths.length > 0
              ? latestProgress.citedPaths.length
              : generated.citedPaths.length,
          citedPaths:
            latestProgress.citedPaths.length > 0
              ? latestProgress.citedPaths
              : generated.citedPaths,
          promptChars: latestProgress.promptChars,
        });
      } else {
        setPlanningTrace(null);
      }

      dismissedPlanSessionRef.current = null;
      const resolvedPlanId =
        generated.planId ?? `plan-${String(generated.generatedAtMs)}-${sessionId.slice(0, 8)}`;
      setPlanDraft(generated);
      setActivePlanId(resolvedPlanId);
      setState((previous) => {
        if (previous.kind === 'idle' || previous.sessionId !== sessionId) {
          return previous;
        }
        const existingHistory = previous.v2?.planHistory ?? [];
        const alreadyStored = existingHistory.some((item) => item.planId === resolvedPlanId);
        if (alreadyStored) {
          return previous;
        }
        const newHistoryEntry: DiscussionPlanHistoryItem = {
          planId: resolvedPlanId,
          planTitle: generated.planTitle,
          planPrompt: generated.planPrompt,
          recommendedMode: generated.recommendedMode,
          moderatorModel: generated.moderatorModel,
          citedPaths: generated.citedPaths,
          generatedAtMs: generated.generatedAtMs,
          launches: [],
        };
        const nextHistory = [newHistoryEntry, ...existingHistory];
        activeSessionMetaRef.current = {
          ...activeSessionMetaRef.current,
          planHistory: nextHistory,
        };
        return {
          ...previous,
          v2: {
            ...previous.v2,
            planHistory: nextHistory,
          },
        };
      });
      setHandoffLocalSnapshot(null);
      setHandoffStage('planning_review');
      if (additionalInstructions === undefined) {
        void triggerDesktopNotification(
          t('discussionRoom.room.planReadyTitle'),
          t('discussionRoom.room.planReadyBody', { title: generated.planTitle }),
          {
            category: 'plan',
            tone: 'success',
            targetSessionId: sessionId,
          },
        );
      }
    } catch (error: unknown) {
      if (!isStillActiveRun()) {
        return;
      }
      const message =
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : t('discussionRoom.errors.planDraftFailed');
      setHandoffError(message);
      setCopyMessage(message);
    } finally {
      if (planningAbortRef.current === controller) {
        planningAbortRef.current = null;
        setPlanningBusy(false);
        setPlanningProgress(null);
      }
    }
  }

  async function openSourceSnippetPreview(params: {
    readonly targetLabel: string;
    readonly relativePath: string;
    readonly startLine: number | null;
    readonly endLine: number | null;
  }): Promise<void> {
    if (discussionClient?.readSourceSnippet === undefined || trimmedWorkspacePath.length === 0) {
      return;
    }
    setSnippetDrawerOpen(true);
    setSnippetLoading(true);
    setSnippetError(null);
    setSnippetTargetLabel(params.targetLabel);
    setSnippetData(null);
    setSnippetHighlightLines({ start: params.startLine, end: params.endLine });

    try {
      const loaded = await discussionClient.readSourceSnippet({
        workspacePath: trimmedWorkspacePath,
        relativePath: params.relativePath,
        startLine: params.startLine,
        endLine: params.endLine,
      });
      setSnippetData(loaded);
    } catch (error: unknown) {
      setSnippetError(
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : t('discussionRoom.errors.snippetFailed'),
      );
    } finally {
      setSnippetLoading(false);
    }
  }

  function handleComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>): void {
    if (event.key === 'Escape' && skillPopoverOpen) {
      event.preventDefault();
      setSkillPopoverManualOpen(false);
      return;
    }
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      void startDiscussion();
    }
  }

  const blockedSummaryText =
    blockedSeats.length > 0
      ? t('discussionRoom.room.blockedSummary', {
          seats: blockedSeats
            .map((item) => `${item.label} ${item.model.displayName} · ${item.availability.badgeLabel ?? t('discussionRoom.room.unavailableBadge')}`)
            .join(', '),
        })
      : null;

  const statusLineText =
    copyMessage.length > 0
      ? copyMessage
      : blockedSummaryText !== null
        ? blockedSummaryText
        : discussionClient === undefined
          ? t('discussionRoom.room.gatewayRequired')
          : harnessError !== null
            ? harnessError
            : state.kind === 'idle' && state.notice !== undefined
              ? state.notice
              : t('discussionRoom.room.rosterSummary', {
                  debaters: '2',
                  model: models.moderator.displayName,
                  effect: formatNativeEffectTitle(effects.moderator),
                });

  return (
    <section
      aria-label={t('discussionRoom.room.ariaLabel')}
      hidden={!active}
      data-testid="discussion-stage-container"
      data-centered={isArenaMode ? 'false' : 'true'}
      className={`${active ? 'flex' : 'hidden'} @container min-h-0 flex-1 flex-col overflow-hidden bg-[var(--background)]`}
    >
      <AnimatePresence mode="wait" initial={false}>
        {!isArenaMode ? (
          <motion.div
            key="discussion-setup-stage"
            initial={reduceMotion ? false : { opacity: 0, y: 12, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -14, scale: 0.985 }}
            transition={{ duration: reduceMotion ? 0 : 0.26, ease: [0.22, 1, 0.36, 1] }}
            className="flex min-h-0 flex-1 flex-col overflow-hidden"
          >
            {/* Unified Council Roundtable Setup Stage */}
            <div className="codex-scroll flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pt-5 pb-4 sm:px-8">
              <div className="mx-auto w-full max-w-6xl 2xl:max-w-7xl">
                <DiscussionCouncilSetupView
                  activeWorkspaceName={activeWorkspaceName}
                  activeWorkspacePath={activeWorkspacePath ?? null}
                  harness={harness}
                  harnessError={harnessError}
                  hasDiscussionClient={discussionClient !== undefined}
                  selectedPresetId={selectedPresetId}
                  effectiveMaxRounds={effectiveMaxRounds}
                  enableWebSearch={enableWebSearch}
                  webSearchBurstKey={webSearchBurstKey}
                  enableUiMockups={enableUiMockups}
                  contextPreset={contextPreset}
                  contextBudgets={harness?.contextBudgets ?? null}
                  onSelectContextPreset={setContextPreset}
                  commonSkillIds={attachedSkillIds}
                  onSelectPreset={(presetId, defaultMaxRounds) => {
                    setSelectedPresetId(presetId);
                    setSelectedMaxRoundsOverride(defaultMaxRounds);
                  }}
                  onSelectMaxRounds={(rounds) => {
                    setSelectedMaxRoundsOverride(rounds);
                  }}
                  onToggleWebSearch={() => {
                    setEnableWebSearch((prev) => !prev);
                    setWebSearchBurstKey((prev) => prev + 1);
                  }}
                  onToggleUiMockups={() => {
                    setEnableUiMockups((prev) => !prev);
                  }}
                  onRetryHarness={() => {
                    setHarnessReloadNonce((prev) => prev + 1);
                  }}
                  hasKnownAvailability={hasKnownAvailability}
                  quotaSummaries={quotaSummaries}
                  quotaBusy={quotaUsage?.busy === true}
                  hasBlockedSeats={hasBlockedSeats}
                  onAutoReplaceBlockedSeats={handleAutoReplaceBlockedSeats}
                  onRefreshAvailability={onRefreshAvailability}
                  triadPersonas={triadPersonas}
                  selectedTriadPersonaId={selectedTriadPersonaId}
                  onApplyTriadPersona={handleApplyTriadPersona}
                  onUpsertPersona={onUpsertPersona}
                  onDeletePersona={handleDeletePackFromSetup}
                  onOpenPersonaSettings={onOpenPersonaSettings}
                  moderatorPrompts={effectiveModeratorPrompts}
                  selectedModeratorPromptId={selectedModeratorPromptId}
                  onSelectModeratorPrompt={(promptId) => {
                    defaultDiscussionPersonaAssignmentsStore.setModeratorSystemPrompt(promptId);
                  }}
                  moderatorSkillIds={moderatorSkillIds}
                  onChangeModeratorSkills={handleChangeModeratorSkills}
                  seatASkills={seatASkills}
                  seatBSkills={seatBSkills}
                  onChangeCoreSeatSkills={handleChangeCoreSeatSkills}
                  commonSkillCount={attachedSkillIds.length}
                  availableSkills={skills}
                  skillPackages={skillPackages}
                  personas={effectivePersonas}
                  moderatorPersonaId={selectedPersonaIds.moderator}
                  seatAPersonaId={selectedPersonaIds.a}
                  seatBPersonaId={selectedPersonaIds.b}
                  onChangeCoreSeatPersona={handleChangeCoreSeatPersona}
                  models={models}
                  effects={effects}
                  seatProfileIds={seatProfileIds}
                  profiles={profiles}
                  assistants={assistants}
                  availabilityMap={resolvedAvailabilityMap}
                  onSelectSeatProfile={handleSelectSeatProfile}
                  onChangeSeatModel={handleChangeSeatModel}
                  onChangeSeatEffect={handleChangeSeatEffect}
                  onChangeSeatAssistantCount={handleChangeSeatAssistantCount}
                  onChangeSeatAssistantModel={handleChangeSeatAssistantModel}
                  onChangeSeatAssistantEffect={handleChangeSeatAssistantEffect}
                  onChangeSeatAssistantSkills={handleChangeSeatAssistantSkills}
                />
              </div>
            </div>

            {/* Bottom-Anchored Docked Topic Prompt Composer Bar with Skill Attachment */}
            <div
              ref={skillPickerContainerRef}
              className="relative shrink-0 border-t border-[var(--card-border)] bg-[var(--background)] px-4 pt-3 pb-4 sm:px-8"
            >
              <div className="relative mx-auto w-full max-w-6xl 2xl:max-w-7xl">
                {/* Floating Skills & Skill Packages Popover ($ / or Skill Button) */}
                {skillPopoverOpen ? (
                  <div
                    data-testid="discussion-skill-popover"
                    className="absolute right-0 bottom-full left-0 z-40 mb-2 overflow-hidden rounded-2xl border border-[var(--debate-border)] bg-[var(--card)] p-2 shadow-[var(--shadow-modal)]"
                  >
                    <div className="flex items-center justify-between border-b border-[var(--card-border)] px-2.5 py-1.5">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--foreground)]">
                        <SkillsLayersIcon className="size-3.5 text-[var(--debate-muted)]" />
                        <span>{t('discussionRoom.composer.skillPickerTitle')}</span>
                      </span>
                      <button
                        type="button"
                        aria-label={t('discussionRoom.composer.closeSkillList')}
                        onClick={() => {
                          setSkillPopoverManualOpen(false);
                        }}
                        className="rounded-lg p-1 text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
                      >
                        <CloseIcon className="size-3.5" />
                      </button>
                    </div>

                    <div className="codex-scroll max-h-56 space-y-1 overflow-y-auto pt-1.5">
                      {matchingPackages.length === 0 && matchingSkills.length === 0 ? (
                        <div className="px-3 py-4 text-center text-xs text-[var(--muted-foreground)]">
                          {t('discussionRoom.composer.noSkills')}
                        </div>
                      ) : null}

                      {matchingPackages.length > 0 ? (
                        <div className="space-y-0.5">
                          <div className="px-2.5 py-1 text-[11px] font-medium text-[var(--muted-foreground)]">
                            {t('discussionRoom.composer.skillPackages')}
                          </div>
                          {matchingPackages.map((pkg) => (
                            <button
                              key={pkg.packageId}
                              type="button"
                              onClick={() => {
                                attachSkillPackage(pkg);
                              }}
                              className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-[var(--secondary)]"
                            >
                              <div className="min-w-0">
                                <div className="truncate font-mono text-xs font-semibold text-[var(--foreground)]">
                                  ${pkg.packageId} · {pkg.displayName}
                                </div>
                                <div className="truncate text-[11px] text-[var(--muted-foreground)]">
                                  {pkg.skillIds.map((id) => `$${id}`).join(', ')}
                                </div>
                              </div>
                              <span className="shrink-0 rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] px-1.5 py-0.5 text-[11px] text-[var(--muted-foreground)]">
                                {t('discussionRoom.composer.packageSkillCount', { count: pkg.skillIds.length })}
                              </span>
                            </button>
                          ))}
                        </div>
                      ) : null}

                      {matchingSkills.length > 0 ? (
                        <div className="space-y-0.5">
                          <div className="px-2.5 py-1 text-[11px] font-medium text-[var(--muted-foreground)]">
                            {t('discussionRoom.composer.individualSkills')}
                          </div>
                          {matchingSkills.map((skill) => {
                            const isAttached = attachedSkillIds.includes(skill.id);
                            return (
                              <button
                                key={skill.id}
                                type="button"
                                onClick={() => {
                                  if (isAttached) {
                                    removeSkillId(skill.id);
                                  } else {
                                    attachSkillId(skill.id);
                                  }
                                }}
                                className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-[var(--secondary)]"
                              >
                                <div className="min-w-0">
                                  <div className="truncate font-mono text-xs font-semibold text-[var(--foreground)]">
                                    ${skill.id}
                                  </div>
                                  <div className="truncate text-[11px] text-[var(--muted-foreground)]">
                                    {skill.description.length > 0 ? skill.description : skill.name}
                                  </div>
                                </div>
                                <span className="shrink-0 rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] px-2 py-0.5 text-[11px] font-medium text-[var(--foreground)]">
                                  {t(isAttached ? 'discussionRoom.composer.applied' : 'discussionRoom.composer.add')}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                <form
                  data-running="false"
                  onDragOver={starterImages.handleDragOver}
                  onDragLeave={starterImages.handleDragLeave}
                  onDrop={starterImages.handleDrop}
                  onPaste={starterImages.handlePaste}
                  onSubmit={(event) => {
                    event.preventDefault();
                    void startDiscussion();
                  }}
                  className="w-full rounded-2xl border border-[var(--border)] bg-[var(--card)] px-4 pt-3 pb-3 shadow-xs transition-colors duration-200"
                >
                  <DiscussionImageAttachmentsBar
                    fileInputRef={starterImageInputRef}
                    fileInputTestId="discussion-image-file-input"
                    items={starterImages.items}
                    error={starterImages.error}
                    isDragOver={starterImages.isDragOver}
                    disabled={isSubmitting}
                    onFileInputChange={starterImages.handleFileInputChange}
                    onRemoveItem={starterImages.removeItem}
                    onDismissError={starterImages.dismissError}
                  />
                  <PastedDocumentCardsStrip items={starterPastedDocs.items} disabled={isSubmitting} onRemoveItem={starterPastedDocs.removeItem} onExpandItemToTextField={(doc) => { setGoal((prev) => mergeExpandedAttachmentIntoDraft(prev, doc.content)); starterPastedDocs.removeItem(doc.id); }} />
                  {attachedSkillIds.length > 0 ? (
                    <div
                      data-testid="discussion-attached-skills"
                      className="mb-2 flex flex-wrap items-center gap-1.5"
                    >
                      {attachedSkillIds.map((skillId) => (
                        <span
                          key={skillId}
                          className="inline-flex items-center gap-1 rounded-full border border-[var(--debate-border)] bg-[var(--card)]/90 px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--debate-ink)]"
                        >
                          <SkillsLayersIcon className="size-3 shrink-0 text-[var(--debate-muted)]" />
                          <span>${skillId}</span>
                          <button
                            type="button"
                            aria-label={t('discussionRoom.composer.removeSkill', { id: skillId })}
                            onClick={() => {
                              removeSkillId(skillId);
                            }}
                            className="rounded-full p-0.5 text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
                          >
                            <CloseIcon className="size-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  ) : null}

                  <label htmlFor="discussion-goal" className="sr-only">
                    {t('discussionRoom.composer.goalLabel')}
                  </label>
                  <textarea
                    id="discussion-goal"
                    ref={goalInput}
                    required={starterImages.items.length === 0 && starterPastedDocs.items.length === 0}
                    rows={3}
                    placeholder={t('discussionRoom.composer.goalPlaceholder')}
                    value={goal}
                    onKeyDown={handleComposerKeyDown}
                    onPaste={(event) => { starterImages.handlePaste(event); starterPastedDocs.handleTextPaste(event); }}
                    onChange={(event) => {
                      setGoal(event.target.value);
                    }}
                    className="w-full resize-none bg-transparent px-1 py-1 text-sm leading-relaxed text-[var(--foreground)] placeholder-[var(--placeholder)] focus:outline-none"
                  />

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--debate-border)]/70 pt-2.5">
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <button
                        type="button"
                        data-testid="discussion-skill-picker-button"
                        aria-expanded={skillPopoverOpen}
                        onClick={() => {
                          setSkillPopoverManualOpen((prev) => !prev);
                        }}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--debate-border)] bg-[var(--card)]/90 px-2.5 py-1 text-xs font-medium text-[var(--debate-ink)] transition-colors duration-150 hover:bg-[var(--secondary)]"
                      >
                        <SkillsLayersIcon className="size-3.5 text-[var(--debate-muted)]" />
                        <span>
                          {attachedSkillIds.length > 0
                            ? t('discussionRoom.composer.skillsWithCount', { count: attachedSkillIds.length })
                            : t('discussionRoom.composer.skills')}
                        </span>
                      </button>

                      <button
                        type="button"
                        data-testid="discussion-image-picker-button"
                        disabled={isSubmitting}
                        onClick={starterImages.openFilePicker}
                        className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--debate-border)] bg-[var(--card)]/90 px-2.5 py-1 text-xs font-medium text-[var(--debate-ink)] transition-colors duration-150 hover:bg-[var(--secondary)] disabled:opacity-45"
                      >
                        <ImageIcon className="size-3.5 text-[var(--debate-muted)]" />
                        <span>
                          {starterImages.items.length > 0
                            ? t('discussionRoom.composer.imagesWithCount', { count: starterImages.items.length })
                            : t('discussionRoom.composer.images')}
                        </span>
                      </button>

                      <UiMockupPillToggle
                        active={enableUiMockups}
                        onToggle={() => {
                          setEnableUiMockups((prev) => !prev);
                        }}
                        testId="discussion-composer-ui-mockup-toggle"
                        labelKey="discussionRoom.composer.uiMockups"
                        titleKey="discussionRoom.composer.uiMockupsTitle"
                        disabled={isSubmitting}
                      />

                      <span
                        role="status"
                        aria-live="polite"
                        className={`min-w-0 truncate text-xs ${
                          hasBlockedSeats
                            ? 'font-medium text-[var(--error)]'
                            : 'text-[var(--debate-muted)]'
                        }`}
                      >
                        {statusLineText}
                      </span>
                    </div>

                    <button
                      type="submit"
                      className={`${TW_BTN_PRIMARY} shrink-0 px-4 py-1.5`}
                      disabled={
                        !modelCatalog.loaded ||
                        (goal.trim().length === 0 && starterImages.items.length === 0 && starterPastedDocs.items.length === 0) ||
                        hasBlockedSeats ||
                        discussionClient === undefined ||
                        harnessError !== null ||
                        isSubmitting
                      }
                    >
                      <span>{t('discussionRoom.composer.start')}</span>
                      <ArrowRightIcon className="size-3.5" />
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="discussion-arena-stage"
            initial={reduceMotion ? false : { opacity: 0, y: 16, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.99 }}
            transition={{ duration: reduceMotion ? 0 : 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="flex min-h-0 flex-1 flex-col overflow-hidden"
          >
            <DiscussionArenaView
              sessionId={stateSessionId}
              sessionTitle={deriveDiscussionTitle(state.request.goal)}
              sessionStatus={
                state.kind === 'running'
                  ? 'running'
                  : state.kind === 'unavailable'
                    ? 'unavailable'
                    : state.result.status === 'completed'
                      ? 'completed'
                      : 'partial'
              }
              goal={state.request.goal}
              activeWorkspaceName={effectiveWorkspaceName}
              attachedSkillIds={state.request.attachedSkills ?? attachedSkillIds}
              models={state.request.models}
              effects={{
                a: state.request.effects?.a ?? state.request.models.a.defaultEffect,
                moderator:
                  state.request.effects?.moderator ?? state.request.models.moderator.defaultEffect,
                b: state.request.effects?.b ?? state.request.models.b.defaultEffect,
              }}
              assistants={state.request.assistants}
              appliedPersonas={stateV2?.appliedPersonas}
              branchLabel={stateV2?.branchLabel ?? null}
              forkedFromTurnSeq={stateV2?.forkedFromTurnSeq ?? null}
              quotaExhaustedRole={
                stateV2?.quotaExhaustedRole ?? result?.quotaExhaustedRole ?? null
              }
              adrReceipt={stateV2?.adrReceipt ?? null}
              allSessions={allSessions}
              compactionBusy={compactionBusy}
              externalRightTabRequest={externalRightTabRequest}
              {...buildArenaIntegratedPanelProps({
                requestMaxRounds: state.request.maxRounds,
                effectiveMaxRounds,
                trimmedWorkspacePath,
                contextPreset: state.request.contextPreset ?? contextPreset,
                contextBudgets: harness?.contextBudgets ?? null,
                stateV2,
                discussionClient,
                onCreateCompaction,
                onVerifyCitations,
                onOpenCitationPreview,
                fallbackOpenPreview: (params) => {
                  void openSourceSnippetPreview(params);
                },
              })}
              running={running}
              steps={state.steps}
              activeStep={activeStep}
              activeSteps={stateActiveSteps}
              liveEvents={state.kind === 'running' ? state.liveEvents : []}
              liveTracesByStep={liveTracesByStep}
              turns={allTurns}
              conclusion={conclusion}
              result={result}
              unavailableMessage={state.kind === 'unavailable' ? state.message : null}
              stoppedByUser={
                state.kind === 'unavailable'
                  ? state.stoppedByUser
                  : state.kind === 'result'
                    ? state.result.stoppedByUser
                    : undefined
              }
              requestId={state.request.requestId}
              totalElapsedLabel={totalElapsedLabel}
              activeStepElapsedLabel={activeStepElapsedLabel}
              queuedInterventionCount={queuedInterventionCount}
              copyMessage={copyMessage}
              canRun={discussionClient !== undefined && harnessError === null}
              availabilityMap={resolvedAvailabilityMap}
              resumeBusy={resumeBusy}
              stopBusy={stopBusy}
              stopError={stopError}
              planningBusy={planningBusy}
              planningProgress={planningProgress}
              adrDraftBusy={adrDraftBusy}
              adrCommitBusy={adrCommitBusy}
              hasPlanDraft={planDraft !== null}
              hasAdrDraft={adrDraft !== null}
              handoffError={handoffError}
              postConclusionMode={postConclusionMode}
              onSelectPostConclusionMode={setPostConclusionMode}
              latestCompletion={stateV2?.latestCompletion ?? null}
              pendingExtension={stateV2?.pendingExtension ?? null}
              extensionDecisionBusy={extensionDecisionBusy}
              onSubmitExtensionDecision={
                discussionClient?.submitExtensionDecision !== undefined
                  ? handleSubmitExtensionDecision
                  : undefined
              }
              lastInterventionReceipt={stateV2?.lastInterventionReceipt ?? null}
              scrollTargetRequest={
                scrollTargetRequest ??
                (focusTurnSeq !== null && focusTurnSeq >= 1
                  ? { turnSeq: focusTurnSeq, nonce: focusTurnNonce }
                  : null)
              }
              handoffSection={
                planDraft !== null && stateSessionId !== null ? (
                  <DiscussionHandoffPanel
                    sessionId={stateSessionId}
                    planDraft={planDraft}
                    activePlanId={activePlanId ?? planDraft.planId ?? null}
                    planHistory={stateV2?.planHistory ?? []}
                    executionStatusIndex={planExecutionStatusIndex}
                    onSelectHistoryPlan={(selectedPlanId) => {
                      const matched = stateV2?.planHistory?.find(
                        (item) => item.planId === selectedPlanId,
                      );
                      if (matched !== undefined) {
                        dismissedPlanSessionRef.current = null;
                        setActivePlanId(matched.planId);
                        setPlanDraft(planHistoryItemToDraft(stateSessionId, matched));
                        setHandoffLocalSnapshot(null);
                        setHandoffStage('planning_review');
                      }
                    }}
                    stage={handoffStage}
                    regenerating={planningBusy}
                    errorMessage={handoffError}
                    activeWorkspaceName={effectiveWorkspaceName}
                    attachedSkillIds={state.request.attachedSkills ?? attachedSkillIds}
                    skills={skills}
                    skillPackages={skillPackages}
                    profiles={profiles}
                    modelAvailability={resolvedAvailabilityMap}
                    defaults={handoffDefaults}
                    planningProgress={planningProgress}
                    planningTrace={planningTrace}
                    persistedState={handoffLocalSnapshot}
                    onPersistedStateChange={setHandoffLocalSnapshot}
                    onCancelPlanning={handleCancelPlanHandoff}
                    onChangeStage={setHandoffStage}
                    onRegeneratePlan={handleRequestPlanHandoff}
                    onPreviewCitedPath={
                      discussionClient?.readSourceSnippet !== undefined &&
                      trimmedWorkspacePath.length > 0
                        ? (relativePath) => {
                            void openSourceSnippetPreview({
                              targetLabel: relativePath,
                              relativePath,
                              startLine: null,
                              endLine: null,
                            });
                          }
                        : undefined
                    }
                    onLaunchPlannedExecution={async (payload) => {
                      await onLaunchPlannedExecution?.(payload);
                    }}
                    onDismiss={() => {
                      dismissedPlanSessionRef.current = stateSessionId;
                      handleCancelPlanHandoff();
                      setPlanningTrace(null);
                      setPlanDraft(null);
                      setActivePlanId(null);
                      setHandoffLocalSnapshot(null);
                      setHandoffStage('planning_review');
                      setHandoffError(null);
                      setPostConclusionMode((prev) => (prev === 'planning' ? null : prev));
                    }}
                  />
                ) : undefined
              }
              memorySection={
                <DiscussionLongTermMemoryFlow
                  moderatorModelName={state.request.models.moderator.displayName}
                  moderatorEffect={
                    state.request.effects?.moderator ??
                    state.request.models.moderator.defaultEffect
                  }
                  adrDraftBusy={adrDraftBusy}
                  adrCommitBusy={adrCommitBusy}
                  adrDraft={adrDraft}
                  adrReceipt={stateV2?.adrReceipt ?? null}
                  adrError={adrError}
                  canRun={
                    !running &&
                    discussionClient?.createAdrDraft !== undefined &&
                    harnessError === null
                  }
                  persistedEdits={adrDraftEdits}
                  onPersistedEditsChange={setAdrDraftEdits}
                  onRequestDraft={() => {
                    void handleRequestAdrDraft();
                  }}
                  onCancelDraft={handleCancelAdrDraft}
                  onApproveCommit={handleApproveAdr}
                />
              }
              onBackToSetup={() => {
                if (running) {
                  return;
                }
                detachViewerStream();
                pendingRequestIdRef.current = null;
                activeSessionIdRef.current = null;
                previousSessionStatusRef.current = null;
                activeSessionMetaRef.current = {};
                resetOverlayModals();
                setState({ kind: 'idle' });
                setCopyMessage('');
                onClearActiveSession?.();
                requestAnimationFrame(() => goalInput.current?.focus());
              }}
              onStopDiscussion={stopDiscussion}
              onRestartDiscussion={() => {
                void startDiscussion();
              }}
              onUploadMedia={discussionClient?.uploadConsoleMedia}
              onSubmitIntervention={handleSubmitHumanIntervention}
              onResumeDiscussion={
                discussionClient?.resumeSession !== undefined ? handleResumeDiscussion : undefined
              }
              multiparty={stateV2}
              onResumeMultiparty={
                discussionClient?.resumeSession !== undefined ? handleResumeMultiparty : undefined
              }
              incompatibleResumeError={incompatibleResumeError}
              forkBusy={forkBusy}
              onForkWithCurrentPromptBundle={
                discussionClient?.forkSession !== undefined
                  ? handleForkWithCurrentPromptBundle
                  : undefined
              }
              onOpenForkModal={
                discussionClient?.forkSession !== undefined
                  ? (upToTurnSeq) => {
                      setForkError(null);
                      setForkTargetTurnSeq(upToTurnSeq);
                    }
                  : undefined
              }
              onRequestPlanHandoff={
                discussionClient?.planHandoff !== undefined ||
                discussionClient?.streamPlanHandoff !== undefined
                  ? () => {
                      void handleRequestPlanHandoff();
                    }
                  : undefined
              }
              onCancelPlanHandoff={handleCancelPlanHandoff}
              onRequestAdrDraft={
                discussionClient?.createAdrDraft !== undefined
                  ? () => {
                      void handleRequestAdrDraft();
                    }
                  : undefined
              }
              onOpenSourcesSidebar={onOpenSourcesSidebar}
              onSelectSession={onSelectSession}
            />
          </motion.div>
        )}
      </AnimatePresence>

      <DiscussionForkModal
        open={forkTargetTurnSeq !== null}
        upToTurnSeq={forkTargetTurnSeq ?? 1}
        availablePhases={collectAvailablePhaseIds(allTurns, stateV2?.stepAttributions)}
        moderatorPrompts={effectiveModeratorPrompts}
        currentModeratorPromptId={stateV2?.spec?.protocolId}
        busy={forkBusy}
        errorMessage={forkError}
        onClose={() => {
          if (!forkBusy) {
            setForkTargetTurnSeq(null);
            setForkError(null);
          }
        }}
        onConfirm={handleConfirmFork}
      />

      <DiscussionSourcePreviewDrawer
        open={snippetDrawerOpen}
        loading={snippetLoading}
        errorMessage={snippetError}
        targetLabel={snippetTargetLabel}
        snippet={snippetData}
        highlightStartLine={snippetHighlightLines.start}
        highlightEndLine={snippetHighlightLines.end}
        onClose={() => {
          setSnippetDrawerOpen(false);
        }}
      />
    </section>
  );
}

function DiscussionRoomShell(props: DiscussionRoomProps): ReactElement {
  const modelCatalog = useModelCatalog();
  if (!modelCatalog.loaded) {
    return (
      <ModelCatalogLoadingPlaceholder
        testId="discussion-room-catalog-loading"
        fullHeight
      />
    );
  }
  return <DiscussionRoomImpl {...props} />;
}

export const DiscussionRoom = memo(DiscussionRoomShell);
