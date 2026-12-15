import { useEffect, useId, useMemo, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { TW_BTN_PRIMARY, TW_FOCUS_RING } from '../../../styles/twTokens';
import {
  ArrowRightIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  FolderClosedIcon,
  FolderOpenIcon,
  GitBranchIcon,
  OrganizationHierarchyIcon,
} from '../../icons/MonolineIcons';
import { OrganizationExchangeDrawer } from './OrganizationExchangeDrawer';
import type {
  CollaborationDirectedEdge,
  CollaborationUnitNode,
  OrganizationCollaborationGraph,
  TeamFolderLiveStatus,
} from './organizationViewContracts';

export interface OrganizationCollaborationMapProps {
  readonly graph: OrganizationCollaborationGraph;
  readonly selectedEdgeId: string | null;
  readonly selectedTeamId: string | null;
  readonly activeTeamId?: string | null | undefined;
  readonly canLaunchMultiTeam: boolean;
  readonly collapsed?: boolean | undefined;
  readonly onToggleCollapsed?: (() => void) | undefined;
  readonly onSelectRunId: (dagRunId: string | null) => void;
  readonly onSelectEdge: (edgeId: string | null) => void;
  readonly onSelectTeamFolder: (teamId: string, profileId?: string | null) => void;
  readonly onOpenMultiTeamLaunch: () => void;
}

interface UnitSlotMeta {
  readonly tier: 0 | 1;
  readonly slotIndex: number;
  readonly teamCount: number;
}

interface MeasuredBox extends UnitSlotMeta {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly cx: number;
  readonly bottom: number;
}

interface EdgeCurveGeometry {
  readonly pathD: string;
  readonly labelX: number;
  readonly labelY: number;
}

const NODE_DOT_CLASS: Readonly<Record<TeamFolderLiveStatus, string>> = {
  working: 'bg-[var(--success)]',
  review: 'bg-[var(--warning)]',
  completed: 'bg-[var(--success)]',
  idle: 'bg-[var(--muted-foreground)]/40',
  retired: 'bg-[var(--border)]',
};

function buildOrderedUnits(units: readonly CollaborationUnitNode[]) {
  const orchestrator = units.find((unit) => unit.kind === 'orchestrator') ?? null;
  const teams = units.filter((unit) => unit.kind === 'team');
  const teamCount = Math.max(1, teams.length);
  const slotByUnitId = new Map<string, UnitSlotMeta>();
  if (orchestrator !== null) {
    slotByUnitId.set(orchestrator.unitId, { tier: 0, slotIndex: 0, teamCount });
  }
  teams.forEach((team, idx) => {
    slotByUnitId.set(team.unitId, { tier: 1, slotIndex: idx, teamCount });
  });
  return { orchestrator, teams, slotByUnitId };
}

function intervalsConflict(aMin: number, aMax: number, bMin: number, bMax: number): boolean {
  if (aMin === bMin && aMax === bMax) return true;
  return Math.max(aMin, bMin) < Math.min(aMax, bMax);
}

function findAvailableLane(
  lanes: Array<Array<readonly [number, number]>>,
  minSlot: number,
  maxSlot: number,
): number {
  for (let i = 0; i < lanes.length; i += 1) {
    const lane = lanes[i];
    if (lane !== undefined && !lane.some(([bMin, bMax]) => intervalsConflict(minSlot, maxSlot, bMin, bMax))) {
      lane.push([minSlot, maxSlot]);
      return i;
    }
  }
  lanes.push([[minSlot, maxSlot]]);
  return lanes.length - 1;
}

function assignPeerEdgeLanes(
  edges: readonly CollaborationDirectedEdge[],
  slotByUnitId: ReadonlyMap<string, UnitSlotMeta>,
): { readonly laneByEdgeId: ReadonlyMap<string, number>; readonly laneCount: number } {
  const peerItems = edges
    .map((edge) => ({
      edge,
      from: slotByUnitId.get(edge.fromUnitId),
      to: slotByUnitId.get(edge.toUnitId),
    }))
    .filter((item) => item.from?.tier === 1 && item.to?.tier === 1)
    .sort((a, b) => {
      const spanA = Math.abs((a.to?.slotIndex ?? 0) - (a.from?.slotIndex ?? 0));
      const spanB = Math.abs((b.to?.slotIndex ?? 0) - (b.from?.slotIndex ?? 0));
      return spanA - spanB || (a.from?.slotIndex ?? 0) - (b.from?.slotIndex ?? 0);
    });
  const lanes: Array<Array<readonly [number, number]>> = [];
  const laneByEdgeId = new Map<string, number>();
  for (const item of peerItems) {
    const a = item.from?.slotIndex ?? 0;
    const b = item.to?.slotIndex ?? 0;
    laneByEdgeId.set(item.edge.edgeId, findAvailableLane(lanes, Math.min(a, b), Math.max(a, b)));
  }
  return { laneByEdgeId, laneCount: lanes.length };
}

function buildFallbackBoxMap(
  orchestrator: CollaborationUnitNode | null,
  teams: readonly CollaborationUnitNode[],
  slotByUnitId: ReadonlyMap<string, UnitSlotMeta>,
): ReadonlyMap<string, MeasuredBox> {
  const map = new Map<string, MeasuredBox>();
  if (orchestrator !== null) {
    const meta = slotByUnitId.get(orchestrator.unitId) ?? { tier: 0, slotIndex: 0, teamCount: 1 };
    map.set(orchestrator.unitId, { x: 320, y: 14, width: 232, height: 52, cx: 436, bottom: 66, ...meta });
  }
  const teamY = orchestrator !== null ? 122 : 14;
  teams.forEach((team, idx) => {
    const meta = slotByUnitId.get(team.unitId) ?? { tier: 1, slotIndex: idx, teamCount: Math.max(1, teams.length) };
    const x = 20 + idx * 212;
    map.set(team.unitId, { x, y: teamY, width: 192, height: 52, cx: x + 96, bottom: teamY + 52, ...meta });
  });
  return map;
}

function cubicPoint(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const u = 1 - t;
  return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
}

function computeVerticalTierGeometry(
  fromBox: MeasuredBox,
  toBox: MeasuredBox,
  hasReverse: boolean,
): EdgeCurveGeometry {
  if (fromBox.tier < toBox.tier) {
    const fan = (toBox.slotIndex - (toBox.teamCount - 1) / 2) * 16;
    const x0 = fromBox.cx + fan - (hasReverse ? 8 : 0);
    const y0 = fromBox.bottom + 1;
    const x2 = toBox.cx - (hasReverse ? 16 : 0);
    const y2 = toBox.y - 4;
    const midY = y0 + (y2 - y0) * 0.48;
    const t = 0.74;
    return {
      pathD: `M ${x0.toFixed(1)} ${y0.toFixed(1)} C ${x0.toFixed(1)} ${midY.toFixed(1)}, ${x2.toFixed(1)} ${midY.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`,
      labelX: cubicPoint(x0, x0, x2, x2, t),
      labelY: cubicPoint(y0, midY, midY, y2, t),
    };
  }
  const fan = (fromBox.slotIndex - (fromBox.teamCount - 1) / 2) * 16;
  const x0 = fromBox.cx + (hasReverse ? 18 : 0);
  const y0 = fromBox.y - 1;
  const x2 = toBox.cx + fan + (hasReverse ? 12 : 0);
  const y2 = toBox.bottom + 4;
  const midY = y2 + (y0 - y2) * 0.46;
  const t = 0.42;
  return {
    pathD: `M ${x0.toFixed(1)} ${y0.toFixed(1)} C ${x0.toFixed(1)} ${midY.toFixed(1)}, ${x2.toFixed(1)} ${midY.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`,
    labelX: cubicPoint(x0, x0, x2, x2, t),
    labelY: cubicPoint(y0, midY, midY, y2, t),
  };
}

function computePeerBusGeometry(fromBox: MeasuredBox, toBox: MeasuredBox, lane: number): EdgeCurveGeometry {
  const dir = toBox.cx >= fromBox.cx ? 1 : -1;
  const portShift = 10 + lane * 10;
  const x0 = fromBox.cx + dir * portShift;
  const x2 = toBox.cx - dir * portShift;
  const y0 = fromBox.bottom + 1;
  const y2 = toBox.bottom + 4;
  const laneY = Math.max(fromBox.bottom, toBox.bottom) + 22 + lane * 26;
  const r = Math.min(10, Math.abs(x2 - x0) / 4, Math.max(4, laneY - y2 - 2));
  return {
    pathD: `M ${x0.toFixed(1)} ${y0.toFixed(1)} L ${x0.toFixed(1)} ${(laneY - r).toFixed(1)} Q ${x0.toFixed(1)} ${laneY.toFixed(1)} ${(x0 + dir * r).toFixed(1)} ${laneY.toFixed(1)} L ${(x2 - dir * r).toFixed(1)} ${laneY.toFixed(1)} Q ${x2.toFixed(1)} ${laneY.toFixed(1)} ${x2.toFixed(1)} ${(laneY - r).toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`,
    labelX: (x0 + x2) / 2,
    labelY: laneY,
  };
}

function decollidePillPosition(
  placed: readonly EdgeCurveGeometry[],
  raw: EdgeCurveGeometry,
): EdgeCurveGeometry {
  const { labelX } = raw;
  let { labelY } = raw;
  for (const prev of placed) {
    if (Math.abs(prev.labelX - labelX) < 76 && Math.abs(prev.labelY - labelY) < 20) {
      labelY += labelY >= prev.labelY ? 18 : -18;
    }
  }
  return { pathD: raw.pathD, labelX, labelY };
}

function buildEdgeGeometryMap(
  edges: readonly CollaborationDirectedEdge[],
  boxMap: ReadonlyMap<string, MeasuredBox>,
  laneByEdgeId: ReadonlyMap<string, number>,
): ReadonlyMap<string, EdgeCurveGeometry> {
  const edgeIds = new Set(edges.map((e) => e.edgeId));
  const placed: EdgeCurveGeometry[] = [];
  const byId = new Map<string, EdgeCurveGeometry>();
  for (const edge of edges) {
    const fromBox = boxMap.get(edge.fromUnitId);
    const toBox = boxMap.get(edge.toUnitId);
    if (fromBox === undefined || toBox === undefined) continue;
    const raw =
      fromBox.tier !== toBox.tier
        ? computeVerticalTierGeometry(fromBox, toBox, edgeIds.has(`${edge.toUnitId}->${edge.fromUnitId}`))
        : computePeerBusGeometry(fromBox, toBox, laneByEdgeId.get(edge.edgeId) ?? 0);
    const clean = decollidePillPosition(placed, raw);
    placed.push(clean);
    byId.set(edge.edgeId, clean);
  }
  return byId;
}

function formatEdgeSummaryLabel(t: TFunction, edge: CollaborationDirectedEdge): string {
  if (edge.deliveryCount > 0 && edge.requestCount > 0) {
    return t('organization.collab.edgeSummaryBoth', { deliveries: edge.deliveryCount, requests: edge.requestCount });
  }
  if (edge.deliveryCount > 0) return t('organization.collab.edgeSummaryDelivery', { count: edge.deliveryCount });
  return t('organization.collab.edgeSummaryRequest', { count: edge.requestCount });
}

function measureUnitBoxes(
  canvas: HTMLDivElement | null,
  slotByUnitId: ReadonlyMap<string, UnitSlotMeta>,
): { readonly signature: string; readonly boxes: ReadonlyMap<string, MeasuredBox> } | null {
  if (canvas === null) return null;
  const canvasRect = canvas.getBoundingClientRect();
  if (canvasRect.width <= 0 || canvasRect.height <= 0) return null;
  const boxes = new Map<string, MeasuredBox>();
  const parts: string[] = [];
  for (const el of canvas.querySelectorAll<HTMLElement>('[data-collab-unit-id]')) {
    const unitId = el.dataset.collabUnitId;
    const slotMeta = unitId !== undefined ? slotByUnitId.get(unitId) : undefined;
    const rect = el.getBoundingClientRect();
    if (unitId === undefined || rect.width <= 0 || slotMeta === undefined) continue;
    const x = rect.left - canvasRect.left;
    const y = rect.top - canvasRect.top;
    boxes.set(unitId, { x, y, width: rect.width, height: rect.height, cx: x + rect.width / 2, bottom: y + rect.height, ...slotMeta });
    parts.push(`${unitId}:${Math.round(x)},${Math.round(y)},${Math.round(rect.width)}`);
  }
  return boxes.size > 0 ? { signature: parts.join('|'), boxes } : null;
}

function useMeasuredPipelineBoxes(
  canvasRef: React.RefObject<HTMLDivElement | null>,
  slotByUnitId: ReadonlyMap<string, UnitSlotMeta>,
  layoutVersion: string,
): ReadonlyMap<string, MeasuredBox> | null {
  const [measured, setMeasured] = useState<ReadonlyMap<string, MeasuredBox> | null>(null);
  const lastSigRef = useRef('');

  useEffect(() => {
    const sync = (): void => {
      const next = measureUnitBoxes(canvasRef.current, slotByUnitId);
      if (next === null || next.signature === lastSigRef.current) return;
      lastSigRef.current = next.signature;
      setMeasured(next.boxes);
    };
    const rafId = window.requestAnimationFrame(sync);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(sync) : null;
    if (observer !== null && canvasRef.current !== null) observer.observe(canvasRef.current);
    return () => {
      window.cancelAnimationFrame(rafId);
      observer?.disconnect();
    };
  }, [canvasRef, slotByUnitId, layoutVersion]);

  return measured;
}

function CollabHeaderBar(props: {
  readonly graph: OrganizationCollaborationGraph;
  readonly collapsed: boolean;
  readonly canLaunchMultiTeam: boolean;
  readonly onToggleCollapsed: () => void;
  readonly onSelectRunId: (dagRunId: string | null) => void;
  readonly onSelectEdge: (edgeId: string | null) => void;
  readonly onOpenMultiTeamLaunch: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const { graph, collapsed } = props;
  const unitNames = new Map(graph.units.map((u) => [u.unitId, u.displayName]));

  return (
    <header className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 border-b border-[var(--card-border)] bg-[var(--sidebar)]/40">
      <div className="flex flex-wrap items-center gap-2.5 min-w-0">
        <h3 className="text-xs font-semibold text-[var(--foreground)]">
          <button type="button" data-testid="org-collab-collapse-toggle" aria-expanded={!collapsed} aria-label={t(collapsed ? 'organization.collab.expandFlow' : 'organization.collab.collapseFlow')} onClick={props.onToggleCollapsed} className={`inline-flex items-center gap-1.5 hover:text-[var(--link)] transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}>
            {collapsed ? <ChevronRightIcon className="w-3.5 h-3.5 text-[var(--muted-foreground)]" /> : <ChevronDownIcon className="w-3.5 h-3.5 text-[var(--muted-foreground)]" />}
            <span>{t('organization.collab.sectionTitle')}</span>
          </button>
        </h3>
        {!collapsed ? (
          <div className="hidden xl:inline-flex items-center gap-3 text-[11px] text-[var(--muted-foreground)]">
            <span className="inline-flex items-center gap-1"><span aria-hidden="true" className="w-3 h-0.5 rounded-full bg-[var(--link)]" /><span>{t('organization.collab.kindDelivery')}</span></span>
            <span className="inline-flex items-center gap-1"><span aria-hidden="true" className="w-3 h-0.5 border-t border-dashed border-[var(--warning)]" /><span>{t('organization.collab.kindRequest')}</span></span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            {graph.edges.slice(0, 3).map((edge) => (
              <button key={edge.edgeId} type="button" onClick={() => { props.onToggleCollapsed(); props.onSelectEdge(edge.edgeId); }} className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--secondary)] hover:bg-[var(--secondary-hover)] text-[11px] text-[var(--foreground)] cursor-pointer ${TW_FOCUS_RING}`}>
                <span>{unitNames.get(edge.fromUnitId) ?? edge.fromUnitId}</span>
                <ArrowRightIcon className="w-3 h-3 text-[var(--muted-foreground)]" />
                <span>{unitNames.get(edge.toUnitId) ?? edge.toUnitId}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <select data-testid="org-collab-run-filter" aria-label={t('organization.collab.filterAllRuns')} value={graph.selectedRunId ?? ''} onChange={(event) => props.onSelectRunId(event.target.value === '' ? null : event.target.value)} className={`h-7 max-w-72 px-2.5 truncate rounded-lg border border-[var(--border)] bg-[var(--background)] text-[11px] text-[var(--foreground)] ${TW_FOCUS_RING}`}>
          <option value="">{t('organization.collab.filterAllRuns')}</option>
          {graph.availableRuns.map((run) => (
            <option key={run.dagRunId} value={run.dagRunId}>{`${run.title} (${t('organization.folder.memberTurns', { count: run.turnsUsed })})`}</option>
          ))}
        </select>
        <button type="button" data-testid="org-collab-launch-btn" disabled={!props.canLaunchMultiTeam} onClick={props.onOpenMultiTeamLaunch} className={`${TW_BTN_PRIMARY} ${TW_FOCUS_RING}`}>
          <GitBranchIcon className="w-3.5 h-3.5" />
          <span>{t('organization.collab.launchMultiTeam')}</span>
        </button>
      </div>
    </header>
  );
}

function SvgConnectorLayer(props: {
  readonly edges: readonly CollaborationDirectedEdge[];
  readonly geometryByEdgeId: ReadonlyMap<string, EdgeCurveGeometry>;
  readonly selectedEdgeId: string | null;
  readonly markerPrefix: string;
}): ReactElement {
  return (
    <svg aria-hidden="true" className="pointer-events-none absolute inset-0 w-full h-full overflow-visible">
      <defs>
        <marker id={`${props.markerPrefix}-delivery`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M 1 1.2 L 7.2 4 L 1 6.8 Z" fill="var(--link)" /></marker>
        <marker id={`${props.markerPrefix}-request`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M 1 1.2 L 7.2 4 L 1 6.8 Z" fill="var(--warning)" /></marker>
        <marker id={`${props.markerPrefix}-selected`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M 1 1.2 L 7.2 4 L 1 6.8 Z" fill="var(--foreground)" /></marker>
      </defs>
      {props.edges.map((edge) => {
        const geometry = props.geometryByEdgeId.get(edge.edgeId);
        if (geometry === undefined) return null;
        const selected = props.selectedEdgeId === edge.edgeId;
        const isRequest = edge.dominantKind === 'request';
        const stroke = selected ? 'var(--foreground)' : isRequest ? 'var(--warning)' : 'var(--link)';
        const markerSuffix = selected ? 'selected' : isRequest ? 'request' : 'delivery';
        return (
          <g key={edge.edgeId}>
            <path d={geometry.pathD} fill="none" stroke={stroke} strokeWidth={selected ? 2 : 1.5} strokeDasharray={isRequest ? '4 3' : undefined} strokeLinecap="round" opacity={isRequest && !selected ? 0.72 : 0.95} markerEnd={`url(#${props.markerPrefix}-${markerSuffix})`} />
            {edge.inFlight ? <path d={geometry.pathD} fill="none" stroke={stroke} strokeWidth={2} pathLength={100} strokeDasharray="12 88" strokeLinecap="round" opacity={0.8} className="dag-ribbon-running-flow" /> : null}
          </g>
        );
      })}
    </svg>
  );
}

function HtmlUnitCard(props: {
  readonly node: CollaborationUnitNode;
  readonly isSelected: boolean;
  readonly onClick: () => void;
}): ReactElement {
  const { node, isSelected } = props;
  const isOrch = node.kind === 'orchestrator';
  const teamId = node.teamId ?? node.unitId;
  const surface = isSelected
    ? 'border-[var(--link)] bg-[var(--link-soft)]/55'
    : 'border-[var(--card-border)] bg-[var(--card)] hover:border-[var(--foreground)]/35';

  return (
    <button type="button" data-collab-unit-id={node.unitId} data-testid={`org-collab-node-${isOrch ? node.unitId : teamId}`} aria-pressed={!isOrch ? isSelected : undefined} title={`${node.displayName} · ${node.modelLabel}`} onClick={props.onClick} className={`relative z-10 flex flex-col justify-center px-3.5 py-2 rounded-xl border text-left transition-colors duration-150 cursor-pointer ${isOrch ? 'w-60 bg-[var(--sidebar)]/70' : 'w-full min-w-36'} ${surface} ${TW_FOCUS_RING}`}>
      <div className="flex items-center gap-1.5 min-w-0">
        {isOrch ? <OrganizationHierarchyIcon className="w-3.5 h-3.5 shrink-0 text-[var(--foreground)]" /> : isSelected || node.status === 'working' ? <FolderOpenIcon className="w-3.5 h-3.5 shrink-0 text-[var(--link)]" /> : <FolderClosedIcon className="w-3.5 h-3.5 shrink-0 text-[var(--muted-foreground)]" />}
        <span className="flex-1 text-xs font-semibold text-[var(--foreground)] truncate">{node.displayName}</span>
        {!isOrch ? <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">{String(node.memberCount)}</span> : null}
        <span aria-hidden="true" className={`w-1.5 h-1.5 shrink-0 rounded-full ${NODE_DOT_CLASS[node.status]}`} />
      </div>
      <div className="mt-0.5 font-mono text-[11px] text-[var(--muted-foreground)] truncate">{node.modelLabel}</div>
    </button>
  );
}

function HtmlEdgePill(props: {
  readonly edge: CollaborationDirectedEdge;
  readonly geometry: EdgeCurveGeometry;
  readonly selected: boolean;
  readonly onSelectEdge: (edgeId: string | null) => void;
}): ReactElement {
  const { t } = useTranslation();
  const { edge, geometry, selected } = props;
  const label = formatEdgeSummaryLabel(t, edge);
  const isRequest = edge.dominantKind === 'request';
  const pillCls = selected
    ? 'border-[var(--foreground)] bg-[var(--foreground)] text-[var(--background)]'
    : isRequest
      ? 'border-[var(--warning)]/40 bg-[var(--card)] text-[var(--warning)] hover:border-[var(--warning)]'
      : 'border-[var(--link)]/40 bg-[var(--card)] text-[var(--link)] hover:border-[var(--link)]';

  return (
    <button type="button" data-testid={`org-collab-edge-${edge.edgeId}`} aria-pressed={selected} aria-label={`${edge.fromUnitId} -> ${edge.toUnitId}: ${label}`} title={edge.latestSummary} onClick={() => props.onSelectEdge(selected ? null : edge.edgeId)} style={{ left: `${geometry.labelX.toFixed(1)}px`, top: `${geometry.labelY.toFixed(1)}px`, transform: 'translate(-50%, -50%)' }} className={`absolute z-20 inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold tabular-nums whitespace-nowrap transition-colors duration-150 cursor-pointer ${pillCls} ${TW_FOCUS_RING}`}>
      {edge.inFlight ? <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-current" /> : null}
      <span>{label}</span>
    </button>
  );
}

/** 2-Tier hierarchical command & team collaboration topology with rounded orthogonal peer bus lanes. */
export function OrganizationCollaborationMap({
  graph, selectedEdgeId, selectedTeamId, activeTeamId, canLaunchMultiTeam, collapsed: controlledCollapsed, onToggleCollapsed, onSelectRunId, onSelectEdge, onSelectTeamFolder, onOpenMultiTeamLaunch,
}: OrganizationCollaborationMapProps): ReactElement {
  const { t } = useTranslation();
  const [internalCollapsed, setInternalCollapsed] = useState(false);
  const [dismissedTeamFilter, setDismissedTeamFilter] = useState<string | null>(null);
  const markerPrefix = useId().replace(/:/g, '');
  const canvasRef = useRef<HTMLDivElement | null>(null);

  const collapsed = controlledCollapsed ?? internalCollapsed;
  const toggleCollapsed = onToggleCollapsed ?? (() => setInternalCollapsed((prev) => !prev));
  const { orchestrator, teams, slotByUnitId } = useMemo(() => buildOrderedUnits(graph.units), [graph.units]);
  const { laneByEdgeId, laneCount } = useMemo(() => assignPeerEdgeLanes(graph.edges, slotByUnitId), [graph.edges, slotByUnitId]);
  const bottomPad = laneCount === 0 ? 14 : 20 + laneCount * 26;
  const layoutVersion = `${graph.units.map((u) => u.unitId).join(',')}:${String(bottomPad)}:${String(collapsed)}`;
  const measuredBoxes = useMeasuredPipelineBoxes(canvasRef, slotByUnitId, layoutVersion);
  const boxMap = measuredBoxes ?? buildFallbackBoxMap(orchestrator, teams, slotByUnitId);
  const geometryByEdgeId = useMemo(() => buildEdgeGeometryMap(graph.edges, boxMap, laneByEdgeId), [graph.edges, boxMap, laneByEdgeId]);
  const effectiveDrawerTeamId = selectedTeamId !== null && selectedTeamId !== dismissedTeamFilter ? selectedTeamId : null;
  const highlightedTeamId = activeTeamId ?? selectedTeamId;
  const handleSelectTeam = (teamId: string, profileId?: string | null): void => {
    setDismissedTeamFilter(null);
    onSelectTeamFolder(teamId, profileId);
  };

  return (
    <section aria-label={t('organization.collab.sectionTitle')} data-testid="org-collab-map" className="border-b border-[var(--card-border)]">
      <CollabHeaderBar graph={graph} collapsed={collapsed} canLaunchMultiTeam={canLaunchMultiTeam} onToggleCollapsed={toggleCollapsed} onSelectRunId={onSelectRunId} onSelectEdge={onSelectEdge} onOpenMultiTeamLaunch={onOpenMultiTeamLaunch} />
      {!collapsed ? (
        <div className="overflow-x-auto codex-scroll px-5 bg-[var(--background)]">
          <div ref={canvasRef} data-testid="org-collab-svg-map" style={{ paddingTop: '14px', paddingBottom: `${String(bottomPad)}px` }} className="relative flex flex-col min-w-[680px]">
            <SvgConnectorLayer edges={graph.edges} geometryByEdgeId={geometryByEdgeId} selectedEdgeId={selectedEdgeId} markerPrefix={markerPrefix} />
            {orchestrator !== null ? (
              <div className="relative z-10 flex justify-center">
                <HtmlUnitCard node={orchestrator} isSelected={false} onClick={() => { onSelectEdge(null); if (selectedTeamId !== null) setDismissedTeamFilter(selectedTeamId); }} />
              </div>
            ) : null}
            {teams.length > 0 ? (
              <div className={`relative z-10 grid gap-5 ${orchestrator !== null ? 'mt-14' : ''}`} style={{ gridTemplateColumns: `repeat(${String(teams.length)}, minmax(152px, 1fr))` }}>
                {teams.map((node) => {
                  const teamId = node.teamId ?? node.unitId;
                  return <HtmlUnitCard key={node.unitId} node={node} isSelected={highlightedTeamId !== null && node.teamId === highlightedTeamId} onClick={() => handleSelectTeam(teamId)} />;
                })}
              </div>
            ) : null}
            {graph.edges.map((edge) => {
              const geometry = geometryByEdgeId.get(edge.edgeId);
              if (geometry === undefined) return null;
              return <HtmlEdgePill key={edge.edgeId} edge={edge} geometry={geometry} selected={selectedEdgeId === edge.edgeId} onSelectEdge={onSelectEdge} />;
            })}
          </div>
        </div>
      ) : null}
      {graph.exchanges.length === 0 ? (
        <p data-testid="org-collab-empty-caption" className="px-5 py-2 border-t border-[var(--card-border)] text-[11px] text-[var(--muted-foreground)]">{t('organization.collab.emptyGraph')}</p>
      ) : (
        <OrganizationExchangeDrawer exchanges={graph.exchanges} edges={graph.edges} units={graph.units} selectedEdgeId={selectedEdgeId} selectedTeamId={effectiveDrawerTeamId} onClearFilter={() => { onSelectEdge(null); if (selectedTeamId !== null) setDismissedTeamFilter(selectedTeamId); }} onSelectTeamFolder={handleSelectTeam} />
      )}
    </section>
  );
}
