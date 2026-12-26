import { executeDagRunShutdown, type DagRunShutdownOutcome } from '../components/center/executionRunControl';
import type { ThreadSummary } from '../components/types/uiModels';
import type { WorkspaceRecord } from './appContracts';
import { resolveDagStudioGoalTarget, stripDagRunPrefix } from './appStateHelpers';
import { mapDagRunInspection } from './dagRunViewMappers';
import {
  renameDagRunAction,
  renameThreadAction,
  toggleFavoriteDagRunAction,
  toggleFavoriteThreadAction,
} from './runAndThreadMutations';
import {
  deleteDagRunAction,
  deleteOrchestrationDagRunAction,
  deleteThreadAction,
  persistNonDiscussionThreadMetaAction,
  refreshDagRunForThreadAction,
  selectDagNodeAction,
  selectThreadAction,
} from './threadMetadataActions';
import type { AppDerivedViewState } from './useAppDerivedViewState';
import type { AppRailAndModalsState } from './useAppRailAndModalsState';
import type { ComposerDraftState } from './useComposerDraftState';
import type { GatewayBootstrapAndWorkspace } from './useGatewayBootstrapAndWorkspace';
import type { WorkspaceDomainState } from './useWorkspaceDomainState';
import { inspectRawDagRunAction } from './workspaceLoaders';

interface ThreadAndDagParams {
  readonly rail: AppRailAndModalsState;
  readonly composer: ComposerDraftState;
  readonly domain: WorkspaceDomainState;
  readonly gateway: GatewayBootstrapAndWorkspace;
  readonly derived: AppDerivedViewState;
}

function useDagStudioOpenAndShutdown(params: ThreadAndDagParams) {
  const { rail, composer, domain, gateway, derived } = params;

  const handleOpenDagStudioForGoal = (targetGoalOrRunId?: string): void => {
    composer.setExecutionMode('dag');
    const resolved = resolveDagStudioGoalTarget({
      targetGoalOrRunId,
      activeWorkspaceId: domain.activeWorkspaceId,
      dagRunHistory: domain.dagRunHistory,
      rawWorkspaceDagRuns: domain.rawWorkspaceDagRuns,
      dagHistory: domain.dagHistory,
    });
    if (resolved.matchedDagRun !== null) domain.setDagRun(resolved.matchedDagRun);
    if (resolved.activeDagRunId !== null) domain.setActiveDagRunId(resolved.activeDagRunId);
    rail.setCenterView('thread');
    rail.setDagStudioOpen(true);
    rail.setWorkspacePaneOpen(false);
    const targetWorkspace = gateway.activeWorkspace;
    if (resolved.uninspectedRawRun !== null && targetWorkspace !== null && gateway.gatewayHealth === 'online') {
      domain.singleDagRunInspectControllerRef.current?.abort();
      const controller = new AbortController();
      domain.singleDagRunInspectControllerRef.current = controller;
      void inspectRawDagRunAction({
        workspace: targetWorkspace,
        runId: resolved.uninspectedRawRun.dagRunId,
        setDagRunHistory: domain.setDagRunHistory,
        activeClient: gateway.client,
        knownProfiles: gateway.settingsCtrl.profiles,
        profilesRef: gateway.settingsCtrl.profilesRef,
        refreshProfiles: gateway.settingsCtrl.refreshProfiles,
        consoleItemMetaByKeyRef: domain.consoleItemMetaByKeyRef,
        selectedDagMemberId: domain.selectedDagMemberId,
        streamStore: gateway.streamStore,
        setDagRun: domain.setDagRun,
        setDiffFiles: domain.setDiffFiles,
        setSelectedSnapshotId: domain.setSelectedSnapshotId,
        signal: controller.signal,
      });
    } else if (
      resolved.resolvedGoalId !== null &&
      targetWorkspace !== null &&
      !targetWorkspace.isLocalDraft &&
      gateway.gatewayHealth === 'online'
    ) {
      void gateway.loadForgeDagForWorkspace(targetWorkspace, resolved.resolvedGoalId);
    }
  };

  const handleShutdownDagRun = async (targetDagOrRunId: string): Promise<DagRunShutdownOutcome> => {
    const targetDagRunId = stripDagRunPrefix(targetDagOrRunId);
    const ws =
      gateway.activeWorkspace !== null && !gateway.activeWorkspace.isLocalDraft
        ? gateway.activeWorkspace
        : null;
    return executeDagRunShutdown({
      targetDagRunId,
      workspaceId: ws?.workspaceId ?? null,
      gatewayOnline: gateway.gatewayHealth === 'online',
      client: gateway.client,
      submissionRegistry: gateway.submissionRegistry,
      knownProfiles: () => gateway.settingsCtrl.profilesRef.current,
      refreshProfiles: () => gateway.settingsCtrl.refreshProfiles(),
      mapInspection: (inspection, events, effectiveProfiles) =>
        mapDagRunInspection(inspection, events, effectiveProfiles, null),
      setDraftThreads: domain.setDraftThreads,
      onUpsertDagRun: (mapped) => {
        domain.setDagRunHistory((prev) =>
          prev.some((item) => item.dagRunId === mapped.dagRunId)
            ? prev.map((item) => (item.dagRunId === mapped.dagRunId ? mapped : item))
            : [mapped, ...prev],
        );
        domain.setDagRun((prev) =>
          prev === null || prev.dagRunId === mapped.dagRunId ? mapped : prev,
        );
      },
      onGateError: domain.setGateError,
      onReloadWorkspace: () => {
        if (ws !== null) {
          void gateway.loadWorkspaceDetail(ws, gateway.settingsCtrl.profilesRef.current);
        }
      },
    });
  };

  const handleSelectDagNode = (nodeId: string): void => {
    selectDagNodeAction({
      nodeId,
      dagStudioOpen: rail.dagStudioOpen,
      dagRun: domain.dagRun,
      dagRunHistory: domain.dagRunHistory,
      draftThreads: domain.draftThreads,
      projectedWaveDag: derived.projectedWaveDag,
      activeWorkspace: gateway.activeWorkspace,
      gatewayHealth: gateway.gatewayHealth,
      client: gateway.client,
      streamStore: gateway.streamStore,
      setSelectedNodeId: domain.setSelectedNodeId,
      setCenterView: rail.setCenterView,
      setSelectedDagMemberId: domain.setSelectedDagMemberId,
      setSelectedSnapshotId: domain.setSelectedSnapshotId,
    });
  };

  return { handleOpenDagStudioForGoal, handleShutdownDagRun, handleSelectDagNode };
}

function useDagRunListMutations(params: ThreadAndDagParams) {
  const { domain, gateway } = params;

  const handleDeleteOrchestrationDagRun = (targetDagRunId: string): void => {
    deleteOrchestrationDagRunAction({
      targetDagRunId,
      client: gateway.client,
      activeWorkspace: gateway.activeWorkspace,
      gatewayHealth: gateway.gatewayHealth,
      dagRunHistory: domain.dagRunHistory,
      dagRun: domain.dagRun,
      submissionRegistry: gateway.submissionRegistry,
      streamStore: gateway.streamStore,
      consoleItemMetaByKeyRef: domain.consoleItemMetaByKeyRef,
      setDagRunHistory: domain.setDagRunHistory,
      setDagRun: domain.setDagRun,
    });
  };

  const handleDeleteDagRun = (targetDagId: string): void => {
    deleteDagRunAction({
      targetDagId,
      client: gateway.client,
      activeWorkspace: gateway.activeWorkspace,
      gatewayHealth: gateway.gatewayHealth,
      dagHistory: domain.dagHistory,
      dagState: domain.dagState,
      dagRunHistory: domain.dagRunHistory,
      dagRun: domain.dagRun,
      submissionRegistry: gateway.submissionRegistry,
      streamStore: gateway.streamStore,
      handleDeleteOrchestrationDagRun,
      setSelectedNodeId: domain.setSelectedNodeId,
      setSelectedSnapshotId: domain.setSelectedSnapshotId,
      setDagHistory: domain.setDagHistory,
      setActiveDagRunId: domain.setActiveDagRunId,
      setDagState: domain.setDagState,
    });
  };

  const handleToggleFavoriteDagRun = (targetDagId: string): void => {
    toggleFavoriteDagRunAction({
      targetDagId,
      client: gateway.client,
      setDagHistory: domain.setDagHistory,
      setDagRunHistory: domain.setDagRunHistory,
      setDagRun: domain.setDagRun,
    });
  };

  const handleRenameDagRun = (targetDagId: string, newTitle: string): void => {
    renameDagRunAction({
      targetDagId,
      newTitle,
      client: gateway.client,
      setDagHistory: domain.setDagHistory,
      setDagRunHistory: domain.setDagRunHistory,
      setDagRun: domain.setDagRun,
    });
  };

  const refreshActiveWorkspaceForgeDag = (): void => {
    if (gateway.activeWorkspace === null || gateway.gatewayHealth !== 'online') return;
    const targetGoalId = domain.dagState.kind === 'found' ? domain.dagState.goalId : null;
    if (!gateway.activeWorkspace.isLocalDraft) {
      void gateway.loadForgeDagForWorkspace(gateway.activeWorkspace, targetGoalId);
      return;
    }
    void gateway.ensureWorkspaceScopeReady(gateway.activeWorkspace, undefined, gateway.client, {
      swallowErrors: true,
    }).then((ready) => {
      if (ready !== null && !ready.isLocalDraft) {
        void gateway.loadForgeDagForWorkspace(ready, targetGoalId);
      }
    });
  };

  return {
    handleDeleteDagRun,
    handleToggleFavoriteDagRun,
    handleRenameDagRun,
    refreshActiveWorkspaceForgeDag,
  };
}

function useThreadMetaMutations(params: ThreadAndDagParams) {
  const { rail, domain, gateway } = params;

  const persistNonDiscussionThreadMeta = (
    thread: ThreadSummary,
    patch: {
      readonly customTitle?: string | undefined;
      readonly isFavorite?: boolean | undefined;
    },
  ): void => {
    persistNonDiscussionThreadMetaAction({
      thread,
      patch,
      client: gateway.client,
      consoleItemMetaByKeyRef: domain.consoleItemMetaByKeyRef,
    });
  };

  const handleToggleFavoriteThread = (thread: ThreadSummary): void => {
    toggleFavoriteThreadAction({
      thread,
      client: gateway.client,
      setDiscussionSessions: gateway.discussionCtrl.setDiscussionSessions,
      setDraftThreads: domain.setDraftThreads,
      setThreadsByWorkspace: domain.setThreadsByWorkspace,
      setDagRunHistory: domain.setDagRunHistory,
      setDagRun: domain.setDagRun,
      persistNonDiscussionThreadMeta,
    });
  };

  const handleRenameThread = (thread: ThreadSummary, newTitle: string): void => {
    renameThreadAction({
      thread,
      newTitle,
      client: gateway.client,
      renamedDiscussionIdsRef: gateway.discussionCtrl.renamedDiscussionIdsRef,
      setDiscussionSessions: gateway.discussionCtrl.setDiscussionSessions,
      setDraftThreads: domain.setDraftThreads,
      setThreadsByWorkspace: domain.setThreadsByWorkspace,
      setDagRunHistory: domain.setDagRunHistory,
      setDagRun: domain.setDagRun,
      persistNonDiscussionThreadMeta,
    });
  };

  const handleDeleteThread = (thread: ThreadSummary): void => {
    deleteThreadAction({
      thread,
      client: gateway.client,
      activeWorkspace: gateway.activeWorkspace,
      activeThreadId: domain.activeThreadId,
      gatewayHealth: gateway.gatewayHealth,
      dagRunHistory: domain.dagRunHistory,
      dagRun: domain.dagRun,
      submissionRegistry: gateway.submissionRegistry,
      consoleItemMetaByKeyRef: domain.consoleItemMetaByKeyRef,
      selectedDiscussionIdRef: gateway.discussionCtrl.selectedDiscussionIdRef,
      activeThreadIdRef: domain.activeThreadIdRef,
      centerViewRef: rail.centerViewRef,
      deleteDiscussionSession: gateway.discussionCtrl.deleteDiscussionSession,
      setDiscussionSessions: gateway.discussionCtrl.setDiscussionSessions,
      setDraftThreads: domain.setDraftThreads,
      setThreadsByWorkspace: domain.setThreadsByWorkspace,
      setDagRunHistory: domain.setDagRunHistory,
      setDagRun: domain.setDagRun,
      setActiveThreadId: domain.setActiveThreadId,
      setDagStudioOpen: rail.setDagStudioOpen,
      setWorkspacePaneOpen: rail.setWorkspacePaneOpen,
      setDiscussionSessionNonce: gateway.discussionCtrl.setDiscussionSessionNonce,
      setCenterView: rail.setCenterView,
    });
  };

  return {
    handleToggleFavoriteThread,
    handleRenameThread,
    handleDeleteThread,
  };
}

function useThreadSelectionAndPaneActions(params: ThreadAndDagParams) {
  const { rail, composer, domain, gateway } = params;

  const refreshDagRunForThread = async (
    workspace: WorkspaceRecord,
    rawRunId: string,
    bindObservableStreams: boolean,
    selectAsActiveRun = false,
  ): Promise<void> =>
    refreshDagRunForThreadAction({
      workspace,
      rawRunId,
      bindObservableStreams,
      selectAsActiveRun,
      client: gateway.client,
      profilesRef: gateway.settingsCtrl.profilesRef,
      consoleItemMetaByKeyRef: domain.consoleItemMetaByKeyRef,
      refreshProfiles: () => gateway.settingsCtrl.refreshProfiles(),
      setDagRunHistory: domain.setDagRunHistory,
      setDagRun: domain.setDagRun,
      setSelectedDagMemberId: domain.setSelectedDagMemberId,
      setSelectedSnapshotId: domain.setSelectedSnapshotId,
      openMemberStreamIfReady: gateway.openMemberStreamIfReady,
    });

  const handleSelectThread = (thread: ThreadSummary): void => {
    selectThreadAction(
      {
        client: gateway.client,
        gatewayHealth: gateway.gatewayHealth,
        workspaces: domain.workspaces,
        activeWorkspace: gateway.activeWorkspace,
        activeWorkspaceId: domain.activeWorkspaceId,
        discussionSessions: gateway.discussionCtrl.discussionSessions,
        draftThreads: domain.draftThreads,
        dagRunHistory: domain.dagRunHistory,
        dagRun: domain.dagRun,
        dagState: domain.dagState,
        selectedDiscussionIdRef: gateway.discussionCtrl.selectedDiscussionIdRef,
        activeThreadIdRef: domain.activeThreadIdRef,
        centerViewRef: rail.centerViewRef,
        discussionRoomRef: gateway.discussionCtrl.discussionRoomRef,
        setActiveThreadId: domain.setActiveThreadId,
        setActiveWorkspaceId: domain.setActiveWorkspaceId,
        setDagStudioOpen: rail.setDagStudioOpen,
        setWorkspacePaneOpen: rail.setWorkspacePaneOpen,
        setCenterView: rail.setCenterView,
        setExecutionMode: composer.setExecutionMode,
        setSelectedNodeId: domain.setSelectedNodeId,
        setSelectedSnapshotId: domain.setSelectedSnapshotId,
        setSelectedDagMemberId: domain.setSelectedDagMemberId,
        setActiveDagRunId: domain.setActiveDagRunId,
        setDagRun: domain.setDagRun,
        handleDiscussionSessionChange: gateway.discussionCtrl.handleDiscussionSessionChange,
        openMemberStreamIfReady: gateway.openMemberStreamIfReady,
        refreshDagRunForThread,
        loadForgeDagForWorkspace: gateway.loadForgeDagForWorkspace,
      },
      thread,
    );
  };

  const handleOpenFileDiff = (filePath: string): void => {
    rail.setSelectedDiffFilePath(filePath);
    rail.setWorkspaceTab('changes');
    rail.setWorkspacePaneOpen(true);
  };

  const handleOpenDagTab = (): void => {
    rail.setWorkspaceTab('dag');
    rail.setWorkspacePaneOpen(true);
  };

  const handleRunSlashAction = (actionId: string): void => {
    switch (actionId) {
      case 'action:plan':
        composer.setExecutionMode('dag');
        rail.setCenterView('thread');
        rail.setDagStudioOpen(true);
        rail.setWorkspacePaneOpen(false);
        break;
      case 'action:clear':
        composer.composerBridgeRef.current?.setText('');
        composer.setEquippedSkillIds([]);
        break;
    }
  };

  return {
    refreshDagRunForThread,
    handleSelectThread,
    handleOpenFileDiff,
    handleOpenDagTab,
    handleRunSlashAction,
  };
}

export function useThreadAndDagActions(params: ThreadAndDagParams) {
  const studioOps = useDagStudioOpenAndShutdown(params);
  const runMutations = useDagRunListMutations(params);
  const threadMeta = useThreadMetaMutations(params);
  const threadSelection = useThreadSelectionAndPaneActions(params);
  return { ...studioOps, ...runMutations, ...threadMeta, ...threadSelection };
}

export type ThreadAndDagActions = ReturnType<typeof useThreadAndDagActions>;
