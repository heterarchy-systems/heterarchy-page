import { useId, useState, type KeyboardEvent, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { TW_BTN_PRIMARY, TW_CARD, TW_FOCUS_RING, TW_INPUT_COMPACT } from '../../../styles/twTokens';
import { FolderClosedIcon, FolderOpenIcon, GitBranchIcon, OrganizationHierarchyIcon, ProfilesIcon } from '../../icons/MonolineIcons';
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
  readonly canLaunchMultiTeam: boolean;
  readonly onSelectRunId: (dagRunId: string | null) => void;
  readonly onSelectEdge: (edgeId: string | null) => void;
  readonly onSelectTeamFolder: (teamId: string, profileId?: string | null) => void;
  readonly onOpenMultiTeamLaunch: () => void;
}

interface PositionedUnitBox {
  readonly node: CollaborationUnitNode; readonly teamIndex: number; readonly x: number; readonly y: number; readonly width: number; readonly height: number; readonly cx: number; readonly bottom: number;
}
interface EdgeCurveGeometry { readonly pathD: string; readonly labelX: number; readonly labelY: number; }

const ORCH_W = 248;
const ORCH_H = 68;
const ORCH_Y = 16;
const TEAM_W = 204;
const TEAM_H = 82;
const TEAM_Y = 198;
const SVG_HEIGHT = 372;

const TEAM_STATUS_META = {
  working: { labelKey: 'organization.folder.statusWorking', dotColor: 'var(--link)', pulse: true },
  review: { labelKey: 'organization.folder.statusReview', dotColor: 'var(--warning)', pulse: false },
  completed: { labelKey: 'organization.folder.statusCompleted', dotColor: 'var(--success)', pulse: false },
  idle: { labelKey: 'organization.folder.statusIdle', dotColor: 'var(--muted-foreground)', pulse: false },
  retired: { labelKey: 'organization.folder.statusRetired', dotColor: 'var(--border)', pulse: false },
} as const satisfies Record<TeamFolderLiveStatus, { readonly labelKey: string; readonly dotColor: string; readonly pulse: boolean }>;

function truncateLabel(text: string, maxChars: number): string {
  const trimmed = text.trim();
  return trimmed.length <= maxChars ? trimmed : `${trimmed.slice(0, Math.max(1, maxChars - 3))}...`;
}

function bezierPoint(p0: number, p1: number, p2: number, t: number): number {
  const u = 1 - t;
  return u * u * p0 + 2 * u * t * p1 + t * t * p2;
}

function computeGraphLayout(units: readonly CollaborationUnitNode[]): {
  readonly svgWidth: number;
  readonly svgHeight: number;
  readonly orchBox: PositionedUnitBox | null;
  readonly teamBoxes: readonly PositionedUnitBox[];
  readonly boxMap: ReadonlyMap<string, PositionedUnitBox>;
} {
  const orchestrator = units.find((unit) => unit.kind === 'orchestrator') ?? null;
  const teams = units.filter((unit) => unit.kind === 'team');
  const teamCount = Math.max(1, teams.length);
  const svgWidth = Math.max(960, teamCount * 226 + 32);
  const slotWidth = (svgWidth - 32) / teamCount;
  const orchBox: PositionedUnitBox | null = orchestrator === null ? null : {
    node: orchestrator, teamIndex: -1, x: svgWidth / 2 - ORCH_W / 2, y: ORCH_Y, width: ORCH_W, height: ORCH_H, cx: svgWidth / 2, bottom: ORCH_Y + ORCH_H,
  };
  const teamBoxes = teams.map((team, index): PositionedUnitBox => {
    const x = 16 + index * slotWidth + (slotWidth - TEAM_W) / 2;
    return { node: team, teamIndex: index, x, y: TEAM_Y, width: TEAM_W, height: TEAM_H, cx: x + TEAM_W / 2, bottom: TEAM_Y + TEAM_H };
  });
  const boxMap = new Map<string, PositionedUnitBox>();
  if (orchBox !== null) boxMap.set(orchBox.node.unitId, orchBox);
  for (const box of teamBoxes) boxMap.set(box.node.unitId, box);
  return { svgWidth, svgHeight: SVG_HEIGHT, orchBox, teamBoxes, boxMap };
}

function computeOrchEdgePath(orch: PositionedUnitBox, team: PositionedUnitBox, isFromOrch: boolean): EdgeCurveGeometry {
  const orchAttachX = orch.cx + Math.max(-72, Math.min(72, (team.cx - orch.cx) * 0.16));
  const sideOffset = isFromOrch ? -14 : 14;
  const x0 = isFromOrch ? orchAttachX + sideOffset * 0.5 : team.cx + sideOffset;
  const y0 = isFromOrch ? orch.bottom + 2 : team.y - 2;
  const x2 = isFromOrch ? team.cx + sideOffset : orchAttachX + sideOffset * 0.5;
  const y2 = isFromOrch ? team.y - 4 : orch.bottom + 4;
  const ctrlX = (x0 + x2) / 2 + (isFromOrch ? -28 : 28);
  const ctrlY = (y0 + y2) / 2 - 14;
  const t = isFromOrch ? 0.36 : 0.64;
  return {
    pathD: `M ${x0.toFixed(1)} ${y0.toFixed(1)} Q ${ctrlX.toFixed(1)} ${ctrlY.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`,
    labelX: bezierPoint(x0, ctrlX, x2, t),
    labelY: bezierPoint(y0, ctrlY, y2, t),
  };
}

function computeTeamEdgePath(fromBox: PositionedUnitBox, toBox: PositionedUnitBox): EdgeCurveGeometry {
  const span = toBox.teamIndex - fromBox.teamIndex;
  if (span === 1) {
    const x0 = fromBox.cx + 26;
    const x2 = toBox.cx - 26;
    const ctrlX = (x0 + x2) / 2;
    const ctrlY = fromBox.y - 54;
    return {
      pathD: `M ${x0.toFixed(1)} ${(fromBox.y - 2).toFixed(1)} Q ${ctrlX.toFixed(1)} ${ctrlY.toFixed(1)} ${x2.toFixed(1)} ${(toBox.y - 4).toFixed(1)}`,
      labelX: bezierPoint(x0, ctrlX, x2, 0.5),
      labelY: bezierPoint(fromBox.y - 2, ctrlY, toBox.y - 4, 0.5),
    };
  }
  const dir = span > 0 ? 1 : -1;
  const x0 = fromBox.cx + dir * 18;
  const x2 = toBox.cx - dir * 18;
  const ctrlX = (x0 + x2) / 2;
  const ctrlY = fromBox.bottom + 54 + (Math.max(1, Math.abs(span)) - 1) * 34 + (span > 0 ? 10 : 0);
  return {
    pathD: `M ${x0.toFixed(1)} ${(fromBox.bottom + 2).toFixed(1)} Q ${ctrlX.toFixed(1)} ${ctrlY.toFixed(1)} ${x2.toFixed(1)} ${(toBox.bottom + 4).toFixed(1)}`,
    labelX: bezierPoint(x0, ctrlX, x2, 0.5),
    labelY: bezierPoint(fromBox.bottom + 2, ctrlY, toBox.bottom + 4, 0.5),
  };
}

function computeEdgeGeometry(fromBox: PositionedUnitBox, toBox: PositionedUnitBox): EdgeCurveGeometry {
  if (fromBox.node.kind === 'orchestrator') return computeOrchEdgePath(fromBox, toBox, true);
  if (toBox.node.kind === 'orchestrator') return computeOrchEdgePath(toBox, fromBox, false);
  return computeTeamEdgePath(fromBox, toBox);
}

function formatEdgeSummaryLabel(t: TFunction, edge: CollaborationDirectedEdge): string {
  if (edge.deliveryCount > 0 && edge.requestCount > 0) {
    return t('organization.collab.edgeSummaryBoth', { deliveries: edge.deliveryCount, requests: edge.requestCount });
  }
  if (edge.deliveryCount > 0) return t('organization.collab.edgeSummaryDelivery', { count: edge.deliveryCount });
  return t('organization.collab.edgeSummaryRequest', { count: edge.requestCount });
}

function resolveEdgePalette(edge: CollaborationDirectedEdge, selected: boolean): { readonly stroke: string; readonly pillFill: string; readonly pillText: string; readonly isRequest: boolean } {
  const isRequest = edge.dominantKind === 'request';
  const accent = isRequest ? 'var(--warning)' : 'var(--link)';
  const soft = isRequest ? 'var(--warning-soft)' : 'var(--link-soft)';
  return { stroke: selected ? 'var(--foreground)' : accent, pillFill: selected ? 'var(--foreground)' : soft, pillText: selected ? 'var(--background)' : accent, isRequest };
}

function triggerOnActivateKey(event: KeyboardEvent<SVGGElement>, action: () => void): void {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  event.preventDefault();
  action();
}

function CollabHeader({ graph, canLaunchMultiTeam, onSelectRunId, onOpenMultiTeamLaunch }: {
  readonly graph: OrganizationCollaborationGraph; readonly canLaunchMultiTeam: boolean; readonly onSelectRunId: (dagRunId: string | null) => void; readonly onOpenMultiTeamLaunch: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div className="space-y-1">
        <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('organization.collab.sectionTitle')}</h3>
        <p className="text-xs text-[var(--muted-foreground)]">{t('organization.collab.sectionSubtitle')}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select
          data-testid="org-collab-run-filter"
          aria-label={t('organization.collab.filterAllRuns')}
          value={graph.selectedRunId ?? ''}
          onChange={(event) => onSelectRunId(event.target.value === '' ? null : event.target.value)}
          className={`${TW_INPUT_COMPACT} w-auto min-w-[200px] max-w-[280px] ${TW_FOCUS_RING}`}
        >
          <option value="">{t('organization.collab.filterAllRuns')}</option>
          {graph.availableRuns.map((run) => (
            <option key={run.dagRunId} value={run.dagRunId}>{`${run.title} (${t('organization.folder.memberTurns', { count: run.turnsUsed })})`}</option>
          ))}
        </select>
        <button type="button" data-testid="org-collab-launch-btn" disabled={!canLaunchMultiTeam} onClick={onOpenMultiTeamLaunch} className={`${TW_BTN_PRIMARY} ${TW_FOCUS_RING}`}>
          <GitBranchIcon className="h-3.5 w-3.5" />
          <span>{t('organization.collab.launchMultiTeam')}</span>
        </button>
      </div>
    </header>
  );
}

function CollabLegend(): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-center gap-4 text-[11px] text-[var(--muted-foreground)]">
      <span className="inline-flex items-center gap-1.5">
        <svg width="24" height="10" viewBox="0 0 24 10" aria-hidden="true">
          <line x1="1" y1="5" x2="18" y2="5" stroke="var(--link)" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M16 1.8L22.5 5L16 8.2Z" fill="var(--link)" />
        </svg>
        <span>{t('organization.collab.legendDelivery')}</span>
      </span>
      <span className="inline-flex items-center gap-1.5">
        <svg width="24" height="10" viewBox="0 0 24 10" aria-hidden="true">
          <line x1="1" y1="5" x2="18" y2="5" stroke="var(--warning)" strokeWidth="1.8" strokeDasharray="4 3" strokeLinecap="round" />
          <path d="M16 1.8L22.5 5L16 8.2Z" fill="var(--warning)" />
        </svg>
        <span>{t('organization.collab.legendRequest')}</span>
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="relative flex h-2.5 w-2.5">
          <span className="dag-running-dot-ring absolute inset-0 rounded-full bg-[var(--link)]" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[var(--link)]" />
        </span>
        <span>{t('organization.collab.legendInFlight')}</span>
      </span>
    </div>
  );
}

function SvgStatusDot({ x, y, status }: { readonly x: number; readonly y: number; readonly status: TeamFolderLiveStatus }): ReactElement {
  const meta = TEAM_STATUS_META[status];
  return (
    <g>
      {meta.pulse ? <circle cx={x} cy={y} r={6} fill={meta.dotColor} opacity={0.22} className="dag-running-dot-ring" /> : null}
      <circle cx={x} cy={y} r={4} fill={meta.dotColor} />
    </g>
  );
}

function SvgOrchestratorNode({ box }: { readonly box: PositionedUnitBox }): ReactElement {
  const { t } = useTranslation();
  const { node } = box;
  return (
    <g data-testid={`org-collab-node-${node.unitId}`} aria-label={node.displayName}>
      <title>{`${node.displayName} - ${node.modelLabel}`}</title>
      <rect x={box.x} y={box.y} width={box.width} height={box.height} rx={14} fill="var(--card)" stroke="var(--border)" strokeWidth={1.25} />
      <svg x={box.x + 12} y={box.y + 12} width={16} height={16} className="text-[var(--foreground)]"><OrganizationHierarchyIcon className="h-full w-full" /></svg>
      <text x={box.x + 34} y={box.y + 24} fontSize={12.5} fontWeight={600} fill="var(--foreground)">{truncateLabel(node.displayName, 20)}</text>
      <SvgStatusDot x={box.x + box.width - 16} y={box.y + 20} status={node.status} />
      <text x={box.x + 12} y={box.y + 44} fontSize={10.5} fontFamily="var(--font-mono)" fill="var(--muted-foreground)">{truncateLabel(node.modelLabel, 30)}</text>
      <text x={box.x + 12} y={box.y + 60} fontSize={11} fill="var(--muted-foreground)">{t('organization.collab.orchestratorRole')}</text>
    </g>
  );
}

function SvgTeamFolderNode({ box, isSelected, onSelectTeamFolder }: {
  readonly box: PositionedUnitBox; readonly isSelected: boolean; readonly onSelectTeamFolder: (teamId: string, profileId?: string | null) => void;
}): ReactElement {
  const { t } = useTranslation();
  const { node } = box;
  const meta = TEAM_STATUS_META[node.status];
  const teamId = node.teamId ?? node.unitId;
  const showOpen = isSelected || node.status === 'working';
  const statusText = node.status === 'working' ? t(meta.labelKey, { count: node.workingCount }) : t(meta.labelKey);

  return (
    <g
      data-testid={`org-collab-node-${teamId}`}
      role="button"
      tabIndex={0}
      aria-label={node.displayName}
      className="cursor-pointer focus:outline-none"
      onClick={() => onSelectTeamFolder(teamId)}
      onKeyDown={(event) => triggerOnActivateKey(event, () => onSelectTeamFolder(teamId))}
    >
      <title>{`${node.displayName} - ${node.modelLabel}`}</title>
      <rect x={box.x} y={box.y} width={box.width} height={box.height} rx={14} fill={isSelected ? 'var(--link-soft)' : 'var(--card)'} stroke={isSelected ? 'var(--link)' : 'var(--border)'} strokeWidth={isSelected ? 1.8 : 1.25} />
      <svg x={box.x + 12} y={box.y + 12} width={16} height={16} className={showOpen ? 'text-[var(--link)]' : 'text-[var(--foreground)]'}>
        {showOpen ? <FolderOpenIcon className="h-full w-full" /> : <FolderClosedIcon className="h-full w-full" />}
      </svg>
      <text x={box.x + 34} y={box.y + 24} fontSize={12.5} fontWeight={600} fill="var(--foreground)">{truncateLabel(node.displayName, 14)}</text>
      <SvgStatusDot x={box.x + box.width - 16} y={box.y + 20} status={node.status} />
      <text x={box.x + 12} y={box.y + 44} fontSize={10.5} fontFamily="var(--font-mono)" fill="var(--muted-foreground)">{truncateLabel(node.modelLabel, 24)}</text>
      <text x={box.x + 12} y={box.y + 68} fontSize={11} fill={meta.dotColor}>{truncateLabel(statusText, 18)}</text>
      <svg x={box.x + box.width - 42} y={box.y + 56} width={13} height={13} className="text-[var(--muted-foreground)]"><ProfilesIcon className="h-full w-full" /></svg>
      <text x={box.x + box.width - 12} y={box.y + 67} textAnchor="end" fontSize={11} fontFamily="var(--font-mono)" fill="var(--muted-foreground)">{String(node.memberCount)}</text>
    </g>
  );
}

function SvgDirectedEdge({ edge, geometry, selected, markerId, onSelectEdge }: {
  readonly edge: CollaborationDirectedEdge; readonly geometry: EdgeCurveGeometry; readonly selected: boolean; readonly markerId: string; readonly onSelectEdge: (edgeId: string | null) => void;
}): ReactElement {
  const { t } = useTranslation();
  const palette = resolveEdgePalette(edge, selected);
  const label = formatEdgeSummaryLabel(t, edge);
  const pillWidth = Math.max(88, label.length * 7 + (edge.inFlight ? 28 : 18));
  const toggleEdge = (): void => onSelectEdge(selected ? null : edge.edgeId);

  return (
    <g>
      <path d={geometry.pathD} fill="none" stroke={palette.stroke} strokeWidth={selected ? 2.4 : 1.75} strokeDasharray={palette.isRequest ? '5 4' : undefined} strokeLinecap="round" markerEnd={`url(#${markerId})`} />
      {edge.inFlight ? <path d={geometry.pathD} fill="none" stroke={palette.stroke} strokeWidth={2.5} pathLength={100} strokeDasharray="12 88" strokeLinecap="round" opacity={0.75} className="dag-ribbon-running-flow" /> : null}
      <g
        data-testid={`org-collab-edge-${edge.edgeId}`}
        role="button"
        tabIndex={0}
        aria-pressed={selected}
        aria-label={`${edge.fromUnitId} -> ${edge.toUnitId}: ${label}`}
        className="cursor-pointer focus:outline-none"
        onClick={toggleEdge}
        onKeyDown={(event) => triggerOnActivateKey(event, toggleEdge)}
      >
        <title>{edge.latestSummary}</title>
        <rect x={geometry.labelX - pillWidth / 2} y={geometry.labelY - 11} width={pillWidth} height={22} rx={11} fill={palette.pillFill} stroke={palette.stroke} strokeWidth={selected ? 1.5 : 1} />
        {edge.inFlight ? <circle cx={geometry.labelX - pillWidth / 2 + 11} cy={geometry.labelY} r={3.2} fill={palette.pillText} /> : null}
        <text x={geometry.labelX + (edge.inFlight ? 5 : 0)} y={geometry.labelY + 3.5} textAnchor="middle" fontSize={10.5} fontWeight={600} fill={palette.pillText}>{label}</text>
      </g>
    </g>
  );
}

/** Interactive vector topology map of Orchestrator and team folder exchanges. */
export function OrganizationCollaborationMap({
  graph, selectedEdgeId, selectedTeamId, canLaunchMultiTeam, onSelectRunId, onSelectEdge, onSelectTeamFolder, onOpenMultiTeamLaunch,
}: OrganizationCollaborationMapProps): ReactElement {
  const { t } = useTranslation();
  const [dismissedTeamFilter, setDismissedTeamFilter] = useState<string | null>(null);
  const markerPrefix = useId().replace(/:/g, '');
  const layout = computeGraphLayout(graph.units);
  const effectiveDrawerTeamId = selectedTeamId !== null && selectedTeamId !== dismissedTeamFilter ? selectedTeamId : null;
  const handleSelectTeam = (teamId: string, profileId?: string | null): void => {
    setDismissedTeamFilter(null);
    onSelectTeamFolder(teamId, profileId);
  };

  return (
    <section aria-label={t('organization.collab.sectionTitle')} data-testid="org-collab-map" className={`${TW_CARD} space-y-4 p-5`}>
      <CollabHeader graph={graph} canLaunchMultiTeam={canLaunchMultiTeam} onSelectRunId={onSelectRunId} onOpenMultiTeamLaunch={onOpenMultiTeamLaunch} />
      <CollabLegend />
      <div className="overflow-x-auto rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] p-2">
        <svg data-testid="org-collab-svg-map" viewBox={`0 0 ${String(layout.svgWidth)} ${String(layout.svgHeight)}`} className="h-auto w-full min-w-[720px] select-none" role="img" aria-label={t('organization.collab.sectionTitle')}>
          <defs>
            <marker id={`${markerPrefix}-delivery`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M 1 1.2 L 7.4 4 L 1 6.8 Z" fill="var(--link)" /></marker>
            <marker id={`${markerPrefix}-request`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M 1 1.2 L 7.4 4 L 1 6.8 Z" fill="var(--warning)" /></marker>
            <marker id={`${markerPrefix}-selected`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M 1 1.2 L 7.4 4 L 1 6.8 Z" fill="var(--foreground)" /></marker>
          </defs>
          {layout.orchBox !== null ? <SvgOrchestratorNode box={layout.orchBox} /> : null}
          {layout.teamBoxes.map((box) => (
            <SvgTeamFolderNode key={box.node.unitId} box={box} isSelected={selectedTeamId !== null && box.node.teamId === selectedTeamId} onSelectTeamFolder={handleSelectTeam} />
          ))}
          {graph.edges.map((edge) => {
            const fromBox = layout.boxMap.get(edge.fromUnitId);
            const toBox = layout.boxMap.get(edge.toUnitId);
            if (fromBox === undefined || toBox === undefined) return null;
            const selected = selectedEdgeId === edge.edgeId;
            const suffix = selected ? 'selected' : edge.dominantKind === 'request' ? 'request' : 'delivery';
            return <SvgDirectedEdge key={edge.edgeId} edge={edge} geometry={computeEdgeGeometry(fromBox, toBox)} selected={selected} markerId={`${markerPrefix}-${suffix}`} onSelectEdge={onSelectEdge} />;
          })}
        </svg>
      </div>
      {graph.edges.length === 0 ? <p data-testid="org-collab-empty-caption" className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--muted-foreground)]">{t('organization.collab.emptyGraph')}</p> : null}
      {graph.exchanges.length > 0 ? (
        <OrganizationExchangeDrawer
          exchanges={graph.exchanges} edges={graph.edges} units={graph.units} selectedEdgeId={selectedEdgeId} selectedTeamId={effectiveDrawerTeamId}
          onClearFilter={() => { onSelectEdge(null); if (selectedTeamId !== null) setDismissedTeamFilter(selectedTeamId); }}
          onSelectTeamFolder={handleSelectTeam}
        />
      ) : null}
    </section>
  );
}
