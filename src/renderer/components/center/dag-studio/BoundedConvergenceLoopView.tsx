import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { useTranslation } from 'react-i18next';
import type { DagNodeView } from '../../types/uiModels';
import type { DagNodeVerdictView, EffectiveDagNodeStatus } from '../DagStudioStageGraph';
import type { WaveRoleKind } from '../waveDagProjection';
import { BoundedLoopNodeCard } from './BoundedLoopNodeCard';
import {
  BoundedLoopZoneHeader,
  HybridEdgeSeqPillsBar,
  HybridLoopToolbar,
} from './BoundedLoopParts';
import {
  computeEffectiveNodeStatusForRound,
  type HybridEdgeConnection,
  type HybridStudioModel,
} from './hybridStudioModel';

interface EdgeCurveGeometry {
  readonly edge: HybridEdgeConnection;
  readonly pathD: string;
}

export interface BoundedConvergenceLoopViewProps {
  readonly model: HybridStudioModel;
  readonly dagRunId: string;
  readonly selectedNodeId: string | null;
  readonly selectedEdgeSeq: number | null;
  readonly isLiveActive: boolean;
  readonly isPaused: boolean;
  readonly mutationsLocked: boolean;
  readonly isDispatchingWave: boolean;
  readonly roleFilter: WaveRoleKind | 'ALL';
  readonly onChangeRoleFilter: (next: WaveRoleKind | 'ALL') => void;
  readonly onSelectRound: (roundOrdinal: number) => void;
  readonly onSelectNode: (nodeId: string) => void;
  readonly onSelectEdgeSeq: (seq: number) => void;
  readonly onOpenDecisionInbox?: ((dagRunId: string) => void) | undefined;
  readonly resolveVerdictForStatus: (
    status: EffectiveDagNodeStatus,
    projected: boolean,
  ) => DagNodeVerdictView;
  readonly baseNodeStatusOf: (node: DagNodeView) => EffectiveDagNodeStatus;
  readonly stageIndexByNodeId: ReadonlyMap<string, number>;
  readonly extractModelSubtitle: (node: DagNodeView) => string | null;
  readonly onRetryFromStage?:
    | ((waveIndex: number, nodeId?: string) => void | Promise<void>)
    | undefined;
}

function computeSvgCurves(
  stageEl: HTMLDivElement | null,
  nodeEls: ReadonlyMap<string, HTMLButtonElement>,
  edges: readonly HybridEdgeConnection[],
): readonly EdgeCurveGeometry[] {
  if (stageEl === null) return [];
  const stageRect = stageEl.getBoundingClientRect();
  if (stageRect.width <= 0 || stageRect.height <= 0) return [];
  const curves: EdgeCurveGeometry[] = [];
  for (const edge of edges) {
    const fRect = nodeEls.get(edge.upstreamId)?.getBoundingClientRect();
    const tRect = nodeEls.get(edge.downstreamId)?.getBoundingClientRect();
    if (!fRect || !tRect || fRect.width <= 0 || tRect.width <= 0) continue;
    const pathD =
      edge.kind === 'feedback'
        ? buildFeedbackPath(fRect, tRect, stageRect)
        : buildForwardPath(fRect, tRect, stageRect);
    curves.push({ edge, pathD });
  }
  return curves;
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

function shouldAllowNodeRetry(
  status: EffectiveDagNodeStatus,
  nodeId: string,
  selectedNodeId: string | null,
  isPaused: boolean,
): boolean {
  if (status === 'failed' || status === 'stopped' || status === 'cancelled') return true;
  return nodeId === selectedNodeId || (isPaused && status !== 'verified');
}

function HybridZoneNodeColumn({
  nodes,
  model,
  selectedNodeId,
  activeEdge,
  roleFilter,
  isLatestRound,
  isPaused,
  canRetryBase,
  baseNodeStatusOf,
  resolveVerdictForStatus,
  stageIndexByNodeId,
  extractModelSubtitle,
  onSelectNode,
  onRetryFromStage,
  registerNodeRef,
}: {
  readonly nodes: readonly DagNodeView[];
  readonly model: HybridStudioModel;
  readonly selectedNodeId: string | null;
  readonly activeEdge: HybridEdgeConnection | null;
  readonly roleFilter: WaveRoleKind | 'ALL';
  readonly isLatestRound: boolean;
  readonly isPaused: boolean;
  readonly canRetryBase: boolean;
  readonly baseNodeStatusOf: (node: DagNodeView) => EffectiveDagNodeStatus;
  readonly resolveVerdictForStatus: (
    status: EffectiveDagNodeStatus,
    projected: boolean,
  ) => DagNodeVerdictView;
  readonly stageIndexByNodeId: ReadonlyMap<string, number>;
  readonly extractModelSubtitle: (node: DagNodeView) => string | null;
  readonly onSelectNode: (nodeId: string) => void;
  readonly onRetryFromStage?:
    | ((waveIndex: number, nodeId?: string) => void | Promise<void>)
    | undefined;
  readonly registerNodeRef: (nodeId: string, element: HTMLButtonElement | null) => void;
}): ReactElement {
  return (
    <div className="space-y-4">
      {nodes.map((node) => {
        const role = model.nodeRoleById.get(node.nodeId) ?? 'WORKER';
        const roundStatus = computeEffectiveNodeStatusForRound({
          baseStatus: baseNodeStatusOf(node),
          role,
          activeRound: model.activeRound,
          isLatestRound,
        });
        const isEdgeEndpoint =
          activeEdge !== null &&
          (activeEdge.upstreamId === node.nodeId || activeEdge.downstreamId === node.nodeId);
        return (
          <BoundedLoopNodeCard
            key={node.nodeId}
            node={node}
            role={role}
            verdict={resolveVerdictForStatus(roundStatus, node.evidenceCount === null)}
            modelSubtitle={extractModelSubtitle(node)}
            usageReceipt={model.usageByNodeId.get(node.nodeId)}
            isSelected={selectedNodeId === node.nodeId}
            isEdgeEndpoint={isEdgeEndpoint}
            dimmed={roleFilter !== 'ALL' && roleFilter !== role}
            stageIdx={stageIndexByNodeId.get(node.nodeId) ?? 0}
            canRetry={
              canRetryBase &&
              shouldAllowNodeRetry(roundStatus, node.nodeId, selectedNodeId, isPaused)
            }
            onSelectNode={onSelectNode}
            onRetryFromStage={onRetryFromStage}
            registerNodeRef={registerNodeRef}
          />
        );
      })}
    </div>
  );
}

export function BoundedConvergenceLoopView(props: BoundedConvergenceLoopViewProps): ReactElement {
  const { t } = useTranslation();
  const { model, selectedEdgeSeq } = props;
  const stageRef = useRef<HTMLDivElement | null>(null);
  const nodeElMapRef = useRef<Map<string, HTMLButtonElement>>(new Map());
  const [curves, setCurves] = useState<readonly EdgeCurveGeometry[]>([]);

  const registerNodeRef = useCallback((nodeId: string, element: HTMLButtonElement | null): void => {
    if (element === null) nodeElMapRef.current.delete(nodeId);
    else nodeElMapRef.current.set(nodeId, element);
  }, []);

  useLayoutEffect(() => {
    const recompute = (): void => {
      setCurves(computeSvgCurves(stageRef.current, nodeElMapRef.current, model.edges));
    };
    recompute();
    if (typeof ResizeObserver === 'undefined' || stageRef.current === null) return undefined;
    const observer = new ResizeObserver(recompute);
    observer.observe(stageRef.current);
    return () => {
      observer.disconnect();
    };
  }, [model.edges, model.activeRound?.roundOrdinal, props.roleFilter]);

  const maxRounds = model.loopSpec?.maxRounds ?? Math.max(1, model.rounds.length || 3);
  const latestRoundOrdinal = model.rounds.at(-1)?.roundOrdinal ?? null;
  const isLatestRound =
    model.activeRound === null || model.activeRound.roundOrdinal === latestRoundOrdinal;
  const activeEdge =
    selectedEdgeSeq !== null
      ? (model.edges.find((e) => e.eventSeq === selectedEdgeSeq) ?? null)
      : null;
  const canRetryBase =
    props.onRetryFromStage !== undefined &&
    !props.isLiveActive &&
    !props.mutationsLocked &&
    !props.isDispatchingWave;

  const sharedColProps = {
    model,
    selectedNodeId: props.selectedNodeId,
    activeEdge,
    roleFilter: props.roleFilter,
    isLatestRound,
    isPaused: props.isPaused,
    canRetryBase,
    baseNodeStatusOf: props.baseNodeStatusOf,
    resolveVerdictForStatus: props.resolveVerdictForStatus,
    stageIndexByNodeId: props.stageIndexByNodeId,
    extractModelSubtitle: props.extractModelSubtitle,
    onSelectNode: props.onSelectNode,
    onRetryFromStage: props.onRetryFromStage,
    registerNodeRef,
  };

  return (
    <section
      data-testid="dag-hybrid-studio-canvas"
      aria-label={t('dag.stageGraph.graphAria')}
      className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--background)] p-4"
    >
      <HybridLoopToolbar
        rounds={model.rounds}
        activeRound={model.activeRound}
        maxRounds={maxRounds}
        isLatestRound={isLatestRound}
        isEscalated={model.isEscalated}
        roleFilter={props.roleFilter}
        onSelectRound={props.onSelectRound}
        onChangeRoleFilter={props.onChangeRoleFilter}
      />

      <div className="overflow-x-auto codex-scroll pb-2">
        <div ref={stageRef} className="relative min-w-[780px]">
          <svg
            data-testid="dag-hybrid-edge-svg"
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          >
            {curves.map(({ edge, pathD }) => {
              const selected = selectedEdgeSeq !== null && edge.eventSeq === selectedEdgeSeq;
              const stroke =
                edge.kind === 'feedback'
                  ? 'var(--warning)'
                  : selected
                    ? 'var(--link)'
                    : 'var(--border)';
              return (
                <path
                  key={edge.id}
                  d={pathD}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={selected ? 2.4 : 1.7}
                  strokeDasharray={edge.kind === 'feedback' ? '5 4' : undefined}
                />
              );
            })}
          </svg>

          <div className="relative z-10 grid grid-cols-[minmax(12rem,1fr)_minmax(24rem,2.1fr)_minmax(12rem,1fr)] items-start gap-6">
            <div className="space-y-3">
              <div className="flex items-center justify-between px-1 text-xs">
                <span className="font-semibold text-[var(--foreground)]">
                  {t('dag.hybrid.zonePrep')}
                </span>
                <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
                  {t('dag.hybrid.zonePrepTag')}
                </span>
              </div>
              <HybridZoneNodeColumn nodes={model.preNodes} {...sharedColProps} />
            </div>

            <div
              data-testid="dag-bounded-convergence-loop-container"
              className={`space-y-4 rounded-3xl border-2 border-dashed p-4 ${
                model.isEscalated
                  ? 'border-[var(--warning)] bg-[var(--warning-soft)]/35'
                  : 'border-[var(--border)] bg-[var(--sidebar)]/65'
              }`}
            >
              <BoundedLoopZoneHeader
                activeRound={model.activeRound}
                maxRounds={maxRounds}
                isEscalated={model.isEscalated}
                dagRunId={props.dagRunId}
                onOpenDecisionInbox={props.onOpenDecisionInbox}
              />

              <div className="grid grid-cols-2 gap-6 pb-4">
                <div className="space-y-3">
                  <div className="flex items-center justify-between px-1 text-[11px] text-[var(--muted-foreground)]">
                    <span className="font-medium text-[var(--foreground)]">
                      {t('dag.hybrid.zoneLoopWorkers')}
                    </span>
                    <span className="font-mono">{t('dag.hybrid.zoneLoopWorkersNote')}</span>
                  </div>
                  <HybridZoneNodeColumn nodes={model.loopLeftNodes} {...sharedColProps} />
                </div>
                <div className="space-y-3">
                  <div className="flex items-center justify-between px-1 text-[11px] text-[var(--muted-foreground)]">
                    <span className="font-medium text-[var(--foreground)]">
                      {t('dag.hybrid.zoneLoopGates')}
                    </span>
                    <span className="font-mono">{t('dag.hybrid.zoneLoopGatesNote')}</span>
                  </div>
                  <HybridZoneNodeColumn nodes={model.loopRightNodes} {...sharedColProps} />
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between px-1 text-xs">
                <span className="font-semibold text-[var(--foreground)]">
                  {t('dag.hybrid.zonePost')}
                </span>
                <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
                  {t('dag.hybrid.zonePostTag')}
                </span>
              </div>
              <HybridZoneNodeColumn nodes={model.postNodes} {...sharedColProps} />
            </div>
          </div>
        </div>
      </div>

      <HybridEdgeSeqPillsBar
        edges={model.edges}
        selectedEdgeSeq={selectedEdgeSeq}
        onSelectEdgeSeq={props.onSelectEdgeSeq}
      />
    </section>
  );
}
