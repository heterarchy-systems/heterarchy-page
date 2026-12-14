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
  computeSvgCurves,
  resolveBoundedLoopDerivedState,
  resolveLoopContainerClass,
  shouldAllowNodeRetry,
  type EdgeCurveGeometry,
} from './boundedLoopGeometry';
import {
  computeEffectiveNodeStatusForRound,
  type HybridEdgeConnection,
  type HybridStudioModel,
} from './hybridStudioModel';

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

interface SharedColumnProps {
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
}

function HybridZoneNodeColumn(
  props: SharedColumnProps & { readonly nodes: readonly DagNodeView[] },
): ReactElement {
  return (
    <div className="space-y-4">
      {props.nodes.map((node) => {
        const role = props.model.nodeRoleById.get(node.nodeId) ?? 'WORKER';
        const roundStatus = computeEffectiveNodeStatusForRound({
          baseStatus: props.baseNodeStatusOf(node),
          role,
          activeRound: props.model.activeRound,
          isLatestRound: props.isLatestRound,
        });
        const isEdgeEndpoint =
          props.activeEdge !== null &&
          (props.activeEdge.upstreamId === node.nodeId ||
            props.activeEdge.downstreamId === node.nodeId);
        return (
          <BoundedLoopNodeCard
            key={node.nodeId}
            node={node}
            role={role}
            verdict={props.resolveVerdictForStatus(roundStatus, node.evidenceCount === null)}
            modelSubtitle={props.extractModelSubtitle(node)}
            usageReceipt={props.model.usageByNodeId.get(node.nodeId)}
            isSelected={props.selectedNodeId === node.nodeId}
            isEdgeEndpoint={isEdgeEndpoint}
            dimmed={props.roleFilter !== 'ALL' && props.roleFilter !== role}
            stageIdx={props.stageIndexByNodeId.get(node.nodeId) ?? 0}
            canRetry={
              props.canRetryBase &&
              shouldAllowNodeRetry(roundStatus, node.nodeId, props.selectedNodeId, props.isPaused)
            }
            onSelectNode={props.onSelectNode}
            onRetryFromStage={props.onRetryFromStage}
            registerNodeRef={props.registerNodeRef}
          />
        );
      })}
    </div>
  );
}

function BoundedLoopEdgeSvgOverlay({
  curves,
  selectedEdgeSeq,
}: {
  readonly curves: readonly EdgeCurveGeometry[];
  readonly selectedEdgeSeq: number | null;
}): ReactElement {
  return (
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
  );
}

function BoundedLoopInnerZones({
  loopLeftNodes,
  loopRightNodes,
  sharedColProps,
}: {
  readonly loopLeftNodes: readonly DagNodeView[];
  readonly loopRightNodes: readonly DagNodeView[];
  readonly sharedColProps: SharedColumnProps;
}): ReactElement {
  const { t } = useTranslation();
  const hasLeft = loopLeftNodes.length > 0;
  const hasRight = loopRightNodes.length > 0;
  const showLeft = hasLeft || !hasRight;
  const showRight = hasRight || !hasLeft;
  const gridClass = showLeft && showRight ? 'grid grid-cols-2 gap-6 pb-4' : 'grid grid-cols-1 pb-4';

  return (
    <div className={gridClass}>
      {showLeft ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1 text-[11px] text-[var(--muted-foreground)]">
            <span className="font-medium text-[var(--foreground)]">
              {t('dag.hybrid.zoneLoopWorkers')}
            </span>
            <span className="font-mono">{t('dag.hybrid.zoneLoopWorkersNote')}</span>
          </div>
          <HybridZoneNodeColumn nodes={loopLeftNodes} {...sharedColProps} />
        </div>
      ) : null}
      {showRight ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1 text-[11px] text-[var(--muted-foreground)]">
            <span className="font-medium text-[var(--foreground)]">
              {t('dag.hybrid.zoneLoopGates')}
            </span>
            <span className="font-mono">{t('dag.hybrid.zoneLoopGatesNote')}</span>
          </div>
          <HybridZoneNodeColumn nodes={loopRightNodes} {...sharedColProps} />
        </div>
      ) : null}
    </div>
  );
}

function MacroSideZoneColumn({
  title,
  tag,
  nodes,
  sharedColProps,
}: {
  readonly title: string;
  readonly tag: string;
  readonly nodes: readonly DagNodeView[];
  readonly sharedColProps: SharedColumnProps;
}): ReactElement {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between px-1 text-xs">
        <span className="font-semibold text-[var(--foreground)]">{title}</span>
        <span className="font-mono text-[11px] text-[var(--muted-foreground)]">{tag}</span>
      </div>
      <HybridZoneNodeColumn nodes={nodes} {...sharedColProps} />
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
  }, [
    model.edges,
    model.activeRound?.roundOrdinal,
    model.preNodes.length,
    model.postNodes.length,
    props.roleFilter,
  ]);

  const derived = resolveBoundedLoopDerivedState({
    model,
    selectedEdgeSeq,
    hasRetryHandler: props.onRetryFromStage !== undefined,
    isLiveActive: props.isLiveActive,
    mutationsLocked: props.mutationsLocked,
    isDispatchingWave: props.isDispatchingWave,
  });

  const sharedColProps: SharedColumnProps = {
    model,
    selectedNodeId: props.selectedNodeId,
    activeEdge: derived.activeEdge,
    roleFilter: props.roleFilter,
    isLatestRound: derived.isLatestRound,
    isPaused: props.isPaused,
    canRetryBase: derived.canRetryBase,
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
        maxRounds={derived.maxRounds}
        isLatestRound={derived.isLatestRound}
        isEscalated={model.isEscalated}
        roleFilter={props.roleFilter}
        onSelectRound={props.onSelectRound}
        onChangeRoleFilter={props.onChangeRoleFilter}
      />

      <div className="overflow-x-auto codex-scroll pb-2">
        <div ref={stageRef} className={`relative ${derived.macroLayout.stageMinWidthClass}`}>
          <BoundedLoopEdgeSvgOverlay curves={curves} selectedEdgeSeq={selectedEdgeSeq} />

          <div
            className={`relative z-10 grid ${derived.macroLayout.gridColsClass} items-start gap-6`}
          >
            {derived.hasPre ? (
              <MacroSideZoneColumn
                title={t('dag.hybrid.zonePrep')}
                tag={t('dag.hybrid.zonePrepTag')}
                nodes={model.preNodes}
                sharedColProps={sharedColProps}
              />
            ) : null}

            <div
              data-testid="dag-bounded-convergence-loop-container"
              className={resolveLoopContainerClass(model)}
            >
              <BoundedLoopZoneHeader
                activeRound={model.activeRound}
                maxRounds={derived.maxRounds}
                isEscalated={model.isEscalated}
                dagRunId={props.dagRunId}
                onOpenDecisionInbox={props.onOpenDecisionInbox}
              />

              <BoundedLoopInnerZones
                loopLeftNodes={model.loopLeftNodes}
                loopRightNodes={model.loopRightNodes}
                sharedColProps={sharedColProps}
              />
            </div>

            {derived.hasPost ? (
              <MacroSideZoneColumn
                title={t('dag.hybrid.zonePost')}
                tag={t('dag.hybrid.zonePostTag')}
                nodes={model.postNodes}
                sharedColProps={sharedColProps}
              />
            ) : null}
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
