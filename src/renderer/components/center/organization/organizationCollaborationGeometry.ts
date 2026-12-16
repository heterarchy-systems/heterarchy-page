import type { TFunction } from 'i18next';
import type {
  CollaborationDirectedEdge,
  CollaborationUnitNode,
} from './organizationViewContracts';

export interface UnitSlotMeta {
  readonly tier: 0 | 1;
  readonly slotIndex: number;
  readonly teamCount: number;
}

export interface MeasuredBox extends UnitSlotMeta {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly cx: number;
  readonly cy: number;
  readonly right: number;
  readonly bottom: number;
}

export type EdgeVisualTone = 'delivery' | 'request' | 'accepted';

export interface EdgeCurveGeometry {
  readonly pathD: string;
  readonly labelX: number;
  readonly labelY: number;
  readonly tone: EdgeVisualTone;
}

export interface UnitTrafficCount {
  readonly inbound: number;
  readonly outbound: number;
}

interface PeerPortOrderEntry {
  readonly edgeId: string;
  readonly dir: -1 | 1;
  readonly lane: number;
}

const SUMMARY_CLEAN_PREFIX = /^(?:`?@[a-z0-9_-]+`?[\s,:·-]*)+/gi;
const BRACKET_TAG_PREFIX = /^(?:\[[^\]]*\]\s*)+/g;
const ROLE_BOILERPLATE_PREFIX = /^(?:수신|발신|보고|전달|요청)\s*[:：]\s*/i;
const INLINE_MENTION_TOKENS = /`?@[a-z0-9_-]+`?/gi;
const ACCEPTED_TOKEN_PATTERN = /\[accepted\]|\bACCEPTED\b/i;
const MAX_PILL_SUMMARY_CHARS = 18;
const PORT_STEP_PX = 16;

export function buildOrderedUnits(units: readonly CollaborationUnitNode[]): {
  readonly orchestrator: CollaborationUnitNode | null;
  readonly teams: readonly CollaborationUnitNode[];
  readonly slotByUnitId: ReadonlyMap<string, UnitSlotMeta>;
} {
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

export function computeTrafficByUnit(
  edges: readonly CollaborationDirectedEdge[],
): ReadonlyMap<string, UnitTrafficCount> {
  const counts = new Map<string, { inbound: number; outbound: number }>();
  for (const edge of edges) {
    const stepTotal = Math.max(1, edge.deliveryCount + edge.requestCount);
    const fromPrev = counts.get(edge.fromUnitId) ?? { inbound: 0, outbound: 0 };
    fromPrev.outbound += stepTotal;
    counts.set(edge.fromUnitId, fromPrev);
    const toPrev = counts.get(edge.toUnitId) ?? { inbound: 0, outbound: 0 };
    toPrev.inbound += stepTotal;
    counts.set(edge.toUnitId, toPrev);
  }
  return counts;
}

export function isEdgeInFocus(
  edge: CollaborationDirectedEdge,
  focusedUnitId: string | null,
  selectedEdgeId: string | null,
): boolean {
  if (selectedEdgeId !== null) return edge.edgeId === selectedEdgeId;
  if (focusedUnitId === null) return true;
  return edge.fromUnitId === focusedUnitId || edge.toUnitId === focusedUnitId;
}

export function detectEdgeTone(edge: CollaborationDirectedEdge): EdgeVisualTone {
  if (edge.dominantKind === 'request') return 'request';
  if (ACCEPTED_TOKEN_PATTERN.test(edge.latestSummary)) return 'accepted';
  const hasAccepted = edge.exchanges.some((ex) => ACCEPTED_TOKEN_PATTERN.test(ex.summary));
  return hasAccepted ? 'accepted' : 'delivery';
}

function resolveRepresentativeSeq(edge: CollaborationDirectedEdge): number | null {
  let latest: number | null = null;
  for (const ex of edge.exchanges) {
    if (ex.seq !== null && (latest === null || ex.seq > latest)) latest = ex.seq;
  }
  return latest;
}

function cleanShortSummary(raw: string): string {
  const firstLine = raw
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line.length > 0 && !/^(?:`?@[a-z0-9_-]+`?[\s,]*)+$/i.test(line)) ?? raw;
  const stripped = firstLine
    .replace(BRACKET_TAG_PREFIX, '')
    .replace(SUMMARY_CLEAN_PREFIX, '')
    .replace(BRACKET_TAG_PREFIX, '')
    .replace(ROLE_BOILERPLATE_PREFIX, '')
    .replace(SUMMARY_CLEAN_PREFIX, '')
    .replace(/\[(?:accepted|changes_requested|rejected)\]/gi, '')
    .replace(INLINE_MENTION_TOKENS, '')
    .replace(/[#*`]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[,:·\-–—\s]+/, '')
    .trim();
  if (stripped.length <= MAX_PILL_SUMMARY_CHARS) return stripped;
  return `${stripped.slice(0, MAX_PILL_SUMMARY_CHARS).trimEnd()}…`;
}

export function sortEdgesChronologically(
  edges: readonly CollaborationDirectedEdge[],
): readonly CollaborationDirectedEdge[] {
  return [...edges].sort((a, b) => {
    const seqA = resolveRepresentativeSeq(a) ?? Number.MAX_SAFE_INTEGER;
    const seqB = resolveRepresentativeSeq(b) ?? Number.MAX_SAFE_INTEGER;
    if (seqA !== seqB) return seqA - seqB;
    return a.latestTimestampMs - b.latestTimestampMs;
  });
}

export function formatReadableEdgePillLabel(
  t: TFunction,
  edge: CollaborationDirectedEdge,
): string {
  const seq = resolveRepresentativeSeq(edge);
  const seqPrefix = seq !== null ? `#${String(seq)} ` : '';
  const tone = detectEdgeTone(edge);
  const cleaned = cleanShortSummary(edge.latestSummary);
  const totalCount = edge.deliveryCount + edge.requestCount;
  const extraSuffix = totalCount > 1 ? ` (+${String(totalCount - 1)})` : '';
  if (tone === 'accepted') {
    const body = cleaned.length > 0 ? cleaned : t('organization.collab.kindAccepted');
    return `${seqPrefix}${t('organization.collab.kindAccepted')} · ${body}${extraSuffix}`;
  }
  if (cleaned.length > 0) return `${seqPrefix}${cleaned}${extraSuffix}`;
  if (edge.deliveryCount > 0 && edge.requestCount > 0) {
    return `${seqPrefix}${t('organization.collab.edgeSummaryBoth', { deliveries: edge.deliveryCount, requests: edge.requestCount })}`;
  }
  if (edge.deliveryCount > 0) {
    return `${seqPrefix}${t('organization.collab.edgeSummaryDelivery', { count: edge.deliveryCount })}`;
  }
  return `${seqPrefix}${t('organization.collab.edgeSummaryRequest', { count: edge.requestCount })}`;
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

export function assignPeerEdgeLanes(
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

function comparePlanarPorts(a: PeerPortOrderEntry, b: PeerPortOrderEntry): number {
  if (a.dir !== b.dir) return a.dir - b.dir;
  const laneDiff = a.dir === -1 ? a.lane - b.lane : b.lane - a.lane;
  return laneDiff !== 0 ? laneDiff : a.edgeId.localeCompare(b.edgeId);
}

function buildPlanarPeerPortOffsets(
  edges: readonly CollaborationDirectedEdge[],
  slotByUnitId: ReadonlyMap<string, UnitSlotMeta>,
  laneByEdgeId: ReadonlyMap<string, number>,
): ReadonlyMap<string, number> {
  const byUnit = new Map<string, PeerPortOrderEntry[]>();
  const pushPort = (unitId: string, entry: PeerPortOrderEntry): void => {
    const list = byUnit.get(unitId) ?? [];
    list.push(entry);
    byUnit.set(unitId, list);
  };
  for (const edge of edges) {
    const from = slotByUnitId.get(edge.fromUnitId);
    const to = slotByUnitId.get(edge.toUnitId);
    if (from?.tier !== 1 || to?.tier !== 1) continue;
    const lane = laneByEdgeId.get(edge.edgeId) ?? 0;
    const dir: -1 | 1 = to.slotIndex >= from.slotIndex ? 1 : -1;
    pushPort(edge.fromUnitId, { edgeId: `${edge.edgeId}:from`, dir, lane });
    pushPort(edge.toUnitId, { edgeId: `${edge.edgeId}:to`, dir: dir === 1 ? -1 : 1, lane });
  }
  const offsets = new Map<string, number>();
  for (const [, entries] of byUnit) {
    entries.sort(comparePlanarPorts);
    const mid = (entries.length - 1) / 2;
    entries.forEach((entry, idx) => {
      offsets.set(entry.edgeId, (idx - mid) * PORT_STEP_PX);
    });
  }
  return offsets;
}

export function buildFallbackBoxMap(
  orchestrator: CollaborationUnitNode | null,
  teams: readonly CollaborationUnitNode[],
  slotByUnitId: ReadonlyMap<string, UnitSlotMeta>,
): ReadonlyMap<string, MeasuredBox> {
  const map = new Map<string, MeasuredBox>();
  if (orchestrator !== null) {
    const meta = slotByUnitId.get(orchestrator.unitId) ?? { tier: 0, slotIndex: 0, teamCount: 1 };
    map.set(orchestrator.unitId, {
      x: 312, y: 12, width: 256, height: 60, cx: 440, cy: 42, right: 568, bottom: 72, ...meta,
    });
  }
  const teamY = orchestrator !== null ? 140 : 12;
  teams.forEach((team, idx) => {
    const meta = slotByUnitId.get(team.unitId) ?? {
      tier: 1, slotIndex: idx, teamCount: Math.max(1, teams.length),
    };
    const x = 16 + idx * 216;
    map.set(team.unitId, {
      x, y: teamY, width: 196, height: 68, cx: x + 98, cy: teamY + 34, right: x + 196, bottom: teamY + 68, ...meta,
    });
  });
  return map;
}

function buildOrthogonalDownwardGeometry(
  orchBox: MeasuredBox,
  teamBox: MeasuredBox,
  tone: EdgeVisualTone,
): EdgeCurveGeometry {
  const busY = orchBox.bottom + 26;
  const x0 = orchBox.cx;
  const x2 = teamBox.cx;
  const y0 = orchBox.bottom + 2;
  const y2 = teamBox.y - 4;
  const dir = x2 >= x0 ? 1 : -1;
  const r = Math.min(8, Math.abs(x2 - x0) / 2);
  const pathD =
    Math.abs(x2 - x0) < 3
      ? `M ${x0.toFixed(1)} ${y0.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`
      : `M ${x0.toFixed(1)} ${y0.toFixed(1)} L ${x0.toFixed(1)} ${busY.toFixed(1)} L ${(x2 - dir * r).toFixed(1)} ${busY.toFixed(1)} Q ${x2.toFixed(1)} ${busY.toFixed(1)} ${x2.toFixed(1)} ${(busY + r).toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  return { pathD, labelX: x2, labelY: busY + (y2 - busY) * 0.52, tone };
}

function buildSideReturnUpwardGeometry(
  teamBox: MeasuredBox,
  orchBox: MeasuredBox,
  returnRank: number,
  tone: EdgeVisualTone,
): EdgeCurveGeometry {
  const onRight = teamBox.cx >= orchBox.cx;
  const dir = onRight ? 1 : -1;
  const x0 = teamBox.cx + dir * 20;
  const y0 = teamBox.y - 2;
  const returnY = Math.max(orchBox.y + 12, orchBox.cy - 8 + returnRank * 16);
  const x2 = onRight ? orchBox.right + 4 : orchBox.x - 4;
  const r = Math.min(10, Math.abs(x0 - x2) / 3, Math.max(4, y0 - returnY - 4));
  const pathD = `M ${x0.toFixed(1)} ${y0.toFixed(1)} L ${x0.toFixed(1)} ${(returnY + r).toFixed(1)} Q ${x0.toFixed(1)} ${returnY.toFixed(1)} ${(x0 - dir * r).toFixed(1)} ${returnY.toFixed(1)} L ${x2.toFixed(1)} ${returnY.toFixed(1)}`;
  return { pathD, labelX: (x0 + x2) / 2, labelY: returnY, tone };
}

function buildPlanarPeerGeometry(
  fromBox: MeasuredBox,
  toBox: MeasuredBox,
  lane: number,
  fromOffset: number,
  toOffset: number,
  maxTeamBottom: number,
  tone: EdgeVisualTone,
): EdgeCurveGeometry {
  const x0 = fromBox.cx + fromOffset;
  const x2 = toBox.cx + toOffset;
  const dir = x2 >= x0 ? 1 : -1;
  const y0 = fromBox.bottom + 2;
  const y2 = toBox.bottom + 4;
  const laneY = maxTeamBottom + 28 + lane * 34;
  const r = Math.min(9, Math.abs(x2 - x0) / 4, Math.max(4, laneY - y2 - 2));
  const pathD = `M ${x0.toFixed(1)} ${y0.toFixed(1)} L ${x0.toFixed(1)} ${(laneY - r).toFixed(1)} Q ${x0.toFixed(1)} ${laneY.toFixed(1)} ${(x0 + dir * r).toFixed(1)} ${laneY.toFixed(1)} L ${(x2 - dir * r).toFixed(1)} ${laneY.toFixed(1)} Q ${x2.toFixed(1)} ${laneY.toFixed(1)} ${x2.toFixed(1)} ${(laneY - r).toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  return { pathD, labelX: (x0 + x2) / 2, labelY: laneY, tone };
}

function decollidePillPosition(
  placed: readonly EdgeCurveGeometry[],
  raw: EdgeCurveGeometry,
): EdgeCurveGeometry {
  let { labelX, labelY } = raw;
  for (const prev of placed) {
    if (Math.abs(prev.labelX - labelX) < 110 && Math.abs(prev.labelY - labelY) < 22) {
      labelX += labelX >= prev.labelX ? 34 : -34;
      if (Math.abs(prev.labelX - labelX) < 104) {
        labelY += labelY >= prev.labelY ? 20 : -20;
      }
    }
  }
  return { pathD: raw.pathD, labelX, labelY, tone: raw.tone };
}

export function buildEdgeGeometryMap(
  edges: readonly CollaborationDirectedEdge[],
  boxMap: ReadonlyMap<string, MeasuredBox>,
  slotByUnitId: ReadonlyMap<string, UnitSlotMeta>,
  laneByEdgeId: ReadonlyMap<string, number>,
): ReadonlyMap<string, EdgeCurveGeometry> {
  const portOffsets = buildPlanarPeerPortOffsets(edges, slotByUnitId, laneByEdgeId);
  let maxTeamBottom = 0;
  for (const box of boxMap.values()) {
    if (box.tier === 1 && box.bottom > maxTeamBottom) maxTeamBottom = box.bottom;
  }
  let leftUpRank = 0;
  let rightUpRank = 0;
  const placed: EdgeCurveGeometry[] = [];
  const byId = new Map<string, EdgeCurveGeometry>();

  for (const edge of edges) {
    const fromBox = boxMap.get(edge.fromUnitId);
    const toBox = boxMap.get(edge.toUnitId);
    if (fromBox === undefined || toBox === undefined) continue;
    const tone = detectEdgeTone(edge);
    let raw: EdgeCurveGeometry;
    if (fromBox.tier < toBox.tier) {
      raw = buildOrthogonalDownwardGeometry(fromBox, toBox, tone);
    } else if (fromBox.tier > toBox.tier) {
      const onRight = fromBox.cx >= toBox.cx;
      const rank = onRight ? rightUpRank++ : leftUpRank++;
      raw = buildSideReturnUpwardGeometry(fromBox, toBox, rank, tone);
    } else {
      raw = buildPlanarPeerGeometry(
        fromBox,
        toBox,
        laneByEdgeId.get(edge.edgeId) ?? 0,
        portOffsets.get(`${edge.edgeId}:from`) ?? 0,
        portOffsets.get(`${edge.edgeId}:to`) ?? 0,
        maxTeamBottom,
        tone,
      );
    }
    const clean = decollidePillPosition(placed, raw);
    placed.push(clean);
    byId.set(edge.edgeId, clean);
  }
  return byId;
}
