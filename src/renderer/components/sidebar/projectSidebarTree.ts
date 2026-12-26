import type { ContextSidebarMode } from '../../app/navigationLayout';
import type { ThreadSummary } from '../types/uiModels';
import type { GroupedThreadRow } from './sidebarThreadModel';

export const SIDEBAR_MIN_WIDTH = 200;
export const SIDEBAR_MAX_WIDTH = 520;
export const SIDEBAR_DEFAULT_WIDTH = 280;
export const SIDEBAR_WIDTH_STORAGE_KEY = 'heterarchy:sidebar-width';

export function clampSidebarWidth(width: number): number {
  if (!Number.isFinite(width)) {
    return SIDEBAR_DEFAULT_WIDTH;
  }
  return Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, Math.round(width)));
}

export function readStoredSidebarWidth(): number {
  try {
    const raw = window.localStorage.getItem(SIDEBAR_WIDTH_STORAGE_KEY);
    if (raw === null) {
      return SIDEBAR_DEFAULT_WIDTH;
    }
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? clampSidebarWidth(parsed) : SIDEBAR_DEFAULT_WIDTH;
  } catch {
    return SIDEBAR_DEFAULT_WIDTH;
  }
}

export function persistSidebarWidth(width: number): void {
  try {
    window.localStorage.setItem(SIDEBAR_WIDTH_STORAGE_KEY, String(width));
  } catch {
    // Ignore storage quota or sandboxed localStorage errors.
  }
}

function sortThreadsByFavorite(threads: readonly ThreadSummary[]): readonly ThreadSummary[] {
  return [...threads].sort((a, b) => (a.favorite === true ? 0 : 1) - (b.favorite === true ? 0 : 1));
}

function buildChildrenByParent(
  threads: readonly ThreadSummary[],
  allowedParentIds?: ReadonlySet<string>,
): Map<string, ThreadSummary[]> {
  const childrenByParent = new Map<string, ThreadSummary[]>();
  for (const thread of threads) {
    const parentId = thread.parentThreadId;
    if (parentId === undefined || parentId === thread.id) {
      continue;
    }
    if (allowedParentIds !== undefined && !allowedParentIds.has(parentId)) {
      continue;
    }
    const existing = childrenByParent.get(parentId);
    if (existing !== undefined) {
      existing.push(thread);
    } else {
      childrenByParent.set(parentId, [thread]);
    }
  }
  return childrenByParent;
}

export function groupThreadsIntoForkTree(
  threads: readonly ThreadSummary[],
): readonly GroupedThreadRow[] {
  const sorted = sortThreadsByFavorite(threads);
  const threadIds = new Set(sorted.map((thread) => thread.id));
  const childrenByParent = buildChildrenByParent(sorted, threadIds);
  const roots = sorted.filter((thread) => {
    const parentId = thread.parentThreadId;
    return parentId === undefined || parentId === thread.id || !threadIds.has(parentId);
  });

  const ordered: GroupedThreadRow[] = [];
  const visited = new Set<string>();

  const visit = (thread: ThreadSummary, depth: number, isLastSibling: boolean): void => {
    if (visited.has(thread.id)) {
      return;
    }
    visited.add(thread.id);
    ordered.push({ thread, isBranchChild: depth > 0, depth, isLastSibling });
    const children = childrenByParent.get(thread.id);
    if (children === undefined) {
      return;
    }
    const pendingChildren = children.filter((child) => !visited.has(child.id));
    pendingChildren.forEach((child, index) => {
      visit(child, depth + 1, index === pendingChildren.length - 1);
    });
  };

  roots.forEach((root, index) => {
    visit(root, 0, index === roots.length - 1);
  });
  const leftover = sorted.filter((thread) => !visited.has(thread.id));
  leftover.forEach((thread, index) => {
    visit(thread, 0, index === leftover.length - 1);
  });
  return ordered;
}

function threadMatchesQuery(thread: ThreadSummary, normalizedQuery: string): boolean {
  if (normalizedQuery.length === 0) {
    return true;
  }
  return (
    thread.title.toLowerCase().includes(normalizedQuery) ||
    thread.branchLabel?.toLowerCase().includes(normalizedQuery) === true ||
    thread.executionMode?.toLowerCase().includes(normalizedQuery) === true
  );
}

function recordCycleSlice(cycleIds: Set<string>, chain: readonly string[], startId: string): void {
  const cycleStart = chain.indexOf(startId);
  if (cycleStart < 0) {
    return;
  }
  for (let index = cycleStart; index < chain.length; index += 1) {
    const id = chain[index];
    if (id !== undefined) {
      cycleIds.add(id);
    }
  }
}

function nextParentThreadId(
  currentId: string,
  byId: ReadonlyMap<string, ThreadSummary>,
): string | undefined {
  const parentId = byId.get(currentId)?.parentThreadId;
  return parentId !== undefined && parentId !== currentId && byId.has(parentId)
    ? parentId
    : undefined;
}

function traceParentChain(
  startId: string,
  byId: ReadonlyMap<string, ThreadSummary>,
  state: Map<string, 'visiting' | 'done'>,
  cycleIds: Set<string>,
): void {
  const chain: string[] = [];
  let currentId: string | undefined = startId;
  while (currentId !== undefined) {
    const currentState = state.get(currentId);
    if (currentState === 'done') {
      break;
    }
    if (currentState === 'visiting') {
      recordCycleSlice(cycleIds, chain, currentId);
      break;
    }
    state.set(currentId, 'visiting');
    chain.push(currentId);
    currentId = nextParentThreadId(currentId, byId);
  }
  for (const id of chain) {
    state.set(id, 'done');
  }
}

function collectCycleThreadIds(threads: readonly ThreadSummary[]): ReadonlySet<string> {
  const byId = new Map<string, ThreadSummary>(threads.map((thread) => [thread.id, thread]));
  const cycleIds = new Set<string>();
  const state = new Map<string, 'visiting' | 'done'>();

  for (const thread of threads) {
    if (!state.has(thread.id)) {
      traceParentChain(thread.id, byId, state, cycleIds);
    }
  }
  return cycleIds;
}

function includeAncestorIds(
  directMatchIds: ReadonlySet<string>,
  byId: ReadonlyMap<string, ThreadSummary>,
  cycleIds: ReadonlySet<string>,
  includedIds: Set<string>,
): void {
  for (const matchId of directMatchIds) {
    if (cycleIds.has(matchId)) {
      continue;
    }
    let currentId = matchId;
    const seen = new Set<string>([matchId]);
    for (;;) {
      const parentId = byId.get(currentId)?.parentThreadId;
      if (
        parentId === undefined ||
        seen.has(parentId) ||
        cycleIds.has(parentId) ||
        !byId.has(parentId)
      ) {
        break;
      }
      seen.add(parentId);
      includedIds.add(parentId);
      currentId = parentId;
    }
  }
}

function includeDescendantIds(
  directMatchIds: ReadonlySet<string>,
  childrenByParent: ReadonlyMap<string, readonly ThreadSummary[]>,
  cycleIds: ReadonlySet<string>,
  includedIds: Set<string>,
): void {
  const stack = Array.from(directMatchIds).filter((id) => !cycleIds.has(id));
  const visitedDescendants = new Set<string>(stack);
  while (stack.length > 0) {
    const currentId = stack.pop();
    const children = currentId !== undefined ? childrenByParent.get(currentId) : undefined;
    if (children === undefined) {
      continue;
    }
    for (const child of children) {
      if (cycleIds.has(child.id) || visitedDescendants.has(child.id)) {
        continue;
      }
      visitedDescendants.add(child.id);
      includedIds.add(child.id);
      stack.push(child.id);
    }
  }
}

export function filterThreadsPreservingTree(
  threads: readonly ThreadSummary[],
  normalizedQuery: string,
): readonly ThreadSummary[] {
  if (normalizedQuery.length === 0) {
    return threads;
  }
  const byId = new Map<string, ThreadSummary>(threads.map((thread) => [thread.id, thread]));
  const childrenByParent = buildChildrenByParent(threads);
  const directMatchIds = new Set(
    threads.filter((thread) => threadMatchesQuery(thread, normalizedQuery)).map((t) => t.id),
  );
  if (directMatchIds.size === 0) {
    return [];
  }
  const cycleIds = collectCycleThreadIds(threads);
  const includedIds = new Set<string>(directMatchIds);
  // Include ancestors so matching child rooms stay nested, and descendants when a parent matches.
  includeAncestorIds(directMatchIds, byId, cycleIds, includedIds);
  includeDescendantIds(directMatchIds, childrenByParent, cycleIds, includedIds);
  return threads.filter((thread) => includedIds.has(thread.id));
}

export function filterThreadsForSidebarMode(
  threads: readonly ThreadSummary[],
  mode: ContextSidebarMode | undefined,
): readonly ThreadSummary[] {
  if (mode === undefined) {
    return threads;
  }
  if (mode === 'discussion') {
    const discussionIds = new Set(
      threads.filter((thread) => thread.kind === 'discussion').map((thread) => thread.id),
    );
    return threads.filter(
      (thread) =>
        thread.kind === 'discussion' ||
        (thread.parentThreadId !== undefined && discussionIds.has(thread.parentThreadId)),
    );
  }
  if (mode === 'thread') {
    const nonDiscussions = threads.filter((thread) => thread.kind !== 'discussion');
    const referencedParentIds = new Set(
      nonDiscussions
        .map((thread) => thread.parentThreadId)
        .filter((id): id is string => id !== undefined && id.length > 0),
    );
    return threads.filter(
      (thread) => thread.kind !== 'discussion' || referencedParentIds.has(thread.id),
    );
  }
  return threads;
}
