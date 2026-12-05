import {
  classifyDraftExecutionLifecycle,
  classifySwarmRunLifecycle,
  threadStatusToSwarmLifecycle,
  type SwarmLifecycleState,
} from '../../api/swarmLifecycleAuthority';
import type { ChatTurnMessageView, SwarmRunView, ThreadSummary } from '../types/uiModels';
import { deriveSwarmMemberWaveStatus } from './waveDagProjection';

export type PlanExecutionLifecycleState = SwarmLifecycleState;

export interface PlanLaunchHint {
  readonly runId: string;
  readonly executionMode: string;
  readonly title: string;
  readonly launchedAtMs: number;
}

export interface PlanHistoryBadgeInput {
  readonly planId: string;
  readonly planTitle: string;
  readonly recommendedMode: 'dag' | 'swarm';
  readonly launches?: readonly PlanLaunchHint[] | undefined;
}

export interface PlanExecutionStatusSummary {
  readonly runId: string;
  readonly threadId?: string | undefined;
  readonly executionMode: 'dag' | 'swarm';
  readonly state: PlanExecutionLifecycleState;
  readonly title: string;
}

export interface PlanExecutionDraftHint {
  readonly threadId: string;
  readonly title: string;
  readonly awaitingReply?: boolean | undefined;
  readonly executionMode?: 'dag' | 'swarm' | undefined;
  readonly parentThreadId?: string | undefined;
  readonly swarmRunId?: string | null | undefined;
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
  readonly executionMode: 'dag' | 'swarm';
}

interface SwarmStateEntry {
  readonly run: SwarmRunView;
  readonly state: PlanExecutionLifecycleState;
}

export function normalizePlanExecutionMode(rawMode: string | undefined): 'dag' | 'swarm' {
  return rawMode?.trim().toLowerCase() === 'swarm' ? 'swarm' : 'dag';
}

/** i18n key for the plan execution badge; render with `t(key, { mode: planExecutionModeLabel(mode) })`. */
export const PLAN_EXECUTION_BADGE_KEYS = {
  running: 'dag.planHistory.badgeRunning',
  completed: 'dag.planHistory.badgeCompleted',
  needs_decision: 'dag.planHistory.badgeNeedsDecision',
  incomplete: 'dag.planHistory.badgeIncomplete',
  terminated: 'dag.planHistory.badgeTerminated',
} as const satisfies Record<PlanExecutionLifecycleState, string>;

export function planExecutionModeLabel(executionMode: 'dag' | 'swarm'): string {
  return executionMode === 'swarm' ? 'Swarm' : 'DAG';
}

export function deriveSwarmRunLifecycleState(
  swarm: SwarmRunView,
  pausedRunIds: ReadonlySet<string>,
): PlanExecutionLifecycleState {
  return classifySwarmRunLifecycle({
    state: swarm.state,
    members: swarm.members,
    messages: swarm.messages,
    driverStatus: swarm.driverStatus,
    terminalDisposition: swarm.terminalDisposition,
    paused: pausedRunIds.has(swarm.swarmRunId),
    hasFailedMember: swarm.members.some((member) => {
      const status = deriveSwarmMemberWaveStatus(member, swarm);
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

function collectSwarmStatesById(
  swarmHistory: readonly SwarmRunView[],
  swarmRun: SwarmRunView | null,
  pausedRunIds: readonly string[],
): Map<string, SwarmStateEntry> {
  const pausedSet = new Set(pausedRunIds);
  const byId = new Map<string, SwarmStateEntry>();
  for (const run of swarmHistory) {
    byId.set(run.swarmRunId, { run, state: deriveSwarmRunLifecycleState(run, pausedSet) });
  }
  if (swarmRun !== null && !byId.has(swarmRun.swarmRunId)) {
    byId.set(swarmRun.swarmRunId, {
      run: swarmRun,
      state: deriveSwarmRunLifecycleState(swarmRun, pausedSet),
    });
  }
  return byId;
}

function indexDraftExecutions(
  draftThreads: readonly PlanExecutionDraftHint[],
  swarmStateById: ReadonlyMap<string, SwarmStateEntry>,
  byRunId: Map<string, PlanExecutionStatusSummary>,
  byParent: Map<string, PlanExecutionStatusSummary[]>,
): void {
  for (const draft of draftThreads) {
    if (draft.executionMode === undefined) {
      continue;
    }
    const swarmId = draft.swarmRunId ?? undefined;
    const matchedSwarm = swarmId !== undefined ? swarmStateById.get(swarmId)?.state : undefined;
    const state = classifyDraftExecutionLifecycle(draft, matchedSwarm);
    const runKey = swarmId ?? draft.threadId;
    const summary: PlanExecutionStatusSummary = {
      runId: runKey,
      threadId: draft.threadId,
      executionMode: draft.executionMode,
      state,
      title: draft.title,
    };
    byRunId.set(runKey, summary);
    appendParentSummary(byParent, draft.parentThreadId, summary);
  }
}

function indexWorkspaceThreadExecutions(
  threadsByWorkspace: ReadonlyMap<string, readonly ThreadSummary[]>,
  swarmStateById: ReadonlyMap<string, SwarmStateEntry>,
  byRunId: Map<string, PlanExecutionStatusSummary>,
  byParent: Map<string, PlanExecutionStatusSummary[]>,
): void {
  for (const threadList of threadsByWorkspace.values()) {
    for (const thread of threadList) {
      if (thread.kind !== 'execution' || thread.swarmRunId === null) {
        continue;
      }
      const existing = byRunId.get(thread.swarmRunId);
      if (existing !== undefined) {
        appendParentSummary(byParent, thread.parentThreadId, existing);
        continue;
      }
      const mode = normalizePlanExecutionMode(thread.executionMode);
      const fallbackState: PlanExecutionLifecycleState =
        thread.status === undefined ? 'incomplete' : threadStatusToSwarmLifecycle(thread.status);
      const state = swarmStateById.get(thread.swarmRunId)?.state ?? fallbackState;
      const summary: PlanExecutionStatusSummary = {
        runId: thread.swarmRunId,
        threadId: thread.id,
        executionMode: mode,
        state,
        title: thread.title,
      };
      byRunId.set(thread.swarmRunId, summary);
      appendParentSummary(byParent, thread.parentThreadId, summary);
    }
  }
}

export function buildPlanExecutionStatusIndex(params: {
  readonly swarmHistory: readonly SwarmRunView[];
  readonly swarmRun: SwarmRunView | null;
  readonly draftThreads: readonly PlanExecutionDraftHint[];
  readonly threadsByWorkspace: ReadonlyMap<string, readonly ThreadSummary[]>;
  readonly pausedRunIds: readonly string[];
}): PlanExecutionStatusIndex {
  const swarmStateById = collectSwarmStatesById(
    params.swarmHistory,
    params.swarmRun,
    params.pausedRunIds,
  );
  const byRunId = new Map<string, PlanExecutionStatusSummary>();
  const byParent = new Map<string, PlanExecutionStatusSummary[]>();

  indexDraftExecutions(params.draftThreads, swarmStateById, byRunId, byParent);
  indexWorkspaceThreadExecutions(params.threadsByWorkspace, swarmStateById, byRunId, byParent);

  for (const [runId, { run, state }] of swarmStateById.entries()) {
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
    const mode = normalizePlanExecutionMode(launch.executionMode);
    const aligned: PlanExecutionStatusSummary = { ...known, executionMode: mode };
    if (aligned.state === 'running') {
      return aligned;
    }
    if (firstKnown === null) {
      firstKnown = aligned;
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
  const fallbackMode = normalizePlanExecutionMode(latestLaunch.executionMode);
  return {
    runId: latestLaunch.runId,
    executionMode: fallbackMode,
    state: 'terminated',
    title: latestLaunch.title,
  };
}

export function resolvePlanRerunGuard(params: {
  readonly sessionId: string;
  readonly targetPlan: PlanHistoryBadgeInput | null;
  readonly requestedMode: 'dag' | 'swarm';
  readonly index?: PlanExecutionStatusIndex | undefined;
}): PlanRerunGuardState | null {
  const { sessionId, targetPlan, requestedMode, index } = params;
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
    executionMode: requestedMode,
  };
}
