import type { TFunction } from 'i18next';
import type { ForgeDagProgressResponse, ForgeDashboardDagNode } from '../../../api/types';
import type {
  DagEdgeView,
  DagNodeView,
  DagRunHistoryItem,
  DagRunView,
  DagStateView,
} from '../../types/uiModels';
import { toggleDagNodeSubagentsInSlots } from '../dagNodeSubagentSlots';
import type { EffectiveDagNodeStatus } from '../DagStudioStageGraph';
import type { ComposerAgentSlotSpec } from '../orchestrationPromptBuilders';
import { resolveEffectiveNodeStatus } from './dagStudioStatusHelpers';

function buildUpstreamMap(
  nodes: readonly DagNodeView[],
  edges: readonly DagEdgeView[],
): Map<string, string[]> {
  const upstreamByNode = new Map<string, string[]>();
  for (const node of nodes) {
    upstreamByNode.set(node.nodeId, [...node.waitingOn]);
  }
  for (const edge of edges) {
    const existing = upstreamByNode.get(edge.downstream);
    if (existing !== undefined && !existing.includes(edge.upstream)) {
      existing.push(edge.upstream);
    }
  }
  return upstreamByNode;
}

function computeNodeDepth(
  nodeId: string,
  upstreamByNode: ReadonlyMap<string, readonly string[]>,
  depthCache: Map<string, number>,
  visiting: Set<string>,
): number {
  const cached = depthCache.get(nodeId);
  if (cached !== undefined) return cached;
  if (visiting.has(nodeId)) return 0;

  visiting.add(nodeId);
  const upstreams = upstreamByNode.get(nodeId) ?? [];
  let maxParentDepth = -1;
  for (const parentId of upstreams) {
    if (upstreamByNode.has(parentId)) {
      const parentDepth = computeNodeDepth(parentId, upstreamByNode, depthCache, visiting);
      maxParentDepth = Math.max(maxParentDepth, parentDepth);
    }
  }
  visiting.delete(nodeId);
  const depth = maxParentDepth + 1;
  depthCache.set(nodeId, depth);
  return depth;
}

export function stratifyDagNodes(
  nodes: readonly DagNodeView[],
  edges: readonly DagEdgeView[],
): readonly (readonly DagNodeView[])[] {
  const upstreamByNode = buildUpstreamMap(nodes, edges);
  const depthCache = new Map<string, number>();
  const visiting = new Set<string>();
  const strataMap = new Map<number, DagNodeView[]>();

  for (const node of nodes) {
    const depth = computeNodeDepth(node.nodeId, upstreamByNode, depthCache, visiting);
    const bucket = strataMap.get(depth);
    if (bucket !== undefined) {
      bucket.push(node);
    } else {
      strataMap.set(depth, [node]);
    }
  }

  return Array.from(strataMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, layerNodes]) => [...layerNodes].sort((a, b) => a.ordinal - b.ordinal));
}

export function buildStageIndexByNodeId(
  layers: readonly (readonly DagNodeView[])[],
): ReadonlyMap<string, number> {
  const stageIndexByNodeId = new Map<string, number>();
  layers.forEach((stageNodes, stageIdx) => {
    for (const node of stageNodes) {
      stageIndexByNodeId.set(node.nodeId, stageIdx);
    }
  });
  return stageIndexByNodeId;
}

function appendUniqueEdge(
  edges: DagEdgeView[],
  seenEdgeKey: Set<string>,
  upstream: string,
  downstream: string,
): void {
  const key = `${upstream}->${downstream}`;
  if (seenEdgeKey.has(key)) return;
  seenEdgeKey.add(key);
  edges.push({ upstream, downstream });
}

export function deduplicateDagEdges(
  nodes: readonly DagNodeView[],
  edges: readonly DagEdgeView[],
): readonly DagEdgeView[] {
  const allEdges: DagEdgeView[] = [];
  const seenEdgeKey = new Set<string>();
  for (const edge of edges) {
    appendUniqueEdge(allEdges, seenEdgeKey, edge.upstream, edge.downstream);
  }
  for (const node of nodes) {
    for (const dep of node.waitingOn) {
      appendUniqueEdge(allEdges, seenEdgeKey, dep, node.nodeId);
    }
  }
  return allEdges;
}

export function buildDagNodeSubagentsToggleHandler(params: {
  readonly onToggleNodeSubagents: ((nodeId: string) => void) | undefined;
  readonly onChangeAgentSlots: ((next: readonly ComposerAgentSlotSpec[]) => void) | undefined;
  readonly agentSlots: readonly ComposerAgentSlotSpec[] | undefined;
  readonly nodes: readonly DagNodeView[];
  readonly stageIndexByNodeId: ReadonlyMap<string, number>;
  readonly stageCount: number;
}): ((nodeId: string) => void) | undefined {
  if (params.onToggleNodeSubagents !== undefined) {
    return params.onToggleNodeSubagents;
  }
  if (params.onChangeAgentSlots === undefined) {
    return undefined;
  }
  const commit = params.onChangeAgentSlots;
  const currentSlots = params.agentSlots ?? [];
  return (nodeId: string) => {
    commit(
      toggleDagNodeSubagentsInSlots({
        slots: currentSlots,
        nodes: params.nodes,
        nodeId,
        stageIndexByNodeId: params.stageIndexByNodeId,
        stageCount: params.stageCount,
      }),
    );
  };
}

export function resolveSelectedDagNode(
  nodes: readonly DagNodeView[],
  selectedNodeId: string | null,
  nodeStatusOf: (node: DagNodeView) => EffectiveDagNodeStatus,
): DagNodeView | null {
  if (selectedNodeId !== null) {
    return nodes.find((node) => node.nodeId === selectedNodeId) ?? null;
  }
  return (
    nodes.find((node) => nodeStatusOf(node) === 'running') ??
    nodes.find((node) => nodeStatusOf(node) === 'failed') ??
    nodes.find((node) => nodeStatusOf(node) === 'stopped') ??
    nodes.at(0) ??
    null
  );
}

export interface ResolvedDagRunContext {
  readonly currentDagRun: DagRunHistoryItem | null;
  readonly activeGoalId: string | null;
  readonly currentRunId: string;
  readonly isProjectedWaveRun: boolean;
  readonly nodes: readonly DagNodeView[];
  readonly edges: readonly DagEdgeView[];
  readonly title: string;
}

function pickCurrentDagRun(
  dagHistory: readonly DagRunHistoryItem[],
  activeDagRunId: string | null,
): DagRunHistoryItem | null {
  const exact = dagHistory.find((item) => item.dagRunId === activeDagRunId);
  if (exact !== undefined) return exact;
  const firstActive = dagHistory.find((item) => item.state === 'ACTIVE');
  if (firstActive !== undefined) return firstActive;
  return dagHistory.find((item) => item.state !== 'ACTIVE') ?? null;
}

function resolveFallbackGraphData(
  dagState: DagStateView,
  currentDagRun: DagRunHistoryItem | null,
  preferLiveDagState: boolean,
): { readonly nodes: readonly DagNodeView[]; readonly edges: readonly DagEdgeView[] } {
  if (preferLiveDagState && dagState.kind === 'found') {
    return { nodes: dagState.nodes, edges: dagState.edges };
  }
  if (currentDagRun !== null) {
    return { nodes: currentDagRun.nodes, edges: currentDagRun.edges };
  }
  if (dagState.kind === 'found') {
    return { nodes: dagState.nodes, edges: dagState.edges };
  }
  return { nodes: [], edges: [] };
}

function resolveRunTitle(
  t: TFunction,
  dagState: DagStateView,
  currentDagRun: DagRunHistoryItem | null,
): string {
  if (currentDagRun !== null) return currentDagRun.title;
  if (dagState.kind === 'found') {
    return t('dag.studio.goalTitle', { revision: dagState.dagRevision });
  }
  return t('dag.studio.fallbackTitle');
}

function resolveActiveGoalId(
  dagState: DagStateView,
  currentDagRun: DagRunHistoryItem | null,
  preferLiveDagState: boolean,
): string | null {
  const stateGoalId = dagState.kind === 'found' ? dagState.goalId : null;
  if (preferLiveDagState) return stateGoalId;
  return currentDagRun?.goalId ?? stateGoalId;
}

function resolveCurrentRunId(
  currentDagRun: DagRunHistoryItem | null,
  activeGoalId: string | null,
): string {
  if (currentDagRun !== null) return currentDagRun.dagRunId;
  return activeGoalId !== null ? `dag-${activeGoalId}` : 'dag-default';
}

export function resolveCurrentDagRunContext(params: {
  readonly t: TFunction;
  readonly dagState: DagStateView;
  readonly dagHistory: readonly DagRunHistoryItem[];
  readonly activeDagRunId: string | null;
  readonly isProjectedWaveRunProp: boolean | undefined;
}): ResolvedDagRunContext {
  const { t, dagState, dagHistory, activeDagRunId, isProjectedWaveRunProp } = params;
  const currentDagRun = pickCurrentDagRun(dagHistory, activeDagRunId);
  const preferLiveDagState =
    dagState.kind === 'found' &&
    (currentDagRun === null || currentDagRun.goalId === dagState.goalId);
  const activeGoalId = resolveActiveGoalId(dagState, currentDagRun, preferLiveDagState);
  const currentRunId = resolveCurrentRunId(currentDagRun, activeGoalId);
  const isProjectedWaveRun =
    Boolean(isProjectedWaveRunProp) || currentDagRun?.dagRunId.startsWith('dag-run-') === true;
  const graph = resolveFallbackGraphData(dagState, currentDagRun, preferLiveDagState);

  return {
    currentDagRun,
    activeGoalId,
    currentRunId,
    isProjectedWaveRun,
    nodes: graph.nodes,
    edges: graph.edges,
    title: resolveRunTitle(t, dagState, currentDagRun),
  };
}

function doesDagProgressMatchCurrent(
  dagProgress: ForgeDagProgressResponse | null | undefined,
  dagState: DagStateView,
  activeGoalId: string | null,
): dagProgress is ForgeDagProgressResponse {
  if (dagProgress === null || dagProgress === undefined) return false;
  if (activeGoalId !== null && dagProgress.goalId !== activeGoalId) return false;
  if (dagState.kind !== 'found' || dagProgress.dagRevision === null) return true;
  return dagProgress.dagRevision === dagState.dagRevision;
}

export function resolveAuthoritativeProgressMatch(params: {
  readonly dagProgress: ForgeDagProgressResponse | null | undefined;
  readonly dagState: DagStateView;
  readonly activeGoalId: string | null;
}): {
  readonly dagProgressMatchesCurrent: boolean;
  readonly authoritativeProgress: ForgeDagProgressResponse | null;
  readonly authoritativeNodeById: ReadonlyMap<string, ForgeDashboardDagNode>;
} {
  const { dagProgress, dagState, activeGoalId } = params;
  const dagProgressMatchesCurrent = doesDagProgressMatchCurrent(dagProgress, dagState, activeGoalId);
  const authoritativeProgress =
    dagProgressMatchesCurrent && dagProgress.sourceState === 'current' ? dagProgress : null;

  const authoritativeNodeById = new Map<string, ForgeDashboardDagNode>();
  if (authoritativeProgress !== null) {
    for (const item of authoritativeProgress.nodes) {
      authoritativeNodeById.set(item.nodeId, item);
    }
  }
  return { dagProgressMatchesCurrent, authoritativeProgress, authoritativeNodeById };
}

export function buildEffectiveStatusMap(params: {
  readonly nodes: readonly DagNodeView[];
  readonly authoritativeNodeById: ReadonlyMap<string, ForgeDashboardDagNode>;
  readonly hasAuthoritativeProgress: boolean;
  readonly isRunAborted: boolean;
  readonly linkedDagRun: DagRunView | null | undefined;
}): ReadonlyMap<string, EffectiveDagNodeStatus> {
  const statusMap = new Map<string, EffectiveDagNodeStatus>();
  for (const node of params.nodes) {
    statusMap.set(
      node.nodeId,
      resolveEffectiveNodeStatus(
        node,
        params.authoritativeNodeById.get(node.nodeId),
        params.hasAuthoritativeProgress,
        params.isRunAborted,
        params.linkedDagRun,
      ),
    );
  }
  return statusMap;
}

export function countDagNodeStatuses(params: {
  readonly nodes: readonly DagNodeView[];
  readonly nodeStatusOf: (node: DagNodeView) => EffectiveDagNodeStatus;
  readonly isRunAborted: boolean;
  readonly isPaused: boolean;
}): {
  readonly verifiedNodes: number;
  readonly stoppedNodes: number;
  readonly runningNodes: number;
  readonly failedNodes: number;
  readonly progressRatio: number;
} {
  const { nodes, nodeStatusOf, isRunAborted, isPaused } = params;
  const statuses = nodes.map((node) => nodeStatusOf(node));
  const verifiedNodes = statuses.filter((st) => st === 'verified').length;
  const stoppedNodes = statuses.filter((st) => st === 'stopped').length;
  const runningNodes =
    isRunAborted || isPaused ? 0 : statuses.filter((st) => st === 'running').length;
  const failedNodes = statuses.filter((st) => st === 'failed' || st === 'cancelled').length;
  const progressRatio = nodes.length > 0 ? Math.round((verifiedNodes / nodes.length) * 100) : 0;
  return { verifiedNodes, stoppedNodes, runningNodes, failedNodes, progressRatio };
}
