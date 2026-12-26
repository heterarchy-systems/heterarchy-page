import type { TFunction } from 'i18next';
import type { ComposerSubmitMeta } from '../components/center/composerDocumentAttachments';
import type { DiscussionPlannedExecutionPayload } from '../components/center/DiscussionRoom';
import {
  cancelActiveSubmissionRun,
  dispatchDagUserDecision,
} from '../components/center/executionRunControl';
import { detectPromptExecutionMode } from '../components/center/orchestrationPromptBuilders';
import { collectUnavailableModelIds } from '../config/modelAvailability';
import {
  buildComposerSubmitOverrides,
  type ChatTurnSubmission,
  type ChatTurnSubmissionOverrides,
  type WorkspaceRecord,
} from './appContracts';
import { executeChatTurnSubmission } from './chatSubmissionExecutor';
import {
  launchPlannedExecutionAction,
  resetPriorPlanExecutionsAction,
} from './discussionHandoffActions';
import {
  convergeCandidateAction,
  forgeSettleAction,
  pauseStudioRunAction,
  postDagRunEventAction,
  resumeStudioDagRunAction,
  retryFromStageAction,
} from './executionStudioActions';
import type { AppDerivedViewState } from './useAppDerivedViewState';
import type { AppRailAndModalsState } from './useAppRailAndModalsState';
import type { ComposerDraftState } from './useComposerDraftState';
import type { GatewayBootstrapAndWorkspace } from './useGatewayBootstrapAndWorkspace';
import type { ThreadAndDagActions } from './useThreadAndDagActions';
import type { WorkspaceDomainState } from './useWorkspaceDomainState';

export interface ChatAndStudioActionsInput {
  readonly rail: AppRailAndModalsState;
  readonly composer: ComposerDraftState;
  readonly domain: WorkspaceDomainState;
  readonly gateway: GatewayBootstrapAndWorkspace;
  readonly derived: AppDerivedViewState;
  readonly threadDag: ThreadAndDagActions;
  readonly t: TFunction;
}

function useChatSubmitActions(input: ChatAndStudioActionsInput) {
  const { rail, composer, domain, gateway, derived, threadDag, t } = input;

  const handleSubmitChatTurn = async (
    trimmed: string,
    submission: ChatTurnSubmission = { kind: 'chat' },
    overrides?: ChatTurnSubmissionOverrides,
  ): Promise<void> =>
    executeChatTurnSubmission(
      {
        client: gateway.client,
        streamStore: gateway.streamStore,
        realtimeStore: gateway.realtimeStore,
        submissionRegistry: gateway.submissionRegistry,
        gatewayHealth: gateway.gatewayHealth,
        centerView: rail.centerView,
        centerViewRef: rail.centerViewRef,
        activeThreadIdRef: domain.activeThreadIdRef,
        composerBridgeRef: composer.composerBridgeRef,
        consoleItemMetaByKeyRef: domain.consoleItemMetaByKeyRef,
        workspaces: domain.workspaces,
        activeWorkspace: gateway.activeWorkspace,
        discussionSessions: gateway.discussionCtrl.discussionSessions,
        draftThreads: domain.draftThreads,
        activeDraftTurn: derived.activeDraftTurn,
        resolvedActiveThread: derived.resolvedActiveThread,
        activeThreadSummary: derived.activeThreadSummary,
        equippedSkillIds: composer.equippedSkillIds,
        approvalMode: composer.approvalMode,
        composerSelection: composer.composerSelection,
        dagModelMode: composer.dagModelMode,
        dagExcludedModelIds: composer.dagExcludedModelIds,
        unavailableModelIds: collectUnavailableModelIds(
          gateway.modelCatalog.models,
          gateway.modelAvailability,
        ),
        selectedDagTeamId: derived.effectiveSelectedDagTeamId,
        selectedDagOrganizationId: derived.selectedDagTeam?.organizationId ?? null,
        dagAgentSlots: composer.dagAgentSlots,
        dagAuthority: composer.dagAuthority,
        dagTarget: composer.dagTarget,
        setDraftThreads: domain.setDraftThreads,
        setActiveThreadId: domain.setActiveThreadId,
        setEquippedSkillIds: composer.setEquippedSkillIds,
        setCenterView: rail.setCenterView,
        setDagStudioOpen: rail.setDagStudioOpen,
        setWorkspacePaneOpen: rail.setWorkspacePaneOpen,
        setWorkspaceTab: rail.setWorkspaceTab,
        setSelectedNodeId: domain.setSelectedNodeId,
        setSelectedSnapshotId: domain.setSelectedSnapshotId,
        setSelectedDagMemberId: domain.setSelectedDagMemberId,
        setPausedRunIds: domain.setPausedRunIds,
        setThreadsByWorkspace: domain.setThreadsByWorkspace,
        setDagRunHistory: domain.setDagRunHistory,
        setDagRun: domain.setDagRun,
        setActiveDagRunId: domain.setActiveDagRunId,
        ensureWorkspaceScopeReady: gateway.ensureWorkspaceScopeReady,
        refreshProfiles: () => gateway.settingsCtrl.refreshProfiles(),
        refreshDagRunForThread: threadDag.refreshDagRunForThread,
        loadForgeDagForWorkspace: gateway.loadForgeDagForWorkspace,
        handleDiscussionSessionChange: gateway.discussionCtrl.handleDiscussionSessionChange,
        t,
      },
      trimmed,
      submission,
      overrides,
    );

  const handleSubmitPrompt = async (
    submittedText?: string,
    meta?: ComposerSubmitMeta,
  ): Promise<void> => {
    const rawText = submittedText ?? composer.composerBridgeRef.current?.getText() ?? '';
    const trimmed = rawText.trim();
    const imagePaths = meta?.imagePaths;
    const hasImages = imagePaths !== undefined && imagePaths.length > 0;
    if (trimmed.length === 0 && composer.equippedSkillIds.length === 0 && !hasImages) return;
    const detected = detectPromptExecutionMode(trimmed, composer.executionMode);
    const mode = detected.mode;
    const baseOverrides = buildComposerSubmitOverrides(meta);
    const submitOverrides =
      rail.centerViewRef.current === 'home' && gateway.selectedProjectRecord !== null
        ? { ...baseOverrides, forceNewThread: true, targetWorkspace: gateway.selectedProjectRecord }
        : baseOverrides;
    if (mode === 'chat') {
      await handleSubmitChatTurn(trimmed, { kind: 'chat' }, submitOverrides);
      return;
    }
    if (mode !== composer.executionMode) composer.setExecutionMode(mode);
    const count = detected.requestedAgentCount ?? composer.dagAgentCount;
    if (detected.requestedAgentCount !== null) {
      composer.setDagAgentCount(detected.requestedAgentCount);
    }
    await handleSubmitChatTurn(trimmed, { kind: 'native', mode: 'dag', count }, submitOverrides);
  };

  const handleCancelActiveSubmission = (): void => {
    cancelActiveSubmissionRun({
      submissionRegistry: gateway.submissionRegistry,
      targetThreadId: rail.centerView === 'thread' ? domain.activeThreadId : null,
      setDraftThreads: domain.setDraftThreads,
      onShutdownDagRun: (runId) => {
        void threadDag.handleShutdownDagRun(runId);
      },
    });
  };

  return {
    handleSubmitChatTurn,
    handleSubmitPrompt,
    handleCancelActiveSubmission,
  };
}

function useStudioGateActions(
  input: ChatAndStudioActionsInput,
  handleSubmitChatTurn: ReturnType<typeof useChatSubmitActions>['handleSubmitChatTurn'],
) {
  const { composer, domain, gateway, derived, threadDag, t } = input;

  const handlePostDagRunEvent = async (body: string): Promise<void> =>
    postDagRunEventAction({
      body,
      dagRun: domain.dagRun,
      activeWorkspace: gateway.activeWorkspace,
      profiles: gateway.settingsCtrl.profiles,
      realtimeStore: gateway.realtimeStore,
      client: gateway.client,
      loadWorkspaceDetail: gateway.loadWorkspaceDetail,
    });

  const handleConvergeCandidate = async (): Promise<void> =>
    convergeCandidateAction({
      dagRun: domain.dagRun,
      activeWorkspace: gateway.activeWorkspace,
      profiles: gateway.settingsCtrl.profiles,
      realtimeStore: gateway.realtimeStore,
      client: gateway.client,
      setGateError: domain.setGateError,
      setIsConverging: domain.setIsConverging,
      loadWorkspaceDetail: gateway.loadWorkspaceDetail,
      t,
    });

  const handleForgeSettle = async (): Promise<void> =>
    forgeSettleAction({
      dagRun: domain.dagRun,
      activeWorkspace: gateway.activeWorkspace,
      profiles: gateway.settingsCtrl.profiles,
      realtimeStore: gateway.realtimeStore,
      client: gateway.client,
      setGateError: domain.setGateError,
      setIsSettling: domain.setIsSettling,
      loadWorkspaceDetail: gateway.loadWorkspaceDetail,
      t,
    });

  const handlePauseDagRun = async (): Promise<void> =>
    pauseStudioRunAction({
      activeWorkspace: gateway.activeWorkspace,
      activeLinkedDagRunId: derived.activeLinkedDagRunId,
      effectiveActiveDagRunId: derived.effectiveActiveDagRunId,
      activeDagGoalId: derived.activeDagGoalId,
      activeDagPauseKey: derived.activeDagPauseKey,
      activeDraftTurn: derived.activeDraftTurn,
      gatewayHealth: gateway.gatewayHealth,
      client: gateway.client,
      submissionRegistry: gateway.submissionRegistry,
      setDraftThreads: domain.setDraftThreads,
      setPausedRunIds: domain.setPausedRunIds,
      setGateError: domain.setGateError,
      refreshDagRunForThread: threadDag.refreshDagRunForThread,
    });

  const handleResumeDagRun = async (runId: string): Promise<void> =>
    resumeStudioDagRunAction({
      runId,
      activeWorkspace: gateway.activeWorkspace,
      draftThreads: domain.draftThreads,
      dagRun: domain.dagRun,
      dagRunHistory: domain.dagRunHistory,
      approvalMode: composer.approvalMode,
      dagExcludedModelIds: composer.dagExcludedModelIds,
      client: gateway.client,
      streamStore: gateway.streamStore,
      submissionRegistry: gateway.submissionRegistry,
      setPausedRunIds: domain.setPausedRunIds,
      setSelectedDagMemberId: domain.setSelectedDagMemberId,
      setSelectedSnapshotId: domain.setSelectedSnapshotId,
      setGateError: domain.setGateError,
      refreshDagRunForThread: threadDag.refreshDagRunForThread,
    });

  const handleSubmitDagUserDecision = async (formattedMessage: string): Promise<void> => {
    await dispatchDagUserDecision({
      formattedMessage,
      dagRun: domain.dagRun,
      canResumeWorkspaceDagRun:
        gateway.activeWorkspace !== null &&
        !gateway.activeWorkspace.isLocalDraft &&
        gateway.gatewayHealth === 'online',
      postDagRunEvent: handlePostDagRunEvent,
      resumeDagRun: handleResumeDagRun,
      submitChatFollowup: (message) => handleSubmitChatTurn(message, { kind: 'chat' }),
    });
  };

  return {
    handlePostDagRunEvent,
    handleConvergeCandidate,
    handleForgeSettle,
    handlePauseDagRun,
    handleResumeDagRun,
    handleSubmitDagUserDecision,
  };
}

function useStudioRetryAndHandoffActions(
  input: ChatAndStudioActionsInput,
  handleSubmitChatTurn: ReturnType<typeof useChatSubmitActions>['handleSubmitChatTurn'],
) {
  const { rail, composer, domain, gateway, derived, t } = input;

  const handleRetryFromStage = async (waveIndex: number, targetNodeId?: string): Promise<void> =>
    retryFromStageAction({
      waveIndex,
      targetNodeId,
      activeLinkedDagRunId: derived.activeLinkedDagRunId,
      effectiveActiveDagRunId: derived.effectiveActiveDagRunId,
      activeDagGoalId: derived.activeDagGoalId,
      activeDagPauseKey: derived.activeDagPauseKey,
      effectiveDagState: derived.effectiveDagState,
      projectedWaveDag: derived.projectedWaveDag,
      streamSnapshot: gateway.streamSnapshot,
      activeDraftTurn: derived.activeDraftTurn,
      resolvedActiveThread: derived.resolvedActiveThread,
      activeThreadSummary: derived.activeThreadSummary,
      headerTitle: derived.headerTitle,
      dagAgentCount: composer.dagAgentCount,
      dagModelMode: composer.dagModelMode,
      dagExcludedModelIds: composer.dagExcludedModelIds,
      dagAgentSlots: composer.dagAgentSlots,
      composerSelection: composer.composerSelection,
      approvalMode: composer.approvalMode,
      activeWorkspace: gateway.activeWorkspace,
      workspaces: domain.workspaces,
      dagRun: domain.dagRun,
      dagRunHistory: domain.dagRunHistory,
      discussionSessions: gateway.discussionCtrl.discussionSessions,
      gatewayHealth: gateway.gatewayHealth,
      client: gateway.client,
      streamStore: gateway.streamStore,
      submissionRegistry: gateway.submissionRegistry,
      profilesRef: gateway.settingsCtrl.profilesRef,
      consoleItemMetaByKeyRef: domain.consoleItemMetaByKeyRef,
      refreshProfiles: () => gateway.settingsCtrl.refreshProfiles(),
      setGateError: domain.setGateError,
      setPausedRunIds: domain.setPausedRunIds,
      setDagRunHistory: domain.setDagRunHistory,
      setDagRun: domain.setDagRun,
      handleSubmitChatTurn,
      t,
    });

  const resetPriorPlanExecutions = async (
    payload: DiscussionPlannedExecutionPayload,
    targetWorkspace: WorkspaceRecord | null,
  ): Promise<void> =>
    resetPriorPlanExecutionsAction({
      payload,
      targetWorkspace,
      client: gateway.client,
      gatewayHealth: gateway.gatewayHealth,
      draftThreads: domain.draftThreads,
      threadsByWorkspace: domain.threadsByWorkspace,
      dagRunHistory: domain.dagRunHistory,
      dagRun: domain.dagRun,
      submissionRegistry: gateway.submissionRegistry,
      consoleItemMetaByKeyRef: domain.consoleItemMetaByKeyRef,
      setPausedRunIds: domain.setPausedRunIds,
      setDraftThreads: domain.setDraftThreads,
      setThreadsByWorkspace: domain.setThreadsByWorkspace,
      setDagRunHistory: domain.setDagRunHistory,
      setDagRun: domain.setDagRun,
      setDiscussionSessions: gateway.discussionCtrl.setDiscussionSessions,
    });

  const handleLaunchPlannedExecution = async (
    payload: DiscussionPlannedExecutionPayload,
  ): Promise<void> =>
    launchPlannedExecutionAction({
      payload,
      workspaces: domain.workspaces,
      activeWorkspace: gateway.activeWorkspace,
      activeWorkspaceId: domain.activeWorkspaceId,
      discussionSessions: gateway.discussionCtrl.discussionSessions,
      setExecutionMode: composer.setExecutionMode,
      setApprovalMode: composer.setApprovalMode,
      setWorktreeIsolated: composer.setWorktreeIsolated,
      setEquippedSkillIds: composer.setEquippedSkillIds,
      setComposerSelection: composer.setComposerSelection,
      setDagModelMode: composer.setDagModelMode,
      setDagAgentCount: composer.setDagAgentCount,
      setDagExcludedModelIds: composer.setDagExcludedModelIds,
      setDagAgentSlots: composer.setDagAgentSlots,
      setWorkspaceTab: rail.setWorkspaceTab,
      setWorkspacePaneOpen: rail.setWorkspacePaneOpen,
      setActiveWorkspaceId: domain.setActiveWorkspaceId,
      resetPriorPlanExecutions,
      submitChatTurn: handleSubmitChatTurn,
    });

  return {
    handleRetryFromStage,
    handleLaunchPlannedExecution,
  };
}

export function useChatAndStudioActions(input: ChatAndStudioActionsInput) {
  const submitActions = useChatSubmitActions(input);
  const gateActions = useStudioGateActions(input, submitActions.handleSubmitChatTurn);
  const retryActions = useStudioRetryAndHandoffActions(input, submitActions.handleSubmitChatTurn);
  return { ...submitActions, ...gateActions, ...retryActions };
}

export type ChatAndStudioActions = ReturnType<typeof useChatAndStudioActions>;
