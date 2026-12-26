import { useEffect, useMemo } from 'react';
import type { TFunction } from 'i18next';
import { resolveHeaderStudioToggleVisibility } from '../api/dagRunLiveSyncHelpers';
import type { ForgeDagProgressResponse } from '../api/types';
import { useProjectSituationBoard } from '../hooks/useProjectSituationBoard';
import { useOrganizationDagDirectory } from '../hooks/useOrganizationDagDirectory';
import type { DiscussionHandoffDefaults } from '../components/center/DiscussionRoom';
import { resolveActiveLinkedDagRunId } from '../components/center/dagRunAuthority';
import { resolveSelectedProjectedWaveDag } from '../components/center/executionFlowCompletion';
import { mergeComposerSkillDirectory } from '../components/center/executionRunControl';
import { extractNativeTeamOptions } from '../components/center/organizationTeamExecution';
import { buildPlanExecutionStatusIndex } from '../components/center/planExecutionStatus';
import { buildResyncBannerView } from '../components/center/realtimeWorkspaceSync';
import { restoreStudioSnapshotIfMissing } from '../components/center/snapshotRestoreHelpers';
import {
  buildEffectiveDagHistory,
  projectOrchestrationWaveToDagState,
  resolveLinkedDagRunForDagStudio,
} from '../components/center/waveDagProjection';
import {
  extractBlueprintDraftsFromDiscussions,
  mergeBlueprintDrafts,
  selectScopedExtraBlueprintDrafts,
} from '../components/executions/executionsModel';
import type { ExistingProjectSummary } from '../components/sidebar/projectUniqueness';
import type {
  ActiveThreadView,
  DagRunHistoryItem,
  DagStateView,
  ProjectWorkspaceView,
  StreamDisplayState,
  ThreadSummary,
  WorkspaceSkillView,
} from '../components/types/uiModels';
import { resolveDiscussionChromeState } from '../components/workspace/discussionPaneHelpers';
import {
  CENTER_VIEW_TITLE_KEYS,
  readBufferForNodeFromSnapshot,
  resolveProjectGateActive,
  safeParseNodeId,
} from './appContracts';
import { getReadyProjects } from './appStateHelpers';
import {
  resolveActiveThreadView,
  resolveStudioNodeStream,
} from './dagRunViewMappers';
import {
  discussionSnapshotToThreadSummary,
  draftTurnToThreadSummary,
} from './discussionSnapshotMappers';
import { deriveActiveProjectNavigationContext } from './navigationLayout';
import {
  buildProjectWorkspaceViews,
  buildRecentThreadSummaries,
  collectLocalDagRunIds,
  collectMatchedDiscussionSessionIds,
} from './sidebarProjection';
import type { AppRailAndModalsState } from './useAppRailAndModalsState';
import type { ComposerDraftState } from './useComposerDraftState';
import { useFullScreenStudioConvergence } from './useDagConvergenceProjection';
import type { GatewayBootstrapAndWorkspace } from './useGatewayBootstrapAndWorkspace';
import { useNotificationsTriageState } from './useNotificationsTriageState';
import type { WorkspaceDomainState } from './useWorkspaceDomainState';

function useWorkspaceThreadList(
  domain: WorkspaceDomainState,
  gateway: GatewayBootstrapAndWorkspace,
) {
  const { discussionSessions } = gateway.discussionCtrl;
  const { projects } = gateway.projectSelection;

  const planExecutionStatusIndex = useMemo(
    () =>
      buildPlanExecutionStatusIndex({
        dagRunHistory: domain.dagRunHistory,
        dagRun: domain.dagRun,
        draftThreads: domain.draftThreads,
        threadsByWorkspace: domain.threadsByWorkspace,
        pausedRunIds: domain.pausedRunIds,
      }),
    [domain.dagRunHistory, domain.dagRun, domain.draftThreads, domain.threadsByWorkspace, domain.pausedRunIds],
  );
  const listedWorkspaceIdSet = useMemo(
    () => new Set(domain.workspaces.map((w) => w.workspaceId)),
    [domain.workspaces],
  );
  const matchedDiscussionSessionIds = useMemo(
    () => collectMatchedDiscussionSessionIds(domain.workspaces, discussionSessions, listedWorkspaceIdSet),
    [domain.workspaces, discussionSessions, listedWorkspaceIdSet],
  );
  const allLocalDagRunIds = useMemo(
    () => collectLocalDagRunIds(domain.draftThreads),
    [domain.draftThreads],
  );
  const projectViews: readonly ProjectWorkspaceView[] = useMemo(
    () =>
      buildProjectWorkspaceViews({
        workspaces: domain.workspaces,
        threadsByWorkspace: domain.threadsByWorkspace,
        discussionSessions,
        draftThreads: domain.draftThreads,
        listedWorkspaceIdSet,
        allLocalDagRunIds,
        matchedDiscussionSessionIds,
        activeThreadId: domain.activeThreadId,
      }),
    [
      domain.workspaces, domain.threadsByWorkspace, discussionSessions, domain.draftThreads,
      listedWorkspaceIdSet, allLocalDagRunIds, matchedDiscussionSessionIds, domain.activeThreadId,
    ],
  );
  const unscopedDiscussionSummaries: readonly ThreadSummary[] = useMemo(
    () =>
      discussionSessions
        .filter((s) => s.workspaceId === null && !matchedDiscussionSessionIds.has(s.sessionId))
        .map((s) => discussionSnapshotToThreadSummary(s, '')),
    [discussionSessions, matchedDiscussionSessionIds],
  );
  const unscopedDraftSummaries: readonly ThreadSummary[] = useMemo(
    () =>
      domain.draftThreads
        .filter((d) => d.workspaceId === null)
        .map((d) => draftTurnToThreadSummary(d, '')),
    [domain.draftThreads],
  );
  const listedProjectIds = useMemo(() => {
    const gatewayProjects = getReadyProjects(projects);
    return new Set([
      ...projectViews.map((p) => p.workspaceId),
      ...gatewayProjects.flatMap((p) => [p.projectId, p.workspaceId]),
    ]);
  }, [projectViews, projects]);
  const recentThreads: readonly ThreadSummary[] = useMemo(
    () =>
      buildRecentThreadSummaries({
        unscopedDiscussionSummaries,
        unscopedDraftSummaries,
        threadsByWorkspace: domain.threadsByWorkspace,
        allLocalDagRunIds,
        discussionSessions,
        draftThreads: domain.draftThreads,
        listedProjectIds,
        matchedDiscussionSessionIds,
      }),
    [
      unscopedDiscussionSummaries, unscopedDraftSummaries, domain.threadsByWorkspace,
      allLocalDagRunIds, discussionSessions, domain.draftThreads,
      listedProjectIds, matchedDiscussionSessionIds,
    ],
  );
  return { planExecutionStatusIndex, projectViews, recentThreads };
}

function useSidebarThreadProjections(
  rail: AppRailAndModalsState,
  domain: WorkspaceDomainState,
  gateway: GatewayBootstrapAndWorkspace,
) {
  const { discussionSessions } = gateway.discussionCtrl;
  const { projects } = gateway.projectSelection;
  const { selectedProject, selectedProjectId } = gateway;
  const { schedules } = gateway.settingsCtrl;
  const { planExecutionStatusIndex, projectViews, recentThreads } = useWorkspaceThreadList(
    domain,
    gateway,
  );
  const allVisibleThreads = [...projectViews.flatMap((p) => p.threads), ...recentThreads];
  const activeThreadSummary =
    domain.activeThreadId !== null
      ? (allVisibleThreads.find((item) => item.id === domain.activeThreadId) ?? null)
      : null;
  const activeDraftTurn =
    domain.draftThreads.find(
      (d) =>
        d.threadId === domain.activeThreadId ||
        (activeThreadSummary?.dagRunId != null && d.dagRunId === activeThreadSummary.dagRunId),
    ) ?? null;
  const selectedProjectView =
    selectedProject === null
      ? null
      : (projectViews.find(
          (view) =>
            view.workspaceId === selectedProject.workspaceId ||
            view.workspaceId === selectedProject.projectId,
        ) ?? null);
  // 프로젝트 밖 대화 (O12): workspace null or matching no listed project, so nothing becomes unreachable.
  const outsideThreads = useMemo(() => {
    const projectIds = new Set<string>(getReadyProjects(projects).flatMap((p) => [p.projectId, p.workspaceId]));
    return [
      ...recentThreads,
      ...projectViews.filter((view) => !projectIds.has(view.workspaceId)).flatMap((view) => view.threads),
    ];
  }, [projects, projectViews, recentThreads]);
  const projectSchedules = useMemo(
    () =>
      selectedProject === null
        ? []
        : schedules.filter(
            (job) =>
              job.workspaceId === selectedProject.workspaceId ||
              job.workspaceId === selectedProject.projectId,
          ),
    [selectedProject, schedules],
  );
  const outsideSchedules = useMemo(() => {
    const projectIds = new Set<string>(getReadyProjects(projects).flatMap((p) => [p.projectId, p.workspaceId]));
    return schedules.filter((job) => job.workspaceId === null || !projectIds.has(job.workspaceId));
  }, [projects, schedules]);
  // Only gateway projects count as duplicates: a Forge scope without a project row is registered anew (ruling 5).
  const existingProjectSummaries: readonly ExistingProjectSummary[] = useMemo(
    () =>
      getReadyProjects(projects).map((p) => ({
        workspaceId: p.projectId,
        displayName: p.displayName,
        locator: p.hostPath,
      })),
    [projects],
  );
  const workspaceBlueprintDrafts = useMemo(
    () =>
      mergeBlueprintDrafts(
        extractBlueprintDraftsFromDiscussions({
          sessions: discussionSessions,
          workspaceId: selectedProject?.workspaceId ?? null,
          projectId: selectedProjectId,
        }),
        selectScopedExtraBlueprintDrafts(
          rail.extraBlueprintDrafts,
          selectedProject?.workspaceId ?? null,
          selectedProjectId,
        ),
      ),
    [discussionSessions, rail.extraBlueprintDrafts, selectedProject?.workspaceId, selectedProjectId],
  );

  return {
    planExecutionStatusIndex, projectViews, allVisibleThreads,
    activeThreadSummary, activeDraftTurn, selectedProjectView,
    outsideThreads, projectSchedules, outsideSchedules,
    existingProjectSummaries, workspaceBlueprintDrafts,
  };
}

function useResolvedActiveThread(params: {
  readonly initialThread?: ActiveThreadView | undefined;
  readonly rail: AppRailAndModalsState;
  readonly domain: WorkspaceDomainState;
  readonly gateway: GatewayBootstrapAndWorkspace;
  readonly threads: ReturnType<typeof useSidebarThreadProjections>;
  readonly t: TFunction;
}) {
  const { rail, domain, gateway, threads, t } = params;
  const selectedDagNode =
    domain.dagState.kind === 'found'
      ? (domain.dagState.nodes.find((n) => n.nodeId === domain.selectedNodeId) ??
          domain.dagState.nodes.at(0) ??
          null)
      : null;
  const parsedSelectedNodeId =
    selectedDagNode !== null ? safeParseNodeId(selectedDagNode.nodeId) : null;
  const activeBufferEntry =
    domain.selectedSnapshotId !== null
      ? gateway.streamSnapshot.entries.get(domain.selectedSnapshotId)
      : readBufferForNodeFromSnapshot(gateway.streamSnapshot, parsedSelectedNodeId);
  const resolvedActiveThread: ActiveThreadView | null = resolveActiveThreadView({
    initialThread: params.initialThread,
    activeThreadId: domain.activeThreadId,
    parsedSelectedNodeId,
    selectedDagNode,
    streamSnapshot: gateway.streamSnapshot,
    activeDraftTurn: threads.activeDraftTurn,
    submissionSnapshot: gateway.submissionSnapshot,
    activeBufferEntry,
    dagState: domain.dagState,
    dagRun: domain.dagRun,
    diffFiles: domain.diffFiles,
  });
  const headerTitle =
    rail.centerView === 'thread'
      ? (resolvedActiveThread?.title ?? gateway.activeWorkspace?.displayName ?? t('rail.newChat'))
      : t(CENTER_VIEW_TITLE_KEYS[rail.centerView]);
  return { resolvedActiveThread, headerTitle };
}

function useActiveDagStudioProjection(params: {
  readonly initialThread?: ActiveThreadView | undefined;
  readonly rail: AppRailAndModalsState;
  readonly domain: WorkspaceDomainState;
  readonly gateway: GatewayBootstrapAndWorkspace;
  readonly threads: ReturnType<typeof useSidebarThreadProjections>;
  readonly t: TFunction;
}) {
  const { rail, domain, gateway, threads } = params;
  const { resolvedActiveThread, headerTitle } = useResolvedActiveThread(params);
  const projectedWaveDag = resolveSelectedProjectedWaveDag({
    primaryProjected: projectOrchestrationWaveToDagState({
      dagState: domain.dagState,
      activeThreadSummary: threads.activeThreadSummary,
      activeDraftTurn: threads.activeDraftTurn,
      resolvedActiveThread,
      dagRun: domain.dagRun,
      dagRunHistory: domain.dagRunHistory,
      activeWorkspaceId: domain.activeWorkspaceId,
    }),
    activeDagRunId: domain.activeDagRunId,
    dagRunHistory: domain.dagRunHistory,
    activeThreadSummary: threads.activeThreadSummary,
    activeWorkspaceId: domain.activeWorkspaceId,
  });
  const effectiveDagState: DagStateView = projectedWaveDag?.dagState ?? domain.dagState;
  const effectiveDagProgress: ForgeDagProgressResponse | null =
    projectedWaveDag?.dagProgress ?? (domain.dagState.kind === 'found' ? domain.dagProgress : null);
  const effectiveDagHistory: readonly DagRunHistoryItem[] = buildEffectiveDagHistory({
    projectedWaveDag,
    dagRunHistory: domain.dagRunHistory,
    dagHistory: domain.dagHistory,
    activeWorkspaceId: domain.activeWorkspaceId,
  });
  const effectiveActiveDagRunId: string | null =
    projectedWaveDag !== null ? projectedWaveDag.dagRunItem.dagRunId : domain.activeDagRunId;
  const currentStudioNodes = effectiveDagState.kind === 'found' ? effectiveDagState.nodes : [];
  const headerStudioToggles = resolveHeaderStudioToggleVisibility({ centerView: rail.centerView });
  const studioSelectedNode =
    currentStudioNodes.find((n) => n.nodeId === domain.selectedNodeId) ??
    currentStudioNodes.find((n) => n.lifecycle === 'active') ??
    currentStudioNodes.at(0) ??
    null;

  useEffect(() => {
    restoreStudioSnapshotIfMissing({
      dagStudioOpen: rail.dagStudioOpen,
      gatewayOnline: gateway.gatewayHealth === 'online',
      studioSelectedNode,
      projectedWaveDag,
      dagRun: domain.dagRun,
      dagRunHistory: domain.dagRunHistory,
      activeWorkspaceId: domain.activeWorkspaceId,
      streamStore: gateway.streamStore,
      client: gateway.client,
    });
  }, [
    rail.dagStudioOpen, gateway.gatewayHealth, studioSelectedNode, projectedWaveDag,
    domain.dagRun, domain.dagRunHistory, domain.activeWorkspaceId,
    gateway.streamStore, gateway.client,
  ]);

  const studioNodeStream: StreamDisplayState | null = resolveStudioNodeStream({
    studioSelectedNode,
    resolvedActiveThread,
    selectedNodeId: domain.selectedNodeId,
    selectedSnapshotId: domain.selectedSnapshotId,
    currentStudioNodes,
    streamSnapshot: gateway.streamSnapshot,
    projectedWaveDag,
  });
  const studioRuntime = useStudioRuntimeProjection({
    rail, domain, gateway, threads, projectedWaveDag,
    effectiveActiveDagRunId, effectiveDagState,
  });

  return {
    resolvedActiveThread, headerTitle, projectedWaveDag, effectiveDagState,
    effectiveDagProgress, effectiveDagHistory, effectiveActiveDagRunId,
    headerStudioToggles, studioNodeStream,
    ...studioRuntime,
  };
}

function useStudioRuntimeProjection(params: {
  readonly rail: AppRailAndModalsState;
  readonly domain: WorkspaceDomainState;
  readonly gateway: GatewayBootstrapAndWorkspace;
  readonly threads: ReturnType<typeof useSidebarThreadProjections>;
  readonly projectedWaveDag: ReturnType<typeof resolveSelectedProjectedWaveDag>;
  readonly effectiveActiveDagRunId: string | null;
  readonly effectiveDagState: DagStateView;
}) {
  const {
    rail, domain, gateway, threads, projectedWaveDag,
    effectiveActiveDagRunId, effectiveDagState,
  } = params;
  const activeLinkedDagRunId = resolveActiveLinkedDagRunId({
    projectedWaveDag,
    effectiveActiveDagRunId,
    activeDraftTurn: threads.activeDraftTurn,
    activeThreadSummary: threads.activeThreadSummary,
  });
  const studioLinkedDagRun = resolveLinkedDagRunForDagStudio({
    projectedWaveDag,
    activeDagRunId: effectiveActiveDagRunId,
    dagRun: domain.dagRun,
    dagRunHistory: domain.dagRunHistory,
  });
  const {
    convergenceProjection: studioConvergenceProjection,
    onRequestEdgeReceipt: handleRequestStudioEdgeReceipt,
  } = useFullScreenStudioConvergence({
    client: gateway.client,
    linkedDagRun: studioLinkedDagRun,
    activeWorkspace: gateway.activeWorkspace,
    projectedWaveDag,
    effectiveActiveDagRunId,
    dagStudioOpen: rail.dagStudioOpen,
    centerView: rail.centerView,
    gatewayHealth: gateway.gatewayHealth,
    refreshNonce: rail.studioConvergenceNonce,
  });
  const activeDagPauseKey = projectedWaveDag?.dagRunId ?? effectiveActiveDagRunId;
  const isDagRunPaused =
    (activeDagPauseKey !== null && domain.pausedRunIds.includes(activeDagPauseKey)) ||
    projectedWaveDag?.matchedDagRun?.driverStatus === 'PAUSED';
  const activeDagGoalId = effectiveDagState.kind === 'found' ? effectiveDagState.goalId : null;
  const isCurrentViewSubmitting =
    rail.centerView === 'thread' &&
    domain.activeThreadId !== null &&
    gateway.submissionSnapshot.entriesByThreadId.has(domain.activeThreadId);
  const isCurrentDagDispatching = gateway.submissionRegistry.isDagTargetActive({
    activeLinkedDagRunId,
    effectiveActiveDagRunId,
    effectiveDagGoalId: activeDagGoalId,
    activeThreadId: domain.activeThreadId,
  });
  return {
    activeLinkedDagRunId, studioLinkedDagRun, studioConvergenceProjection,
    handleRequestStudioEdgeReceipt, activeDagPauseKey, isDagRunPaused,
    activeDagGoalId, isCurrentViewSubmitting, isCurrentDagDispatching,
  };
}

export function useAppDerivedViewState(params: {
  readonly initialThread?: ActiveThreadView | undefined;
  readonly rail: AppRailAndModalsState;
  readonly composer: ComposerDraftState;
  readonly domain: WorkspaceDomainState;
  readonly gateway: GatewayBootstrapAndWorkspace;
  readonly t: TFunction;
}) {
  const { rail, composer, domain, gateway, t } = params;
  const activeOrganizationTeams = useMemo(
    () => extractNativeTeamOptions(gateway.nativeOrganizations.ledger),
    [gateway.nativeOrganizations.ledger],
  );
  const selectedDagTeam =
    activeOrganizationTeams.find((team) => team.teamId === composer.selectedDagTeamId) ?? null;
  const effectiveSelectedDagTeamId = selectedDagTeam?.teamId ?? null;

  const threads = useSidebarThreadProjections(rail, domain, gateway);
  const studio = useActiveDagStudioProjection({
    initialThread: params.initialThread,
    rail,
    domain,
    gateway,
    threads,
    t,
  });

  const discussionHandoffDefaults = useMemo<DiscussionHandoffDefaults>(
    () => ({
      dagModelMode: composer.dagModelMode,
      dagAgentCount: composer.dagAgentCount,
      worktreeIsolated: composer.worktreeIsolated,
      dagExcludedModelIds: composer.dagExcludedModelIds,
      dagAgentSlots: composer.dagAgentSlots,
      approvalMode: composer.approvalMode,
      selectedProfileId: gateway.settingsCtrl.selectedProfileId,
    }),
    [
      composer.dagModelMode, composer.dagAgentCount, composer.worktreeIsolated,
      composer.dagExcludedModelIds, composer.dagAgentSlots, composer.approvalMode,
      gateway.settingsCtrl.selectedProfileId,
    ],
  );

  const resyncBanner = buildResyncBannerView(gateway.realtimeState);
  const resolvedGatewayUrl = gateway.appInfo?.gatewayUrl ?? gateway.client.displayUrl;
  const mergedComposerSkills: readonly WorkspaceSkillView[] = useMemo(
    () =>
      mergeComposerSkillDirectory(
        gateway.settingsCtrl.skills,
        gateway.settingsCtrl.skillPackagesMeta,
      ),
    [gateway.settingsCtrl.skills, gateway.settingsCtrl.skillPackagesMeta],
  );
  const rightPaneFooterMeta = useMemo(
    () => ({
      forgeDagRevision: domain.dagState.kind === 'found' ? domain.dagState.dagRevision : null,
      governanceRevision: domain.governanceRevision,
      sseEpoch: gateway.realtimeState.lastCursor?.epoch ?? null,
      sseSequence: gateway.realtimeState.lastCursor?.sequence ?? null,
    }),
    [
      domain.dagState, domain.governanceRevision,
      gateway.realtimeState.lastCursor?.epoch, gateway.realtimeState.lastCursor?.sequence,
    ],
  );
  const projectGateActive = resolveProjectGateActive({
    selectedProjectPresent: gateway.selectedProject !== null,
    dagStudioOpen: rail.dagStudioOpen,
    centerView: rail.centerView,
    hasActiveThread: studio.resolvedActiveThread !== null,
    hasActiveDiscussion: domain.activeThreadId !== null,
  });
  const unifiedHomeActive =
    rail.centerView === 'home' && !projectGateActive && !rail.dagStudioOpen && gateway.selectedProject !== null;
  const situationBoard = useProjectSituationBoard({
    client: gateway.client,
    projectId: gateway.selectedProjectId,
    workspaceId: gateway.selectedProject?.workspaceId ?? null,
    active: unifiedHomeActive,
    gatewayHealth: gateway.gatewayHealth,
    realtimeLastEvent: gateway.realtimeState.lastEvent,
  });
  const navContext = deriveActiveProjectNavigationContext({
    projectsState: gateway.projectSelection.projects,
    selectedProject: gateway.selectedProject,
    selectedProjectView: threads.selectedProjectView,
    activeWorkspaceId: domain.activeWorkspaceId,
    rawWorkspaceDagRuns: domain.rawWorkspaceDagRuns,
  });
  const dagDirectory = useOrganizationDagDirectory({
    client: gateway.client,
    activeLedger: gateway.nativeOrganizations.ledger,
    runs: navContext.activeRuns,
    gatewayHealth: gateway.gatewayHealth,
  });
  const notificationsTriage = useNotificationsTriageState({
    projects: navContext.listedProjects,
    activeWorkspaceId: navContext.effectiveWorkspaceId,
    activeProjectId: gateway.selectedProjectId,
    activeWorkspaceName: navContext.activeProjectName,
  });
  const discussionChrome = resolveDiscussionChromeState({
    centerView: rail.centerView,
    workspacePaneOpen: rail.workspacePaneOpen,
  });

  return {
    activeOrganizationTeams, selectedDagTeam, effectiveSelectedDagTeamId,
    ...threads,
    ...studio,
    discussionHandoffDefaults, resyncBanner, resolvedGatewayUrl, mergedComposerSkills,
    rightPaneFooterMeta, projectGateActive, unifiedHomeActive,
    situationBoard, navContext, dagDirectory, notificationsTriage, discussionChrome,
  };
}

export type AppDerivedViewState = ReturnType<typeof useAppDerivedViewState>;
