import type { ReactElement } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import {
  AlertIcon,
  ArrowRightIcon,
  CheckIcon,
  TrashIcon,
} from '../icons/MonolineIcons';
import type {
  DagNodeLifecycleValue,
  DagNodeStatusValue,
  DagNodeView,
  DagRunHistoryItem,
  DagStateView,
} from '../types/uiModels';
import { RunListGroup, RunListRow } from './RunList';
import { formatRunTimestamp } from './runListFormat';

export interface PlanDagTabProps {
  readonly dagState: DagStateView;
  readonly dagHistory?: readonly DagRunHistoryItem[] | undefined;
  readonly selectedNodeId: string | null;
  readonly onSelectNode: (nodeId: string) => void;
  /** Currently opened DAG run (highlights its row). */
  readonly activeDagRunId?: string | null | undefined;
  /** Legacy goal-level open callback; used when `onOpenDagRun` is not provided. */
  readonly onOpenDagStudioForGoal?: ((goalId: string) => void) | undefined;
  /** Select + open this exact DAG run in the DAG Studio. */
  readonly onOpenDagRun?: ((dagRunId: string, goalId: string) => void) | undefined;
  /** Toggle favorite star on one DAG run item. */
  readonly onToggleFavoriteDagRun?: ((dagRunId: string) => void) | undefined;
  /** Rename one DAG run item. */
  readonly onRenameDagRun?: ((dagRunId: string, newTitle: string) => void) | undefined;
  /** Delete one DAG run item or clear the current DAG from the list. */
  readonly onDeleteDagRun?: ((dagRunId: string) => void) | undefined;
  /** Accepted for caller compatibility; the compact run list no longer renders a Swarm button. */
  readonly onOpenSwarmStudioForGoal?: ((goalId: string) => void) | undefined;
}

function stratifyNodes(
  nodes: readonly DagNodeView[],
  edges: readonly { readonly upstream: string; readonly downstream: string }[],
): readonly (readonly DagNodeView[])[] {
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

  const depthCache = new Map<string, number>();
  const visiting = new Set<string>();

  const computeDepth = (nodeId: string): number => {
    const cached = depthCache.get(nodeId);
    if (cached !== undefined) {
      return cached;
    }
    if (visiting.has(nodeId)) {
      return 0;
    }
    visiting.add(nodeId);
    const upstreams = upstreamByNode.get(nodeId) ?? [];
    let maxParentDepth = -1;
    for (const parentId of upstreams) {
      if (upstreamByNode.has(parentId)) {
        maxParentDepth = Math.max(maxParentDepth, computeDepth(parentId));
      }
    }
    visiting.delete(nodeId);
    const depth = maxParentDepth + 1;
    depthCache.set(nodeId, depth);
    return depth;
  };

  const strataMap = new Map<number, DagNodeView[]>();
  for (const node of nodes) {
    const depth = computeDepth(node.nodeId);
    const bucket = strataMap.get(depth);
    if (bucket !== undefined) {
      bucket.push(node);
    } else {
      strataMap.set(depth, [node]);
    }
  }

  const sortedLayers = Array.from(strataMap.entries()).sort((a, b) => a[0] - b[0]);
  return sortedLayers.map(([, layerNodes]) =>
    [...layerNodes].sort((a, b) => a.ordinal - b.ordinal),
  );
}

function lifecycleBadgeClass(lifecycle: DagNodeLifecycleValue): string {
  switch (lifecycle) {
    case 'completed':
      return 'bg-[var(--success-soft)] text-[var(--success)]';
    case 'active':
      return 'bg-[var(--link-soft)] text-[var(--link)]';
    case 'failed':
    case 'blocked':
      return 'bg-[var(--error-soft)] text-[var(--error)]';
    case 'pending':
    case 'skipped':
    case 'cancelled':
      return 'bg-[var(--secondary)] text-[var(--muted-foreground)]';
  }
}

function humanStatusLabel(
  t: TFunction,
  lifecycle: DagNodeLifecycleValue,
  status: DagNodeStatusValue,
): string {
  if (lifecycle === 'completed' || status === 'completed') {
    return t('dag.planTab.statusDone');
  }
  if (lifecycle === 'failed' || status === 'failed') {
    return t('dag.planTab.statusFailed');
  }
  if (lifecycle === 'blocked' || status === 'blocked') {
    return t('dag.planTab.statusBlocked');
  }
  if (status === 'pending' || lifecycle === 'pending') {
    return t('dag.planTab.statusWaiting');
  }
  if (lifecycle === 'active' || status === 'active' || status === 'ready') {
    return t('dag.planTab.statusActive');
  }
  return lifecycle.toUpperCase();
}

function statusDotClass(status: DagNodeStatusValue): string {
  switch (status) {
    case 'completed':
      return 'bg-[var(--success)]';
    case 'ready':
    case 'active':
      return 'bg-[var(--link)]';
    case 'failed':
    case 'blocked':
      return 'bg-[var(--error)]';
    case 'pending':
    case 'skipped':
    case 'cancelled':
      return 'bg-[var(--border)]';
  }
}

function truncateSvgLabel(value: string, maxChars: number): string {
  if (value.length <= maxChars) {
    return value;
  }
  return `${value.slice(0, maxChars - 1)}…`;
}

interface VisualDagNodePos {
  readonly node: DagNodeView;
  readonly layerIdx: number;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

function renderVisualDagGraph(
  t: TFunction,
  layers: readonly (readonly DagNodeView[])[],
  edges: readonly { readonly upstream: string; readonly downstream: string }[],
  selectedNodeId: string | null,
  onSelectNode: (nodeId: string) => void,
): ReactElement | null {
  if (layers.length === 0) {
    return null;
  }

  const svgWidth = 620;
  const nodeH = 54;
  const subRowStepY = 68;
  const layerGapY = 36;
  const topPad = 20;

  const positions: VisualDagNodePos[] = [];
  const posById = new Map<string, VisualDagNodePos>();
  const layerLabelY: number[] = [];

  let currentY = topPad;
  layers.forEach((layerNodes, layerIdx) => {
    layerLabelY.push(currentY + nodeH / 2 + 3);
    const maxCols = 2;
    const subRows = Math.max(1, Math.ceil(layerNodes.length / maxCols));

    for (let r = 0; r < subRows; r += 1) {
      const slice = layerNodes.slice(r * maxCols, (r + 1) * maxCols);
      const count = Math.max(1, slice.length);
      const nodeW = 244;
      const gapX = count === 1 ? 0 : 36;
      const totalRowW = count * nodeW + (count - 1) * gapX;
      const startX = Math.max(48, Math.round((svgWidth - totalRowW) / 2));
      const rowY = currentY + r * subRowStepY;

      slice.forEach((node, idxInSlice) => {
        const pos: VisualDagNodePos = {
          node,
          layerIdx,
          x: startX + idxInSlice * (nodeW + gapX),
          y: rowY,
          w: nodeW,
          h: nodeH,
        };
        positions.push(pos);
        posById.set(node.nodeId, pos);
      });
    }

    currentY += (subRows - 1) * subRowStepY + nodeH + layerGapY;
  });

  const svgHeight = Math.max(150, currentY - layerGapY + 20);

  // Collect all directed edges from both explicit edges and node.waitingOn
  const edgePairs: { readonly upstream: string; readonly downstream: string }[] = [];
  const seenEdgeKeys = new Set<string>();
  for (const edge of edges) {
    const key = `${edge.upstream}->${edge.downstream}`;
    if (!seenEdgeKeys.has(key)) {
      seenEdgeKeys.add(key);
      edgePairs.push(edge);
    }
  }
  for (const pos of positions) {
    for (const depId of pos.node.waitingOn) {
      const key = `${depId}->${pos.node.nodeId}`;
      if (!seenEdgeKeys.has(key)) {
        seenEdgeKeys.add(key);
        edgePairs.push({ upstream: depId, downstream: pos.node.nodeId });
      }
    }
  }

  return (
    <div
      data-testid="dag-visual-graph"
      className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3 space-y-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[var(--card-border)]">
        <span className="text-[11px] font-semibold text-[var(--foreground)]">{t('dag.planTab.graphTitle')}</span>
        <div className="flex items-center gap-3 text-[10px] text-[var(--muted-foreground)]">
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-[var(--success)]" aria-hidden="true" />
            <span>{t('dag.planTab.legendDone')}</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-[var(--link)]" aria-hidden="true" />
            <span>{t('dag.planTab.legendRunning')}</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-[var(--border)]" aria-hidden="true" />
            <span>{t('dag.planTab.legendWaiting')}</span>
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${String(svgWidth)} ${String(svgHeight)}`}
        className="w-full h-auto block select-none"
        role="img"
        aria-label={t('dag.planTab.graphAria')}
      >
        <defs>
          <marker
            id="dag-arrow-done"
            viewBox="0 0 8 8"
            refX="7"
            refY="4"
            markerWidth="5.5"
            markerHeight="5.5"
            orient="auto"
          >
            <path d="M1 1l6 3-6 3z" fill="var(--success)" />
          </marker>
          <marker
            id="dag-arrow-active"
            viewBox="0 0 8 8"
            refX="7"
            refY="4"
            markerWidth="5.5"
            markerHeight="5.5"
            orient="auto"
          >
            <path d="M1 1l6 3-6 3z" fill="var(--link)" />
          </marker>
        </defs>

        {/* Layer Guide Labels on Left Margin */}
        {layers.map((layerNodes, layerIdx) => {
          const y = layerLabelY[layerIdx] ?? topPad + nodeH / 2;
          return (
            <text
              key={`layer-guide-${String(layerIdx)}`}
              x={8}
              y={y}
              fill="var(--placeholder)"
              fontSize="9.5"
              fontFamily="monospace"
              fontWeight="600"
            >
              L{layerIdx + 1} ({layerNodes.length})
            </text>
          );
        })}

        {/* Directed Dependency Edges */}
        {edgePairs.map((edge) => {
          const up = posById.get(edge.upstream);
          const down = posById.get(edge.downstream);
          if (up === undefined || down === undefined) {
            return null;
          }
          const sx = up.x + up.w / 2;
          const sy = up.y + up.h;
          const tx = down.x + down.w / 2;
          const ty = down.y;
          const midY = (sy + ty) / 2;
          const pathData = `M ${String(sx)} ${String(sy)} C ${String(sx)} ${String(midY)}, ${String(tx)} ${String(midY)}, ${String(tx)} ${String(ty)}`;
          const upstreamDone = up.node.lifecycle === 'completed' || up.node.status === 'completed';
          const strokeColor = upstreamDone ? 'var(--success)' : 'var(--link)';
          return (
            <g key={`edge-${edge.upstream}->${edge.downstream}`}>
              <path
                d={pathData}
                fill="none"
                stroke={strokeColor}
                strokeWidth={1.7}
                strokeDasharray={upstreamDone ? undefined : '4 3'}
                markerEnd={`url(#${upstreamDone ? 'dag-arrow-done' : 'dag-arrow-active'})`}
                opacity={0.85}
              />
            </g>
          );
        })}

        {/* Interactive Visual DAG Nodes */}
        {positions.map((pos) => {
          const { node } = pos;
          const isSelected = selectedNodeId === node.nodeId;
          const isDone = node.lifecycle === 'completed' || node.status === 'completed';
          const isFailed =
            node.lifecycle === 'failed' ||
            node.lifecycle === 'blocked' ||
            node.status === 'failed' ||
            node.status === 'blocked';
          const isPending = node.status === 'pending' || node.lifecycle === 'pending';

          const accentColor = isDone
            ? 'var(--success)'
            : isFailed
              ? 'var(--error)'
              : isPending
                ? 'var(--muted-foreground)'
                : 'var(--link)';

          const statusShort = t(
            isDone
              ? 'dag.planTab.shortDone'
              : isFailed
                ? 'dag.planTab.shortBlocked'
                : isPending
                  ? 'dag.planTab.shortWaiting'
                  : 'dag.planTab.shortActive',
          );

          return (
            <g
              key={node.nodeId}
              transform={`translate(${String(pos.x)}, ${String(pos.y)})`}
              onClick={() => {
                onSelectNode(node.nodeId);
              }}
              className="cursor-pointer"
            >
              <title>{`${String(node.ordinal)}. ${node.title} — ${node.objective}`}</title>
              <rect
                width={pos.w}
                height={pos.h}
                rx={12}
                fill="var(--background)"
                stroke={isSelected ? 'var(--foreground)' : accentColor}
                strokeWidth={isSelected ? 2.2 : 1.35}
              />
              {/* Left color bar accent */}
              <rect
                x={4}
                y={8}
                width={3.5}
                height={pos.h - 16}
                rx={1.75}
                fill={accentColor}
              />
              {/* Step ordinal & Title */}
              <text
                x={14}
                y={20}
                fill="var(--foreground)"
                fontSize="11"
                fontFamily="monospace"
                fontWeight="600"
              >
                {truncateSvgLabel(`${String(node.ordinal)}. ${node.title}`, 23)}
              </text>
              {/* Status & Objective Subtitle */}
              <text
                x={14}
                y={37}
                fill={accentColor}
                fontSize="9.5"
                fontFamily="monospace"
                fontWeight="600"
              >
                {statusShort}
              </text>
              <text
                x={pos.w - 10}
                y={37}
                fill="var(--muted-foreground)"
                fontSize="9"
                fontFamily="monospace"
                textAnchor="end"
              >
                r{node.revision} · ev{node.evidenceCount}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function renderDagNodeList(
  t: TFunction,
  nodes: readonly DagNodeView[],
  edges: readonly { readonly upstream: string; readonly downstream: string }[],
  lineage: readonly {
    readonly priorNodeId: string;
    readonly successorNodeId: string;
    readonly kind: string;
  }[],
  selectedNodeId: string | null,
  onSelectNode: (nodeId: string) => void,
): ReactElement {
  const nodeTitleById = new Map<string, string>(
    nodes.map((node) => [node.nodeId, `${String(node.ordinal)}. ${node.title}`]),
  );
  const layers = stratifyNodes(nodes, edges);

  const totalNodes = Math.max(1, nodes.length);
  const completedCount = nodes.filter(
    (n) => n.lifecycle === 'completed' || n.status === 'completed',
  ).length;
  const activeCount = nodes.filter(
    (n) =>
      n.lifecycle !== 'completed' &&
      n.status !== 'completed' &&
      (n.lifecycle === 'active' || n.status === 'active' || n.status === 'ready'),
  ).length;
  const failedOrBlockedCount = nodes.filter(
    (n) =>
      n.lifecycle === 'failed' ||
      n.lifecycle === 'blocked' ||
      n.status === 'failed' ||
      n.status === 'blocked',
  ).length;
  const pendingCount = Math.max(
    0,
    nodes.length - completedCount - activeCount - failedOrBlockedCount,
  );
  const progressPercent = Math.round((completedCount / totalNodes) * 100);

  const judgmentVerdict =
    completedCount === nodes.length
      ? t('dag.planTab.verdictAllDone')
      : failedOrBlockedCount > 0
        ? t('dag.planTab.verdictBlocked', { count: failedOrBlockedCount })
        : t('dag.planTab.verdictProgress', {
            layers: layers.length,
            completed: completedCount,
            active: activeCount,
          });

  return (
    <div className="space-y-3 pt-2.5">
      {/* 1. Clear Human-Readable Judgment & Progress Summary Card */}
      <div
        data-testid="dag-judgment-summary"
        className="p-3 rounded-2xl border border-[var(--card-border)] bg-[var(--card)] space-y-2.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[var(--foreground)]">{t('dag.planTab.summaryTitle')}</span>
          <span className="text-[11px] font-semibold text-[var(--foreground)]">
            {t('dag.planTab.completionRate', {
              percent: progressPercent,
              completed: completedCount,
              total: nodes.length,
            })}
          </span>
        </div>

        {/* Visual Progress Bar */}
        <div className="h-2 w-full rounded-full bg-[var(--secondary)] overflow-hidden flex">
          {completedCount > 0 ? (
            <div
              className="h-full bg-[var(--success)] transition-all duration-200"
              style={{ width: `${String(Math.round((completedCount / totalNodes) * 100))}%` }}
            />
          ) : null}
          {activeCount > 0 ? (
            <div
              className="h-full bg-[var(--link)] transition-all duration-200"
              style={{ width: `${String(Math.round((activeCount / totalNodes) * 100))}%` }}
            />
          ) : null}
        </div>

        <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">{judgmentVerdict}</p>

        <div className="grid grid-cols-3 gap-2 pt-0.5 text-center text-[11px]">
          <div className="px-2 py-1.5 rounded-xl bg-[var(--sidebar)] border border-[var(--card-border)]">
            <div className="text-[10px] text-[var(--muted-foreground)]">{t('dag.planTab.countDone')}</div>
            <div className="font-semibold text-[var(--success)]">{completedCount}</div>
          </div>
          <div className="px-2 py-1.5 rounded-xl bg-[var(--sidebar)] border border-[var(--card-border)]">
            <div className="text-[10px] text-[var(--muted-foreground)]">{t('dag.planTab.countActive')}</div>
            <div className="font-semibold text-[var(--link)]">{activeCount}</div>
          </div>
          <div className="px-2 py-1.5 rounded-xl bg-[var(--sidebar)] border border-[var(--card-border)]">
            <div className="text-[10px] text-[var(--muted-foreground)]">{t('dag.planTab.countOther')}</div>
            <div className="font-semibold text-[var(--foreground)]">
              {pendingCount + failedOrBlockedCount}
            </div>
          </div>
        </div>
      </div>

      {/* 2. Interactive Visual DAG Flowchart */}
      {renderVisualDagGraph(t, layers, edges, selectedNodeId, onSelectNode)}

      {lineage.length > 0 ? (
        <div
          data-testid="dag-lineage-banner"
          className="p-3 rounded-xl border border-[var(--warning)]/35 bg-[var(--warning-soft)] space-y-1.5"
        >
          <div className="font-mono text-[11px] font-semibold uppercase tracking-wide text-[var(--warning)]">
            {t('dag.planTab.lineageTitle', { count: lineage.length })}
          </div>
          <div className="space-y-1">
            {lineage.map((item) => {
              const priorLabel = nodeTitleById.get(item.priorNodeId) ?? item.priorNodeId.slice(0, 8);
              const successorLabel =
                nodeTitleById.get(item.successorNodeId) ?? item.successorNodeId.slice(0, 8);
              return (
                <div
                  key={`${item.kind}:${item.priorNodeId}:${item.successorNodeId}`}
                  className="text-xs text-[var(--foreground)] font-mono flex items-center gap-1.5 flex-wrap"
                >
                  <span className="px-1.5 py-0.5 rounded bg-[var(--card)] border border-[var(--warning)]/30 text-[11px] uppercase text-[var(--warning)]">
                    {item.kind}
                  </span>
                  <span className="truncate">{priorLabel}</span>
                  <span className="text-[var(--muted-foreground)]">-&gt;</span>
                  <span className="truncate font-semibold">{successorLabel}</span>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* 3. Layered Node Detail Cards */}
      <div className="space-y-3">
        {layers.map((layerNodes, layerIndex) => (
          <div key={`stratum-${String(layerIndex)}`} className="space-y-1.5">
            <div className="flex items-center justify-between px-1 text-[11px] text-[var(--muted-foreground)]">
              <span className="font-semibold text-[var(--foreground)]">
                {t(layerIndex === 0 ? 'dag.planTab.layerStart' : 'dag.planTab.layerLower', {
                  layer: layerIndex + 1,
                })}
              </span>
              <span>
                {t(layerNodes.length === 1 ? 'dag.planTab.layerNodeOne' : 'dag.planTab.layerNodeMany', {
                  count: layerNodes.length,
                })}
              </span>
            </div>

            <div className="space-y-2">
              {layerNodes.map((node) => {
                const isSelected = selectedNodeId === node.nodeId;
                const waitingNames = node.waitingOn.map(
                  (depId) => nodeTitleById.get(depId) ?? depId.slice(0, 8),
                );
                return (
                  <button
                    key={node.nodeId}
                    type="button"
                    onClick={() => {
                      onSelectNode(node.nodeId);
                    }}
                    className={
                      isSelected
                        ? 'w-full text-left p-3.5 rounded-2xl border-2 border-[var(--foreground)] bg-[var(--card)] space-y-2 transition-colors duration-150'
                        : 'w-full text-left p-3.5 rounded-2xl border border-[var(--card-border)] bg-[var(--card)] hover:border-[var(--border)] space-y-2 transition-colors duration-150'
                    }
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <div className="font-semibold text-xs text-[var(--foreground)] break-words">
                          {node.ordinal}. {node.title}
                        </div>
                        <div className="text-xs text-[var(--muted-foreground)] leading-relaxed break-words">
                          {node.objective}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`px-2 py-0.5 rounded-full font-mono text-[10px] font-semibold ${lifecycleBadgeClass(node.lifecycle)}`}
                        >
                          {humanStatusLabel(t, node.lifecycle, node.status)}
                        </span>
                        {node.lifecycle === 'completed' ? (
                          <CheckIcon className="w-4 h-4 text-[var(--success)] shrink-0" />
                        ) : (
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${statusDotClass(node.status)}`}
                            aria-hidden="true"
                          />
                        )}
                      </div>
                    </div>

                    {waitingNames.length > 0 ? (
                      <div className="px-2.5 py-1.5 rounded-xl bg-[var(--sidebar)] border border-[var(--card-border)] flex items-center gap-1.5 text-[11px] font-mono text-[var(--foreground)] break-words">
                        <ArrowRightIcon className="w-3 h-3 text-[var(--muted-foreground)] shrink-0" />
                        <span>waiting_on: {waitingNames.join(', ')}</span>
                      </div>
                    ) : (
                      <div className="px-2.5 py-1 rounded-xl bg-[var(--sidebar)] border border-[var(--card-border)] text-[11px] text-[var(--muted-foreground)]">
                        {t('dag.planTab.noUpstream')}
                      </div>
                    )}

                    <div className="flex items-center gap-1.5 flex-wrap font-mono text-[11px] pt-0.5">
                      <span className={`px-1.5 py-0.5 rounded ${lifecycleBadgeClass(node.lifecycle)}`}>
                        lifecycle: {node.lifecycle}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-[var(--secondary)] text-[var(--foreground)]">
                        status: {node.status}
                      </span>
                      <span className="text-[var(--muted-foreground)] tabular-nums">
                        r{node.revision} · ev {node.evidenceCount}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Tab 1: 1:N Conversation-to-DAG List in Right Sidebar (Active DAGs + Completed DAG History). */
export function PlanDagTab({
  dagState,
  dagHistory = [],
  selectedNodeId,
  onSelectNode,
  activeDagRunId = null,
  onOpenDagStudioForGoal,
  onOpenDagRun,
  onToggleFavoriteDagRun,
  onRenameDagRun,
  onDeleteDagRun,
}: PlanDagTabProps): ReactElement {
  const { t } = useTranslation();
  if (dagState.kind === 'missing') {
    return (
      <div
        data-testid="dag-missing-notice"
        className="p-4 space-y-2 text-xs text-[var(--muted-foreground)] overflow-y-auto codex-scroll"
      >
        <div className="p-3.5 rounded-2xl border border-[var(--card-border)] bg-[var(--card)] space-y-1.5">
          <div className="flex items-center gap-2 font-medium text-[var(--foreground)]">
            <AlertIcon className="w-4 h-4 text-[var(--muted-foreground)]" />
            <span>{t('dag.planTab.missingTitle')}</span>
          </div>
          <p className="leading-relaxed">
            {t('dag.planTab.missingReturned')} <code className="font-mono">found: false</code>{' '}
            {t('dag.planTab.missingForGoal')} <code className="font-mono">{dagState.goalId}</code>.{' '}
            {t('dag.planTab.missingHint')}
          </p>
        </div>
      </div>
    );
  }

  // If explicit dagState='found' is passed without dagHistory (e.g. unit test), render directly
  if (dagState.kind === 'found' && dagHistory.length === 0) {
    return (
      <div className="p-4 space-y-3 overflow-y-auto codex-scroll">
        <div className="flex items-start justify-between gap-2">
          <div className="text-xs text-[var(--muted-foreground)] leading-relaxed">{t('dag.planTab.helpText')}</div>
          {onDeleteDagRun !== undefined ? (
            <button
              type="button"
              data-testid="delete-current-dag-button"
              aria-label={t('dag.planTab.deleteCurrentAria')}
              title={t('dag.planTab.deleteCurrentAria')}
              onClick={() => {
                onDeleteDagRun(dagState.goalId);
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--card-border)] bg-[var(--card)] hover:bg-[var(--error-soft)] hover:text-[var(--error)] text-[11px] text-[var(--muted-foreground)] shrink-0 transition-colors duration-150"
            >
              <TrashIcon className="w-3.5 h-3.5" />
              <span>{t('dag.planTab.deleteCurrent')}</span>
            </button>
          ) : null}
        </div>
        {renderDagNodeList(
          t,
          dagState.nodes,
          dagState.edges,
          dagState.lineage,
          selectedNodeId,
          onSelectNode,
        )}
      </div>
    );
  }

  const sortByFavorite = (runs: readonly DagRunHistoryItem[]): readonly DagRunHistoryItem[] =>
    [...runs].sort((a, b) => (a.favorite === true ? 0 : 1) - (b.favorite === true ? 0 : 1));

  const activeDags = sortByFavorite(dagHistory.filter((d) => d.state === 'ACTIVE'));
  const completedDags = sortByFavorite(dagHistory.filter((d) => d.state !== 'ACTIVE'));

  const openDag = (dag: DagRunHistoryItem): void => {
    if (onOpenDagRun !== undefined) {
      onOpenDagRun(dag.dagRunId, dag.goalId);
      return;
    }
    onOpenDagStudioForGoal?.(dag.goalId);
  };

  const renderRows = (runs: readonly DagRunHistoryItem[]): ReactElement[] =>
    runs.map((dag) => (
      <RunListRow
        key={dag.dagRunId}
        testId={`dag-run-row-${dag.dagRunId}`}
        title={dag.title}
        timeLabel={formatRunTimestamp(dag.timestampMs) || dag.updatedAtLabel}
        status={
          dag.state === 'ACTIVE'
            ? 'active'
            : dag.state === 'ABORTED'
              ? 'failed'
              : 'completed'
        }
        selected={activeDagRunId === dag.dagRunId}
        favorite={dag.favorite}
        onOpen={() => {
          openDag(dag);
        }}
        onToggleFavorite={
          onToggleFavoriteDagRun !== undefined
            ? () => {
                onToggleFavoriteDagRun(dag.dagRunId);
              }
            : undefined
        }
        favoriteAriaLabel={t('dag.planTab.rowFavoriteAria', { title: dag.title })}
        onRename={
          onRenameDagRun !== undefined
            ? (newTitle) => {
                onRenameDagRun(dag.dagRunId, newTitle);
              }
            : undefined
        }
        renameAriaLabel={t('dag.planTab.rowRenameAria', { title: dag.title })}
        onDelete={
          onDeleteDagRun !== undefined
            ? () => {
                onDeleteDagRun(dag.dagRunId);
              }
            : undefined
        }
        deleteAriaLabel={t('dag.planTab.rowDeleteAria', { title: dag.title })}
      />
    ));

  return (
    <div className="p-3 space-y-4 overflow-y-auto codex-scroll" data-testid="dag-run-history-section">
      {activeDags.length > 0 ? (
        <RunListGroup heading={t('dag.planTab.groupActive')}>{renderRows(activeDags)}</RunListGroup>
      ) : null}
      {completedDags.length > 0 ? (
        <RunListGroup heading={t('dag.planTab.groupHistory')}>{renderRows(completedDags)}</RunListGroup>
      ) : null}
      {activeDags.length === 0 && completedDags.length === 0 ? (
        <div
          data-testid="dag-run-history-empty"
          className="mx-1 mt-2 space-y-1.5 rounded-2xl bg-[var(--sidebar)] px-4 py-5 text-center"
        >
          <p className="text-sm font-medium text-[var(--foreground)]">{t('dag.planTab.emptyTitle')}</p>
          <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">{t('dag.planTab.emptyBody')}</p>
        </div>
      ) : null}
    </div>
  );
}
