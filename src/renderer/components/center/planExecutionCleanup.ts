import { isDagRunOpenState } from '../../../shared/executionContracts';
import { parseDagRunId, parseWorkspaceId, type WorkspaceId } from '../../../shared/ids';
import type { GatewayClient } from '../../api/gatewayClient';
import { purgeDagRunSnapshotsFireAndForget } from '../../api/snapshotOutputHelpers';
import type { ConsoleItemMeta, DiscussionPlanHistoryItem } from '../../api/types';
import type { DagRunView, ThreadSummary } from '../types/uiModels';
import type { ThreadSubmissionRegistry } from './threadSubmissionRegistry';

export interface DeleteAbortCleanupClient {
  readonly abortDagRun?:
    | ((workspaceId: WorkspaceId, dagRunId: ReturnType<typeof parseDagRunId>) => Promise<unknown>)
    | undefined;
  readonly purgeExecutionSnapshots?: GatewayClient['purgeExecutionSnapshots'] | undefined;
}

export interface ReplaceableDraftThread {
  readonly threadId: string;
  readonly parentThreadId?: string | undefined;
  readonly executionMode?: 'dag' | undefined;
  readonly dagRunId?: string | null | undefined;
}

export interface SessionWithPlanHistory {
  readonly sessionId: string;
  readonly planHistory?: readonly DiscussionPlanHistoryItem[] | undefined;
}

function tryParseDagRunId(raw: string): ReturnType<typeof parseDagRunId> | null {
  try {
    return parseDagRunId(raw);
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
  dagRunIds: ReadonlySet<string>,
  threadIds: ReadonlySet<string>,
): boolean {
  if (draft.executionMode === undefined) {
    return false;
  }
  if (draft.parentThreadId === sessionId || threadIds.has(draft.threadId)) {
    return true;
  }
  return (
    draft.dagRunId !== undefined &&
    draft.dagRunId !== null &&
    dagRunIds.has(draft.dagRunId)
  );
}

function isMatchingWorkspaceExecution(
  thread: ThreadSummary,
  sessionId: string,
  dagRunIds: ReadonlySet<string>,
  threadIds: ReadonlySet<string>,
): boolean {
  if (thread.kind !== 'execution') {
    return false;
  }
  if (thread.parentThreadId === sessionId || threadIds.has(thread.id)) {
    return true;
  }
  return thread.dagRunId !== null && dagRunIds.has(thread.dagRunId);
}

export function collectPriorSessionExecutionIds(params: {
  readonly sessionId: string;
  readonly explicitRunIds: readonly string[];
  readonly explicitThreadIds: readonly string[];
  readonly draftThreads: readonly ReplaceableDraftThread[];
  readonly threadsByWorkspace: ReadonlyMap<string, readonly ThreadSummary[]>;
}): {
  readonly dagRunIds: ReadonlySet<string>;
  readonly threadIds: ReadonlySet<string>;
} {
  const dagRunIds = new Set<string>();
  const threadIds = new Set<string>(params.explicitThreadIds);

  for (const rawId of params.explicitRunIds) {
    if (tryParseDagRunId(rawId) !== null) {
      dagRunIds.add(rawId);
      threadIds.add(`exec-${rawId}`);
    } else {
      threadIds.add(rawId);
    }
  }

  for (const draft of params.draftThreads) {
    if (!isMatchingDraftExecution(draft, params.sessionId, dagRunIds, threadIds)) {
      continue;
    }
    threadIds.add(draft.threadId);
    if (draft.dagRunId !== undefined && draft.dagRunId !== null) {
      dagRunIds.add(draft.dagRunId);
      threadIds.add(`exec-${draft.dagRunId}`);
    }
  }

  for (const list of params.threadsByWorkspace.values()) {
    for (const thread of list) {
      if (!isMatchingWorkspaceExecution(thread, params.sessionId, dagRunIds, threadIds)) {
        continue;
      }
      threadIds.add(thread.id);
      if (thread.dagRunId !== null) {
        dagRunIds.add(thread.dagRunId);
      }
    }
  }

  return { dagRunIds, threadIds };
}

async function abortLiveDagRuns(params: {
  readonly client: DeleteAbortCleanupClient;
  readonly workspaceId: WorkspaceId;
  readonly dagRunIds: ReadonlySet<string>;
  readonly dagRunHistory: readonly DagRunView[];
  readonly dagRun: DagRunView | null;
}): Promise<void> {
  if (typeof params.client.abortDagRun !== 'function') {
    return;
  }
  const abortPromises: Promise<unknown>[] = [];
  for (const rid of params.dagRunIds) {
    const parsedRunId = tryParseDagRunId(rid);
    if (parsedRunId === null) {
      continue;
    }
    const matched =
      (params.dagRun?.dagRunId === rid ? params.dagRun : undefined) ??
      params.dagRunHistory.find((item) => item.dagRunId === rid);
    const maybeLive = matched === undefined || isDagRunOpenState(matched.state);
    if (maybeLive) {
      abortPromises.push(
        params.client.abortDagRun(params.workspaceId, parsedRunId).catch(() => undefined),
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
  readonly itemKind: 'dag' | 'thread';
  readonly itemId: string;
  readonly fallbackWorkspaceId: string;
  readonly parentSessionId: string;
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
    execution_mode: 'dag',
  });
  if (params.gatewayOnline && typeof params.client.upsertConsoleItemMetadata === 'function') {
    void params.client
      .upsertConsoleItemMetadata({
        itemKind: params.itemKind,
        itemId: params.itemId,
        workspaceId: resolvedWorkspaceId,
        isDeleted: true,
        execution_mode: 'dag',
      })
      .catch(() => undefined);
  }
}

export async function abortAndPersistDeletedExecutions(params: {
  readonly client: GatewayClient;
  readonly workspaceId: WorkspaceId | null;
  readonly gatewayOnline: boolean;
  readonly parentSessionId: string;
  readonly dagRunIds: ReadonlySet<string>;
  readonly threadIds: ReadonlySet<string>;
  readonly dagRunHistory: readonly DagRunView[];
  readonly dagRun: DagRunView | null;
  readonly metaByKey: Map<string, ConsoleItemMeta>;
  readonly dismissedDagRunIds: Set<string>;
  readonly dismissedThreadIds: Set<string>;
  readonly nowMs: number;
}): Promise<void> {
  for (const tid of params.threadIds) {
    params.dismissedThreadIds.add(tid);
  }
  for (const rid of params.dagRunIds) {
    params.dismissedDagRunIds.add(rid);
    params.dismissedThreadIds.add(`exec-${rid}`);
  }

  if (params.gatewayOnline && params.workspaceId !== null) {
    await abortLiveDagRuns({
      client: params.client,
      workspaceId: params.workspaceId,
      dagRunIds: params.dagRunIds,
      dagRunHistory: params.dagRunHistory,
      dagRun: params.dagRun,
    });
  }

  const fallbackWorkspaceId = params.workspaceId ?? '';
  for (const rid of params.dagRunIds) {
    persistDeletedItemEntry({
      client: params.client,
      gatewayOnline: params.gatewayOnline,
      metaByKey: params.metaByKey,
      itemKind: 'dag',
      itemId: rid,
      fallbackWorkspaceId,
      parentSessionId: params.parentSessionId,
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
      nowMs: params.nowMs,
    });
  }
}

export function pruneDraftThreadsByRemovedIds<TDraft extends ReplaceableDraftThread>(
  drafts: readonly TDraft[],
  dagRunIds: ReadonlySet<string>,
  threadIds: ReadonlySet<string>,
): readonly TDraft[] {
  return drafts.filter(
    (d) =>
      !threadIds.has(d.threadId) &&
      !(d.dagRunId !== undefined && d.dagRunId !== null && dagRunIds.has(d.dagRunId)),
  );
}

export function pruneWorkspaceThreadsByRemovedIds(
  prev: ReadonlyMap<string, readonly ThreadSummary[]>,
  dagRunIds: ReadonlySet<string>,
  threadIds: ReadonlySet<string>,
): Map<string, readonly ThreadSummary[]> {
  const next = new Map(prev);
  for (const [wsId, list] of next.entries()) {
    next.set(
      wsId,
      list.filter(
        (t) => !threadIds.has(t.id) && !(t.dagRunId !== null && dagRunIds.has(t.dagRunId)),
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

/**
 * Aborts any matching local execution controller synchronously, awaits backend `abortDagRun`
 * for live runs (`ACTIVE`/`CONVERGING`), and only then purges execution snapshots.
 */
export async function abortOrchestrationDagRunBeforeDeleteAndPurge(params: {
  readonly client: DeleteAbortCleanupClient;
  readonly workspaceId: string | null | undefined;
  readonly gatewayOnline: boolean;
  readonly dagRunId: string | null | undefined;
  readonly threadId?: string | null | undefined;
  readonly dagRunHistory: readonly DagRunView[];
  readonly dagRun: DagRunView | null;
  readonly submissionRegistry: ThreadSubmissionRegistry;
  readonly purgeSnapshots?: () => void;
}): Promise<void> {
  params.submissionRegistry.abortMatching({
    threadId: params.threadId,
    dagRunId: params.dagRunId,
  });

  const parsedWorkspaceId = tryParseWorkspaceId(params.workspaceId);
  if (
    params.gatewayOnline &&
    parsedWorkspaceId !== null &&
    params.dagRunId !== undefined &&
    params.dagRunId !== null
  ) {
    await abortLiveDagRuns({
      client: params.client,
      workspaceId: parsedWorkspaceId,
      dagRunIds: new Set([params.dagRunId]),
      dagRunHistory: params.dagRunHistory,
      dagRun: params.dagRun,
    });
  }

  if (params.purgeSnapshots !== undefined) {
    params.purgeSnapshots();
    return;
  }
  purgeDagRunSnapshotsFireAndForget({
    client: params.client,
    workspaceId: params.workspaceId,
    dagRunId: params.dagRunId,
  });
}

/**
 * Aborts any matching local Forge Goal DAG submission (and linked DAG run if active)
 * before purging snapshot artifacts for the deleted Forge DAG item.
 */
export async function abortForgeDagBeforeDeleteAndPurge(params: {
  readonly client: DeleteAbortCleanupClient;
  readonly workspaceId: string | null | undefined;
  readonly gatewayOnline: boolean;
  readonly dagRunId: string;
  readonly dagRunHistory: readonly DagRunView[];
  readonly dagRun: DagRunView | null;
  readonly submissionRegistry: ThreadSubmissionRegistry;
  readonly purgeSnapshots: () => void;
}): Promise<void> {
  const abortedEntries = params.submissionRegistry.abortMatching({
    dagRunId: params.dagRunId,
  });
  const matchedRunIds = new Set<string>();
  for (const entry of abortedEntries) {
    if (entry.dagRunId !== null) {
      matchedRunIds.add(entry.dagRunId);
    }
  }
  const parsedWorkspaceId = tryParseWorkspaceId(params.workspaceId);
  if (params.gatewayOnline && parsedWorkspaceId !== null && matchedRunIds.size > 0) {
    await abortLiveDagRuns({
      client: params.client,
      workspaceId: parsedWorkspaceId,
      dagRunIds: matchedRunIds,
      dagRunHistory: params.dagRunHistory,
      dagRun: params.dagRun,
    });
  }
  params.purgeSnapshots();
}
