import type { Dispatch, RefObject, SetStateAction } from 'react';
import type { GatewayClient } from '../api/gatewayClient';
import type { DiscussionSessionSnapshot } from '../components/center/DiscussionRoom';
import type { DraftThreadTurn } from '../components/center/scheduledNavigation';
import type {
  DagRunHistoryItem,
  DagRunView,
  ThreadSummary,
} from '../components/types/uiModels';
import { isExecutionThread } from './appContracts';

function normalizeDagRunMetaId(targetDagId: string): string {
  return targetDagId.startsWith('dag-run-')
    ? targetDagId.slice('dag-run-'.length)
    : targetDagId;
}

export function toggleFavoriteDagRunAction(params: {
  readonly targetDagId: string;
  readonly client: GatewayClient;
  readonly setDagHistory: Dispatch<SetStateAction<readonly DagRunHistoryItem[]>>;
  readonly setDagRunHistory?: Dispatch<SetStateAction<readonly DagRunView[]>> | undefined;
  readonly setDagRun?: Dispatch<SetStateAction<DagRunView | null>> | undefined;
}): void {
  const rawRunId = normalizeDagRunMetaId(params.targetDagId);
  let nextFav = true;
  params.setDagHistory((prev) =>
    prev.map((d) => {
      if (d.dagRunId === params.targetDagId || d.goalId === params.targetDagId) {
        nextFav = d.favorite !== true;
        return { ...d, favorite: nextFav };
      }
      return d;
    }),
  );
  params.setDagRunHistory?.((prev) =>
    prev.map((r) => {
      if (r.dagRunId === rawRunId) {
        nextFav = r.favorite !== true;
        return { ...r, favorite: nextFav };
      }
      return r;
    }),
  );
  params.setDagRun?.((prev) =>
    prev !== null && prev.dagRunId === rawRunId ? { ...prev, favorite: nextFav } : prev,
  );
  void params.client
    .upsertConsoleItemMetadata({
      itemKind: 'dag',
      itemId: rawRunId,
      isFavorite: nextFav,
    })
    .catch(() => undefined);
}

export function renameDagRunAction(params: {
  readonly targetDagId: string;
  readonly newTitle: string;
  readonly client: GatewayClient;
  readonly setDagHistory: Dispatch<SetStateAction<readonly DagRunHistoryItem[]>>;
  readonly setDagRunHistory?: Dispatch<SetStateAction<readonly DagRunView[]>> | undefined;
  readonly setDagRun?: Dispatch<SetStateAction<DagRunView | null>> | undefined;
}): void {
  const trimmed = params.newTitle.trim();
  if (trimmed.length === 0) return;
  const rawRunId = normalizeDagRunMetaId(params.targetDagId);
  params.setDagHistory((prev) =>
    prev.map((d) =>
      d.dagRunId === params.targetDagId || d.goalId === params.targetDagId
        ? { ...d, title: trimmed }
        : d,
    ),
  );
  params.setDagRunHistory?.((prev) =>
    prev.map((r) => (r.dagRunId === rawRunId ? { ...r, title: trimmed } : r)),
  );
  params.setDagRun?.((prev) =>
    prev !== null && prev.dagRunId === rawRunId ? { ...prev, title: trimmed } : prev,
  );
  void params.client
    .upsertConsoleItemMetadata({
      itemKind: 'dag',
      itemId: rawRunId,
      customTitle: trimmed,
    })
    .catch(() => undefined);
}

function updateThreadCollections(params: {
  readonly thread: ThreadSummary;
  readonly executionThread: boolean;
  readonly setDiscussionSessions: Dispatch<SetStateAction<readonly DiscussionSessionSnapshot[]>>;
  readonly setDraftThreads: Dispatch<SetStateAction<readonly DraftThreadTurn[]>>;
  readonly setThreadsByWorkspace: Dispatch<
    SetStateAction<ReadonlyMap<string, readonly ThreadSummary[]>>
  >;
  readonly setDagRunHistory: Dispatch<SetStateAction<readonly DagRunView[]>>;
  readonly setDagRun: Dispatch<SetStateAction<DagRunView | null>>;
  readonly patch: { readonly favorite: boolean } | { readonly title: string };
}): void {
  const { thread, executionThread, patch } = params;
  const matchesTarget = (id: string, dagRunId: string | null | undefined): boolean =>
    id === thread.id ||
    (executionThread && thread.dagRunId !== null && dagRunId === thread.dagRunId);

  params.setDiscussionSessions((prev) =>
    prev.map((s) => (s.sessionId === thread.id ? { ...s, ...patch } : s)),
  );
  params.setDraftThreads((prev) =>
    prev.map((d) => (matchesTarget(d.threadId, d.dagRunId) ? { ...d, ...patch } : d)),
  );
  params.setThreadsByWorkspace((prev) => {
    const next = new Map(prev);
    for (const [wsId, list] of next.entries()) {
      next.set(
        wsId,
        list.map((t) => (matchesTarget(t.id, t.dagRunId) ? { ...t, ...patch } : t)),
      );
    }
    return next;
  });
  if (executionThread && thread.dagRunId !== null) {
    const targetDagRunId = thread.dagRunId;
    params.setDagRunHistory((prev) =>
      prev.map((r) => (r.dagRunId === targetDagRunId ? { ...r, ...patch } : r)),
    );
    params.setDagRun((prev) =>
      prev !== null && prev.dagRunId === targetDagRunId ? { ...prev, ...patch } : prev,
    );
  }
}

export function toggleFavoriteThreadAction(params: {
  readonly thread: ThreadSummary;
  readonly client: GatewayClient;
  readonly setDiscussionSessions: Dispatch<SetStateAction<readonly DiscussionSessionSnapshot[]>>;
  readonly setDraftThreads: Dispatch<SetStateAction<readonly DraftThreadTurn[]>>;
  readonly setThreadsByWorkspace: Dispatch<
    SetStateAction<ReadonlyMap<string, readonly ThreadSummary[]>>
  >;
  readonly setDagRunHistory: Dispatch<SetStateAction<readonly DagRunView[]>>;
  readonly setDagRun: Dispatch<SetStateAction<DagRunView | null>>;
  readonly persistNonDiscussionThreadMeta: (
    thread: ThreadSummary,
    patch: { readonly isFavorite?: boolean | undefined },
  ) => void;
}): void {
  const nextFav = params.thread.favorite !== true;
  updateThreadCollections({
    thread: params.thread,
    executionThread: isExecutionThread(params.thread),
    setDiscussionSessions: params.setDiscussionSessions,
    setDraftThreads: params.setDraftThreads,
    setThreadsByWorkspace: params.setThreadsByWorkspace,
    setDagRunHistory: params.setDagRunHistory,
    setDagRun: params.setDagRun,
    patch: { favorite: nextFav },
  });
  if (params.thread.kind === 'discussion') {
    if (typeof params.client.updateDiscussion === 'function') {
      void params.client
        .updateDiscussion(params.thread.id, { title: null, favorite: nextFav })
        .catch(() => undefined);
    }
    return;
  }
  params.persistNonDiscussionThreadMeta(params.thread, { isFavorite: nextFav });
}

export function renameThreadAction(params: {
  readonly thread: ThreadSummary;
  readonly newTitle: string;
  readonly client: GatewayClient;
  readonly renamedDiscussionIdsRef: RefObject<Set<string>>;
  readonly setDiscussionSessions: Dispatch<SetStateAction<readonly DiscussionSessionSnapshot[]>>;
  readonly setDraftThreads: Dispatch<SetStateAction<readonly DraftThreadTurn[]>>;
  readonly setThreadsByWorkspace: Dispatch<
    SetStateAction<ReadonlyMap<string, readonly ThreadSummary[]>>
  >;
  readonly setDagRunHistory: Dispatch<SetStateAction<readonly DagRunView[]>>;
  readonly setDagRun: Dispatch<SetStateAction<DagRunView | null>>;
  readonly persistNonDiscussionThreadMeta: (
    thread: ThreadSummary,
    patch: { readonly customTitle?: string | undefined },
  ) => void;
}): void {
  const trimmed = params.newTitle.trim();
  if (trimmed.length === 0) return;
  if (params.thread.kind === 'discussion') {
    params.renamedDiscussionIdsRef.current.add(params.thread.id);
  }
  updateThreadCollections({
    thread: params.thread,
    executionThread: isExecutionThread(params.thread),
    setDiscussionSessions: params.setDiscussionSessions,
    setDraftThreads: params.setDraftThreads,
    setThreadsByWorkspace: params.setThreadsByWorkspace,
    setDagRunHistory: params.setDagRunHistory,
    setDagRun: params.setDagRun,
    patch: { title: trimmed },
  });
  if (params.thread.kind === 'discussion') {
    if (typeof params.client.updateDiscussion === 'function') {
      void params.client
        .updateDiscussion(params.thread.id, { title: trimmed, favorite: null })
        .catch(() => undefined);
    }
    return;
  }
  params.persistNonDiscussionThreadMeta(params.thread, { customTitle: trimmed });
}
