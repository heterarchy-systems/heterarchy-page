import type { Dispatch, RefObject, SetStateAction } from 'react';
import type { TFunction } from 'i18next';
import {
  createRequestId,
  parseScopeRevision,
  parseWorkspaceId,
  type SnapshotId,
  type WorkspaceId,
} from '../../shared/ids';
import { GatewayHttpError, GatewayOfflineError, type GatewayClient } from '../api/gatewayClient';
import { isRegisteredScopeMatching } from '../api/dagRunScopeRecovery';
import type { EnsureConsoleProjectScopeResponse, ForgeDagProgressResponse } from '../api/types';
import type { DiscussionSessionSnapshot } from '../components/center/DiscussionRoom';
import type { DraftThreadTurn } from '../components/center/scheduledNavigation';
import type { GatewayHealthTone, RailDestination } from '../components/rail/LeftIconRail';
import {
  findDuplicateProject,
  unhideWorkspaceIds,
  type ExistingProjectSummary,
} from '../components/sidebar/projectUniqueness';
import type {
  AgentProfileView,
  CodeDiffFileView,
  DagRunHistoryItem,
  DagRunView,
  DagStateView,
  ThreadSummary,
} from '../components/types/uiModels';
import { currentTimeMs, isAborted, type WorkspaceRecord } from './appContracts';
import {
  consoleProjectToWorkspaceRecord,
  decodeForgeLocatorRelativeRoot,
  mergeAndDeduplicateWorkspaces,
} from './workspaceRecordMappers';

export function applyUpgradedWorkspaceRecordAction(params: {
  readonly previousWorkspaceId: WorkspaceId;
  readonly upgraded: WorkspaceRecord;
  readonly hiddenWorkspaceIdsRef: RefObject<Set<string>>;
  readonly setWorkspaces: Dispatch<SetStateAction<readonly WorkspaceRecord[]>>;
  readonly setLocalDrafts: Dispatch<SetStateAction<readonly WorkspaceRecord[]>>;
  readonly setActiveWorkspaceId: Dispatch<SetStateAction<WorkspaceId | null>>;
  readonly setExpandedWorkspaceIds: Dispatch<SetStateAction<readonly string[]>>;
  readonly setDiscussionSessions: Dispatch<SetStateAction<readonly DiscussionSessionSnapshot[]>>;
  readonly setDraftThreads: Dispatch<SetStateAction<readonly DraftThreadTurn[]>>;
}): void {
  const { previousWorkspaceId, upgraded } = params;
  unhideWorkspaceIds(params.hiddenWorkspaceIdsRef.current, [
    previousWorkspaceId,
    upgraded.workspaceId,
  ]);
  params.setWorkspaces((prev) =>
    mergeAndDeduplicateWorkspaces([
      upgraded,
      ...prev.filter(
        (w) => w.workspaceId !== previousWorkspaceId && w.workspaceId !== upgraded.workspaceId,
      ),
    ]).filter((w) => !params.hiddenWorkspaceIdsRef.current.has(w.workspaceId)),
  );
  params.setLocalDrafts((prev) =>
    mergeAndDeduplicateWorkspaces(
      prev.filter(
        (w) => w.workspaceId !== previousWorkspaceId && w.workspaceId !== upgraded.workspaceId,
      ),
    ),
  );
  params.setActiveWorkspaceId((curr) =>
    curr === previousWorkspaceId ? upgraded.workspaceId : curr,
  );
  if (previousWorkspaceId !== upgraded.workspaceId) {
    params.setExpandedWorkspaceIds((prev) =>
      prev.map((id) => (id === previousWorkspaceId ? upgraded.workspaceId : id)),
    );
    params.setDiscussionSessions((prev) =>
      prev.map((s) =>
        s.workspaceId === previousWorkspaceId ? { ...s, workspaceId: upgraded.workspaceId } : s,
      ),
    );
    params.setDraftThreads((prev) =>
      prev.map((d) =>
        d.workspaceId === previousWorkspaceId ? { ...d, workspaceId: upgraded.workspaceId } : d,
      ),
    );
  }
}

function shouldUpsertMissingProjectBeforeProvision(
  target: WorkspaceRecord,
  firstError: unknown,
  activeClient: GatewayClient,
  swallowErrors: boolean | undefined,
): boolean {
  return (
    firstError instanceof GatewayHttpError &&
    firstError.status === 404 &&
    target.hostPath !== undefined &&
    target.hostPath !== null &&
    target.hostPath.trim().length > 0 &&
    typeof activeClient.upsertConsoleProject === 'function' &&
    swallowErrors !== true &&
    firstError.message !== 'Not Found' &&
    firstError.message !== 'Gateway returned HTTP 404'
  );
}

function buildProvisionedWorkspaceRecord(
  provisioned: EnsureConsoleProjectScopeResponse,
): WorkspaceRecord {
  return {
    workspaceId: provisioned.workspaceId,
    displayName: provisioned.displayName,
    locator: provisioned.locator,
    hostPath: provisioned.hostPath,
    scope: {
      workspace_id: provisioned.workspaceId,
      workspace_revision: provisioned.workspaceRevision,
      locator: {
        location_id: provisioned.locationId,
        expected_revision: provisioned.locationRevision,
        relative_root: decodeForgeLocatorRelativeRoot(provisioned.locator),
      },
    },
    registeredScope: {
      workspaceId: provisioned.workspaceId,
      locationId: provisioned.locationId,
      locationRevision: provisioned.locationRevision,
      workspaceRevision: provisioned.workspaceRevision,
      locator: provisioned.locator,
      active: provisioned.active,
      revision: provisioned.scopeRevision,
      generation: provisioned.generation,
      updatedAtMs: currentTimeMs(),
      replayed: false,
    },
    isLocalDraft: false,
  };
}

async function provisionConsoleProjectScope(params: {
  readonly target: WorkspaceRecord;
  readonly activeClient: GatewayClient;
  readonly signal?: AbortSignal | undefined;
  readonly swallowErrors?: boolean | undefined;
}): Promise<WorkspaceRecord | null> {
  const { target, activeClient, signal } = params;
  let provisioned: EnsureConsoleProjectScopeResponse;
  try {
    provisioned = await activeClient.ensureConsoleProjectScope(target.workspaceId, signal);
  } catch (firstError: unknown) {
    if (
      !shouldUpsertMissingProjectBeforeProvision(
        target,
        firstError,
        activeClient,
        params.swallowErrors,
      ) ||
      target.hostPath === undefined ||
      target.hostPath === null
    ) {
      throw firstError;
    }
    const upserted = await activeClient.upsertConsoleProject(
      { projectId: target.workspaceId, displayName: target.displayName, hostPath: target.hostPath },
      signal,
    );
    const resolvedProjectId =
      upserted.projects.find(
        (item) =>
          item.hostPath === target.hostPath ||
          item.projectId === target.workspaceId ||
          item.displayName === target.displayName,
      )?.projectId ?? target.workspaceId;
    provisioned = await activeClient.ensureConsoleProjectScope(resolvedProjectId, signal);
  }
  return isAborted(signal) ? null : buildProvisionedWorkspaceRecord(provisioned);
}

async function registerUnmatchedWorkspaceScope(
  target: WorkspaceRecord,
  activeClient: GatewayClient,
  signal: AbortSignal | undefined,
): Promise<WorkspaceRecord | null> {
  if (
    target.scope === null ||
    isRegisteredScopeMatching(target.scope, target.registeredScope, target.locator) ||
    typeof activeClient.registerWorkspaceScope !== 'function'
  ) {
    return target;
  }
  const registered = await activeClient.registerWorkspaceScope(
    {
      requestId: createRequestId(),
      expectedRevision: target.registeredScope?.revision ?? parseScopeRevision(0),
      scope: {
        workspaceId: target.scope.workspace_id,
        locationId: target.scope.locator.location_id,
        locationRevision: target.scope.locator.expected_revision,
        workspaceRevision: target.scope.workspace_revision,
        locator: target.locator,
      },
    },
    signal,
  );
  if (isAborted(signal)) return null;
  return { ...target, registeredScope: registered, isLocalDraft: false };
}

export async function ensureWorkspaceScopeReadyAction(params: {
  readonly target: WorkspaceRecord | null;
  readonly signal?: AbortSignal | undefined;
  readonly activeClient: GatewayClient;
  readonly gatewayHealth: GatewayHealthTone;
  readonly options?:
    | {
        readonly assumeOnline?: boolean | undefined;
        readonly swallowErrors?: boolean | undefined;
      }
    | undefined;
  readonly applyUpgradedWorkspaceRecord: (
    previousWorkspaceId: WorkspaceId,
    upgraded: WorkspaceRecord,
  ) => void;
}): Promise<WorkspaceRecord | null> {
  const { target, signal, activeClient, options } = params;
  if (target === null) return null;
  if (isRegisteredScopeMatching(target.scope, target.registeredScope, target.locator)) {
    return target;
  }
  if (options?.assumeOnline !== true && params.gatewayHealth !== 'online') {
    return target;
  }

  try {
    if (
      (target.isLocalDraft || target.hostPath !== undefined) &&
      typeof activeClient.ensureConsoleProjectScope === 'function'
    ) {
      const upgraded = await provisionConsoleProjectScope({
        target,
        activeClient,
        signal,
        swallowErrors: options?.swallowErrors,
      });
      if (upgraded === null) return null;
      params.applyUpgradedWorkspaceRecord(target.workspaceId, upgraded);
      return upgraded;
    }

    const upgraded = await registerUnmatchedWorkspaceScope(target, activeClient, signal);
    if (upgraded === null) return null;
    if (upgraded !== target) params.applyUpgradedWorkspaceRecord(target.workspaceId, upgraded);
    return upgraded;
  } catch (error: unknown) {
    if (isAborted(signal)) return null;
    if (options?.swallowErrors === true) return target;
    if (error instanceof GatewayHttpError && (error.status === 404 || error.status === 405)) {
      return target;
    }
    throw error;
  }
}

export async function createConsoleProjectAction(params: {
  readonly input: { readonly displayName: string; readonly hostPath: string };
  readonly existingProjectSummaries: readonly ExistingProjectSummary[];
  readonly createProjectInFlightRef: RefObject<boolean>;
  readonly hiddenWorkspaceIdsRef: RefObject<Set<string>>;
  readonly client: GatewayClient;
  readonly gatewayHealth: GatewayHealthTone;
  readonly skipInitialFetch: boolean | undefined;
  readonly setCreateProjectBusy: Dispatch<SetStateAction<boolean>>;
  readonly setCreateProjectError: Dispatch<SetStateAction<string | null>>;
  readonly setCreateProjectOpen: Dispatch<SetStateAction<boolean>>;
  readonly setLocalDrafts: Dispatch<SetStateAction<readonly WorkspaceRecord[]>>;
  readonly setWorkspaces: Dispatch<SetStateAction<readonly WorkspaceRecord[]>>;
  readonly setActiveWorkspaceId: Dispatch<SetStateAction<WorkspaceId | null>>;
  readonly setExpandedWorkspaceIds: Dispatch<SetStateAction<readonly string[]>>;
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
  if (params.createProjectInFlightRef.current) return;
  const duplicate = findDuplicateProject(params.existingProjectSummaries, params.input);
  if (duplicate !== null) {
    params.setCreateProjectError(duplicate.message);
    throw new Error(duplicate.message);
  }
  params.createProjectInFlightRef.current = true;
  params.setCreateProjectBusy(true);
  params.setCreateProjectError(null);
  try {
    const trimmedName = params.input.displayName.trim();
    const trimmedPath = params.input.hostPath.trim();
    const draftWorkspaceId = parseWorkspaceId(globalThis.crypto.randomUUID());
    let resolvedRecord: WorkspaceRecord = {
      workspaceId: draftWorkspaceId,
      displayName: trimmedName,
      locator: trimmedPath,
      hostPath: trimmedPath,
      scope: null,
      registeredScope: null,
      isLocalDraft: true,
    };
    let persistedList: readonly WorkspaceRecord[] | null = null;
    if (
      params.skipInitialFetch !== true &&
      params.gatewayHealth === 'online' &&
      typeof params.client.upsertConsoleProject === 'function'
    ) {
      try {
        const response = await params.client.upsertConsoleProject({
          projectId: draftWorkspaceId,
          displayName: trimmedName,
          hostPath: trimmedPath,
        });
        persistedList = response.projects.map(consoleProjectToWorkspaceRecord);
        const matched = persistedList.find(
          (item) =>
            item.workspaceId === draftWorkspaceId ||
            item.locator === trimmedPath ||
            item.displayName === trimmedName,
        );
        if (matched !== undefined) resolvedRecord = matched;
      } catch {
        // Graceful fallback when running against an older Gateway without /diagnostics/console/projects.
      }
    }
    unhideWorkspaceIds(params.hiddenWorkspaceIdsRef.current, [
      draftWorkspaceId,
      resolvedRecord.workspaceId,
      ...(persistedList?.map((p) => p.workspaceId) ?? []),
    ]);
    const mergeIncoming = (prev: readonly WorkspaceRecord[]): readonly WorkspaceRecord[] =>
      mergeAndDeduplicateWorkspaces(
        persistedList !== null ? [...persistedList, ...prev] : [resolvedRecord, ...prev],
      ).filter((w) => !params.hiddenWorkspaceIdsRef.current.has(w.workspaceId));

    params.setLocalDrafts(mergeIncoming);
    params.setWorkspaces(mergeIncoming);
    params.setActiveWorkspaceId(resolvedRecord.workspaceId);
    params.setExpandedWorkspaceIds((prev) =>
      prev.includes(resolvedRecord.workspaceId) ? prev : [...prev, resolvedRecord.workspaceId],
    );
    params.setCreateProjectOpen(false);
    if (
      params.skipInitialFetch !== true &&
      params.gatewayHealth === 'online' &&
      resolvedRecord.isLocalDraft &&
      typeof params.client.ensureConsoleProjectScope === 'function'
    ) {
      void params.ensureWorkspaceScopeReady(resolvedRecord, undefined, params.client, {
        assumeOnline: true,
        swallowErrors: true,
      });
    }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : params.t('errors.registerWorkspace');
    params.setCreateProjectError(message);
    throw error instanceof Error ? error : new Error(message);
  } finally {
    params.createProjectInFlightRef.current = false;
    params.setCreateProjectBusy(false);
  }
}

async function persistProjectDeletionToGateway(params: {
  readonly uniqueIds: readonly string[];
  readonly deleteSet: ReadonlySet<string>;
  readonly client: GatewayClient;
  readonly gatewayHealth: GatewayHealthTone;
  readonly skipInitialFetch: boolean | undefined;
  readonly hiddenWorkspaceIdsRef: RefObject<Set<string>>;
  readonly setLocalDrafts: Dispatch<SetStateAction<readonly WorkspaceRecord[]>>;
  readonly t: TFunction;
}): Promise<void> {
  if (typeof params.client.batchDeleteConsoleProjects === 'function') {
    try {
      const res = await params.client.batchDeleteConsoleProjects(params.uniqueIds);
      for (const hiddenId of res.hiddenWorkspaceIds) {
        params.hiddenWorkspaceIdsRef.current.add(hiddenId);
      }
      const remainingPersisted = res.projects.map(consoleProjectToWorkspaceRecord);
      params.setLocalDrafts((prev) =>
        mergeAndDeduplicateWorkspaces([
          ...remainingPersisted,
          ...prev.filter((w) => !params.deleteSet.has(w.workspaceId)),
        ]).filter((w) => !params.hiddenWorkspaceIdsRef.current.has(w.workspaceId)),
      );
    } catch (error: unknown) {
      const ignorableOffline =
        params.skipInitialFetch === true ||
        params.gatewayHealth !== 'online' ||
        error instanceof GatewayOfflineError ||
        (error instanceof GatewayHttpError && error.status === 404);
      if (!ignorableOffline) {
        for (const id of params.uniqueIds) {
          params.hiddenWorkspaceIdsRef.current.delete(id);
        }
        throw error instanceof Error ? error : new Error(params.t('projects.deleteFailed'));
      }
    }
  } else if (typeof params.client.deleteConsoleProject === 'function') {
    await Promise.allSettled(params.uniqueIds.map((id) => params.client.deleteConsoleProject(id)));
  }
}

function isThreadInsideDeletedWorkspaces(params: {
  readonly activeThreadId: string;
  readonly workspaces: readonly WorkspaceRecord[];
  readonly deleteSet: ReadonlySet<string>;
  readonly threadsByWorkspace: ReadonlyMap<string, readonly ThreadSummary[]>;
  readonly draftThreads: readonly DraftThreadTurn[];
  readonly discussionSessions: readonly DiscussionSessionSnapshot[];
}): boolean {
  return params.workspaces.some(
    (w) =>
      params.deleteSet.has(w.workspaceId) &&
      (params.threadsByWorkspace.get(w.workspaceId)?.some((t) => t.id === params.activeThreadId) ===
        true ||
        params.draftThreads.some(
          (d) => d.workspaceId === w.workspaceId && d.threadId === params.activeThreadId,
        ) ||
        params.discussionSessions.some(
          (s) => s.workspaceId === w.workspaceId && s.sessionId === params.activeThreadId,
        )),
  );
}

export async function deleteConsoleProjectsAction(params: {
  readonly workspaceIds: readonly string[];
  readonly workspaces: readonly WorkspaceRecord[];
  readonly activeWorkspaceId: WorkspaceId | null;
  readonly activeThreadId: string | null;
  readonly centerView: RailDestination;
  readonly threadsByWorkspace: ReadonlyMap<string, readonly ThreadSummary[]>;
  readonly draftThreads: readonly DraftThreadTurn[];
  readonly discussionSessions: readonly DiscussionSessionSnapshot[];
  readonly profiles: readonly AgentProfileView[];
  readonly client: GatewayClient;
  readonly gatewayHealth: GatewayHealthTone;
  readonly skipInitialFetch: boolean | undefined;
  readonly hiddenWorkspaceIdsRef: RefObject<Set<string>>;
  readonly setLocalDrafts: Dispatch<SetStateAction<readonly WorkspaceRecord[]>>;
  readonly setWorkspaces: Dispatch<SetStateAction<readonly WorkspaceRecord[]>>;
  readonly setExpandedWorkspaceIds: Dispatch<SetStateAction<readonly string[]>>;
  readonly setThreadsByWorkspace: Dispatch<
    SetStateAction<ReadonlyMap<string, readonly ThreadSummary[]>>
  >;
  readonly setActiveWorkspaceId: Dispatch<SetStateAction<WorkspaceId | null>>;
  readonly setSelectedNodeId: Dispatch<SetStateAction<string | null>>;
  readonly setSelectedSnapshotId: Dispatch<SetStateAction<SnapshotId | null>>;
  readonly setDagState: Dispatch<SetStateAction<DagStateView>>;
  readonly setDagProgress: Dispatch<SetStateAction<ForgeDagProgressResponse | null>>;
  readonly setDagHistory: Dispatch<SetStateAction<readonly DagRunHistoryItem[]>>;
  readonly setActiveDagRunId: Dispatch<SetStateAction<string | null>>;
  readonly setDagRun: Dispatch<SetStateAction<DagRunView | null>>;
  readonly setDagRunHistory: Dispatch<SetStateAction<readonly DagRunView[]>>;
  readonly setDiffFiles: Dispatch<SetStateAction<readonly CodeDiffFileView[]>>;
  readonly setGovernanceRevision: Dispatch<SetStateAction<number | null>>;
  readonly setWorkspacePaneOpen: Dispatch<SetStateAction<boolean>>;
  readonly setActiveThreadId: Dispatch<SetStateAction<string | null>>;
  readonly setDagStudioOpen: Dispatch<SetStateAction<boolean>>;
  readonly setCenterView: Dispatch<SetStateAction<RailDestination>>;
  readonly refreshSkills: (targetWorkspaceId: WorkspaceId | null) => Promise<void>;
  readonly loadWorkspaceDetail: (
    workspace: WorkspaceRecord,
    knownProfiles: readonly AgentProfileView[],
  ) => Promise<void>;
  readonly t: TFunction;
}): Promise<void> {
  const uniqueIds = Array.from(
    new Set(params.workspaceIds.map((id) => id.trim()).filter((id) => id.length > 0)),
  );
  if (uniqueIds.length === 0) return;

  const deleteSet = new Set(uniqueIds);
  for (const id of uniqueIds) {
    params.hiddenWorkspaceIdsRef.current.add(id);
  }
  await persistProjectDeletionToGateway({
    uniqueIds,
    deleteSet,
    client: params.client,
    gatewayHealth: params.gatewayHealth,
    skipInitialFetch: params.skipInitialFetch,
    hiddenWorkspaceIdsRef: params.hiddenWorkspaceIdsRef,
    setLocalDrafts: params.setLocalDrafts,
    t: params.t,
  });

  const remainingWorkspaces = params.workspaces.filter(
    (w) => !deleteSet.has(w.workspaceId) && !params.hiddenWorkspaceIdsRef.current.has(w.workspaceId),
  );
  params.setLocalDrafts((prev) =>
    prev.filter(
      (w) => !deleteSet.has(w.workspaceId) && !params.hiddenWorkspaceIdsRef.current.has(w.workspaceId),
    ),
  );
  params.setWorkspaces(remainingWorkspaces);
  params.setExpandedWorkspaceIds((prev) => prev.filter((id) => !deleteSet.has(id)));
  params.setThreadsByWorkspace((prev) => {
    const next = new Map(prev);
    for (const deletedId of deleteSet) next.delete(deletedId);
    return next;
  });

  if (params.activeWorkspaceId !== null && deleteSet.has(params.activeWorkspaceId)) {
    const fallbackWorkspace = remainingWorkspaces.at(0) ?? null;
    params.setActiveWorkspaceId(fallbackWorkspace?.workspaceId ?? null);
    params.setSelectedNodeId(null);
    params.setSelectedSnapshotId(null);
    params.setDagState({ kind: 'none' });
    params.setDagProgress(null);
    params.setDagHistory([]);
    params.setActiveDagRunId(null);
    params.setDagRun(null);
    params.setDagRunHistory([]);
    params.setDiffFiles([]);
    params.setGovernanceRevision(null);
    params.setWorkspacePaneOpen(false);
    if (
      fallbackWorkspace !== null &&
      params.skipInitialFetch !== true &&
      params.gatewayHealth === 'online'
    ) {
      void params.refreshSkills(fallbackWorkspace.workspaceId);
      void params.loadWorkspaceDetail(fallbackWorkspace, params.profiles);
    }
  }

  if (
    params.activeThreadId !== null &&
    isThreadInsideDeletedWorkspaces({
      activeThreadId: params.activeThreadId,
      workspaces: params.workspaces,
      deleteSet,
      threadsByWorkspace: params.threadsByWorkspace,
      draftThreads: params.draftThreads,
      discussionSessions: params.discussionSessions,
    })
  ) {
    params.setActiveThreadId(null);
    params.setDagStudioOpen(false);
    params.setWorkspacePaneOpen(false);
    if (params.centerView === 'thread') params.setCenterView('empty');
  }
}
