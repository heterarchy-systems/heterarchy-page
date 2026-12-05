import type { WorkspaceId } from '../../shared/ids';
import type { GatewayClient } from './gatewayClient';
import { classifySwarmRunLifecycle, swarmLifecycleToThreadStatus } from './swarmLifecycleAuthority';
import {
  GatewayHttpError,
  GatewayOfflineError,
  isAbortError,
} from './gatewayErrors';
import type {
  ConsoleItemMeta,
  SwarmBoardPage,
  SwarmRun,
  SwarmRunInspection,
} from './types';
import type { ThreadSummary } from '../components/types/uiModels';

export interface InspectedWorkspaceSwarmEntry {
  readonly runItem: SwarmRun;
  readonly insp: SwarmRunInspection;
  readonly board: SwarmBoardPage;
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

function isLiveSwarmRun(run: SwarmRun): boolean {
  return run.state === 'ACTIVE' || run.state === 'CONVERGING';
}

function resolveInspectedSwarmThreadStatus(
  entry: InspectedWorkspaceSwarmEntry,
): NonNullable<ThreadSummary['status']> {
  return swarmLifecycleToThreadStatus(
    classifySwarmRunLifecycle({
      state: entry.runItem.state,
      members: entry.insp.members,
      messages: entry.board.messages,
      driverStatus: entry.insp.driverStatus,
      terminalDisposition: entry.insp.terminalDisposition,
    }),
  );
}

function compareSwarmRunPriority(a: SwarmRun, b: SwarmRun): number {
  const aLive = isLiveSwarmRun(a) ? 0 : 1;
  const bLive = isLiveSwarmRun(b) ? 0 : 1;
  if (aLive !== bLive) {
    return aLive - bLive;
  }
  return b.updatedAtMs - a.updatedAtMs;
}

function isSwarmRunMarkedDeleted(params: {
  readonly swarmRunId: string;
  readonly metaByKey: ReadonlyMap<string, ConsoleItemMeta>;
  readonly dismissedSwarmRunIds: ReadonlySet<string>;
  readonly dismissedThreadIds: ReadonlySet<string>;
}): boolean {
  const { swarmRunId, metaByKey, dismissedSwarmRunIds, dismissedThreadIds } = params;
  const execThreadId = `exec-${swarmRunId}`;
  return (
    dismissedSwarmRunIds.has(swarmRunId) ||
    dismissedThreadIds.has(execThreadId) ||
    metaByKey.get(`swarm:${swarmRunId}`)?.isDeleted === true ||
    metaByKey.get(`thread:${execThreadId}`)?.isDeleted === true
  );
}

export function selectCandidateSwarmRunsForInspection(params: {
  readonly runs: readonly SwarmRun[];
  readonly metaByKey: ReadonlyMap<string, ConsoleItemMeta>;
  readonly dismissedSwarmRunIds: ReadonlySet<string>;
  readonly dismissedThreadIds: ReadonlySet<string>;
  readonly maxRuns?: number | undefined;
}): readonly SwarmRun[] {
  const {
    runs,
    metaByKey,
    dismissedSwarmRunIds,
    dismissedThreadIds,
    maxRuns = DEFAULT_MAX_INSPECTED_RUNS,
  } = params;

  return runs
    .filter(
      (run) =>
        !isSwarmRunMarkedDeleted({
          swarmRunId: run.swarmRunId,
          metaByKey,
          dismissedSwarmRunIds,
          dismissedThreadIds,
        }),
    )
    .sort(compareSwarmRunPriority)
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

async function fetchSingleSwarmEntryWithRetry(params: {
  readonly client: Pick<GatewayClient, 'inspectSwarmRun' | 'listSwarmMessages'>;
  readonly workspaceId: WorkspaceId;
  readonly runItem: SwarmRun;
  readonly retryDelayMs: number;
  readonly signal?: AbortSignal | undefined;
}): Promise<InspectedWorkspaceSwarmEntry> {
  const { client, workspaceId, runItem, retryDelayMs, signal } = params;

  const attemptOnce = async (): Promise<InspectedWorkspaceSwarmEntry> => {
    const [insp, board] = await Promise.all([
      client.inspectSwarmRun(workspaceId, runItem.swarmRunId, signal),
      client
        .listSwarmMessages(workspaceId, runItem.swarmRunId, { limit: 128 }, signal)
        .catch(async (boardErr: unknown): Promise<SwarmBoardPage> => {
          if (isAbortError(boardErr, signal)) {
            throw boardErr;
          }
          if (
            isRetryableInspectError(boardErr) &&
            (await waitAbortableDelay(retryDelayMs, signal))
          ) {
            return client
              .listSwarmMessages(workspaceId, runItem.swarmRunId, { limit: 128 }, signal)
              .catch((): SwarmBoardPage => ({
                messages: [],
                nextAfterSequence: null,
                hasMore: false,
              }));
          }
          return { messages: [], nextAfterSequence: null, hasMore: false };
        }),
    ]);
    return { runItem, insp, board };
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
 * Inspects candidate Swarm/DAG runs in bounded concurrency batches with automatic
 * retry on transient 429/502/503/504 admission contention, isolating any single
 * failed historical run so active work never vanishes from the UI.
 */
export async function inspectWorkspaceSwarmRunsBounded(params: {
  readonly client: Pick<GatewayClient, 'inspectSwarmRun' | 'listSwarmMessages'>;
  readonly workspaceId: WorkspaceId;
  readonly runs: readonly SwarmRun[];
  readonly metaByKey: ReadonlyMap<string, ConsoleItemMeta>;
  readonly dismissedSwarmRunIds: ReadonlySet<string>;
  readonly dismissedThreadIds: ReadonlySet<string>;
  readonly maxRuns?: number | undefined;
  readonly concurrency?: number | undefined;
  readonly retryDelayMs?: number | undefined;
  readonly signal?: AbortSignal | undefined;
}): Promise<readonly InspectedWorkspaceSwarmEntry[]> {
  const {
    client,
    workspaceId,
    runs,
    metaByKey,
    dismissedSwarmRunIds,
    dismissedThreadIds,
    maxRuns = DEFAULT_MAX_INSPECTED_RUNS,
    concurrency = DEFAULT_INSPECT_CONCURRENCY,
    retryDelayMs = DEFAULT_RETRY_DELAY_MS,
    signal,
  } = params;

  const candidates = selectCandidateSwarmRunsForInspection({
    runs,
    metaByKey,
    dismissedSwarmRunIds,
    dismissedThreadIds,
    maxRuns,
  });
  if (candidates.length === 0) {
    return [];
  }

  const batchSize = Math.max(1, concurrency);
  const inspected: InspectedWorkspaceSwarmEntry[] = [];
  let offlineFailure: GatewayOfflineError | null = null;

  for (let offset = 0; offset < candidates.length; offset += batchSize) {
    if (signal?.aborted === true) {
      return [];
    }
    const batch = candidates.slice(offset, offset + batchSize);
    const settled = await Promise.allSettled(
      batch.map((runItem) =>
        fetchSingleSwarmEntryWithRetry({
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

  return inspected.sort((a, b) => compareSwarmRunPriority(a.runItem, b.runItem));
}

function findDiscussionLaunchFallback(
  discussionSessions: readonly DiscussionLaunchLinkHint[],
  swarmRunId: string,
): {
  readonly parentItemId: string;
  readonly executionMode: string;
  readonly title: string;
} | null {
  for (const session of discussionSessions) {
    for (const plan of session.planHistory ?? []) {
      const launch = plan.launches.find((item) => item.runId === swarmRunId);
      if (launch !== undefined) {
        const resolvedTitle = launch.title.trim().length > 0 ? launch.title.trim() : plan.planTitle;
        return {
          parentItemId: session.sessionId,
          executionMode: launch.executionMode,
          title: resolvedTitle,
        };
      }
    }
  }
  return null;
}

interface ResolvedLaunchParentInfo {
  readonly parentItemId: string;
  readonly executionMode: 'dag' | 'swarm';
  readonly fallbackTitle: string;
}

function resolveExecutionMode(
  rawMode: string | null | undefined,
  runItem: SwarmRun,
): 'dag' | 'swarm' {
  if (rawMode === 'dag' || rawMode === 'swarm') {
    return rawMode;
  }
  return runItem.mode.hybridTarget !== null ? 'dag' : 'swarm';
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

function resolveSwarmParentLink(params: {
  readonly runItem: SwarmRun;
  readonly swarmMeta: ConsoleItemMeta | undefined;
  readonly execThreadMeta: ConsoleItemMeta | undefined;
  readonly discussionSessions: readonly DiscussionLaunchLinkHint[];
}): ResolvedLaunchParentInfo | null {
  const { runItem, swarmMeta, execThreadMeta, discussionSessions } = params;
  const swarmParent = swarmMeta?.parent_item_id?.trim() ?? '';
  const threadParent = execThreadMeta?.parent_item_id?.trim() ?? '';
  const metaParentId = swarmParent.length > 0 ? swarmParent : threadParent;

  if (metaParentId.length > 0) {
    const rawMode = swarmMeta?.execution_mode ?? execThreadMeta?.execution_mode;
    return {
      parentItemId: metaParentId,
      executionMode: resolveExecutionMode(rawMode, runItem),
      fallbackTitle: runItem.title,
    };
  }

  const launchFallback = findDiscussionLaunchFallback(discussionSessions, runItem.swarmRunId);
  if (launchFallback === null) {
    return null;
  }
  return {
    parentItemId: launchFallback.parentItemId,
    executionMode: resolveExecutionMode(launchFallback.executionMode, runItem),
    fallbackTitle:
      launchFallback.title.length > 0 ? launchFallback.title : runItem.title,
  };
}

function buildParentedThreadSummary(params: {
  readonly workspaceId: WorkspaceId;
  readonly execThreadId: string;
  readonly entry: InspectedWorkspaceSwarmEntry;
  readonly link: ResolvedLaunchParentInfo;
  readonly swarmMeta: ConsoleItemMeta | undefined;
  readonly execThreadMeta: ConsoleItemMeta | undefined;
  readonly formatRelativeAge: (updatedAtMs: number) => string;
}): ThreadSummary {
  const {
    workspaceId,
    execThreadId,
    entry,
    link,
    swarmMeta,
    execThreadMeta,
    formatRelativeAge,
  } = params;
  const runItem = entry.runItem;

  return {
    id: execThreadId,
    workspaceId,
    goalId: runItem.mode.hybridTarget?.goalId ?? null,
    swarmRunId: runItem.swarmRunId,
    kind: 'execution',
    executionMode: link.executionMode,
    status: resolveInspectedSwarmThreadStatus(entry),
    title: pickCustomTitle(
      execThreadMeta?.customTitle,
      swarmMeta?.customTitle,
      link.fallbackTitle,
    ),
    favorite: execThreadMeta?.isFavorite ?? swarmMeta?.isFavorite ?? false,
    relativeAge: formatRelativeAge(runItem.updatedAtMs),
    updatedAtMs: runItem.updatedAtMs,
    unread: runItem.state === 'ACTIVE',
    branchName: 'main',
    parentThreadId: link.parentItemId,
  };
}

function buildConversationThreadIfPresent(params: {
  readonly workspaceId: WorkspaceId;
  readonly unparentedRuns: readonly InspectedWorkspaceSwarmEntry[];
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
    isLiveSwarmRun(primaryUnparented.runItem) ||
    primaryUnparented.runItem.updatedAtMs > (convMeta?.updatedAtMs ?? 0);
  if (convMeta?.isDeleted === true && !hasNewerOrLiveRun) {
    dismissedThreadIds.add(convThreadId);
  }
  if (!hasNewerOrLiveRun && dismissedThreadIds.has(convThreadId)) {
    return null;
  }
  const resolvedStatuses = unparentedRuns.map(resolveInspectedSwarmThreadStatus);
  const convStatus: NonNullable<ThreadSummary['status']> = resolvedStatuses.includes('running')
    ? 'running'
    : (resolvedStatuses[0] ?? 'incomplete');
  return {
    id: convThreadId,
    workspaceId,
    goalId: primaryUnparented.runItem.mode.hybridTarget?.goalId ?? null,
    swarmRunId: primaryUnparented.runItem.swarmRunId,
    status: convStatus,
    title: pickCustomTitle(convMeta?.customTitle, null, primaryUnparented.runItem.title),
    favorite: convMeta?.isFavorite ?? false,
    relativeAge: formatRelativeAge(primaryUnparented.runItem.updatedAtMs),
    updatedAtMs: primaryUnparented.runItem.updatedAtMs,
    unread: unparentedRuns.some((r) => r.runItem.state === 'ACTIVE'),
    branchName: 'main',
  };
}

export function reconcileInspectedSwarmThreads(params: {
  readonly workspaceId: WorkspaceId;
  readonly orderedInspected: readonly InspectedWorkspaceSwarmEntry[];
  readonly metaByKey: ReadonlyMap<string, ConsoleItemMeta>;
  readonly discussionSessions: readonly DiscussionLaunchLinkHint[];
  readonly dismissedSwarmRunIds: Set<string>;
  readonly dismissedThreadIds: Set<string>;
  readonly formatRelativeAge: (updatedAtMs: number) => string;
}): readonly ThreadSummary[] {
  const {
    workspaceId,
    orderedInspected,
    metaByKey,
    discussionSessions,
    dismissedSwarmRunIds,
    dismissedThreadIds,
    formatRelativeAge,
  } = params;

  const parentedThreadSummaries: ThreadSummary[] = [];
  const unparentedRuns: InspectedWorkspaceSwarmEntry[] = [];

  for (const entry of orderedInspected) {
    const runItem = entry.runItem;
    const execThreadId = `exec-${runItem.swarmRunId}`;
    const swarmMeta = metaByKey.get(`swarm:${runItem.swarmRunId}`);
    const execThreadMeta = metaByKey.get(`thread:${execThreadId}`);
    const isDeleted = isSwarmRunMarkedDeleted({
      swarmRunId: runItem.swarmRunId,
      metaByKey,
      dismissedSwarmRunIds,
      dismissedThreadIds,
    });
    const link = resolveSwarmParentLink({
      runItem,
      swarmMeta,
      execThreadMeta,
      discussionSessions,
    });

    if (link !== null) {
      if (isDeleted) {
        dismissedSwarmRunIds.add(runItem.swarmRunId);
        dismissedThreadIds.add(execThreadId);
        continue;
      }
      parentedThreadSummaries.push(
        buildParentedThreadSummary({
          workspaceId,
          execThreadId,
          entry,
          link,
          swarmMeta,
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
