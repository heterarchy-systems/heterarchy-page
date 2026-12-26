import { useEffect } from 'react';
import type { ScheduleTeamTarget } from '../components/center/scheduledFormHelpers';
import type { RailDestination } from '../components/rail/LeftIconRail';
import { useSkipInitialFetch } from '../config/bootstrapPolicy';
import { isRightPaneEligibleView, type WorkspaceRecord } from './appContracts';
import {
  getReadyProjects,
  PROJECT_BLOCK_DESTINATIONS,
  resolveProjectRecordForItem,
  triggerRailViewRefreshes,
} from './appStateHelpers';
import type { AppRailAndModalsState } from './useAppRailAndModalsState';
import type { ComposerDraftState } from './useComposerDraftState';
import type { GatewayBootstrapAndWorkspace } from './useGatewayBootstrapAndWorkspace';
import { useProjectRun } from './useProjectRun';
import type { WorkspaceDomainState } from './useWorkspaceDomainState';
import { inspectRawDagRunAction } from './workspaceLoaders';

function useProjectRunAndWorkspaceOpen(params: {
  readonly rail: AppRailAndModalsState;
  readonly domain: WorkspaceDomainState;
  readonly gateway: GatewayBootstrapAndWorkspace;
}) {
  const { rail, domain, gateway } = params;
  const projectRun = useProjectRun({
    workspace: gateway.selectedProjectRecord,
    view: rail.centerView,
    online: gateway.gatewayHealth === 'online',
    inspect: (workspace, runId, signal) =>
      inspectRawDagRunAction({
        workspace, runId, signal, activeClient: gateway.client,
        knownProfiles: gateway.settingsCtrl.profiles,
        profilesRef: gateway.settingsCtrl.profilesRef,
        refreshProfiles: gateway.settingsCtrl.refreshProfiles,
        consoleItemMetaByKeyRef: domain.consoleItemMetaByKeyRef,
        selectedDagMemberId: null,
        streamStore: gateway.streamStore,
        setDagRun: domain.setDagRun,
        setDagRunHistory: domain.setDagRunHistory,
        setDiffFiles: domain.setDiffFiles,
        setSelectedSnapshotId: domain.setSelectedSnapshotId,
      }),
    show: (workspace, id, targetNodeId) => {
      domain.workspaceDetailControllerRef.current?.abort();
      domain.singleDagRunInspectControllerRef.current?.abort();
      domain.setActiveWorkspaceId(workspace.workspaceId);
      rail.setSelectedBlueprintId(null);
      rail.setSelectedExecutionRunId(id);
      domain.setSelectedNodeId(targetNodeId);
      rail.setDagStudioOpen(false);
      rail.setWorkspacePaneOpen(false);
      rail.setCenterViewRefValue('executions');
      rail.setCenterView('executions');
    },
  });

  const clearActiveConversationState = (): void => {
    domain.setActiveThreadIdRefValue(null);
    domain.setActiveThreadId(null);
    domain.setSelectedNodeId(null);
    domain.setSelectedSnapshotId(null);
    rail.setDagStudioOpen(false);
    rail.setWorkspacePaneOpen(false);
  };

  const openWorkspaceRecord = (record: WorkspaceRecord): void => {
    projectRun.cancel();
    domain.singleDagRunInspectControllerRef.current?.abort();
    domain.workspaceDetailControllerRef.current?.abort();
    domain.setActiveWorkspaceId(record.workspaceId);
    if (gateway.gatewayHealth === 'online') {
      void gateway.settingsCtrl.refreshSkills(record.workspaceId);
      void gateway.loadWorkspaceDetail(record, gateway.settingsCtrl.profiles);
    }
  };

  return { projectRun, clearActiveConversationState, openWorkspaceRecord };
}

function useRailViewNavigation(params: {
  readonly rail: AppRailAndModalsState;
  readonly composer: ComposerDraftState;
  readonly domain: WorkspaceDomainState;
  readonly gateway: GatewayBootstrapAndWorkspace;
}) {
  const skipInitialFetch = useSkipInitialFetch();
  const { rail, composer, domain, gateway } = params;
  const { projectRun, clearActiveConversationState, openWorkspaceRecord } =
    useProjectRunAndWorkspaceOpen({ rail, domain, gateway });

  const handleNewChat = (): void => {
    rail.setCenterViewRefValue('empty');
    clearActiveConversationState();
    rail.setCenterView('empty');
  };

  const openWorkspaceGate = (): void => {
    rail.setCreateProjectError(null);
    rail.setDagStudioOpen(false);
    rail.setWorkspacePaneOpen(false);
    rail.setCenterViewRefValue('workspaces');
    rail.setCenterView('workspaces');
  };

  const handleSelectRailView = (view: RailDestination): void => {
    projectRun.cancel();
    rail.setPendingScheduleTarget(null);
    rail.setScheduleFocusId(null);
    rail.setInboxFocus(null);
    rail.setDagStudioOpen(false);
    rail.setCenterViewRefValue(view);
    rail.setCenterView(view);
    rail.setViewHistory((prev) => {
      const sliced = prev.slice(0, rail.viewHistoryIndex + 1);
      if (sliced.at(-1) === view) return sliced;
      rail.setViewHistoryIndex(sliced.length);
      return [...sliced, view];
    });
    if (!isRightPaneEligibleView(view)) rail.setWorkspacePaneOpen(false);
    triggerRailViewRefreshes({
      view,
      skipInitialFetch,
      isOnline: gateway.gatewayHealth === 'online',
      cliSettingsIsNull: gateway.settingsCtrl.cliSettings === null,
      refreshDaemonLogs: gateway.settingsCtrl.refreshDaemonLogs,
      refreshBrokerAndOAuth: gateway.settingsCtrl.refreshBrokerAndOAuth,
      refreshCliSettings: gateway.settingsCtrl.refreshCliSettings,
      refreshRuntimeSettings: gateway.settingsCtrl.runtimeSettingsState.refresh,
      refreshDiscussionPersonas: gateway.discussionCtrl.refreshDiscussionPersonas,
      refreshNativeOrganizations: gateway.nativeOrganizations.refresh,
      refreshConsoleHub: gateway.settingsCtrl.refreshConsoleHub,
      refreshDiscussionSessions: gateway.discussionCtrl.refreshDiscussionSessions,
      refreshQuotaUsage: () => gateway.quotaUsage.refresh(),
    });
  };

  const handleNewProjectChat = (): void => {
    const record = gateway.selectedProjectRecord;
    if (record !== null && record.workspaceId !== domain.activeWorkspaceId) {
      openWorkspaceRecord(record);
    }
    handleNewChat();
  };

  const handleSelectRailEntry = (view: RailDestination): void => {
    if (view === 'workspaces') {
      openWorkspaceGate();
      return;
    }
    const projectEntry = PROJECT_BLOCK_DESTINATIONS.has(view);
    const record = projectEntry ? gateway.selectedProjectRecord : null;
    const outside = record !== null && record.workspaceId !== domain.activeWorkspaceId;
    if (outside) {
      gateway.discussionCtrl.clearSelectedDiscussionId();
      domain.setActiveThreadIdRefValue(null);
      domain.setActiveThreadId(null);
      openWorkspaceRecord(record);
    }
    if (view === 'thread' && (outside || domain.activeThreadId === null)) {
      handleSelectRailView('empty');
      handleNewChat();
      return;
    }
    handleSelectRailView(view);
  };

  const handleOpenScheduledView = (): void => {
    handleSelectRailView('scheduled');
    rail.setScheduledViewNonce((prev) => prev + 1);
  };

  const handleOpenScheduledViewForTeam = (target: ScheduleTeamTarget): void => {
    handleOpenScheduledView();
    rail.setPendingScheduleTarget(target);
  };

  const handleStartNewDiscussion = (): void => {
    gateway.discussionCtrl.clearSelectedDiscussionId();
    domain.setActiveThreadIdRefValue(null);
    domain.setActiveThreadId(null);
    gateway.discussionCtrl.setDiscussionSessionNonce((prev) => prev + 1);
    handleSelectRailView('discussion');
  };

  const handleStartNewDagComposer = (): void => {
    composer.setExecutionMode('dag');
    handleNewProjectChat();
  };

  const handleStartNewSchedule = (): void => {
    handleOpenScheduledView();
    rail.setScheduleCreateNonce((prev) => prev + 1);
  };

  const handleJumpFromStudioToDecisionInbox = (): void => {
    rail.setDagStudioOpen(false);
    handleSelectRailView('inbox');
    void gateway.ownerDecisionInbox.refresh('replace');
  };

  return {
    projectRun, clearActiveConversationState, handleNewChat, openWorkspaceGate,
    handleSelectRailView, openWorkspaceRecord, handleNewProjectChat,
    handleSelectRailEntry, handleOpenScheduledView, handleOpenScheduledViewForTeam,
    handleStartNewDiscussion, handleStartNewDagComposer, handleStartNewSchedule,
    handleJumpFromStudioToDecisionInbox,
  };
}

export function useAppNavigationActions(params: {
  readonly rail: AppRailAndModalsState;
  readonly composer: ComposerDraftState;
  readonly domain: WorkspaceDomainState;
  readonly gateway: GatewayBootstrapAndWorkspace;
}) {
  const { rail, domain, gateway } = params;
  const core = useRailViewNavigation(params);

  const goToWorkspaces = (): void => {
    gateway.projectSelection.leaveProject();
    core.projectRun.cancel();
    domain.singleDagRunInspectControllerRef.current?.abort();
    domain.workspaceDetailControllerRef.current?.abort();
    gateway.workspaceRefresher.cancel();
    rail.setCreateProjectError(null);
    domain.setActiveWorkspaceId(null);
    domain.setDagRun(null);
    domain.setDagRunHistory([]);
    domain.setRawWorkspaceDagRuns({ status: 'idle', workspaceId: null, runs: [], error: null });
    domain.setDagState({ kind: 'none' });
    domain.setDagHistory([]);
    domain.setActiveDagRunId(null);
    domain.setDagProgress(null);
    domain.setDiffFiles([]);
    rail.setSelectedBlueprintId(null);
    rail.setExtraBlueprintDrafts([]);
    core.clearActiveConversationState();
    gateway.discussionCtrl.clearSelectedDiscussionId();
    core.handleSelectRailView('workspaces');
    rail.setViewHistory(['workspaces']);
    rail.setViewHistoryIndex(0);
  };

  const handleNavigateBack = (): void => {
    if (rail.viewHistoryIndex <= 0) return;
    const nextIndex = rail.viewHistoryIndex - 1;
    const target = rail.viewHistory[nextIndex];
    if (target === 'workspaces') {
      goToWorkspaces();
      return;
    }
    if (target !== undefined) {
      rail.setViewHistoryIndex(nextIndex);
      rail.setCenterView(target);
      if (!isRightPaneEligibleView(target)) rail.setWorkspacePaneOpen(false);
    }
  };

  const handleNavigateForward = (): void => {
    if (rail.viewHistoryIndex >= rail.viewHistory.length - 1) return;
    const nextIndex = rail.viewHistoryIndex + 1;
    const target = rail.viewHistory[nextIndex];
    if (target !== undefined) {
      rail.setViewHistoryIndex(nextIndex);
      rail.setCenterView(target);
      if (!isRightPaneEligibleView(target)) rail.setWorkspacePaneOpen(false);
    }
  };

  const handleSelectProject = (projectId: string): void => {
    const project = getReadyProjects(gateway.projectSelection.projects).find(
      (p) => p.projectId === projectId,
    );
    if (project === undefined) return;
    const alreadyOpenSameWorkspace =
      gateway.selectedProjectId === projectId && domain.activeWorkspaceId === project.workspaceId;
    gateway.projectSelection.selectProject(projectId);
    if (alreadyOpenSameWorkspace) {
      core.handleSelectRailView('home');
      return;
    }
    gateway.discussionCtrl.clearSelectedDiscussionId();
    rail.setSelectedBlueprintId(null);
    core.clearActiveConversationState();
    core.handleSelectRailView('home');
    core.openWorkspaceRecord(resolveProjectRecordForItem(domain.workspaces, project));
  };

  useEffect(() => {
    domain.registerOpenGovernanceProject((projectId: string): void => {
      const project = getReadyProjects(gateway.projectSelection.projects).find(
        (p) => p.projectId === projectId,
      );
      if (project === undefined) return;
      // A selected project sharing the decision's workspace already shows that organization: keep it.
      if (gateway.selectedProject?.workspaceId.toLowerCase() !== project.workspaceId.toLowerCase()) {
        gateway.projectSelection.selectProject(projectId);
        gateway.discussionCtrl.clearSelectedDiscussionId();
        core.openWorkspaceRecord(resolveProjectRecordForItem(domain.workspaces, project));
      }
      core.handleSelectRailView('organization');
    });
  });

  return {
    ...core,
    goToWorkspaces,
    handleNavigateBack,
    handleNavigateForward,
    handleSelectProject,
  };
}

export type AppNavigationActions = ReturnType<typeof useAppNavigationActions>;
