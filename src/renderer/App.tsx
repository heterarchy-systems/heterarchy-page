import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type SetStateAction,
} from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { currentLocale } from './i18n';
import {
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
  AutopilotPreflightCoverageRequest,
  ConsoleItemMeta,
  ConsoleProjectItem,
  CreateScheduleRequest,
  DagBlueprintDraftItem,
  DagRun,
  ForgeDagProgressResponse,
  OrchestrationRealtimeEvent,
  ScheduleApprovalDecision,
  ScheduleOccurrenceResolution,
  SkillPackageItem,
  UpdateScheduleRequest,
  UpsertSkillPackageRequest,
} from './api/types';
import type {
  ComposerAgentSlotSpec,
  ComposerDagAuthority,
  ComposerDagTarget,
} from './api/runComposerDag';
import { useNativeOrganizations } from './components/center/useNativeOrganizations';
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
import { useOrganizationDagDirectory } from './hooks/useOrganizationDagDirectory';
import { useTeamPresetsController } from './hooks/useTeamPresetsController';
import { DagStudioCanvasView } from './components/center/DagStudioCanvasView';
import { restoreStudioSnapshotIfMissing } from './components/center/snapshotRestoreHelpers';
import { useFullScreenStudioConvergence } from './app/useDagConvergenceProjection';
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
  extractNativeTeamOptions,
  type TeamLaunchDagRequest,
} from './components/center/organizationTeamExecution';
import type { ScheduleTeamTarget } from './components/center/scheduledFormHelpers';
import { useModelCatalogAutoSync } from './api/modelCatalogBootstrap';
import { useModelCatalog } from './config/modelCatalog';
import { EmptyStarterCanvas } from './components/center/EmptyStarterCanvas';
import { WorkspaceRemoval } from './components/center/WorkspaceRemoval';
import { ProjectGateView } from './components/center/ProjectGateView';
import type { ComposerExecutionMode } from './components/center/FloatingComposer';
import {
  IsolatedFloatingComposer,
  type IsolatedComposerHandle,
} from './components/center/IsolatedFloatingComposer';
import { DecisionInboxView, type DecisionInboxFocusTarget } from './components/center/DecisionInboxView';
import { OrganizationModeView } from './components/center/OrganizationModeView';
import type { OrganizationMissionFocus } from './components/center/missions/useTeamMissions';
import { useProjectRun } from './app/useProjectRun';
import { ProjectRunsView } from './components/executions/ProjectRunsView';
import {
  extractBlueprintDraftsFromDiscussions,
  mapBlueprintRosterToComposerSlots,
  mergeBlueprintDrafts,
  selectScopedExtraBlueprintDrafts,
  upsertScopedExtraBlueprintDraft,
  type ScopedExtraBlueprintDraft,
} from './components/executions/executionsModel';
import { ProjectHomeView } from './components/center/ProjectHomeView';
import { ProjectSettingsView } from './components/center/ProjectSettingsView';
import { dispatchSituationBoardDrillDown } from './components/board/situationBoardNavigation';
import { useProjectSituationBoard } from './hooks/useProjectSituationBoard';
import { ScheduledView } from './components/center/ScheduledView';
import {
  openScheduledOccurrence,
  scheduledWorkspaceScope,
  type DraftThreadTurn,
} from './components/center/scheduledNavigation';
import { SettingsView, type SettingsSectionId } from './components/center/SettingsView';
import { SkillsDirectoryView } from './components/center/SkillsDirectoryView';
import { ThreadHeader } from './components/center/ThreadHeader';
import { GatewayBanner } from './components/common/GatewayBanner';
import { NotificationToastViewport } from './components/common/NotificationCenterUi';
import { CommandPalette } from './components/navigation/CommandPalette';
import { NotificationsTriageView } from './components/notifications/NotificationsTriageView';
import { LeftIconRail, type GatewayHealthTone, type RailDestination } from './components/rail/LeftIconRail';
import {
  deriveActiveProjectNavigationContext,
  resolveDecisionBadgeCount,
  resolveSidebarChrome,
} from './app/navigationLayout';
import { dispatchNotificationDeepLink } from './app/notificationNavigation';
import {
  abortEscalatedDagRun,
  canResumeEscalatedProject,
  refreshEscalationState,
  resumeEscalatedDagRun,
} from './app/escalationControlActions';
import { useGlobalNavigationShortcuts } from './app/useGlobalNavigationShortcuts';
import { useNotificationsTriageState } from './app/useNotificationsTriageState';
import {
  DiscussionRoom,
  type DiscussionHandoffDefaults,
  type DiscussionPlannedExecutionPayload,
  type DiscussionSessionSnapshot,
} from './components/center/DiscussionRoom';
import { buildPlanExecutionStatusIndex } from './components/center/planExecutionStatus';
import { resolveSelectedProjectedWaveDag } from './components/center/executionFlowCompletion';
import { CreateProjectModal } from './components/sidebar/CreateProjectModal';
import { inferProjectDisplayName, type ExistingProjectSummary } from './components/sidebar/projectUniqueness';
import { ProjectSidebar } from './components/sidebar/ProjectSidebar';
import { ProjectSwitcher } from './components/sidebar/ProjectSwitcher';
import { findProjectRecord, useProjectSelection } from './app/projectSelection';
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
  RealtimeSyncStore,
} from './stores/realtimeSyncStore';
import { defaultNotificationCenterStore } from './stores/notificationCenterStore';
import { StreamBufferStore } from './stores/streamBufferStore';
import {
  CENTER_VIEW_TITLE_KEYS,
  resolveProjectGateActive,
  DEFAULT_COMPOSER_SELECTION,
  buildComposerSubmitOverrides,
  isRightPaneEligibleView,
  readBufferForNodeFromSnapshot,
  safeParseNodeId,
  type ChatTurnSubmission,
  type ChatTurnSubmissionOverrides,
  type ComposerSelectionState,
  type RawWorkspaceDagRunsState,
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
  inspectRawDagRunAction,
  loadForgeDagForWorkspaceAction,
  loadWorkspaceDetailAction,
  mergeWorkspaceDagRunSnapshot,
  observeTerminalWorkspaceDagRun,
  openMemberStreamIfReadyHelper,
} from './app/workspaceLoaders';
import {
  applyUpgradedWorkspaceRecordAction,
  createConsoleProjectAction,
  deleteConsoleProjectsAction,
  ensureWorkspaceScopeReadyAction,
} from './app/workspaceProjectActions';
import { consoleProjectToWorkspaceRecord, resolveWorkspaceHostPath } from './app/workspaceRecordMappers';
import { useOwnerDecisionInbox } from './app/useOwnerDecisionInbox';
import { useConsoleSettingsController } from './hooks/useConsoleSettingsController';
import { useDiscussionController } from './hooks/useDiscussionController';

export { projectOrchestrationWaveToDagState } from './components/center/waveDagProjection';

const PROJECT_BLOCK_DESTINATIONS: ReadonlySet<RailDestination> = new Set([
  'home',
  'executions',
  'thread',
  'discussion',
  'scheduled',
  'organization',
  'project_settings',
]);

const CONSOLE_HUB_REFRESH_VIEWS: ReadonlySet<RailDestination> = new Set([
  'skills',
  'scheduled',
  'project_settings',
]);

function ProjectSettingsRouteSlot({
  active,
  project,
  projects,
  client,
  gatewayHealth,
  skills,
  equippedSkillIds,
  skillPackages,
  onToggleEquipSkill,
  onApplySkillPackage,
  onRefreshSkills,
  onOpenSkillsDirectory,
  onOpenGlobalSettings,
}: {
  readonly active: boolean;
  readonly project: ConsoleProjectItem | null;
  readonly projects: readonly ConsoleProjectItem[];
  readonly client: GatewayClient;
  readonly gatewayHealth: GatewayHealthTone;
  readonly skills: readonly WorkspaceSkillView[];
  readonly equippedSkillIds: readonly string[];
  readonly skillPackages: readonly SkillPackageItem[];
  readonly onToggleEquipSkill: (skillId: string) => void;
  readonly onApplySkillPackage: (pkg: SkillPackageItem) => void;
  readonly onRefreshSkills: () => void;
  readonly onOpenSkillsDirectory: () => void;
  readonly onOpenGlobalSettings: (section?: SettingsSectionId) => void;
}): ReactElement | null {
  if (!active || project === null) return null;
  return (
    <ProjectSettingsView
      key={project.projectId}
      project={project}
      projects={projects}
      client={client}
      gatewayHealth={gatewayHealth}
      skills={skills}
      equippedSkillIds={equippedSkillIds}
      skillPackages={skillPackages}
      onToggleEquipSkill={onToggleEquipSkill}
      onApplySkillPackage={onApplySkillPackage}
      onRefreshSkills={onRefreshSkills}
      onOpenSkillsDirectory={onOpenSkillsDirectory}
      onOpenGlobalSettings={onOpenGlobalSettings}
    />
  );
}

function resolveLedgerOrganizationName(
  ledger: { readonly organization: { readonly displayName: string } } | null,
): string | null {
  return ledger !== null ? ledger.organization.displayName : null;
}

function resolveSelectedWorkspaceId(
  project: { readonly workspaceId: string } | null,
): string | null {
  return project !== null ? project.workspaceId : null;
}

function applyMonotonicWorkspaceDagRunsUpdate(
  previous: RawWorkspaceDagRunsState,
  update: SetStateAction<RawWorkspaceDagRunsState>,
): RawWorkspaceDagRunsState {
  const next = typeof update === 'function' ? update(previous) : update;
  return mergeWorkspaceDagRunSnapshot(previous, next);
}

function dispatchObservedTerminalDagRun(
  selectedWorkspaceId: string | null,
  run: DagRun,
  setRuns: (update: SetStateAction<RawWorkspaceDagRunsState>) => void,
): void {
  if (selectedWorkspaceId !== run.workspaceId) return;
  setRuns((previous) => observeTerminalWorkspaceDagRun(previous, run));
}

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
  /** The selected gateway project when `skipInitialFetch` keeps the project list from loading. */
  readonly initialProject?: ConsoleProjectItem | undefined;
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

  const initialView: RailDestination =
    props.initialCenterView ?? (props.initialProject !== undefined ? 'home' : 'workspaces');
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

  // The test seed acts as a real selected project: its record exists and it is the active workspace.
  const [workspaces, setWorkspaces] = useState<readonly WorkspaceRecord[]>(() =>
    props.initialProject === undefined ? [] : [consoleProjectToWorkspaceRecord(props.initialProject)],
  );
  const [localDrafts, setLocalDrafts] = useState<readonly WorkspaceRecord[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<WorkspaceId | null>(
    props.initialProject?.workspaceId ?? null,
  );
  const [rawWorkspaceDagRuns, setRawWorkspaceDagRuns] = useState<RawWorkspaceDagRunsState>({
    status: 'idle',
    workspaceId: null,
    runs: [],
    error: null,
  });
  const workspaceDetailControllerRef = useRef<AbortController | null>(null);
  const singleDagRunInspectControllerRef = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      workspaceDetailControllerRef.current?.abort();
      singleDagRunInspectControllerRef.current?.abort();
    },
    [],
  );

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
  const [scheduledViewNonce, setScheduledViewNonce] = useState(0);
  const [scheduleCreateNonce, setScheduleCreateNonce] = useState(0);
  const [selectedExecutionRunId, setSelectedExecutionRunId] = useState<string | null>(null);
  const [selectedBlueprintId, setSelectedBlueprintId] = useState<string | null>(null);
  const [extraBlueprintDrafts, setExtraBlueprintDrafts] = useState<readonly ScopedExtraBlueprintDraft[]>([]);
  const pendingBlueprintPromptRef = useRef<string | null>(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [pendingScheduleTarget, setPendingScheduleTarget] = useState<ScheduleTeamTarget | null>(null);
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

  const projectSelection = useProjectSelection(props.initialProject, initialView !== 'workspaces');
  const [removeTarget, setRemoveTarget] = useState<ConsoleProjectItem | null>(null);
  const { selectedProject, applyProjectList } = projectSelection;
  const selectedProjectId = selectedProject?.projectId ?? null;
  // A listed project always has a workspace record: without a loaded one it acts through its gateway row.
  const selectedProjectRecord = useMemo(
    () =>
      selectedProject === null
        ? null
        : (findProjectRecord(workspaces, selectedProject) ?? consoleProjectToWorkspaceRecord(selectedProject)),
    [workspaces, selectedProject],
  );
  const activeWorkspace = selectedProjectRecord?.workspaceId === activeWorkspaceId
    ? selectedProjectRecord
    : workspaces.find((w) => w.workspaceId === activeWorkspaceId) ?? null;
  const setRawWorkspaceDagRunsMonotonic = useCallback(
    (update: SetStateAction<RawWorkspaceDagRunsState>): void => {
      setRawWorkspaceDagRuns((previous) => applyMonotonicWorkspaceDagRunsUpdate(previous, update));
    },
    [],
  );
  const selectedWorkspaceId = resolveSelectedWorkspaceId(selectedProject);
  const handleTerminalRunObserved = useCallback((run: DagRun): void => {
    dispatchObservedTerminalDagRun(selectedWorkspaceId, run, setRawWorkspaceDagRunsMonotonic);
  }, [selectedWorkspaceId, setRawWorkspaceDagRunsMonotonic]);
  // The project list is re-read after an organization is created (wire §5), never cached.
  const reloadProjects = useCallback((): void => {
    client.fetchConsoleProjects().then(
      (response) => applyProjectList(response.projects),
      () => applyProjectList(null),
    );
  }, [client, applyProjectList]);
  const [missionFocus, setMissionFocus] = useState<OrganizationMissionFocus | null>(null);
  const boardFocusNonceRef = useRef(0);
  const [inboxFocus, setInboxFocus] = useState<DecisionInboxFocusTarget | null>(null);
  const [scheduleFocusId, setScheduleFocusId] = useState<string | null>(null);
  const consumeMissionFocus = useCallback((): void => {
    setMissionFocus(null);
  }, []);
  const openGovernanceProjectRef = useRef<(projectId: string) => void>(() => {});
  const ownerDecisionInbox = useOwnerDecisionInbox({
    client,
    gatewayHealth,
    skipInitialFetch: props.skipInitialFetch,
    onOpenGovernanceProject: (projectId) => {
      openGovernanceProjectRef.current(projectId);
    },
  });
  const nativeOrganizations = useNativeOrganizations(
    client,
    selectedProjectId,
    reloadProjects,
    ownerDecisionInbox.notifyMutationSettled,
  );
  const teamPresetsCtrl = useTeamPresetsController({
    client,
    centerView,
    gatewayHealth,
    skipInitialFetch: props.skipInitialFetch,
    activeLedger: nativeOrganizations.ledger,
    profiles: settingsCtrl.profiles,
    onAfterApply: async () => {
      await Promise.all([settingsCtrl.refreshProfiles(), nativeOrganizations.refresh()]);
    },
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
    () => extractNativeTeamOptions(nativeOrganizations.ledger),
    [nativeOrganizations.ledger],
  );
  const selectedDagTeam =
    activeOrganizationTeams.find((team) => team.teamId === selectedDagTeamId) ?? null;
  const effectiveSelectedDagTeamId = selectedDagTeam?.teamId ?? null;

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
  ): Promise<void> => {
    workspaceDetailControllerRef.current?.abort();
    const controller = new AbortController();
    workspaceDetailControllerRef.current = controller;
    if (signal !== undefined) {
      if (signal.aborted) controller.abort();
      else signal.addEventListener('abort', () => { controller.abort(); }, { once: true });
    }
    return loadWorkspaceDetailAction({
      workspace,
      knownProfiles,
      signal: controller.signal,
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
      setRawWorkspaceDagRuns: setRawWorkspaceDagRunsMonotonic,
      setDiffFiles,
      setGovernanceRevision,
      setThreadsByWorkspace,
      setWorkspacePaneOpen,
      setSelectedSnapshotId,
      setGatewayHealth,
      setGatewayOfflineMessage,
    });
  };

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
      applyProjectList,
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
  });

  const onRealtimeResync = useEffectEvent(
    async (_notice: unknown, signal: AbortSignal): Promise<void> => {
      workspaceRefresher.cancel();
      if (activeWorkspace !== null) {
        await loadWorkspaceDetail(activeWorkspace, settingsCtrl.profilesRef.current, signal);
      }
    },
  );

  useEffect(() => {
    if (props.skipInitialFetch === true || gatewayHealth !== 'online') return undefined;
    if (typeof client.streamConsoleNotifications !== 'function') return undefined;
    return defaultNotificationCenterStore.connectPubSub(client);
  }, [client, gatewayHealth, props.skipInitialFetch]);

  // The composer, discussion handoffs and schedules offer the project's organization teams: read them per project.
  const refreshNativeOrganizations = nativeOrganizations.refresh;
  useEffect(() => {
    if (selectedProjectId === null || props.skipInitialFetch === true || gatewayHealth !== 'online') return;
    void refreshNativeOrganizations();
  }, [selectedProjectId, gatewayHealth, props.skipInitialFetch, refreshNativeOrganizations]);

  useEffect(() => {
    if (activeWorkspaceId === null || activeWorkspaceIsDraft) {
      workspaceRefresher.cancel();
      if (realtimeStore.getSnapshot().workspaceId !== activeWorkspaceId) {
        realtimeStore.reset();
      } else {
        realtimeStore.disconnect();
      }
      return;
    }
    if (props.skipInitialFetch === true || gatewayHealth !== 'online') {
      workspaceRefresher.cancel();
      realtimeStore.disconnect();
      return;
    }
    const dispose = realtimeStore.connect(activeWorkspaceId, client, {
      onStateChanged: onRealtimeStateChanged,
      onResyncRequired: onRealtimeResync,
    });
    return () => {
      workspaceRefresher.cancel();
      dispose();
    };
  }, [
    activeWorkspaceId,
    activeWorkspaceIsDraft,
    client,
    gatewayHealth,
    props.skipInitialFetch,
    realtimeStore,
    workspaceRefresher,
  ]);

  /** Project-block entries act on the selected project, even after a thread outside it was opened. */
  const handleSelectRailEntry = (view: RailDestination): void => {
    if (view === 'workspaces') {
      openWorkspaceGate();
      return;
    }
    const projectEntry = PROJECT_BLOCK_DESTINATIONS.has(view);
    const record = projectEntry ? selectedProjectRecord : null;
    const outside = record !== null && record.workspaceId !== activeWorkspaceId;
    if (outside) {
      discussionCtrl.clearSelectedDiscussionId();
      activeThreadIdRef.current = null;
      setActiveThreadId(null);
      openWorkspaceRecord(record);
    }
    if (view === 'thread' && (outside || activeThreadId === null)) {
      handleSelectRailView('empty');
      handleNewChat();
      return;
    }
    handleSelectRailView(view);
  };

  const handleSelectRailView = (view: RailDestination): void => {
    projectRun.cancel();
    setPendingScheduleTarget(null);
    setScheduleFocusId(null);
    setInboxFocus(null);
    setDagStudioOpen(false);
    centerViewRef.current = view;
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
    // The Scheduled view names organization teams and offers them as schedule targets.
    if (
      (view === 'organization' || view === 'scheduled') &&
      props.skipInitialFetch !== true &&
      gatewayHealth === 'online'
    ) {
      void nativeOrganizations.refresh();
    }
    if (CONSOLE_HUB_REFRESH_VIEWS.has(view) && props.skipInitialFetch !== true) {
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
    if (target === 'workspaces') {
      goToWorkspaces();
      return;
    }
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

  const projectRun = useProjectRun({
    workspace: selectedProjectRecord,
    view: centerView,
    online: gatewayHealth === 'online',
    inspect: (workspace, runId, signal) => inspectRawDagRunAction({
      workspace, runId, signal, activeClient: client,
      knownProfiles: settingsCtrl.profiles, profilesRef: settingsCtrl.profilesRef,
      refreshProfiles: settingsCtrl.refreshProfiles, consoleItemMetaByKeyRef,
      selectedDagMemberId: null, streamStore, setDagRun, setDagRunHistory, setDiffFiles, setSelectedSnapshotId,
    }),
    show: (workspace, id, targetNodeId) => {
      workspaceDetailControllerRef.current?.abort();
      singleDagRunInspectControllerRef.current?.abort();
      setActiveWorkspaceId(workspace.workspaceId);
      setSelectedBlueprintId(null);
      setSelectedExecutionRunId(id);
      setSelectedNodeId(targetNodeId);
      setDagStudioOpen(false);
      setWorkspacePaneOpen(false);
      centerViewRef.current = 'executions';
      setCenterView('executions');
    },
  });

  const handleOpenDagStudioForGoal = (targetGoalOrRunId?: string): void => {
    setExecutionMode('dag');
    let resolvedGoalId: string | null = null;
    let uninspectedRawRun: (typeof rawWorkspaceDagRuns.runs)[number] | null = null;
    if (targetGoalOrRunId !== undefined) {
      const normalizedRunId = targetGoalOrRunId.startsWith('dag-run-')
        ? targetGoalOrRunId.slice('dag-run-'.length)
        : targetGoalOrRunId;
      const matchedDagRun = dagRunHistory.find((r) => r.dagRunId === normalizedRunId && r.workspaceId === activeWorkspaceId);
      const matchedRawRun =
        matchedDagRun === undefined && rawWorkspaceDagRuns.status === 'loaded' && rawWorkspaceDagRuns.workspaceId === activeWorkspaceId
          ? rawWorkspaceDagRuns.runs.find((r) => r.dagRunId === normalizedRunId)
          : undefined;
      if (matchedDagRun !== undefined) {
        setDagRun(matchedDagRun);
        setActiveDagRunId(`dag-run-${matchedDagRun.dagRunId}`);
      } else if (matchedRawRun !== undefined) {
        setActiveDagRunId(`dag-run-${matchedRawRun.dagRunId}`);
        uninspectedRawRun = matchedRawRun;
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
    const targetWorkspace = activeWorkspace;
    if (uninspectedRawRun !== null && targetWorkspace !== null && gatewayHealth === 'online') {
      singleDagRunInspectControllerRef.current?.abort();
      const controller = new AbortController();
      singleDagRunInspectControllerRef.current = controller;
      void inspectRawDagRunAction({
        workspace: targetWorkspace,
        runId: uninspectedRawRun.dagRunId,
        setDagRunHistory,
        activeClient: client,
        knownProfiles: settingsCtrl.profiles,
        profilesRef: settingsCtrl.profilesRef,
        refreshProfiles: settingsCtrl.refreshProfiles,
        consoleItemMetaByKeyRef,
        selectedDagMemberId,
        streamStore,
        setDagRun,
        setDiffFiles,
        setSelectedSnapshotId,
        signal: controller.signal,
      });
    } else if (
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

  const clearActiveConversationState = (): void => {
    activeThreadIdRef.current = null;
    setActiveThreadId(null);
    setSelectedNodeId(null);
    setSelectedSnapshotId(null);
    setDagStudioOpen(false);
    setWorkspacePaneOpen(false);
  };

  const handleNewChat = (): void => {
    centerViewRef.current = 'empty';
    clearActiveConversationState();
    setCenterView('empty');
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

  const listedProjectIds = useMemo(() => {
    const gatewayProjects = projectSelection.projects.status === 'ready' ? projectSelection.projects.projects : [];
    return new Set([
      ...projectViews.map((p) => p.workspaceId),
      ...gatewayProjects.flatMap((p) => [p.projectId, p.workspaceId]),
    ]);
  }, [projectViews, projectSelection.projects]);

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
  const studioLinkedDagRun = resolveLinkedDagRunForDagStudio({
    projectedWaveDag,
    activeDagRunId: effectiveActiveDagRunId,
    dagRun,
    dagRunHistory,
  });
  const [studioConvergenceNonce, setStudioConvergenceNonce] = useState(0);
  const {
    convergenceProjection: studioConvergenceProjection,
    onRequestEdgeReceipt: handleRequestStudioEdgeReceipt,
  } = useFullScreenStudioConvergence({
    client,
    linkedDagRun: studioLinkedDagRun,
    activeWorkspace,
    projectedWaveDag,
    effectiveActiveDagRunId,
    dagStudioOpen,
    centerView,
    gatewayHealth,
    refreshNonce: studioConvergenceNonce,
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
        selectedDagOrganizationId: selectedDagTeam?.organizationId ?? null,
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
    const baseOverrides = buildComposerSubmitOverrides(meta);
    const submitOverrides =
      centerViewRef.current === 'home' && selectedProjectRecord !== null
        ? { ...baseOverrides, forceNewThread: true, targetWorkspace: selectedProjectRecord }
        : baseOverrides;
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
      resetPriorPlanExecutions,
      submitChatTurn: handleSubmitChatTurn,
    });

  // Only gateway projects count as duplicates: a Forge scope without a project row is registered anew (ruling 5).
  const existingProjectSummaries: readonly ExistingProjectSummary[] = useMemo(
    () =>
      (projectSelection.projects.status === 'ready' ? projectSelection.projects.projects : []).map((p) => ({
        workspaceId: p.projectId,
        displayName: p.displayName,
        locator: p.hostPath,
      })),
    [projectSelection.projects],
  );

  const handleCreateProject = async (input: {
    readonly displayName: string;
    readonly hostPath: string;
  }): Promise<void> => {
    const created = await createConsoleProjectAction({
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
      ensureWorkspaceScopeReady,
      t,
    });
    if (created === null) return;
    applyProjectList(created.projects);
    projectSelection.selectProject(created.project.projectId);
    clearActiveConversationState();
    handleSelectRailView('home');
    openWorkspaceRecord(
      findProjectRecord(workspaces, created.project) ?? consoleProjectToWorkspaceRecord(created.project),
    );
    ownerDecisionInbox.notifyMutationSettled();
  };

  /** A desktop folder (picked or dropped) is registered under its folder name and opened. */
  const handleRegisterFolder = async (hostPath: string | null): Promise<void> => {
    if (hostPath === null || hostPath.length === 0) return;
    await handleCreateProject({ displayName: inferProjectDisplayName(hostPath), hostPath }).catch(() => {
      // The error is already shown through createProjectError.
    });
  };

  const removeWorkspace = async (expected: ConsoleProjectItem): Promise<void> => {
    const listed = await deleteConsoleProjectsAction({
      expected,
      workspaces,
      activeWorkspaceId,
      activeThreadId,
      centerView,
      threadsByWorkspace,
      draftThreads,
      discussionSessions: discussionCtrl.discussionSessions,
      client,
      hiddenWorkspaceIdsRef,
      setLocalDrafts,
      setWorkspaces,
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
      t,
    }).catch((error: unknown) => {
      // Reconcile the project list before another removal is offered. Never replay a delete.
      reloadProjects();
      throw error;
    });
    applyProjectList(listed);
    ownerDecisionInbox.notifyMutationSettled();
    goToWorkspaces();
  };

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

  const handleLaunchOrganizationTeamDag = async (request: TeamLaunchDagRequest): Promise<void> => {
    const record = selectedProjectRecord;
    const target = record?.isLocalDraft === true ? await ensureWorkspaceScopeReady(record) : record;
    if (target === null || target.isLocalDraft) throw new Error(t('organization.launch.projectMissing'));
    setSelectedDagTeamId(request.teamId);
    setExecutionMode('dag');
    await handleSubmitChatTurn(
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

  const handleOpenScheduledView = (): void => {
    handleSelectRailView('scheduled');
    setScheduledViewNonce((prev) => prev + 1);
  };

  const handleOpenScheduledViewForTeam = (target: ScheduleTeamTarget): void => {
    handleOpenScheduledView();
    setPendingScheduleTarget(target);
  };

  const commitSchedulesAndInbox = (next: Parameters<typeof settingsCtrl.setSchedules>[0]): void => {
    settingsCtrl.setSchedules(next);
    ownerDecisionInbox.notifyMutationSettled();
  };

  const handleDecideScheduleApproval = async (
    scheduleId: string,
    decision: ScheduleApprovalDecision,
  ): Promise<void> => {
    commitSchedulesAndInbox((await client.decideScheduleApproval(scheduleId, decision)).schedules);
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

  /** Opens a workspace without touching the project selection (two projects may share one workspace). */
  const openWorkspaceRecord = (record: WorkspaceRecord): void => {
    projectRun.cancel();
    singleDagRunInspectControllerRef.current?.abort();
    workspaceDetailControllerRef.current?.abort();
    setActiveWorkspaceId(record.workspaceId);
    if (gatewayHealth === 'online') {
      void settingsCtrl.refreshSkills(record.workspaceId);
      void loadWorkspaceDetail(record, settingsCtrl.profiles);
    }
  };

  /** New chats start in the selected project, even after a thread outside it was opened. */
  const handleNewProjectChat = (): void => {
    const record = selectedProjectRecord;
    if (record !== null && record.workspaceId !== activeWorkspaceId) openWorkspaceRecord(record);
    handleNewChat();
  };

  /** 1-click return to Start Screen (`ProjectGateView`) without disconnecting active background streams. */
  const openWorkspaceGate = (): void => {
    setCreateProjectError(null);
    setDagStudioOpen(false);
    setWorkspacePaneOpen(false);
    centerViewRef.current = 'workspaces';
    setCenterView('workspaces');
  };

  /** Full teardown used when the active workspace is removed. */
  const goToWorkspaces = (): void => {
    projectSelection.leaveProject();
    projectRun.cancel();
    singleDagRunInspectControllerRef.current?.abort();
    workspaceDetailControllerRef.current?.abort();
    workspaceRefresher.cancel();
    setCreateProjectError(null);
    setActiveWorkspaceId(null);
    setDagRun(null);
    setDagRunHistory([]);
    setRawWorkspaceDagRuns({ status: 'idle', workspaceId: null, runs: [], error: null });
    setDagState({ kind: 'none' });
    setDagHistory([]);
    setActiveDagRunId(null);
    setDagProgress(null);
    setDiffFiles([]);
    setSelectedBlueprintId(null);
    setExtraBlueprintDrafts([]);
    clearActiveConversationState();
    discussionCtrl.clearSelectedDiscussionId();
    handleSelectRailView('workspaces');
    setViewHistory(['workspaces']);
    setViewHistoryIndex(0);
  };

  const handleSelectProject = (projectId: string): void => {
    const project =
      projectSelection.projects.status === 'ready'
        ? projectSelection.projects.projects.find((p) => p.projectId === projectId)
        : undefined;
    if (project === undefined) return;
    const alreadyOpenSameWorkspace =
      selectedProjectId === projectId && activeWorkspaceId === project.workspaceId;
    projectSelection.selectProject(projectId);
    if (alreadyOpenSameWorkspace) {
      handleSelectRailView('home');
      return;
    }
    discussionCtrl.clearSelectedDiscussionId();
    setSelectedBlueprintId(null);
    clearActiveConversationState();
    handleSelectRailView('home');
    const record = findProjectRecord(workspaces, project) ?? consoleProjectToWorkspaceRecord(project);
    openWorkspaceRecord(record);
  };

  useEffect(() => {
    openGovernanceProjectRef.current = (projectId: string): void => {
      const project =
        projectSelection.projects.status === 'ready'
          ? projectSelection.projects.projects.find((p) => p.projectId === projectId)
          : undefined;
      if (project === undefined) return;
      // A selected project sharing the decision's workspace already shows that organization: keep it.
      if (selectedProject?.workspaceId.toLowerCase() !== project.workspaceId.toLowerCase()) {
        projectSelection.selectProject(projectId);
        discussionCtrl.clearSelectedDiscussionId();
        const record = findProjectRecord(workspaces, project) ?? consoleProjectToWorkspaceRecord(project);
        openWorkspaceRecord(record);
      }
      handleSelectRailView('organization');
    };
  });

  const selectedProjectView =
    selectedProject === null
      ? null
      : (projectViews.find(
          (view) => view.workspaceId === selectedProject.workspaceId || view.workspaceId === selectedProject.projectId,
        ) ?? null);
  // 프로젝트 밖 대화 (O12): workspace null or matching no listed project, so nothing becomes unreachable.
  const outsideThreads = useMemo(() => {
    const listedProjects = projectSelection.projects.status === 'ready' ? projectSelection.projects.projects : [];
    const projectIds = new Set<string>(listedProjects.flatMap((p) => [p.projectId, p.workspaceId]));
    return [
      ...recentThreads,
      ...projectViews.filter((view) => !projectIds.has(view.workspaceId)).flatMap((view) => view.threads),
    ];
  }, [projectSelection.projects, projectViews, recentThreads]);
  const projectSchedules = useMemo(
    () =>
      selectedProject === null
        ? []
        : settingsCtrl.schedules.filter(
            (job) => job.workspaceId === selectedProject.workspaceId || job.workspaceId === selectedProject.projectId,
          ),
    [selectedProject, settingsCtrl.schedules],
  );
  const outsideSchedules = useMemo(() => {
    const listedProjects = projectSelection.projects.status === 'ready' ? projectSelection.projects.projects : [];
    const projectIds = new Set<string>(listedProjects.flatMap((p) => [p.projectId, p.workspaceId]));
    return settingsCtrl.schedules.filter((job) => job.workspaceId === null || !projectIds.has(job.workspaceId));
  }, [projectSelection.projects, settingsCtrl.schedules]);
  const projectGateActive = resolveProjectGateActive({
    selectedProjectPresent: selectedProject !== null,
    dagStudioOpen,
    centerView,
    hasActiveThread: resolvedActiveThread !== null,
    hasActiveDiscussion: activeThreadId !== null,
  });
  const unifiedHomeActive =
    centerView === 'home' && !projectGateActive && !dagStudioOpen && selectedProject !== null;
  const situationBoard = useProjectSituationBoard({
    client,
    projectId: selectedProjectId,
    workspaceId: selectedProject?.workspaceId ?? null,
    active: unifiedHomeActive,
    gatewayHealth,
    realtimeLastEvent: realtimeState.lastEvent,
    skipInitialFetch: props.skipInitialFetch,
  });
  const navContext = deriveActiveProjectNavigationContext({
    projectsState: projectSelection.projects,
    selectedProject,
    selectedProjectView,
    activeWorkspaceId,
    rawWorkspaceDagRuns,
  });
  const dagDirectory = useOrganizationDagDirectory({
    client,
    activeLedger: nativeOrganizations.ledger,
    runs: navContext.activeRuns,
    gatewayHealth,
    skipInitialFetch: props.skipInitialFetch,
  });
  const notificationsTriage = useNotificationsTriageState({
    projects: navContext.listedProjects,
    activeWorkspaceId: navContext.effectiveWorkspaceId,
    activeProjectId: selectedProjectId,
    activeWorkspaceName: navContext.activeProjectName,
  });
  const handleStartNewDiscussion = (): void => {
    discussionCtrl.clearSelectedDiscussionId();
    activeThreadIdRef.current = null;
    setActiveThreadId(null);
    discussionCtrl.setDiscussionSessionNonce((prev) => prev + 1);
    handleSelectRailView('discussion');
  };
  const handleStartNewDagComposer = (): void => {
    setExecutionMode('dag');
    handleNewProjectChat();
  };
  const workspaceBlueprintDrafts = useMemo(
    () =>
      mergeBlueprintDrafts(
        extractBlueprintDraftsFromDiscussions({
          sessions: discussionCtrl.discussionSessions,
          workspaceId: selectedProject?.workspaceId ?? null,
          projectId: selectedProjectId,
        }),
        selectScopedExtraBlueprintDrafts(
          extraBlueprintDrafts,
          selectedProject?.workspaceId ?? null,
          selectedProjectId,
        ),
      ),
    [
      discussionCtrl.discussionSessions,
      extraBlueprintDrafts,
      selectedProject?.workspaceId,
      selectedProjectId,
    ],
  );
  const handleOpenDiscussionBlueprintInStudio = (draft: DagBlueprintDraftItem): void => {
    setExtraBlueprintDrafts((prev) =>
      upsertScopedExtraBlueprintDraft(prev, {
        workspaceId: selectedProject?.workspaceId ?? null,
        projectId: selectedProjectId,
        draft,
      }),
    );
    setSelectedBlueprintId(draft.id);
    handleSelectRailView('executions');
  };
  const handleEvaluateDagPreflightCoverage = (
    request: AutopilotPreflightCoverageRequest,
    signal?: AbortSignal,
  ) => client.evaluateAutopilotPreflightCoverage(request, signal);
  const handleJumpFromStudioToDecisionInbox = (): void => {
    setDagStudioOpen(false);
    handleSelectRailView('inbox');
    void ownerDecisionInbox.refresh('replace');
  };
  const handleLaunchBlueprintDraft = (draft: (typeof workspaceBlueprintDrafts)[number]): void => {
    pendingBlueprintPromptRef.current = draft.promptText;
    const blueprintSlots = mapBlueprintRosterToComposerSlots(draft);
    if (blueprintSlots.length > 0) {
      setDagAgentSlots(blueprintSlots);
      setDagAgentCount(blueprintSlots.length);
    }
    setSelectedBlueprintId(null);
    setExecutionMode('dag');
    handleNewProjectChat();
  };
  useEffect(() => {
    const seeded = pendingBlueprintPromptRef.current;
    if (seeded !== null && (centerView === 'empty' || centerView === 'thread')) {
      pendingBlueprintPromptRef.current = null;
      composerBridgeRef.current?.setText(seeded);
    }
  }, [centerView]);
  const handleStartNewSchedule = (): void => {
    handleOpenScheduledView();
    setScheduleCreateNonce((prev) => prev + 1);
  };
  const handleOpenNotificationSource = (item: (typeof notificationsTriage.items)[number]): void => {
    notificationsTriage.selectItem(item);
    dispatchNotificationDeepLink(item, {
      projects: navContext.listedProjects,
      selectedProjectId,
      fallbackWorkspaceId: navContext.effectiveWorkspaceId,
      onSelectProject: handleSelectProject,
      onOpenDagRun: projectRun.open,
      onOpenDiscussionOrSession: handleSelectDiscussionSessionByIdStable,
      onOpenSchedule: (scheduleId) => {
        handleOpenScheduledView();
        setScheduleFocusId(scheduleId);
      },
      onOpenInbox: () => { handleSelectRailView('inbox'); },
      onOpenHome: () => { handleSelectRailView('home'); },
    });
  };
  const handleSituationDrillDown = (drillDown: Parameters<typeof dispatchSituationBoardDrillDown>[0]): void => {
    if (selectedProject === null) return;
    dispatchSituationBoardDrillDown(drillDown, {
      projectId: selectedProject.projectId,
      onOpenDagRun: projectRun.open,
      onOpenDecisionInbox: (organizationId, decisionId) => {
        handleSelectRailView('inbox');
        setInboxFocus({ organizationId, decisionId, nonce: ++boardFocusNonceRef.current });
        void ownerDecisionInbox.refresh('replace');
      },
      onOpenGovernance: ownerDecisionInbox.openGovernanceFocus,
      onOpenMission: (target) => {
        const nonce = ++boardFocusNonceRef.current;
        setMissionFocus({
          organizationId: target.organizationId,
          teamId: target.teamId,
          missionId: target.missionId,
          nonce,
        });
        handleSelectRailView('organization');
      },
      onOpenDiscussion: (sessionId) => { handleSelectDiscussionSessionByIdStable(sessionId); },
      onOpenSchedule: (scheduleId) => {
        handleOpenScheduledView();
        setScheduleFocusId(scheduleId);
      },
    });
  };

  const stableHandlersRef = useRef({
    onNavigateBack: handleNavigateBack,
    onNavigateForward: handleNavigateForward,
    onNewChat: handleNewProjectChat,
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
    onSelectProject: handleSelectProject,
    onRefreshDiscussionAvailability: (): void => {
      quotaUsage.refresh(true);
      void settingsCtrl.refreshCliSettings();
    },
    onOpenHealthPanel: (): void => {
      discussionCtrl.openGlobalSettingsSection('system');
      setCenterView('settings');
      setWorkspacePaneOpen(false);
      void bootstrapGateway();
    },
  });

  useEffect(() => {
    stableHandlersRef.current = {
      onNavigateBack: handleNavigateBack,
      onNavigateForward: handleNavigateForward,
      onNewChat: handleNewProjectChat,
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
      onSelectProject: handleSelectProject,
      onRefreshDiscussionAvailability: (): void => {
        quotaUsage.refresh(true);
        void settingsCtrl.refreshCliSettings();
      },
      onOpenHealthPanel: (): void => {
        discussionCtrl.openGlobalSettingsSection('system');
        setCenterView('settings');
        setWorkspacePaneOpen(false);
        void bootstrapGateway();
      },
    };
  });

  const handleToggleSidebar = useCallback((): void => {
    setSidebarOpen((prev) => !prev);
  }, [setSidebarOpen]);
  const sidebarChrome = resolveSidebarChrome(centerView, sidebarOpen, handleToggleSidebar);
  const handleToggleCommandPalette = useCallback((): void => {
    setCommandPaletteOpen((prev) => !prev);
  }, []);
  useGlobalNavigationShortcuts({
    activeView: centerView,
    hasSelectedProject: selectedProject !== null,
    onToggleCommandPalette: handleToggleCommandPalette,
    onToggleSidebar: handleToggleSidebar,
    onNavigate: handleSelectRailEntry,
  });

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
  const handleNavigateBackStable = useCallback((): void => {
    stableHandlersRef.current.onNavigateBack();
  }, []);
  const handleNavigateForwardStable = useCallback((): void => {
    stableHandlersRef.current.onNavigateForward();
  }, []);
  const handleNewChatStable = useCallback((): void => {
    stableHandlersRef.current.onNewChat();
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
    (projectId: string): void => {
      setCreateProjectError(null);
      stableHandlersRef.current.onSelectProject(projectId);
    },
    [setCreateProjectError],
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

  const dialogs = (
    <>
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
      {removeTarget !== null ? (
        <WorkspaceRemoval project={removeTarget} onDelete={removeWorkspace} onClose={() => { setRemoveTarget(null); }} />
      ) : null}
    </>
  );
  const commandPalette = (
    <CommandPalette
      open={commandPaletteOpen}
      activeProjectName={navContext.activeProjectName}
      projects={navContext.listedProjects}
      threads={navContext.activeThreads}
      runs={navContext.activeRuns}
      schedules={projectSchedules}
      notifications={notificationsTriage.items}
      onClose={() => { setCommandPaletteOpen(false); }}
      onNavigate={handleSelectRailEntry}
      onSelectProject={handleSelectProject}
      onSelectThread={handleSelectThreadStable}
      onSelectRun={(runId, wsId) => { projectRun.open(runId, wsId); }}
      onSelectSchedule={(scheduleId) => {
        handleOpenScheduledView();
        setScheduleFocusId(scheduleId);
      }}
      onSelectNotification={(item) => {
        notificationsTriage.selectItem(item);
        handleSelectRailView('notifications');
      }}
    />
  );
  const picker = (
    <ProjectGateView
      projects={projectSelection.projects}
      recentId={projectSelection.recentId}
      vanished={projectSelection.vanished}
      readFailed={projectSelection.readFailed}
      busy={createProjectBusy || isRetryingGateway}
      error={createProjectError}
      inboxBadge={ownerDecisionInbox.badgeState}
      notificationUnreadCount={notificationsTriage.unreadCount}
      gatewayHealth={gatewayHealth}
      gatewayUrl={resolvedGatewayUrl}
      onBrowseOffline={handleOpenCreateProject}
      onOpen={handleSelectProject}
      onSettings={() => { handleSelectRailView('settings'); }}
      onInbox={() => { handleSelectRailView('inbox'); }}
      onNotifications={() => { handleSelectRailView('notifications'); }}
      onDelete={setRemoveTarget}
      onPickWorkspace={() => {
        setCreateProjectError(null);
        if (desktopBridge === undefined) handleOpenCreateProject();
        else void desktopBridge.pickDirectory().then(handleRegisterFolder, () => {
          setCreateProjectError(t('projects.create.pickerFailed'));
        });
      }}
      onDropFolder={desktopBridge?.pathForDroppedFile === undefined ? null : (file) => {
        const path = desktopBridge.pathForDroppedFile?.(file);
        if (path) void handleRegisterFolder(path);
        else setCreateProjectError(t('projects.create.pickerFailed'));
      }}
      onRetry={() => { void bootstrapGateway(); }}
    />
  );
  const isWorkspaceStartScreen = centerView === 'workspaces';
  return (
    <div className="h-screen w-screen overflow-hidden flex bg-[var(--background)] text-[var(--foreground)]">
      {isWorkspaceStartScreen ? (
        picker
      ) : (
        <>
          <LeftIconRail
            activeView={centerView}
            projectName={navContext.activeProjectName}
            sidebarOpen={sidebarChrome.sidebarOpen}
            gatewayHealth={gatewayHealth}
            gatewayUrl={resolvedGatewayUrl}
            quotaUsage={quotaUsage}
            inboxBadge={ownerDecisionInbox.badgeState}
            notificationUnreadCount={notificationsTriage.unreadCount}
            onToggleSidebar={sidebarChrome.onToggleSidebar}
            onSelectView={handleSelectRailEntry}
            onOpenHealthPanel={handleOpenHealthPanel}
          />

          <ProjectSidebar
            open={sidebarChrome.sidebarOpen}
            sidebarMode={sidebarChrome.effectiveSidebarMode}
            switcher={
              <ProjectSwitcher
                projects={projectSelection.projects}
                selectedProjectId={selectedProjectId}
                vanished={projectSelection.vanished}
                readFailed={projectSelection.readFailed}
                inboxState={ownerDecisionInbox.switcherState}
                onSelectProject={handleSelectProject}
                onOpenStartScreen={openWorkspaceGate}
              />
            }
            projects={selectedProjectView === null ? [] : [selectedProjectView]}
            activeThreadId={activeThreadId}
            recentThreads={outsideThreads}
            workspaceRuns={navContext.activeRuns}
            selectedRunId={selectedExecutionRunId}
            dagDirectory={dagDirectory}
            blueprintDrafts={workspaceBlueprintDrafts}
            selectedBlueprintId={selectedBlueprintId}
            workspaceSchedules={projectSchedules}
            selectedScheduleId={scheduleFocusId}
            notificationsPanel={notificationsTriage.panelProps}
            gatewayHealth={gatewayHealth}
            gatewayUrl={resolvedGatewayUrl}
            canNavigateBack={viewHistoryIndex > 0}
            canNavigateForward={viewHistoryIndex < viewHistory.length - 1}
            onNavigateBack={handleNavigateBackStable}
            onNavigateForward={handleNavigateForwardStable}
            onNewChat={handleNewChatStable}
            onNewDiscussion={handleStartNewDiscussion}
            onNewDagRun={handleStartNewDagComposer}
            onNewSchedule={handleStartNewSchedule}
            onSelectThread={handleSelectThreadStable}
            onSelectRun={(run) => {
              setSelectedBlueprintId(null);
              setSelectedExecutionRunId(run.dagRunId);
            }}
            onSelectBlueprint={(draft) => {
              setSelectedBlueprintId(draft.id);
              handleSelectRailView('executions');
            }}
            onSelectSchedule={(scheduleId) => { setScheduleFocusId(scheduleId); }}
            onToggleFavoriteThread={handleToggleFavoriteThreadStable}
            onRenameThread={handleRenameThreadStable}
            onDeleteThread={handleDeleteThreadStable}
          />
        </>
      )}

      <main className={isWorkspaceStartScreen ? 'hidden' : 'flex-1 min-w-0 flex flex-col justify-between bg-[var(--background)]'}>
        <div className="flex-1 flex flex-col min-h-0">
          {!isWorkspaceStartScreen ? (
            <>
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
                onOpenCommandPalette={handleToggleCommandPalette}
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
            </>
          ) : null}

          {centerView === 'skills' ? (
            <SkillsDirectoryView
              skills={settingsCtrl.skills}
              equippedSkillIds={equippedSkillIds}
              skillPackages={
                settingsCtrl.skillPackagesMeta !== null ? settingsCtrl.skillPackages : undefined
              }
              skillPackagesMeta={settingsCtrl.skillPackagesMeta}
              activeProjectName={navContext.activeProjectName}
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
              onOpenProjectMcp={() => {
                handleSelectRailEntry('project_settings');
              }}
              onOpenGlobalMcp={() => {
                discussionCtrl.openGlobalSettingsSection('mcp');
                handleSelectRailView('settings');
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
              availableSkills={mergedComposerSkills}
              teamPresets={teamPresetsCtrl.viewBindings}
              activeWorkspaceId={navContext.effectiveWorkspaceId}
              activeOrganizationName={resolveLedgerOrganizationName(nativeOrganizations.ledger)}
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
                void teamPresetsCtrl.refresh();
              }}
              onOrganizationApplied={() => {
                void settingsCtrl.refreshProfiles();
                void teamPresetsCtrl.refresh();
                void nativeOrganizations.refresh();
              }}
              onCreateProfile={settingsCtrl.handleCreateProfile}
              onUpdateProfile={settingsCtrl.handleUpdateProfile}
              onRetireProfile={settingsCtrl.handleRetireProfile}
              onRetireProfiles={settingsCtrl.handleRetireProfiles}
              onRecoverBrokerOwner={settingsCtrl.handleRecoverBrokerOwner}
            />
          ) : null}

          {projectGateActive ? picker : null}

          {projectRun.notice !== null ? (
            <div className="flex items-center justify-between gap-2 bg-[var(--secondary)] px-5 py-2 text-xs" role="status">
              <span>{t(`executions.${projectRun.notice}`)}</span>
              <button type="button" className="font-medium underline" onClick={projectRun.cancel}>
                {t(projectRun.notice === 'opening' ? 'common.cancel' : 'common.done')}
              </button>
            </div>
          ) : null}
          {centerView === 'executions' && selectedProject !== null ? (
            <ProjectRunsView
              client={client}
              project={selectedProject}
              online={gatewayHealth === 'online'}
              selectedRunId={selectedExecutionRunId}
              selectedNodeId={selectedNodeId}
              hideRunList={sidebarChrome.hideExecutionRunList}
              dagDirectory={dagDirectory}
              dagRunHistory={dagRunHistory}
              blueprintDrafts={workspaceBlueprintDrafts}
              selectedBlueprintId={selectedBlueprintId}
              agentSlots={dagAgentSlots}
              approvalMode={approvalMode}
              onSelectRun={(run) => {
                setSelectedBlueprintId(null);
                setSelectedExecutionRunId(run.dagRunId);
              }}
              onTerminalRunObserved={handleTerminalRunObserved}
              onLaunchBlueprint={handleLaunchBlueprintDraft}
              onOpenDecisionInbox={handleJumpFromStudioToDecisionInbox}
              onResumeRun={async (workspaceId, dagRunId, signal) => {
                const listedProjects =
                  projectSelection.projects.status === 'ready' ? projectSelection.projects.projects : [];
                await resumeEscalatedDagRun({ client, projects: listedProjects, workspaceId, dagRunId, signal });
                refreshEscalationState({
                  refreshConsoleHub: settingsCtrl.refreshConsoleHub,
                  notifyInboxSettled: ownerDecisionInbox.notifyMutationSettled,
                  refreshActiveWorkspace:
                    activeWorkspace !== null
                      ? () => loadWorkspaceDetail(activeWorkspace, settingsCtrl.profilesRef.current)
                      : undefined,
                });
              }}
              onAbortRun={async (workspaceId, dagRunId, signal) => {
                await abortEscalatedDagRun({ client, workspaceId, dagRunId, signal });
                refreshEscalationState({
                  refreshConsoleHub: settingsCtrl.refreshConsoleHub,
                  notifyInboxSettled: ownerDecisionInbox.notifyMutationSettled,
                  refreshActiveWorkspace:
                    activeWorkspace !== null
                      ? () => loadWorkspaceDetail(activeWorkspace, settingsCtrl.profilesRef.current)
                      : undefined,
                });
              }}
              onOpen={projectRun.open}
            />
          ) : null}
          {unifiedHomeActive ? (
            <ProjectHomeView
              project={selectedProject}
              client={client}
              gatewayHealth={gatewayHealth}
              realtimeStatus={realtimeState.status}
              skipInitialFetch={props.skipInitialFetch}
              inbox={ownerDecisionInbox}
              organizations={nativeOrganizations}
              profiles={settingsCtrl.profiles}
              rawRuns={
                rawWorkspaceDagRuns.workspaceId === selectedProject.workspaceId
                  ? rawWorkspaceDagRuns
                  : { status: 'loading', workspaceId: selectedProject.workspaceId, runs: [], error: null }
              }
              inspectedHistory={dagRunHistory}
              projectSchedules={projectSchedules}
              schedulesStatus={settingsCtrl.schedulesStatus}
              activeDiscussions={navContext.activeDiscussions}
              recentNotifications={notificationsTriage.items}
              unreadNotificationCount={notificationsTriage.unreadCount}
              situationBoard={situationBoard}
              onSituationDrillDown={handleSituationDrillDown}
              onRefreshRuns={() => {
                if (selectedProjectRecord !== null) {
                  void loadWorkspaceDetail(selectedProjectRecord, settingsCtrl.profiles);
                }
              }}
              onRefreshSchedules={() => {
                void settingsCtrl.refreshSchedules();
              }}
              onOpenDagRun={projectRun.open}
              onOpenScheduled={handleOpenScheduledView}
              onOpenOrganization={() => {
                handleSelectRailView('organization');
              }}
              onOpenProjectSettings={() => {
                handleSelectRailEntry('project_settings');
              }}
              onOpenStartScreen={openWorkspaceGate}
              onOpenInbox={() => { handleSelectRailView('inbox'); }}
              onOpenNotifications={() => { handleSelectRailView('notifications'); }}
              onSelectNotification={(item) => {
                notificationsTriage.selectItem(item);
                handleSelectRailView('notifications');
              }}
              onOpenExecutions={() => { handleSelectRailView('executions'); }}
              onOpenDiscussions={() => { handleSelectRailView('discussion'); }}
              onSelectDiscussion={handleSelectThreadStable}
              onQuickCreateChat={handleNewChatStable}
              onQuickCreateDiscussion={handleStartNewDiscussion}
              onQuickCreateDag={handleStartNewDagComposer}
              onQuickCreateSchedule={handleStartNewSchedule}
            />
          ) : null}

          {centerView === 'notifications' && !dagStudioOpen ? (
            <NotificationsTriageView
              items={notificationsTriage.filteredItems}
              selectedItem={notificationsTriage.selectedItem}
              openDecisionCount={resolveDecisionBadgeCount(ownerDecisionInbox.badgeState)}
              redisConnected={notificationsTriage.redisConnected}
              pubsubChannel={notificationsTriage.pubsubChannel}
              workspaceNameById={notificationsTriage.workspaceNameById}
              keyboardDisabled={commandPaletteOpen}
              onSelectItem={notificationsTriage.selectItem}
              onToggleRead={notificationsTriage.toggleRead}
              onArchiveItem={notificationsTriage.archiveItem}
              onUnarchiveItem={notificationsTriage.unarchiveItem}
              onDeleteItem={notificationsTriage.deleteItem}
              onOpenSource={handleOpenNotificationSource}
              onOpenDecisionInbox={() => { handleSelectRailView('inbox'); }}
            />
          ) : null}

          {centerView === 'inbox' && !dagStudioOpen ? (
            <DecisionInboxView
              client={client}
              focusTarget={inboxFocus}
              onFocusConsumed={() => setInboxFocus(null)}
              inbox={ownerDecisionInbox}
              gatewayHealth={gatewayHealth}
              governance={nativeOrganizations.governance}
              profiles={settingsCtrl.profiles}
              unreadNotificationCount={notificationsTriage.unreadCount}
              onOpenNotifications={() => { handleSelectRailView('notifications'); }}
              canResumeProject={(workspaceId, projectId) => {
                const listedProjects =
                  projectSelection.projects.status === 'ready' ? projectSelection.projects.projects : [];
                return canResumeEscalatedProject(listedProjects, workspaceId, projectId);
              }}
              onOpenDagRun={projectRun.open}
              onResumeDagRun={async (workspaceId, dagRunId, projectId, signal) => {
                const listedProjects =
                  projectSelection.projects.status === 'ready' ? projectSelection.projects.projects : [];
                await resumeEscalatedDagRun({
                  client,
                  projects: listedProjects,
                  workspaceId,
                  dagRunId,
                  projectId,
                  signal,
                });
                refreshEscalationState({
                  refreshConsoleHub: settingsCtrl.refreshConsoleHub,
                  notifyInboxSettled: ownerDecisionInbox.notifyMutationSettled,
                  refreshActiveWorkspace:
                    activeWorkspace !== null
                      ? () => loadWorkspaceDetail(activeWorkspace, settingsCtrl.profilesRef.current)
                      : undefined,
                });
              }}
              onAbortDagRun={async (workspaceId, dagRunId, signal) => {
                await abortEscalatedDagRun({ client, workspaceId, dagRunId, signal });
                refreshEscalationState({
                  refreshConsoleHub: settingsCtrl.refreshConsoleHub,
                  notifyInboxSettled: ownerDecisionInbox.notifyMutationSettled,
                  refreshActiveWorkspace:
                    activeWorkspace !== null
                      ? () => loadWorkspaceDetail(activeWorkspace, settingsCtrl.profilesRef.current)
                      : undefined,
                });
              }}
              onResolveScheduleOccurrence={async (occurrenceId, resolution) => {
                settingsCtrl.setSchedules(
                  (await client.resolveScheduleOccurrence(occurrenceId, resolution, null)).schedules,
                );
                refreshEscalationState({
                  refreshConsoleHub: settingsCtrl.refreshConsoleHub,
                  notifyInboxSettled: ownerDecisionInbox.notifyMutationSettled,
                  refreshActiveWorkspace:
                    activeWorkspace !== null
                      ? () => loadWorkspaceDetail(activeWorkspace, settingsCtrl.profilesRef.current)
                      : undefined,
                });
              }}
              onOpenScheduled={() => { handleSelectRailView('scheduled'); }}
            />
          ) : null}

          {centerView === 'organization' && !projectGateActive ? (
            <OrganizationModeView
              organizations={nativeOrganizations}
              profiles={settingsCtrl.profiles}
              availableSkills={mergedComposerSkills}
              teamPresets={teamPresetsCtrl.presets}
              onDeployTeamPreset={teamPresetsCtrl.deployToActiveOrg}
              onSaveTeamAsPreset={teamPresetsCtrl.saveOrganizationTeam}
              onLaunchTeamDag={handleLaunchOrganizationTeamDag}
              schedules={projectSchedules}
              onScheduleTeam={handleOpenScheduledViewForTeam}
              governanceFocus={ownerDecisionInbox.governanceFocus}
              onGovernanceFocusConsumed={ownerDecisionInbox.consumeGovernanceFocus}
              missionFocus={missionFocus}
              onMissionFocusConsumed={consumeMissionFocus}
              client={client}
              workspaceId={navContext.effectiveWorkspaceId}
              workspaceHostPath={resolveWorkspaceHostPath(selectedProjectRecord)}
              approvalMode={approvalMode}
              online={gatewayHealth === 'online'}
              gatewayUrl={resolvedGatewayUrl}
              realtimeTick={rightPaneFooterMeta.sseSequence}
              onOpenExecutionRun={(dagRunId, nodeId) => {
                projectRun.open(dagRunId, undefined, { targetNodeId: nodeId });
              }}
              onControlStateChanged={() => {
                void settingsCtrl.refreshConsoleHub();
              }}
            />
          ) : null}

          <DiscussionRoom
            active={centerView === 'discussion' && !projectGateActive}
            activeWorkspaceId={activeWorkspace?.workspaceId ?? null}
            activeWorkspaceName={activeWorkspace?.displayName ?? null}
            activeWorkspacePath={resolveWorkspaceHostPath(activeWorkspace)}
            activeWorkspaceScope={scheduledWorkspaceScope(activeWorkspace)}
            scheduleDefaultSelection={composerSelection}
            onCreateSchedule={async (req: CreateScheduleRequest) => {
              const nextSchedules = (await client.createSchedule(req)).schedules;
              settingsCtrl.setSchedules(nextSchedules);
              ownerDecisionInbox.notifyMutationSettled();
              return nextSchedules;
            }}
            onOpenScheduledView={handleOpenScheduledView}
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
            onOpenBlueprintInStudio={handleOpenDiscussionBlueprintInStudio}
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

          {centerView === 'scheduled' && !projectGateActive ? (
            <ScheduledView
              key={`scheduled:${String(scheduledViewNonce)}`}
              gatewayOnline={gatewayHealth === 'online'}
              activeWorkspaceId={selectedProject?.workspaceId ?? null}
              activeWorkspaceName={selectedProjectRecord?.displayName ?? ''}
              activeWorkspacePath={resolveWorkspaceHostPath(selectedProjectRecord)}
              activeWorkspaceScope={scheduledWorkspaceScope(selectedProjectRecord)}
              schedules={projectSchedules}
              outsideSchedules={outsideSchedules}
              skillPackages={settingsCtrl.skillPackages}
              organizationSource={nativeOrganizations}
              profiles={settingsCtrl.profiles}
              initialCreateTarget={pendingScheduleTarget}
              openCreateNonce={scheduleCreateNonce}
              focusScheduleId={scheduleFocusId}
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
                commitSchedulesAndInbox((await client.createSchedule(req)).schedules);
              }}
              onUpdateSchedule={async (scheduleId: string, req: UpdateScheduleRequest) => {
                commitSchedulesAndInbox(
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
                refreshEscalationState({
                  refreshConsoleHub: settingsCtrl.refreshConsoleHub,
                  notifyInboxSettled: ownerDecisionInbox.notifyMutationSettled,
                  refreshActiveWorkspace:
                    activeWorkspace !== null
                      ? () => loadWorkspaceDetail(activeWorkspace, settingsCtrl.profilesRef.current)
                      : undefined,
                });
              }}
              onToggleSchedule={async (scheduleId: string, enabled: boolean) => {
                commitSchedulesAndInbox((await client.toggleSchedule(scheduleId, enabled)).schedules);
              }}
              onRunScheduleNow={async (scheduleId: string, requestId: string) => {
                settingsCtrl.setSchedules(
                  (await client.runScheduleNow(scheduleId, requestId)).schedules,
                );
              }}
              onDeleteSchedule={async (scheduleId: string) => {
                commitSchedulesAndInbox((await client.deleteSchedule(scheduleId)).schedules);
              }}
              onOpenOccurrence={(job, occurrence) =>
                openScheduledOccurrence(job, occurrence, {
                  client,
                  onOpenDagRun: projectRun.open,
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

          <ProjectSettingsRouteSlot
            active={centerView === 'project_settings'}
            project={selectedProject}
            projects={navContext.listedProjects}
            client={client}
            gatewayHealth={gatewayHealth}
            skills={settingsCtrl.skills}
            equippedSkillIds={equippedSkillIds}
            skillPackages={settingsCtrl.skillPackages}
            onToggleEquipSkill={handleToggleEquipSkill}
            onApplySkillPackage={(pkg: SkillPackageItem) => {
              setEquippedSkillIds((prev) => Array.from(new Set([...prev, ...pkg.skillIds])));
            }}
            onRefreshSkills={() => {
              void settingsCtrl.refreshSkills(activeWorkspaceId);
              void settingsCtrl.refreshConsoleHub();
            }}
            onOpenSkillsDirectory={() => {
              handleSelectRailView('skills');
            }}
            onOpenGlobalSettings={(targetSection?: SettingsSectionId) => {
              discussionCtrl.openGlobalSettingsSection(targetSection ?? 'appearance');
              handleSelectRailView('settings');
            }}
          />

          {centerView === 'settings' ? (
            <SettingsView
              client={client}
              projects={navContext.listedProjects}
              activeWorkspaceId={navContext.effectiveWorkspaceId}
              activeProjectName={navContext.activeProjectName}
              onOpenProjectSettings={() => {
                handleSelectRailEntry('project_settings');
              }}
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
              linkedDagRun={studioLinkedDagRun}
              convergenceProjection={studioConvergenceProjection}
              onRequestEdgeReceipt={handleRequestStudioEdgeReceipt}
              onRefreshDagProgress={() => {
                setStudioConvergenceNonce((n) => n + 1);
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
              onOpenDecisionInbox={handleJumpFromStudioToDecisionInbox}
              online={gatewayHealth === 'online'}
              onResumeDagRun={async (workspaceId, dagRunId, signal) => {
                const listedProjects =
                  projectSelection.projects.status === 'ready' ? projectSelection.projects.projects : [];
                await resumeEscalatedDagRun({ client, projects: listedProjects, workspaceId, dagRunId, signal });
                refreshEscalationState({
                  refreshConsoleHub: settingsCtrl.refreshConsoleHub,
                  notifyInboxSettled: ownerDecisionInbox.notifyMutationSettled,
                  refreshActiveWorkspace:
                    activeWorkspace !== null
                      ? () => loadWorkspaceDetail(activeWorkspace, settingsCtrl.profilesRef.current)
                      : undefined,
                });
              }}
              onAbortDagRun={async (workspaceId, dagRunId, signal) => {
                await abortEscalatedDagRun({ client, workspaceId, dagRunId, signal });
                refreshEscalationState({
                  refreshConsoleHub: settingsCtrl.refreshConsoleHub,
                  notifyInboxSettled: ownerDecisionInbox.notifyMutationSettled,
                  refreshActiveWorkspace:
                    activeWorkspace !== null
                      ? () => loadWorkspaceDetail(activeWorkspace, settingsCtrl.profilesRef.current)
                      : undefined,
                });
              }}
              onBackToConversation={() => {
                setDagStudioOpen(false);
              }}
            />
          ) : null}

          {!dagStudioOpen &&
          !projectGateActive &&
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

        {!dagStudioOpen &&
        selectedProject !== null &&
        (centerView === 'empty' || centerView === 'thread' || centerView === 'home') ? (
          <IsolatedFloatingComposer
            controllerRef={composerBridgeRef}
            activeWorkspaceName={activeWorkspace?.displayName ?? null}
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
                nativeOrganizations.ledger === null &&
                props.skipInitialFetch !== true &&
                gatewayHealth === 'online'
              ) {
                void nativeOrganizations.refresh();
              }
            }}
            onChangeDagAgentCount={setDagAgentCount}
            onSelectProfile={handleSelectProfileStable}
            onAttachSkill={handleAttachSkillStable}
            onRemoveSkill={handleRemoveSkillStable}
            onRunSlashAction={handleRunSlashActionStable}
            onUploadMedia={handleUploadConsoleMediaStable}
            onSubmitDraft={handleSubmitPromptStable}
            onEvaluatePreflightCoverage={handleEvaluateDagPreflightCoverage}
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

      {dialogs}
      {commandPalette}

      <NotificationToastViewport onSelectSession={handleSelectDiscussionSessionByIdStable} />
    </div>
  );
}
