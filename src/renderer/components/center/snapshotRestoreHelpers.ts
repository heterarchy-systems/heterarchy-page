import type { NodeId, SnapshotId, WorkspaceId } from '../../../shared/ids';
import type { GatewayClient } from '../../api/gatewayClient';
import {
  readPersistedSnapshotOutputText,
  tryParseNodeId,
  tryParseSnapshotId,
  tryParseWorkspaceId,
  type SnapshotOutputStreamReader,
} from '../../api/snapshotOutputHelpers';
import { resolveObservableMemberSnapshotId } from '../../api/dagRunSnapshot';
import type { ExecutionSnapshotFilterParams } from '../../api/types';
import type { StreamBufferStore, StreamStoreSnapshot } from '../../stores/streamBufferStore';
import type {
  DagEdgeView,
  DagNodeView,
  DagRunHistoryItem,
  DagRunMemberView,
  DagRunView,
  DagStateView,
} from '../types/uiModels';
import { collectStreamTextByNodeId } from './dagRunAuthority';
import {
  computeDagNodeRerunPlan,
  settleRerunPlanAgainstOutputs,
  type DagNodeRerunPlanInput,
  type DagNodeRerunPlan,
} from './dagNodeRerunPlan';
import {
  projectOrchestrationWaveToDagState,
  type ProjectedWaveDagResult,
} from './waveDagProjection';

function readNodeBufferText(snapshot: StreamStoreSnapshot, nodeId: NodeId): string | undefined {
  const boundSnapshotId = snapshot.nodeBindings.get(nodeId);
  return boundSnapshotId !== undefined ? snapshot.entries.get(boundSnapshotId)?.text : undefined;
}

function resolveAuthoritativeNodesAndEdges(params: {
  readonly authoritativeDagRun: DagRunView;
  readonly effectiveDagState: DagStateView;
  readonly projectedWaveDag: ProjectedWaveDagResult | null;
}): {
  readonly nodes: readonly DagNodeView[];
  readonly edges: readonly DagEdgeView[];
  readonly memberByNodeId: ProjectedWaveDagResult['memberByNodeId'] | undefined;
} {
  if (
    params.projectedWaveDag !== null &&
    params.projectedWaveDag.dagRunId === params.authoritativeDagRun.dagRunId
  ) {
    return {
      nodes: params.projectedWaveDag.dagState.nodes,
      edges: params.projectedWaveDag.dagState.edges,
      memberByNodeId: params.projectedWaveDag.memberByNodeId,
    };
  }
  const freshlyProjected = projectOrchestrationWaveToDagState({
    dagState: { kind: 'none' },
    activeThreadSummary: null,
    activeDraftTurn: null,
    resolvedActiveThread: null,
    dagRun: params.authoritativeDagRun,
    dagRunHistory: [params.authoritativeDagRun],
    activeWorkspaceId: params.authoritativeDagRun.workspaceId,
  });
  if (freshlyProjected !== null) {
    return {
      nodes: freshlyProjected.dagState.nodes,
      edges: freshlyProjected.dagState.edges,
      memberByNodeId: freshlyProjected.memberByNodeId,
    };
  }
  if (params.effectiveDagState.kind === 'found') {
    return {
      nodes: params.effectiveDagState.nodes,
      edges: params.effectiveDagState.edges,
      memberByNodeId: params.projectedWaveDag?.memberByNodeId,
    };
  }
  return { nodes: [], edges: [], memberByNodeId: undefined };
}

export interface NodeRerunContextResult {
  readonly plan: DagNodeRerunPlan;
  readonly priorWaveContext: string;
  readonly reusedOutputsByRosterName: ReadonlyMap<string, string>;
}

export function applyReusedSnapshotSeed(params: {
  readonly memberId: string;
  readonly snapshotId: SnapshotId;
  readonly workspaceId: WorkspaceId;
  readonly reusedText: string;
  readonly seedCompletedBuffer: (seed: {
    readonly snapshotId: SnapshotId;
    readonly workspaceId: WorkspaceId;
    readonly nodeId?: NodeId;
    readonly text: string;
  }) => void;
}): void {
  const parsedNodeId = tryParseNodeId(params.memberId);
  params.seedCompletedBuffer({
    snapshotId: params.snapshotId,
    workspaceId: params.workspaceId,
    text: params.reusedText,
    ...(parsedNodeId !== null ? { nodeId: parsedNodeId } : {}),
  });
}

export function buildNodeRerunSubmissionFields(ctx: NodeRerunContextResult): {
  readonly startFromWaveIndex: number;
  readonly priorWaveContext?: string | undefined;
  readonly reusedRosterNames?: ReadonlySet<string> | undefined;
  readonly reusedOutputsByRosterName?: ReadonlyMap<string, string> | undefined;
} {
  return {
    startFromWaveIndex: ctx.plan.effectiveStartWaveIndex,
    ...(ctx.priorWaveContext.length > 0 ? { priorWaveContext: ctx.priorWaveContext } : {}),
    ...(ctx.plan.reusedRosterNames.size > 0
      ? { reusedRosterNames: ctx.plan.reusedRosterNames }
      : {}),
    ...(ctx.reusedOutputsByRosterName.size > 0
      ? { reusedOutputsByRosterName: ctx.reusedOutputsByRosterName }
      : {}),
  };
}

export function buildInMemoryNodeRerunContext(params: {
  readonly dagState: DagStateView;
  readonly projectedWaveDag: ProjectedWaveDagResult | null;
  readonly streamSnapshot: StreamStoreSnapshot;
  readonly waveIndex: number;
  readonly targetNodeId?: string | undefined;
}): NodeRerunContextResult {
  const nodes = params.dagState.kind === 'found' ? params.dagState.nodes : [];
  const edges = params.dagState.kind === 'found' ? params.dagState.edges : [];
  const planInput: DagNodeRerunPlanInput = {
    nodes,
    edges,
    targetWaveIndex: params.waveIndex,
    targetNodeId: params.targetNodeId,
    memberByNodeId: params.projectedWaveDag?.memberByNodeId,
  };
  const streamTextByNodeId = collectStreamTextByNodeId({
    nodes,
    readBySnapshotId: (raw) => {
      const snap = tryParseSnapshotId(raw);
      return snap !== null ? params.streamSnapshot.entries.get(snap)?.text : undefined;
    },
    readByNodeId: (raw) => {
      const parsedNode = tryParseNodeId(raw);
      return parsedNode !== null ? readNodeBufferText(params.streamSnapshot, parsedNode) : undefined;
    },
  });
  return settleRerunPlanAgainstOutputs({
    planInput,
    plan: computeDagNodeRerunPlan(planInput),
    streamTextByNodeId,
  });
}

/**
 * Computes exact node-specific downstream rerun plan + verbatim handoff context +
 * per-roster reused outputs AFTER authoritative SQLite reload, fetching persisted stream
 * output for EVERY verified reused node (both upstream waves AND verified siblings in the
 * target wave).
 */
export async function fetchAndBuildNodeRerunContextForRetry(params: {
  readonly client: SnapshotOutputStreamReader;
  readonly workspaceId: WorkspaceId;
  readonly authoritativeDagRun: DagRunView;
  readonly effectiveDagState: DagStateView;
  readonly projectedWaveDag: ProjectedWaveDagResult | null;
  readonly streamSnapshot: StreamStoreSnapshot;
  readonly waveIndex: number;
  readonly targetNodeId?: string | undefined;
  readonly seedCompletedBuffer?:
    | ((seed: {
        readonly snapshotId: SnapshotId;
        readonly workspaceId: WorkspaceId;
        readonly nodeId?: NodeId;
        readonly text: string;
        readonly exitCode?: number | null;
      }) => void)
    | undefined;
}): Promise<NodeRerunContextResult> {
  const { nodes, edges, memberByNodeId } = resolveAuthoritativeNodesAndEdges(params);
  const planInput: DagNodeRerunPlanInput = {
    nodes,
    edges,
    targetWaveIndex: params.waveIndex,
    targetNodeId: params.targetNodeId,
    memberByNodeId,
  };
  const plan = computeDagNodeRerunPlan(planInput);
  if (plan.reusedNodeIds.size === 0 || nodes.length === 0) {
    return {
      plan,
      priorWaveContext: '',
      reusedOutputsByRosterName: new Map<string, string>(),
    };
  }

  const streamTextByNodeId = new Map<string, string>(
    collectStreamTextByNodeId({
      nodes,
      readBySnapshotId: (raw) => {
        const snap = tryParseSnapshotId(raw);
        return snap !== null ? params.streamSnapshot.entries.get(snap)?.text : undefined;
      },
      readByNodeId: (raw) => {
        const parsedNode = tryParseNodeId(raw);
        return parsedNode !== null ? readNodeBufferText(params.streamSnapshot, parsedNode) : undefined;
      },
    }),
  );

  const memberById = new Map<string, DagRunMemberView>(
    params.authoritativeDagRun.members.map((member) => [member.memberId, member]),
  );

  const fetches: Promise<void>[] = [];
  for (const node of nodes) {
    if (!plan.reusedNodeIds.has(node.nodeId) || streamTextByNodeId.has(node.nodeId)) {
      continue;
    }
    const authMember = memberById.get(node.nodeId);
    const meta = memberByNodeId?.get(node.nodeId);
    const rawSnapshotId =
      resolveObservableMemberSnapshotId(authMember) ?? meta?.snapshotId ?? node.snapshotId;
    const filter = authMember?.snapshotFilter ?? meta?.snapshotFilter;
    const snapshotId = tryParseSnapshotId(rawSnapshotId);
    if (snapshotId === null || filter === undefined) {
      continue;
    }
    fetches.push(
      readPersistedSnapshotOutputText({
        client: params.client,
        workspaceId: params.workspaceId,
        snapshotId,
        filter,
      }).then((loaded) => {
        if (loaded === null || loaded.text.trim().length === 0) {
          return;
        }
        streamTextByNodeId.set(node.nodeId, loaded.text);
        if (loaded.completed && params.seedCompletedBuffer !== undefined) {
          const parsedNodeId = tryParseNodeId(node.nodeId);
          params.seedCompletedBuffer({
            snapshotId,
            workspaceId: params.workspaceId,
            ...(parsedNodeId !== null ? { nodeId: parsedNodeId } : {}),
            text: loaded.text,
            exitCode: loaded.exitCode,
          });
        }
      }),
    );
  }

  if (fetches.length > 0) {
    await Promise.allSettled(fetches);
  }

  return settleRerunPlanAgainstOutputs({ planInput, plan, streamTextByNodeId });
}

export interface RestorableSnapshotTarget {
  readonly workspaceId: WorkspaceId;
  readonly snapshotId: SnapshotId;
  readonly filter: Omit<ExecutionSnapshotFilterParams, 'fromOffset'>;
  readonly nodeId?: NodeId | undefined;
}

function findMatchingDagRunMemberForNode(
  nodeId: string,
  dagRuns: readonly DagRunView[],
): { readonly member: DagRunMemberView; readonly workspaceId: string } | null {
  for (const run of dagRuns) {
    const found = run.members.find((member) => member.memberId === nodeId);
    if (found !== undefined) {
      return { member: found, workspaceId: run.workspaceId };
    }
  }
  return null;
}

/**
 * Resolves a persisted snapshot stream target for a DAG node so selecting
 * or auto-focusing any completed/failed node after app restart restores its stream from disk.
 */
export function resolveRestorableDagNodeTarget(params: {
  readonly nodeId: string | null;
  readonly projectedWaveDag: ProjectedWaveDagResult | null;
  readonly dagRuns: readonly DagRunView[];
  readonly fallbackWorkspaceId: string | null | undefined;
}): RestorableSnapshotTarget | null {
  if (params.nodeId === null) {
    return null;
  }
  const meta = params.projectedWaveDag?.memberByNodeId.get(params.nodeId);
  const matched = findMatchingDagRunMemberForNode(params.nodeId, params.dagRuns);
  const rawSnapshotId =
    resolveObservableMemberSnapshotId(matched?.member) ?? meta?.snapshotId ?? null;
  const filter = matched?.member.snapshotFilter ?? meta?.snapshotFilter;
  const workspaceId = tryParseWorkspaceId(
    matched?.workspaceId ?? params.fallbackWorkspaceId,
  );
  const snapshotId = tryParseSnapshotId(rawSnapshotId);
  if (workspaceId === null || snapshotId === null || filter === undefined) {
    return null;
  }
  const parsedNodeId = tryParseNodeId(params.nodeId);
  return {
    workspaceId,
    snapshotId,
    filter,
    ...(parsedNodeId !== null ? { nodeId: parsedNodeId } : {}),
  };
}

export function resolveRestorableDagRunMemberTarget(params: {
  readonly member: DagRunMemberView | null;
  readonly runWorkspaceId: string | null | undefined;
  readonly fallbackWorkspaceId: string | null | undefined;
}): RestorableSnapshotTarget | null {
  if (params.member === null || params.member.snapshotFilter === undefined) {
    return null;
  }
  const rawSnapshotId = resolveObservableMemberSnapshotId(params.member);
  const snapshotId = tryParseSnapshotId(rawSnapshotId);
  const workspaceId = tryParseWorkspaceId(
    params.runWorkspaceId ?? params.fallbackWorkspaceId,
  );
  if (snapshotId === null || workspaceId === null) {
    return null;
  }
  return {
    workspaceId,
    snapshotId,
    filter: params.member.snapshotFilter,
  };
}

export function collectForgeDagSnapshotIds(
  targetDagId: string,
  dagHistory: readonly DagRunHistoryItem[],
  dagState: DagStateView,
): readonly string[] {
  const ids: string[] = [];
  const historyItem = dagHistory.find(
    (item) => item.dagRunId === targetDagId || item.goalId === targetDagId,
  );
  if (historyItem !== undefined) {
    for (const node of historyItem.nodes) {
      if (node.snapshotId !== null) {
        ids.push(node.snapshotId);
      }
    }
  }
  if (
    dagState.kind === 'found' &&
    (dagState.goalId === targetDagId || `dag-${dagState.goalId}` === targetDagId)
  ) {
    for (const node of dagState.nodes) {
      if (node.snapshotId !== null) {
        ids.push(node.snapshotId);
      }
    }
  }
  return ids;
}

export function resolveWorkspaceIdForDagRun(
  targetDagRunId: string,
  dagRun: DagRunView | null,
  dagRunHistory: readonly DagRunView[],
  fallbackWorkspaceId: string | null | undefined,
): string | null {
  if (dagRun?.dagRunId === targetDagRunId) {
    return dagRun.workspaceId;
  }
  const found = dagRunHistory.find((item) => item.dagRunId === targetDagRunId);
  return found?.workspaceId ?? fallbackWorkspaceId ?? null;
}

/**
 * Restores a persisted snapshot stream from offset `0` when DAG Studio
 * is open after app restart and the focused node is not yet cached in `streamStore`.
 */
export function restoreStudioSnapshotIfMissing(params: {
  readonly dagStudioOpen: boolean;
  readonly gatewayOnline: boolean;
  readonly studioSelectedNode: DagNodeView | null;
  readonly projectedWaveDag: ProjectedWaveDagResult | null;
  readonly dagRun: DagRunView | null;
  readonly dagRunHistory: readonly DagRunView[];
  readonly activeWorkspaceId: string | null | undefined;
  readonly streamStore: StreamBufferStore;
  readonly client: GatewayClient;
}): void {
  if (!params.gatewayOnline || !params.dagStudioOpen || params.studioSelectedNode === null) {
    return;
  }
  const allDagRuns =
    params.dagRun !== null ? [params.dagRun, ...params.dagRunHistory] : params.dagRunHistory;
  const target = resolveRestorableDagNodeTarget({
    nodeId: params.studioSelectedNode.nodeId,
    projectedWaveDag: params.projectedWaveDag,
    dagRuns: allDagRuns,
    fallbackWorkspaceId: params.activeWorkspaceId,
  });
  if (target !== null) {
    params.streamStore.ensureStream({
      client: params.client,
      workspaceId: target.workspaceId,
      snapshotId: target.snapshotId,
      filter: target.filter,
      ...(target.nodeId !== undefined ? { nodeId: target.nodeId } : {}),
    });
  }
}
