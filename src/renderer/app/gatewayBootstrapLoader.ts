import type { Dispatch, RefObject, SetStateAction } from 'react';
import type { TFunction } from 'i18next';
import type { WorkspaceId } from '../../shared/ids';
import type { GatewayClient } from '../api/gatewayClient';
import { syncModelCatalogSafely } from '../api/modelCatalogBootstrap';
import type {
  ConsoleItemMeta,
  ConsoleProjectItem,
  ForgeLocationEntry,
  RegisteredWorkspaceScope,
} from '../api/types';
import type { GatewayHealthTone } from '../components/rail/LeftIconRail';
import type { AgentProfileView } from '../components/types/uiModels';
import { isAborted, type WorkspaceRecord } from './appContracts';
import { findProjectRecord } from './projectSelection';
import {
  buildWorkspaceRecords,
  consoleProjectToWorkspaceRecord,
  loadEnabledLocationWorkspaces,
  mergeAndDeduplicateWorkspaces,
} from './workspaceRecordMappers';
import { describeError } from '../api/gatewayErrors';

async function fetchBootstrapInventory(params: {
  readonly activeClient: GatewayClient;
  readonly signal?: AbortSignal | undefined;
  readonly refreshProfiles: (
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ) => Promise<readonly AgentProfileView[]>;
  readonly refreshDiscussionSessions: (
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ) => Promise<void>;
}) {
  const { activeClient, signal } = params;
  return Promise.all([
    activeClient.listForgeLocations(signal).catch((): readonly ForgeLocationEntry[] => []),
    activeClient.listWorkspaceScopes(signal).catch((): readonly RegisteredWorkspaceScope[] => []),
    params.refreshProfiles(signal, activeClient),
    // Null means the project list could not be read: the switcher says so instead of showing none.
    activeClient
      .fetchConsoleProjects(signal)
      .then((response) => response.projects)
      .catch((): readonly ConsoleProjectItem[] | null => null),
    activeClient
      .fetchConsoleItemMetadata(signal)
      .then((response) => response.items)
      .catch((): readonly ConsoleItemMeta[] => []),
    params.refreshDiscussionSessions(signal, activeClient),
  ]);
}

function scheduleUnscopedPersistedProvisioning(params: {
  readonly merged: readonly WorkspaceRecord[];
  readonly persistedProjectIdSet: ReadonlySet<string>;
  readonly targetWorkspace: WorkspaceRecord;
  readonly loadedProfiles: readonly AgentProfileView[];
  readonly activeClient: GatewayClient;
  readonly signal?: AbortSignal | undefined;
  readonly ensureWorkspaceScopeReady: (
    target: WorkspaceRecord | null,
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
    options?: {
      readonly assumeOnline?: boolean | undefined;
      readonly swallowErrors?: boolean | undefined;
    },
  ) => Promise<WorkspaceRecord | null>;
  readonly refreshSkills: (
    targetWorkspaceId: WorkspaceId | null,
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ) => Promise<void>;
  readonly loadWorkspaceDetail: (
    workspace: WorkspaceRecord,
    knownProfiles: readonly AgentProfileView[],
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ) => Promise<void>;
}): void {
  const unscopedPersisted = params.merged.filter(
    (w) =>
      params.persistedProjectIdSet.has(w.workspaceId) &&
      (w.scope === null || w.registeredScope?.active !== true),
  );
  if (unscopedPersisted.length === 0) {
    return;
  }
  void Promise.allSettled(
    unscopedPersisted.map(async (projectWorkspace) => {
      const selected = projectWorkspace.workspaceId === params.targetWorkspace.workspaceId;
      const upgraded = await params.ensureWorkspaceScopeReady(
        selected ? params.targetWorkspace : projectWorkspace,
        params.signal,
        params.activeClient,
        { assumeOnline: true, swallowErrors: true },
      );
      if (
        upgraded !== null &&
        !upgraded.isLocalDraft &&
        selected &&
        !isAborted(params.signal)
      ) {
        await Promise.all([
          params.refreshSkills(upgraded.workspaceId, params.signal, params.activeClient),
          params.loadWorkspaceDetail(
            upgraded,
            params.loadedProfiles,
            params.signal,
            params.activeClient,
          ),
        ]);
      }
    }),
  );
}

export async function bootstrapGatewayAction(params: {
  readonly signal?: AbortSignal | undefined;
  readonly activeClient: GatewayClient;
  /** Records the gateway project list (null: failed) and returns the still-selected project. */
  readonly applyProjectList: (projects: readonly ConsoleProjectItem[] | null) => ConsoleProjectItem | null;
  readonly localDrafts: readonly WorkspaceRecord[];
  readonly consoleItemMetaByKeyRef: RefObject<Map<string, ConsoleItemMeta>>;
  readonly setIsRetryingGateway: Dispatch<SetStateAction<boolean>>;
  readonly setGatewayHealth: Dispatch<SetStateAction<GatewayHealthTone>>;
  readonly setGatewayOfflineMessage: Dispatch<SetStateAction<string | null>>;
  readonly setLocalDrafts: Dispatch<SetStateAction<readonly WorkspaceRecord[]>>;
  readonly setWorkspaces: Dispatch<SetStateAction<readonly WorkspaceRecord[]>>;
  readonly setActiveWorkspaceId: Dispatch<SetStateAction<WorkspaceId | null>>;
  readonly refreshDaemonLogs: (signal?: AbortSignal, overrideClient?: GatewayClient) => Promise<void>;
  readonly refreshConsoleHub: (signal?: AbortSignal, overrideClient?: GatewayClient) => Promise<void>;
  readonly refreshDiscussionPersonas: (signal?: AbortSignal, overrideClient?: GatewayClient) => Promise<void>;
  readonly refreshCliSettings: (signal?: AbortSignal, overrideClient?: GatewayClient) => Promise<void>;
  readonly refreshQuotaUsage: () => void;
  readonly refreshProfiles: (
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ) => Promise<readonly AgentProfileView[]>;
  readonly refreshDiscussionSessions: (signal?: AbortSignal, overrideClient?: GatewayClient) => Promise<void>;
  readonly refreshSkills: (
    targetWorkspaceId: WorkspaceId | null,
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ) => Promise<void>;
  readonly loadWorkspaceDetail: (
    workspace: WorkspaceRecord,
    knownProfiles: readonly AgentProfileView[],
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ) => Promise<void>;
  readonly ensureWorkspaceScopeReady: (
    target: WorkspaceRecord | null,
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
    options?: {
      readonly assumeOnline?: boolean | undefined;
      readonly swallowErrors?: boolean | undefined;
    },
  ) => Promise<WorkspaceRecord | null>;
  readonly t: TFunction;
}): Promise<void> {
  const { signal, activeClient } = params;
  params.setIsRetryingGateway(true);
  params.setGatewayHealth('checking');
  try {
    await activeClient.healthz(signal);
    if (isAborted(signal)) return;
    params.setGatewayHealth('online');
    params.setGatewayOfflineMessage(null);
    void syncModelCatalogSafely(activeClient, signal);
    void params.refreshDaemonLogs(signal, activeClient);
    void params.refreshConsoleHub(signal, activeClient);
    void params.refreshDiscussionPersonas(signal, activeClient);
    void params.refreshCliSettings(signal, activeClient);
    params.refreshQuotaUsage();

    const [locations, scopes, loadedProfiles, consoleProjects, itemMetadataItems] =
      await fetchBootstrapInventory({
        activeClient,
        signal,
        refreshProfiles: params.refreshProfiles,
        refreshDiscussionSessions: params.refreshDiscussionSessions,
      });
    if (isAborted(signal)) return;

    const persistedProjects = (consoleProjects ?? []).map(consoleProjectToWorkspaceRecord);
    const persistedProjectIdSet = new Set(persistedProjects.map((p) => p.workspaceId));
    const nextMetaByKey = new Map<string, ConsoleItemMeta>();
    for (const meta of itemMetadataItems) {
      nextMetaByKey.set(`${meta.itemKind}:${meta.itemId}`, meta);
    }
    params.consoleItemMetaByKeyRef.current = nextMetaByKey;

    const mergedLocalProjects = mergeAndDeduplicateWorkspaces([
      ...persistedProjects,
      ...params.localDrafts,
    ]);
    if (persistedProjects.length > 0) {
      params.setLocalDrafts(mergedLocalProjects);
    }

    const workspacesByLocation = await loadEnabledLocationWorkspaces(activeClient, locations, signal);
    if (isAborted(signal)) return;

    const merged = buildWorkspaceRecords(
      locations,
      workspacesByLocation,
      scopes,
      mergedLocalProjects,
    );
    params.setWorkspaces(merged);

    const selectedProject = params.applyProjectList(consoleProjects);
    const targetWorkspace = selectedProject === null ? null : findProjectRecord(merged, selectedProject);
    params.setActiveWorkspaceId(targetWorkspace?.workspaceId ?? null);

    if (targetWorkspace !== null) {
      await Promise.all([
        params.refreshSkills(targetWorkspace.workspaceId, signal, activeClient),
        params.loadWorkspaceDetail(targetWorkspace, loadedProfiles, signal, activeClient),
      ]);
      scheduleUnscopedPersistedProvisioning({
        merged,
        persistedProjectIdSet,
        targetWorkspace,
        loadedProfiles,
        activeClient,
        signal,
        ensureWorkspaceScopeReady: params.ensureWorkspaceScopeReady,
        refreshSkills: params.refreshSkills,
        loadWorkspaceDetail: params.loadWorkspaceDetail,
      });
    } else {
      await params.refreshSkills(null, signal, activeClient);
    }
  } catch (error: unknown) {
    if (!isAborted(signal)) {
      params.applyProjectList(null);
      params.setGatewayHealth('offline');
      params.setGatewayOfflineMessage(
        describeError(error, params.t('errors.gatewayUnreachable')),
      );
    }
  } finally {
    if (!isAborted(signal)) params.setIsRetryingGateway(false);
  }
}
