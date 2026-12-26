import type { ChatLiveStatusView } from '../types/uiModels';

export type SubmissionMode = 'chat' | 'dag';

export interface ActiveSubmissionEntry {
  readonly threadId: string;
  readonly mode: SubmissionMode;
  readonly controller: AbortController;
  readonly dagRunId: string | null;
  readonly goalId: string | null;
}

export interface ActiveSubmissionMatchTarget {
  readonly threadId?: string | null | undefined;
  readonly dagRunId?: string | null | undefined;
  readonly goalId?: string | null | undefined;
  readonly threadIds?: ReadonlySet<string> | undefined;
  readonly dagRunIds?: ReadonlySet<string> | undefined;
}

export interface ThreadSubmissionSnapshot {
  readonly entriesByThreadId: ReadonlyMap<string, ActiveSubmissionEntry>;
  readonly liveChatStatusByThreadId: ReadonlyMap<string, ChatLiveStatusView>;
  readonly version: number;
}

export interface DagTargetActiveQuery {
  readonly activeLinkedDagRunId: string | null;
  readonly effectiveActiveDagRunId: string | null;
  readonly effectiveDagGoalId: string | null;
  readonly activeThreadId: string | null;
}

function matchesGoalOrDagRunId(
  entry: ActiveSubmissionEntry,
  goalId: string | null | undefined,
  dagRunId: string | null | undefined,
): boolean {
  if (goalId !== undefined && goalId !== null && entry.goalId === goalId) {
    return true;
  }
  if (dagRunId === undefined || dagRunId === null) {
    return false;
  }
  if (entry.dagRunId !== null && (entry.dagRunId === dagRunId || `dag-run-${entry.dagRunId}` === dagRunId)) {
    return true;
  }
  if (entry.goalId !== null && (entry.goalId === dagRunId || `dag-${entry.goalId}` === dagRunId)) {
    return true;
  }
  return false;
}

function matchesSubmissionTarget(
  entry: ActiveSubmissionEntry,
  target: ActiveSubmissionMatchTarget,
): boolean {
  if (target.threadId !== undefined && target.threadId !== null && entry.threadId === target.threadId) {
    return true;
  }
  if (target.threadIds !== undefined && target.threadIds.has(entry.threadId)) {
    return true;
  }
  if (
    target.dagRunIds !== undefined &&
    entry.dagRunId !== null &&
    target.dagRunIds.has(entry.dagRunId)
  ) {
    return true;
  }
  return matchesGoalOrDagRunId(entry, target.goalId, target.dagRunId);
}

function isSameLiveStatus(a: ChatLiveStatusView | undefined, b: ChatLiveStatusView | null): boolean {
  if (b === null) {
    return a === undefined;
  }
  if (a === undefined) {
    return false;
  }
  return (
    a.actionLabel === b.actionLabel &&
    a.detail === b.detail &&
    a.textPreview === b.textPreview &&
    a.mountedMcpServers === b.mountedMcpServers &&
    a.liveMcpCalls === b.liveMcpCalls
  );
}

/**
 * Allocates a collision-free thread ID when multiple new threads start within the same millisecond.
 */
export function resolveUniqueThreadId(
  nowMs: number,
  existingThreadIds: ReadonlySet<string>,
  registry: ThreadSubmissionRegistry,
): string {
  const base = `thread-${String(nowMs)}`;
  if (!existingThreadIds.has(base) && !registry.isThreadSubmitting(base)) {
    return base;
  }
  const suffix = globalThis.crypto.randomUUID().slice(0, 8);
  return `${base}-${suffix}`;
}

/**
 * Per-thread registry for active prompt submissions (`chat` / `dag`) and live chat status.
 *
 * Isolates in-flight `AbortController` ownership, submitting indicators, studio driving state,
 * and streaming status per `threadId` so concurrent threads and `+` New Chat never block or bleed
 * into one another.
 */
export class ThreadSubmissionRegistry {
  private entries = new Map<string, ActiveSubmissionEntry>();
  private liveChatStatuses = new Map<string, ChatLiveStatusView>();
  private snapshot: ThreadSubmissionSnapshot = {
    entriesByThreadId: this.entries,
    liveChatStatusByThreadId: this.liveChatStatuses,
    version: 0,
  };
  private readonly listeners = new Set<() => void>();

  public readonly getSnapshot = (): ThreadSubmissionSnapshot => {
    return this.snapshot;
  };

  public readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  public isThreadSubmitting(threadId: string | null): boolean {
    return threadId !== null && this.entries.has(threadId);
  }

  public getEntry(threadId: string): ActiveSubmissionEntry | undefined {
    return this.entries.get(threadId);
  }

  public getLiveChatStatus(threadId: string | null): ChatLiveStatusView | null {
    if (threadId === null) {
      return null;
    }
    return this.liveChatStatuses.get(threadId) ?? null;
  }

  public findMatching(target: ActiveSubmissionMatchTarget): readonly ActiveSubmissionEntry[] {
    const matched: ActiveSubmissionEntry[] = [];
    for (const entry of this.entries.values()) {
      if (matchesSubmissionTarget(entry, target)) {
        matched.push(entry);
      }
    }
    return matched;
  }

  public isDagTargetActive(query: DagTargetActiveQuery): boolean {
    for (const entry of this.entries.values()) {
      if (
        matchesSubmissionTarget(entry, {
          dagRunId: query.activeLinkedDagRunId ?? query.effectiveActiveDagRunId,
          goalId: query.effectiveDagGoalId,
        })
      ) {
        return true;
      }
      if (
        query.effectiveActiveDagRunId !== null &&
        matchesSubmissionTarget(entry, { dagRunId: query.effectiveActiveDagRunId })
      ) {
        return true;
      }
      if (
        entry.mode === 'dag' &&
        entry.dagRunId === null &&
        entry.goalId === null &&
        query.activeThreadId !== null &&
        entry.threadId === query.activeThreadId
      ) {
        return true;
      }
    }
    return false;
  }

  /**
   * Registers a new active submission for `threadId`.
   * Returns `null` if the same `threadId` already has an in-flight submission.
   */
  public begin(params: {
    readonly threadId: string;
    readonly mode: SubmissionMode;
    readonly dagRunId?: string | null | undefined;
    readonly goalId?: string | null | undefined;
  }): AbortController | null {
    if (this.entries.has(params.threadId)) {
      return null;
    }
    const controller = new AbortController();
    const nextEntries = new Map(this.entries);
    nextEntries.set(params.threadId, {
      threadId: params.threadId,
      mode: params.mode,
      controller,
      dagRunId: params.dagRunId ?? null,
      goalId: params.goalId ?? null,
    });
    this.entries = nextEntries;
    if (this.liveChatStatuses.has(params.threadId)) {
      const nextStatuses = new Map(this.liveChatStatuses);
      nextStatuses.delete(params.threadId);
      this.liveChatStatuses = nextStatuses;
    }
    this.emit();
    return controller;
  }

  /**
   * Replaces any active submission matching `threadId` or `dagRunId` (used for DAG resume)
   * without disturbing unrelated concurrent threads.
   */
  public replaceForRun(params: {
    readonly threadId: string;
    readonly mode: SubmissionMode;
    readonly dagRunId: string;
    readonly goalId?: string | null | undefined;
  }): AbortController {
    this.abortMatching({ threadId: params.threadId, dagRunId: params.dagRunId });
    const controller = new AbortController();
    const nextEntries = new Map(this.entries);
    nextEntries.set(params.threadId, {
      threadId: params.threadId,
      mode: params.mode,
      controller,
      dagRunId: params.dagRunId,
      goalId: params.goalId ?? null,
    });
    this.entries = nextEntries;
    this.emit();
    return controller;
  }

  public bindRunIds(
    threadId: string,
    controller: AbortController,
    ids: { readonly dagRunId: string | null; readonly goalId: string | null },
  ): void {
    const existing = this.entries.get(threadId);
    if (existing === undefined || existing.controller !== controller) {
      return;
    }
    if (existing.dagRunId === ids.dagRunId && existing.goalId === ids.goalId) {
      return;
    }
    const nextEntries = new Map(this.entries);
    nextEntries.set(threadId, {
      ...existing,
      dagRunId: ids.dagRunId,
      goalId: ids.goalId,
    });
    this.entries = nextEntries;
    this.emit();
  }

  /**
   * Always called in `finally` regardless of abort state. Releases the entry only if `controller`
   * still owns `threadId`, returning `true` when released.
   */
  public complete(threadId: string, controller: AbortController): boolean {
    const existing = this.entries.get(threadId);
    if (existing === undefined || existing.controller !== controller) {
      return false;
    }
    const nextEntries = new Map(this.entries);
    nextEntries.delete(threadId);
    this.entries = nextEntries;
    if (this.liveChatStatuses.has(threadId)) {
      const nextStatuses = new Map(this.liveChatStatuses);
      nextStatuses.delete(threadId);
      this.liveChatStatuses = nextStatuses;
    }
    this.emit();
    return true;
  }

  public abortThread(threadId: string): ActiveSubmissionEntry | null {
    const removed = this.abortMatching({ threadId });
    return removed.at(0) ?? null;
  }

  public abortMatching(target: ActiveSubmissionMatchTarget): readonly ActiveSubmissionEntry[] {
    const matched = this.findMatching(target);
    if (matched.length === 0) {
      return [];
    }
    const nextEntries = new Map(this.entries);
    let nextStatuses: Map<string, ChatLiveStatusView> | null = null;
    for (const entry of matched) {
      nextEntries.delete(entry.threadId);
      if (this.liveChatStatuses.has(entry.threadId)) {
        nextStatuses ??= new Map(this.liveChatStatuses);
        nextStatuses.delete(entry.threadId);
      }
    }
    this.entries = nextEntries;
    if (nextStatuses !== null) {
      this.liveChatStatuses = nextStatuses;
    }
    for (const entry of matched) {
      entry.controller.abort();
    }
    this.emit();
    return matched;
  }

  public abortAll(): void {
    const all = [...this.entries.values()];
    if (all.length === 0 && this.liveChatStatuses.size === 0) {
      return;
    }
    this.entries = new Map();
    this.liveChatStatuses = new Map();
    for (const entry of all) {
      entry.controller.abort();
    }
    this.emit();
  }

  public updateLiveChatStatus(
    threadId: string,
    updater: (prev: ChatLiveStatusView | null) => ChatLiveStatusView | null,
  ): void {
    const prev = this.liveChatStatuses.get(threadId);
    const next = updater(prev ?? null);
    if (isSameLiveStatus(prev, next)) {
      return;
    }
    const nextStatuses = new Map(this.liveChatStatuses);
    if (next === null) {
      nextStatuses.delete(threadId);
    } else {
      nextStatuses.set(threadId, next);
    }
    this.liveChatStatuses = nextStatuses;
    this.emit();
  }

  public clearLiveChatStatus(threadId: string): void {
    if (!this.liveChatStatuses.has(threadId)) {
      return;
    }
    const nextStatuses = new Map(this.liveChatStatuses);
    nextStatuses.delete(threadId);
    this.liveChatStatuses = nextStatuses;
    this.emit();
  }

  private emit(): void {
    this.snapshot = {
      entriesByThreadId: this.entries,
      liveChatStatusByThreadId: this.liveChatStatuses,
      version: this.snapshot.version + 1,
    };
    for (const listener of this.listeners) {
      listener();
    }
  }
}
