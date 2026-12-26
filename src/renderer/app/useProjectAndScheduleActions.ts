import type { TFunction } from 'i18next';
import type {
  AutopilotPreflightCoverageRequest,
  ConsoleProjectItem,
  DagBlueprintDraftItem,
  ScheduleApprovalDecision,
} from '../api/types';
import type { TeamLaunchDagRequest } from '../components/center/organizationTeamExecution';
import {
  mapBlueprintRosterToComposerSlots,
  upsertScopedExtraBlueprintDraft,
} from '../components/executions/executionsModel';
import { inferProjectDisplayName } from '../components/sidebar/projectUniqueness';
import { useSkipInitialFetch } from '../config/bootstrapPolicy';
import { resolveProjectRecordForItem } from './appStateHelpers';
import { selectDiscussionSessionByIdAction } from './discussionHandoffActions';
import type { AppDerivedViewState } from './useAppDerivedViewState';
import type { AppNavigationActions } from './useAppNavigationActions';
import type { AppRailAndModalsState } from './useAppRailAndModalsState';
import type { ChatAndStudioActions } from './useChatAndStudioActions';
import type { ComposerDraftState } from './useComposerDraftState';
import type { GatewayBootstrapAndWorkspace } from './useGatewayBootstrapAndWorkspace';
import type { ThreadAndDagActions } from './useThreadAndDagActions';
import type { WorkspaceDomainState } from './useWorkspaceDomainState';
import {
  createConsoleProjectAction,
  deleteConsoleProjectsAction,
} from './workspaceProjectActions';

interface ProjectAndScheduleParams {
  readonly rail: AppRailAndModalsState;
  readonly composer: ComposerDraftState;
  readonly domain: WorkspaceDomainState;
  readonly gateway: GatewayBootstrapAndWorkspace;
  readonly derived: AppDerivedViewState;
  readonly nav: AppNavigationActions;
  readonly threadDag: ThreadAndDagActions;
  readonly chatStudio: ChatAndStudioActions;
  readonly t: TFunction;
}

function useProjectCrudActions(params: ProjectAndScheduleParams) {
  const skipInitialFetch = useSkipInitialFetch();
  const { rail, domain, gateway, derived, nav, t } = params;

  const handleCreateProject = async (input: {
    readonly displayName: string;
    readonly hostPath: string;
  }): Promise<void> => {
    const created = await createConsoleProjectAction({
      input,
      existingProjectSummaries: derived.existingProjectSummaries,
      createProjectInFlightRef: rail.createProjectInFlightRef,
      client: gateway.client,
      gatewayHealth: gateway.gatewayHealth,
      skipInitialFetch,
      setCreateProjectBusy: rail.setCreateProjectBusy,
      setCreateProjectError: rail.setCreateProjectError,
      setCreateProjectOpen: rail.setCreateProjectOpen,
      setLocalDrafts: domain.setLocalDrafts,
      setWorkspaces: domain.setWorkspaces,
      setActiveWorkspaceId: domain.setActiveWorkspaceId,
      ensureWorkspaceScopeReady: gateway.ensureWorkspaceScopeReady,
      t,
    });
    if (created === null) return;
    gateway.applyProjectList(created.projects);
    gateway.projectSelection.selectProject(created.project.projectId);
    nav.clearActiveConversationState();
    nav.handleSelectRailView('home');
    nav.openWorkspaceRecord(resolveProjectRecordForItem(domain.workspaces, created.project));
    gateway.ownerDecisionInbox.notifyMutationSettled();
  };

  /** A desktop folder (picked or dropped) is registered under its folder name and opened. */
  const handleRegisterFolder = async (hostPath: string | null): Promise<void> => {
    if (hostPath === null || hostPath.length === 0) return;
    await handleCreateProject({ displayName: inferProjectDisplayName(hostPath), hostPath }).catch(
      () => {
        // The error is already shown through createProjectError.
      },
    );
  };

  const removeWorkspace = async (expected: ConsoleProjectItem): Promise<void> => {
    const listed = await deleteConsoleProjectsAction({
      expected,
      workspaces: domain.workspaces,
      activeWorkspaceId: domain.activeWorkspaceId,
      activeThreadId: domain.activeThreadId,
      centerView: rail.centerView,
      threadsByWorkspace: domain.threadsByWorkspace,
      draftThreads: domain.draftThreads,
      discussionSessions: gateway.discussionCtrl.discussionSessions,
      client: gateway.client,
      setLocalDrafts: domain.setLocalDrafts,
      setWorkspaces: domain.setWorkspaces,
      setThreadsByWorkspace: domain.setThreadsByWorkspace,
      setActiveWorkspaceId: domain.setActiveWorkspaceId,
      setSelectedNodeId: domain.setSelectedNodeId,
      setSelectedSnapshotId: domain.setSelectedSnapshotId,
      setDagState: domain.setDagState,
      setDagProgress: domain.setDagProgress,
      setDagHistory: domain.setDagHistory,
      setActiveDagRunId: domain.setActiveDagRunId,
      setDagRun: domain.setDagRun,
      setDagRunHistory: domain.setDagRunHistory,
      setDiffFiles: domain.setDiffFiles,
      setGovernanceRevision: domain.setGovernanceRevision,
      setWorkspacePaneOpen: rail.setWorkspacePaneOpen,
      setActiveThreadId: domain.setActiveThreadId,
      setDagStudioOpen: rail.setDagStudioOpen,
      setCenterView: rail.setCenterView,
      t,
    }).catch((error: unknown) => {
      // Reconcile the project list before another removal is offered. Never replay a delete.
      gateway.reloadProjects();
      throw error;
    });
    gateway.applyProjectList(listed);
    gateway.ownerDecisionInbox.notifyMutationSettled();
    nav.goToWorkspaces();
  };

  return { handleCreateProject, handleRegisterFolder, removeWorkspace };
}

function useScheduleAndBlueprintActions(params: ProjectAndScheduleParams) {
  const { rail, composer, gateway, derived, nav, threadDag, chatStudio, t } = params;

  const handleSelectDiscussionSessionById = (sessionId: string, targetTurnSeq?: number): void => {
    selectDiscussionSessionByIdAction({
      sessionId,
      targetTurnSeq,
      allVisibleThreads: derived.allVisibleThreads,
      discussionSessions: gateway.discussionCtrl.discussionSessions,
      discussionRoomRef: gateway.discussionCtrl.discussionRoomRef,
      setFocusDiscussionTurn: gateway.discussionCtrl.setFocusDiscussionTurn,
      handleSelectThread: threadDag.handleSelectThread,
      t,
    });
  };

  const handleLaunchOrganizationTeamDag = async (request: TeamLaunchDagRequest): Promise<void> => {
    const record = gateway.selectedProjectRecord;
    const target =
      record?.isLocalDraft === true ? await gateway.ensureWorkspaceScopeReady(record) : record;
    if (target === null || target.isLocalDraft) {
      throw new Error(t('organization.launch.projectMissing'));
    }
    composer.setSelectedDagTeamId(request.teamId);
    composer.setExecutionMode('dag');
    await chatStudio.handleSubmitChatTurn(
      request.prompt,
      { kind: 'native', mode: 'dag', count: Math.max(2, Math.min(12, request.memberCount + 1)) },
      {
        forceNewThread: true,
        openStudio: true,
        teamId: request.teamId,
        organizationId: request.organizationId,
        targetWorkspace: target,
        launchAcceptance: request.launchAcceptance,
        preferredTitle: `${request.teamName} · ${request.prompt.slice(0, 36)}`,
      },
    );
  };

  const commitSchedulesAndInbox = (
    next: Parameters<typeof gateway.settingsCtrl.setSchedules>[0],
  ): void => {
    gateway.settingsCtrl.setSchedules(next);
    gateway.ownerDecisionInbox.notifyMutationSettled();
  };

  const handleDecideScheduleApproval = async (
    scheduleId: string,
    decision: ScheduleApprovalDecision,
  ): Promise<void> => {
    commitSchedulesAndInbox((await gateway.client.decideScheduleApproval(scheduleId, decision)).schedules);
  };

  const handleOpenDiscussionBlueprintInStudio = (draft: DagBlueprintDraftItem): void => {
    rail.setExtraBlueprintDrafts((prev) =>
      upsertScopedExtraBlueprintDraft(prev, {
        workspaceId: gateway.selectedProject?.workspaceId ?? null,
        projectId: gateway.selectedProjectId,
        draft,
      }),
    );
    rail.setSelectedBlueprintId(draft.id);
    nav.handleSelectRailView('executions');
  };

  const handleLaunchBlueprintDraft = (draft: DagBlueprintDraftItem): void => {
    rail.setPendingBlueprintPrompt(draft.promptText);
    const blueprintSlots = mapBlueprintRosterToComposerSlots(draft);
    if (blueprintSlots.length > 0) {
      composer.setDagAgentSlots(blueprintSlots);
      composer.setDagAgentCount(blueprintSlots.length);
    }
    rail.setSelectedBlueprintId(null);
    composer.setExecutionMode('dag');
    nav.handleNewProjectChat();
  };

  const handleEvaluateDagPreflightCoverage = (
    request: AutopilotPreflightCoverageRequest,
    signal?: AbortSignal,
  ) => gateway.client.evaluateAutopilotPreflightCoverage(request, signal);

  return {
    handleSelectDiscussionSessionById,
    handleLaunchOrganizationTeamDag,
    commitSchedulesAndInbox,
    handleDecideScheduleApproval,
    handleOpenDiscussionBlueprintInStudio,
    handleLaunchBlueprintDraft,
    handleEvaluateDagPreflightCoverage,
  };
}

export function useProjectAndScheduleActions(params: ProjectAndScheduleParams) {
  const projectCrud = useProjectCrudActions(params);
  const scheduleAndBlueprints = useScheduleAndBlueprintActions(params);
  return { ...projectCrud, ...scheduleAndBlueprints };
}

export type ProjectAndScheduleActions = ReturnType<typeof useProjectAndScheduleActions>;
