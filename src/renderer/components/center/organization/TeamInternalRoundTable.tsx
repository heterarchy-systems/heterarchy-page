import { useId, useMemo, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_FOCUS_RING } from '../../../styles/twTokens';
import {
  AlertIcon,
  ArrowRightIcon,
  CheckIcon,
} from '../../icons/MonolineIcons';
import { useRoundTableStageWidth } from './useRoundTableStageWidth';
import {
  buildRoundTableChordGeometryMap,
  cleanShortSummary,
  computeRoundTableStage,
  type EdgeCurveGeometry,
  type GenericChordEdgeInput,
  type RoundTableOrbit,
  type RoundTableSeatBox,
  type RoundTableSeatSpec,
} from './organizationCollaborationGeometry';
import type {
  TeamFolderActivityProjection,
  TeamInternalFlowEdge,
  TeamInternalFlowGraph,
  TeamInternalFlowNode,
  TeamMemberLiveActivity,
  TeamMemberLiveActivityStatus,
} from './organizationViewContracts';

export interface TeamInternalRoundTableProps {
  readonly activity: TeamFolderActivityProjection;
  readonly selectedMemberKey: string | null;
  readonly onSelectMember: (member: TeamMemberLiveActivity) => void;
  readonly onJumpToRecipient?:
    | ((toTeamId: string | null, toProfileId: string | null) => void)
    | undefined;
}

function MemberStatusGlyph({
  status,
}: {
  readonly status: TeamMemberLiveActivityStatus;
}): ReactElement {
  if (status === 'working') {
    return (
      <span className="relative flex w-2 h-2 shrink-0" aria-hidden="true">
        <span className="animate-ping absolute inline-flex w-full h-full rounded-full bg-[var(--success)] opacity-75" />
        <span className="relative inline-flex w-2 h-2 rounded-full bg-[var(--success)]" />
      </span>
    );
  }
  if (status === 'queued') {
    return <span className="w-2 h-2 rounded-full bg-[var(--warning)] shrink-0" aria-hidden="true" />;
  }
  if (status === 'completed') {
    return <CheckIcon className="w-3 h-3 text-[var(--success)] shrink-0" />;
  }
  if (status === 'failed') {
    return <AlertIcon className="w-3 h-3 text-[var(--error)] shrink-0" />;
  }
  return (
    <span className="w-2 h-2 rounded-full bg-[var(--muted-foreground)]/45 shrink-0" aria-hidden="true" />
  );
}

function buildFallbackFlowGraph(activity: TeamFolderActivityProjection): TeamInternalFlowGraph {
  const nodes: TeamInternalFlowNode[] = activity.members.map((m) => ({
    nodeId: `member:${m.participationId}`,
    kind: 'member',
    participationId: m.participationId,
    profileId: m.profileId,
    externalTeamId: null,
    displayName: m.displayName,
    roleLabel: m.role,
    modelLabel:
      m.modelBadge.modelId === null
        ? m.modelBadge.engineLabel
        : (m.modelBadge.shortDisplayLabel ?? m.modelBadge.shortModelLabel),
    status: m.status,
    turnsUsed: m.turnsUsed,
    isLeader: m.isLeader,
  }));
  return { nodes, edges: [] };
}

function isInternalEdgeFocused(
  edge: TeamInternalFlowEdge,
  activeEdgeId: string | null,
  focusedNodeId: string | null,
): boolean {
  if (activeEdgeId !== null) return activeEdgeId === edge.edgeId;
  if (focusedNodeId === null) return true;
  return edge.fromNodeId === focusedNodeId || edge.toNodeId === focusedNodeId;
}

function resolveInternalEdgeVisual(
  edge: TeamInternalFlowEdge,
  selected: boolean,
  inFocus: boolean,
): { readonly stroke: string; readonly suffix: string; readonly dashed: boolean } {
  const dashed = edge.kind === 'request';
  if (selected) return { stroke: 'var(--foreground)', suffix: 'selected', dashed };
  if (!inFocus) return { stroke: 'var(--muted-foreground)', suffix: 'muted', dashed };
  if (edge.kind === 'request') return { stroke: 'var(--warning)', suffix: 'request', dashed: true };
  if (edge.kind === 'verdict') return { stroke: 'var(--success)', suffix: 'verdict', dashed: false };
  return { stroke: 'var(--link)', suffix: 'delivery', dashed: false };
}

function TeamRoundTableSvg(props: {
  readonly orbit: RoundTableOrbit;
  readonly edges: readonly TeamInternalFlowEdge[];
  readonly geometryByEdgeId: ReadonlyMap<string, EdgeCurveGeometry>;
  readonly activeEdgeId: string | null;
  readonly focusedNodeId: string | null;
  readonly markerPrefix: string;
}): ReactElement {
  const { orbit } = props;
  return (
    <svg aria-hidden="true" className="pointer-events-none absolute inset-0 w-full h-full overflow-visible">
      <defs>
        <marker id={`${props.markerPrefix}-delivery`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M 1 1.2 L 7.2 4 L 1 6.8 Z" fill="var(--link)" /></marker>
        <marker id={`${props.markerPrefix}-request`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M 1 1.2 L 7.2 4 L 1 6.8 Z" fill="var(--warning)" /></marker>
        <marker id={`${props.markerPrefix}-verdict`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M 1 1.2 L 7.2 4 L 1 6.8 Z" fill="var(--success)" /></marker>
        <marker id={`${props.markerPrefix}-selected`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M 1 1.2 L 7.2 4 L 1 6.8 Z" fill="var(--foreground)" /></marker>
        <marker id={`${props.markerPrefix}-muted`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto"><path d="M 1 1.2 L 7.2 4 L 1 6.8 Z" fill="var(--muted-foreground)" /></marker>
      </defs>

      {orbit.rx > 0 ? (
        <g>
          <ellipse cx={orbit.cx} cy={orbit.cy} rx={orbit.tableRx} ry={orbit.tableRy} fill="var(--secondary)" fillOpacity={0.32} />
          <ellipse cx={orbit.cx} cy={orbit.cy} rx={orbit.rx} ry={orbit.ry} fill="none" stroke="var(--foreground)" strokeOpacity={0.08} strokeWidth={1.1} strokeDasharray="4 7" />
        </g>
      ) : null}

      {props.edges.map((edge) => {
        const geo = props.geometryByEdgeId.get(edge.edgeId);
        if (geo === undefined) return null;
        const selected = props.activeEdgeId === edge.edgeId;
        const inFocus = isInternalEdgeFocused(edge, props.activeEdgeId, props.focusedNodeId);
        const { stroke, suffix, dashed } = resolveInternalEdgeVisual(edge, selected, inFocus);
        const showPulse = inFocus && (edge.inFlight || selected || props.focusedNodeId !== null);
        return (
          <g key={edge.edgeId}>
            <path d={geo.pathD} fill="none" stroke={stroke} strokeWidth={selected ? 2.5 : inFocus ? 1.85 : 1.15} strokeDasharray={dashed ? '5 3' : undefined} strokeLinecap="round" opacity={!inFocus ? 0.16 : 0.94} markerEnd={`url(#${props.markerPrefix}-${suffix})`} />
            {showPulse ? <path d={geo.pathD} fill="none" stroke={stroke} strokeWidth={2.3} pathLength={100} strokeDasharray="10 90" strokeLinecap="round" opacity={0.9} className="dag-ribbon-running-flow" /> : null}
          </g>
        );
      })}
    </svg>
  );
}

function TeamRoundTableSeat(props: {
  readonly node: TeamInternalFlowNode;
  readonly seat: RoundTableSeatBox;
  readonly isSelected: boolean;
  readonly isDimmed: boolean;
  readonly onHover: (nodeId: string | null) => void;
  readonly onClick: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const { node, seat, isSelected, isDimmed } = props;
  const surfaceCls = isSelected
    ? 'bg-[var(--link-soft)] shadow-sm'
    : 'bg-[var(--background)]/95 hover:bg-[var(--secondary)]/80 shadow-xs';
  const badgeTone = isSelected
    ? 'bg-[var(--background)]/85 text-[var(--link)]'
    : 'bg-[var(--link-soft)] text-[var(--link)]';

  return (
    <button
      type="button"
      data-testid={`org-folder-member-tab-${node.participationId ?? node.nodeId}`}
      aria-pressed={isSelected}
      title={`${node.displayName}${node.modelLabel.length > 0 ? ` · ${node.modelLabel}` : ''}`}
      onMouseEnter={() => props.onHover(node.nodeId)}
      onMouseLeave={() => props.onHover(null)}
      onClick={props.onClick}
      style={{
        left: `${seat.x.toFixed(1)}px`,
        top: `${seat.y.toFixed(1)}px`,
        width: `${String(seat.width)}px`,
        height: `${String(seat.height)}px`,
      }}
      className={`absolute z-10 flex flex-col justify-center px-3.5 py-2 rounded-2xl text-left transition-all duration-150 cursor-pointer backdrop-blur-xs ${surfaceCls} ${
        isDimmed ? 'opacity-40' : 'opacity-100'
      } ${TW_FOCUS_RING}`}
    >
      <div className="flex items-center justify-between gap-1.5 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <MemberStatusGlyph status={node.status} />
          <span className="text-xs font-semibold text-[var(--foreground)] truncate">
            {node.displayName}
          </span>
          {node.isLeader ? (
            <span
              data-testid={`org-team-flow-leader-${node.participationId ?? node.nodeId}`}
              className={`shrink-0 px-1.5 py-0.5 rounded-full text-[11px] font-medium ${badgeTone}`}
            >
              {t('organization.team.leaderBadge')}
            </span>
          ) : null}
        </div>
        {node.turnsUsed > 0 ? (
          <span className="shrink-0 font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
            {t('organization.folder.memberTurns', { count: node.turnsUsed })}
          </span>
        ) : null}
      </div>

      <div className="mt-0.5 flex items-center justify-between gap-1.5 text-xs text-[var(--muted-foreground)]">
        <span className="truncate">{node.roleLabel ?? node.modelLabel}</span>
        {node.roleLabel !== null && node.modelLabel.length > 0 ? (
          <span className="shrink-0 font-mono tabular-nums">{node.modelLabel}</span>
        ) : null}
      </div>
    </button>
  );
}

/** Borderless Team Internal Round Table ("팀 안에서도 누가 누구에게 전달했는지 원탁 화살표"). */
export function TeamInternalRoundTable({
  activity,
  selectedMemberKey,
  onSelectMember,
}: TeamInternalRoundTableProps): ReactElement {
  const { t } = useTranslation();
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);
  const stageWrapRef = useRef<HTMLDivElement | null>(null);
  const markerPrefix = useId().replace(/:/g, '');
  const stageWidth = useRoundTableStageWidth(stageWrapRef, 800);

  const flow = useMemo(() => {
    const raw = activity.internalFlow ?? buildFallbackFlowGraph(activity);
    const memberNodes = raw.nodes.filter((n) => n.kind === 'member');
    const memberIds = new Set(memberNodes.map((n) => n.nodeId));
    const memberEdges = raw.edges.filter(
      (e) => memberIds.has(e.fromNodeId) && memberIds.has(e.toNodeId) && e.fromNodeId !== e.toNodeId,
    );
    return { nodes: memberNodes, edges: memberEdges };
  }, [activity]);
  const memberByPartId = useMemo(
    () => new Map(activity.members.map((m) => [m.participationId, m])),
    [activity.members],
  );
  const nodeNameById = useMemo(
    () => new Map(flow.nodes.map((n) => [n.nodeId, n.displayName])),
    [flow.nodes],
  );

  const { stage, geometryByEdgeId } = useMemo(() => {
    const specs: RoundTableSeatSpec[] = flow.nodes.map((node) => ({
      id: node.nodeId,
      width: 204,
      height: 60,
    }));
    const computedStage = computeRoundTableStage(specs, stageWidth, { compact: true });
    const chordInputs: GenericChordEdgeInput[] = flow.edges.map((e) => ({
      edgeId: e.edgeId,
      fromId: e.fromNodeId,
      toId: e.toNodeId,
      tone: e.kind === 'request' ? 'request' : e.kind === 'verdict' ? 'accepted' : 'delivery',
    }));
    return {
      stage: computedStage,
      geometryByEdgeId: buildRoundTableChordGeometryMap(chordInputs, computedStage),
    };
  }, [flow, stageWidth]);

  const selectedNodeId = useMemo(() => {
    if (selectedMemberKey === null) return null;
    const match = activity.members.find(
      (m) => (m.profileId ?? m.participationId) === selectedMemberKey,
    );
    return match !== undefined ? `member:${match.participationId}` : null;
  }, [activity.members, selectedMemberKey]);

  const activeEdgeId = hoveredEdgeId ?? selectedEdgeId;
  const focusedNodeId = hoveredNodeId ?? selectedNodeId;
  const activeEdge =
    (activeEdgeId !== null ? flow.edges.find((e) => e.edgeId === activeEdgeId) : undefined) ??
    flow.edges.at(-1);

  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--muted-foreground)]">
          {t('organization.collab.workforceHeading', { count: activity.members.length })}
        </span>
        {flow.edges.length === 0 ? (
          <span className="text-xs text-[var(--muted-foreground)]">
            {t('organization.collab.teamInternalEmptyHint')}
          </span>
        ) : null}
      </div>

      <div
        ref={stageWrapRef}
        className="overflow-x-auto codex-scroll rounded-3xl bg-[var(--secondary)]/20"
      >
        <div
          data-testid="org-team-flow-map"
          style={{
            width: `${String(stage.orbit.stageWidth)}px`,
            height: `${String(stage.orbit.stageHeight)}px`,
          }}
          className="relative mx-auto"
        >
          <TeamRoundTableSvg
            orbit={stage.orbit}
            edges={flow.edges}
            geometryByEdgeId={geometryByEdgeId}
            activeEdgeId={activeEdgeId}
            focusedNodeId={focusedNodeId}
            markerPrefix={markerPrefix}
          />

          {flow.nodes.map((node) => {
            const seat = stage.seatById.get(node.nodeId);
            if (seat === undefined) return null;
            const isSelected = node.nodeId === selectedNodeId;
            const isDimmed =
              activeEdgeId !== null &&
              !flow.edges.some(
                (e) =>
                  e.edgeId === activeEdgeId &&
                  (e.fromNodeId === node.nodeId || e.toNodeId === node.nodeId),
              );
            return (
              <TeamRoundTableSeat
                key={node.nodeId}
                node={node}
                seat={seat}
                isSelected={isSelected}
                isDimmed={isDimmed}
                onHover={setHoveredNodeId}
                onClick={() => {
                  if (node.participationId !== null) {
                    const found = memberByPartId.get(node.participationId);
                    if (found !== undefined) onSelectMember(found);
                  }
                }}
              />
            );
          })}

          {flow.edges.map((edge, idx) => {
            const geo = geometryByEdgeId.get(edge.edgeId);
            if (geo === undefined) return null;
            const isSelected = activeEdgeId === edge.edgeId;
            const badge = edge.seq !== null ? `#${String(edge.seq)}` : `#${String(idx + 1)}`;
            const chipTone = isSelected
              ? 'bg-[var(--foreground)] text-[var(--background)] z-30 shadow-sm'
              : edge.kind === 'request'
                ? 'bg-[var(--warning-soft)] text-[var(--warning)] z-20 shadow-xs'
                : edge.kind === 'verdict'
                  ? 'bg-[var(--success-soft)] text-[var(--success)] z-20 shadow-xs'
                  : 'bg-[var(--link-soft)] text-[var(--link)] z-20 shadow-xs';
            return (
              <button
                key={edge.edgeId}
                type="button"
                data-testid={`org-team-flow-edge-${edge.edgeId}`}
                aria-pressed={isSelected}
                title={cleanShortSummary(edge.summary, 90)}
                onMouseEnter={() => setHoveredEdgeId(edge.edgeId)}
                onMouseLeave={() => setHoveredEdgeId(null)}
                onClick={() => setSelectedEdgeId((prev) => (prev === edge.edgeId ? null : edge.edgeId))}
                style={{
                  left: `${geo.labelX.toFixed(1)}px`,
                  top: `${geo.labelY.toFixed(1)}px`,
                  transform: 'translate(-50%, -50%)',
                }}
                className={`absolute inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-mono text-xs font-semibold tabular-nums cursor-pointer transition-all duration-150 ${chipTone} ${TW_FOCUS_RING}`}
              >
                <span>{edge.count > 1 ? `${badge} · ×${String(edge.count)}` : badge}</span>
              </button>
            );
          })}
        </div>
      </div>

      {activeEdge !== undefined ? (
        <div className="flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-2xl bg-[var(--secondary)]/30 text-xs">
          <span
            className={`px-2 py-0.5 rounded-lg font-semibold ${
              activeEdge.kind === 'request'
                ? 'bg-[var(--warning-soft)] text-[var(--warning)]'
                : activeEdge.kind === 'verdict'
                  ? 'bg-[var(--success-soft)] text-[var(--success)]'
                  : 'bg-[var(--link-soft)] text-[var(--link)]'
            }`}
          >
            {t(
              activeEdge.kind === 'request'
                ? 'organization.collab.kindRequest'
                : activeEdge.kind === 'verdict'
                  ? 'organization.collab.kindVerdict'
                  : 'organization.collab.kindDelivery',
            )}
          </span>
          <span className="font-semibold text-[var(--foreground)]">
            {nodeNameById.get(activeEdge.fromNodeId) ?? activeEdge.fromNodeId}
          </span>
          <ArrowRightIcon className="w-3 h-3 shrink-0 text-[var(--muted-foreground)]" />
          <span className="font-semibold text-[var(--foreground)]">
            {nodeNameById.get(activeEdge.toNodeId) ?? activeEdge.toNodeId}
          </span>
          <span className="text-[var(--muted-foreground)] truncate flex-1">
            {cleanShortSummary(activeEdge.summary, 96)}
          </span>
        </div>
      ) : null}
    </section>
  );
}
