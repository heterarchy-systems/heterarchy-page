import { useEffect, useId, useMemo, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY, TW_FOCUS_RING } from '../../../styles/twTokens';
import {
  ArrowRightIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  FolderClosedIcon,
  FolderOpenIcon,
  GitBranchIcon,
  OrganizationHierarchyIcon,
  PlayIcon,
  StopSquareIcon,
} from '../../icons/MonolineIcons';
import { OrganizationExchangeDrawer } from './OrganizationExchangeDrawer';
import {
  assignPeerEdgeLanes,
  buildEdgeGeometryMap,
  buildFallbackBoxMap,
  buildOrderedUnits,
  computeTrafficByUnit,
  formatReadableEdgePillLabel,
  isEdgeInFocus,
  sortEdgesChronologically,
  type EdgeCurveGeometry,
  type MeasuredBox,
  type UnitSlotMeta,
  type UnitTrafficCount,
} from './organizationCollaborationGeometry';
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

const REPLAY_STEP_INTERVAL_MS = 1_350;

const NODE_DOT_CLASS: Readonly<Record<TeamFolderLiveStatus, string>> = {
  working: 'bg-[var(--success)]',
  review: 'bg-[var(--warning)]',
  completed: 'bg-[var(--success)]',
  idle: 'bg-[var(--muted-foreground)]/40',
  retired: 'bg-[var(--border)]',
};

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
    boxes.set(unitId, {
      x, y, width: rect.width, height: rect.height,
      cx: x + rect.width / 2, cy: y + rect.height / 2,
      right: x + rect.width, bottom: y + rect.height, ...slotMeta,
    });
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

function useFlowReplay(
  orderedEdges: readonly CollaborationDirectedEdge[],
  onSelectEdge: (edgeId: string | null) => void,
): { readonly replaying: boolean; readonly toggleReplay: () => void } {
  const [replayIndex, setReplayIndex] = useState<number | null>(null);
  const replaying = replayIndex !== null;

  useEffect(() => {
    if (replayIndex === null || orderedEdges.length === 0) return undefined;
    const current = orderedEdges[replayIndex];
    if (current !== undefined) onSelectEdge(current.edgeId);
    const timer = globalThis.setTimeout(() => {
      const next = replayIndex + 1;
      if (next >= orderedEdges.length) {
        setReplayIndex(null);
        onSelectEdge(null);
      } else {
        setReplayIndex(next);
      }
    }, REPLAY_STEP_INTERVAL_MS);
    return () => {
      globalThis.clearTimeout(timer);
    };
  }, [replayIndex, orderedEdges, onSelectEdge]);

  const toggleReplay = (): void => {
    if (replayIndex !== null) {
      setReplayIndex(null);
      onSelectEdge(null);
    } else if (orderedEdges.length > 0) {
      setReplayIndex(0);
    }
  };
  return { replaying, toggleReplay };
}

function CollabHeaderBar(props: {
  readonly graph: OrganizationCollaborationGraph;
  readonly collapsed: boolean;
  readonly hasLiveFlow: boolean;
  readonly replaying: boolean;
  readonly focusedUnitId: string | null;
  readonly canLaunchMultiTeam: boolean;
  readonly onToggleCollapsed: () => void;
  readonly onToggleReplay: () => void;
  readonly onSelectFocusUnit: (unitId: string | null) => void;
  readonly onSelectRunId: (dagRunId: string | null) => void;
  readonly onSelectEdge: (edgeId: string | null) => void;
  readonly onOpenMultiTeamLaunch: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const { graph, collapsed, hasLiveFlow, replaying, focusedUnitId } = props;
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
        <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium ${hasLiveFlow || replaying ? 'bg-[var(--success-soft)] text-[var(--success)]' : 'bg-[var(--secondary)] text-[var(--muted-foreground)]'}`}>
          <span className="relative flex w-2 h-2" aria-hidden="true">
            {hasLiveFlow || replaying ? <span className="animate-ping absolute inline-flex w-full h-full rounded-full bg-[var(--success)] opacity-75" /> : null}
            <span className={`relative inline-flex w-2 h-2 rounded-full ${hasLiveFlow || replaying ? 'bg-[var(--success)]' : 'bg-[var(--success)]/75'}`} />
          </span>
          <span>{t(hasLiveFlow ? 'organization.collab.liveSyncActive' : 'organization.collab.liveSyncReady')}</span>
        </span>
        {!collapsed ? (
          <div className="hidden xl:inline-flex items-center gap-3 text-xs text-[var(--muted-foreground)]">
            <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="w-3.5 h-0.5 rounded-full bg-[var(--link)]" /><span>{t('organization.collab.kindDelivery')}</span></span>
            <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="w-3.5 h-0 border-t-2 border-dashed border-[var(--warning)]" /><span>{t('organization.collab.kindRequest')}</span></span>
            <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="w-3.5 h-0.5 rounded-full bg-[var(--success)]" /><span>{t('organization.collab.kindAccepted')}</span></span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            {graph.edges.slice(0, 3).map((edge) => (
              <button key={edge.edgeId} type="button" onClick={() => { props.onToggleCollapsed(); props.onSelectEdge(edge.edgeId); }} className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--secondary)] hover:bg-[var(--secondary-hover)] text-xs text-[var(--foreground)] cursor-pointer ${TW_FOCUS_RING}`}>
                <span>{unitNames.get(edge.fromUnitId) ?? edge.fromUnitId}</span>
                <ArrowRightIcon className="w-3 h-3 text-[var(--muted-foreground)]" />
                <span>{unitNames.get(edge.toUnitId) ?? edge.toUnitId}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {!collapsed && graph.edges.length > 0 ? (
          <>
            <button type="button" data-testid="org-collab-replay-btn" onClick={props.onToggleReplay} className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING}`}>
              {replaying ? <StopSquareIcon className="w-3 h-3 text-[var(--warning)]" /> : <PlayIcon className="w-3 h-3 text-[var(--link)]" />}
              <span>{t(replaying ? 'organization.collab.replayStop' : 'organization.collab.replayStart')}</span>
            </button>
            <div className="hidden lg:flex items-center gap-1">
              <button type="button" onClick={() => props.onSelectFocusUnit(null)} className={`px-2 py-0.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${focusedUnitId === null ? 'bg-[var(--foreground)] text-[var(--background)]' : 'bg-[var(--background)] border border-[var(--card-border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'} ${TW_FOCUS_RING}`}>
                {t('organization.collab.focusAll')}
              </button>
              {graph.units.map((unit) => {
                const active = focusedUnitId === unit.unitId;
                const shortLabel = unit.kind === 'orchestrator' ? 'CEO' : unit.displayName;
                return (
                  <button key={unit.unitId} type="button" onClick={() => props.onSelectFocusUnit(active ? null : unit.unitId)} className={`px-2 py-0.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${active ? 'bg-[var(--link)] text-white' : 'bg-[var(--background)] border border-[var(--card-border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'} ${TW_FOCUS_RING}`}>
                    {shortLabel}
                  </button>
                );
              })}
            </div>
          </>
        ) : null}
        <select data-testid="org-collab-run-filter" aria-label={t('organization.collab.filterAllRuns')} value={graph.selectedRunId ?? ''} onChange={(event) => props.onSelectRunId(event.target.value === '' ? null : event.target.value)} className={`h-7 max-w-68 px-2.5 truncate rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs text-[var(--foreground)] ${TW_FOCUS_RING}`}>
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

function resolveStrokeAndMarker(tone: EdgeCurveGeometry['tone'], selected: boolean, inFocus: boolean): {
  readonly stroke: string;
  readonly markerSuffix: string;
} {
  if (selected) return { stroke: 'var(--foreground)', markerSuffix: 'selected' };
  if (!inFocus) return { stroke: 'var(--muted-foreground)', markerSuffix: 'muted' };
  if (tone === 'request') return { stroke: 'var(--warning)', markerSuffix: 'request' };
  if (tone === 'accepted') return { stroke: 'var(--success)', markerSuffix: 'accepted' };
  return { stroke: 'var(--link)', markerSuffix: 'delivery' };
}

function SvgConnectorLayer(props: {
  readonly edges: readonly CollaborationDirectedEdge[];
  readonly geometryByEdgeId: ReadonlyMap<string, EdgeCurveGeometry>;
  readonly selectedEdgeId: string | null;
  readonly focusedUnitId: string | null;
  readonly markerPrefix: string;
}): ReactElement {
  return (
    <svg aria-hidden="true" className="pointer-events-none absolute inset-0 w-full h-full overflow-visible">
      <defs>
        <marker id={`${props.markerPrefix}-delivery`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M 1 1.2 L 7.2 4 L 1 6.8 Z" fill="var(--link)" /></marker>
        <marker id={`${props.markerPrefix}-request`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M 1 1.2 L 7.2 4 L 1 6.8 Z" fill="var(--warning)" /></marker>
        <marker id={`${props.markerPrefix}-accepted`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M 1 1.2 L 7.2 4 L 1 6.8 Z" fill="var(--success)" /></marker>
        <marker id={`${props.markerPrefix}-selected`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M 1 1.2 L 7.2 4 L 1 6.8 Z" fill="var(--foreground)" /></marker>
        <marker id={`${props.markerPrefix}-muted`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto"><path d="M 1 1.2 L 7.2 4 L 1 6.8 Z" fill="var(--muted-foreground)" /></marker>
      </defs>
      {props.edges.map((edge) => {
        const geometry = props.geometryByEdgeId.get(edge.edgeId);
        if (geometry === undefined) return null;
        const selected = props.selectedEdgeId === edge.edgeId;
        const inFocus = isEdgeInFocus(edge, props.focusedUnitId, props.selectedEdgeId);
        const { stroke, markerSuffix } = resolveStrokeAndMarker(geometry.tone, selected, inFocus);
        const isRequest = geometry.tone === 'request';
        const showLivePulse = inFocus && (edge.inFlight || selected || props.focusedUnitId !== null);
        return (
          <g key={edge.edgeId}>
            <path d={geometry.pathD} fill="none" stroke={stroke} strokeWidth={selected ? 2.25 : inFocus ? 1.75 : 1.25} strokeDasharray={isRequest ? '5 3' : undefined} strokeLinecap="round" opacity={!inFocus ? 0.16 : isRequest && !selected ? 0.82 : 0.94} markerEnd={`url(#${props.markerPrefix}-${markerSuffix})`} />
            {showLivePulse ? <path d={geometry.pathD} fill="none" stroke={stroke} strokeWidth={selected || edge.inFlight ? 2.4 : 2} pathLength={100} strokeDasharray="10 90" strokeLinecap="round" opacity={0.9} className="dag-ribbon-running-flow" /> : null}
          </g>
        );
      })}
    </svg>
  );
}

function HtmlUnitCard(props: {
  readonly node: CollaborationUnitNode;
  readonly traffic: UnitTrafficCount | undefined;
  readonly isSelected: boolean;
  readonly isDimmed: boolean;
  readonly onClick: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const { node, traffic, isSelected, isDimmed } = props;
  const isOrch = node.kind === 'orchestrator';
  const teamId = node.teamId ?? node.unitId;
  const surface = isSelected
    ? 'border-[var(--link)] bg-[var(--link-soft)]/55'
    : 'border-[var(--card-border)] bg-[var(--card)] hover:border-[var(--foreground)]/35';

  return (
    <button type="button" data-collab-unit-id={node.unitId} data-testid={`org-collab-node-${isOrch ? node.unitId : teamId}`} aria-pressed={!isOrch ? isSelected : undefined} title={`${node.displayName} · ${node.modelLabel}`} onClick={props.onClick} className={`relative z-10 flex flex-col justify-center px-3.5 py-2.5 rounded-xl border text-left transition-all duration-150 cursor-pointer ${isOrch ? 'w-68 bg-[var(--sidebar)]/70' : 'w-full min-w-40'} ${surface} ${isDimmed ? 'opacity-45' : 'opacity-100'} ${TW_FOCUS_RING}`}>
      <div className="flex items-center gap-1.5 min-w-0">
        {isOrch ? <OrganizationHierarchyIcon className="w-3.5 h-3.5 shrink-0 text-[var(--foreground)]" /> : isSelected || node.status === 'working' ? <FolderOpenIcon className="w-3.5 h-3.5 shrink-0 text-[var(--link)]" /> : <FolderClosedIcon className="w-3.5 h-3.5 shrink-0 text-[var(--muted-foreground)]" />}
        <span className="flex-1 text-[13px] font-semibold text-[var(--foreground)] truncate">{node.displayName}</span>
        {!isOrch ? <span className="shrink-0 font-mono text-xs tabular-nums text-[var(--muted-foreground)]">{String(node.memberCount)}</span> : null}
        <span aria-hidden="true" className={`relative flex w-2 h-2 shrink-0`}>
          {node.status === 'working' ? <span className="animate-ping absolute inset-0 rounded-full bg-[var(--success)] opacity-75" /> : null}
          <span className={`relative inline-flex w-2 h-2 rounded-full ${NODE_DOT_CLASS[node.status]}`} />
        </span>
      </div>
      <div className="mt-1 flex items-center justify-between gap-2 text-xs font-mono tabular-nums text-[var(--muted-foreground)]">
        <span className="truncate">{node.modelLabel}</span>
        {traffic !== undefined && (traffic.inbound > 0 || traffic.outbound > 0) ? (
          <span className="shrink-0 text-[var(--foreground)]/75">
            {`${t('organization.collab.inboundShort', { count: traffic.inbound })} · ${t('organization.collab.outboundShort', { count: traffic.outbound })}`}
          </span>
        ) : null}
      </div>
    </button>
  );
}

function HtmlEdgePill(props: {
  readonly edge: CollaborationDirectedEdge;
  readonly geometry: EdgeCurveGeometry;
  readonly selected: boolean;
  readonly inFocus: boolean;
  readonly onSelectEdge: (edgeId: string | null) => void;
}): ReactElement {
  const { t } = useTranslation();
  const { edge, geometry, selected, inFocus } = props;
  const label = formatReadableEdgePillLabel(t, edge);
  const pillCls = selected
    ? 'border-[var(--foreground)] bg-[var(--foreground)] text-[var(--background)] z-30'
    : geometry.tone === 'request'
      ? 'border-[var(--warning)]/45 bg-[var(--card)] text-[var(--warning)] hover:border-[var(--warning)] z-20'
      : geometry.tone === 'accepted'
        ? 'border-[var(--success)]/55 bg-[var(--card)] text-[var(--success)] hover:border-[var(--success)] z-20'
        : 'border-[var(--link)]/45 bg-[var(--card)] text-[var(--link)] hover:border-[var(--link)] z-20';

  return (
    <button type="button" data-testid={`org-collab-edge-${edge.edgeId}`} aria-pressed={selected} aria-label={`${edge.fromUnitId} -> ${edge.toUnitId}: ${label}`} title={edge.latestSummary} onClick={() => props.onSelectEdge(selected ? null : edge.edgeId)} style={{ left: `${geometry.labelX.toFixed(1)}px`, top: `${geometry.labelY.toFixed(1)}px`, transform: 'translate(-50%, -50%)' }} className={`absolute inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-xs font-medium tabular-nums whitespace-nowrap transition-opacity duration-150 cursor-pointer ${pillCls} ${inFocus ? 'opacity-100' : 'opacity-20 hover:opacity-100'} ${TW_FOCUS_RING}`}>
      {edge.inFlight ? <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" /> : null}
      <span>{label}</span>
    </button>
  );
}

/** Option A: Planar orthogonal command T-spine, live directional flow motion, and step-by-step replay. */
export function OrganizationCollaborationMap({
  graph, selectedEdgeId, selectedTeamId, activeTeamId, canLaunchMultiTeam, collapsed: controlledCollapsed, onToggleCollapsed, onSelectRunId, onSelectEdge, onSelectTeamFolder, onOpenMultiTeamLaunch,
}: OrganizationCollaborationMapProps): ReactElement {
  const { t } = useTranslation();
  const [internalCollapsed, setInternalCollapsed] = useState(false);
  const [dismissedTeamFilter, setDismissedTeamFilter] = useState<string | null>(null);
  const [focusUnitOverride, setFocusUnitOverride] = useState<string | null>(null);
  const markerPrefix = useId().replace(/:/g, '');
  const canvasRef = useRef<HTMLDivElement | null>(null);

  const collapsed = controlledCollapsed ?? internalCollapsed;
  const toggleCollapsed = onToggleCollapsed ?? (() => setInternalCollapsed((prev) => !prev));
  const { orchestrator, teams, slotByUnitId } = useMemo(() => buildOrderedUnits(graph.units), [graph.units]);
  const orderedEdges = useMemo(() => sortEdgesChronologically(graph.edges), [graph.edges]);
  const { replaying, toggleReplay } = useFlowReplay(orderedEdges, onSelectEdge);
  const { laneByEdgeId, laneCount } = useMemo(() => assignPeerEdgeLanes(graph.edges, slotByUnitId), [graph.edges, slotByUnitId]);
  const trafficByUnit = useMemo(() => computeTrafficByUnit(graph.edges), [graph.edges]);
  const bottomPad = laneCount === 0 ? 18 : 26 + laneCount * 34;
  const layoutVersion = `${graph.units.map((u) => u.unitId).join(',')}:${String(bottomPad)}:${String(collapsed)}`;
  const measuredBoxes = useMeasuredPipelineBoxes(canvasRef, slotByUnitId, layoutVersion);
  const boxMap = measuredBoxes ?? buildFallbackBoxMap(orchestrator, teams, slotByUnitId);
  const geometryByEdgeId = useMemo(
    () => buildEdgeGeometryMap(graph.edges, boxMap, slotByUnitId, laneByEdgeId),
    [graph.edges, boxMap, slotByUnitId, laneByEdgeId],
  );
  const hasLiveFlow = useMemo(
    () => graph.edges.some((e) => e.inFlight) || graph.units.some((u) => u.status === 'working'),
    [graph.edges, graph.units],
  );
  const effectiveDrawerTeamId = selectedTeamId !== null && selectedTeamId !== dismissedTeamFilter ? selectedTeamId : null;
  const focusedUnitId = focusUnitOverride ?? effectiveDrawerTeamId;
  const highlightedTeamId = activeTeamId ?? selectedTeamId;

  const isNodeDimmed = (unitId: string): boolean => {
    if (selectedEdgeId !== null) {
      return !graph.edges.some((e) => e.edgeId === selectedEdgeId && (e.fromUnitId === unitId || e.toUnitId === unitId));
    }
    if (focusedUnitId === null || focusedUnitId === unitId) return false;
    return !graph.edges.some((e) => (e.fromUnitId === focusedUnitId && e.toUnitId === unitId) || (e.toUnitId === focusedUnitId && e.fromUnitId === unitId));
  };

  const handleSelectTeam = (teamId: string, profileId?: string | null): void => {
    setDismissedTeamFilter(null);
    onSelectTeamFolder(teamId, profileId);
  };

  return (
    <section aria-label={t('organization.collab.sectionTitle')} data-testid="org-collab-map" className="border-b border-[var(--card-border)]">
      <CollabHeaderBar
        graph={graph}
        collapsed={collapsed}
        hasLiveFlow={hasLiveFlow}
        replaying={replaying}
        focusedUnitId={focusedUnitId}
        canLaunchMultiTeam={canLaunchMultiTeam}
        onToggleCollapsed={toggleCollapsed}
        onToggleReplay={toggleReplay}
        onSelectFocusUnit={(unitId) => {
          onSelectEdge(null);
          setFocusUnitOverride(unitId);
          if (unitId === null && selectedTeamId !== null) setDismissedTeamFilter(selectedTeamId);
        }}
        onSelectRunId={(runId) => { setFocusUnitOverride(null); onSelectRunId(runId); }}
        onSelectEdge={onSelectEdge}
        onOpenMultiTeamLaunch={onOpenMultiTeamLaunch}
      />
      {!collapsed ? (
        <div className="overflow-x-auto codex-scroll px-5 bg-[var(--background)]">
          <div ref={canvasRef} data-testid="org-collab-svg-map" style={{ paddingTop: '14px', paddingBottom: `${String(bottomPad)}px` }} className="relative flex flex-col min-w-[760px]">
            <SvgConnectorLayer edges={graph.edges} geometryByEdgeId={geometryByEdgeId} selectedEdgeId={selectedEdgeId} focusedUnitId={focusedUnitId} markerPrefix={markerPrefix} />
            {orchestrator !== null ? (
              <div className="relative z-10 flex justify-center">
                <HtmlUnitCard node={orchestrator} traffic={trafficByUnit.get(orchestrator.unitId)} isSelected={focusedUnitId === orchestrator.unitId} isDimmed={isNodeDimmed(orchestrator.unitId)} onClick={() => { onSelectEdge(null); setFocusUnitOverride((prev) => (prev === orchestrator.unitId ? null : orchestrator.unitId)); if (selectedTeamId !== null) setDismissedTeamFilter(selectedTeamId); }} />
              </div>
            ) : null}
            {teams.length > 0 ? (
              <div className={`relative z-10 grid gap-5 ${orchestrator !== null ? 'mt-16' : ''}`} style={{ gridTemplateColumns: `repeat(${String(teams.length)}, minmax(168px, 1fr))` }}>
                {teams.map((node) => {
                  const teamId = node.teamId ?? node.unitId;
                  return <HtmlUnitCard key={node.unitId} node={node} traffic={trafficByUnit.get(node.unitId)} isSelected={highlightedTeamId !== null && node.teamId === highlightedTeamId} isDimmed={isNodeDimmed(node.unitId)} onClick={() => handleSelectTeam(teamId)} />;
                })}
              </div>
            ) : null}
            {graph.edges.map((edge) => {
              const geometry = geometryByEdgeId.get(edge.edgeId);
              if (geometry === undefined) return null;
              return <HtmlEdgePill key={edge.edgeId} edge={edge} geometry={geometry} selected={selectedEdgeId === edge.edgeId} inFocus={isEdgeInFocus(edge, focusedUnitId, selectedEdgeId)} onSelectEdge={onSelectEdge} />;
            })}
          </div>
        </div>
      ) : null}
      {graph.exchanges.length === 0 ? (
        <p data-testid="org-collab-empty-caption" className="px-5 py-2 border-t border-[var(--card-border)] text-xs text-[var(--muted-foreground)]">{t('organization.collab.emptyGraph')}</p>
      ) : (
        <OrganizationExchangeDrawer exchanges={graph.exchanges} edges={graph.edges} units={graph.units} selectedEdgeId={selectedEdgeId} selectedTeamId={effectiveDrawerTeamId} onClearFilter={() => { onSelectEdge(null); setFocusUnitOverride(null); if (selectedTeamId !== null) setDismissedTeamFilter(selectedTeamId); }} onSelectTeamFolder={handleSelectTeam} />
      )}
    </section>
  );
}
