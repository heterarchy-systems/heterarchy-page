import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
} from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { currentLocale } from './i18n';
import {
  parseWorkspaceId,
  type ActivityId,
  type SnapshotId,
  type WorkspaceId,
} from '../shared/ids';
import type { DesktopAppInfo, HeterarchyDesktopBridge } from '../shared/ipc';
import { useCliQuotaUsage } from './api/useCliQuotaUsage';
import {
  DEFAULT_GATEWAY_BASE_URL,
  GatewayClient,
  resolveBrowserGatewayClientOptions,
  resolveDesktopGatewayClientSwap,
} from './api/gatewayClient';
import type {
  ConsoleItemMeta,
  CreateScheduleRequest,
  ForgeDagProgressResponse,
  OrchestrationRealtimeEvent,
  ScheduleApprovalDecision,
  ScheduleOccurrenceResolution,
  SkillPackageItem,
  UpdateScheduleRequest,
  UpsertMcpConnectionRequest,
  UpsertSkillPackageRequest,
} from './api/types';
import type {
  ComposerAgentSlotSpec,
  ComposerDagAuthority,
  ComposerDagTarget,
} from './api/runComposerDag';
import { useOrganizationLedger } from './components/center/useOrganizationLedger';
import {
  loadPersistedApprovalMode,
  nextCycledApprovalMode,
  resolveRunApprovalMode,
  savePersistedApprovalMode,
  saveRunApprovalMode,
} from './api/approvalModeStorage';
import { resolveHeaderStudioToggleVisibility } from './api/dagRunLiveSyncHelpers';
import { ActiveThreadStream } from './components/center/ActiveThreadStream';
import {
  cancelActiveSubmissionRun,
  dispatchDagUserDecision,
  executeDagRunShutdown,
  mergeComposerSkillDirectory,
  type DagRunShutdownOutcome,
} from './components/center/executionRunControl';
import { ThreadSubmissionRegistry } from './components/center/threadSubmissionRegistry';
import {
  CoalescedWorkspaceRefresher,
  buildResyncBannerView,
} from './components/center/realtimeWorkspaceSync';
import type { ComposerSubmitMeta } from './components/center/composerDocumentAttachments';
import type { ConsoleMediaUploader } from './components/common/imageAttachments';
import { AgentProfilesView } from './components/center/AgentProfilesView';
import { DagStudioCanvasView } from './components/center/DagStudioCanvasView';
import { restoreStudioSnapshotIfMissing } from './components/center/snapshotRestoreHelpers';
import {
  extractDagStateNodes,
  toggleDagNodeSubagentsInSlots,
} from './components/center/dagNodeSubagentSlots';
import {
  buildEffectiveDagHistory,
  projectOrchestrationWaveToDagState,
  resolveLinkedDagRunForDagStudio,
} from './components/center/waveDagProjection';
import { resolveActiveLinkedDagRunId } from './components/center/dagRunAuthority';
import { detectPromptExecutionMode } from './components/center/orchestrationPromptBuilders';
import type { ExecutionModelMode } from './config/executionModelMode';
import {
  buildModelAvailabilityMap,
  collectUnavailableModelIds,
} from './config/modelAvailability';
import {
  extractActiveOrganizationTeamOptions,
  resolveTeamDiscussionPreset,
  type TeamLaunchDagRequest,
} from './components/center/organizationTeamExecution';
import { useModelCatalogAutoSync } from './api/modelCatalogBootstrap';
import { useModelCatalog } from './config/modelCatalog';
import { EmptyStarterCanvas } from './components/center/EmptyStarterCanvas';
import type { ComposerExecutionMode } from './components/center/FloatingComposer';
import {
  IsolatedFloatingComposer,
  type IsolatedComposerHandle,
} from './components/center/IsolatedFloatingComposer';
import { OrganizationModeView } from './components/center/OrganizationModeView';
import { ScheduledView } from './components/center/ScheduledView';
import {
  openScheduledOccurrence,
  scheduledSidebarChrome,
  scheduledWorkspaceScope,
  type DraftThreadTurn,
} from './components/center/scheduledNavigation';
import { SettingsView } from './components/center/SettingsView';
import { SkillsDirectoryView } from './components/center/SkillsDirectoryView';
import { ThreadHeader } from './components/center/ThreadHeader';
import { GatewayBanner } from './components/common/GatewayBanner';
import { NotificationToastViewport } from './components/common/NotificationCenterUi';
import { LeftIconRail, type GatewayHealthTone, type RailDestination } from './components/rail/LeftIconRail';
import {
  DiscussionRoom,
  type DiscussionHandoffDefaults,
  type DiscussionPlannedExecutionPayload,
  type DiscussionSessionSnapshot,
} from './components/center/DiscussionRoom';
import { buildPlanExecutionStatusIndex } from './components/center/planExecutionStatus';
import { resolveSelectedProjectedWaveDag } from './components/center/executionFlowCompletion';
import { CreateProjectModal } from './components/sidebar/CreateProjectModal';
import type { ExistingProjectSummary } from './components/sidebar/projectUniqueness';
import { ProjectSidebar } from './components/sidebar/ProjectSidebar';
import type {
  ActiveThreadView,
  AgentProfileView,
  ApprovalMode,
  CodeDiffFileView,
  DagRunHistoryItem,
  DagRunMemberView,
  DagRunView,
  DagStateView,
  ProjectWorkspaceView,
  StreamDisplayState,
  ThreadSummary,
  WorkspaceSkillView,
  WorkspaceTabId,
} from './components/types/uiModels';
import { resolveDiscussionChromeState } from './components/workspace/discussionPaneHelpers';
import { RightWorkspacePane } from './components/workspace/RightWorkspacePane';
import {
  isDagOrGovernanceRealtimeEvent,
  isDagRunRealtimeEvent,
  isOrganizationRealtimeEvent,
  RealtimeSyncStore,
} from './stores/realtimeSyncStore';
import { defaultNotificationCenterStore } from './stores/notificationCenterStore';
import { StreamBufferStore } from './stores/streamBufferStore';
import {
  CENTER_VIEW_TITLE_KEYS,
  DEFAULT_COMPOSER_SELECTION,
  buildComposerSubmitOverrides,
  isRightPaneEligibleView,
  readBufferForNodeFromSnapshot,
  safeParseNodeId,
  type ChatTurnSubmission,
  type ChatTurnSubmissionOverrides,
  type ComposerSelectionState,
  type WorkspaceRecord,
} from './app/appContracts';
import { executeChatTurnSubmission } from './app/chatSubmissionExecutor';
import {
  mapDagRunInspection,
  resolveActiveThreadView,
  resolveStudioNodeStream,
} from './app/dagRunViewMappers';
import {
  launchPlannedExecutionAction,
  resetPriorPlanExecutionsAction,
  selectDiscussionSessionByIdAction,
} from './app/discussionHandoffActions';
import {
  discussionSnapshotToThreadSummary,
  draftTurnToThreadSummary,
} from './app/discussionSnapshotMappers';
import {
  convergeCandidateAction,
  forgeSettleAction,
  pauseStudioRunAction,
  postDagRunEventAction,
  resumeStudioDagRunAction,
  retryFromStageAction,
} from './app/executionStudioActions';
import {
  renameDagRunAction,
  renameThreadAction,
  toggleFavoriteDagRunAction,
  toggleFavoriteThreadAction,
} from './app/runAndThreadMutations';
import {
  buildProjectWorkspaceViews,
  buildRecentThreadSummaries,
  collectLocalDagRunIds,
  collectMatchedDiscussionSessionIds,
} from './app/sidebarProjection';
import {
  deleteDagRunAction,
  deleteOrchestrationDagRunAction,
  deleteThreadAction,
  persistNonDiscussionThreadMetaAction,
  refreshDagRunForThreadAction,
  selectDagNodeAction,
  selectThreadAction,
} from './app/threadMetadataActions';
import {
  bootstrapGatewayAction,
  loadForgeDagForWorkspaceAction,
  loadWorkspaceDetailAction,
  openMemberStreamIfReadyHelper,
} from './app/workspaceLoaders';
import {
  applyUpgradedWorkspaceRecordAction,
  createConsoleProjectAction,
  deleteConsoleProjectsAction,
  ensureWorkspaceScopeReadyAction,
} from './app/workspaceProjectActions';
import { resolveWorkspaceHostPath } from './app/workspaceRecordMappers';
import { useConsoleSettingsController } from './hooks/useConsoleSettingsController';
import { useDiscussionController } from './hooks/useDiscussionController';

export { projectOrchestrationWaveToDagState } from './components/center/waveDagProjection';

export interface AppProps {
  readonly client?: GatewayClient | undefined;
  readonly streamStore?: StreamBufferStore | undefined;
  readonly realtimeStore?: RealtimeSyncStore | undefined;
  readonly desktopBridge?: HeterarchyDesktopBridge | undefined;
  readonly initialCenterView?: RailDestination | undefined;
  readonly initialThread?: ActiveThreadView | undefined;
  readonly initialDagState?: DagStateView | undefined;
  readonly initialDagRun?: DagRunView | undefined;
  readonly initialDiffFiles?: readonly CodeDiffFileView[] | undefined;
  readonly initialSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly skipInitialFetch?: boolean | undefined;
}

export default function App(props: AppProps = {}): ReactElement {
  const { t } = useTranslation();
  const uiLocale = currentLocale();
  const desktopBridge = props.desktopBridge ?? window.heterarchyDesktop;
  const reduceMotion = useReducedMotion() === true;

  const [client, setClient] = useState<GatewayClient>(
    () =>
      props.client ??
      new GatewayClient(resolveBrowserGatewayClientOptions(DEFAULT_GATEWAY_BASE_URL)),
  );
  const [streamStore] = useState<StreamBufferStore>(
    () => props.streamStore ?? new StreamBufferStore(),
  );
  const quotaUsage = useCliQuotaUsage(client);
  const [realtimeStore] = useState<RealtimeSyncStore>(
    () => props.realtimeStore ?? new RealtimeSyncStore(),
  );
  const [submissionRegistry] = useState<ThreadSubmissionRegistry>(
    () => new ThreadSubmissionRegistry(),
  );
  const [workspaceRefresher] = useState<CoalescedWorkspaceRefresher>(
    () => new CoalescedWorkspaceRefresher(150),
  );

  const realtimeState = useSyncExternalStore(realtimeStore.subscribe, realtimeStore.getSnapshot);
  const streamSnapshot = useSyncExternalStore(streamStore.subscribe, streamStore.getSnapshot);
  const submissionSnapshot = useSyncExternalStore(
    submissionRegistry.subscribe,
    submissionRegistry.getSnapshot,
  );

  const [appInfo, setAppInfo] = useState<DesktopAppInfo | null>(null);
  const [gatewayHealth, setGatewayHealth] = useState<GatewayHealthTone>(
    props.skipInitialFetch === true ? 'online' : 'checking',
  );
  const [gatewayOfflineMessage, setGatewayOfflineMessage] = useState<string | null>(null);
  const [isRetryingGateway, setIsRetryingGateway] = useState(false);

  const initialView: RailDestination = props.initialCenterView ?? 'empty';
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [chatEnableUiMockups, setChatEnableUiMockups] = useState(false);
  const [centerView, setCenterView] = useState<RailDestination>(initialView);
  const centerViewRef = useRef<RailDestination>(initialView);
  useEffect(() => {
    centerViewRef.current = centerView;
  }, [centerView]);

  const [viewHistory, setViewHistory] = useState<readonly RailDestination[]>([initialView]);
  const [viewHistoryIndex, setViewHistoryIndex] = useState<number>(0);
  const [workspacePaneOpen, setWorkspacePaneOpen] = useState(
    isRightPaneEligibleView(initialView) &&
      (props.initialDagState?.kind === 'found' || props.initialDagRun !== undefined),
  );
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTabId>('dag');

  const [createProjectOpen, setCreateProjectOpen] = useState(false);
  const [createProjectBusy, setCreateProjectBusy] = useState(false);
  const [createProjectError, setCreateProjectError] = useState<string | null>(null);
  const createProjectInFlightRef = useRef(false);

  const [workspaces, setWorkspaces] = useState<readonly WorkspaceRecord[]>([]);
  const [localDrafts, setLocalDrafts] = useState<readonly WorkspaceRecord[]>([]);
  const [expandedWorkspaceIds, setExpandedWorkspaceIds] = useState<readonly string[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<WorkspaceId | null>(null);

  const [activeThreadId, setActiveThreadId] = useState<string | null>(
    props.initialThread?.threadId ?? null,
  );
  const activeThreadIdRef = useRef<string | null>(props.initialThread?.threadId ?? null);
  useEffect(() => {
    activeThreadIdRef.current = activeThreadId;
  }, [activeThreadId]);
  const [draftThreads, setDraftThreads] = useState<readonly DraftThreadTurn[]>([]);
  const [threadsByWorkspace, setThreadsByWorkspace] = useState<
    ReadonlyMap<string, readonly ThreadSummary[]>
  >(() => new Map());

  const [dagState, setDagState] = useState<DagStateView>(props.initialDagState ?? { kind: 'none' });
  const [dagProgress, setDagProgress] = useState<ForgeDagProgressResponse | null>(null);
  const [dagProgressLoading, setDagProgressLoading] = useState(false);
  const [dagProgressError, setDagProgressError] = useState<string | null>(null);
  const dagGoalActivityMapRef = useRef<Map<string, ActivityId>>(new Map());
  const [governanceRevision, setGovernanceRevision] = useState<number | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedSnapshotId, setSelectedSnapshotId] = useState<SnapshotId | null>(null);

  const [dagRun, setDagRun] = useState<DagRunView | null>(props.initialDagRun ?? null);
  const [dagRunHistory, setDagRunHistory] = useState<readonly DagRunView[]>(
    props.initialDagRun !== undefined ? [props.initialDagRun] : [],
  );
  const [diffFiles, setDiffFiles] = useState<readonly CodeDiffFileView[]>(
    props.initialDiffFiles ?? [],
  );
  const [selectedDiffFilePath, setSelectedDiffFilePath] = useState<string | null>(null);
  const [isConverging, setIsConverging] = useState(false);
  const [isSettling, setIsSettling] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);

  const composerBridgeRef = useRef<IsolatedComposerHandle | null>(null);
  const [equippedSkillIds, setEquippedSkillIds] = useState<readonly string[]>([]);
  const [worktreeIsolated, setWorktreeIsolated] = useState(true);
  const [approvalMode, setApprovalMode] = useState<ApprovalMode>(loadPersistedApprovalMode);
  useEffect(() => {
    savePersistedApprovalMode(approvalMode);
  }, [approvalMode]);
  const [executionMode, setExecutionMode] = useState<ComposerExecutionMode>('chat');
  const [dagAgentCount, setDagAgentCount] = useState<number>(3);
  const [excludedModelIds, setExcludedModelIds] = useState<readonly string[]>([]);
  const [dagModelMode, setDagModelMode] = useState<ExecutionModelMode>('mixed');
  const [dagExcludedModelIds, setDagExcludedModelIds] = useState<readonly string[]>([]);
  const [selectedDagTeamId, setSelectedDagTeamId] = useState<string | null>(null);
  const [pendingScheduleTeamTarget, setPendingScheduleTeamTarget] = useState<{
    readonly teamId: string | null;
    readonly nonce: number;
  }>({ teamId: null, nonce: 0 });
  const [dagAgentSlots, setDagAgentSlots] = useState<readonly ComposerAgentSlotSpec[]>([]);
  const [dagAuthority, setDagAuthority] = useState<ComposerDagAuthority>({
    writerLeaseId: '',
    expectedLeaseRevision: '',
    participantId: '',
  });
  const [dagTarget, setDagTarget] = useState<ComposerDagTarget>({
    goalId: '',
    nodeId: '',
    declaredWriteManifestBlake3Hex: '',
  });

  const [dagStudioOpen, setDagStudioOpen] = useState(false);
  const [pausedRunIds, setPausedRunIds] = useState<readonly string[]>([]);
  const [dagHistory, setDagHistory] = useState<readonly DagRunHistoryItem[]>([]);
  const [activeDagRunId, setActiveDagRunId] = useState<string | null>(null);
  const dismissedDagRunIdsRef = useRef<Set<string>>(new Set());
  const dismissedThreadIdsRef = useRef<Set<string>>(new Set());
  const hiddenWorkspaceIdsRef = useRef<Set<string>>(new Set());
  const consoleItemMetaByKeyRef = useRef<Map<string, ConsoleItemMeta>>(new Map());
  const [selectedDagMemberId, setSelectedDagMemberId] = useState<string | null>(null);
  const [composerSelection, setComposerSelection] = useState<ComposerSelectionState>(
    DEFAULT_COMPOSER_SELECTION,
  );

  const settingsCtrl = useConsoleSettingsController({
    client,
    setClient,
    injectedClient: props.client,
    skipInitialFetch: props.skipInitialFetch,
    desktopBridge,
    appInfo,
    setAppInfo,
    quotaUsage,
    centerView,
    gatewayHealth,
    setGatewayHealth,
    setGatewayOfflineMessage,
    initialSkills: props.initialSkills,
    t,
  });

  const discussionCtrl = useDiscussionController({
    client,
    centerView,
    gatewayHealth,
    skipInitialFetch: props.skipInitialFetch,
    dismissedThreadIdsRef,
    consoleItemMetaByKeyRef,
    setActiveThreadId,
    setExpandedWorkspaceIds,
    setDagStudioOpen,
    setWorkspacePaneOpen,
    setCenterView,
  });

  useEffect(() => {
    return () => {
      submissionRegistry.abortAll();
      workspaceRefresher.cancel();
    };
  }, [submissionRegistry, workspaceRefresher]);

  const activeWorkspace = workspaces.find((w) => w.workspaceId === activeWorkspaceId) ?? null;
  const activeWorkspaceHasForgeScope =
    activeWorkspace !== null &&
    !activeWorkspace.isLocalDraft &&
    (activeWorkspace.registeredScope?.active === true || activeWorkspace.scope !== null);
  const organization = useOrganizationLedger({
    client,
    activeWorkspaceId,
    activeRegisteredScope: activeWorkspace?.registeredScope ?? null,
    profilesRef: settingsCtrl.profilesRef,
  });

  const modelCatalog = useModelCatalog();
  const modelCatalogSync = useModelCatalogAutoSync({
    client,
    gatewayHealth,
    skipInitialFetch: props.skipInitialFetch,
    loaded: modelCatalog.loaded,
  });
  const modelAvailability = useMemo(
    () =>
      buildModelAvailabilityMap(
        modelCatalog.models,
        quotaUsage.data,
        settingsCtrl.cliSettings,
        uiLocale,
      ),
    [modelCatalog.models, quotaUsage.data, settingsCtrl.cliSettings, uiLocale],
  );
  const activeOrganizationTeams = useMemo(
    () => extractActiveOrganizationTeamOptions(organization.ledger),
    [organization.ledger],
  );
  const effectiveSelectedDagTeamId =
    selectedDagTeamId !== null &&
    activeOrganizationTeams.some((team) => team.teamId === selectedDagTeamId)
      ? selectedDagTeamId
      : null;

  const loadForgeDagForWorkspace = async (
    workspace: WorkspaceRecord,
    preferredGoalId: string | null,
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ): Promise<void> =>
    loadForgeDagForWorkspaceAction({
      workspace,
      preferredGoalId,
      signal,
      activeClient: overrideClient ?? client,
      dagState,
      activeDagRunId,
      dismissedDagRunIdsRef,
      dagGoalActivityMapRef,
      setDagState,
      setDagProgress,
      setDagProgressLoading,
      setDagProgressError,
      setDagHistory,
      setActiveDagRunId,
      t,
    });

  const openMemberStreamIfReady = (
    workspaceId: WorkspaceId,
    member: DagRunMemberView,
    bindAsDagNode: boolean,
    overrideClient?: GatewayClient,
  ): void => {
    openMemberStreamIfReadyHelper({
      workspaceId,
      member,
      bindAsDagNode,
      activeClient: overrideClient ?? client,
      streamStore,
    });
  };

  const loadWorkspaceDetail = async (
    workspace: WorkspaceRecord,
    knownProfiles: readonly AgentProfileView[],
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ): Promise<void> =>
    loadWorkspaceDetailAction({
      workspace,
      knownProfiles,
      signal,
      activeClient: overrideClient ?? client,
      profilesRef: settingsCtrl.profilesRef,
      refreshProfiles: settingsCtrl.refreshProfiles,
      discussionSessionsRef: discussionCtrl.discussionSessionsRef,
      consoleItemMetaByKeyRef,
      dismissedThreadIdsRef,
      dismissedDagRunIdsRef,
      centerViewRef,
      selectedDagMemberId,
      streamStore,
      loadForgeDag: loadForgeDagForWorkspace,
      setDagState,
      setDagProgress,
      setDagProgressError,
      setDagRun,
      setDagRunHistory,
      setDiffFiles,
      setGovernanceRevision,
      setThreadsByWorkspace,
      setWorkspacePaneOpen,
      setSelectedSnapshotId,
      setGatewayHealth,
      setGatewayOfflineMessage,
    });

  const applyUpgradedWorkspaceRecord = (
    previousWorkspaceId: WorkspaceId,
    upgraded: WorkspaceRecord,
  ): void => {
    applyUpgradedWorkspaceRecordAction({
      previousWorkspaceId,
      upgraded,
      hiddenWorkspaceIdsRef,
      setWorkspaces,
      setLocalDrafts,
      setActiveWorkspaceId,
      setExpandedWorkspaceIds,
      setDiscussionSessions: discussionCtrl.setDiscussionSessions,
      setDraftThreads,
    });
  };

  const ensureWorkspaceScopeReady = async (
    target: WorkspaceRecord | null,
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
    options?: {
      readonly assumeOnline?: boolean | undefined;
      readonly swallowErrors?: boolean | undefined;
    },
  ): Promise<WorkspaceRecord | null> =>
    ensureWorkspaceScopeReadyAction({
      target,
      signal,
      activeClient: overrideClient ?? client,
      gatewayHealth,
      options,
      applyUpgradedWorkspaceRecord,
    });

  const bootstrapGateway = async (
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ): Promise<void> =>
    bootstrapGatewayAction({
      signal,
      activeClient: overrideClient ?? client,
      activeWorkspaceId,
      localDrafts,
      hiddenWorkspaceIdsRef,
      consoleItemMetaByKeyRef,
      dismissedThreadIdsRef,
      dismissedDagRunIdsRef,
      setIsRetryingGateway,
      setGatewayHealth,
      setGatewayOfflineMessage,
      setDiscussionSessions: discussionCtrl.setDiscussionSessions,
      setLocalDrafts,
      setWorkspaces,
      setActiveWorkspaceId,
      setExpandedWorkspaceIds,
      refreshDaemonLogs: settingsCtrl.refreshDaemonLogs,
      refreshConsoleHub: settingsCtrl.refreshConsoleHub,
      refreshDiscussionPersonas: discussionCtrl.refreshDiscussionPersonas,
      refreshCliSettings: settingsCtrl.refreshCliSettings,
      refreshQuotaUsage: () => quotaUsage.refresh(),
      refreshProfiles: settingsCtrl.refreshProfiles,
      refreshDiscussionSessions: discussionCtrl.refreshDiscussionSessions,
      refreshSkills: settingsCtrl.refreshSkills,
      loadWorkspaceDetail,
      ensureWorkspaceScopeReady,
      t,
    });

  const onMountStartup = useEffectEvent(async (signal: AbortSignal): Promise<void> => {
    let resolvedClient = client;
    if (desktopBridge !== undefined) {
      const [infoResult] = await Promise.allSettled([desktopBridge.getAppInfo()]);
      if (signal.aborted) return;
      if (infoResult.status === 'fulfilled') {
        const info = infoResult.value;
        setAppInfo(info);
        const swapped = resolveDesktopGatewayClientSwap(props.client !== undefined, info, client);
        if (swapped !== null) {
          resolvedClient = new GatewayClient(swapped);
          setClient(resolvedClient);
        }
      }
    }
    if (props.skipInitialFetch !== true) {
      await bootstrapGateway(signal, resolvedClient);
    }
  });

  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => {
      if (!controller.signal.aborted) {
        void onMountStartup(controller.signal);
      }
    });
    return () => {
      controller.abort();
      streamStore.abortAll();
      realtimeStore.disconnect();
    };
  }, [realtimeStore, streamStore]);

  const activeWorkspaceIsDraft = activeWorkspace?.isLocalDraft ?? true;

  const onRealtimeStateChanged = useEffectEvent((event: OrchestrationRealtimeEvent): void => {
    if (activeWorkspace === null) return;
    const targetWorkspace = activeWorkspace;
    if (isDagRunRealtimeEvent(event.kind) || isDagOrGovernanceRealtimeEvent(event.kind)) {
      workspaceRefresher.schedule(targetWorkspace.workspaceId, (signal) =>
        loadWorkspaceDetail(targetWorkspace, settingsCtrl.profilesRef.current, signal),
      );
    }
    if (
      isOrganizationRealtimeEvent(event.kind) &&
      (centerView === 'organization' || centerView === 'profiles')
    ) {
      organization.scheduleRealtimeRefresh(targetWorkspace.workspaceId);
    }
  });

  const onRealtimeResync = useEffectEvent(
    async (_notice: unknown, signal: AbortSignal): Promise<void> => {
      workspaceRefresher.cancel();
      organization.cancelPendingRefresh();
      if (activeWorkspace !== null) {
        await loadWorkspaceDetail(activeWorkspace, settingsCtrl.profilesRef.current, signal);
        if (centerView === 'organization' || centerView === 'profiles') {
          await organization.refresh(activeWorkspace.workspaceId, signal);
        }
      }
    },
  );

  useEffect(() => {
    if (props.skipInitialFetch === true || gatewayHealth !== 'online') return undefined;
    if (typeof client.streamConsoleNotifications !== 'function') return undefined;
    return defaultNotificationCenterStore.connectPubSub(client);
  }, [client, gatewayHealth, props.skipInitialFetch]);

  const cancelOrganizationRefresh = organization.cancelPendingRefresh;

  useEffect(() => {
    if (activeWorkspaceId === null || activeWorkspaceIsDraft) {
      workspaceRefresher.cancel();
      cancelOrganizationRefresh();
      if (realtimeStore.getSnapshot().workspaceId !== activeWorkspaceId) {
        realtimeStore.reset();
      } else {
        realtimeStore.disconnect();
      }
      return;
    }
    if (props.skipInitialFetch === true || gatewayHealth !== 'online') {
      workspaceRefresher.cancel();
      cancelOrganizationRefresh();
      realtimeStore.disconnect();
      return;
    }
    const dispose = realtimeStore.connect(activeWorkspaceId, client, {
      onStateChanged: onRealtimeStateChanged,
      onResyncRequired: onRealtimeResync,
    });
    return () => {
      workspaceRefresher.cancel();
      cancelOrganizationRefresh();
      dispose();
    };
  }, [
    activeWorkspaceId,
    activeWorkspaceIsDraft,
    cancelOrganizationRefresh,
    client,
    gatewayHealth,
    props.skipInitialFetch,
    realtimeStore,
    workspaceRefresher,
  ]);

  const handleSelectRailView = (view: RailDestination): void => {
    setPendingScheduleTeamTarget((prev) => ({ teamId: null, nonce: prev.nonce }));
    setDagStudioOpen(false);
    setCenterView(view);
    setViewHistory((prev) => {
      const sliced = prev.slice(0, viewHistoryIndex + 1);
      if (sliced.at(-1) === view) return sliced;
      setViewHistoryIndex(sliced.length);
      return [...sliced, view];
    });
    if (!isRightPaneEligibleView(view)) setWorkspacePaneOpen(false);
    if (view === 'settings' && props.skipInitialFetch !== true) {
      void settingsCtrl.refreshDaemonLogs();
      void settingsCtrl.refreshBrokerAndOAuth();
      void settingsCtrl.refreshCliSettings();
      void settingsCtrl.runtimeSettingsState.refresh();
      if (gatewayHealth === 'online') void discussionCtrl.refreshDiscussionPersonas();
    }
    if (
      (view === 'organization' || view === 'profiles') &&
      props.skipInitialFetch !== true &&
      gatewayHealth === 'online'
    ) {
      void organization.refresh(activeWorkspaceId);
    }
    if ((view === 'skills' || view === 'scheduled') && props.skipInitialFetch !== true) {
      void settingsCtrl.refreshConsoleHub();
    }
    if (view === 'discussion' && props.skipInitialFetch !== true && gatewayHealth === 'online') {
      void discussionCtrl.refreshDiscussionSessions();
      void discussionCtrl.refreshDiscussionPersonas();
      quotaUsage.refresh();
      if (settingsCtrl.cliSettings === null) void settingsCtrl.refreshCliSettings();
    }
  };

  const handleNavigateBack = (): void => {
    if (viewHistoryIndex <= 0) return;
    const nextIndex = viewHistoryIndex - 1;
    const target = viewHistory[nextIndex];
    if (target !== undefined) {
      setViewHistoryIndex(nextIndex);
      setCenterView(target);
      if (!isRightPaneEligibleView(target)) setWorkspacePaneOpen(false);
    }
  };

  const handleNavigateForward = (): void => {
    if (viewHistoryIndex >= viewHistory.length - 1) return;
    const nextIndex = viewHistoryIndex + 1;
    const target = viewHistory[nextIndex];
    if (target !== undefined) {
      setViewHistoryIndex(nextIndex);
      setCenterView(target);
      if (!isRightPaneEligibleView(target)) setWorkspacePaneOpen(false);
    }
  };

  const handleOpenDagStudioForGoal = (targetGoalOrRunId?: string): void => {
    setExecutionMode('dag');
    let resolvedGoalId: string | null = null;
    if (targetGoalOrRunId !== undefined) {
      const normalizedRunId = targetGoalOrRunId.startsWith('dag-run-')
        ? targetGoalOrRunId.slice('dag-run-'.length)
        : targetGoalOrRunId;
      const matchedDagRun = dagRunHistory.find((r) => r.dagRunId === normalizedRunId);
      if (matchedDagRun !== undefined) {
        setDagRun(matchedDagRun);
        setActiveDagRunId(`dag-run-${matchedDagRun.dagRunId}`);
      } else {
        const matched = dagHistory.find(
          (d) => d.dagRunId === targetGoalOrRunId || d.goalId === targetGoalOrRunId,
        );
        if (matched !== undefined) {
          setActiveDagRunId(matched.dagRunId);
          resolvedGoalId = matched.goalId;
        } else {
          resolvedGoalId = targetGoalOrRunId.startsWith('dag-')
            ? targetGoalOrRunId.slice(4)
            : targetGoalOrRunId;
        }
      }
    }
    setCenterView('thread');
    setDagStudioOpen(true);
    setWorkspacePaneOpen(false);
    if (
      resolvedGoalId !== null &&
      activeWorkspace !== null &&
      !activeWorkspace.isLocalDraft &&
      gatewayHealth === 'online'
    ) {
      void loadForgeDagForWorkspace(activeWorkspace, resolvedGoalId);
    }
  };

  const handleDeleteOrchestrationDagRun = (targetDagRunId: string): void => {
    deleteOrchestrationDagRunAction({
      targetDagRunId,
      client,
      activeWorkspace,
      gatewayHealth,
      dagRunHistory,
      dagRun,
      submissionRegistry,
      streamStore,
      dismissedDagRunIdsRef,
      setDagRunHistory,
      setDagRun,
    });
  };

  const handleDeleteDagRun = (targetDagId: string): void => {
    deleteDagRunAction({
      targetDagId,
      client,
      activeWorkspace,
      gatewayHealth,
      dagHistory,
      dagState,
      dagRunHistory,
      dagRun,
      submissionRegistry,
      streamStore,
      dismissedDagRunIdsRef,
      handleDeleteOrchestrationDagRun,
      setSelectedNodeId,
      setSelectedSnapshotId,
      setDagHistory,
      setActiveDagRunId,
      setDagState,
    });
  };

  const handleToggleFavoriteDagRun = (targetDagId: string): void => {
    toggleFavoriteDagRunAction({
      targetDagId,
      client,
      setDagHistory,
      setDagRunHistory,
      setDagRun,
    });
  };

  const handleRenameDagRun = (targetDagId: string, newTitle: string): void => {
    renameDagRunAction({
      targetDagId,
      newTitle,
      client,
      setDagHistory,
      setDagRunHistory,
      setDagRun,
    });
  };

  const persistNonDiscussionThreadMeta = (
    thread: ThreadSummary,
    patch: {
      readonly customTitle?: string | undefined;
      readonly isFavorite?: boolean | undefined;
      readonly isDeleted?: boolean | undefined;
    },
  ): void => {
    persistNonDiscussionThreadMetaAction({ thread, patch, client, consoleItemMetaByKeyRef });
  };

  const handleToggleFavoriteThread = (thread: ThreadSummary): void => {
    toggleFavoriteThreadAction({
      thread,
      client,
      setDiscussionSessions: discussionCtrl.setDiscussionSessions,
      setDraftThreads,
      setThreadsByWorkspace,
      setDagRunHistory,
      setDagRun,
      persistNonDiscussionThreadMeta,
    });
  };

  const handleRenameThread = (thread: ThreadSummary, newTitle: string): void => {
    renameThreadAction({
      thread,
      newTitle,
      client,
      renamedDiscussionIdsRef: discussionCtrl.renamedDiscussionIdsRef,
      setDiscussionSessions: discussionCtrl.setDiscussionSessions,
      setDraftThreads,
      setThreadsByWorkspace,
      setDagRunHistory,
      setDagRun,
      persistNonDiscussionThreadMeta,
    });
  };

  const handleDeleteThread = (thread: ThreadSummary): void => {
    deleteThreadAction({
      thread,
      client,
      activeWorkspace,
      activeThreadId,
      gatewayHealth,
      dagRunHistory,
      dagRun,
      submissionRegistry,
      dismissedThreadIdsRef,
      dismissedDagRunIdsRef,
      selectedDiscussionIdRef: discussionCtrl.selectedDiscussionIdRef,
      activeThreadIdRef,
      centerViewRef,
      setDiscussionSessions: discussionCtrl.setDiscussionSessions,
      setDraftThreads,
      setThreadsByWorkspace,
      setDagRunHistory,
      setDagRun,
      setActiveThreadId,
      setDagStudioOpen,
      setWorkspacePaneOpen,
      setDiscussionSessionNonce: discussionCtrl.setDiscussionSessionNonce,
      setCenterView,
      persistNonDiscussionThreadMeta,
    });
  };

  const handleShutdownDagRun = async (
    targetDagOrRunId: string,
  ): Promise<DagRunShutdownOutcome> => {
    const targetDagRunId = targetDagOrRunId.startsWith('dag-run-')
      ? targetDagOrRunId.slice('dag-run-'.length)
      : targetDagOrRunId;
    const ws = activeWorkspace !== null && !activeWorkspace.isLocalDraft ? activeWorkspace : null;
    return executeDagRunShutdown({
      targetDagRunId,
      workspaceId: ws?.workspaceId ?? null,
      gatewayOnline: gatewayHealth === 'online',
      client,
      submissionRegistry,
      knownProfiles: () => settingsCtrl.profilesRef.current,
      refreshProfiles: () => settingsCtrl.refreshProfiles(),
      mapInspection: (inspection, events, effectiveProfiles) =>
        mapDagRunInspection(inspection, events, effectiveProfiles, null),
      setDraftThreads,
      onUpsertDagRun: (mapped) => {
        setDagRunHistory((prev) => {
          const exists = prev.some((item) => item.dagRunId === mapped.dagRunId);
          return exists
            ? prev.map((item) => (item.dagRunId === mapped.dagRunId ? mapped : item))
            : [mapped, ...prev];
        });
        setDagRun((prev) =>
          prev === null || prev.dagRunId === mapped.dagRunId ? mapped : prev,
        );
      },
      onGateError: setGateError,
      onReloadWorkspace: () => {
        if (ws !== null) void loadWorkspaceDetail(ws, settingsCtrl.profilesRef.current);
      },
    });
  };

  const handleNewChat = (): void => {
    activeThreadIdRef.current = null;
    centerViewRef.current = 'empty';
    setActiveThreadId(null);
    setSelectedNodeId(null);
    setSelectedSnapshotId(null);
    setDagStudioOpen(false);
    setCenterView('empty');
    setWorkspacePaneOpen(false);
  };

  const handleStartWorkspaceChat = (wsId: string): void => {
    const parsedId = parseWorkspaceId(wsId);
    setActiveWorkspaceId(parsedId);
    setExpandedWorkspaceIds((prev) => (prev.includes(wsId) ? prev : [...prev, wsId]));
    if (centerView === 'discussion') {
      discussionCtrl.clearSelectedDiscussionId();
      activeThreadIdRef.current = null;
      setActiveThreadId(null);
      discussionCtrl.setDiscussionSessionNonce((prev) => prev + 1);
      return;
    }
    handleNewChat();
    const found = workspaces.find((w) => w.workspaceId === parsedId);
    if (found !== undefined && gatewayHealth === 'online') {
      void settingsCtrl.refreshSkills(parsedId);
      void loadWorkspaceDetail(found, settingsCtrl.profiles);
    }
  };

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
      client,
      profilesRef: settingsCtrl.profilesRef,
      consoleItemMetaByKeyRef,
      refreshProfiles: () => settingsCtrl.refreshProfiles(),
      setDagRunHistory,
      setDagRun,
      setSelectedDagMemberId,
      setSelectedSnapshotId,
      openMemberStreamIfReady,
    });

  const handleSelectThread = (thread: ThreadSummary): void => {
    selectThreadAction(
      {
        client,
        gatewayHealth,
        workspaces,
        activeWorkspace,
        activeWorkspaceId,
        discussionSessions: discussionCtrl.discussionSessions,
        draftThreads,
        dagRunHistory,
        dagRun,
        dagState,
        selectedDiscussionIdRef: discussionCtrl.selectedDiscussionIdRef,
        activeThreadIdRef,
        centerViewRef,
        discussionRoomRef: discussionCtrl.discussionRoomRef,
        setActiveThreadId,
        setActiveWorkspaceId,
        setDagStudioOpen,
        setWorkspacePaneOpen,
        setCenterView,
        setExecutionMode,
        setSelectedNodeId,
        setSelectedSnapshotId,
        setSelectedDagMemberId,
        setActiveDagRunId,
        setDagRun,
        handleDiscussionSessionChange: discussionCtrl.handleDiscussionSessionChange,
        openMemberStreamIfReady,
        refreshDagRunForThread,
        loadForgeDagForWorkspace,
      },
      thread,
    );
  };

  const handleOpenFileDiff = (filePath: string): void => {
    setSelectedDiffFilePath(filePath);
    setWorkspaceTab('changes');
    setWorkspacePaneOpen(true);
  };

  const handleOpenDagTab = (): void => {
    setWorkspaceTab('dag');
    setWorkspacePaneOpen(true);
  };

  const handleToggleEquipSkill = (skillId: string): void => {
    setEquippedSkillIds((prev) =>
      prev.includes(skillId) ? prev.filter((id) => id !== skillId) : [...prev, skillId],
    );
  };

  const handleRunSlashAction = (actionId: string): void => {
    switch (actionId) {
      case 'action:plan':
        setExecutionMode('dag');
        setCenterView('thread');
        setDagStudioOpen(true);
        setWorkspacePaneOpen(false);
        break;
      case 'action:clear':
        composerBridgeRef.current?.setText('');
        setEquippedSkillIds([]);
        break;
    }
  };

  const planExecutionStatusIndex = useMemo(
    () =>
      buildPlanExecutionStatusIndex({
        dagRunHistory,
        dagRun,
        draftThreads,
        threadsByWorkspace,
        pausedRunIds,
      }),
    [dagRunHistory, dagRun, draftThreads, threadsByWorkspace, pausedRunIds],
  );

  const listedWorkspaceIdSet = useMemo(
    () => new Set(workspaces.map((w) => w.workspaceId)),
    [workspaces],
  );

  const matchedDiscussionSessionIds = useMemo(
    () =>
      collectMatchedDiscussionSessionIds(
        workspaces,
        discussionCtrl.discussionSessions,
        listedWorkspaceIdSet,
      ),
    [workspaces, discussionCtrl.discussionSessions, listedWorkspaceIdSet],
  );

  const allLocalDagRunIds = useMemo(() => collectLocalDagRunIds(draftThreads), [draftThreads]);

  const projectViews: readonly ProjectWorkspaceView[] = useMemo(
    () =>
      buildProjectWorkspaceViews({
        workspaces,
        threadsByWorkspace,
        discussionSessions: discussionCtrl.discussionSessions,
        draftThreads,
        listedWorkspaceIdSet,
        allLocalDagRunIds,
        matchedDiscussionSessionIds,
        activeThreadId,
      }),
    [
      workspaces,
      threadsByWorkspace,
      discussionCtrl.discussionSessions,
      draftThreads,
      listedWorkspaceIdSet,
      allLocalDagRunIds,
      matchedDiscussionSessionIds,
      activeThreadId,
    ],
  );

  const unscopedDiscussionSummaries: readonly ThreadSummary[] = useMemo(
    () =>
      discussionCtrl.discussionSessions
        .filter((s) => s.workspaceId === null && !matchedDiscussionSessionIds.has(s.sessionId))
        .map((s) => discussionSnapshotToThreadSummary(s, '')),
    [discussionCtrl.discussionSessions, matchedDiscussionSessionIds],
  );

  const unscopedDraftSummaries: readonly ThreadSummary[] = useMemo(
    () =>
      draftThreads
        .filter((d) => d.workspaceId === null)
        .map((d) => draftTurnToThreadSummary(d, '')),
    [draftThreads],
  );

  const listedProjectIds = useMemo(
    () => new Set(projectViews.map((p) => p.workspaceId)),
    [projectViews],
  );

  const recentThreads: readonly ThreadSummary[] = useMemo(
    () =>
      buildRecentThreadSummaries({
        unscopedDiscussionSummaries,
        unscopedDraftSummaries,
        threadsByWorkspace,
        allLocalDagRunIds,
        discussionSessions: discussionCtrl.discussionSessions,
        draftThreads,
        listedProjectIds,
        matchedDiscussionSessionIds,
      }),
    [
      unscopedDiscussionSummaries,
      unscopedDraftSummaries,
      threadsByWorkspace,
      allLocalDagRunIds,
      discussionCtrl.discussionSessions,
      draftThreads,
      listedProjectIds,
      matchedDiscussionSessionIds,
    ],
  );

  const selectedDagNode =
    dagState.kind === 'found'
      ? (dagState.nodes.find((n) => n.nodeId === selectedNodeId) ?? dagState.nodes.at(0) ?? null)
      : null;
  const parsedSelectedNodeId =
    selectedDagNode !== null ? safeParseNodeId(selectedDagNode.nodeId) : null;
  const activeBufferEntry =
    selectedSnapshotId !== null
      ? streamSnapshot.entries.get(selectedSnapshotId)
      : readBufferForNodeFromSnapshot(streamSnapshot, parsedSelectedNodeId);

  const allVisibleThreads = [...projectViews.flatMap((p) => p.threads), ...recentThreads];
  const activeThreadSummary =
    activeThreadId !== null
      ? (allVisibleThreads.find((item) => item.id === activeThreadId) ?? null)
      : null;
  const activeDraftTurn =
    draftThreads.find(
      (d) =>
        d.threadId === activeThreadId ||
        (activeThreadSummary?.dagRunId != null && d.dagRunId === activeThreadSummary.dagRunId),
    ) ?? null;

  const resolvedActiveThread: ActiveThreadView | null = resolveActiveThreadView({
    initialThread: props.initialThread,
    activeThreadId,
    parsedSelectedNodeId,
    selectedDagNode,
    streamSnapshot,
    activeDraftTurn,
    submissionSnapshot,
    activeBufferEntry,
    dagState,
    dagRun,
    diffFiles,
  });

  const headerTitle =
    centerView === 'thread'
      ? (resolvedActiveThread?.title ?? activeWorkspace?.displayName ?? t('rail.newChat'))
      : t(CENTER_VIEW_TITLE_KEYS[centerView]);

  const projectedWaveDag = resolveSelectedProjectedWaveDag({
    primaryProjected: projectOrchestrationWaveToDagState({
      dagState,
      activeThreadSummary,
      activeDraftTurn,
      resolvedActiveThread,
      dagRun,
      dagRunHistory,
      activeWorkspaceId,
    }),
    activeDagRunId,
    dagRunHistory,
    activeThreadSummary,
    activeWorkspaceId,
  });

  const effectiveDagState: DagStateView = projectedWaveDag?.dagState ?? dagState;
  const effectiveDagProgress: ForgeDagProgressResponse | null =
    projectedWaveDag?.dagProgress ?? (dagState.kind === 'found' ? dagProgress : null);
  const effectiveDagHistory: readonly DagRunHistoryItem[] = buildEffectiveDagHistory({
    projectedWaveDag,
    dagRunHistory,
    dagHistory,
    activeWorkspaceId,
  });
  const effectiveActiveDagRunId: string | null =
    projectedWaveDag !== null ? projectedWaveDag.dagRunItem.dagRunId : activeDagRunId;

  const currentStudioNodes = effectiveDagState.kind === 'found' ? effectiveDagState.nodes : [];
  const headerStudioToggles = resolveHeaderStudioToggleVisibility({ centerView });
  const studioSelectedNode =
    currentStudioNodes.find((n) => n.nodeId === selectedNodeId) ??
    currentStudioNodes.find((n) => n.lifecycle === 'active') ??
    currentStudioNodes.at(0) ??
    null;

  useEffect(() => {
    restoreStudioSnapshotIfMissing({
      dagStudioOpen,
      gatewayOnline: gatewayHealth === 'online',
      studioSelectedNode,
      projectedWaveDag,
      dagRun,
      dagRunHistory,
      activeWorkspaceId,
      streamStore,
      client,
    });
  }, [
    dagStudioOpen,
    gatewayHealth,
    studioSelectedNode,
    projectedWaveDag,
    dagRun,
    dagRunHistory,
    activeWorkspaceId,
    streamStore,
    client,
  ]);

  const studioNodeStream: StreamDisplayState | null = resolveStudioNodeStream({
    studioSelectedNode,
    resolvedActiveThread,
    selectedNodeId,
    selectedSnapshotId,
    currentStudioNodes,
    streamSnapshot,
    projectedWaveDag,
  });

  const activeLinkedDagRunId = resolveActiveLinkedDagRunId({
    projectedWaveDag,
    effectiveActiveDagRunId,
    activeDraftTurn,
    activeThreadSummary,
  });
  const activeDagPauseKey = projectedWaveDag?.dagRunId ?? effectiveActiveDagRunId;
  const isDagRunPaused =
    (activeDagPauseKey !== null && pausedRunIds.includes(activeDagPauseKey)) ||
    projectedWaveDag?.matchedDagRun?.driverStatus === 'PAUSED';

  const activeDagGoalId = effectiveDagState.kind === 'found' ? effectiveDagState.goalId : null;
  const isCurrentViewSubmitting =
    centerView === 'thread' &&
    activeThreadId !== null &&
    submissionSnapshot.entriesByThreadId.has(activeThreadId);
  const isCurrentDagDispatching = submissionRegistry.isDagTargetActive({
    activeLinkedDagRunId,
    effectiveActiveDagRunId,
    effectiveDagGoalId: activeDagGoalId,
    activeThreadId,
  });

  const handleSelectDagNode = (nodeId: string): void => {
    selectDagNodeAction({
      nodeId,
      dagStudioOpen,
      dagRun,
      dagRunHistory,
      draftThreads,
      projectedWaveDag,
      activeWorkspace,
      gatewayHealth,
      client,
      streamStore,
      setSelectedNodeId,
      setCenterView,
      setSelectedDagMemberId,
      setSelectedSnapshotId,
    });
  };

  const handleSubmitChatTurn = async (
    trimmed: string,
    submission: ChatTurnSubmission = { kind: 'chat' },
    overrides?: ChatTurnSubmissionOverrides,
  ): Promise<void> =>
    executeChatTurnSubmission(
      {
        client,
        streamStore,
        realtimeStore,
        submissionRegistry,
        gatewayHealth,
        centerView,
        centerViewRef,
        activeThreadIdRef,
        composerBridgeRef,
        consoleItemMetaByKeyRef,
        dismissedDagRunIdsRef,
        dismissedThreadIdsRef,
        workspaces,
        activeWorkspace,
        discussionSessions: discussionCtrl.discussionSessions,
        draftThreads,
        activeDraftTurn,
        resolvedActiveThread,
        activeThreadSummary,
        equippedSkillIds,
        approvalMode,
        composerSelection,
        dagModelMode,
        dagExcludedModelIds,
        unavailableModelIds: collectUnavailableModelIds(modelCatalog.models, modelAvailability),
        selectedDagTeamId: effectiveSelectedDagTeamId,
        dagAgentSlots,
        dagAuthority,
        dagTarget,
        setDraftThreads,
        setActiveThreadId,
        setEquippedSkillIds,
        setCenterView,
        setDagStudioOpen,
        setWorkspacePaneOpen,
        setWorkspaceTab,
        setSelectedNodeId,
        setSelectedSnapshotId,
        setSelectedDagMemberId,
        setExpandedWorkspaceIds,
        setPausedRunIds,
        setThreadsByWorkspace,
        setDagRunHistory,
        setDagRun,
        setActiveDagRunId,
        ensureWorkspaceScopeReady,
        refreshProfiles: () => settingsCtrl.refreshProfiles(),
        refreshDagRunForThread,
        loadForgeDagForWorkspace,
        handleDiscussionSessionChange: discussionCtrl.handleDiscussionSessionChange,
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
    const rawText = submittedText ?? composerBridgeRef.current?.getText() ?? '';
    const trimmed = rawText.trim();
    const imagePaths = meta?.imagePaths;
    const hasImages = imagePaths !== undefined && imagePaths.length > 0;
    if (trimmed.length === 0 && equippedSkillIds.length === 0 && !hasImages) return;
    const detected = detectPromptExecutionMode(trimmed, executionMode);
    const mode = detected.mode;
    const submitOverrides = buildComposerSubmitOverrides(meta);
    if (mode === 'chat') {
      await handleSubmitChatTurn(trimmed, { kind: 'chat' }, submitOverrides);
      return;
    }
    if (mode !== executionMode) setExecutionMode(mode);
    const count = detected.requestedAgentCount ?? dagAgentCount;
    if (detected.requestedAgentCount !== null) {
      setDagAgentCount(detected.requestedAgentCount);
    }
    await handleSubmitChatTurn(trimmed, { kind: 'native', mode: 'dag', count }, submitOverrides);
  };

  const handleCancelActiveSubmission = (): void => {
    cancelActiveSubmissionRun({
      submissionRegistry,
      targetThreadId: centerView === 'thread' ? activeThreadId : null,
      setDraftThreads,
      onShutdownDagRun: (runId) => {
        void handleShutdownDagRun(runId);
      },
    });
  };

  const handlePostDagRunEvent = async (body: string): Promise<void> =>
    postDagRunEventAction({
      body,
      dagRun,
      activeWorkspace,
      profiles: settingsCtrl.profiles,
      realtimeStore,
      client,
      loadWorkspaceDetail,
    });

  const handleConvergeCandidate = async (): Promise<void> =>
    convergeCandidateAction({
      dagRun,
      activeWorkspace,
      profiles: settingsCtrl.profiles,
      realtimeStore,
      client,
      setGateError,
      setIsConverging,
      loadWorkspaceDetail,
      t,
    });

  const handleForgeSettle = async (): Promise<void> =>
    forgeSettleAction({
      dagRun,
      activeWorkspace,
      profiles: settingsCtrl.profiles,
      realtimeStore,
      client,
      setGateError,
      setIsSettling,
      loadWorkspaceDetail,
      t,
    });

  const handlePauseDagRun = async (): Promise<void> =>
    pauseStudioRunAction({
      activeWorkspace,
      activeLinkedDagRunId,
      effectiveActiveDagRunId,
      activeDagGoalId,
      activeDagPauseKey,
      activeDraftTurn,
      gatewayHealth,
      client,
      submissionRegistry,
      setDraftThreads,
      setPausedRunIds,
      setGateError,
      refreshDagRunForThread,
    });

  const handleResumeDagRun = async (runId: string): Promise<void> =>
    resumeStudioDagRunAction({
      runId,
      activeWorkspace,
      draftThreads,
      dagRun,
      dagRunHistory,
      approvalMode,
      dagExcludedModelIds,
      client,
      streamStore,
      submissionRegistry,
      setPausedRunIds,
      setSelectedDagMemberId,
      setSelectedSnapshotId,
      setGateError,
      refreshDagRunForThread,
    });

  const handleSubmitDagUserDecision = async (formattedMessage: string): Promise<void> => {
    await dispatchDagUserDecision({
      formattedMessage,
      dagRun,
      canResumeWorkspaceDagRun:
        activeWorkspace !== null && !activeWorkspace.isLocalDraft && gatewayHealth === 'online',
      postDagRunEvent: handlePostDagRunEvent,
      resumeDagRun: handleResumeDagRun,
      submitChatFollowup: (message) => handleSubmitChatTurn(message, { kind: 'chat' }),
    });
  };

  const handleRetryFromStage = async (waveIndex: number, targetNodeId?: string): Promise<void> =>
    retryFromStageAction({
      waveIndex,
      targetNodeId,
      activeLinkedDagRunId,
      effectiveActiveDagRunId,
      activeDagGoalId,
      activeDagPauseKey,
      effectiveDagState,
      projectedWaveDag,
      streamSnapshot,
      activeDraftTurn,
      resolvedActiveThread,
      activeThreadSummary,
      headerTitle,
      dagAgentCount,
      dagModelMode,
      dagExcludedModelIds,
      dagAgentSlots,
      composerSelection,
      approvalMode,
      activeWorkspace,
      workspaces,
      dagRun,
      dagRunHistory,
      discussionSessions: discussionCtrl.discussionSessions,
      gatewayHealth,
      client,
      streamStore,
      submissionRegistry,
      profilesRef: settingsCtrl.profilesRef,
      consoleItemMetaByKeyRef,
      refreshProfiles: () => settingsCtrl.refreshProfiles(),
      setGateError,
      setPausedRunIds,
      setDagRunHistory,
      setDagRun,
      handleSubmitChatTurn,
      t,
    });

  const discussionHandoffDefaults = useMemo<DiscussionHandoffDefaults>(
    () => ({
      dagModelMode,
      dagAgentCount,
      worktreeIsolated,
      dagExcludedModelIds,
      dagAgentSlots,
      approvalMode,
      selectedProfileId: settingsCtrl.selectedProfileId,
    }),
    [
      dagModelMode,
      dagAgentCount,
      worktreeIsolated,
      dagExcludedModelIds,
      dagAgentSlots,
      approvalMode,
      settingsCtrl.selectedProfileId,
    ],
  );

  const resetPriorPlanExecutions = async (
    payload: DiscussionPlannedExecutionPayload,
    targetWorkspace: WorkspaceRecord | null,
  ): Promise<void> =>
    resetPriorPlanExecutionsAction({
      payload,
      targetWorkspace,
      client,
      gatewayHealth,
      draftThreads,
      threadsByWorkspace,
      dagRunHistory,
      dagRun,
      submissionRegistry,
      consoleItemMetaByKeyRef,
      dismissedDagRunIdsRef,
      dismissedThreadIdsRef,
      setPausedRunIds,
      setDraftThreads,
      setThreadsByWorkspace,
      setDagRunHistory,
      setDagRun,
      setDiscussionSessions: discussionCtrl.setDiscussionSessions,
    });

  const handleLaunchPlannedExecution = async (
    payload: DiscussionPlannedExecutionPayload,
  ): Promise<void> =>
    launchPlannedExecutionAction({
      payload,
      workspaces,
      activeWorkspace,
      activeWorkspaceId,
      discussionSessions: discussionCtrl.discussionSessions,
      setExecutionMode,
      setApprovalMode,
      setWorktreeIsolated,
      setEquippedSkillIds,
      setComposerSelection,
      setDagModelMode,
      setDagAgentCount,
      setDagExcludedModelIds,
      setDagAgentSlots,
      setWorkspaceTab,
      setWorkspacePaneOpen,
      setActiveWorkspaceId,
      setExpandedWorkspaceIds,
      resetPriorPlanExecutions,
      submitChatTurn: handleSubmitChatTurn,
    });

  const existingProjectSummaries: readonly ExistingProjectSummary[] = useMemo(
    () =>
      workspaces.map((w) => ({
        workspaceId: w.workspaceId,
        displayName: w.displayName,
        locator: w.locator,
        relativeRoot: w.scope?.locator.relative_root,
        isLocalDraft: w.isLocalDraft,
      })),
    [workspaces],
  );

  const handleCreateProject = async (input: {
    readonly displayName: string;
    readonly hostPath: string;
  }): Promise<void> =>
    createConsoleProjectAction({
      input,
      existingProjectSummaries,
      createProjectInFlightRef,
      hiddenWorkspaceIdsRef,
      client,
      gatewayHealth,
      skipInitialFetch: props.skipInitialFetch,
      setCreateProjectBusy,
      setCreateProjectError,
      setCreateProjectOpen,
      setLocalDrafts,
      setWorkspaces,
      setActiveWorkspaceId,
      setExpandedWorkspaceIds,
      ensureWorkspaceScopeReady,
      t,
    });

  const handleDeleteProjects = async (workspaceIds: readonly string[]): Promise<void> =>
    deleteConsoleProjectsAction({
      workspaceIds,
      workspaces,
      activeWorkspaceId,
      activeThreadId,
      centerView,
      threadsByWorkspace,
      draftThreads,
      discussionSessions: discussionCtrl.discussionSessions,
      profiles: settingsCtrl.profiles,
      client,
      gatewayHealth,
      skipInitialFetch: props.skipInitialFetch,
      hiddenWorkspaceIdsRef,
      setLocalDrafts,
      setWorkspaces,
      setExpandedWorkspaceIds,
      setThreadsByWorkspace,
      setActiveWorkspaceId,
      setSelectedNodeId,
      setSelectedSnapshotId,
      setDagState,
      setDagProgress,
      setDagHistory,
      setActiveDagRunId,
      setDagRun,
      setDagRunHistory,
      setDiffFiles,
      setGovernanceRevision,
      setWorkspacePaneOpen,
      setActiveThreadId,
      setDagStudioOpen,
      setCenterView,
      refreshSkills: settingsCtrl.refreshSkills,
      loadWorkspaceDetail,
      t,
    });

  const handleSelectDiscussionSessionById = (sessionId: string, targetTurnSeq?: number): void => {
    selectDiscussionSessionByIdAction({
      sessionId,
      targetTurnSeq,
      allVisibleThreads,
      discussionSessions: discussionCtrl.discussionSessions,
      discussionRoomRef: discussionCtrl.discussionRoomRef,
      setFocusDiscussionTurn: discussionCtrl.setFocusDiscussionTurn,
      handleSelectThread,
      t,
    });
  };

  const resyncBanner = buildResyncBannerView(realtimeState);
  const resolvedGatewayUrl = appInfo?.gatewayUrl ?? client.displayUrl;

  const mergedComposerSkills: readonly WorkspaceSkillView[] = useMemo(
    () => mergeComposerSkillDirectory(settingsCtrl.skills, settingsCtrl.skillPackagesMeta),
    [settingsCtrl.skills, settingsCtrl.skillPackagesMeta],
  );

  const refreshActiveWorkspaceForgeDag = (): void => {
    if (activeWorkspace === null || gatewayHealth !== 'online') return;
    const targetGoalId = dagState.kind === 'found' ? dagState.goalId : null;
    if (!activeWorkspace.isLocalDraft) {
      void loadForgeDagForWorkspace(activeWorkspace, targetGoalId);
      return;
    }
    void ensureWorkspaceScopeReady(activeWorkspace, undefined, client, {
      swallowErrors: true,
    }).then((ready) => {
      if (ready !== null && !ready.isLocalDraft) {
        void loadForgeDagForWorkspace(ready, targetGoalId);
      }
    });
  };

  const handleLaunchOrganizationTeamDag = async (
    request: TeamLaunchDagRequest,
  ): Promise<void> => {
    setSelectedDagTeamId(request.teamId);
    setExecutionMode('dag');
    const desiredCount = Math.max(2, Math.min(12, request.activeMemberCount + 1));
    await handleSubmitChatTurn(
      request.prompt,
      { kind: 'native', mode: 'dag', count: desiredCount },
      {
        forceNewThread: true,
        openStudio: true,
        teamId: request.teamId,
        launchAcceptance: request.launchAcceptance,
        preferredTitle: `${request.teamName} · ${request.prompt.slice(0, 36)}`,
      },
    );
  };

  const handleStartOrganizationTeamDiscussion = (
    entry: NonNullable<typeof organization.ledger>['teams'][number],
  ): void => {
    if (organization.ledger === null) return;
    const preset = resolveTeamDiscussionPreset({
      entry,
      ledger: organization.ledger,
      profiles: settingsCtrl.profiles,
      catalog: modelCatalog,
      availabilityMap: modelAvailability,
    });
    setSelectedDagTeamId(entry.team.teamId);
    handleSelectRailView('discussion');
    discussionCtrl.discussionRoomRef.current?.applyTeamDiscussionPreset?.(preset);
  };

  const handleOpenScheduledViewForTeam = (teamId: string | null): void => {
    handleSelectRailView('scheduled');
    setPendingScheduleTeamTarget((prev) => ({ teamId, nonce: prev.nonce + 1 }));
  };

  const handleDecideScheduleApproval = async (
    scheduleId: string,
    decision: ScheduleApprovalDecision,
  ): Promise<void> => {
    settingsCtrl.setSchedules(
      (await client.decideScheduleApproval(scheduleId, decision)).schedules,
    );
  };

  const rightPaneFooterMeta = useMemo(
    () => ({
      forgeDagRevision: dagState.kind === 'found' ? dagState.dagRevision : null,
      governanceRevision,
      sseEpoch: realtimeState.lastCursor?.epoch ?? null,
      sseSequence: realtimeState.lastCursor?.sequence ?? null,
    }),
    [dagState, governanceRevision, realtimeState.lastCursor?.epoch, realtimeState.lastCursor?.sequence],
  );

  const handleSelectWorkspaceById = (wsId: string): void => {
    const parsedId = parseWorkspaceId(wsId);
    setActiveWorkspaceId(parsedId);
    if (
      (centerView === 'organization' || centerView === 'profiles') &&
      props.skipInitialFetch !== true &&
      gatewayHealth === 'online'
    ) {
      void organization.refresh(parsedId);
    }
    const found = workspaces.find((w) => w.workspaceId === parsedId);
    if (found !== undefined && gatewayHealth === 'online') {
      void settingsCtrl.refreshSkills(parsedId);
      void loadWorkspaceDetail(found, settingsCtrl.profiles);
    }
  };

  const stableHandlersRef = useRef({
    onNavigateBack: handleNavigateBack,
    onNavigateForward: handleNavigateForward,
    onNewChat: handleNewChat,
    onStartWorkspaceChat: handleStartWorkspaceChat,
    onDeleteProjects: handleDeleteProjects,
    onSelectThread: handleSelectThread,
    onToggleFavoriteThread: handleToggleFavoriteThread,
    onRenameThread: handleRenameThread,
    onDeleteThread: handleDeleteThread,
    onSubmitPrompt: handleSubmitPrompt,
    onRunSlashAction: handleRunSlashAction,
    onCreateProject: handleCreateProject,
    onDiscussionSessionChange: discussionCtrl.handleDiscussionSessionChange,
    onSelectDiscussionSessionById: handleSelectDiscussionSessionById,
    onCreateDiscussionCompaction: discussionCtrl.handleCreateDiscussionCompaction,
    onOpenPersonaSettings: discussionCtrl.handleOpenPersonaSettings,
    onLaunchPlannedExecution: handleLaunchPlannedExecution,
    onSelectWorkspaceById: handleSelectWorkspaceById,
    onRefreshDiscussionAvailability: (): void => {
      quotaUsage.refresh(true);
      void settingsCtrl.refreshCliSettings();
    },
    onOpenHealthPanel: (): void => {
      setCenterView('settings');
      setWorkspacePaneOpen(false);
      void bootstrapGateway();
    },
  });

  useEffect(() => {
    stableHandlersRef.current = {
      onNavigateBack: handleNavigateBack,
      onNavigateForward: handleNavigateForward,
      onNewChat: handleNewChat,
      onStartWorkspaceChat: handleStartWorkspaceChat,
      onDeleteProjects: handleDeleteProjects,
      onSelectThread: handleSelectThread,
      onToggleFavoriteThread: handleToggleFavoriteThread,
      onRenameThread: handleRenameThread,
      onDeleteThread: handleDeleteThread,
      onSubmitPrompt: handleSubmitPrompt,
      onRunSlashAction: handleRunSlashAction,
      onCreateProject: handleCreateProject,
      onDiscussionSessionChange: discussionCtrl.handleDiscussionSessionChange,
      onSelectDiscussionSessionById: handleSelectDiscussionSessionById,
      onCreateDiscussionCompaction: discussionCtrl.handleCreateDiscussionCompaction,
      onOpenPersonaSettings: discussionCtrl.handleOpenPersonaSettings,
      onLaunchPlannedExecution: handleLaunchPlannedExecution,
      onSelectWorkspaceById: handleSelectWorkspaceById,
      onRefreshDiscussionAvailability: (): void => {
        quotaUsage.refresh(true);
        void settingsCtrl.refreshCliSettings();
      },
      onOpenHealthPanel: (): void => {
        setCenterView('settings');
        setWorkspacePaneOpen(false);
        void bootstrapGateway();
      },
    };
  });

  const handleToggleSidebar = useCallback((): void => {
    setSidebarOpen((prev) => !prev);
  }, [setSidebarOpen]);
  const sidebarChrome = scheduledSidebarChrome(centerView, sidebarOpen, handleToggleSidebar);

  const handleOpenHealthPanel = useCallback((): void => {
    stableHandlersRef.current.onOpenHealthPanel();
  }, []);
  const handleOpenCreateProject = useCallback((): void => {
    setCreateProjectError(null);
    setCreateProjectOpen(true);
  }, [setCreateProjectError, setCreateProjectOpen]);
  const handleCloseCreateProject = useCallback((): void => {
    setCreateProjectError(null);
    setCreateProjectOpen(false);
  }, [setCreateProjectError, setCreateProjectOpen]);
  const handleToggleWorkspaceExpand = useCallback(
    (wsId: string): void => {
      setExpandedWorkspaceIds((prev) =>
        prev.includes(wsId) ? prev.filter((id) => id !== wsId) : [...prev, wsId],
      );
    },
    [setExpandedWorkspaceIds],
  );
  const handleSelectWorkspaceStable = useCallback((wsId: string): void => {
    stableHandlersRef.current.onSelectWorkspaceById(wsId);
  }, []);
  const handleNavigateBackStable = useCallback((): void => {
    stableHandlersRef.current.onNavigateBack();
  }, []);
  const handleNavigateForwardStable = useCallback((): void => {
    stableHandlersRef.current.onNavigateForward();
  }, []);
  const handleNewChatStable = useCallback((): void => {
    stableHandlersRef.current.onNewChat();
  }, []);
  const handleStartWorkspaceChatStable = useCallback((wsId: string): void => {
    stableHandlersRef.current.onStartWorkspaceChat(wsId);
  }, []);
  const handleDeleteProjectsStable = useCallback(async (ids: readonly string[]): Promise<void> => {
    await stableHandlersRef.current.onDeleteProjects(ids);
  }, []);
  const handleSelectThreadStable = useCallback((thread: ThreadSummary): void => {
    stableHandlersRef.current.onSelectThread(thread);
  }, []);
  const handleToggleFavoriteThreadStable = useCallback((thread: ThreadSummary): void => {
    stableHandlersRef.current.onToggleFavoriteThread(thread);
  }, []);
  const handleRenameThreadStable = useCallback((thread: ThreadSummary, newTitle: string): void => {
    stableHandlersRef.current.onRenameThread(thread, newTitle);
  }, []);
  const handleDeleteThreadStable = useCallback((thread: ThreadSummary): void => {
    stableHandlersRef.current.onDeleteThread(thread);
  }, []);
  const handlePickStarterPrompt = useCallback((prompt: string): void => {
    composerBridgeRef.current?.setText(prompt);
  }, []);
  const handleSubmitPromptStable = useCallback(
    async (draft: string, meta?: ComposerSubmitMeta): Promise<void> => {
      await stableHandlersRef.current.onSubmitPrompt(draft, meta);
    },
    [],
  );
  const handleUploadConsoleMediaStable = useMemo<ConsoleMediaUploader | undefined>(
    () =>
      typeof client.uploadConsoleMedia === 'function'
        ? (images, signal) => client.uploadConsoleMedia(images, signal)
        : undefined,
    [client],
  );
  const handleRunSlashActionStable = useCallback((actionId: string): void => {
    stableHandlersRef.current.onRunSlashAction(actionId);
  }, []);
  const handleDiscussionSessionChangeStable = useCallback(
    (snapshot: DiscussionSessionSnapshot): void => {
      stableHandlersRef.current.onDiscussionSessionChange(snapshot);
    },
    [],
  );
  const handleOpenPersonaSettingsStable = useCallback((): void => {
    stableHandlersRef.current.onOpenPersonaSettings();
  }, []);
  const handleLaunchPlannedExecutionStable = useCallback(
    async (payload: DiscussionPlannedExecutionPayload): Promise<void> => {
      await stableHandlersRef.current.onLaunchPlannedExecution(payload);
    },
    [],
  );
  const handleRefreshDiscussionAvailability = useCallback((): void => {
    stableHandlersRef.current.onRefreshDiscussionAvailability();
  }, []);
  const handleAttachSkillStable = useCallback(
    (skillId: string): void => {
      setEquippedSkillIds((prev) => (prev.includes(skillId) ? prev : [...prev, skillId]));
    },
    [setEquippedSkillIds],
  );
  const handleRemoveSkillStable = useCallback(
    (skillId: string): void => {
      setEquippedSkillIds((prev) => prev.filter((id) => id !== skillId));
    },
    [setEquippedSkillIds],
  );
  const handleSelectProfileStable = useCallback(
    (pid: string): void => {
      settingsCtrl.setSelectedProfileId(pid);
    },
    [settingsCtrl],
  );
  const handleCycleApprovalModeStable = useCallback((): void => {
    setApprovalMode(nextCycledApprovalMode);
  }, [setApprovalMode]);
  const handleDelegateFullAccessStable = useCallback((): void => {
    setApprovalMode('full_access');
  }, [setApprovalMode]);
  const handleCloseWorkspacePaneStable = useCallback((): void => {
    setWorkspacePaneOpen(false);
  }, [setWorkspacePaneOpen]);
  const { clearSelectedDiscussionId, openDiscussionCitationPreview } = discussionCtrl;
  const handleClearActiveDiscussionSessionStable = useCallback((): void => {
    clearSelectedDiscussionId();
    setActiveThreadId(null);
  }, [clearSelectedDiscussionId]);
  const handleSelectDiscussionSessionByIdStable = useCallback(
    (sessionId: string, targetTurnSeq?: number): void => {
      stableHandlersRef.current.onSelectDiscussionSessionById(sessionId, targetTurnSeq);
    },
    [],
  );
  const handleCreateDiscussionCompactionStable = useCallback(
    async (sessionId: string, focusNote?: string | null): Promise<void> => {
      await stableHandlersRef.current.onCreateDiscussionCompaction(sessionId, focusNote);
    },
    [],
  );
  const handleOpenDiscussionCitationPreviewStable = openDiscussionCitationPreview;
  const handleOpenDiscussionSourcesSidebarStable = useCallback((): void => {
    discussionCtrl.setDiscussionPaneTabRequest((prev) => ({
      tab: 'artifacts',
      nonce: (prev?.nonce ?? 0) + 1,
    }));
  }, [discussionCtrl]);
  const handleSelectDiffFileStable = useCallback(
    (path: string): void => {
      setSelectedDiffFilePath(path);
    },
    [setSelectedDiffFilePath],
  );
  const handlePickDirectoryStable = useCallback(async (): Promise<string | null> => {
    if (desktopBridge === undefined) return null;
    return desktopBridge.pickDirectory();
  }, [desktopBridge]);
  const handleSelectExistingProjectStable = useCallback(
    (wsId: string): void => {
      const parsedId = parseWorkspaceId(wsId);
      setActiveWorkspaceId(parsedId);
      setExpandedWorkspaceIds((prev) => (prev.includes(wsId) ? prev : [...prev, wsId]));
      setCreateProjectError(null);
    },
    [setActiveWorkspaceId, setExpandedWorkspaceIds, setCreateProjectError],
  );
  const handleSubmitCreateProjectStable = useCallback(
    async (input: { readonly displayName: string; readonly hostPath: string }): Promise<void> => {
      await stableHandlersRef.current.onCreateProject(input);
    },
    [],
  );

  const discussionChrome = resolveDiscussionChromeState({ centerView, workspacePaneOpen });
  const handleToggleHeaderWorkspacePane = (): void => {
    if (centerView === 'discussion') return;
    setWorkspacePaneOpen((prev) => !prev);
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-[var(--background)] text-[var(--foreground)]">
      <LeftIconRail
        activeView={centerView}
        sidebarOpen={sidebarChrome.sidebarOpen}
        gatewayHealth={gatewayHealth}
        gatewayUrl={resolvedGatewayUrl}
        quotaUsage={quotaUsage}
        onToggleSidebar={sidebarChrome.onToggleSidebar}
        onSelectView={handleSelectRailView}
        onOpenHealthPanel={handleOpenHealthPanel}
      />

      <ProjectSidebar
        open={sidebarChrome.sidebarOpen}
        discussionMode={centerView === 'discussion'}
        projects={projectViews}
        expandedWorkspaceIds={expandedWorkspaceIds}
        activeWorkspaceId={activeWorkspaceId}
        activeThreadId={activeThreadId}
        recentThreads={recentThreads}
        gatewayHealth={gatewayHealth}
        gatewayUrl={resolvedGatewayUrl}
        canNavigateBack={viewHistoryIndex > 0}
        canNavigateForward={viewHistoryIndex < viewHistory.length - 1}
        onNavigateBack={handleNavigateBackStable}
        onNavigateForward={handleNavigateForwardStable}
        onNewChat={handleNewChatStable}
        onStartWorkspaceChat={handleStartWorkspaceChatStable}
        onOpenCreateProject={handleOpenCreateProject}
        onToggleWorkspaceExpand={handleToggleWorkspaceExpand}
        onSelectWorkspace={handleSelectWorkspaceStable}
        onDeleteProjects={handleDeleteProjectsStable}
        onSelectThread={handleSelectThreadStable}
        onToggleFavoriteThread={handleToggleFavoriteThreadStable}
        onRenameThread={handleRenameThreadStable}
        onDeleteThread={handleDeleteThreadStable}
        onSelectNotificationSession={handleSelectDiscussionSessionByIdStable}
      />

      <main className="flex-1 min-w-0 flex flex-col justify-between bg-[var(--background)]">
        <div className="flex-1 flex flex-col min-h-0">
          <ThreadHeader
            title={
              dagStudioOpen
                ? t('header.dagStudioTitle', { title: headerTitle })
                : headerTitle
            }
            sidebarOpen={sidebarChrome.sidebarOpen}
            workspacePaneOpen={discussionChrome.workspacePaneOpen}
            dagStudioOpen={dagStudioOpen}
            workspaceToggleLabel={discussionChrome.workspaceToggleLabel}
            workspaceBadgeCount={discussionChrome.workspaceBadgeCount}
            onToggleSidebar={sidebarChrome.onToggleSidebar}
            onSelectNotificationSession={handleSelectDiscussionSessionByIdStable}
            onToggleDagStudio={
              headerStudioToggles.showDagToggle
                ? () => {
                    const nextOpen = !dagStudioOpen;
                    setDagStudioOpen(nextOpen);
                    if (nextOpen) {
                      setExecutionMode('dag');
                      setWorkspacePaneOpen(false);
                      refreshActiveWorkspaceForgeDag();
                    }
                  }
                : undefined
            }
            onToggleWorkspacePane={
              discussionChrome.hideWorkspaceToggle ? undefined : handleToggleHeaderWorkspacePane
            }
          />

          <GatewayBanner
            gatewayUrl={resolvedGatewayUrl}
            gatewayOfflineMessage={gatewayOfflineMessage}
            isRetryingGateway={isRetryingGateway}
            onRetryGateway={() => {
              void bootstrapGateway();
            }}
            resyncBanner={resyncBanner}
            isResyncing={realtimeState.status === 'connecting'}
            onTriggerResync={() => {
              void realtimeStore.triggerCanonicalResync();
            }}
            modelCatalogBanner={modelCatalogSync.banner}
          />

          {centerView === 'skills' ? (
            <SkillsDirectoryView
              skills={settingsCtrl.skills}
              equippedSkillIds={equippedSkillIds}
              skillPackages={
                settingsCtrl.skillPackagesMeta !== null ? settingsCtrl.skillPackages : undefined
              }
              skillPackagesMeta={settingsCtrl.skillPackagesMeta}
              mcpConnections={settingsCtrl.mcpConnections}
              isLoading={settingsCtrl.skillsLoading}
              gatewayOnline={gatewayHealth === 'online'}
              gatewayUrl={resolvedGatewayUrl}
              truncated={settingsCtrl.skillsTruncated}
              errorMessage={settingsCtrl.skillsError}
              onToggleEquipSkill={handleToggleEquipSkill}
              onApplySkillPackage={(pkg: SkillPackageItem) => {
                setEquippedSkillIds((prev) => Array.from(new Set([...prev, ...pkg.skillIds])));
              }}
              onUpsertSkillPackage={async (req: UpsertSkillPackageRequest) => {
                const res = await client.upsertSkillPackage(req);
                settingsCtrl.setSkillPackages(res.packages);
                settingsCtrl.setSkillPackagesMeta(res);
              }}
              onDeleteSkillPackage={async (packageId: string) => {
                const res = await client.deleteSkillPackage(packageId);
                settingsCtrl.setSkillPackages(res.packages);
                settingsCtrl.setSkillPackagesMeta(res);
              }}
              onUpsertMcpConnection={async (req: UpsertMcpConnectionRequest) => {
                settingsCtrl.setMcpConnections(await client.upsertMcpConnection(req));
              }}
              onRefreshSkills={() => {
                void settingsCtrl.refreshSkills(activeWorkspaceId);
                void settingsCtrl.refreshConsoleHub();
              }}
            />
          ) : null}

          {centerView === 'profiles' ? (
            <AgentProfilesView
              profiles={settingsCtrl.profiles}
              selectedProfileId={settingsCtrl.selectedProfileId}
              isLoading={settingsCtrl.profilesLoading}
              gatewayOnline={gatewayHealth === 'online'}
              gatewayUrl={resolvedGatewayUrl}
              errorMessage={settingsCtrl.profilesError}
              onSelectProfile={(pid) => {
                settingsCtrl.setSelectedProfileId(pid);
              }}
              onRefreshProfiles={() => {
                void settingsCtrl.refreshProfiles();
              }}
              onCreateProfile={settingsCtrl.handleCreateProfile}
              onRetireProfile={settingsCtrl.handleRetireProfile}
              onRetireProfiles={settingsCtrl.handleRetireProfiles}
              onRecoverBrokerOwner={settingsCtrl.handleRecoverBrokerOwner}
              organizationLedger={organization.ledger}
              workspaceScopeAvailable={activeWorkspaceHasForgeScope}
              onRetireTeam={organization.retireTeam}
            />
          ) : null}

          {centerView === 'organization' ? (
            <OrganizationModeView
              client={client}
              realtimeStore={realtimeStore}
              workspaceName={activeWorkspace?.displayName ?? ''}
              workspaceId={activeWorkspace?.workspaceId ?? null}
              workspaceScopeAvailable={activeWorkspaceHasForgeScope}
              ledger={organization.ledger}
              loading={organization.loading}
              error={organization.error}
              profiles={settingsCtrl.profiles}
              onRefresh={() => {
                void organization.refresh(activeWorkspaceId);
              }}
              onRetireTeam={organization.retireTeam}
              onFailoverLeadership={organization.failoverLeadership}
              onVacateLeadership={organization.vacateLeadership}
              workspaces={workspaces.map((ws) => ({
                workspaceId: ws.workspaceId,
                displayName: ws.displayName,
                locator: ws.locator,
                isLocalDraft: ws.isLocalDraft,
              }))}
              excludedModelIds={excludedModelIds}
              modelAvailability={modelAvailability}
              onChangeExcludedModelIds={setExcludedModelIds}
              permissionLevel={
                approvalMode === 'full_access'
                  ? 'full-access'
                  : approvalMode === 'ask_for_approval'
                    ? 'read-only'
                    : 'workspace-write'
              }
              onChangePermissionLevel={(nextLevel) => {
                setApprovalMode(
                  nextLevel === 'full-access'
                    ? 'full_access'
                    : nextLevel === 'read-only'
                      ? 'ask_for_approval'
                      : 'approve_for_me',
                );
              }}
              executionMode="dag"
              nativePickerAvailable={desktopBridge !== undefined}
              onSelectWorkspace={(wsId) => {
                const parsedId = parseWorkspaceId(wsId);
                setActiveWorkspaceId(parsedId);
                if (props.skipInitialFetch !== true && gatewayHealth === 'online') {
                  void organization.refresh(parsedId);
                }
              }}
              onPickDirectory={async () => {
                if (desktopBridge === undefined) return null;
                return desktopBridge.pickDirectory();
              }}
              onCreateProject={handleCreateProject}
              onLaunchTeamDag={handleLaunchOrganizationTeamDag}
              onStartTeamDiscussion={handleStartOrganizationTeamDiscussion}
              schedules={settingsCtrl.schedules}
              onDecideScheduleApproval={handleDecideScheduleApproval}
              onOpenScheduledView={() => handleOpenScheduledViewForTeam(null)}
              onOpenTeamSchedule={(teamId) => handleOpenScheduledViewForTeam(teamId)}
              onLaunchMission={(payload) => {
                setExcludedModelIds(payload.excludedModelIds);
                setExecutionMode('dag');
                setDagAgentCount(payload.agentCount);
                setDagExcludedModelIds(payload.excludedModelIds);
                setDagAgentSlots(
                  payload.agentSlots.map((slot) => ({
                    slotIndex: slot.slotIndex,
                    rosterName: slot.rosterName,
                    role: slot.role,
                    provider: slot.provider,
                    modelId: slot.modelId,
                    effect: slot.effect,
                    ...(slot.selectionMode !== undefined
                      ? { selectionMode: slot.selectionMode }
                      : {}),
                    ...(slot.selectionReason !== undefined
                      ? { selectionReason: slot.selectionReason }
                      : {}),
                    objective: slot.objective,
                  })),
                );
              }}
            />
          ) : null}

          <DiscussionRoom
            active={centerView === 'discussion'}
            activeWorkspaceId={activeWorkspace?.workspaceId ?? null}
            activeWorkspaceName={activeWorkspace?.displayName ?? null}
            activeWorkspacePath={resolveWorkspaceHostPath(activeWorkspace)}
            activeWorkspaceScope={scheduledWorkspaceScope(activeWorkspace)}
            scheduleDefaultSelection={composerSelection}
            onCreateSchedule={async (req: CreateScheduleRequest) => {
              const nextSchedules = (await client.createSchedule(req)).schedules;
              settingsCtrl.setSchedules(nextSchedules);
              return nextSchedules;
            }}
            onOpenScheduledView={() => handleOpenScheduledViewForTeam(null)}
            newSessionNonce={discussionCtrl.discussionSessionNonce}
            controllerRef={discussionCtrl.discussionRoomRef}
            onSessionChange={handleDiscussionSessionChangeStable}
            onClearActiveSession={handleClearActiveDiscussionSessionStable}
            skills={mergedComposerSkills}
            skillPackages={settingsCtrl.skillPackages}
            profiles={settingsCtrl.profiles}
            discussionPersonas={discussionCtrl.discussionPersonas}
            moderatorSystemPrompts={discussionCtrl.moderatorPrompts.prompts}
            onUpsertPersona={discussionCtrl.handleUpsertDiscussionPersona}
            onDeletePersona={discussionCtrl.handleDeleteDiscussionPersona}
            onOpenPersonaSettings={handleOpenPersonaSettingsStable}
            onOpenSourcesSidebar={handleOpenDiscussionSourcesSidebarStable}
            handoffDefaults={discussionHandoffDefaults}
            planExecutionStatusIndex={planExecutionStatusIndex}
            onLaunchPlannedExecution={handleLaunchPlannedExecutionStable}
            quotaUsage={quotaUsage}
            cliSettings={settingsCtrl.cliSettings}
            modelAvailability={modelAvailability}
            organizationTeams={activeOrganizationTeams}
            onRefreshAvailability={
              gatewayHealth === 'online' ? handleRefreshDiscussionAvailability : undefined
            }
            discussionClient={discussionCtrl.discussionRoomClient}
            focusTurnSeq={
              discussionCtrl.focusDiscussionTurn !== null &&
              discussionCtrl.focusDiscussionTurn.sessionId === activeThreadId
                ? discussionCtrl.focusDiscussionTurn.turnSeq
                : null
            }
            focusTurnNonce={discussionCtrl.focusDiscussionTurn?.nonce ?? 0}
            allSessions={discussionCtrl.discussionSessions}
            compactionBusy={discussionCtrl.discussionCompactionBusy}
            externalRightTabRequest={discussionCtrl.discussionPaneTabRequest}
            onSelectSession={handleSelectDiscussionSessionByIdStable}
            onCreateCompaction={handleCreateDiscussionCompactionStable}
            onOpenCitationPreview={handleOpenDiscussionCitationPreviewStable}
          />

          {centerView === 'scheduled' ? (
            <ScheduledView
              key={`scheduled:${String(pendingScheduleTeamTarget.nonce)}`}
              gatewayOnline={gatewayHealth === 'online'}
              activeWorkspaceId={activeWorkspace?.workspaceId ?? null}
              activeWorkspaceName={activeWorkspace?.displayName ?? ''}
              activeWorkspacePath={resolveWorkspaceHostPath(activeWorkspace)}
              activeWorkspaceScope={scheduledWorkspaceScope(activeWorkspace)}
              schedules={settingsCtrl.schedules}
              skillPackages={settingsCtrl.skillPackages}
              organizationTeams={activeOrganizationTeams}
              initialCreateTeamId={pendingScheduleTeamTarget.teamId}
              defaultSelection={composerSelection}
              defaultChatApprovalMode={approvalMode}
              defaultDagApprovalMode={approvalMode}
              defaultDagCount={dagAgentCount}
              defaultDagSlots={dagAgentSlots}
              excludedModelIds={dagExcludedModelIds}
              onRefreshSchedules={async () => {
                settingsCtrl.setSchedules((await client.fetchSchedules()).schedules);
              }}
              onCreateSchedule={async (req: CreateScheduleRequest) => {
                settingsCtrl.setSchedules((await client.createSchedule(req)).schedules);
              }}
              onUpdateSchedule={async (scheduleId: string, req: UpdateScheduleRequest) => {
                settingsCtrl.setSchedules(
                  (await client.updateSchedule(scheduleId, req)).schedules,
                );
              }}
              onDecideScheduleApproval={handleDecideScheduleApproval}
              onResolveScheduleOccurrence={async (
                occurrenceId: string,
                resolution: ScheduleOccurrenceResolution,
                note?: string | null,
              ) => {
                settingsCtrl.setSchedules(
                  (await client.resolveScheduleOccurrence(occurrenceId, resolution, note ?? null))
                    .schedules,
                );
              }}
              onToggleSchedule={async (scheduleId: string, enabled: boolean) => {
                settingsCtrl.setSchedules((await client.toggleSchedule(scheduleId, enabled)).schedules);
              }}
              onRunScheduleNow={async (scheduleId: string, requestId: string) => {
                settingsCtrl.setSchedules(
                  (await client.runScheduleNow(scheduleId, requestId)).schedules,
                );
              }}
              onDeleteSchedule={async (scheduleId: string) => {
                settingsCtrl.setSchedules((await client.deleteSchedule(scheduleId)).schedules);
              }}
              onOpenOccurrence={(job, occurrence) =>
                openScheduledOccurrence(job, occurrence, {
                  client,
                  refreshDiscussionSessions: discussionCtrl.refreshDiscussionSessions,
                  onDraftLoaded: (draft) =>
                    setDraftThreads((prev) => [
                      ...prev.filter((item) => item.threadId !== draft.threadId),
                      draft,
                    ]),
                  onSelectThread: handleSelectThread,
                })
              }
            />
          ) : null}

          {centerView === 'settings' ? (
            <SettingsView
              quotaUsage={quotaUsage}
              gatewayHealth={gatewayHealth}
              gatewayUrl={resolvedGatewayUrl}
              daemonLogs={settingsCtrl.daemonLogs}
              isLoadingLogs={settingsCtrl.daemonLogsLoading}
              logsError={settingsCtrl.daemonLogsError}
              onRefreshLogs={() => {
                void settingsCtrl.refreshDaemonLogs();
              }}
              onRetryGateway={() => {
                void bootstrapGateway();
              }}
              broker={settingsCtrl.broker}
              brokerBusy={settingsCtrl.brokerBusy}
              brokerError={settingsCtrl.brokerError}
              onProbeBroker={settingsCtrl.handleProbeBroker}
              onRecoverBrokerOwner={settingsCtrl.handleRecoverBrokerOwner}
              onSaveBroker={settingsCtrl.handleSaveBroker}
              oauthMcpStatus={settingsCtrl.oauthMcpStatus}
              oauthMcpError={settingsCtrl.oauthMcpError}
              onRefreshOAuthMcpStatus={() => settingsCtrl.refreshOAuthMcpStatus()}
              runtimeSettings={settingsCtrl.runtimeSettingsState.settings}
              runtimeSettingsBusy={settingsCtrl.runtimeSettingsState.busy}
              runtimeSettingsError={settingsCtrl.runtimeSettingsState.error}
              onRefreshRuntimeSettings={() => settingsCtrl.runtimeSettingsState.refresh()}
              onSaveRuntimeSettings={settingsCtrl.runtimeSettingsState.save}
              onPickDirectory={settingsCtrl.runtimeSettingsState.pickDirectory}
              cliSettings={settingsCtrl.cliSettings}
              cliBusy={settingsCtrl.cliBusy}
              cliError={settingsCtrl.cliError}
              onRefreshCli={() => {
                void settingsCtrl.refreshCliSettings();
              }}
              onSaveCliPath={settingsCtrl.handleSaveCliPath}
              onToggleCliEnabled={settingsCtrl.handleToggleCliEnabled}
              initialSection={discussionCtrl.settingsInitialSection}
              sectionNonce={discussionCtrl.settingsSectionNonce}
              profiles={settingsCtrl.profiles}
              discussionPersonas={discussionCtrl.discussionPersonas}
              moderatorSystemPrompts={discussionCtrl.moderatorPrompts.prompts}
              availableSkills={mergedComposerSkills}
              skillPackages={settingsCtrl.skillPackages}
              onUpsertDiscussionPersona={discussionCtrl.handleUpsertDiscussionPersona}
              onDeleteDiscussionPersona={discussionCtrl.handleDeleteDiscussionPersona}
              onUpsertModeratorSystemPrompt={discussionCtrl.moderatorPrompts.upsert}
              onDeleteModeratorSystemPrompt={discussionCtrl.moderatorPrompts.remove}
              onRefreshModeratorSystemPrompts={() => {
                void discussionCtrl.moderatorPrompts.refresh();
              }}
              onRefreshDiscussionPersonas={() => {
                void discussionCtrl.refreshDiscussionPersonas();
                void settingsCtrl.refreshConsoleHub();
              }}
            />
          ) : null}

          {dagStudioOpen && (centerView === 'empty' || centerView === 'thread') ? (
            <DagStudioCanvasView
              dagState={effectiveDagState}
              dagHistory={effectiveDagHistory}
              activeDagRunId={effectiveActiveDagRunId}
              selectedNodeId={selectedNodeId}
              dagProgress={effectiveDagProgress}
              dagProgressLoading={dagProgressLoading}
              dagProgressError={dagProgressError}
              gateError={gateError}
              linkedDagRun={resolveLinkedDagRunForDagStudio({
                projectedWaveDag,
                activeDagRunId: effectiveActiveDagRunId,
                dagRun,
                dagRunHistory,
              })}
              onRefreshDagProgress={() => {
                if (
                  activeWorkspace !== null &&
                  gatewayHealth === 'online' &&
                  projectedWaveDag !== null &&
                  !activeWorkspace.isLocalDraft
                ) {
                  void refreshDagRunForThread(
                    activeWorkspace,
                    projectedWaveDag.dagRunId,
                    true,
                  );
                }
                refreshActiveWorkspaceForgeDag();
              }}
              stream={studioNodeStream}
              dagAgentCount={dagAgentCount}
              onChangeDagAgentCount={setDagAgentCount}
              modelMode={{ value: dagModelMode, onChange: setDagModelMode }}
              excludedModelIds={dagExcludedModelIds}
              onChangeExcludedModelIds={setDagExcludedModelIds}
              agentSlots={dagAgentSlots}
              onChangeAgentSlots={setDagAgentSlots}
              onToggleNodeSubagents={(nodeId) => {
                setDagAgentSlots((prev) =>
                  toggleDagNodeSubagentsInSlots({
                    slots: prev,
                    nodes: extractDagStateNodes(effectiveDagState),
                    nodeId,
                  }),
                );
              }}
              onSelectDagRun={handleOpenDagStudioForGoal}
              onSelectNode={handleSelectDagNode}
              isProjectedWaveRun={projectedWaveDag !== null}
              isDispatchingWave={isCurrentDagDispatching}
              isPaused={isDagRunPaused}
              onPauseDagRun={handlePauseDagRun}
              onRetryFromStage={handleRetryFromStage}
              mutationsLocked={realtimeState.mutationsLocked}
              isConverging={isConverging}
              isSettling={isSettling}
              onConvergeCandidate={handleConvergeCandidate}
              onForgeSettle={handleForgeSettle}
              onShutdownDagRun={
                projectedWaveDag !== null
                  ? async (dagOrRunId) => {
                      const runId = dagOrRunId.startsWith('dag-run-')
                        ? dagOrRunId.slice('dag-run-'.length)
                        : dagOrRunId;
                      setPausedRunIds((prev) => prev.filter((id) => id !== runId));
                      const outcome = await handleShutdownDagRun(runId);
                      if (outcome.kind !== 'confirmed_aborted') {
                        throw new Error(outcome.message);
                      }
                    }
                  : undefined
              }
              onDeleteDagRun={handleDeleteDagRun}
              approvalMode={resolveRunApprovalMode(activeLinkedDagRunId, approvalMode)}
              onChangeApprovalMode={(next) => {
                setApprovalMode(next);
                saveRunApprovalMode(activeLinkedDagRunId, next);
              }}
              onBackToConversation={() => {
                setDagStudioOpen(false);
              }}
            />
          ) : null}

          {!dagStudioOpen &&
          (centerView === 'empty' ||
            (centerView === 'thread' && resolvedActiveThread === null)) ? (
            <EmptyStarterCanvas
              activeWorkspaceName={activeWorkspace?.displayName ?? null}
              onPickStarterPrompt={handlePickStarterPrompt}
            />
          ) : null}

          {!dagStudioOpen &&
          centerView === 'thread' &&
          resolvedActiveThread !== null ? (
            <motion.div
              key={`thread-stage-${resolvedActiveThread.threadId}`}
              initial={reduceMotion ? false : { opacity: 0, y: 14, scale: 0.992 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: reduceMotion ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="flex min-h-0 flex-1 flex-col"
            >
              <ActiveThreadStream
                thread={resolvedActiveThread}
                onOpenFileDiff={handleOpenFileDiff}
                onOpenDagTab={handleOpenDagTab}
                onOpenDagStudioForRun={handleOpenDagStudioForGoal}
                onShutdownDagRun={(runId) => {
                  void handleShutdownDagRun(runId);
                }}
                onSubmitDagUserDecision={(msg) => {
                  void handleSubmitDagUserDecision(msg);
                }}
              />
            </motion.div>
          ) : null}
        </div>

        {!dagStudioOpen && (centerView === 'empty' || centerView === 'thread') ? (
          <IsolatedFloatingComposer
            controllerRef={composerBridgeRef}
            activeWorkspaceName={activeWorkspace?.displayName ?? null}
            branchName="main"
            modelAvailability={modelAvailability}
            worktreeIsolated={worktreeIsolated}
            approvalMode={approvalMode}
            executionMode={executionMode}
            dagAgentCount={dagAgentCount}
            dagAuthority={dagAuthority}
            onDagAuthorityChange={setDagAuthority}
            dagTarget={dagTarget}
            onDagTargetChange={setDagTarget}
            organizationTeams={activeOrganizationTeams}
            selectedTeamId={effectiveSelectedDagTeamId}
            onChangeSelectedTeamId={setSelectedDagTeamId}
            modelMode={
              executionMode === 'dag'
                ? { value: dagModelMode, onChange: setDagModelMode }
                : undefined
            }
            excludedModelIds={
              executionMode === 'dag' ? dagExcludedModelIds : excludedModelIds
            }
            onChangeExcludedModelIds={
              executionMode === 'dag' ? setDagExcludedModelIds : setExcludedModelIds
            }
            agentSlots={executionMode === 'dag' ? dagAgentSlots : undefined}
            onChangeAgentSlots={executionMode === 'dag' ? setDagAgentSlots : undefined}
            equippedSkillIds={equippedSkillIds}
            skills={mergedComposerSkills}
            skillPackages={settingsCtrl.skillPackages}
            profiles={settingsCtrl.profiles}
            selectedProfileId={settingsCtrl.selectedProfileId}
            isSubmitting={isCurrentViewSubmitting}
            onCancelSubmit={handleCancelActiveSubmission}
            mutationsLocked={realtimeState.mutationsLocked}
            onToggleWorktree={setWorktreeIsolated}
            enableUiMockups={chatEnableUiMockups}
            onToggleUiMockups={() => setChatEnableUiMockups((prev) => !prev)}
            onCycleApprovalMode={handleCycleApprovalModeStable}
            onDelegateFullAccess={handleDelegateFullAccessStable}
            onChangeExecutionMode={(mode) => {
              setExecutionMode(mode);
              if (
                mode === 'dag' &&
                organization.ledger === null &&
                props.skipInitialFetch !== true &&
                gatewayHealth === 'online'
              ) {
                void organization.refresh(activeWorkspaceId);
              }
            }}
            onChangeDagAgentCount={setDagAgentCount}
            onSelectProfile={handleSelectProfileStable}
            onAttachSkill={handleAttachSkillStable}
            onRemoveSkill={handleRemoveSkillStable}
            onRunSlashAction={handleRunSlashActionStable}
            onUploadMedia={handleUploadConsoleMediaStable}
            onSubmitDraft={handleSubmitPromptStable}
            onSelectionChange={setComposerSelection}
          />
        ) : null}
      </main>

      <RightWorkspacePane
        open={workspacePaneOpen}
        activeTab={workspaceTab}
        dagState={effectiveDagState}
        dagHistory={effectiveDagHistory}
        activeDagRunId={effectiveActiveDagRunId}
        selectedNodeId={selectedNodeId}
        dagRun={dagRun}
        diffFiles={diffFiles}
        selectedDiffFilePath={selectedDiffFilePath}
        branchLabel={worktreeIsolated ? 'worktree/isolated' : 'main'}
        mutationsLocked={realtimeState.mutationsLocked}
        isConverging={isConverging}
        isSettling={isSettling}
        gateError={gateError}
        footerMeta={rightPaneFooterMeta}
        onClose={handleCloseWorkspacePaneStable}
        onSelectTab={setWorkspaceTab}
        onSelectDagNode={handleSelectDagNode}
        onOpenDagRun={handleOpenDagStudioForGoal}
        onToggleFavoriteDagRun={handleToggleFavoriteDagRun}
        onRenameDagRun={handleRenameDagRun}
        onDeleteDagRun={handleDeleteDagRun}
        onSelectDiffFile={handleSelectDiffFileStable}
        onConvergeCandidate={handleConvergeCandidate}
        onForgeSettle={handleForgeSettle}
      />

      <CreateProjectModal
        open={createProjectOpen}
        isSubmitting={createProjectBusy}
        errorMessage={createProjectError}
        existingProjects={existingProjectSummaries}
        nativePickerAvailable={desktopBridge !== undefined}
        onPickDirectory={handlePickDirectoryStable}
        onSelectExistingProject={handleSelectExistingProjectStable}
        onSubmit={handleSubmitCreateProjectStable}
        onClose={handleCloseCreateProject}
      />

      <NotificationToastViewport onSelectSession={handleSelectDiscussionSessionByIdStable} />
    </div>
  );
}
