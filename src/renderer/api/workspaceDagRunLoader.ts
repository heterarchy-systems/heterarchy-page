import { isDagRunOpenState } from '../../shared/executionContracts';
import type { WorkspaceId } from '../../shared/ids';
import type { GatewayClient } from './gatewayClient';
import { classifyDagRunLifecycle, dagRunLifecycleToThreadStatus } from './dagRunLifecycleAuthority';
import {
  GatewayHttpError,
  GatewayOfflineError,
  isAbortError,
} from './gatewayErrors';
import type {
  ConsoleItemMeta,
  DagRun,
  DagRunEventsPage,
  DagRunInspection,
} from './types';
import type { ThreadSummary } from '../components/types/uiModels';

export interface InspectedWorkspaceDagRunEntry {
  readonly runItem: DagRun;
  readonly insp: DagRunInspection;
  readonly eventsPage: DagRunEventsPage;
}

export interface DiscussionLaunchLinkHint {
  readonly sessionId: string;
  readonly planHistory?:
    | readonly {
        readonly planTitle: string;
        readonly launches: readonly {
          readonly runId: string;
          readonly executionMode: string;
          readonly title: string;
        }[];
      }[]
    | undefined;
}

const DEFAULT_MAX_INSPECTED_RUNS = 8;
const DEFAULT_INSPECT_CONCURRENCY = 3;
const DEFAULT_RETRY_DELAY_MS = 180;

function isLiveDagRun(run: DagRun): boolean {
  return isDagRunOpenState(run.state);
}

function resolveInspectedDagRunThreadStatus(
  entry: InspectedWorkspaceDagRunEntry,
): NonNullable<ThreadSummary['status']> {
  return dagRunLifecycleToThreadStatus(
    classifyDagRunLifecycle({
      state: entry.runItem.state,
      members: entry.insp.members,
      events: entry.eventsPage.events,
      driverStatus: entry.insp.driverStatus,
      terminalDisposition: entry.insp.terminalDisposition,
    }),
  );
}

function compareDagRunPriority(a: DagRun, b: DagRun): number {
  const aLive = isLiveDagRun(a) ? 0 : 1;
  const bLive = isLiveDagRun(b) ? 0 : 1;
  if (aLive !== bLive) {
    return aLive - bLive;
  }
  return b.updatedAtMs - a.updatedAtMs;
}

function isDagRunMarkedDeleted(params: {
  readonly dagRunId: string;
  readonly metaByKey: ReadonlyMap<string, ConsoleItemMeta>;
  readonly dismissedDagRunIds: ReadonlySet<string>;
  readonly dismissedThreadIds: ReadonlySet<string>;
}): boolean {
  const { dagRunId, metaByKey, dismissedDagRunIds, dismissedThreadIds } = params;
  const execThreadId = `exec-${dagRunId}`;
  return (
    dismissedDagRunIds.has(dagRunId) ||
    dismissedThreadIds.has(execThreadId) ||
    metaByKey.get(`dag:${dagRunId}`)?.isDeleted === true ||
    metaByKey.get(`thread:${execThreadId}`)?.isDeleted === true
  );
}

export function selectCandidateDagRunsForInspection(params: {
  readonly runs: readonly DagRun[];
  readonly metaByKey: ReadonlyMap<string, ConsoleItemMeta>;
  readonly dismissedDagRunIds: ReadonlySet<string>;
  readonly dismissedThreadIds: ReadonlySet<string>;
  readonly maxRuns?: number | undefined;
}): readonly DagRun[] {
  const {
    runs,
    metaByKey,
    dismissedDagRunIds,
    dismissedThreadIds,
    maxRuns = DEFAULT_MAX_INSPECTED_RUNS,
  } = params;

  return runs
    .filter(
      (run) =>
        !isDagRunMarkedDeleted({
          dagRunId: run.dagRunId,
          metaByKey,
          dismissedDagRunIds,
          dismissedThreadIds,
        }),
    )
    .sort(compareDagRunPriority)
    .slice(0, Math.max(1, maxRuns));
}

function isRetryableInspectError(error: unknown): boolean {
  if (error instanceof GatewayOfflineError) {
    return true;
  }
  if (error instanceof GatewayHttpError) {
    return (
      error.retryable ||
      error.status === 429 ||
      error.status === 502 ||
      error.status === 503 ||
      error.status === 504
    );
  }
  return false;
}

function waitAbortableDelay(delayMs: number, signal?: AbortSignal): Promise<boolean> {
  if (signal?.aborted === true) {
    return Promise.resolve(false);
  }
  if (delayMs <= 0) {
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    const onAbort = (): void => {
      globalThis.clearTimeout(timer);
      resolve(false);
    };
    const timer = globalThis.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve(signal?.aborted !== true);
    }, delayMs);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function fetchSingleDagRunEntryWithRetry(params: {
  readonly client: Pick<GatewayClient, 'inspectDagRun' | 'listDagRunEvents'>;
  readonly workspaceId: WorkspaceId;
  readonly runItem: DagRun;
  readonly retryDelayMs: number;
  readonly signal?: AbortSignal | undefined;
}): Promise<InspectedWorkspaceDagRunEntry> {
  const { client, workspaceId, runItem, retryDelayMs, signal } = params;

  const attemptOnce = async (): Promise<InspectedWorkspaceDagRunEntry> => {
    const [insp, eventsPage] = await Promise.all([
      client.inspectDagRun(workspaceId, runItem.dagRunId, signal),
      client
        .listDagRunEvents(workspaceId, runItem.dagRunId, { limit: 128 }, signal)
        .catch(async (eventsErr: unknown): Promise<DagRunEventsPage> => {
          if (isAbortError(eventsErr, signal)) {
            throw eventsErr;
          }
          if (
            isRetryableInspectError(eventsErr) &&
            (await waitAbortableDelay(retryDelayMs, signal))
          ) {
            return client
              .listDagRunEvents(workspaceId, runItem.dagRunId, { limit: 128 }, signal)
              .catch((): DagRunEventsPage => ({
                events: [],
                nextAfterSeq: null,
                hasMore: false,
              }));
          }
          return { events: [], nextAfterSeq: null, hasMore: false };
        }),
    ]);
    return { runItem, insp, eventsPage };
  };

  try {
    return await attemptOnce();
  } catch (firstErr: unknown) {
    if (isAbortError(firstErr, signal) || !isRetryableInspectError(firstErr)) {
      throw firstErr;
    }
    const ready = await waitAbortableDelay(retryDelayMs, signal);
    if (!ready) {
      throw firstErr;
    }
    return attemptOnce();
  }
}

/**
 * Inspects candidate DAG runs in bounded concurrency batches with automatic
 * retry on transient 429/502/503/504 admission contention, isolating any single
 * failed historical run so active work never vanishes from the UI.
 */
export async function inspectWorkspaceDagRunsBounded(params: {
  readonly client: Pick<GatewayClient, 'inspectDagRun' | 'listDagRunEvents'>;
  readonly workspaceId: WorkspaceId;
  readonly runs: readonly DagRun[];
  readonly metaByKey: ReadonlyMap<string, ConsoleItemMeta>;
  readonly dismissedDagRunIds: ReadonlySet<string>;
  readonly dismissedThreadIds: ReadonlySet<string>;
  readonly maxRuns?: number | undefined;
  readonly concurrency?: number | undefined;
  readonly retryDelayMs?: number | undefined;
  readonly signal?: AbortSignal | undefined;
}): Promise<readonly InspectedWorkspaceDagRunEntry[]> {
  const {
    client,
    workspaceId,
    runs,
    metaByKey,
    dismissedDagRunIds,
    dismissedThreadIds,
    maxRuns = DEFAULT_MAX_INSPECTED_RUNS,
    concurrency = DEFAULT_INSPECT_CONCURRENCY,
    retryDelayMs = DEFAULT_RETRY_DELAY_MS,
    signal,
  } = params;

  const candidates = selectCandidateDagRunsForInspection({
    runs,
    metaByKey,
    dismissedDagRunIds,
    dismissedThreadIds,
    maxRuns,
  });
  if (candidates.length === 0) {
    return [];
  }

  const batchSize = Math.max(1, concurrency);
  const inspected: InspectedWorkspaceDagRunEntry[] = [];
  let offlineFailure: GatewayOfflineError | null = null;

  for (let offset = 0; offset < candidates.length; offset += batchSize) {
    if (signal?.aborted === true) {
      return [];
    }
    const batch = candidates.slice(offset, offset + batchSize);
    const settled = await Promise.allSettled(
      batch.map((runItem) =>
        fetchSingleDagRunEntryWithRetry({
          client,
          workspaceId,
          runItem,
          retryDelayMs,
          signal,
        }),
      ),
    );
    for (const result of settled) {
      if (result.status === 'fulfilled') {
        inspected.push(result.value);
      } else if (result.reason instanceof GatewayOfflineError && offlineFailure === null) {
        offlineFailure = result.reason;
      }
    }
  }

  if (inspected.length === 0 && offlineFailure !== null) {
    throw offlineFailure;
  }

  return inspected.sort((a, b) => compareDagRunPriority(a.runItem, b.runItem));
}

function findDiscussionLaunchFallback(
  discussionSessions: readonly DiscussionLaunchLinkHint[],
  dagRunId: string,
): {
  readonly parentItemId: string;
  readonly title: string;
} | null {
  for (const session of discussionSessions) {
    for (const plan of session.planHistory ?? []) {
      const launch = plan.launches.find((item) => item.runId === dagRunId);
      if (launch !== undefined) {
        const resolvedTitle = launch.title.trim().length > 0 ? launch.title.trim() : plan.planTitle;
        return {
          parentItemId: session.sessionId,
          title: resolvedTitle,
        };
      }
    }
  }
  return null;
}

interface ResolvedLaunchParentInfo {
  readonly parentItemId: string;
  readonly executionMode: 'dag';
  readonly fallbackTitle: string;
}

function pickCustomTitle(
  first: string | null | undefined,
  second: string | null | undefined,
  fallback: string,
): string {
  if (typeof first === 'string' && first.length > 0) {
    return first;
  }
  if (typeof second === 'string' && second.length > 0) {
    return second;
  }
  return fallback;
}

function resolveDagRunParentLink(params: {
  readonly runItem: DagRun;
  readonly dagMeta: ConsoleItemMeta | undefined;
  readonly execThreadMeta: ConsoleItemMeta | undefined;
  readonly discussionSessions: readonly DiscussionLaunchLinkHint[];
}): ResolvedLaunchParentInfo | null {
  const { runItem, dagMeta, execThreadMeta, discussionSessions } = params;
  const dagParent = dagMeta?.parent_item_id?.trim() ?? '';
  const threadParent = execThreadMeta?.parent_item_id?.trim() ?? '';
  const metaParentId = dagParent.length > 0 ? dagParent : threadParent;

  if (metaParentId.length > 0) {
    return {
      parentItemId: metaParentId,
      executionMode: 'dag',
      fallbackTitle: runItem.title,
    };
  }

  const launchFallback = findDiscussionLaunchFallback(discussionSessions, runItem.dagRunId);
  if (launchFallback === null) {
    return null;
  }
  return {
    parentItemId: launchFallback.parentItemId,
    executionMode: 'dag',
    fallbackTitle:
      launchFallback.title.length > 0 ? launchFallback.title : runItem.title,
  };
}

function buildParentedThreadSummary(params: {
  readonly workspaceId: WorkspaceId;
  readonly execThreadId: string;
  readonly entry: InspectedWorkspaceDagRunEntry;
  readonly link: ResolvedLaunchParentInfo;
  readonly dagMeta: ConsoleItemMeta | undefined;
  readonly execThreadMeta: ConsoleItemMeta | undefined;
  readonly formatRelativeAge: (updatedAtMs: number) => string;
}): ThreadSummary {
  const {
    workspaceId,
    execThreadId,
    entry,
    link,
    dagMeta,
    execThreadMeta,
    formatRelativeAge,
  } = params;
  const runItem = entry.runItem;

  return {
    id: execThreadId,
    workspaceId,
    goalId: null,
    dagRunId: runItem.dagRunId,
    kind: 'execution',
    executionMode: link.executionMode,
    status: resolveInspectedDagRunThreadStatus(entry),
    title: pickCustomTitle(
      execThreadMeta?.customTitle,
      dagMeta?.customTitle,
      link.fallbackTitle,
    ),
    favorite: execThreadMeta?.isFavorite ?? dagMeta?.isFavorite ?? false,
    relativeAge: formatRelativeAge(runItem.updatedAtMs),
    updatedAtMs: runItem.updatedAtMs,
    unread:
      runItem.state === 'ACTIVE' ||
      runItem.state === 'REPLAN_REQUESTED' ||
      runItem.state === 'HUMAN_REVIEW',
    branchName: 'main',
    parentThreadId: link.parentItemId,
  };
}

function buildConversationThreadIfPresent(params: {
  readonly workspaceId: WorkspaceId;
  readonly unparentedRuns: readonly InspectedWorkspaceDagRunEntry[];
  readonly metaByKey: ReadonlyMap<string, ConsoleItemMeta>;
  readonly dismissedThreadIds: Set<string>;
  readonly formatRelativeAge: (updatedAtMs: number) => string;
}): ThreadSummary | null {
  const { workspaceId, unparentedRuns, metaByKey, dismissedThreadIds, formatRelativeAge } =
    params;
  const primaryUnparented = unparentedRuns.at(0);
  if (primaryUnparented === undefined) {
    return null;
  }
  const convThreadId = `conv-${workspaceId}`;
  const convMeta = metaByKey.get(`thread:${convThreadId}`);
  const hasNewerOrLiveRun =
    isLiveDagRun(primaryUnparented.runItem) ||
    primaryUnparented.runItem.updatedAtMs > (convMeta?.updatedAtMs ?? 0);
  if (convMeta?.isDeleted === true && !hasNewerOrLiveRun) {
    dismissedThreadIds.add(convThreadId);
  }
  if (!hasNewerOrLiveRun && dismissedThreadIds.has(convThreadId)) {
    return null;
  }
  const resolvedStatuses = unparentedRuns.map(resolveInspectedDagRunThreadStatus);
  const convStatus: NonNullable<ThreadSummary['status']> = resolvedStatuses.includes('running')
    ? 'running'
    : (resolvedStatuses[0] ?? 'incomplete');
  return {
    id: convThreadId,
    workspaceId,
    goalId: null,
    dagRunId: primaryUnparented.runItem.dagRunId,
    status: convStatus,
    title: pickCustomTitle(convMeta?.customTitle, null, primaryUnparented.runItem.title),
    favorite: convMeta?.isFavorite ?? false,
    relativeAge: formatRelativeAge(primaryUnparented.runItem.updatedAtMs),
    updatedAtMs: primaryUnparented.runItem.updatedAtMs,
    unread: unparentedRuns.some(
      (r) =>
        r.runItem.state === 'ACTIVE' ||
        r.runItem.state === 'REPLAN_REQUESTED' ||
        r.runItem.state === 'HUMAN_REVIEW',
    ),
    branchName: 'main',
  };
}

export function reconcileInspectedDagRunThreads(params: {
  readonly workspaceId: WorkspaceId;
  readonly orderedInspected: readonly InspectedWorkspaceDagRunEntry[];
  readonly metaByKey: ReadonlyMap<string, ConsoleItemMeta>;
  readonly discussionSessions: readonly DiscussionLaunchLinkHint[];
  readonly dismissedDagRunIds: Set<string>;
  readonly dismissedThreadIds: Set<string>;
  readonly formatRelativeAge: (updatedAtMs: number) => string;
}): readonly ThreadSummary[] {
  const {
    workspaceId,
    orderedInspected,
    metaByKey,
    discussionSessions,
    dismissedDagRunIds,
    dismissedThreadIds,
    formatRelativeAge,
  } = params;

  const parentedThreadSummaries: ThreadSummary[] = [];
  const unparentedRuns: InspectedWorkspaceDagRunEntry[] = [];

  for (const entry of orderedInspected) {
    const runItem = entry.runItem;
    const execThreadId = `exec-${runItem.dagRunId}`;
    const dagMeta = metaByKey.get(`dag:${runItem.dagRunId}`);
    const execThreadMeta = metaByKey.get(`thread:${execThreadId}`);
    const isDeleted = isDagRunMarkedDeleted({
      dagRunId: runItem.dagRunId,
      metaByKey,
      dismissedDagRunIds,
      dismissedThreadIds,
    });
    const link = resolveDagRunParentLink({
      runItem,
      dagMeta,
      execThreadMeta,
      discussionSessions,
    });

    if (link !== null) {
      if (isDeleted) {
        dismissedDagRunIds.add(runItem.dagRunId);
        dismissedThreadIds.add(execThreadId);
        continue;
      }
      parentedThreadSummaries.push(
        buildParentedThreadSummary({
          workspaceId,
          execThreadId,
          entry,
          link,
          dagMeta,
          execThreadMeta,
          formatRelativeAge,
        }),
      );
    } else if (!isDeleted) {
      unparentedRuns.push(entry);
    }
  }

  const convSummary = buildConversationThreadIfPresent({
    workspaceId,
    unparentedRuns,
    metaByKey,
    dismissedThreadIds,
    formatRelativeAge,
  });
  return convSummary !== null
    ? [...parentedThreadSummaries, convSummary]
    : parentedThreadSummaries;
}
