import {
  parseActivityId,
  parseGoalId,
  parseNodeId,
  parseWorkspaceId,
  type ActivityId,
  type GoalId,
  type NodeId,
  type WorkspaceId,
} from '../../../shared/ids';
import { resolveLinkedDagRunForDagStudio } from '../../api/dagRunWorkerBriefIsolation';
import type {
  CliExecutionUsageReceipt,
  ExecutionSnapshotFilterParams,
  ForgeDashboardDagNode,
  ForgeDashboardDagNodeStatus,
  ForgeDagProgressResponse,
} from '../../api/types';
import type {
  ActiveThreadView,
  ChatOrchestrationCardView,
  ChatTurnMessageView,
  DagEdgeView,
  DagNodeView,
  DagRunHistoryItem,
  DagRunView,
  DagStateView,
  ThreadSummary,
} from '../types/uiModels';
import { normalizeWaveRoleKind } from './dag-studio/dagRoleMeta';
import type { WaveRoleKind } from './dag-studio/dagStudioTypes';
import {
  deriveDagRunMemberWaveStatus,
  mapWaveLifecycle,
  mapWaveStatusToDashboardNodeStatus,
  normalizeProjectedWaveMembers,
  reconstructDagAgentSlotsFromDagRun,
  resolveNodeWaveIndex,
  waveRoleTitleLabel,
  type NormalizedWaveMember,
  type WaveMemberStatus,
} from './dag-studio/waveMemberStatus';
import {
  extractCleanResponseFromStreamText,
  extractPromptFromDagRunEvents,
  findLatestDagOrchestrationCard,
} from './dag-studio/wavePromptExtractor';
import {
  isSingleCoordinatorAwaitingDownstream,
  resolveProjectedDagCompletionStates,
} from './dagNodeSubagentSlots';

export {
  deriveDagRunMemberWaveStatus,
  extractCleanResponseFromStreamText,
  extractPromptFromDagRunEvents,
  mapWaveStatusToDashboardNodeStatus,
  normalizeWaveRoleKind,
  reconstructDagAgentSlotsFromDagRun,
  resolveLinkedDagRunForDagStudio,
  resolveNodeWaveIndex,
  type WaveMemberStatus,
  type WaveRoleKind,
};

export interface WaveProjectedMemberMeta {
  readonly memberId: string;
  readonly handle: string;
  readonly roleKind: WaveRoleKind;
  readonly waveIndex: number;
  readonly snapshotId: string | null;
  readonly snapshotFilter?: Omit<ExecutionSnapshotFilterParams, 'fromOffset'> | undefined;
  readonly usageReceipt?: CliExecutionUsageReceipt | null | undefined;
  readonly output?: string | undefined;
  readonly detail?: string | undefined;
}

export interface ProjectedWaveDagResult {
  readonly dagState: Extract<DagStateView, { readonly kind: 'found' }>;
  readonly dagProgress: ForgeDagProgressResponse;
  readonly dagRunItem: DagRunHistoryItem;
  readonly dagRunId: string;
  readonly matchedDagRun: DagRunView | null;
  readonly memberByNodeId: ReadonlyMap<string, WaveProjectedMemberMeta>;
}

export interface WaveDraftTurnInput {
  readonly title: string;
  readonly messages?: readonly ChatTurnMessageView[] | undefined;
  readonly executionMode?: 'dag' | undefined;
  readonly dagRunId?: string | null | undefined;
  readonly goalId?: string | null | undefined;
  readonly awaitingReply?: boolean | undefined;
}

function safeParseId<T>(parser: (raw: string) => T, raw: string): T | null {
  try {
    return parser(raw);
  } catch {
    return null;
  }
}

function deterministicWaveUuid(prefixHex: string, index: number): string {
  return `${prefixHex}-0000-4000-8000-${String(index + 1).padStart(12, '0')}`;
}

function firstDefined(candidates: readonly (string | undefined)[]): string | undefined {
  return candidates.find((value) => value !== undefined);
}

function resolveWaveId<T>(
  parser: (raw: string) => T,
  candidates: readonly (string | undefined)[],
  fallbackPrefix: string,
): T {
  for (const candidate of candidates) {
    if (candidate === undefined) {
      continue;
    }
    const parsed = safeParseId(parser, candidate);
    if (parsed !== null) {
      return parsed;
    }
  }
  return parser(deterministicWaveUuid(fallbackPrefix, 0));
}

function hasExplicitWaveDagIntent(params: {
  readonly dagCard: ChatOrchestrationCardView | undefined;
  readonly activeDraftTurn: WaveDraftTurnInput | null;
  readonly activeThreadSummary: ThreadSummary | null;
  readonly targetRunId: string | null;
  readonly matchedDagRun: DagRunView | null;
}): boolean {
  if (
    params.dagCard !== undefined ||
    params.activeDraftTurn?.executionMode === 'dag' ||
    params.activeThreadSummary?.executionMode === 'dag'
  ) {
    return true;
  }
  return params.targetRunId !== null && params.matchedDagRun !== null;
}

function groupMembersIntoWaves(
  members: readonly NormalizedWaveMember[],
): readonly (readonly NormalizedWaveMember[])[] {
  return [
    members.filter((m) => m.roleKind === 'RESEARCHER'),
    members.filter((m) => m.roleKind === 'COORDINATOR'),
    members.filter((m) => m.roleKind === 'WORKER'),
    members.filter((m) => m.roleKind === 'REVIEWER' || m.roleKind === 'VERIFIER'),
    members.filter((m) => m.roleKind === 'SYNTHESIZER'),
  ].filter((wave) => wave.length > 0);
}

function buildWaveEdges(
  waves: readonly (readonly NormalizedWaveMember[])[],
): readonly DagEdgeView[] {
  const dagEdges: DagEdgeView[] = [];
  for (let waveIndex = 1; waveIndex < waves.length; waveIndex += 1) {
    const upstreamWave = waves[waveIndex - 1] ?? [];
    const currentWave = waves[waveIndex] ?? [];
    for (const up of upstreamWave) {
      dagEdges.push(...currentWave.map((down) => ({ upstream: up.memberId, downstream: down.memberId })));
    }
  }
  return dagEdges;
}

function buildSingleWaveNode(
  member: NormalizedWaveMember,
  ordinal: number,
  waveIndex: number,
  upstreamIds: readonly string[],
  upstreamAllDone: boolean,
): {
  readonly dagNode: DagNodeView;
  readonly progressNode: ForgeDashboardDagNode;
  readonly meta: WaveProjectedMemberMeta;
} {
  const title = `@${member.handle} · ${waveRoleTitleLabel(member.roleKind)}`;
  const usageSpread = member.usageReceipt !== undefined ? { usageReceipt: member.usageReceipt } : {};
  return {
    dagNode: {
      nodeId: member.memberId,
      ordinal,
      title,
      objective: member.objective,
      acceptance: member.modelLabel !== undefined ? [`모델: ${member.modelLabel}`] : [],
      lifecycle: mapWaveLifecycle(member.status),
      lifecycleReason: member.detail ?? null,
      status: member.status === 'WAITING' ? (upstreamAllDone ? 'ready' : 'pending') : mapWaveLifecycle(member.status),
      waitingOn: upstreamIds,
      revision: 1,
      evidenceCount: null,
      snapshotId: member.snapshotId,
      roleKind: member.roleKind,
      ...usageSpread,
    },
    progressNode: {
      nodeId: safeParseId<NodeId>(parseNodeId, member.memberId) ?? parseNodeId(deterministicWaveUuid('55555555', ordinal)),
      title,
      nodeRevision: 1,
      status: mapWaveStatusToDashboardNodeStatus(member.status),
    },
    meta: {
      memberId: member.memberId,
      handle: member.handle,
      roleKind: member.roleKind,
      waveIndex,
      snapshotId: member.snapshotId,
      snapshotFilter: member.snapshotFilter,
      ...usageSpread,
      output: member.output,
      detail: member.detail,
    },
  };
}

function buildWaveNodes(waves: readonly (readonly NormalizedWaveMember[])[]): {
  readonly dagNodes: readonly DagNodeView[];
  readonly progressNodes: readonly ForgeDashboardDagNode[];
  readonly memberByNodeId: ReadonlyMap<string, WaveProjectedMemberMeta>;
} {
  const dagNodes: DagNodeView[] = [];
  const progressNodes: ForgeDashboardDagNode[] = [];
  const memberByNodeId = new Map<string, WaveProjectedMemberMeta>();
  let ordinal = 0;

  for (let waveIndex = 0; waveIndex < waves.length; waveIndex += 1) {
    const wave = waves[waveIndex] ?? [];
    const upstreamWave = waveIndex > 0 ? (waves[waveIndex - 1] ?? []) : [];
    const upstreamIds = upstreamWave.map((m) => m.memberId);
    const upstreamAllDone = upstreamWave.every((m) => m.status === 'DONE');

    for (const member of wave) {
      ordinal += 1;
      const entry = buildSingleWaveNode(member, ordinal, waveIndex, upstreamIds, upstreamAllDone);
      dagNodes.push(entry.dagNode);
      progressNodes.push(entry.progressNode);
      memberByNodeId.set(member.memberId, entry.meta);
    }
  }
  return { dagNodes, progressNodes, memberByNodeId };
}

function resolveWaveEndedAtMs(
  runItemState: DagRunHistoryItem['state'],
  matchedDagRun: DagRunView | null,
  messages: readonly ChatTurnMessageView[] | undefined,
): number | undefined {
  if (matchedDagRun?.endedAtMs !== undefined) {
    return matchedDagRun.endedAtMs;
  }
  if (runItemState === 'ACTIVE') {
    return undefined;
  }
  const fallbackEventTs = matchedDagRun?.events.at(-1)?.createdAtMs;
  return fallbackEventTs ?? messages?.at(-1)?.createdAtMs ?? matchedDagRun?.timestampMs;
}

interface WaveKpiContext {
  readonly runId: string;
  readonly goalId: GoalId;
  readonly workspaceId: WorkspaceId;
  readonly activityId: ActivityId;
  readonly title: string;
  readonly normalizedMembers: readonly NormalizedWaveMember[];
  readonly dagNodes: readonly DagNodeView[];
  readonly dagEdges: readonly DagEdgeView[];
  readonly progressNodes: readonly ForgeDashboardDagNode[];
  readonly memberByNodeId: ReadonlyMap<string, WaveProjectedMemberMeta>;
  readonly dagCard: ChatOrchestrationCardView | undefined;
  readonly matchedDagRun: DagRunView | null;
  readonly awaitingReply: boolean | undefined;
  readonly messages: readonly ChatTurnMessageView[] | undefined;
}

function reconcileWaveKpis(ctx: WaveKpiContext): ProjectedWaveDagResult {
  const count = (target: ForgeDashboardDagNodeStatus): number =>
    ctx.progressNodes.filter((n) => n.status === target).length;
  const counts = {
    pending: count('pending'),
    running: count('running'),
    stopped: count('stopped'),
    verified: count('verified'),
    failed: count('failed'),
    unknown: count('unknown'),
  };
  const { canonicalStatus, runItemState } = resolveProjectedDagCompletionStates({
    progressNodesCount: ctx.progressNodes.length,
    counts,
    singleCoordAwaiting: isSingleCoordinatorAwaitingDownstream({
      normalizedMembers: ctx.normalizedMembers,
      awaitingReply: ctx.awaitingReply,
      dagCardState: ctx.dagCard?.state,
      matchedDagRun: ctx.matchedDagRun,
    }),
    dagCardState: ctx.dagCard?.state,
    matchedDagRunState: ctx.matchedDagRun?.state,
  });
  const timestampMs = ctx.matchedDagRun?.timestampMs ?? ctx.messages?.at(0)?.createdAtMs;
  const endedAtMs = resolveWaveEndedAtMs(runItemState, ctx.matchedDagRun, ctx.messages);
  return {
    dagState: {
      kind: 'found',
      goalId: ctx.goalId,
      dagRevision: 1,
      headRevision: 1,
      nodes: ctx.dagNodes,
      edges: ctx.dagEdges,
      lineage: [],
    },
    dagProgress: {
      workspaceId: ctx.workspaceId,
      activityId: ctx.activityId,
      goalId: ctx.goalId,
      goalRevision: 1,
      dagRevision: 1,
      revisionId: ctx.runId,
      sourceState: 'current',
      nodes: ctx.progressNodes,
      counts,
      canonical: { status: canonicalStatus },
    },
    dagRunItem: {
      dagRunId: `dag-run-${ctx.runId}`,
      goalId: ctx.goalId,
      title: ctx.title,
      dagRevision: 1,
      state: runItemState,
      updatedAtLabel: runItemState === 'ACTIVE' ? 'running' : 'done',
      ...(timestampMs !== undefined ? { timestampMs } : {}),
      ...(endedAtMs !== undefined ? { endedAtMs } : {}),
      nodes: ctx.dagNodes,
      edges: ctx.dagEdges,
      lineage: [],
    },
    dagRunId: ctx.runId,
    matchedDagRun: ctx.matchedDagRun,
    memberByNodeId: ctx.memberByNodeId,
  };
}

interface ProjectWaveParams {
  readonly dagState: DagStateView;
  readonly activeThreadSummary: ThreadSummary | null;
  readonly activeDraftTurn: WaveDraftTurnInput | null;
  readonly resolvedActiveThread: ActiveThreadView | null;
  readonly dagRun: DagRunView | null;
  readonly dagRunHistory: readonly DagRunView[];
  readonly activeWorkspaceId: string | null;
}

function resolveWaveIdentity(
  params: ProjectWaveParams,
  dagCard: ChatOrchestrationCardView | undefined,
  matchedDagRun: DagRunView | null,
) {
  const runId =
    firstDefined([dagCard?.runId, matchedDagRun?.dagRunId]) ?? deterministicWaveUuid('11111111', 0);
  const title =
    firstDefined([
      params.activeThreadSummary?.title,
      params.activeDraftTurn?.title,
      dagCard?.title,
      matchedDagRun?.title,
    ]) ?? '3-Wave DAG 실행';
  const rawWorkspace = firstDefined([matchedDagRun?.workspaceId, params.activeWorkspaceId ?? undefined]);
  return {
    runId,
    title,
    goalId: resolveWaveId<GoalId>(parseGoalId, [dagCard?.goalId, runId], '22222222'),
    workspaceId: resolveWaveId<WorkspaceId>(parseWorkspaceId, [rawWorkspace], '33333333'),
    activityId: resolveWaveId<ActivityId>(parseActivityId, [runId], '44444444'),
  };
}

function resolveMatchedWaveRun(
  params: ProjectWaveParams,
  targetRunId: string | null,
): DagRunView | null {
  if (targetRunId !== null) {
    return (
      params.dagRunHistory.find((r) => r.dagRunId === targetRunId) ??
      (params.dagRun?.dagRunId === targetRunId ? params.dagRun : null)
    );
  }
  return params.activeThreadSummary === null && params.activeDraftTurn === null
    ? params.dagRun
    : null;
}

function resolveWaveTargetRunId(
  params: ProjectWaveParams,
  dagCard: ChatOrchestrationCardView | undefined,
): string | null {
  return (
    dagCard?.runId ?? params.activeDraftTurn?.dagRunId ?? params.activeThreadSummary?.dagRunId ?? null
  );
}

export function projectOrchestrationWaveToDagState(
  params: ProjectWaveParams,
): ProjectedWaveDagResult | null {
  const messages = params.resolvedActiveThread?.messages ?? params.activeDraftTurn?.messages;
  const dagCard = findLatestDagOrchestrationCard(messages);
  const targetRunId = resolveWaveTargetRunId(params, dagCard);
  const matchedDagRun = resolveMatchedWaveRun(params, targetRunId);
  if (
    params.dagState.kind === 'found' &&
    !hasExplicitWaveDagIntent({
      dagCard,
      activeDraftTurn: params.activeDraftTurn,
      activeThreadSummary: params.activeThreadSummary,
      targetRunId,
      matchedDagRun,
    })
  ) {
    return null;
  }
  const hasMembers = matchedDagRun !== null && matchedDagRun.members.length > 0;
  if (dagCard === undefined && !hasMembers) {
    return null;
  }
  const normalizedMembers = normalizeProjectedWaveMembers(dagCard, matchedDagRun);
  if (normalizedMembers.length === 0) {
    return null;
  }
  const waves = groupMembersIntoWaves(normalizedMembers);
  const { dagNodes, progressNodes, memberByNodeId } = buildWaveNodes(waves);
  return reconcileWaveKpis({
    ...resolveWaveIdentity(params, dagCard, matchedDagRun),
    normalizedMembers,
    dagNodes,
    dagEdges: buildWaveEdges(waves),
    progressNodes,
    memberByNodeId,
    dagCard,
    matchedDagRun,
    awaitingReply: params.activeDraftTurn?.awaitingReply,
    messages,
  });
}

export function buildEffectiveDagHistory(params: {
  readonly projectedWaveDag: ProjectedWaveDagResult | null;
  readonly dagRunHistory: readonly DagRunView[];
  readonly dagHistory: readonly DagRunHistoryItem[];
  readonly activeWorkspaceId: string | null;
}): readonly DagRunHistoryItem[] {
  const { projectedWaveDag, dagRunHistory, dagHistory, activeWorkspaceId } = params;
  const merged: DagRunHistoryItem[] = [];
  const seenIds = new Set<string>();
  if (projectedWaveDag !== null) {
    merged.push(projectedWaveDag.dagRunItem);
    seenIds.add(projectedWaveDag.dagRunItem.dagRunId);
  }
  for (const run of dagRunHistory) {
    if (seenIds.has(`dag-run-${run.dagRunId}`)) {
      continue;
    }
    const projected = projectOrchestrationWaveToDagState({
      dagState: { kind: 'none' },
      activeThreadSummary: null,
      activeDraftTurn: null,
      resolvedActiveThread: null,
      dagRun: run,
      dagRunHistory,
      activeWorkspaceId: run.workspaceId.length > 0 ? run.workspaceId : activeWorkspaceId,
    });
    if (projected !== null && !seenIds.has(projected.dagRunItem.dagRunId)) {
      seenIds.add(projected.dagRunItem.dagRunId);
      merged.push({ ...projected.dagRunItem, ...(run.favorite === true ? { favorite: true } : {}) });
    }
  }
  for (const item of dagHistory) {
    if (!seenIds.has(item.dagRunId)) {
      seenIds.add(item.dagRunId);
      merged.push(item);
    }
  }
  return merged;
}
