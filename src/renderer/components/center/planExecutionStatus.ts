import {
  classifyDagRunLifecycle,
  classifyDraftExecutionLifecycle,
  threadStatusToDagRunLifecycle,
  type DagRunLifecycleState,
} from '../../api/dagRunLifecycleAuthority';
import type { ChatTurnMessageView, DagRunView, ThreadSummary } from '../types/uiModels';
import { deriveDagRunMemberWaveStatus } from './waveDagProjection';

export type PlanExecutionLifecycleState = DagRunLifecycleState;

export interface PlanLaunchHint {
  readonly runId: string;
  readonly executionMode: string;
  readonly title: string;
  readonly launchedAtMs: number;
}

export interface PlanHistoryBadgeInput {
  readonly planId: string;
  readonly planTitle: string;
  readonly recommendedMode: 'dag';
  readonly launches?: readonly PlanLaunchHint[] | undefined;
}

export interface PlanExecutionStatusSummary {
  readonly runId: string;
  readonly threadId?: string | undefined;
  readonly executionMode: 'dag';
  readonly state: PlanExecutionLifecycleState;
  readonly title: string;
}

export interface PlanExecutionDraftHint {
  readonly threadId: string;
  readonly title: string;
  readonly awaitingReply?: boolean | undefined;
  readonly executionMode?: 'dag' | undefined;
  readonly parentThreadId?: string | undefined;
  readonly dagRunId?: string | null | undefined;
  readonly messages?: readonly ChatTurnMessageView[] | undefined;
}

export interface PlanExecutionStatusIndex {
  readonly byRunId: ReadonlyMap<string, PlanExecutionStatusSummary>;
  readonly byParentSessionId: ReadonlyMap<string, readonly PlanExecutionStatusSummary[]>;
}

export interface PlanRerunGuardState {
  readonly kind: 'running' | 'past_record';
  readonly runIds: readonly string[];
  readonly threadIds: readonly string[];
  readonly executionMode: 'dag';
}

interface DagRunStateEntry {
  readonly run: DagRunView;
  readonly state: PlanExecutionLifecycleState;
}

/** i18n key for the plan execution badge; render with `t(key, { mode: planExecutionModeLabel() })`. */
export const PLAN_EXECUTION_BADGE_KEYS = {
  running: 'dag.planHistory.badgeRunning',
  completed: 'dag.planHistory.badgeCompleted',
  needs_decision: 'dag.planHistory.badgeNeedsDecision',
  incomplete: 'dag.planHistory.badgeIncomplete',
  terminated: 'dag.planHistory.badgeTerminated',
} as const satisfies Record<PlanExecutionLifecycleState, string>;

export function planExecutionModeLabel(): string {
  return 'DAG';
}

export function deriveDagRunLifecycleState(
  dagRun: DagRunView,
  pausedRunIds: ReadonlySet<string>,
): PlanExecutionLifecycleState {
  return classifyDagRunLifecycle({
    state: dagRun.state,
    members: dagRun.members,
    events: dagRun.events,
    driverStatus: dagRun.driverStatus,
    terminalDisposition: dagRun.terminalDisposition,
    paused: pausedRunIds.has(dagRun.dagRunId),
    hasFailedMember: dagRun.members.some((member) => {
      const status = deriveDagRunMemberWaveStatus(member, dagRun);
      return status === 'FAILED' || status === 'UNKNOWN';
    }),
  });
}

function appendParentSummary(
  target: Map<string, PlanExecutionStatusSummary[]>,
  parentId: string | undefined,
  summary: PlanExecutionStatusSummary,
): void {
  if (parentId === undefined || parentId.length === 0) {
    return;
  }
  const existing = target.get(parentId);
  if (existing === undefined) {
    target.set(parentId, [summary]);
    return;
  }
  if (!existing.some((item) => item.runId === summary.runId && item.threadId === summary.threadId)) {
    existing.push(summary);
  }
}

function collectDagRunStatesById(
  dagRunHistory: readonly DagRunView[],
  dagRun: DagRunView | null,
  pausedRunIds: readonly string[],
): Map<string, DagRunStateEntry> {
  const pausedSet = new Set(pausedRunIds);
  const byId = new Map<string, DagRunStateEntry>();
  for (const run of dagRunHistory) {
    byId.set(run.dagRunId, { run, state: deriveDagRunLifecycleState(run, pausedSet) });
  }
  if (dagRun !== null && !byId.has(dagRun.dagRunId)) {
    byId.set(dagRun.dagRunId, {
      run: dagRun,
      state: deriveDagRunLifecycleState(dagRun, pausedSet),
    });
  }
  return byId;
}

function indexDraftExecutions(
  draftThreads: readonly PlanExecutionDraftHint[],
  dagRunStateById: ReadonlyMap<string, DagRunStateEntry>,
  byRunId: Map<string, PlanExecutionStatusSummary>,
  byParent: Map<string, PlanExecutionStatusSummary[]>,
): void {
  for (const draft of draftThreads) {
    if (draft.executionMode === undefined) {
      continue;
    }
    const runId = draft.dagRunId ?? undefined;
    const matchedRun = runId !== undefined ? dagRunStateById.get(runId)?.state : undefined;
    const state = classifyDraftExecutionLifecycle(draft, matchedRun);
    const runKey = runId ?? draft.threadId;
    const summary: PlanExecutionStatusSummary = {
      runId: runKey,
      threadId: draft.threadId,
      executionMode: 'dag',
      state,
      title: draft.title,
    };
    byRunId.set(runKey, summary);
    appendParentSummary(byParent, draft.parentThreadId, summary);
  }
}

function indexWorkspaceThreadExecutions(
  threadsByWorkspace: ReadonlyMap<string, readonly ThreadSummary[]>,
  dagRunStateById: ReadonlyMap<string, DagRunStateEntry>,
  byRunId: Map<string, PlanExecutionStatusSummary>,
  byParent: Map<string, PlanExecutionStatusSummary[]>,
): void {
  for (const threadList of threadsByWorkspace.values()) {
    for (const thread of threadList) {
      if (thread.kind !== 'execution' || thread.dagRunId === null) {
        continue;
      }
      const existing = byRunId.get(thread.dagRunId);
      if (existing !== undefined) {
        appendParentSummary(byParent, thread.parentThreadId, existing);
        continue;
      }
      const fallbackState: PlanExecutionLifecycleState =
        thread.status === undefined ? 'incomplete' : threadStatusToDagRunLifecycle(thread.status);
      const state = dagRunStateById.get(thread.dagRunId)?.state ?? fallbackState;
      const summary: PlanExecutionStatusSummary = {
        runId: thread.dagRunId,
        threadId: thread.id,
        executionMode: 'dag',
        state,
        title: thread.title,
      };
      byRunId.set(thread.dagRunId, summary);
      appendParentSummary(byParent, thread.parentThreadId, summary);
    }
  }
}

export function buildPlanExecutionStatusIndex(params: {
  readonly dagRunHistory: readonly DagRunView[];
  readonly dagRun: DagRunView | null;
  readonly draftThreads: readonly PlanExecutionDraftHint[];
  readonly threadsByWorkspace: ReadonlyMap<string, readonly ThreadSummary[]>;
  readonly pausedRunIds: readonly string[];
}): PlanExecutionStatusIndex {
  const dagRunStateById = collectDagRunStatesById(
    params.dagRunHistory,
    params.dagRun,
    params.pausedRunIds,
  );
  const byRunId = new Map<string, PlanExecutionStatusSummary>();
  const byParent = new Map<string, PlanExecutionStatusSummary[]>();

  indexDraftExecutions(params.draftThreads, dagRunStateById, byRunId, byParent);
  indexWorkspaceThreadExecutions(params.threadsByWorkspace, dagRunStateById, byRunId, byParent);

  for (const [runId, { run, state }] of dagRunStateById.entries()) {
    if (!byRunId.has(runId)) {
      byRunId.set(runId, {
        runId,
        executionMode: 'dag',
        state,
        title: run.title,
      });
    }
  }

  return { byRunId, byParentSessionId: byParent };
}

function findLiveBadgeFromLaunches(
  launches: readonly PlanLaunchHint[],
  index: PlanExecutionStatusIndex,
): PlanExecutionStatusSummary | null {
  let firstKnown: PlanExecutionStatusSummary | null = null;
  for (const launch of launches) {
    const known = index.byRunId.get(launch.runId);
    if (known === undefined) {
      continue;
    }
    if (known.state === 'running') {
      return known;
    }
    if (firstKnown === null) {
      firstKnown = known;
    }
  }
  return firstKnown;
}

export function resolvePlanHistoryEntryBadge(params: {
  readonly entry: PlanHistoryBadgeInput;
  readonly isCurrentPlan: boolean;
  readonly sessionId: string;
  readonly index?: PlanExecutionStatusIndex | undefined;
}): PlanExecutionStatusSummary | null {
  const { entry, isCurrentPlan, sessionId, index } = params;
  const launches = entry.launches ?? [];

  if (index !== undefined) {
    const matchedLive = findLiveBadgeFromLaunches(launches, index);
    if (matchedLive !== null) {
      return matchedLive;
    }
    if (isCurrentPlan && launches.length === 0) {
      const sessionExecs = index.byParentSessionId.get(sessionId);
      const fallbackLive =
        sessionExecs?.find((item) => item.state === 'running') ?? sessionExecs?.[0];
      if (fallbackLive !== undefined) {
        return fallbackLive;
      }
    }
  }

  const latestLaunch = launches[0];
  if (latestLaunch === undefined) {
    return null;
  }
  return {
    runId: latestLaunch.runId,
    executionMode: 'dag',
    state: 'terminated',
    title: latestLaunch.title,
  };
}

export function resolvePlanRerunGuard(params: {
  readonly sessionId: string;
  readonly targetPlan: PlanHistoryBadgeInput | null;
  readonly requestedMode?: 'dag' | undefined;
  readonly index?: PlanExecutionStatusIndex | undefined;
}): PlanRerunGuardState | null {
  const { sessionId, targetPlan, index } = params;
  const runIdSet = new Set<string>();
  const threadIdSet = new Set<string>();
  let hasRunning = false;

  for (const exec of index?.byParentSessionId.get(sessionId) ?? []) {
    runIdSet.add(exec.runId);
    if (exec.threadId !== undefined) {
      threadIdSet.add(exec.threadId);
    }
    if (exec.state === 'running') {
      hasRunning = true;
    }
  }

  for (const launch of targetPlan?.launches ?? []) {
    runIdSet.add(launch.runId);
    const known = index?.byRunId.get(launch.runId);
    if (known?.threadId !== undefined) {
      threadIdSet.add(known.threadId);
    }
    if (known?.state === 'running') {
      hasRunning = true;
    }
  }

  if (runIdSet.size === 0 && threadIdSet.size === 0) {
    return null;
  }

  return {
    kind: hasRunning ? 'running' : 'past_record',
    runIds: Array.from(runIdSet),
    threadIds: Array.from(threadIdSet),
    executionMode: 'dag',
  };
}
