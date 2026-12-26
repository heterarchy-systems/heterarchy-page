import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
import type { TFunction } from 'i18next';
import type { WorkspaceId } from '../../shared/ids';
import type { DesktopAppInfo, HeterarchyDesktopBridge } from '../../shared/ipc';
import {
  DEFAULT_GATEWAY_BASE_URL,
  GatewayClient,
  resolveBrowserGatewayClientOptions,
  resolveDesktopGatewayClientSwap,
} from '../api/gatewayClient';
import { useModelCatalogAutoSync } from '../api/modelCatalogBootstrap';
import type {
  ConsoleProjectItem,
  DagRun,
  OrchestrationRealtimeEvent,
} from '../api/types';
import { useCliQuotaUsage } from '../api/useCliQuotaUsage';
import {
  CoalescedWorkspaceRefresher,
} from '../components/center/realtimeWorkspaceSync';
import { ThreadSubmissionRegistry } from '../components/center/threadSubmissionRegistry';
import { useNativeOrganizations } from '../components/center/useNativeOrganizations';
import type { GatewayHealthTone } from '../components/rail/LeftIconRail';
import type {
  AgentProfileView,
  DagRunMemberView,
  WorkspaceSkillView,
} from '../components/types/uiModels';
import { useSkipInitialFetch } from '../config/bootstrapPolicy';
import { buildModelAvailabilityMap } from '../config/modelAvailability';
import { useModelCatalog } from '../config/modelCatalog';
import { useConsoleSettingsController } from '../hooks/useConsoleSettingsController';
import { useDiscussionController } from '../hooks/useDiscussionController';
import { useTeamPresetsController } from '../hooks/useTeamPresetsController';
import { defaultNotificationCenterStore } from '../stores/notificationCenterStore';
import {
  isDagOrGovernanceRealtimeEvent,
  isDagRunRealtimeEvent,
  RealtimeSyncStore,
} from '../stores/realtimeSyncStore';
import { StreamBufferStore } from '../stores/streamBufferStore';
import type { WorkspaceRecord } from './appContracts';
import {
  dispatchObservedTerminalDagRun,
  resolveSelectedWorkspaceId,
} from './appStateHelpers';
import { findProjectRecord, useProjectSelection } from './projectSelection';
import type { AppRailAndModalsState } from './useAppRailAndModalsState';
import { useOwnerDecisionInbox } from './useOwnerDecisionInbox';
import type { WorkspaceDomainState } from './useWorkspaceDomainState';
import { loadForgeDagForWorkspaceAction } from './forgeDagWorkspaceLoader';
import { bootstrapGatewayAction } from './gatewayBootstrapLoader';
import {
  loadWorkspaceDetailAction,
  openMemberStreamIfReadyHelper,
} from './workspaceLoaders';
import {
  applyUpgradedWorkspaceRecordAction,
  ensureWorkspaceScopeReadyAction,
} from './workspaceProjectActions';
import { consoleProjectToWorkspaceRecord } from './workspaceRecordMappers';

export interface GatewayBootstrapInput {
  readonly injectedClient?: GatewayClient | undefined;
  readonly streamStore?: StreamBufferStore | undefined;
  readonly realtimeStore?: RealtimeSyncStore | undefined;
  readonly desktopBridge?: HeterarchyDesktopBridge | undefined;
  readonly initialSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly initialProject?: ConsoleProjectItem | undefined;
  readonly initialProjectSelected: boolean;
  readonly uiLocale: string;
  readonly t: TFunction;
}

function useGatewayClientsAndStores(input: GatewayBootstrapInput) {
  const [client, setClient] = useState<GatewayClient>(
    () =>
      input.injectedClient ??
      new GatewayClient(resolveBrowserGatewayClientOptions(DEFAULT_GATEWAY_BASE_URL)),
  );
  const [streamStore] = useState<StreamBufferStore>(
    () => input.streamStore ?? new StreamBufferStore(),
  );
  const quotaUsage = useCliQuotaUsage(client);
  const [realtimeStore] = useState<RealtimeSyncStore>(
    () => input.realtimeStore ?? new RealtimeSyncStore(),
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

  const skipInitialFetch = useSkipInitialFetch();
  const [appInfo, setAppInfo] = useState<DesktopAppInfo | null>(null);
  const [gatewayHealth, setGatewayHealth] = useState<GatewayHealthTone>(
    skipInitialFetch ? 'online' : 'checking',
  );
  const [gatewayOfflineMessage, setGatewayOfflineMessage] = useState<string | null>(null);
  const [isRetryingGateway, setIsRetryingGateway] = useState(false);

  useEffect(() => {
    return () => {
      submissionRegistry.abortAll();
      workspaceRefresher.cancel();
    };
  }, [submissionRegistry, workspaceRefresher]);

  return {
    client, setClient, streamStore, quotaUsage, realtimeStore,
    submissionRegistry, workspaceRefresher,
    realtimeState, streamSnapshot, submissionSnapshot,
    appInfo, setAppInfo, gatewayHealth, setGatewayHealth,
    gatewayOfflineMessage, setGatewayOfflineMessage,
    isRetryingGateway, setIsRetryingGateway,
  };
}

type GatewayStoresState = ReturnType<typeof useGatewayClientsAndStores>;

function useWorkspaceControllers(
  input: GatewayBootstrapInput,
  stores: GatewayStoresState,
  rail: AppRailAndModalsState,
  domain: WorkspaceDomainState,
) {
  const settingsCtrl = useConsoleSettingsController({
    client: stores.client,
    setClient: stores.setClient,
    injectedClient: input.injectedClient,
    desktopBridge: input.desktopBridge,
    appInfo: stores.appInfo,
    setAppInfo: stores.setAppInfo,
    quotaUsage: stores.quotaUsage,
    centerView: rail.centerView,
    gatewayHealth: stores.gatewayHealth,
    setGatewayHealth: stores.setGatewayHealth,
    setGatewayOfflineMessage: stores.setGatewayOfflineMessage,
    initialSkills: input.initialSkills,
    t: input.t,
  });

  const discussionCtrl = useDiscussionController({
    client: stores.client,
    centerView: rail.centerView,
    gatewayHealth: stores.gatewayHealth,
    consoleItemMetaByKeyRef: domain.consoleItemMetaByKeyRef,
    setActiveThreadId: domain.setActiveThreadId,
    setDagStudioOpen: rail.setDagStudioOpen,
    setWorkspacePaneOpen: rail.setWorkspacePaneOpen,
    setCenterView: rail.setCenterView,
  });

  const projectSelection = useProjectSelection(input.initialProject, input.initialProjectSelected);
  const { selectedProject, applyProjectList } = projectSelection;
  const selectedProjectId = selectedProject?.projectId ?? null;
  // A listed project always has a workspace record: without a loaded one it acts through its gateway row.
  const selectedProjectRecord = useMemo(
    () =>
      selectedProject === null
        ? null
        : (findProjectRecord(domain.workspaces, selectedProject) ??
            consoleProjectToWorkspaceRecord(selectedProject)),
    [domain.workspaces, selectedProject],
  );
  const activeWorkspace =
    selectedProjectRecord?.workspaceId === domain.activeWorkspaceId
      ? selectedProjectRecord
      : (domain.workspaces.find((w) => w.workspaceId === domain.activeWorkspaceId) ?? null);
  const selectedWorkspaceId = resolveSelectedWorkspaceId(selectedProject);
  const handleTerminalRunObserved = useCallback(
    (run: DagRun): void => {
      dispatchObservedTerminalDagRun(
        selectedWorkspaceId,
        run,
        domain.setRawWorkspaceDagRunsMonotonic,
      );
    },
    [selectedWorkspaceId, domain.setRawWorkspaceDagRunsMonotonic],
  );
  // The project list is re-read after an organization is created (wire §5), never cached.
  const reloadProjects = useCallback((): void => {
    stores.client.fetchConsoleProjects().then(
      (response) => applyProjectList(response.projects),
      () => applyProjectList(null),
    );
  }, [stores.client, applyProjectList]);

  const ownerDecisionInbox = useOwnerDecisionInbox({
    client: stores.client,
    gatewayHealth: stores.gatewayHealth,
    onOpenGovernanceProject: (projectId) => {
      domain.openGovernanceProjectRef.current(projectId);
    },
  });
  const nativeOrganizations = useNativeOrganizations(
    stores.client,
    selectedProjectId,
    reloadProjects,
    ownerDecisionInbox.notifyMutationSettled,
  );
  const teamPresetsCtrl = useTeamPresetsController({
    client: stores.client,
    centerView: rail.centerView,
    gatewayHealth: stores.gatewayHealth,
    activeLedger: nativeOrganizations.ledger,
    profiles: settingsCtrl.profiles,
    onAfterApply: async () => {
      await Promise.all([settingsCtrl.refreshProfiles(), nativeOrganizations.refresh()]);
    },
  });
  const modelCatalog = useModelCatalog();
  const modelCatalogSync = useModelCatalogAutoSync({
    client: stores.client,
    gatewayHealth: stores.gatewayHealth,
    loaded: modelCatalog.loaded,
  });
  const modelAvailability = useMemo(
    () =>
      buildModelAvailabilityMap(
        modelCatalog.models,
        stores.quotaUsage.data,
        settingsCtrl.cliSettings,
        input.uiLocale === 'en' ? 'en' : 'ko',
      ),
    [modelCatalog.models, stores.quotaUsage.data, settingsCtrl.cliSettings, input.uiLocale],
  );

  return {
    settingsCtrl, discussionCtrl, projectSelection, selectedProject, applyProjectList,
    selectedProjectId, selectedProjectRecord, activeWorkspace, selectedWorkspaceId,
    handleTerminalRunObserved, reloadProjects, ownerDecisionInbox, nativeOrganizations,
    teamPresetsCtrl, modelCatalog, modelCatalogSync, modelAvailability,
  };
}

type WorkspaceControllersState = ReturnType<typeof useWorkspaceControllers>;

function useWorkspaceDetailAndDagLoaders(
  input: GatewayBootstrapInput,
  stores: GatewayStoresState,
  ctrls: WorkspaceControllersState,
  rail: AppRailAndModalsState,
  domain: WorkspaceDomainState,
) {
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
      activeClient: overrideClient ?? stores.client,
      dagState: domain.dagState,
      activeDagRunId: domain.activeDagRunId,
      dagGoalActivityMapRef: domain.dagGoalActivityMapRef,
      setDagState: domain.setDagState,
      setDagProgress: domain.setDagProgress,
      setDagProgressLoading: domain.setDagProgressLoading,
      setDagProgressError: domain.setDagProgressError,
      setDagHistory: domain.setDagHistory,
      setActiveDagRunId: domain.setActiveDagRunId,
      t: input.t,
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
      activeClient: overrideClient ?? stores.client,
      streamStore: stores.streamStore,
    });
  };

  const loadWorkspaceDetail = async (
    workspace: WorkspaceRecord,
    knownProfiles: readonly AgentProfileView[],
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ): Promise<void> => {
    domain.workspaceDetailControllerRef.current?.abort();
    const controller = new AbortController();
    domain.workspaceDetailControllerRef.current = controller;
    if (signal !== undefined) {
      if (signal.aborted) controller.abort();
      else signal.addEventListener('abort', () => { controller.abort(); }, { once: true });
    }
    return loadWorkspaceDetailAction({
      workspace,
      knownProfiles,
      signal: controller.signal,
      activeClient: overrideClient ?? stores.client,
      profilesRef: ctrls.settingsCtrl.profilesRef,
      refreshProfiles: ctrls.settingsCtrl.refreshProfiles,
      discussionSessionsRef: ctrls.discussionCtrl.discussionSessionsRef,
      consoleItemMetaByKeyRef: domain.consoleItemMetaByKeyRef,
      centerViewRef: rail.centerViewRef,
      selectedDagMemberId: domain.selectedDagMemberId,
      streamStore: stores.streamStore,
      loadForgeDag: loadForgeDagForWorkspace,
      setDagState: domain.setDagState,
      setDagProgress: domain.setDagProgress,
      setDagProgressError: domain.setDagProgressError,
      setDagRun: domain.setDagRun,
      setDagRunHistory: domain.setDagRunHistory,
      setRawWorkspaceDagRuns: domain.setRawWorkspaceDagRunsMonotonic,
      setDiffFiles: domain.setDiffFiles,
      setGovernanceRevision: domain.setGovernanceRevision,
      setThreadsByWorkspace: domain.setThreadsByWorkspace,
      setWorkspacePaneOpen: rail.setWorkspacePaneOpen,
      setSelectedSnapshotId: domain.setSelectedSnapshotId,
      setGatewayHealth: stores.setGatewayHealth,
      setGatewayOfflineMessage: stores.setGatewayOfflineMessage,
    });
  };

  return { loadForgeDagForWorkspace, openMemberStreamIfReady, loadWorkspaceDetail };
}

function useWorkspaceLoaderCallbacks(
  input: GatewayBootstrapInput,
  stores: GatewayStoresState,
  ctrls: WorkspaceControllersState,
  rail: AppRailAndModalsState,
  domain: WorkspaceDomainState,
) {
  const detailLoaders = useWorkspaceDetailAndDagLoaders(input, stores, ctrls, rail, domain);

  const applyUpgradedWorkspaceRecord = (
    previousWorkspaceId: WorkspaceId,
    upgraded: WorkspaceRecord,
  ): void => {
    applyUpgradedWorkspaceRecordAction({
      previousWorkspaceId,
      upgraded,
      setWorkspaces: domain.setWorkspaces,
      setLocalDrafts: domain.setLocalDrafts,
      setActiveWorkspaceId: domain.setActiveWorkspaceId,
      setDiscussionSessions: ctrls.discussionCtrl.setDiscussionSessions,
      setDraftThreads: domain.setDraftThreads,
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
      activeClient: overrideClient ?? stores.client,
      gatewayHealth: stores.gatewayHealth,
      options,
      applyUpgradedWorkspaceRecord,
    });

  const bootstrapGateway = async (
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ): Promise<void> =>
    bootstrapGatewayAction({
      signal,
      activeClient: overrideClient ?? stores.client,
      applyProjectList: ctrls.applyProjectList,
      localDrafts: domain.localDrafts,
      consoleItemMetaByKeyRef: domain.consoleItemMetaByKeyRef,
      setIsRetryingGateway: stores.setIsRetryingGateway,
      setGatewayHealth: stores.setGatewayHealth,
      setGatewayOfflineMessage: stores.setGatewayOfflineMessage,
      setLocalDrafts: domain.setLocalDrafts,
      setWorkspaces: domain.setWorkspaces,
      setActiveWorkspaceId: domain.setActiveWorkspaceId,
      refreshDaemonLogs: ctrls.settingsCtrl.refreshDaemonLogs,
      refreshConsoleHub: ctrls.settingsCtrl.refreshConsoleHub,
      refreshDiscussionPersonas: ctrls.discussionCtrl.refreshDiscussionPersonas,
      refreshCliSettings: ctrls.settingsCtrl.refreshCliSettings,
      refreshQuotaUsage: () => stores.quotaUsage.refresh(),
      refreshProfiles: ctrls.settingsCtrl.refreshProfiles,
      refreshDiscussionSessions: ctrls.discussionCtrl.refreshDiscussionSessions,
      refreshSkills: ctrls.settingsCtrl.refreshSkills,
      loadWorkspaceDetail: detailLoaders.loadWorkspaceDetail,
      ensureWorkspaceScopeReady,
      t: input.t,
    });

  return {
    ...detailLoaders,
    applyUpgradedWorkspaceRecord,
    ensureWorkspaceScopeReady,
    bootstrapGateway,
  };
}

type WorkspaceLoadersState = ReturnType<typeof useWorkspaceLoaderCallbacks>;

function useGatewayLifecycleEffects(
  input: GatewayBootstrapInput,
  stores: GatewayStoresState,
  ctrls: WorkspaceControllersState,
  loaders: WorkspaceLoadersState,
  domain: WorkspaceDomainState,
) {
  const skipInitialFetch = useSkipInitialFetch();
  const { realtimeStore, streamStore, workspaceRefresher, client, gatewayHealth } = stores;
  const activeWorkspace = ctrls.activeWorkspace;
  const activeWorkspaceIsDraft = activeWorkspace?.isLocalDraft ?? true;
  const hasInjectedClient = input.injectedClient !== undefined;

  const onMountStartup = useEffectEvent(async (signal: AbortSignal): Promise<void> => {
    let resolvedClient = client;
    if (input.desktopBridge !== undefined) {
      const [infoResult] = await Promise.allSettled([input.desktopBridge.getAppInfo()]);
      if (signal.aborted) return;
      if (infoResult.status === 'fulfilled') {
        const info = infoResult.value;
        stores.setAppInfo(info);
        const swapped = resolveDesktopGatewayClientSwap(hasInjectedClient, info, client);
        if (swapped !== null) {
          resolvedClient = new GatewayClient(swapped);
          stores.setClient(resolvedClient);
        }
      } else {
        const detail =
          infoResult.reason instanceof Error
            ? infoResult.reason.message
            : String(infoResult.reason);
        stores.setGatewayOfflineMessage(`Desktop bridge initialization failed: ${detail}`);
      }
    }
    if (!skipInitialFetch) {
      await loaders.bootstrapGateway(signal, resolvedClient);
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

  const onRealtimeStateChanged = useEffectEvent((event: OrchestrationRealtimeEvent): void => {
    if (activeWorkspace === null) return;
    if (isDagRunRealtimeEvent(event.kind) || isDagOrGovernanceRealtimeEvent(event.kind)) {
      workspaceRefresher.schedule(activeWorkspace.workspaceId, (signal) =>
        loaders.loadWorkspaceDetail(activeWorkspace, ctrls.settingsCtrl.profilesRef.current, signal),
      );
    }
  });

  const onRealtimeResync = useEffectEvent(
    async (_notice: unknown, signal: AbortSignal): Promise<void> => {
      workspaceRefresher.cancel();
      if (activeWorkspace !== null) {
        await loaders.loadWorkspaceDetail(
          activeWorkspace,
          ctrls.settingsCtrl.profilesRef.current,
          signal,
        );
      }
    },
  );

  useEffect(() => {
    if (skipInitialFetch || gatewayHealth !== 'online') return undefined;
    return defaultNotificationCenterStore.connectPubSub(client);
  }, [client, gatewayHealth, skipInitialFetch]);

  // The composer, discussion handoffs and schedules offer the project's organization teams: read them per project.
  const refreshNativeOrganizations = ctrls.nativeOrganizations.refresh;
  useEffect(() => {
    if (ctrls.selectedProjectId === null || skipInitialFetch || gatewayHealth !== 'online') return;
    void refreshNativeOrganizations();
  }, [ctrls.selectedProjectId, gatewayHealth, skipInitialFetch, refreshNativeOrganizations]);

  useEffect(() => {
    const activeWorkspaceId = domain.activeWorkspaceId;
    if (activeWorkspaceId === null || activeWorkspaceIsDraft) {
      workspaceRefresher.cancel();
      if (realtimeStore.getSnapshot().workspaceId !== activeWorkspaceId) realtimeStore.reset();
      else realtimeStore.disconnect();
      return;
    }
    if (skipInitialFetch || gatewayHealth !== 'online') {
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
    domain.activeWorkspaceId,
    activeWorkspaceIsDraft,
    client,
    gatewayHealth,
    skipInitialFetch,
    realtimeStore,
    workspaceRefresher,
  ]);
}

export function useGatewayBootstrapAndWorkspace(
  input: GatewayBootstrapInput,
  rail: AppRailAndModalsState,
  domain: WorkspaceDomainState,
) {
  const stores = useGatewayClientsAndStores(input);
  const ctrls = useWorkspaceControllers(input, stores, rail, domain);
  const loaders = useWorkspaceLoaderCallbacks(input, stores, ctrls, rail, domain);
  useGatewayLifecycleEffects(input, stores, ctrls, loaders, domain);

  return {
    ...stores,
    ...ctrls,
    ...loaders,
  };
}

export type GatewayBootstrapAndWorkspace = ReturnType<typeof useGatewayBootstrapAndWorkspace>;
