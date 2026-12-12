import type { ForgeDashboardDagNodeStatus } from '../../api/types';
import type { DagNodeView, DagRunStateValue } from '../types/uiModels';

export type EffectiveDagNodeStatus = ForgeDashboardDagNodeStatus | 'cancelled' | 'blocked';

export const STAGE_COL_WIDTH_PX = 280;
export const STAGE_CONNECTOR_WIDTH_PX = 88;
export const STAGE_PITCH_PX = STAGE_COL_WIDTH_PX + STAGE_CONNECTOR_WIDTH_PX;

export const STAGE_HEADER_HEIGHT_PX = 36;
export const STAGE_HEADER_GAP_PX = 14;
export const NODE_CARD_HEIGHT_PX = 76;
export const NODE_RETRY_EXTRA_HEIGHT_PX = 26;
export const NODE_VERTICAL_GAP_PX = 16;
export const STAGE_BOTTOM_PAD_PX = 10;

export interface DagEdgeInput {
  readonly upstream: string;
  readonly downstream: string;
}

export interface PositionedDagNode {
  readonly node: DagNodeView;
  readonly stageIdx: number;
  readonly rowIdx: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly cardHeight: number;
  readonly totalHeight: number;
  readonly portCenterY: number;
  readonly showInlineRetry: boolean;
}

export type DagEdgeVisualState = 'verified' | 'flowing' | 'failed' | 'pending';

export interface PositionedDagEdge {
  readonly key: string;
  readonly upstreamId: string;
  readonly downstreamId: string;
  readonly upstreamStageIdx: number;
  readonly downstreamStageIdx: number;
  readonly sourceX: number;
  readonly sourceY: number;
  readonly targetX: number;
  readonly targetY: number;
  readonly pathD: string;
  readonly visualState: DagEdgeVisualState;
  readonly isPrimaryRunningForStage: boolean;
  readonly isHighlighted: boolean;
}

export interface DagStageSummary {
  readonly stageIdx: number;
  readonly x: number;
  readonly centerX: number;
  readonly width: number;
  readonly nodeCount: number;
  readonly verifiedCount: number;
  readonly status: 'verified' | 'running' | 'failed' | 'pending';
}

export interface DagGraphLayout {
  readonly totalWidth: number;
  readonly totalHeight: number;
  readonly stages: readonly DagStageSummary[];
  readonly nodes: readonly PositionedDagNode[];
  readonly edges: readonly PositionedDagEdge[];
  readonly hasIncomingByNodeId: ReadonlySet<string>;
  readonly hasOutgoingByNodeId: ReadonlySet<string>;
}

function collectResolvedEdgePairs(
  layers: readonly (readonly DagNodeView[])[],
  explicitEdges: readonly DagEdgeInput[] | undefined,
  nodeById: ReadonlyMap<string, PositionedDagNode>,
): readonly DagEdgeInput[] {
  const pairs: DagEdgeInput[] = [];
  const seen = new Set<string>();

  const pushPair = (upstream: string, downstream: string): void => {
    if (upstream === downstream || !nodeById.has(upstream) || !nodeById.has(downstream)) {
      return;
    }
    const key = `${upstream}->${downstream}`;
    if (!seen.has(key)) {
      seen.add(key);
      pairs.push({ upstream, downstream });
    }
  };

  if (explicitEdges !== undefined) {
    for (const edge of explicitEdges) {
      pushPair(edge.upstream, edge.downstream);
    }
  }
  for (const stageNodes of layers) {
    for (const node of stageNodes) {
      for (const upstreamId of node.waitingOn) {
        pushPair(upstreamId, node.nodeId);
      }
    }
  }

  // Fallback for synthetic/test layer inputs where waitingOn was omitted:
  // connect adjacent stage waves cleanly so fan-out / fan-in always renders.
  if (pairs.length === 0 && layers.length > 1) {
    for (let idx = 0; idx < layers.length - 1; idx += 1) {
      const currentLayer = layers[idx] ?? [];
      const nextLayer = layers[idx + 1] ?? [];
      for (const up of currentLayer) {
        for (const down of nextLayer) {
          pushPair(up.nodeId, down.nodeId);
        }
      }
    }
  }

  return pairs;
}

function computePortSpreadOffset(index: number, count: number): number {
  if (count <= 1) {
    return 0;
  }
  const step = Math.min(5, 14 / count);
  return Math.round((index - (count - 1) / 2) * step * 10) / 10;
}

function buildHorizontalBezierPath(sx: number, sy: number, tx: number, ty: number): string {
  const dx = Math.max(36, Math.abs(tx - sx));
  const curvature = Math.round(dx * 0.48 * 10) / 10;
  const cp1x = Math.round((sx + curvature) * 10) / 10;
  const cp2x = Math.round((tx - curvature) * 10) / 10;
  return `M ${String(sx)} ${String(sy)} C ${String(cp1x)} ${String(sy)}, ${String(cp2x)} ${String(ty)}, ${String(tx)} ${String(ty)}`;
}

function classifyEdgeVisualState(
  upStatus: EffectiveDagNodeStatus,
  downStatus: EffectiveDagNodeStatus,
  isLiveActive: boolean,
): DagEdgeVisualState {
  if (upStatus === 'failed' || downStatus === 'failed' || upStatus === 'cancelled') {
    return 'failed';
  }
  if (upStatus === 'verified' && downStatus === 'verified') {
    return 'verified';
  }
  if (
    isLiveActive &&
    (upStatus === 'running' || (upStatus === 'verified' && downStatus === 'running'))
  ) {
    return 'flowing';
  }
  if (upStatus === 'verified') {
    return 'verified';
  }
  return 'pending';
}

function buildPositionedEdges(params: {
  readonly rawPairs: readonly DagEdgeInput[];
  readonly nodeById: ReadonlyMap<string, PositionedDagNode>;
  readonly selectedNodeId: string | null;
  readonly isLiveActive: boolean;
  readonly statusOf: (node: DagNodeView) => EffectiveDagNodeStatus;
}): {
  readonly edges: readonly PositionedDagEdge[];
  readonly hasIncomingByNodeId: ReadonlySet<string>;
  readonly hasOutgoingByNodeId: ReadonlySet<string>;
} {
  const { rawPairs, nodeById, selectedNodeId, isLiveActive, statusOf } = params;
  const outgoingByUp = new Map<string, DagEdgeInput[]>();
  const incomingByDown = new Map<string, DagEdgeInput[]>();

  for (const pair of rawPairs) {
    const outList = outgoingByUp.get(pair.upstream);
    if (outList !== undefined) {
      outList.push(pair);
    } else {
      outgoingByUp.set(pair.upstream, [pair]);
    }
    const inList = incomingByDown.get(pair.downstream);
    if (inList !== undefined) {
      inList.push(pair);
    } else {
      incomingByDown.set(pair.downstream, [pair]);
    }
  }

  for (const list of outgoingByUp.values()) {
    list.sort(
      (a, b) =>
        (nodeById.get(a.downstream)?.portCenterY ?? 0) -
        (nodeById.get(b.downstream)?.portCenterY ?? 0),
    );
  }
  for (const list of incomingByDown.values()) {
    list.sort(
      (a, b) =>
        (nodeById.get(a.upstream)?.portCenterY ?? 0) -
        (nodeById.get(b.upstream)?.portCenterY ?? 0),
    );
  }

  const assignedPrimaryRunningStage = new Set<number>();
  const positionedEdges: PositionedDagEdge[] = [];

  for (const pair of rawPairs) {
    const up = nodeById.get(pair.upstream);
    const down = nodeById.get(pair.downstream);
    if (up === undefined || down === undefined) {
      continue;
    }
    const outSiblings = outgoingByUp.get(pair.upstream) ?? [];
    const inSiblings = incomingByDown.get(pair.downstream) ?? [];
    const outIdx = Math.max(0, outSiblings.indexOf(pair));
    const inIdx = Math.max(0, inSiblings.indexOf(pair));

    const sourceX = up.x + up.width;
    const sourceY = up.portCenterY + computePortSpreadOffset(outIdx, outSiblings.length);
    const targetX = down.x;
    const targetY = down.portCenterY + computePortSpreadOffset(inIdx, inSiblings.length);
    const visualState = classifyEdgeVisualState(
      statusOf(up.node),
      statusOf(down.node),
      isLiveActive,
    );

    let isPrimaryRunningForStage = false;
    if (visualState === 'flowing' && !assignedPrimaryRunningStage.has(up.stageIdx)) {
      assignedPrimaryRunningStage.add(up.stageIdx);
      isPrimaryRunningForStage = true;
    }

    positionedEdges.push({
      key: `${pair.upstream}->${pair.downstream}`,
      upstreamId: pair.upstream,
      downstreamId: pair.downstream,
      upstreamStageIdx: up.stageIdx,
      downstreamStageIdx: down.stageIdx,
      sourceX,
      sourceY,
      targetX,
      targetY,
      pathD: buildHorizontalBezierPath(sourceX, sourceY, targetX, targetY),
      visualState,
      isPrimaryRunningForStage,
      isHighlighted:
        selectedNodeId !== null &&
        (pair.upstream === selectedNodeId || pair.downstream === selectedNodeId),
    });
  }

  return {
    edges: positionedEdges,
    hasIncomingByNodeId: new Set(incomingByDown.keys()),
    hasOutgoingByNodeId: new Set(outgoingByUp.keys()),
  };
}

/** i18n key (`dag.runStatus.*`) for the overall run pill; the component renders it with `t`. */
export type DagInlineRunStatusKey =
  | 'dag.runStatus.aborted'
  | 'dag.runStatus.paused'
  | 'dag.runStatus.completed'
  | 'dag.runStatus.failedRetryable'
  | 'dag.runStatus.awaitingNextStage'
  | 'dag.runStatus.running'
  | 'dag.runStatus.idle'
  | 'dag.state.replanRequested'
  | 'dag.state.humanReview';

interface DagInlineRunStatus {
  readonly labelKey: DagInlineRunStatusKey;
  readonly badgeClass: string;
}

export interface DagRetryAndActivityState {
  readonly isRunActive: boolean;
  readonly isFlowCompleted: boolean;
  readonly isAwaitingWaveResume: boolean;
  readonly retryTarget: { readonly waveIndex: number; readonly nodeId?: string } | null;
  readonly inlineRunStatus: DagInlineRunStatus;
}

function findFirstRetryTarget(
  layers: readonly (readonly DagNodeView[])[],
  statusOf: (node: DagNodeView) => EffectiveDagNodeStatus,
  includeUnfinishedPending: boolean,
): { readonly waveIndex: number; readonly nodeId?: string } | null {
  for (let stageIdx = 0; stageIdx < layers.length; stageIdx += 1) {
    const stageNodes = layers[stageIdx] ?? [];
    const failedOrStopped = stageNodes.find((n) => {
      const st = statusOf(n);
      return st === 'failed' || st === 'stopped' || st === 'cancelled';
    });
    if (failedOrStopped !== undefined) {
      return { waveIndex: stageIdx, nodeId: failedOrStopped.nodeId };
    }
  }
  if (!includeUnfinishedPending) {
    return null;
  }
  for (let stageIdx = 0; stageIdx < layers.length; stageIdx += 1) {
    const stageNodes = layers[stageIdx] ?? [];
    const unfinished = stageNodes.find((n) => statusOf(n) !== 'verified');
    if (unfinished !== undefined) {
      return { waveIndex: stageIdx, nodeId: unfinished.nodeId };
    }
  }
  return { waveIndex: 0 };
}

function computeIsAwaitingWaveResume(params: {
  readonly isProjectedWaveRun: boolean;
  readonly isDispatchingWave: boolean | undefined;
  readonly isBlockedFromActive: boolean;
  readonly currentRunState: 'ACTIVE' | 'COMPLETED' | 'ABORTED' | null;
  readonly totalNodes: number;
  readonly verifiedNodes: number;
  readonly runningNodes: number;
  readonly haltedNodes: number;
}): boolean {
  if (!params.isProjectedWaveRun || params.isDispatchingWave !== false || params.isBlockedFromActive) {
    return false;
  }
  const hasRemainingWork = params.totalNodes > 0 && params.verifiedNodes < params.totalNodes;
  return (
    params.currentRunState === 'ACTIVE' &&
    hasRemainingWork &&
    params.runningNodes === 0 &&
    params.haltedNodes === 0
  );
}

function resolveInlineDagRunStatus(params: {
  readonly isRunAborted: boolean;
  readonly isPaused: boolean;
  readonly isFlowCompleted: boolean;
  readonly isAwaitingWaveResume: boolean;
  readonly isRunActive: boolean;
  readonly failedNodes: number;
  readonly linkedDagRunState?: DagRunStateValue | null | undefined;
}): DagInlineRunStatus {
  if (params.isRunAborted) {
    return { labelKey: 'dag.runStatus.aborted', badgeClass: 'bg-[var(--error-soft)] text-[var(--error)]' };
  }
  if (params.linkedDagRunState === 'HUMAN_REVIEW') {
    return { labelKey: 'dag.state.humanReview', badgeClass: 'bg-[var(--warning-soft)] text-[var(--warning)]' };
  }
  if (params.isPaused) {
    return { labelKey: 'dag.runStatus.paused', badgeClass: 'bg-[var(--warning-soft)] text-[var(--warning)]' };
  }
  if (params.isFlowCompleted) {
    return { labelKey: 'dag.runStatus.completed', badgeClass: 'bg-[var(--success-soft)] text-[var(--success)]' };
  }
  if (params.linkedDagRunState === 'REPLAN_REQUESTED') {
    return { labelKey: 'dag.state.replanRequested', badgeClass: 'bg-[var(--link-soft)] text-[var(--link)]' };
  }
  if (params.failedNodes > 0 && !params.isRunActive) {
    return { labelKey: 'dag.runStatus.failedRetryable', badgeClass: 'bg-[var(--error-soft)] text-[var(--error)]' };
  }
  if (params.isAwaitingWaveResume) {
    return { labelKey: 'dag.runStatus.awaitingNextStage', badgeClass: 'bg-[var(--warning-soft)] text-[var(--warning)]' };
  }
  if (params.isRunActive) {
    return { labelKey: 'dag.runStatus.running', badgeClass: 'bg-[var(--link-soft)] text-[var(--link)]' };
  }
  return { labelKey: 'dag.runStatus.idle', badgeClass: 'bg-[var(--secondary)] text-[var(--muted-foreground)]' };
}

function computeIsDagFlowCompleted(params: {
  readonly isRunAborted: boolean;
  readonly isPaused: boolean;
  readonly isHumanReview: boolean;
  readonly isReplanRequested: boolean;
  readonly isSettled: boolean;
  readonly currentRunState: 'ACTIVE' | 'COMPLETED' | 'ABORTED' | null;
  readonly totalNodes: number;
  readonly verifiedNodes: number;
  readonly failedNodes: number;
}): boolean {
  if (params.isRunAborted || params.isPaused || params.isHumanReview || params.isReplanRequested) {
    return false;
  }
  if (params.isSettled) {
    return true;
  }
  return (
    params.currentRunState === 'COMPLETED' &&
    params.totalNodes > 0 &&
    params.verifiedNodes === params.totalNodes &&
    params.failedNodes === 0
  );
}

export function resolveDagRunExecutionState(params: {
  readonly isRunAborted: boolean;
  readonly isPaused: boolean;
  readonly isSettled: boolean;
  readonly isProjectedWaveRun: boolean;
  readonly isDispatchingWave?: boolean | undefined;
  readonly currentRunState: 'ACTIVE' | 'COMPLETED' | 'ABORTED' | null;
  readonly linkedDagRunState?: DagRunStateValue | null | undefined;
  readonly totalNodes: number;
  readonly verifiedNodes: number;
  readonly runningNodes: number;
  readonly failedNodes: number;
  readonly stoppedNodes: number;
  readonly layers: readonly (readonly DagNodeView[])[];
  readonly statusOf: (node: DagNodeView) => EffectiveDagNodeStatus;
}): DagRetryAndActivityState {
  const isHumanReview = params.linkedDagRunState === 'HUMAN_REVIEW';
  const isReplanRequested = params.linkedDagRunState === 'REPLAN_REQUESTED';
  const isFlowCompleted = computeIsDagFlowCompleted({
    isRunAborted: params.isRunAborted,
    isPaused: params.isPaused,
    isHumanReview,
    isReplanRequested,
    isSettled: params.isSettled,
    currentRunState: params.currentRunState,
    totalNodes: params.totalNodes,
    verifiedNodes: params.verifiedNodes,
    failedNodes: params.failedNodes,
  });
  const isBlockedFromActive = params.isRunAborted || params.isPaused || isHumanReview || isFlowCompleted;
  const haltedNodes = params.failedNodes + params.stoppedNodes;
  const isAwaitingWaveResume =
    isHumanReview ||
    computeIsAwaitingWaveResume({
      isProjectedWaveRun: params.isProjectedWaveRun,
      isDispatchingWave: params.isDispatchingWave,
      isBlockedFromActive,
      currentRunState: params.currentRunState,
      totalNodes: params.totalNodes,
      verifiedNodes: params.verifiedNodes,
      runningNodes: params.runningNodes,
      haltedNodes,
    });

  const isLiveState = params.currentRunState === 'ACTIVE' || params.runningNodes > 0 || isReplanRequested;
  const isRunActive = !isBlockedFromActive && !isAwaitingWaveResume && isLiveState;
  const canResumePending = params.isPaused || isAwaitingWaveResume;
  const shouldResolveRetry = canResumePending || (!isRunActive && haltedNodes > 0);
  const retryTarget = shouldResolveRetry
    ? findFirstRetryTarget(params.layers, params.statusOf, canResumePending)
    : null;

  const inlineRunStatus = resolveInlineDagRunStatus({
    isRunAborted: params.isRunAborted,
    isPaused: params.isPaused,
    isFlowCompleted,
    isAwaitingWaveResume,
    isRunActive,
    failedNodes: params.failedNodes,
    linkedDagRunState: params.linkedDagRunState,
  });

  return { isRunActive, isFlowCompleted, isAwaitingWaveResume, retryTarget, inlineRunStatus };
}

export function computeDagStageGraphLayout(params: {
  readonly layers: readonly (readonly DagNodeView[])[];
  readonly edges?: readonly DagEdgeInput[] | undefined;
  readonly selectedNodeId: string | null;
  readonly isLiveActive: boolean;
  readonly statusOf: (node: DagNodeView) => EffectiveDagNodeStatus;
  readonly canRetryNode: (node: DagNodeView, status: EffectiveDagNodeStatus) => boolean;
}): DagGraphLayout {
  const { layers, edges: explicitEdges, selectedNodeId, isLiveActive, statusOf, canRetryNode } =
    params;
  const stageCount = Math.max(1, layers.length);
  const totalWidth =
    stageCount * STAGE_COL_WIDTH_PX + Math.max(0, stageCount - 1) * STAGE_CONNECTOR_WIDTH_PX;

  const columnHeights = layers.map((stageNodes) => {
    if (stageNodes.length === 0) {
      return NODE_CARD_HEIGHT_PX;
    }
    const cardsSum = stageNodes.reduce((acc, node) => {
      const st = statusOf(node);
      const extra = canRetryNode(node, st) ? NODE_RETRY_EXTRA_HEIGHT_PX : 0;
      return acc + NODE_CARD_HEIGHT_PX + extra;
    }, 0);
    return cardsSum + Math.max(0, stageNodes.length - 1) * NODE_VERTICAL_GAP_PX;
  });

  const maxColumnHeight = Math.max(NODE_CARD_HEIGHT_PX, ...columnHeights);
  const bodyTopY = STAGE_HEADER_HEIGHT_PX + STAGE_HEADER_GAP_PX;
  const totalHeight = bodyTopY + maxColumnHeight + STAGE_BOTTOM_PAD_PX;

  const positionedNodes: PositionedDagNode[] = [];
  const nodeById = new Map<string, PositionedDagNode>();
  const stages: DagStageSummary[] = [];

  layers.forEach((stageNodes, stageIdx) => {
    const colX = stageIdx * STAGE_PITCH_PX;
    const colHeight = columnHeights[stageIdx] ?? NODE_CARD_HEIGHT_PX;
    let cursorY = bodyTopY + Math.round((maxColumnHeight - colHeight) / 2);

    const statuses = stageNodes.map((n) => statusOf(n));
    const verifiedCount = statuses.filter((st) => st === 'verified').length;
    const stageFailed = statuses.some((st) => st === 'failed' || st === 'cancelled');
    const stageRunning = isLiveActive && statuses.includes('running');
    const stageVerified = stageNodes.length > 0 && verifiedCount === stageNodes.length;

    stages.push({
      stageIdx,
      x: colX,
      centerX: colX + STAGE_COL_WIDTH_PX / 2,
      width: STAGE_COL_WIDTH_PX,
      nodeCount: stageNodes.length,
      verifiedCount,
      status: stageVerified
        ? 'verified'
        : stageFailed
          ? 'failed'
          : stageRunning
            ? 'running'
            : 'pending',
    });

    stageNodes.forEach((node, rowIdx) => {
      const st = statusOf(node);
      const showInlineRetry = canRetryNode(node, st);
      const totalCardH =
        NODE_CARD_HEIGHT_PX + (showInlineRetry ? NODE_RETRY_EXTRA_HEIGHT_PX : 0);
      const positioned: PositionedDagNode = {
        node,
        stageIdx,
        rowIdx,
        x: colX,
        y: cursorY,
        width: STAGE_COL_WIDTH_PX,
        cardHeight: NODE_CARD_HEIGHT_PX,
        totalHeight: totalCardH,
        portCenterY: cursorY + NODE_CARD_HEIGHT_PX / 2,
        showInlineRetry,
      };
      positionedNodes.push(positioned);
      nodeById.set(node.nodeId, positioned);
      cursorY += totalCardH + NODE_VERTICAL_GAP_PX;
    });
  });

  const rawPairs = collectResolvedEdgePairs(layers, explicitEdges, nodeById);
  const { edges, hasIncomingByNodeId, hasOutgoingByNodeId } = buildPositionedEdges({
    rawPairs,
    nodeById,
    selectedNodeId,
    isLiveActive,
    statusOf,
  });

  return {
    totalWidth,
    totalHeight,
    stages,
    nodes: positionedNodes,
    edges,
    hasIncomingByNodeId,
    hasOutgoingByNodeId,
  };
}
