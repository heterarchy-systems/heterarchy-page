import { parseSwarmRunId, parseWorkspaceId, type WorkspaceId } from '../../../shared/ids';
import type { GatewayClient } from '../../api/gatewayClient';
import { purgeSwarmRunSnapshotsFireAndForget } from '../../api/snapshotOutputHelpers';
import type { ConsoleItemMeta, DiscussionPlanHistoryItem } from '../../api/types';
import type { SwarmRunView, ThreadSummary } from '../types/uiModels';

export interface ActiveFrontendRunHandle {
  readonly threadId: string;
  readonly swarmRunId: string | null;
  readonly goalId: string | null;
}

export interface DeleteAbortCleanupClient {
  readonly abortSwarmRun?:
    | ((workspaceId: WorkspaceId, swarmRunId: ReturnType<typeof parseSwarmRunId>) => Promise<unknown>)
    | undefined;
  readonly purgeExecutionSnapshots?: GatewayClient['purgeExecutionSnapshots'] | undefined;
}

export interface ReplaceableDraftThread {
  readonly threadId: string;
  readonly parentThreadId?: string | undefined;
  readonly executionMode?: 'dag' | 'swarm' | undefined;
  readonly swarmRunId?: string | null | undefined;
}

export interface SessionWithPlanHistory {
  readonly sessionId: string;
  readonly planHistory?: readonly DiscussionPlanHistoryItem[] | undefined;
}

function tryParseSwarmRunId(raw: string): ReturnType<typeof parseSwarmRunId> | null {
  try {
    return parseSwarmRunId(raw);
  } catch {
    return null;
  }
}

export function clearPlanLaunchesInSessions<TSession extends SessionWithPlanHistory>(
  sessions: readonly TSession[],
  sessionId: string,
  planId: string | undefined,
  removedRunIds: ReadonlySet<string>,
): readonly TSession[] {
  return sessions.map((session) => {
    if (session.sessionId !== sessionId || session.planHistory === undefined) {
      return session;
    }
    const updatedHistory = session.planHistory.map((item) => {
      const isTargetPlan = planId === undefined || item.planId === planId;
      if (!isTargetPlan && !item.launches.some((launch) => removedRunIds.has(launch.runId))) {
        return item;
      }
      return {
        ...item,
        launches: isTargetPlan
          ? []
          : item.launches.filter((launch) => !removedRunIds.has(launch.runId)),
      };
    });
    return { ...session, planHistory: updatedHistory };
  });
}

function isMatchingDraftExecution(
  draft: ReplaceableDraftThread,
  sessionId: string,
  swarmRunIds: ReadonlySet<string>,
  threadIds: ReadonlySet<string>,
): boolean {
  if (draft.executionMode === undefined) {
    return false;
  }
  if (draft.parentThreadId === sessionId || threadIds.has(draft.threadId)) {
    return true;
  }
  return (
    draft.swarmRunId !== undefined &&
    draft.swarmRunId !== null &&
    swarmRunIds.has(draft.swarmRunId)
  );
}

function isMatchingWorkspaceExecution(
  thread: ThreadSummary,
  sessionId: string,
  swarmRunIds: ReadonlySet<string>,
  threadIds: ReadonlySet<string>,
): boolean {
  if (thread.kind !== 'execution') {
    return false;
  }
  if (thread.parentThreadId === sessionId || threadIds.has(thread.id)) {
    return true;
  }
  return thread.swarmRunId !== null && swarmRunIds.has(thread.swarmRunId);
}

export function collectPriorSessionExecutionIds(params: {
  readonly sessionId: string;
  readonly explicitRunIds: readonly string[];
  readonly explicitThreadIds: readonly string[];
  readonly draftThreads: readonly ReplaceableDraftThread[];
  readonly threadsByWorkspace: ReadonlyMap<string, readonly ThreadSummary[]>;
}): {
  readonly swarmRunIds: ReadonlySet<string>;
  readonly threadIds: ReadonlySet<string>;
} {
  const swarmRunIds = new Set<string>();
  const threadIds = new Set<string>(params.explicitThreadIds);

  for (const rawId of params.explicitRunIds) {
    if (tryParseSwarmRunId(rawId) !== null) {
      swarmRunIds.add(rawId);
      threadIds.add(`exec-${rawId}`);
    } else {
      threadIds.add(rawId);
    }
  }

  for (const draft of params.draftThreads) {
    if (!isMatchingDraftExecution(draft, params.sessionId, swarmRunIds, threadIds)) {
      continue;
    }
    threadIds.add(draft.threadId);
    if (draft.swarmRunId !== undefined && draft.swarmRunId !== null) {
      swarmRunIds.add(draft.swarmRunId);
      threadIds.add(`exec-${draft.swarmRunId}`);
    }
  }

  for (const list of params.threadsByWorkspace.values()) {
    for (const thread of list) {
      if (!isMatchingWorkspaceExecution(thread, params.sessionId, swarmRunIds, threadIds)) {
        continue;
      }
      threadIds.add(thread.id);
      if (thread.swarmRunId !== null) {
        swarmRunIds.add(thread.swarmRunId);
      }
    }
  }

  return { swarmRunIds, threadIds };
}

async function abortLiveSwarmRuns(params: {
  readonly client: DeleteAbortCleanupClient;
  readonly workspaceId: WorkspaceId;
  readonly swarmRunIds: ReadonlySet<string>;
  readonly swarmHistory: readonly SwarmRunView[];
  readonly swarmRun: SwarmRunView | null;
}): Promise<void> {
  if (typeof params.client.abortSwarmRun !== 'function') {
    return;
  }
  const abortPromises: Promise<unknown>[] = [];
  for (const rid of params.swarmRunIds) {
    const parsedRunId = tryParseSwarmRunId(rid);
    if (parsedRunId === null) {
      continue;
    }
    const matched =
      (params.swarmRun?.swarmRunId === rid ? params.swarmRun : undefined) ??
      params.swarmHistory.find((item) => item.swarmRunId === rid);
    const maybeLive =
      matched === undefined || matched.state === 'ACTIVE' || matched.state === 'CONVERGING';
    if (maybeLive) {
      abortPromises.push(
        params.client.abortSwarmRun(params.workspaceId, parsedRunId).catch(() => undefined),
      );
    }
  }
  if (abortPromises.length > 0) {
    await Promise.allSettled(abortPromises);
  }
}

function persistDeletedItemEntry(params: {
  readonly client: GatewayClient;
  readonly gatewayOnline: boolean;
  readonly metaByKey: Map<string, ConsoleItemMeta>;
  readonly itemKind: 'swarm' | 'thread';
  readonly itemId: string;
  readonly fallbackWorkspaceId: string;
  readonly parentSessionId: string;
  readonly executionMode: 'dag' | 'swarm';
  readonly nowMs: number;
}): void {
  const key = `${params.itemKind}:${params.itemId}`;
  const oldMeta = params.metaByKey.get(key);
  const resolvedWorkspaceId = oldMeta?.workspaceId ?? params.fallbackWorkspaceId;
  params.metaByKey.set(key, {
    itemKind: params.itemKind,
    itemId: params.itemId,
    workspaceId: resolvedWorkspaceId,
    customTitle: oldMeta?.customTitle ?? null,
    isFavorite: oldMeta?.isFavorite ?? false,
    isDeleted: true,
    updatedAtMs: params.nowMs,
    parent_item_id: oldMeta?.parent_item_id ?? params.parentSessionId,
    execution_mode: params.executionMode,
  });
  if (params.gatewayOnline && typeof params.client.upsertConsoleItemMetadata === 'function') {
    void params.client
      .upsertConsoleItemMetadata({
        itemKind: params.itemKind,
        itemId: params.itemId,
        workspaceId: resolvedWorkspaceId,
        isDeleted: true,
        execution_mode: params.executionMode,
      })
      .catch(() => undefined);
  }
}

export async function abortAndPersistDeletedExecutions(params: {
  readonly client: GatewayClient;
  readonly workspaceId: WorkspaceId | null;
  readonly gatewayOnline: boolean;
  readonly parentSessionId: string;
  readonly executionMode: 'dag' | 'swarm';
  readonly swarmRunIds: ReadonlySet<string>;
  readonly threadIds: ReadonlySet<string>;
  readonly swarmHistory: readonly SwarmRunView[];
  readonly swarmRun: SwarmRunView | null;
  readonly metaByKey: Map<string, ConsoleItemMeta>;
  readonly dismissedSwarmRunIds: Set<string>;
  readonly dismissedThreadIds: Set<string>;
  readonly nowMs: number;
}): Promise<void> {
  for (const tid of params.threadIds) {
    params.dismissedThreadIds.add(tid);
  }
  for (const rid of params.swarmRunIds) {
    params.dismissedSwarmRunIds.add(rid);
    params.dismissedThreadIds.add(`exec-${rid}`);
  }

  if (params.gatewayOnline && params.workspaceId !== null) {
    await abortLiveSwarmRuns({
      client: params.client,
      workspaceId: params.workspaceId,
      swarmRunIds: params.swarmRunIds,
      swarmHistory: params.swarmHistory,
      swarmRun: params.swarmRun,
    });
  }

  const fallbackWorkspaceId = params.workspaceId ?? '';
  for (const rid of params.swarmRunIds) {
    persistDeletedItemEntry({
      client: params.client,
      gatewayOnline: params.gatewayOnline,
      metaByKey: params.metaByKey,
      itemKind: 'swarm',
      itemId: rid,
      fallbackWorkspaceId,
      parentSessionId: params.parentSessionId,
      executionMode: params.executionMode,
      nowMs: params.nowMs,
    });
  }
  for (const tid of params.threadIds) {
    persistDeletedItemEntry({
      client: params.client,
      gatewayOnline: params.gatewayOnline,
      metaByKey: params.metaByKey,
      itemKind: 'thread',
      itemId: tid,
      fallbackWorkspaceId,
      parentSessionId: params.parentSessionId,
      executionMode: params.executionMode,
      nowMs: params.nowMs,
    });
  }
}

export function pruneDraftThreadsByRemovedIds<TDraft extends ReplaceableDraftThread>(
  drafts: readonly TDraft[],
  swarmRunIds: ReadonlySet<string>,
  threadIds: ReadonlySet<string>,
): readonly TDraft[] {
  return drafts.filter(
    (d) =>
      !threadIds.has(d.threadId) &&
      !(d.swarmRunId !== undefined && d.swarmRunId !== null && swarmRunIds.has(d.swarmRunId)),
  );
}

export function pruneWorkspaceThreadsByRemovedIds(
  prev: ReadonlyMap<string, readonly ThreadSummary[]>,
  swarmRunIds: ReadonlySet<string>,
  threadIds: ReadonlySet<string>,
): Map<string, readonly ThreadSummary[]> {
  const next = new Map(prev);
  for (const [wsId, list] of next.entries()) {
    next.set(
      wsId,
      list.filter(
        (t) => !threadIds.has(t.id) && !(t.swarmRunId !== null && swarmRunIds.has(t.swarmRunId)),
      ),
    );
  }
  return next;
}

function tryParseWorkspaceId(raw: string | null | undefined): WorkspaceId | null {
  if (raw === undefined || raw === null || raw.trim().length === 0) {
    return null;
  }
  try {
    return parseWorkspaceId(raw);
  } catch {
    return null;
  }
}

function matchesActiveGoalId(goalId: string | null, dagRunId: string | null | undefined): boolean {
  if (goalId === null || dagRunId === undefined || dagRunId === null) {
    return false;
  }
  return goalId === dagRunId || `dag-${goalId}` === dagRunId;
}

function matchesActiveFrontendRun(
  active: ActiveFrontendRunHandle | null,
  target: {
    readonly threadId?: string | null | undefined;
    readonly swarmRunId?: string | null | undefined;
    readonly dagRunId?: string | null | undefined;
  },
): boolean {
  if (active === null) {
    return false;
  }
  const matchesSwarm = active.swarmRunId !== null && active.swarmRunId === target.swarmRunId;
  const matchesThread = target.threadId !== undefined && active.threadId === target.threadId;
  return matchesSwarm || matchesThread || matchesActiveGoalId(active.goalId, target.dagRunId);
}

export function abortLocalControllerIfRunMatches(params: {
  readonly activeControllerRef: { current: AbortController | null };
  readonly activeRunRef: { current: ActiveFrontendRunHandle | null };
  readonly onStoppedSubmitting: () => void;
  readonly threadId?: string | null | undefined;
  readonly swarmRunId?: string | null | undefined;
  readonly dagRunId?: string | null | undefined;
}): boolean {
  if (
    params.activeControllerRef.current === null ||
    !matchesActiveFrontendRun(params.activeRunRef.current, params)
  ) {
    return false;
  }
  params.activeControllerRef.current.abort();
  params.activeControllerRef.current = null;
  params.activeRunRef.current = null;
  params.onStoppedSubmitting();
  return true;
}

/**
 * Aborts any matching local execution controller synchronously, awaits backend `abortSwarmRun`
 * for live runs (`ACTIVE`/`CONVERGING`), and only then purges execution snapshots.
 */
export async function abortSwarmRunBeforeDeleteAndPurge(params: {
  readonly client: DeleteAbortCleanupClient;
  readonly workspaceId: string | null | undefined;
  readonly gatewayOnline: boolean;
  readonly swarmRunId: string | null | undefined;
  readonly threadId?: string | null | undefined;
  readonly swarmHistory: readonly SwarmRunView[];
  readonly swarmRun: SwarmRunView | null;
  readonly activeControllerRef: { current: AbortController | null };
  readonly activeRunRef: { current: ActiveFrontendRunHandle | null };
  readonly onStoppedSubmitting: () => void;
  readonly purgeSnapshots?: () => void;
}): Promise<void> {
  abortLocalControllerIfRunMatches({
    activeControllerRef: params.activeControllerRef,
    activeRunRef: params.activeRunRef,
    onStoppedSubmitting: params.onStoppedSubmitting,
    threadId: params.threadId,
    swarmRunId: params.swarmRunId,
  });

  const parsedWorkspaceId = tryParseWorkspaceId(params.workspaceId);
  if (
    params.gatewayOnline &&
    parsedWorkspaceId !== null &&
    params.swarmRunId !== undefined &&
    params.swarmRunId !== null
  ) {
    await abortLiveSwarmRuns({
      client: params.client,
      workspaceId: parsedWorkspaceId,
      swarmRunIds: new Set([params.swarmRunId]),
      swarmHistory: params.swarmHistory,
      swarmRun: params.swarmRun,
    });
  }

  if (params.purgeSnapshots !== undefined) {
    params.purgeSnapshots();
    return;
  }
  purgeSwarmRunSnapshotsFireAndForget({
    client: params.client,
    workspaceId: params.workspaceId,
    swarmRunId: params.swarmRunId,
  });
}

/**
 * Aborts any matching local Forge DAG submission (and linked hybrid Swarm run if active)
 * before purging snapshot artifacts for the deleted DAG run.
 */
export async function abortDagRunBeforeDeleteAndPurge(params: {
  readonly client: DeleteAbortCleanupClient;
  readonly workspaceId: string | null | undefined;
  readonly gatewayOnline: boolean;
  readonly dagRunId: string;
  readonly swarmHistory: readonly SwarmRunView[];
  readonly swarmRun: SwarmRunView | null;
  readonly activeControllerRef: { current: AbortController | null };
  readonly activeRunRef: { current: ActiveFrontendRunHandle | null };
  readonly onStoppedSubmitting: () => void;
  readonly purgeSnapshots: () => void;
}): Promise<void> {
  const matchedHybridRunId = matchesActiveGoalId(
    params.activeRunRef.current?.goalId ?? null,
    params.dagRunId,
  )
    ? (params.activeRunRef.current?.swarmRunId ?? null)
    : null;
  abortLocalControllerIfRunMatches({
    activeControllerRef: params.activeControllerRef,
    activeRunRef: params.activeRunRef,
    onStoppedSubmitting: params.onStoppedSubmitting,
    dagRunId: params.dagRunId,
  });
  const parsedWorkspaceId = tryParseWorkspaceId(params.workspaceId);
  if (params.gatewayOnline && parsedWorkspaceId !== null && matchedHybridRunId !== null) {
    await abortLiveSwarmRuns({
      client: params.client,
      workspaceId: parsedWorkspaceId,
      swarmRunIds: new Set([matchedHybridRunId]),
      swarmHistory: params.swarmHistory,
      swarmRun: params.swarmRun,
    });
  }
  params.purgeSnapshots();
}
