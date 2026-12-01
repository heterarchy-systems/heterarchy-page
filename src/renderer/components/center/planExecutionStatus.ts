import type {
  ChatOrchestrationCardView,
  ChatTurnMessageView,
  SwarmRunView,
  ThreadSummary,
} from '../types/uiModels';
import { deriveSwarmMemberWaveStatus } from './waveDagProjection';

export type PlanExecutionLifecycleState = 'running' | 'completed' | 'terminated';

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
  readonly badgeLabel: string;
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

export function formatPlanExecutionBadgeLabel(
  executionMode: 'dag' | 'swarm',
  state: PlanExecutionLifecycleState,
): string {
  const modePrefix = executionMode === 'swarm' ? 'Swarm' : 'DAG';
  switch (state) {
    case 'running':
      return `${modePrefix} 진행 중`;
    case 'completed':
      return `${modePrefix} 완료`;
    case 'terminated':
      return `${modePrefix} 종료됨`;
  }
}

export function deriveSwarmRunLifecycleState(
  swarm: SwarmRunView,
  pausedRunIds: ReadonlySet<string>,
): PlanExecutionLifecycleState {
  if (swarm.state === 'SETTLED' || swarm.state === 'CANDIDATE_READY') {
    return 'completed';
  }
  if (swarm.state === 'ABORTED' || pausedRunIds.has(swarm.swarmRunId)) {
    return 'terminated';
  }
  if (swarm.members.length === 0) {
    return 'running';
  }
  const memberStatuses = swarm.members.map((member) => deriveSwarmMemberWaveStatus(member, swarm));
  if (memberStatuses.every((status) => status === 'DONE')) {
    return 'completed';
  }
  if (memberStatuses.some((status) => status === 'ACTIVE')) {
    return 'running';
  }
  if (memberStatuses.some((status) => status === 'FAILED' || status === 'UNKNOWN')) {
    return 'terminated';
  }
  return 'running';
}

function findLatestOrchestrationCard(
  messages: readonly ChatTurnMessageView[] | undefined,
): ChatOrchestrationCardView | undefined {
  if (messages === undefined) {
    return undefined;
  }
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const card = messages[index]?.orchestrationCard;
    if (card !== undefined) {
      return card;
    }
  }
  return undefined;
}

function isAssistantFailureMessage(msg: ChatTurnMessageView): boolean {
  return msg.executionStatus === 'failed' || msg.executionStatus === 'unavailable';
}

export function deriveDraftExecutionLifecycleState(
  draft: PlanExecutionDraftHint,
  swarmState: PlanExecutionLifecycleState | undefined,
): PlanExecutionLifecycleState {
  if (draft.awaitingReply === true) {
    return 'running';
  }
  const cardState = findLatestOrchestrationCard(draft.messages)?.state;
  if (cardState === 'ABORTED' || cardState === 'FAILED' || cardState === 'UNKNOWN') {
    return 'terminated';
  }
  if (cardState === 'COMPLETED') {
    return swarmState === 'terminated' ? 'terminated' : 'completed';
  }
  if (swarmState !== undefined) {
    return swarmState;
  }
  if (draft.messages?.some(isAssistantFailureMessage) === true) {
    return 'terminated';
  }
  return draft.swarmRunId !== undefined && draft.swarmRunId !== null ? 'completed' : 'terminated';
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
    const state = deriveDraftExecutionLifecycleState(draft, matchedSwarm);
    const runKey = swarmId ?? draft.threadId;
    const summary: PlanExecutionStatusSummary = {
      runId: runKey,
      threadId: draft.threadId,
      executionMode: draft.executionMode,
      state,
      badgeLabel: formatPlanExecutionBadgeLabel(draft.executionMode, state),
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
        thread.status === 'running' ? 'running' : 'completed';
      const state = swarmStateById.get(thread.swarmRunId)?.state ?? fallbackState;
      const summary: PlanExecutionStatusSummary = {
        runId: thread.swarmRunId,
        threadId: thread.id,
        executionMode: mode,
        state,
        badgeLabel: formatPlanExecutionBadgeLabel(mode, state),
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
        badgeLabel: formatPlanExecutionBadgeLabel('dag', state),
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
    const aligned: PlanExecutionStatusSummary = {
      ...known,
      executionMode: mode,
      badgeLabel: formatPlanExecutionBadgeLabel(mode, known.state),
    };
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
    badgeLabel: formatPlanExecutionBadgeLabel(fallbackMode, 'terminated'),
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
