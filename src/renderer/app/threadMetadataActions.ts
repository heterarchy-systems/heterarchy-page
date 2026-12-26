import type { Dispatch, RefObject, SetStateAction } from 'react';
import { parseWorkspaceId, type SnapshotId, type WorkspaceId } from '../../shared/ids';
import { selectDagRunStateAfterRefresh } from '../api/dagRunLiveSyncHelpers';
import {
  pickPreferredObservableMember,
  resolveObservableMemberSnapshotId,
} from '../api/dagRunSnapshot';
import type { GatewayClient } from '../api/gatewayClient';
import { purgeSnapshotIdsFireAndForget } from '../api/snapshotOutputHelpers';
import type { ConsoleItemMeta } from '../api/types';
import {
  mergeDagRunMonotonic,
  resolveAuthoritativeProfilesForMembers,
  upsertDagRunInHistory,
} from '../components/center/dagRunAuthority';
import type {
  DiscussionRoomHandle,
  DiscussionSessionSnapshot,
} from '../components/center/DiscussionRoom';
import {
  bindWorkingDagRunMemberStreams,
  collectDagRunSnapshotIds,
} from '../components/center/executionRunControl';
import type { ComposerExecutionMode } from '../components/center/FloatingComposer';
import {
  abortForgeDagBeforeDeleteAndPurge,
  abortOrchestrationDagRunBeforeDeleteAndPurge,
  clearPlanLaunchesInSessions,
} from '../components/center/planExecutionCleanup';
import type { DraftThreadTurn } from '../components/center/scheduledNavigation';
import {
  collectForgeDagSnapshotIds,
  resolveRestorableDagNodeTarget,
  resolveWorkspaceIdForDagRun,
} from '../components/center/snapshotRestoreHelpers';
import type { ThreadSubmissionRegistry } from '../components/center/threadSubmissionRegistry';
import type { ProjectedWaveDagResult } from '../components/center/waveDagProjection';
import type { GatewayHealthTone, RailDestination } from '../components/rail/LeftIconRail';
import type {
  AgentProfileView,
  DagRunHistoryItem,
  DagRunMemberView,
  DagRunView,
  DagStateView,
  ThreadSummary,
} from '../components/types/uiModels';
import type { StreamBufferStore } from '../stores/streamBufferStore';
import {
  currentTimeMs,
  isExecutionThread,
  safeParseDagRunId,
  safeParseNodeId,
  safeParseSnapshotId,
  type WorkspaceRecord,
} from './appContracts';
import { mapDagRunInspection } from './dagRunViewMappers';
import { discussionResponseToSnapshot } from './discussionSnapshotMappers';

interface ThreadMetaPatch {
  readonly customTitle?: string | undefined;
  readonly isFavorite?: boolean | undefined;
}

function tryParseWorkspaceUuid(raw: string | null | undefined): WorkspaceId | null {
  if (raw === undefined || raw === null || raw.trim().length === 0) return null;
  try {
    return parseWorkspaceId(raw);
  } catch {
    return null;
  }
}

function hardDeleteDagRunFireAndForget(
  client: GatewayClient,
  workspaceId: string | null | undefined,
  rawDagRunId: string | null | undefined,
): void {
  if (rawDagRunId === undefined || rawDagRunId === null) {
    return;
  }
  const parsedWorkspaceId = tryParseWorkspaceUuid(workspaceId);
  const parsedDagRunId = safeParseDagRunId(rawDagRunId);
  if (parsedWorkspaceId === null || parsedDagRunId === null) return;
  void client.deleteDagRun(parsedWorkspaceId, parsedDagRunId).catch(() => undefined);
}

function upsertConsoleMetaEntry(params: {
  readonly itemKind: 'thread' | 'dag';
  readonly itemId: string;
  readonly resolvedWorkspaceId: string | null;
  readonly resolvedParentId: string | null;
  readonly resolvedExecutionMode: string | null;
  readonly patch: ThreadMetaPatch;
  readonly nowMs: number;
  readonly client: GatewayClient;
  readonly metaByKey: Map<string, ConsoleItemMeta>;
}): void {
  const key = `${params.itemKind}:${params.itemId}`;
  const existing = params.metaByKey.get(key);
  params.metaByKey.set(key, {
    itemKind: params.itemKind,
    itemId: params.itemId,
    workspaceId: params.resolvedWorkspaceId ?? existing?.workspaceId ?? null,
    customTitle: params.patch.customTitle ?? existing?.customTitle ?? null,
    isFavorite: params.patch.isFavorite ?? existing?.isFavorite ?? false,
    updatedAtMs: params.nowMs,
    parent_item_id: params.resolvedParentId,
    execution_mode: params.resolvedExecutionMode,
  });
  void params.client
    .upsertConsoleItemMetadata({
      itemKind: params.itemKind,
      itemId: params.itemId,
      workspaceId: params.resolvedWorkspaceId,
      ...(params.patch.customTitle !== undefined ? { customTitle: params.patch.customTitle } : {}),
      ...(params.patch.isFavorite !== undefined ? { isFavorite: params.patch.isFavorite } : {}),
      ...(params.resolvedParentId !== null ? { parent_item_id: params.resolvedParentId } : {}),
      ...(params.resolvedExecutionMode !== null
        ? { execution_mode: params.resolvedExecutionMode }
        : {}),
    })
    .catch(() => undefined);
}

export function persistNonDiscussionThreadMetaAction(params: {
  readonly thread: ThreadSummary;
  readonly patch: ThreadMetaPatch;
  readonly client: GatewayClient;
  readonly consoleItemMetaByKeyRef: RefObject<Map<string, ConsoleItemMeta>>;
}): void {
  const { thread, patch, client } = params;
  const metaByKey = params.consoleItemMetaByKeyRef.current;
  const executionThread = isExecutionThread(thread);
  const existingThreadMeta = metaByKey.get(`thread:${thread.id}`);
  const existingDagMeta =
    thread.dagRunId !== null ? metaByKey.get(`dag:${thread.dagRunId}`) : undefined;
  const resolvedParentId =
    thread.parentThreadId ??
    existingThreadMeta?.parent_item_id ??
    existingDagMeta?.parent_item_id ??
    null;
  const resolvedExecutionMode =
    thread.executionMode ??
    existingThreadMeta?.execution_mode ??
    existingDagMeta?.execution_mode ??
    null;
  const resolvedWorkspaceId = thread.workspaceId.length > 0 ? thread.workspaceId : null;
  const nowMs = currentTimeMs();

  upsertConsoleMetaEntry({
    itemKind: 'thread',
    itemId: thread.id,
    resolvedWorkspaceId,
    resolvedParentId,
    resolvedExecutionMode,
    patch,
    nowMs,
    client,
    metaByKey,
  });

  if (executionThread && thread.dagRunId !== null) {
    upsertConsoleMetaEntry({
      itemKind: 'dag',
      itemId: thread.dagRunId,
      resolvedWorkspaceId,
      resolvedParentId,
      resolvedExecutionMode,
      patch,
      nowMs,
      client,
      metaByKey,
    });
  }
}

export function deleteDagRunAction(params: {
  readonly targetDagId: string;
  readonly client: GatewayClient;
  readonly activeWorkspace: WorkspaceRecord | null;
  readonly gatewayHealth: GatewayHealthTone;
  readonly dagHistory: readonly DagRunHistoryItem[];
  readonly dagState: DagStateView;
  readonly dagRunHistory: readonly DagRunView[];
  readonly dagRun: DagRunView | null;
  readonly submissionRegistry: ThreadSubmissionRegistry;
  readonly streamStore: StreamBufferStore;
  readonly handleDeleteOrchestrationDagRun: (dagRunId: string) => void;
  readonly setSelectedNodeId: Dispatch<SetStateAction<string | null>>;
  readonly setSelectedSnapshotId: Dispatch<SetStateAction<SnapshotId | null>>;
  readonly setDagHistory: Dispatch<SetStateAction<readonly DagRunHistoryItem[]>>;
  readonly setActiveDagRunId: Dispatch<SetStateAction<string | null>>;
  readonly setDagState: Dispatch<SetStateAction<DagStateView>>;
}): void {
  const { targetDagId } = params;
  if (targetDagId.startsWith('dag-run-')) {
    params.handleDeleteOrchestrationDagRun(targetDagId.slice('dag-run-'.length));
    params.setSelectedNodeId(null);
    params.setSelectedSnapshotId(null);
    params.setActiveDagRunId((curr) => (curr === targetDagId ? null : curr));
    return;
  }
  const dagSnapshotIds = collectForgeDagSnapshotIds(targetDagId, params.dagHistory, params.dagState);
  params.streamStore.evictSnapshots(
    dagSnapshotIds
      .map((raw) => safeParseSnapshotId(raw))
      .filter((id): id is SnapshotId => id !== null),
  );
  void abortForgeDagBeforeDeleteAndPurge({
    client: params.client,
    workspaceId: params.activeWorkspace?.workspaceId,
    gatewayOnline: params.gatewayHealth !== 'offline',
    dagRunId: targetDagId,
    dagRunHistory: params.dagRunHistory,
    dagRun: params.dagRun,
    submissionRegistry: params.submissionRegistry,
    purgeSnapshots: () =>
      purgeSnapshotIdsFireAndForget({
        client: params.client,
        workspaceId: params.activeWorkspace?.workspaceId,
        rawSnapshotIds: dagSnapshotIds,
      }),
  });
  params.setDagHistory((prev) => {
    const next = prev.filter((d) => d.dagRunId !== targetDagId && d.goalId !== targetDagId);
    params.setActiveDagRunId((curr) =>
      curr === targetDagId ? (next.at(0)?.dagRunId ?? null) : curr,
    );
    return next;
  });
  params.setDagState((prev) => {
    if (
      prev.kind === 'found' &&
      (prev.goalId === targetDagId || `dag-${prev.goalId}` === targetDagId)
    ) {
      params.setSelectedNodeId(null);
      return { kind: 'none' };
    }
    return prev;
  });
}

export function deleteOrchestrationDagRunAction(params: {
  readonly targetDagRunId: string;
  readonly client: GatewayClient;
  readonly activeWorkspace: WorkspaceRecord | null;
  readonly gatewayHealth: GatewayHealthTone;
  readonly dagRunHistory: readonly DagRunView[];
  readonly dagRun: DagRunView | null;
  readonly submissionRegistry: ThreadSubmissionRegistry;
  readonly streamStore: StreamBufferStore;
  readonly consoleItemMetaByKeyRef: RefObject<Map<string, ConsoleItemMeta>>;
  readonly setDagRunHistory: Dispatch<SetStateAction<readonly DagRunView[]>>;
  readonly setDagRun: Dispatch<SetStateAction<DagRunView | null>>;
}): void {
  const { targetDagRunId } = params;
  params.consoleItemMetaByKeyRef.current.delete(`dag:${targetDagRunId}`);
  params.consoleItemMetaByKeyRef.current.delete(`thread:exec-${targetDagRunId}`);
  const deletedRun =
    params.dagRun?.dagRunId === targetDagRunId
      ? params.dagRun
      : params.dagRunHistory.find((item) => item.dagRunId === targetDagRunId);
  params.streamStore.evictSnapshots(collectDagRunSnapshotIds(deletedRun));
  const resolvedWorkspaceId = resolveWorkspaceIdForDagRun(
    targetDagRunId,
    params.dagRun,
    params.dagRunHistory,
    params.activeWorkspace?.workspaceId,
  );
  void abortOrchestrationDagRunBeforeDeleteAndPurge({
    client: params.client,
    workspaceId: resolvedWorkspaceId,
    gatewayOnline: params.gatewayHealth !== 'offline',
    dagRunId: targetDagRunId,
    dagRunHistory: params.dagRunHistory,
    dagRun: params.dagRun,
    submissionRegistry: params.submissionRegistry,
  }).finally(() => {
    if (params.gatewayHealth !== 'offline') {
      hardDeleteDagRunFireAndForget(params.client, resolvedWorkspaceId, targetDagRunId);
    }
  });
  params.setDagRunHistory((prev) => {
    const next = prev.filter((r) => r.dagRunId !== targetDagRunId);
    params.setDagRun((curr) =>
      curr?.dagRunId === targetDagRunId ? (next.at(0) ?? null) : curr,
    );
    return next;
  });
}

export function deleteThreadAction(params: {
  readonly thread: ThreadSummary;
  readonly client: GatewayClient;
  readonly activeWorkspace: WorkspaceRecord | null;
  readonly activeThreadId: string | null;
  readonly gatewayHealth: GatewayHealthTone;
  readonly dagRunHistory: readonly DagRunView[];
  readonly dagRun: DagRunView | null;
  readonly submissionRegistry: ThreadSubmissionRegistry;
  readonly consoleItemMetaByKeyRef: RefObject<Map<string, ConsoleItemMeta>>;
  readonly selectedDiscussionIdRef: RefObject<string | null>;
  readonly activeThreadIdRef: RefObject<string | null>;
  readonly centerViewRef: RefObject<RailDestination>;
  readonly setDiscussionSessions: Dispatch<SetStateAction<readonly DiscussionSessionSnapshot[]>>;
  readonly setDraftThreads: Dispatch<SetStateAction<readonly DraftThreadTurn[]>>;
  readonly setThreadsByWorkspace: Dispatch<
    SetStateAction<ReadonlyMap<string, readonly ThreadSummary[]>>
  >;
  readonly setDagRunHistory: Dispatch<SetStateAction<readonly DagRunView[]>>;
  readonly setDagRun: Dispatch<SetStateAction<DagRunView | null>>;
  readonly setActiveThreadId: Dispatch<SetStateAction<string | null>>;
  readonly setDagStudioOpen: Dispatch<SetStateAction<boolean>>;
  readonly setWorkspacePaneOpen: Dispatch<SetStateAction<boolean>>;
  readonly setDiscussionSessionNonce: Dispatch<SetStateAction<number>>;
  readonly setCenterView: Dispatch<SetStateAction<RailDestination>>;
}): void {
  const { thread } = params;
  const executionThread = isExecutionThread(thread);
  params.consoleItemMetaByKeyRef.current.delete(`thread:${thread.id}`);
  if (executionThread && thread.dagRunId !== null) {
    params.consoleItemMetaByKeyRef.current.delete(`dag:${thread.dagRunId}`);
    params.consoleItemMetaByKeyRef.current.delete(`thread:exec-${thread.dagRunId}`);
  }
  const resolvedWorkspaceId = thread.workspaceId || params.activeWorkspace?.workspaceId;
  void abortOrchestrationDagRunBeforeDeleteAndPurge({
    client: params.client,
    workspaceId: resolvedWorkspaceId,
    gatewayOnline: params.gatewayHealth !== 'offline',
    dagRunId: thread.dagRunId,
    threadId: thread.id,
    dagRunHistory: params.dagRunHistory,
    dagRun: params.dagRun,
    submissionRegistry: params.submissionRegistry,
  }).finally(() => {
    if (executionThread && thread.dagRunId !== null && params.gatewayHealth !== 'offline') {
      hardDeleteDagRunFireAndForget(params.client, resolvedWorkspaceId, thread.dagRunId);
    }
  });
  if (params.selectedDiscussionIdRef.current === thread.id) {
    params.selectedDiscussionIdRef.current = null;
  }
  params.setDiscussionSessions((prev) => {
    const filtered = prev.filter((s) => s.sessionId !== thread.id);
    if (!executionThread || thread.parentThreadId === undefined) return filtered;
    const removedIds = new Set<string>(
      thread.dagRunId !== null ? [thread.id, thread.dagRunId] : [thread.id],
    );
    return clearPlanLaunchesInSessions(filtered, thread.parentThreadId, undefined, removedIds);
  });
  const matchesDeleted = (id: string, dagRunId: string | null | undefined): boolean =>
    id === thread.id ||
    (executionThread && thread.dagRunId !== null && dagRunId === thread.dagRunId);
  params.setDraftThreads((prev) => prev.filter((d) => !matchesDeleted(d.threadId, d.dagRunId)));
  params.setThreadsByWorkspace((prev) => {
    const next = new Map(prev);
    for (const [wsId, list] of next.entries()) {
      next.set(wsId, list.filter((t) => !matchesDeleted(t.id, t.dagRunId)));
    }
    return next;
  });
  if (executionThread && thread.dagRunId !== null) {
    const targetDagRunId = thread.dagRunId;
    params.setDagRunHistory((prev) => {
      const next = prev.filter((r) => r.dagRunId !== targetDagRunId);
      params.setDagRun((curr) =>
        curr?.dagRunId === targetDagRunId ? (next.at(0) ?? null) : curr,
      );
      return next;
    });
  }
  if (params.activeThreadId === thread.id) {
    params.activeThreadIdRef.current = null;
    params.setActiveThreadId(null);
    params.setDagStudioOpen(false);
    params.setWorkspacePaneOpen(false);
    if (thread.kind === 'discussion') {
      params.setDiscussionSessionNonce((prev) => prev + 1);
    } else {
      params.centerViewRef.current = 'empty';
      params.setCenterView('empty');
    }
  }
  if (thread.kind === 'discussion') {
    void params.client.deleteDiscussion(thread.id).catch(() => undefined);
    return;
  }
  if (!executionThread && !thread.id.startsWith('exec-')) {
    void params.client.deleteConsoleChatThread(thread.id).catch(() => undefined);
  }
}

export async function refreshDagRunForThreadAction(params: {
  readonly workspace: WorkspaceRecord;
  readonly rawRunId: string;
  readonly bindObservableStreams: boolean;
  readonly selectAsActiveRun?: boolean | undefined;
  readonly client: GatewayClient;
  readonly profilesRef: RefObject<readonly AgentProfileView[]>;
  readonly consoleItemMetaByKeyRef: RefObject<Map<string, ConsoleItemMeta>>;
  readonly refreshProfiles: () => Promise<readonly AgentProfileView[]>;
  readonly setDagRunHistory: Dispatch<SetStateAction<readonly DagRunView[]>>;
  readonly setDagRun: Dispatch<SetStateAction<DagRunView | null>>;
  readonly setSelectedDagMemberId: Dispatch<SetStateAction<string | null>>;
  readonly setSelectedSnapshotId: Dispatch<SetStateAction<SnapshotId | null>>;
  readonly openMemberStreamIfReady: (
    workspaceId: WorkspaceId,
    member: DagRunMemberView,
    bindAsDagNode: boolean,
  ) => void;
}): Promise<void> {
  const parsedRunId = safeParseDagRunId(params.rawRunId);
  if (parsedRunId === null) return;
  try {
    const [inspection, eventsPage] = await Promise.all([
      params.client.inspectDagRun(params.workspace.workspaceId, parsedRunId),
      params.client
        .listDagRunEvents(params.workspace.workspaceId, parsedRunId, { limit: 128 })
        .catch(() => ({ events: [], nextAfterSeq: null, hasMore: false })),
    ]);
    const effectiveProfiles = await resolveAuthoritativeProfilesForMembers({
      client: params.client,
      members: inspection.members,
      knownProfiles: params.profilesRef.current,
      refreshProfiles: params.refreshProfiles,
    });
    const baseMapped = mapDagRunInspection(inspection, eventsPage.events, effectiveProfiles, null);
    const dagMeta = params.consoleItemMetaByKeyRef.current.get(`dag:${baseMapped.dagRunId}`);
    const mapped: DagRunView =
      dagMeta === undefined
        ? baseMapped
        : {
            ...baseMapped,
            ...(dagMeta.customTitle !== null ? { title: dagMeta.customTitle } : {}),
            ...(dagMeta.isFavorite ? { favorite: true } : {}),
          };
    params.setDagRunHistory((prev) => upsertDagRunInHistory(prev, mapped, true));
    params.setDagRun((prev) =>
      selectDagRunStateAfterRefresh({
        previous: prev,
        incoming: mapped,
        selectAsActiveRun: params.selectAsActiveRun === true,
        mergeMonotonic: mergeDagRunMonotonic,
      }),
    );
    bindWorkingDagRunMemberStreams([mapped], (member) => {
      params.openMemberStreamIfReady(params.workspace.workspaceId, member, true);
    });
    if (params.bindObservableStreams) {
      const preferredMember = pickPreferredObservableMember(
        mapped.members,
        (m) => resolveObservableMemberSnapshotId(m) !== null && m.snapshotFilter !== undefined,
      );
      if (preferredMember !== undefined) {
        const preferredSnapshotId = resolveObservableMemberSnapshotId(preferredMember);
        params.setSelectedDagMemberId(preferredMember.memberId);
        params.setSelectedSnapshotId(
          preferredSnapshotId === null ? null : safeParseSnapshotId(preferredSnapshotId),
        );
        params.openMemberStreamIfReady(params.workspace.workspaceId, preferredMember, true);
      }
    }
  } catch {
    // Keep optimistic / cached state when targeted run refresh is unavailable
  }
}

function resolveThreadWorkspace(
  workspaceId: string,
  workspaces: readonly WorkspaceRecord[],
  setActiveWorkspaceId: Dispatch<SetStateAction<WorkspaceId | null>>,
): WorkspaceRecord | null {
  if (workspaceId.length === 0) return null;
  try {
    const parsedWorkspaceId = parseWorkspaceId(workspaceId);
    const targetWorkspace = workspaces.find((w) => w.workspaceId === parsedWorkspaceId) ?? null;
    if (targetWorkspace !== null) setActiveWorkspaceId(targetWorkspace.workspaceId);
    return targetWorkspace;
  } catch {
    return null;
  }
}

export interface SelectThreadDeps {
  readonly client: GatewayClient;
  readonly gatewayHealth: GatewayHealthTone;
  readonly workspaces: readonly WorkspaceRecord[];
  readonly activeWorkspace: WorkspaceRecord | null;
  readonly activeWorkspaceId: WorkspaceId | null;
  readonly discussionSessions: readonly DiscussionSessionSnapshot[];
  readonly draftThreads: readonly DraftThreadTurn[];
  readonly dagRunHistory: readonly DagRunView[];
  readonly dagRun: DagRunView | null;
  readonly dagState: DagStateView;
  readonly selectedDiscussionIdRef: RefObject<string | null>;
  readonly activeThreadIdRef: RefObject<string | null>;
  readonly centerViewRef: RefObject<RailDestination>;
  readonly discussionRoomRef: RefObject<DiscussionRoomHandle | null>;
  readonly setActiveThreadId: Dispatch<SetStateAction<string | null>>;
  readonly setActiveWorkspaceId: Dispatch<SetStateAction<WorkspaceId | null>>;
  readonly setDagStudioOpen: Dispatch<SetStateAction<boolean>>;
  readonly setWorkspacePaneOpen: Dispatch<SetStateAction<boolean>>;
  readonly setCenterView: Dispatch<SetStateAction<RailDestination>>;
  readonly setExecutionMode: Dispatch<SetStateAction<ComposerExecutionMode>>;
  readonly setSelectedNodeId: Dispatch<SetStateAction<string | null>>;
  readonly setSelectedSnapshotId: Dispatch<SetStateAction<SnapshotId | null>>;
  readonly setSelectedDagMemberId: Dispatch<SetStateAction<string | null>>;
  readonly setActiveDagRunId: Dispatch<SetStateAction<string | null>>;
  readonly setDagRun: Dispatch<SetStateAction<DagRunView | null>>;
  readonly handleDiscussionSessionChange: (snapshot: DiscussionSessionSnapshot) => void;
  readonly openMemberStreamIfReady: (
    workspaceId: WorkspaceId,
    member: DagRunMemberView,
    bindAsDagNode: boolean,
  ) => void;
  readonly refreshDagRunForThread: (
    workspace: WorkspaceRecord,
    rawRunId: string,
    bindObservableStreams: boolean,
    selectAsActiveRun?: boolean,
  ) => Promise<void>;
  readonly loadForgeDagForWorkspace: (
    workspace: WorkspaceRecord,
    preferredGoalId: string | null,
  ) => Promise<void>;
}

function selectDiscussionThread(deps: SelectThreadDeps, thread: ThreadSummary): void {
  const matchedSession = deps.discussionSessions.find((item) => item.sessionId === thread.id) ?? null;
  deps.selectedDiscussionIdRef.current = thread.id;
  deps.activeThreadIdRef.current = thread.id;
  deps.centerViewRef.current = 'discussion';
  deps.setActiveThreadId(thread.id);
  deps.setDagStudioOpen(false);
  deps.setWorkspacePaneOpen(false);
  deps.setCenterView('discussion');
  resolveThreadWorkspace(thread.workspaceId, deps.workspaces, deps.setActiveWorkspaceId);
  if (matchedSession !== null) {
    deps.discussionRoomRef.current?.restoreSession(matchedSession);
  }
  const needsFullFetch =
    matchedSession === null ||
    matchedSession.requestId !== thread.id ||
    matchedSession.compactions === undefined;
  if (deps.gatewayHealth === 'online' && needsFullFetch) {
    const targetSessionId = thread.id;
    void deps.client
      .getDiscussion(targetSessionId)
      .then((session) => {
        const fullSnapshot = discussionResponseToSnapshot(session);
        deps.handleDiscussionSessionChange(fullSnapshot);
        if (deps.selectedDiscussionIdRef.current === targetSessionId) {
          deps.discussionRoomRef.current?.restoreSession(fullSnapshot);
        }
      })
      .catch(() => undefined);
  }
}

function bindCachedDagRunMemberStream(
  deps: SelectThreadDeps,
  dagWorkspace: WorkspaceRecord,
  dagRunId: string,
): void {
  const matchedDagRun = deps.dagRunHistory.find((r) => r.dagRunId === dagRunId);
  if (matchedDagRun !== undefined && matchedDagRun.members.length > 0) {
    const observable = pickPreferredObservableMember(
      matchedDagRun.members,
      (m) => resolveObservableMemberSnapshotId(m) !== null && m.snapshotFilter !== undefined,
    );
    if (observable !== undefined) {
      const observableSnapshotId = resolveObservableMemberSnapshotId(observable);
      deps.setSelectedDagMemberId(observable.memberId);
      deps.setSelectedSnapshotId(
        observableSnapshotId === null ? null : safeParseSnapshotId(observableSnapshotId),
      );
      if (deps.gatewayHealth === 'online') {
        deps.openMemberStreamIfReady(dagWorkspace.workspaceId, observable, true);
      }
    }
  }
  if (deps.gatewayHealth === 'online') {
    void deps.refreshDagRunForThread(dagWorkspace, dagRunId, true, true);
  }
}

function selectDagExecutionThread(
  deps: SelectThreadDeps,
  thread: ThreadSummary,
  targetWorkspace: WorkspaceRecord | null,
): void {
  deps.setExecutionMode('dag');
  deps.setCenterView('thread');
  deps.setDagStudioOpen(true);
  deps.setWorkspacePaneOpen(false);
  deps.setSelectedNodeId(null);
  deps.setSelectedSnapshotId(null);
  if (thread.goalId !== null) deps.setActiveDagRunId(`dag-${thread.goalId}`);
  else if (thread.dagRunId !== null) deps.setActiveDagRunId(`dag-run-${thread.dagRunId}`);

  const dagWorkspace = targetWorkspace ?? deps.activeWorkspace;
  if (thread.dagRunId !== null && dagWorkspace !== null && !dagWorkspace.isLocalDraft) {
    bindCachedDagRunMemberStream(deps, dagWorkspace, thread.dagRunId);
  }
  const shouldReloadForgeDag =
    thread.goalId !== null
      ? deps.dagState.kind !== 'found' || deps.dagState.goalId !== thread.goalId
      : thread.dagRunId === null &&
        (deps.dagState.kind !== 'found' ||
          (targetWorkspace !== null && targetWorkspace.workspaceId !== deps.activeWorkspaceId));
  if (
    dagWorkspace !== null &&
    !dagWorkspace.isLocalDraft &&
    deps.gatewayHealth === 'online' &&
    shouldReloadForgeDag
  ) {
    void deps.loadForgeDagForWorkspace(dagWorkspace, thread.goalId);
  }
}

export function selectThreadAction(deps: SelectThreadDeps, thread: ThreadSummary): void {
  if (thread.kind === 'discussion') {
    selectDiscussionThread(deps, thread);
    return;
  }
  deps.selectedDiscussionIdRef.current = null;
  deps.activeThreadIdRef.current = thread.id;
  deps.centerViewRef.current = 'thread';
  deps.setActiveThreadId(thread.id);
  const executionThread = isExecutionThread(thread);
  const draftHasActiveDispatch =
    deps.draftThreads.find((d) => d.threadId === thread.id)?.awaitingReply === true;
  const targetWorkspace = resolveThreadWorkspace(
    thread.workspaceId,
    deps.workspaces,
    deps.setActiveWorkspaceId,
  );

  if (thread.dagRunId !== null) {
    const matchedDagRun = deps.dagRunHistory.find((r) => r.dagRunId === thread.dagRunId);
    if (matchedDagRun !== undefined) deps.setDagRun(matchedDagRun);
  }

  const isDagThread =
    executionThread &&
    (thread.goalId !== null || thread.dagRunId !== null || draftHasActiveDispatch);
  if (isDagThread) {
    selectDagExecutionThread(deps, thread, targetWorkspace);
    return;
  }

  deps.setDagStudioOpen(false);
  deps.setCenterView('thread');
  if (executionThread) {
    deps.setWorkspacePaneOpen(false);
    return;
  }
  if (deps.dagState.kind === 'found' || deps.dagRun !== null) {
    deps.setWorkspacePaneOpen(true);
  }
}

function findNodeMemberAndCardSnapshot(
  nodeId: string,
  allDagRuns: readonly DagRunView[],
  draftThreads: readonly DraftThreadTurn[],
): { readonly matchedMember: DagRunMemberView | undefined; readonly cardSnapshotId: SnapshotId | null } {
  for (const candidateRun of allDagRuns) {
    const found = candidateRun.members.find((m) => m.memberId === nodeId);
    if (found !== undefined) return { matchedMember: found, cardSnapshotId: null };
  }
  for (const draft of draftThreads) {
    for (const msg of draft.messages ?? []) {
      const foundAgent = msg.orchestrationCard?.agents.find((a) => a.agentId === nodeId);
      if (foundAgent?.snapshotId !== undefined) {
        return { matchedMember: undefined, cardSnapshotId: foundAgent.snapshotId };
      }
    }
  }
  return { matchedMember: undefined, cardSnapshotId: null };
}

export function selectDagNodeAction(params: {
  readonly nodeId: string;
  readonly dagStudioOpen: boolean;
  readonly dagRun: DagRunView | null;
  readonly dagRunHistory: readonly DagRunView[];
  readonly draftThreads: readonly DraftThreadTurn[];
  readonly projectedWaveDag: ProjectedWaveDagResult | null;
  readonly activeWorkspace: WorkspaceRecord | null;
  readonly gatewayHealth: GatewayHealthTone;
  readonly client: GatewayClient;
  readonly streamStore: StreamBufferStore;
  readonly setSelectedNodeId: Dispatch<SetStateAction<string | null>>;
  readonly setCenterView: Dispatch<SetStateAction<RailDestination>>;
  readonly setSelectedDagMemberId: Dispatch<SetStateAction<string | null>>;
  readonly setSelectedSnapshotId: Dispatch<SetStateAction<SnapshotId | null>>;
}): void {
  const { nodeId } = params;
  params.setSelectedNodeId(nodeId);
  if (!params.dagStudioOpen) params.setCenterView('thread');
  const parsedNodeId = safeParseNodeId(nodeId);
  const boundEntry =
    parsedNodeId !== null ? params.streamStore.getBufferForNode(parsedNodeId) : undefined;
  const allDagRuns =
    params.dagRun !== null ? [params.dagRun, ...params.dagRunHistory] : params.dagRunHistory;
  const { matchedMember, cardSnapshotId } = findNodeMemberAndCardSnapshot(
    nodeId,
    allDagRuns,
    params.draftThreads,
  );
  if (matchedMember !== undefined || cardSnapshotId !== null) {
    params.setSelectedDagMemberId(nodeId);
  }
  const rawMemberSnapshotId = resolveObservableMemberSnapshotId(matchedMember);
  const memberSnapshotId =
    rawMemberSnapshotId === null ? null : safeParseSnapshotId(rawMemberSnapshotId);
  params.setSelectedSnapshotId(memberSnapshotId ?? cardSnapshotId ?? boundEntry?.snapshotId ?? null);

  const restorableTarget = resolveRestorableDagNodeTarget({
    nodeId,
    projectedWaveDag: params.projectedWaveDag,
    dagRuns: allDagRuns,
    fallbackWorkspaceId: params.activeWorkspace?.workspaceId,
  });
  if (restorableTarget !== null && params.gatewayHealth === 'online') {
    params.streamStore.ensureStream({
      client: params.client,
      workspaceId: restorableTarget.workspaceId,
      snapshotId: restorableTarget.snapshotId,
      filter: restorableTarget.filter,
      ...(restorableTarget.nodeId !== undefined ? { nodeId: restorableTarget.nodeId } : {}),
    });
  }
}
