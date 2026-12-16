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
import { useRoundTableStageWidth } from './useRoundTableStageWidth';
import {
  buildOrganizationRoundTable,
  cleanShortSummary,
  computeTrafficByUnit,
  formatCompactEdgeBadge,
  formatReadableEdgePillLabel,
  isEdgeInFocus,
  resolveRepresentativeSeq,
  sortEdgesChronologically,
  type EdgeCurveGeometry,
  type RoundTableOrbit,
  type RoundTableSeatBox,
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
    return () => globalThis.clearTimeout(timer);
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

function resolveStrokeAndMarker(
  tone: EdgeCurveGeometry['tone'],
  selected: boolean,
  inFocus: boolean,
): { readonly stroke: string; readonly markerSuffix: string } {
  if (selected) return { stroke: 'var(--foreground)', markerSuffix: 'selected' };
  if (!inFocus) return { stroke: 'var(--muted-foreground)', markerSuffix: 'muted' };
  if (tone === 'request') return { stroke: 'var(--warning)', markerSuffix: 'request' };
  if (tone === 'accepted') return { stroke: 'var(--success)', markerSuffix: 'accepted' };
  return { stroke: 'var(--link)', markerSuffix: 'delivery' };
}

function RoundTableHeaderBar(props: {
  readonly graph: OrganizationCollaborationGraph;
  readonly collapsed: boolean;
  readonly hasLiveFlow: boolean;
  readonly replaying: boolean;
  readonly canLaunchMultiTeam: boolean;
  readonly onToggleCollapsed: () => void;
  readonly onToggleReplay: () => void;
  readonly onSelectRunId: (dagRunId: string | null) => void;
  readonly onOpenMultiTeamLaunch: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const { graph, collapsed, hasLiveFlow, replaying } = props;

  return (
    <header className="flex flex-wrap items-center justify-between gap-2 pb-2">
      <div className="flex flex-wrap items-center gap-2.5 min-w-0">
        <h3 className="text-sm font-semibold text-[var(--foreground)]">
          <button
            type="button"
            data-testid="org-collab-collapse-toggle"
            aria-expanded={!collapsed}
            aria-label={t(collapsed ? 'organization.collab.expandFlow' : 'organization.collab.collapseFlow')}
            onClick={props.onToggleCollapsed}
            className={`inline-flex items-center gap-1.5 hover:text-[var(--link)] transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
          >
            {collapsed ? (
              <ChevronRightIcon className="w-3.5 h-3.5 text-[var(--muted-foreground)]" />
            ) : (
              <ChevronDownIcon className="w-3.5 h-3.5 text-[var(--muted-foreground)]" />
            )}
            <span>{t('organization.collab.sectionTitle')}</span>
          </button>
        </h3>
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium ${
            hasLiveFlow || replaying
              ? 'bg-[var(--success-soft)] text-[var(--success)]'
              : 'bg-[var(--secondary)]/70 text-[var(--muted-foreground)]'
          }`}
        >
          <span className="relative flex w-2 h-2" aria-hidden="true">
            {hasLiveFlow || replaying ? (
              <span className="animate-ping absolute inline-flex w-full h-full rounded-full bg-[var(--success)] opacity-75" />
            ) : null}
            <span
              className={`relative inline-flex w-2 h-2 rounded-full ${
                hasLiveFlow || replaying ? 'bg-[var(--success)]' : 'bg-[var(--success)]/75'
              }`}
            />
          </span>
          <span>
            {t(hasLiveFlow ? 'organization.collab.liveSyncActive' : 'organization.collab.liveSyncReady')}
          </span>
        </span>
        {!collapsed ? (
          <div className="hidden xl:inline-flex items-center gap-3 text-xs text-[var(--muted-foreground)]">
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="w-3 h-0.5 rounded-full bg-[var(--link)]" />
              <span>{t('organization.collab.kindDelivery')}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="w-3 h-0 border-t-2 border-dashed border-[var(--warning)]" />
              <span>{t('organization.collab.kindRequest')}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="w-3 h-0.5 rounded-full bg-[var(--success)]" />
              <span>{t('organization.collab.kindAccepted')}</span>
            </span>
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {!collapsed && graph.edges.length > 0 ? (
          <button
            type="button"
            data-testid="org-collab-replay-btn"
            onClick={props.onToggleReplay}
            className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING}`}
          >
            {replaying ? (
              <StopSquareIcon className="w-3 h-3 text-[var(--warning)]" />
            ) : (
              <PlayIcon className="w-3 h-3 text-[var(--link)]" />
            )}
            <span>{t(replaying ? 'organization.collab.replayStop' : 'organization.collab.replayStart')}</span>
          </button>
        ) : null}
        <select
          data-testid="org-collab-run-filter"
          aria-label={t('organization.collab.filterAllRuns')}
          value={graph.selectedRunId ?? ''}
          onChange={(e) => props.onSelectRunId(e.target.value === '' ? null : e.target.value)}
          className={`h-7 max-w-68 px-2.5 truncate rounded-xl bg-[var(--secondary)]/65 text-xs text-[var(--foreground)] cursor-pointer ${TW_FOCUS_RING}`}
        >
          <option value="">{t('organization.collab.filterAllRuns')}</option>
          {graph.availableRuns.map((run) => (
            <option key={run.dagRunId} value={run.dagRunId}>
              {`${run.title} (${t('organization.folder.memberTurns', { count: run.turnsUsed })})`}
            </option>
          ))}
        </select>
        <button
          type="button"
          data-testid="org-collab-launch-btn"
          disabled={!props.canLaunchMultiTeam}
          onClick={props.onOpenMultiTeamLaunch}
          className={`${TW_BTN_PRIMARY} ${TW_FOCUS_RING}`}
        >
          <GitBranchIcon className="w-3.5 h-3.5" />
          <span>{t('organization.collab.launchMultiTeam')}</span>
        </button>
      </div>
    </header>
  );
}

function RoundTableSvgLayer(props: {
  readonly orbit: RoundTableOrbit;
  readonly edges: readonly CollaborationDirectedEdge[];
  readonly geometryByEdgeId: ReadonlyMap<string, EdgeCurveGeometry>;
  readonly selectedEdgeId: string | null;
  readonly focusedUnitId: string | null;
  readonly markerPrefix: string;
}): ReactElement {
  const { orbit } = props;
  return (
    <svg aria-hidden="true" className="pointer-events-none absolute inset-0 w-full h-full overflow-visible">
      <defs>
        <marker id={`${props.markerPrefix}-delivery`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M 1 1.2 L 7.2 4 L 1 6.8 Z" fill="var(--link)" /></marker>
        <marker id={`${props.markerPrefix}-request`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M 1 1.2 L 7.2 4 L 1 6.8 Z" fill="var(--warning)" /></marker>
        <marker id={`${props.markerPrefix}-accepted`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M 1 1.2 L 7.2 4 L 1 6.8 Z" fill="var(--success)" /></marker>
        <marker id={`${props.markerPrefix}-selected`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M 1 1.2 L 7.2 4 L 1 6.8 Z" fill="var(--foreground)" /></marker>
        <marker id={`${props.markerPrefix}-muted`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto"><path d="M 1 1.2 L 7.2 4 L 1 6.8 Z" fill="var(--muted-foreground)" /></marker>
      </defs>

      {orbit.rx > 0 ? (
        <g>
          <ellipse cx={orbit.cx} cy={orbit.cy} rx={orbit.tableRx} ry={orbit.tableRy} fill="var(--secondary)" fillOpacity={0.34} />
          <ellipse cx={orbit.cx} cy={orbit.cy} rx={orbit.rx} ry={orbit.ry} fill="none" stroke="var(--foreground)" strokeOpacity={0.08} strokeWidth={1.2} strokeDasharray="4 7" />
        </g>
      ) : null}

      {props.edges.map((edge) => {
        const geometry = props.geometryByEdgeId.get(edge.edgeId);
        if (geometry === undefined) return null;
        const selected = props.selectedEdgeId === edge.edgeId;
        const inFocus = isEdgeInFocus(edge, props.focusedUnitId, props.selectedEdgeId);
        const { stroke, markerSuffix } = resolveStrokeAndMarker(geometry.tone, selected, inFocus);
        const isRequest = geometry.tone === 'request';
        const totalWeight = edge.deliveryCount + edge.requestCount;
        const baseWidth = selected ? 2.6 : inFocus ? (totalWeight > 1 ? 2.1 : 1.75) : 1.2;
        const showLivePulse = inFocus && (edge.inFlight || selected || props.focusedUnitId !== null);
        return (
          <g key={edge.edgeId}>
            <path d={geometry.pathD} fill="none" stroke={stroke} strokeWidth={baseWidth} strokeDasharray={isRequest ? '5 3' : undefined} strokeLinecap="round" opacity={!inFocus ? 0.14 : isRequest && !selected ? 0.84 : 0.95} markerEnd={`url(#${props.markerPrefix}-${markerSuffix})`} />
            {showLivePulse ? <path d={geometry.pathD} fill="none" stroke={stroke} strokeWidth={selected || edge.inFlight ? 2.6 : 2.1} pathLength={100} strokeDasharray="10 90" strokeLinecap="round" opacity={0.92} className="dag-ribbon-running-flow" /> : null}
          </g>
        );
      })}
    </svg>
  );
}

function RoundTableSeatButton(props: {
  readonly node: CollaborationUnitNode;
  readonly seat: RoundTableSeatBox;
  readonly traffic: UnitTrafficCount | undefined;
  readonly isSelected: boolean;
  readonly isDimmed: boolean;
  readonly onHover: (unitId: string | null) => void;
  readonly onClick: () => void;
}): ReactElement {
  const { node, seat, traffic, isSelected, isDimmed } = props;
  const isOrch = node.kind === 'orchestrator';
  const teamId = node.teamId ?? node.unitId;
  const toneCls = isSelected
    ? 'bg-[var(--link-soft)] shadow-sm'
    : isOrch
      ? 'bg-[var(--secondary)]/85 hover:bg-[var(--secondary)] shadow-xs'
      : 'bg-[var(--background)]/95 hover:bg-[var(--secondary)]/80 shadow-xs';

  return (
    <button
      type="button"
      data-collab-unit-id={node.unitId}
      data-testid={`org-collab-node-${isOrch ? node.unitId : teamId}`}
      aria-pressed={!isOrch ? isSelected : undefined}
      title={`${node.displayName} · ${node.modelLabel}`}
      onMouseEnter={() => props.onHover(node.unitId)}
      onMouseLeave={() => props.onHover(null)}
      onClick={props.onClick}
      style={{
        left: `${seat.x.toFixed(1)}px`,
        top: `${seat.y.toFixed(1)}px`,
        width: `${String(seat.width)}px`,
        height: `${String(seat.height)}px`,
      }}
      className={`absolute z-10 flex flex-col justify-center px-3.5 py-2 rounded-2xl text-left transition-all duration-150 cursor-pointer backdrop-blur-xs ${toneCls} ${
        isDimmed ? 'opacity-35' : 'opacity-100'
      } ${TW_FOCUS_RING}`}
    >
      <div className="flex items-center gap-1.5 min-w-0">
        {isOrch ? (
          <OrganizationHierarchyIcon className="w-3.5 h-3.5 shrink-0 text-[var(--foreground)]" />
        ) : isSelected || node.status === 'working' ? (
          <FolderOpenIcon className="w-3.5 h-3.5 shrink-0 text-[var(--link)]" />
        ) : (
          <FolderClosedIcon className="w-3.5 h-3.5 shrink-0 text-[var(--muted-foreground)]" />
        )}
        <span className="flex-1 text-xs font-semibold text-[var(--foreground)] truncate">
          {node.displayName}
        </span>
        {!isOrch ? (
          <span className="shrink-0 font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
            {String(node.memberCount)}
          </span>
        ) : null}
        <span aria-hidden="true" className="relative flex w-2 h-2 shrink-0">
          {node.status === 'working' ? (
            <span className="animate-ping absolute inset-0 rounded-full bg-[var(--success)] opacity-75" />
          ) : null}
          <span className={`relative inline-flex w-2 h-2 rounded-full ${NODE_DOT_CLASS[node.status]}`} />
        </span>
      </div>
      <div className="mt-0.5 flex items-center justify-between gap-1.5 text-xs font-mono tabular-nums text-[var(--muted-foreground)]">
        <span className="truncate">{node.modelLabel}</span>
        {traffic !== undefined && (traffic.inbound > 0 || traffic.outbound > 0) ? (
          <span className="shrink-0 text-[var(--foreground)]/70">
            {`${String(traffic.inbound)}↓ ${String(traffic.outbound)}↑`}
          </span>
        ) : null}
      </div>
    </button>
  );
}

function HtmlChordStepChip(props: {
  readonly edge: CollaborationDirectedEdge;
  readonly stepOrder: number;
  readonly geometry: EdgeCurveGeometry;
  readonly selected: boolean;
  readonly inFocus: boolean;
  readonly onHoverEdge: (edgeId: string | null) => void;
  readonly onSelectEdge: (edgeId: string | null) => void;
}): ReactElement {
  const { t } = useTranslation();
  const { edge, geometry, selected, inFocus } = props;
  const fullLabel = formatReadableEdgePillLabel(t, edge);
  const compactBadge = formatCompactEdgeBadge(edge, props.stepOrder);
  const chipCls = selected
    ? 'bg-[var(--foreground)] text-[var(--background)] scale-105 z-30 shadow-sm'
    : geometry.tone === 'request'
      ? 'bg-[var(--warning-soft)] text-[var(--warning)] hover:scale-105 z-20 shadow-xs'
      : geometry.tone === 'accepted'
        ? 'bg-[var(--success-soft)] text-[var(--success)] hover:scale-105 z-20 shadow-xs'
        : 'bg-[var(--link-soft)] text-[var(--link)] hover:scale-105 z-20 shadow-xs';

  return (
    <button
      type="button"
      data-testid={`org-collab-edge-${edge.edgeId}`}
      aria-pressed={selected}
      aria-label={`${edge.fromUnitId} -> ${edge.toUnitId}: ${fullLabel}`}
      title={fullLabel}
      onMouseEnter={() => props.onHoverEdge(edge.edgeId)}
      onMouseLeave={() => props.onHoverEdge(null)}
      onClick={() => props.onSelectEdge(selected ? null : edge.edgeId)}
      style={{
        left: `${geometry.labelX.toFixed(1)}px`,
        top: `${geometry.labelY.toFixed(1)}px`,
        transform: 'translate(-50%, -50%)',
      }}
      className={`absolute inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-mono text-xs font-semibold tabular-nums whitespace-nowrap transition-all duration-150 cursor-pointer ${chipCls} ${
        inFocus ? 'opacity-100' : 'opacity-20 hover:opacity-100'
      } ${TW_FOCUS_RING}`}
    >
      {edge.inFlight ? <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" /> : null}
      <span>{compactBadge}</span>
    </button>
  );
}

function TimelineSpotlightBar(props: {
  readonly orderedEdges: readonly CollaborationDirectedEdge[];
  readonly unitNames: ReadonlyMap<string, string>;
  readonly units: readonly CollaborationUnitNode[];
  readonly activeEdgeId: string | null;
  readonly onSelectEdge: (edgeId: string | null) => void;
  readonly onOpenTeam: (teamId: string) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const { orderedEdges, activeEdgeId, unitNames } = props;
  if (orderedEdges.length === 0) return null;
  const activeEdge =
    (activeEdgeId !== null ? orderedEdges.find((e) => e.edgeId === activeEdgeId) : undefined) ??
    orderedEdges.at(-1);
  const targetUnit =
    activeEdge !== undefined ? props.units.find((u) => u.unitId === activeEdge.toUnitId) : undefined;
  const summaryText = activeEdge !== undefined ? cleanShortSummary(activeEdge.latestSummary, 84) : '';

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-2 rounded-2xl bg-[var(--secondary)]/35 text-xs">
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => props.onSelectEdge(null)}
          className={`px-2 py-0.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
            activeEdgeId === null
              ? 'bg-[var(--foreground)] text-[var(--background)]'
              : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
          } ${TW_FOCUS_RING}`}
        >
          {t('organization.collab.focusAll')}
        </button>
        {orderedEdges.map((edge, idx) => {
          const seq = resolveRepresentativeSeq(edge) ?? idx + 1;
          const isCurrent = activeEdgeId === edge.edgeId;
          return (
            <button
              key={edge.edgeId}
              type="button"
              onClick={() => props.onSelectEdge(isCurrent ? null : edge.edgeId)}
              className={`px-2 py-0.5 rounded-lg font-mono text-xs tabular-nums cursor-pointer transition-colors ${
                isCurrent
                  ? 'bg-[var(--link)] text-white font-semibold'
                  : 'bg-[var(--background)]/80 text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              } ${TW_FOCUS_RING}`}
            >
              {`#${String(seq)}`}
            </button>
          );
        })}
      </div>

      {activeEdge !== undefined ? (
        <div className="flex items-center gap-2 min-w-0 flex-1 justify-end">
          <span className="font-semibold text-[var(--foreground)] shrink-0">
            {unitNames.get(activeEdge.fromUnitId) ?? activeEdge.fromUnitId}
          </span>
          <ArrowRightIcon className="w-3 h-3 shrink-0 text-[var(--muted-foreground)]" />
          <span className="font-semibold text-[var(--foreground)] shrink-0">
            {unitNames.get(activeEdge.toUnitId) ?? activeEdge.toUnitId}
          </span>
          {summaryText.length > 0 ? (
            <span className="text-[var(--muted-foreground)] truncate max-w-md">{summaryText}</span>
          ) : null}
          {targetUnit?.teamId !== null && targetUnit?.teamId !== undefined ? (
            <button
              type="button"
              onClick={() => {
                if (targetUnit.teamId !== null) props.onOpenTeam(targetUnit.teamId);
              }}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg font-medium text-[var(--link)] hover:bg-[var(--link-soft)] shrink-0 cursor-pointer ${TW_FOCUS_RING}`}
            >
              <span>{t('organization.collab.openTeamPage')}</span>
              <ArrowRightIcon className="w-3 h-3" />
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Antigravity Swarm-inspired borderless Round-Table ("원탁의 식탁") collaboration canvas + timeline scrubber. */
export function OrganizationCollaborationMap({
  graph,
  selectedEdgeId,
  selectedTeamId,
  activeTeamId,
  canLaunchMultiTeam,
  collapsed: controlledCollapsed,
  onToggleCollapsed,
  onSelectRunId,
  onSelectEdge,
  onSelectTeamFolder,
  onOpenMultiTeamLaunch,
}: OrganizationCollaborationMapProps): ReactElement {
  const { t } = useTranslation();
  const [internalCollapsed, setInternalCollapsed] = useState(false);
  const [dismissedTeamFilter, setDismissedTeamFilter] = useState<string | null>(null);
  const [focusUnitOverride, setFocusUnitOverride] = useState<string | null>(null);
  const [hoveredUnitId, setHoveredUnitId] = useState<string | null>(null);
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);
  const markerPrefix = useId().replace(/:/g, '');
  const stageWrapRef = useRef<HTMLDivElement | null>(null);

  const collapsed = controlledCollapsed ?? internalCollapsed;
  const toggleCollapsed = onToggleCollapsed ?? (() => setInternalCollapsed((prev) => !prev));
  const stageWidth = useRoundTableStageWidth(stageWrapRef, 860);
  const orderedEdges = useMemo(() => sortEdgesChronologically(graph.edges), [graph.edges]);
  const { replaying, toggleReplay } = useFlowReplay(orderedEdges, onSelectEdge);
  const trafficByUnit = useMemo(() => computeTrafficByUnit(graph.edges), [graph.edges]);
  const { orderedUnits, stage, geometryByEdgeId } = useMemo(
    () => buildOrganizationRoundTable(graph.units, graph.edges, stageWidth),
    [graph.units, graph.edges, stageWidth],
  );
  const hasLiveFlow = useMemo(
    () => graph.edges.some((e) => e.inFlight) || graph.units.some((u) => u.status === 'working'),
    [graph.edges, graph.units],
  );
  const unitNames = useMemo(
    () => new Map(graph.units.map((u) => [u.unitId, u.displayName])),
    [graph.units],
  );

  const effectiveDrawerTeamId =
    selectedTeamId !== null && selectedTeamId !== dismissedTeamFilter ? selectedTeamId : null;
  const activeEdgeFocus = hoveredEdgeId ?? selectedEdgeId;
  const focusedUnitId = hoveredUnitId ?? focusUnitOverride ?? effectiveDrawerTeamId;
  const highlightedTeamId = activeTeamId ?? selectedTeamId;

  const isNodeDimmed = (unitId: string): boolean => {
    if (activeEdgeFocus !== null) {
      return !graph.edges.some(
        (e) => e.edgeId === activeEdgeFocus && (e.fromUnitId === unitId || e.toUnitId === unitId),
      );
    }
    if (focusedUnitId === null || focusedUnitId === unitId) return false;
    return !graph.edges.some(
      (e) =>
        (e.fromUnitId === focusedUnitId && e.toUnitId === unitId) ||
        (e.toUnitId === focusedUnitId && e.fromUnitId === unitId),
    );
  };

  const handleSelectTeam = (teamId: string, profileId?: string | null): void => {
    setDismissedTeamFilter(null);
    onSelectTeamFolder(teamId, profileId);
  };

  return (
    <section aria-label={t('organization.collab.sectionTitle')} data-testid="org-collab-map" className="space-y-3">
      <RoundTableHeaderBar
        graph={graph}
        collapsed={collapsed}
        hasLiveFlow={hasLiveFlow}
        replaying={replaying}
        canLaunchMultiTeam={canLaunchMultiTeam}
        onToggleCollapsed={toggleCollapsed}
        onToggleReplay={toggleReplay}
        onSelectRunId={(runId) => {
          setFocusUnitOverride(null);
          onSelectRunId(runId);
        }}
        onOpenMultiTeamLaunch={onOpenMultiTeamLaunch}
      />

      {!collapsed ? (
        <div className="space-y-2.5">
          <div
            ref={stageWrapRef}
            className="overflow-x-auto codex-scroll rounded-3xl bg-[var(--secondary)]/20"
          >
            <div
              data-testid="org-collab-svg-map"
              style={{
                width: `${String(stage.orbit.stageWidth)}px`,
                height: `${String(stage.orbit.stageHeight)}px`,
              }}
              className="relative mx-auto"
            >
              <RoundTableSvgLayer
                orbit={stage.orbit}
                edges={graph.edges}
                geometryByEdgeId={geometryByEdgeId}
                selectedEdgeId={activeEdgeFocus}
                focusedUnitId={focusedUnitId}
                markerPrefix={markerPrefix}
              />
              {orderedUnits.map((unit) => {
                const seat = stage.seatById.get(unit.unitId);
                if (seat === undefined) return null;
                const isOrch = unit.kind === 'orchestrator';
                const teamId = unit.teamId ?? unit.unitId;
                const isSelected = isOrch
                  ? focusUnitOverride === unit.unitId
                  : highlightedTeamId !== null && unit.teamId === highlightedTeamId;
                return (
                  <RoundTableSeatButton
                    key={unit.unitId}
                    node={unit}
                    seat={seat}
                    traffic={trafficByUnit.get(unit.unitId)}
                    isSelected={isSelected}
                    isDimmed={isNodeDimmed(unit.unitId)}
                    onHover={setHoveredUnitId}
                    onClick={() => {
                      if (isOrch) {
                        onSelectEdge(null);
                        setFocusUnitOverride((prev) => (prev === unit.unitId ? null : unit.unitId));
                      } else {
                        handleSelectTeam(teamId);
                      }
                    }}
                  />
                );
              })}
              {orderedEdges.map((edge, idx) => {
                const geometry = geometryByEdgeId.get(edge.edgeId);
                if (geometry === undefined) return null;
                return (
                  <HtmlChordStepChip
                    key={edge.edgeId}
                    edge={edge}
                    stepOrder={idx + 1}
                    geometry={geometry}
                    selected={activeEdgeFocus === edge.edgeId}
                    inFocus={isEdgeInFocus(edge, focusedUnitId, activeEdgeFocus)}
                    onHoverEdge={setHoveredEdgeId}
                    onSelectEdge={onSelectEdge}
                  />
                );
              })}
            </div>
          </div>

          <TimelineSpotlightBar
            orderedEdges={orderedEdges}
            unitNames={unitNames}
            units={graph.units}
            activeEdgeId={activeEdgeFocus}
            onSelectEdge={onSelectEdge}
            onOpenTeam={(teamId) => handleSelectTeam(teamId)}
          />
        </div>
      ) : null}

      {graph.exchanges.length === 0 ? (
        <p data-testid="org-collab-empty-caption" className="py-2 text-xs text-[var(--muted-foreground)]">
          {t('organization.collab.emptyGraph')}
        </p>
      ) : (
        <OrganizationExchangeDrawer
          exchanges={graph.exchanges}
          edges={graph.edges}
          units={graph.units}
          selectedEdgeId={selectedEdgeId}
          selectedTeamId={effectiveDrawerTeamId}
          onClearFilter={() => {
            onSelectEdge(null);
            setFocusUnitOverride(null);
            if (selectedTeamId !== null) setDismissedTeamFilter(selectedTeamId);
          }}
          onSelectTeamFolder={handleSelectTeam}
        />
      )}
    </section>
  );
}
