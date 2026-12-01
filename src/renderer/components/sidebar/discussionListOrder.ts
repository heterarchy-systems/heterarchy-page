import type {
  ConsoleItemMeta,
  DiscussionCompactionItem,
  DiscussionPlanHistoryItem,
  DiscussionSessionStatus,
  DiscussionSessionSummary,
} from '../../api/types';
import type { ThreadSummary } from '../types/uiModels';

export interface OrderableDiscussionSnapshot {
  readonly sessionId: string;
  readonly requestId?: string | undefined;
  readonly title: string;
  readonly favorite?: boolean | undefined;
  readonly status: DiscussionSessionStatus;
  readonly maxRounds?: number | undefined;
  readonly parentSessionId?: string | null | undefined;
  readonly forkedFromTurnSeq?: number | null | undefined;
  readonly branchLabel?: string | null | undefined;
  readonly roundCounter: number;
  readonly unavailableMessage: string | null;
  readonly turns: readonly unknown[];
  readonly compactions?: readonly DiscussionCompactionItem[] | undefined;
  readonly planHistory?: readonly DiscussionPlanHistoryItem[] | undefined;
  readonly updatedAtMs: number;
}

function matchesSessionOrRequest(
  item: OrderableDiscussionSnapshot,
  canonicalSessionId: string,
  requestId: string | undefined,
): boolean {
  if (item.sessionId === canonicalSessionId) {
    return true;
  }
  return (
    requestId !== undefined &&
    (item.sessionId === requestId || item.requestId === requestId)
  );
}

function mergeExistingDiscussionSnapshot<TSnapshot extends OrderableDiscussionSnapshot>(
  existing: TSnapshot,
  incoming: TSnapshot,
  canonicalSessionId: string,
  preserveCustomTitle: boolean,
): TSnapshot {
  return {
    ...incoming,
    sessionId: canonicalSessionId,
    title: preserveCustomTitle ? existing.title : incoming.title,
    favorite: existing.favorite,
    ...(incoming.compactions === undefined && existing.compactions !== undefined
      ? { compactions: existing.compactions }
      : {}),
    ...(incoming.planHistory === undefined && existing.planHistory !== undefined
      ? { planHistory: existing.planHistory }
      : {}),
  };
}

/**
 * Updates an existing discussion session IN PLACE at its current array index so clicking
 * or refreshing a conversation room never jumps it to the top of the sidebar.
 * Brand-new sessions (not yet present in `prev`) are prepended to index 0.
 */
export function upsertDiscussionSessionPreservingOrder<
  TSnapshot extends OrderableDiscussionSnapshot,
>(params: {
  readonly prev: readonly TSnapshot[];
  readonly snapshot: TSnapshot;
  readonly renamedDiscussionIds: ReadonlySet<string>;
}): readonly TSnapshot[] {
  const { prev, snapshot, renamedDiscussionIds } = params;
  const canonicalSessionId = snapshot.sessionId.trim();
  const primaryIndex = prev.findIndex((item) =>
    matchesSessionOrRequest(item, canonicalSessionId, snapshot.requestId),
  );
  const existing = primaryIndex >= 0 ? prev[primaryIndex] : undefined;

  if (existing === undefined) {
    return [{ ...snapshot, sessionId: canonicalSessionId }, ...prev];
  }

  const merged = mergeExistingDiscussionSnapshot(
    existing,
    snapshot,
    canonicalSessionId,
    renamedDiscussionIds.has(canonicalSessionId),
  );

  const next: TSnapshot[] = [];
  for (let index = 0; index < prev.length; index += 1) {
    const item = prev[index];
    if (item === undefined) {
      continue;
    }
    if (index === primaryIndex) {
      next.push(merged);
      continue;
    }
    if (!matchesSessionOrRequest(item, canonicalSessionId, snapshot.requestId)) {
      next.push(item);
    }
  }
  return next;
}

function resolveDiscussionDisplayTitle(
  persistedMeta: ConsoleItemMeta | undefined,
  existingTitle: string | undefined,
  baseTitle: string,
  isRenamed: boolean,
): string {
  if (persistedMeta?.customTitle !== undefined && persistedMeta.customTitle !== null) {
    return persistedMeta.customTitle;
  }
  return isRenamed && existingTitle !== undefined ? existingTitle : baseTitle;
}

function buildReconciledSummaryEntry<TSnapshot extends OrderableDiscussionSnapshot>(params: {
  readonly summary: DiscussionSessionSummary;
  readonly existing: TSnapshot | undefined;
  readonly base: TSnapshot;
  readonly persistedMeta: ConsoleItemMeta | undefined;
  readonly isRenamed: boolean;
}): TSnapshot {
  const { summary, existing, base, persistedMeta, isRenamed } = params;
  const resolvedTitle = resolveDiscussionDisplayTitle(
    persistedMeta,
    existing?.title,
    base.title,
    isRenamed,
  );
  const resolvedFavorite =
    persistedMeta !== undefined
      ? persistedMeta.isFavorite || Boolean(base.favorite)
      : Boolean(base.favorite);

  if (existing === undefined || existing.turns.length < summary.turnCount) {
    return {
      ...base,
      title: resolvedTitle,
      favorite: resolvedFavorite,
      ...(existing?.planHistory !== undefined ? { planHistory: existing.planHistory } : {}),
    };
  }

  return {
    ...existing,
    title: resolvedTitle,
    favorite: resolvedFavorite,
    status: base.status,
    maxRounds: base.maxRounds,
    ...(base.parentSessionId !== undefined ? { parentSessionId: base.parentSessionId } : {}),
    ...(base.forkedFromTurnSeq !== undefined ? { forkedFromTurnSeq: base.forkedFromTurnSeq } : {}),
    ...(base.branchLabel !== undefined ? { branchLabel: base.branchLabel } : {}),
    roundCounter: base.roundCounter,
    unavailableMessage: base.unavailableMessage,
    updatedAtMs: Math.max(existing.updatedAtMs, base.updatedAtMs),
  };
}

/**
 * Reconciles `listDiscussions` summaries while preserving the current sidebar position of
 * every already-rendered discussion session. Only unseen sessions are placed at the front.
 */
export function reconcileDiscussionListPreservingOrder<
  TSnapshot extends OrderableDiscussionSnapshot,
>(params: {
  readonly prev: readonly TSnapshot[];
  readonly summaries: readonly DiscussionSessionSummary[];
  readonly summaryToSnapshot: (summary: DiscussionSessionSummary) => TSnapshot;
  readonly dismissedThreadIds: Set<string>;
  readonly metaByKey: ReadonlyMap<string, ConsoleItemMeta>;
  readonly renamedDiscussionIds: ReadonlySet<string>;
}): readonly TSnapshot[] {
  const {
    prev,
    summaries,
    summaryToSnapshot,
    dismissedThreadIds,
    metaByKey,
    renamedDiscussionIds,
  } = params;
  const previousById = new Map(prev.map((item) => [item.sessionId, item]));
  const reconciledById = new Map<string, TSnapshot>();
  const unseenEntries: TSnapshot[] = [];

  for (const summary of summaries) {
    if (dismissedThreadIds.has(summary.sessionId)) {
      continue;
    }
    const persistedMeta = metaByKey.get(`thread:${summary.sessionId}`);
    if (persistedMeta?.isDeleted === true) {
      dismissedThreadIds.add(summary.sessionId);
      continue;
    }
    const existing = previousById.get(summary.sessionId);
    const entry = buildReconciledSummaryEntry({
      summary,
      existing,
      base: summaryToSnapshot(summary),
      persistedMeta,
      isRenamed: renamedDiscussionIds.has(summary.sessionId),
    });
    reconciledById.set(summary.sessionId, entry);
    if (existing === undefined) {
      unseenEntries.push(entry);
    }
  }

  if (prev.length === 0) {
    return unseenEntries;
  }

  const orderedExisting: TSnapshot[] = [];
  for (const item of prev) {
    const updated = reconciledById.get(item.sessionId);
    if (updated !== undefined) {
      orderedExisting.push(updated);
    }
  }
  return [...unseenEntries, ...orderedExisting];
}

/**
 * Preserves existing thread order within a workspace across detail refreshes so execution
 * or conversation threads do not jump rows when their status updates.
 */
export function reconcileWorkspaceThreadsPreservingOrder(
  prevList: readonly ThreadSummary[] | undefined,
  nextList: readonly ThreadSummary[],
): readonly ThreadSummary[] {
  if (prevList === undefined || prevList.length === 0) {
    return nextList;
  }
  const nextById = new Map(nextList.map((thread) => [thread.id, thread]));
  const ordered: ThreadSummary[] = [];
  const placedIds = new Set<string>();

  for (const prevThread of prevList) {
    const updated = nextById.get(prevThread.id);
    if (updated !== undefined) {
      ordered.push(updated);
      placedIds.add(updated.id);
    }
  }
  for (const candidate of nextList) {
    if (!placedIds.has(candidate.id)) {
      ordered.push(candidate);
    }
  }
  return ordered;
}

export function reconcileWorkspaceThreadsMap(
  prev: ReadonlyMap<string, readonly ThreadSummary[]>,
  workspaceId: string,
  nextList: readonly ThreadSummary[],
): Map<string, readonly ThreadSummary[]> {
  const next = new Map(prev);
  next.set(workspaceId, reconcileWorkspaceThreadsPreservingOrder(prev.get(workspaceId), nextList));
  return next;
}
