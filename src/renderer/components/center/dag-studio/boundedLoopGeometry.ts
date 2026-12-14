import type { DagNodeView } from '../../types/uiModels';
import type { EffectiveDagNodeStatus } from '../DagStudioStageGraph';
import type { HybridEdgeConnection, HybridStudioModel } from './hybridStudioModel';

export interface EdgeCurveGeometry {
  readonly edge: HybridEdgeConnection;
  readonly pathD: string;
}

function buildFeedbackPath(f: DOMRect, t: DOMRect, stage: DOMRect): string {
  const x1 = f.left - stage.left + 24;
  const y1 = f.bottom - stage.top + 2;
  const x2 = t.right - stage.left - 24;
  const y2 = t.bottom - stage.top + 2;
  const drop = Math.max(y1, y2) + 42;
  return `M ${String(x1)} ${String(y1)} C ${String(x1 - 10)} ${String(drop)}, ${String(x2 + 10)} ${String(drop)}, ${String(x2)} ${String(y2)}`;
}

function buildForwardPath(f: DOMRect, t: DOMRect, stage: DOMRect): string {
  const x1 = f.right - stage.left + 2;
  const y1 = f.top - stage.top + f.height / 2;
  const x2 = t.left - stage.left - 4;
  const y2 = t.top - stage.top + t.height / 2;
  const dx = Math.max(28, Math.abs(x2 - x1) * 0.46);
  return `M ${String(x1)} ${String(y1)} C ${String(x1 + dx)} ${String(y1)}, ${String(x2 - dx)} ${String(y2)}, ${String(x2)} ${String(y2)}`;
}

function computeSingleEdgeCurve(
  edge: HybridEdgeConnection,
  stageRect: DOMRect,
  nodeEls: ReadonlyMap<string, HTMLButtonElement>,
): EdgeCurveGeometry | null {
  const fRect = nodeEls.get(edge.upstreamId)?.getBoundingClientRect();
  const tRect = nodeEls.get(edge.downstreamId)?.getBoundingClientRect();
  if (fRect === undefined || tRect === undefined || fRect.width <= 0 || tRect.width <= 0) {
    return null;
  }
  const pathD =
    edge.kind === 'feedback'
      ? buildFeedbackPath(fRect, tRect, stageRect)
      : buildForwardPath(fRect, tRect, stageRect);
  return { edge, pathD };
}

export function computeSvgCurves(
  stageEl: HTMLDivElement | null,
  nodeEls: ReadonlyMap<string, HTMLButtonElement>,
  edges: readonly HybridEdgeConnection[],
): readonly EdgeCurveGeometry[] {
  if (stageEl === null) return [];
  const stageRect = stageEl.getBoundingClientRect();
  if (stageRect.width <= 0 || stageRect.height <= 0) return [];
  const curves: EdgeCurveGeometry[] = [];
  for (const edge of edges) {
    const curve = computeSingleEdgeCurve(edge, stageRect, nodeEls);
    if (curve !== null) {
      curves.push(curve);
    }
  }
  return curves;
}

export function shouldAllowNodeRetry(
  status: EffectiveDagNodeStatus,
  nodeId: string,
  selectedNodeId: string | null,
  isPaused: boolean,
): boolean {
  if (status === 'failed' || status === 'stopped' || status === 'cancelled') return true;
  return nodeId === selectedNodeId || (isPaused && status !== 'verified');
}

export function resolveMacroGridLayout(
  hasPre: boolean,
  hasPost: boolean,
): { readonly gridColsClass: string; readonly stageMinWidthClass: string } {
  if (hasPre && hasPost) {
    return {
      gridColsClass: 'grid-cols-[minmax(12rem,1fr)_minmax(24rem,2.1fr)_minmax(12rem,1fr)]',
      stageMinWidthClass: 'min-w-[780px]',
    };
  }
  if (hasPre) {
    return {
      gridColsClass: 'grid-cols-[minmax(12rem,1fr)_minmax(24rem,2.2fr)]',
      stageMinWidthClass: 'min-w-[600px]',
    };
  }
  if (hasPost) {
    return {
      gridColsClass: 'grid-cols-[minmax(24rem,2.2fr)_minmax(12rem,1fr)]',
      stageMinWidthClass: 'min-w-[600px]',
    };
  }
  return {
    gridColsClass: 'grid-cols-1',
    stageMinWidthClass: 'min-w-[420px]',
  };
}

export function isCalmSinglePassLoop(model: HybridStudioModel): boolean {
  if (model.isEscalated || model.rounds.length > 1) {
    return false;
  }
  return !model.edges.some((edge) => edge.kind === 'feedback');
}

export function resolveLoopContainerClass(model: HybridStudioModel): string {
  if (isCalmSinglePassLoop(model)) {
    return 'space-y-4 rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-4';
  }
  const dashedTone = model.isEscalated
    ? 'border-[var(--warning)] bg-[var(--warning-soft)]/35'
    : 'border-[var(--border)] bg-[var(--sidebar)]/65';
  return `space-y-4 rounded-3xl border-2 border-dashed p-4 ${dashedTone}`;
}

function resolveRoundSummary(model: HybridStudioModel): {
  readonly maxRounds: number;
  readonly isLatestRound: boolean;
} {
  const fallbackRounds = model.rounds.length > 0 ? model.rounds.length : 3;
  const maxRounds = model.loopSpec?.maxRounds ?? Math.max(1, fallbackRounds);
  const latestRoundOrdinal = model.rounds.at(-1)?.roundOrdinal ?? null;
  const isLatestRound =
    model.activeRound === null || model.activeRound.roundOrdinal === latestRoundOrdinal;
  return { maxRounds, isLatestRound };
}

export function resolveBoundedLoopDerivedState(params: {
  readonly model: HybridStudioModel;
  readonly selectedEdgeSeq: number | null;
  readonly hasRetryHandler: boolean;
  readonly isLiveActive: boolean;
  readonly mutationsLocked: boolean;
  readonly isDispatchingWave: boolean;
}): {
  readonly maxRounds: number;
  readonly isLatestRound: boolean;
  readonly activeEdge: HybridEdgeConnection | null;
  readonly canRetryBase: boolean;
  readonly hasPre: boolean;
  readonly hasPost: boolean;
  readonly macroLayout: { readonly gridColsClass: string; readonly stageMinWidthClass: string };
} {
  const { model, selectedEdgeSeq } = params;
  const { maxRounds, isLatestRound } = resolveRoundSummary(model);
  const activeEdge =
    selectedEdgeSeq !== null
      ? (model.edges.find((e) => e.eventSeq === selectedEdgeSeq) ?? null)
      : null;
  const canRetryBase =
    params.hasRetryHandler &&
    !params.isLiveActive &&
    !params.mutationsLocked &&
    !params.isDispatchingWave;
  const hasPre = model.preNodes.length > 0;
  const hasPost = model.postNodes.length > 0;
  return {
    maxRounds,
    isLatestRound,
    activeEdge,
    canRetryBase,
    hasPre,
    hasPost,
    macroLayout: resolveMacroGridLayout(hasPre, hasPost),
  };
}

export function isLoopNodeEmpty(nodes: readonly DagNodeView[]): boolean {
  return nodes.length === 0;
}
