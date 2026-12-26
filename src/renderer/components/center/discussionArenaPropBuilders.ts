import type { DiscussionArenaFeedData } from './DiscussionArenaFeedColumn';
import type { DiscussionArenaHeaderProps } from './DiscussionArenaHeader';
import type {
  DiscussionArenaLiveSidebarProps,
  DiscussionLiveSidebarTab,
} from './DiscussionArenaLiveSidebar';
import type { DiscussionPostConclusionMode } from './DiscussionArenaLiveTraceCard';
import type { DiscussionArenaViewProps } from './discussionArenaTypes';
import type { useDiscussionArenaDerivedData } from './useDiscussionArenaDerivedData';

export interface ArenaPostConclusionSlice {
  readonly hasPlanContent: boolean;
  readonly hasMemoryContent: boolean;
  readonly hasScheduleContent: boolean;
  readonly canShowPlanningSegment: boolean;
  readonly canShowMemorySegment: boolean;
  readonly canShowScheduleSegment: boolean;
  readonly effectivePostMode: DiscussionPostConclusionMode | null;
  readonly handleSelectPlanning: () => void;
  readonly handleSelectMemory: () => void;
  readonly handleSelectSchedule: () => void;
}

export function buildArenaHeaderProps(params: {
  readonly props: DiscussionArenaViewProps;
  readonly derived: ReturnType<typeof useDiscussionArenaDerivedData>;
  readonly participantFilter: string;
  readonly sidebarOpenOnNarrow: boolean;
  readonly onForkLatest: (() => void) | undefined;
  readonly setMockupCompareOpen: (open: boolean) => void;
  readonly setParticipantFilter: (next: string) => void;
  readonly onToggleNarrowSidebar: () => void;
  readonly onResumeDiscussion: () => void;
  readonly onExportMarkdown: () => void;
}): DiscussionArenaHeaderProps {
  const { props, derived, onForkLatest } = params;
  return {
    sessionTitle: props.sessionTitle,
    goal: props.goal,
    activeWorkspaceName: props.activeWorkspaceName,
    attachedSkillIds: props.attachedSkillIds,
    branchLabel: props.branchLabel ?? null,
    origin: props.origin ?? null,
    forkedFromTurnSeq: props.forkedFromTurnSeq ?? null,
    running: props.running,
    hasConclusion: props.conclusion !== undefined,
    isStoppedByUser: derived.lifecycle.isStoppedByUser,
    isPaused: props.sessionStatus === 'partial' || props.multiparty?.pauseReason != null,
    currentRound: derived.currentRoundNumber,
    maxRounds: derived.effectiveMaxRounds,
    totalElapsedLabel: props.totalElapsedLabel,
    copyMessage: props.copyMessage,
    stopBusy: props.stopBusy,
    stopError: props.stopError,
    isResumable: derived.lifecycle.isResumable && props.onResumeDiscussion !== undefined,
    resumeBusy: props.resumeBusy ?? false,
    needsModelSwap: derived.lifecycle.needsModelSwap,
    canRun: props.canRun,
    multiparty: props.multiparty,
    assistants: props.assistants,
    phaseStepper: derived.phaseStepper,
    participantCards: derived.participantCards,
    selectedParticipantFilter: params.participantFilter,
    sidebarOpenOnNarrow: params.sidebarOpenOnNarrow,
    canForkLatest: !props.running && onForkLatest !== undefined,
    mockupCount: derived.arenaMockups.length,
    onOpenMockupCompare: () => {
      params.setMockupCompareOpen(true);
    },
    onChangeParticipantFilter: params.setParticipantFilter,
    onToggleNarrowSidebar: params.onToggleNarrowSidebar,
    onBackToSetup: props.onBackToSetup,
    onStopDiscussion: props.onStopDiscussion,
    onResumeDiscussion: params.onResumeDiscussion,
    onRestartDiscussion: props.onRestartDiscussion,
    onExportMarkdown: params.onExportMarkdown,
    onForkLatest,
  };
}

export function buildArenaSidebarProps(params: {
  readonly props: DiscussionArenaViewProps;
  readonly derived: ReturnType<typeof useDiscussionArenaDerivedData>;
  readonly sessionId: string | null;
  readonly rightTab: DiscussionLiveSidebarTab;
  readonly setRightTab: (tab: DiscussionLiveSidebarTab) => void;
  readonly readingTurnSeq: number | null;
  readonly onOpenFullTurn: (turnSeq: number) => void;
}): DiscussionArenaLiveSidebarProps {
  const { props, derived } = params;
  const activeSpeakerName =
    props.running && derived.primaryActiveStep !== null
      ? (derived.participantCards.find((card) => card.isSpeaking)?.displayName ??
        derived.primaryActiveStep.participantDisplayName ??
        derived.primaryActiveStep.modelDisplayName)
      : null;
  return {
    activeTab: params.rightTab,
    onSelectTab: params.setRightTab,
    sessionId: params.sessionId,
    isRunning: props.running,
    parentSessionId: props.parentSessionId ?? null,
    forkedFromTurnSeq: props.forkedFromTurnSeq ?? null,
    adrReceipt: props.adrReceipt ?? null,
    steps: props.steps,
    activeStep: derived.primaryActiveStep,
    turns: props.turns,
    currentRoundTurns: derived.currentRoundSidebarTurns,
    activeSpeakerName,
    readingTurnSeq: params.readingTurnSeq,
    multiparty: props.multiparty,
    pendingQuestions: derived.pendingQuestions,
    models: props.models,
    allSessions: props.allSessions ?? [],
    activeWorkspacePath: props.activeWorkspacePath ?? null,
    resolvedCompactions: derived.resolvedCompactions,
    contextPreset: props.contextPreset,
    contextBudgets: props.contextBudgets,
    compactionBusy: props.compactionBusy ?? false,
    onOpenFullTurn: params.onOpenFullTurn,
    onSelectSession: props.onSelectSession,
    onCreateCompaction: props.onCreateCompaction,
    onRequestAdrDraft: props.onRequestAdrDraft,
    onVerifyCitations: props.onVerifyCitations,
    onOpenCitationPreview: props.onOpenCitationPreview,
  };
}

export function buildArenaFeedData(params: {
  readonly props: DiscussionArenaViewProps;
  readonly derived: ReturnType<typeof useDiscussionArenaDerivedData>;
  readonly postConclusion: ArenaPostConclusionSlice;
  readonly sessionId: string | null;
  readonly reduceMotion: boolean;
  readonly readingEntryIndex: number;
  readonly readingEntry: DiscussionArenaFeedData['readingEntry'];
  readonly expandedPriorRounds: ReadonlySet<number>;
  readonly onOpenFullTurn: (turnSeq: number) => void;
  readonly onExportMarkdown: () => void;
  readonly onOpenSourcesTab: () => void;
  readonly onTogglePriorRound: (roundIndex: number) => void;
  readonly onCloseReader: () => void;
  readonly onToggleModelSwap: () => void;
  readonly onSteerStopped: () => void;
}): DiscussionArenaFeedData {
  const { props, derived, postConclusion } = params;
  return {
    sessionId: params.sessionId,
    activeWorkspaceName: props.activeWorkspaceName,
    requestId: props.requestId,
    running: props.running,
    canRun: props.canRun,
    reduceMotion: params.reduceMotion,
    models: props.models,
    effects: props.effects,
    appliedPersonas: props.appliedPersonas,
    quotaExhaustedRole: props.quotaExhaustedRole ?? null,
    availabilityMap: props.availabilityMap,
    multiparty: props.multiparty,
    turns: props.turns,
    allTurnMetas: derived.allTurnMetas,
    readingEntryIndex: params.readingEntryIndex,
    readingEntry: params.readingEntry,
    focusedIssueBanner: derived.focusedIssueBanner,
    roundGroups: derived.roundGroups,
    expandedPriorRounds: params.expandedPriorRounds,
    focusedTurnSeq: props.scrollTargetRequest?.turnSeq ?? null,
    effectiveActiveSteps: derived.effectiveActiveSteps,
    activeStepElapsedLabel: props.activeStepElapsedLabel,
    resolveStepTrace: derived.resolveStepTrace,
    conclusion: props.conclusion,
    unavailableMessage: props.unavailableMessage,
    resultError: props.result?.error,
    lifecycle: derived.lifecycle,
    lastInterventionReceipt: props.lastInterventionReceipt ?? null,
    pendingExtension: props.pendingExtension ?? null,
    extensionDecisionBusy: props.extensionDecisionBusy ?? false,
    resumeBusy: props.resumeBusy ?? false,
    recoveryResumeHandler: derived.recoveryResumeHandler,
    hasResumeHandler: props.onResumeDiscussion !== undefined,
    onResumeMultiparty: props.onResumeMultiparty,
    incompatibleResumeError: props.incompatibleResumeError ?? null,
    forkBusy: props.forkBusy ?? false,
    adrReceipt: props.adrReceipt ?? null,
    latestCompletion: props.latestCompletion ?? null,
    canShowPlanningSegment: postConclusion.canShowPlanningSegment,
    canShowMemorySegment: postConclusion.canShowMemorySegment,
    canShowScheduleSegment: postConclusion.canShowScheduleSegment,
    hasPlanContent: postConclusion.hasPlanContent,
    hasMemoryContent: postConclusion.hasMemoryContent,
    hasScheduleContent: postConclusion.hasScheduleContent,
    scheduleSaved: props.scheduleSaved ?? false,
    effectivePostMode: postConclusion.effectivePostMode,
    planningBusy: props.planningBusy ?? false,
    planningProgress: props.planningProgress ?? null,
    defaultPlanningProgress: derived.defaultPlanningProgress,
    handoffError: props.handoffError ?? null,
    handoffSection: props.handoffSection,
    memorySection: props.memorySection,
    scheduleSection: props.scheduleSection,
    totalSourceCount: derived.citationSummary.totalSourceCount,
    onCloseReader: params.onCloseReader,
    onOpenFullTurn: params.onOpenFullTurn,
    onOpenForkModal: props.onOpenForkModal,
    onTogglePriorRound: params.onTogglePriorRound,
    onSubmitExtensionDecision: props.onSubmitExtensionDecision,
    onQuickResume: () => {
      void props.onResumeDiscussion?.(props.models, props.effects);
    },
    onToggleModelSwap: params.onToggleModelSwap,
    onSteerStopped: params.onSteerStopped,
    onRestartDiscussion: props.onRestartDiscussion,
    onBackToSetup: props.onBackToSetup,
    onForkWithCurrentPromptBundle: props.onForkWithCurrentPromptBundle,
    onExportMarkdown: params.onExportMarkdown,
    onSelectPlanning: postConclusion.handleSelectPlanning,
    onSelectMemory: postConclusion.handleSelectMemory,
    onSelectSchedule: postConclusion.handleSelectSchedule,
    onCancelPlanHandoff: props.onCancelPlanHandoff,
    onRequestPlanHandoff: props.onRequestPlanHandoff,
    onOpenSourcesTab: params.onOpenSourcesTab,
  };
}
