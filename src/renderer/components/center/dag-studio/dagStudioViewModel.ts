import type { TFunction } from 'i18next';
import type {
  ConsoleDagRunConvergenceResponse,
  ForgeDagProgressResponse,
} from '../../../api/types';
import type {
  DagEdgeView,
  DagNodeView,
  DagRunHistoryItem,
  DagRunView,
  DagStateView,
} from '../../types/uiModels';
import type { EffectiveDagNodeStatus } from '../DagStudioStageGraph';
import {
  resolveDagRunExecutionState,
  type DagRetryAndActivityState,
} from '../dagStageGraphLayout';
import type { WaveRoleKind } from '../waveDagProjection';
import {
  buildEffectiveStatusMap,
  buildStageIndexByNodeId,
  countDagNodeStatuses,
  deduplicateDagEdges,
  resolveAuthoritativeProgressMatch,
  resolveCurrentDagRunContext,
  resolveSelectedDagNode,
  stratifyDagNodes,
} from './dagStudioGraphHelpers';
import {
  canonicalSettlementVerdict,
  resolveEffectiveNodeStatus,
  type CanonicalSettlementVerdictView,
} from './dagStudioStatusHelpers';
import { buildHybridStudioModel, type HybridStudioModel } from './hybridStudioModel';

export interface RunScopedStudioSelection {
  readonly runId: string;
  readonly studioViewMode: 'canvas' | 'roles';
  readonly roleFilter: WaveRoleKind | 'ALL';
  readonly selectedRoundOrdinal: number | null;
  readonly selectedEdgeSeq: number | null;
}

export function defaultRunStudioSelection(runId: string): RunScopedStudioSelection {
  return {
    runId,
    studioViewMode: 'canvas',
    roleFilter: 'ALL',
    selectedRoundOrdinal: null,
    selectedEdgeSeq: null,
  };
}

export interface DerivedDagStudioViewModel {
  readonly currentDagRun: DagRunHistoryItem | null;
  readonly currentRunId: string;
  readonly scopedSelection: RunScopedStudioSelection;
  readonly isProjectedWaveRun: boolean;
  readonly isRunAborted: boolean;
  readonly title: string;
  readonly nodes: readonly DagNodeView[];
  readonly allEdges: readonly DagEdgeView[];
  readonly layers: readonly (readonly DagNodeView[])[];
  readonly stageIndexByNodeId: ReadonlyMap<string, number>;
  readonly nodeTitleById: ReadonlyMap<string, string>;
  readonly selectedNode: DagNodeView | null;
  readonly canonicalVerdict: CanonicalSettlementVerdictView;
  readonly verifiedNodes: number;
  readonly progressRatio: number;
  readonly executionState: DagRetryAndActivityState;
  readonly hybridModel: HybridStudioModel;
  readonly deleteTargetId: string | null;
  readonly nodeStatusOf: (node: DagNodeView) => EffectiveDagNodeStatus;
}

function resolveDeleteTargetId(
  currentDagRun: DagRunHistoryItem | null,
  dagState: DagStateView,
): string | null {
  if (currentDagRun !== null) return currentDagRun.dagRunId;
  return dagState.kind === 'found' ? dagState.goalId : null;
}

function buildStatusLookup(params: {
  readonly nodes: readonly DagNodeView[];
  readonly dagProgress: ForgeDagProgressResponse | null | undefined;
  readonly dagState: DagStateView;
  readonly activeGoalId: string | null;
  readonly isRunAborted: boolean;
  readonly linkedDagRun: DagRunView | null;
}): {
  readonly dagProgressMatchesCurrent: boolean;
  readonly nodeStatusOf: (node: DagNodeView) => EffectiveDagNodeStatus;
} {
  const progressMatch = resolveAuthoritativeProgressMatch({
    dagProgress: params.dagProgress,
    dagState: params.dagState,
    activeGoalId: params.activeGoalId,
  });
  const hasAuthoritativeProgress = progressMatch.authoritativeProgress !== null;
  const effectiveStatusByNodeId = buildEffectiveStatusMap({
    nodes: params.nodes,
    authoritativeNodeById: progressMatch.authoritativeNodeById,
    hasAuthoritativeProgress,
    isRunAborted: params.isRunAborted,
    linkedDagRun: params.linkedDagRun,
  });
  const nodeStatusOf = (node: DagNodeView): EffectiveDagNodeStatus =>
    effectiveStatusByNodeId.get(node.nodeId) ??
    resolveEffectiveNodeStatus(
      node,
      progressMatch.authoritativeNodeById.get(node.nodeId),
      hasAuthoritativeProgress,
      params.isRunAborted,
      params.linkedDagRun,
    );
  return { dagProgressMatchesCurrent: progressMatch.dagProgressMatchesCurrent, nodeStatusOf };
}

function buildStudioExecutionSnapshot(params: {
  readonly t: TFunction;
  readonly runCtx: ReturnType<typeof resolveCurrentDagRunContext>;
  readonly dagProgress: ForgeDagProgressResponse | null | undefined;
  readonly dagState: DagStateView;
  readonly linkedDagRun: DagRunView | null;
  readonly isPaused: boolean;
  readonly isRunAborted: boolean;
  readonly isDispatchingWave: boolean | undefined;
}) {
  const statusLookup = buildStatusLookup({
    nodes: params.runCtx.nodes,
    dagProgress: params.dagProgress,
    dagState: params.dagState,
    activeGoalId: params.runCtx.activeGoalId,
    isRunAborted: params.isRunAborted,
    linkedDagRun: params.linkedDagRun,
  });
  const canonicalVerdict = canonicalSettlementVerdict(
    params.t,
    params.dagProgress,
    statusLookup.dagProgressMatchesCurrent,
  );
  const layers = stratifyDagNodes(params.runCtx.nodes, params.runCtx.edges);
  const counts = countDagNodeStatuses({
    nodes: params.runCtx.nodes,
    nodeStatusOf: statusLookup.nodeStatusOf,
    isRunAborted: params.isRunAborted,
    isPaused: params.isPaused,
  });
  const executionState = resolveDagRunExecutionState({
    isRunAborted: params.isRunAborted,
    isPaused: params.isPaused,
    isSettled: canonicalVerdict.status === 'settled',
    isProjectedWaveRun: params.runCtx.isProjectedWaveRun,
    isDispatchingWave: params.isDispatchingWave,
    currentRunState: params.runCtx.currentDagRun?.state ?? null,
    linkedDagRunState: params.linkedDagRun?.state,
    totalNodes: params.runCtx.nodes.length,
    verifiedNodes: counts.verifiedNodes,
    runningNodes: counts.runningNodes,
    failedNodes: counts.failedNodes,
    stoppedNodes: counts.stoppedNodes,
    layers,
    statusOf: statusLookup.nodeStatusOf,
  });
  return {
    nodeStatusOf: statusLookup.nodeStatusOf,
    canonicalVerdict,
    layers,
    stageIndexByNodeId: buildStageIndexByNodeId(layers),
    counts,
    executionState,
  };
}

export interface DeriveDagStudioViewModelParams {
  readonly t: TFunction;
  readonly dagState: DagStateView;
  readonly dagHistory: readonly DagRunHistoryItem[];
  readonly activeDagRunId: string | null;
  readonly selectedNodeId: string | null;
  readonly dagProgress: ForgeDagProgressResponse | null | undefined;
  readonly linkedDagRun: DagRunView | null;
  readonly isPaused: boolean;
  readonly isProjectedWaveRunProp: boolean | undefined;
  readonly isDispatchingWave: boolean | undefined;
  readonly convergenceProjection: ConsoleDagRunConvergenceResponse | null;
  readonly selectionState: RunScopedStudioSelection;
}

export function deriveDagStudioViewModel(
  params: DeriveDagStudioViewModelParams,
): DerivedDagStudioViewModel {
  const runCtx = resolveCurrentDagRunContext({
    t: params.t,
    dagState: params.dagState,
    dagHistory: params.dagHistory,
    activeDagRunId: params.activeDagRunId,
    isProjectedWaveRunProp: params.isProjectedWaveRunProp,
  });
  const scopedSelection =
    params.selectionState.runId === runCtx.currentRunId
      ? params.selectionState
      : defaultRunStudioSelection(runCtx.currentRunId);
  const isRunAborted = !params.isPaused && runCtx.currentDagRun?.state === 'ABORTED';
  const snapshot = buildStudioExecutionSnapshot({
    t: params.t,
    runCtx,
    dagProgress: params.dagProgress,
    dagState: params.dagState,
    linkedDagRun: params.linkedDagRun,
    isPaused: params.isPaused,
    isRunAborted,
    isDispatchingWave: params.isDispatchingWave,
  });
  const allEdges = deduplicateDagEdges(runCtx.nodes, runCtx.edges);
  const nodeTitleById = new Map<string, string>(
    runCtx.nodes.map((node) => [node.nodeId, `${String(node.ordinal)}. ${node.title}`]),
  );

  return {
    currentDagRun: runCtx.currentDagRun,
    currentRunId: runCtx.currentRunId,
    scopedSelection,
    isProjectedWaveRun: runCtx.isProjectedWaveRun,
    isRunAborted,
    title: runCtx.title,
    nodes: runCtx.nodes,
    allEdges,
    layers: snapshot.layers,
    stageIndexByNodeId: snapshot.stageIndexByNodeId,
    nodeTitleById,
    selectedNode: resolveSelectedDagNode(runCtx.nodes, params.selectedNodeId, snapshot.nodeStatusOf),
    canonicalVerdict: snapshot.canonicalVerdict,
    verifiedNodes: snapshot.counts.verifiedNodes,
    progressRatio: snapshot.counts.progressRatio,
    executionState: snapshot.executionState,
    hybridModel: buildHybridStudioModel({
      nodes: runCtx.nodes,
      edges: allEdges,
      linkedDagRun: params.linkedDagRun,
      convergenceProjection: params.convergenceProjection,
      selectedRoundOrdinal: scopedSelection.selectedRoundOrdinal,
      nodeStatusOf: snapshot.nodeStatusOf,
    }),
    deleteTargetId: resolveDeleteTargetId(runCtx.currentDagRun, params.dagState),
    nodeStatusOf: snapshot.nodeStatusOf,
  };
}
