import type { TFunction } from 'i18next';
import type {
  CollaborationDirectedEdge,
  CollaborationUnitNode,
} from './organizationViewContracts';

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

export interface RoundTableSeatSpec {
  readonly id: string;
  readonly width: number;
  readonly height: number;
}

export interface RoundTableSeatBox {
  readonly id: string;
  readonly seatIndex: number;
  readonly angleRad: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly cx: number;
  readonly cy: number;
  readonly right: number;
  readonly bottom: number;
}

export interface RoundTableOrbit {
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
  readonly tableRx: number;
  readonly tableRy: number;
  readonly stageWidth: number;
  readonly stageHeight: number;
}

export interface RoundTableStageLayout {
  readonly orbit: RoundTableOrbit;
  readonly seats: readonly RoundTableSeatBox[];
  readonly seatById: ReadonlyMap<string, RoundTableSeatBox>;
}

export interface GenericChordEdgeInput {
  readonly edgeId: string;
  readonly fromId: string;
  readonly toId: string;
  readonly tone: EdgeVisualTone;
}

const SUMMARY_CLEAN_PREFIX = /^(?:`?@[a-z0-9_-]+`?[\s,:·-]*)+/gi;
const BRACKET_TAG_PREFIX = /^(?:\[[^\]]*\]\s*)+/g;
const ROLE_BOILERPLATE_PREFIX = /^(?:수신|발신|보고|전달|요청)\s*[:：]\s*/i;
const INLINE_MENTION_TOKENS = /`?@[a-z0-9_-]+`?/gi;
const ACCEPTED_TOKEN_PATTERN = /\[accepted\]|\bACCEPTED\b/i;
const MAX_PILL_SUMMARY_CHARS = 24;

export function orderRoundTableUnits(
  units: readonly CollaborationUnitNode[],
): readonly CollaborationUnitNode[] {
  const orchestrator = units.filter((u) => u.kind === 'orchestrator');
  const teams = units.filter((u) => u.kind !== 'orchestrator');
  return [...orchestrator, ...teams];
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

export function resolveRepresentativeSeq(edge: CollaborationDirectedEdge): number | null {
  let latest: number | null = null;
  for (const ex of edge.exchanges) {
    if (ex.seq !== null && (latest === null || ex.seq > latest)) latest = ex.seq;
  }
  return latest;
}

export function cleanShortSummary(raw: string, maxChars = MAX_PILL_SUMMARY_CHARS): string {
  const firstLine =
    raw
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
  if (stripped.length <= maxChars) return stripped;
  return `${stripped.slice(0, maxChars).trimEnd()}…`;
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

export function formatCompactEdgeBadge(
  edge: CollaborationDirectedEdge,
  stepOrder?: number,
): string {
  const seq = resolveRepresentativeSeq(edge);
  const totalCount = edge.deliveryCount + edge.requestCount;
  const base =
    seq !== null ? `#${String(seq)}` : stepOrder !== undefined ? `#${String(stepOrder)}` : '·';
  return totalCount > 1 ? `${base} · ×${String(totalCount)}` : base;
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

function resolveStageHeight(seatCount: number, compact: boolean): number {
  if (seatCount <= 2) return compact ? 210 : 240;
  if (seatCount <= 5) return compact ? 340 : 392;
  if (seatCount <= 7) return compact ? 400 : 448;
  return compact ? 450 : 504;
}

function resolveSeatAngle(index: number, count: number): number {
  if (count <= 1) return -Math.PI / 2;
  if (count === 2) return index === 0 ? Math.PI : 0;
  return -Math.PI / 2 + (2 * Math.PI * index) / count;
}

export function computeRoundTableStage(
  specs: readonly RoundTableSeatSpec[],
  containerWidth: number,
  options?: { readonly compact?: boolean | undefined },
): RoundTableStageLayout {
  const compact = options?.compact ?? false;
  const count = specs.length;
  const stageWidth = Math.max(640, Math.round(containerWidth));
  const stageHeight = resolveStageHeight(count, compact);
  const maxSeatW = specs.reduce((acc, s) => Math.max(acc, s.width), 180);
  const maxSeatH = specs.reduce((acc, s) => Math.max(acc, s.height), 58);
  const cx = stageWidth / 2;
  const cy = stageHeight / 2;
  const maxRx = compact ? 290 : 332;
  const rx = count <= 1 ? 0 : Math.max(140, Math.min(stageWidth / 2 - maxSeatW / 2 - 16, maxRx));
  const ry = count <= 1 ? 0 : count === 2 ? 0 : Math.max(76, stageHeight / 2 - maxSeatH / 2 - 18);
  const orbit: RoundTableOrbit = {
    cx,
    cy,
    rx,
    ry,
    tableRx: Math.max(84, rx - maxSeatW * 0.36),
    tableRy: count === 2 ? 56 : Math.max(52, ry - maxSeatH * 0.42),
    stageWidth,
    stageHeight,
  };

  const seats: RoundTableSeatBox[] = [];
  const seatById = new Map<string, RoundTableSeatBox>();
  specs.forEach((spec, idx) => {
    const angleRad = resolveSeatAngle(idx, count);
    const scx = count <= 1 ? cx : cx + rx * Math.cos(angleRad);
    const scy = count <= 1 ? cy : cy + ry * Math.sin(angleRad);
    const x = scx - spec.width / 2;
    const y = scy - spec.height / 2;
    const box: RoundTableSeatBox = {
      id: spec.id,
      seatIndex: idx,
      angleRad,
      x,
      y,
      width: spec.width,
      height: spec.height,
      cx: scx,
      cy: scy,
      right: x + spec.width,
      bottom: y + spec.height,
    };
    seats.push(box);
    seatById.set(spec.id, box);
  });
  return { orbit, seats, seatById };
}

function clipRayAtSeatRim(
  seat: RoundTableSeatBox,
  targetX: number,
  targetY: number,
  padPx: number,
): { readonly x: number; readonly y: number } {
  const ux = targetX - seat.cx;
  const uy = targetY - seat.cy;
  if (Math.abs(ux) < 0.5 && Math.abs(uy) < 0.5) return { x: seat.cx, y: seat.cy };
  const hw = seat.width / 2 + padPx;
  const hh = seat.height / 2 + padPx;
  const scale = Math.min(
    hw / Math.max(0.001, Math.abs(ux)),
    hh / Math.max(0.001, Math.abs(uy)),
  );
  return { x: seat.cx + ux * scale, y: seat.cy + uy * scale };
}

function buildSingleRoundTableChord(
  fromSeat: RoundTableSeatBox,
  toSeat: RoundTableSeatBox,
  orbit: RoundTableOrbit,
  tone: EdgeVisualTone,
  hasReverse: boolean,
): EdgeCurveGeometry {
  const dx = toSeat.cx - fromSeat.cx;
  const dy = toSeat.cy - fromSeat.cy;
  const dist = Math.max(1, Math.hypot(dx, dy));
  const nx = -dy / dist;
  const ny = dx / dist;
  const mx = (fromSeat.cx + toSeat.cx) / 2;
  const my = (fromSeat.cy + toSeat.cy) / 2;
  const centerDist = Math.hypot(mx - orbit.cx, my - orbit.cy);
  const perpOffset = hasReverse ? 24 : centerDist < 26 ? 16 : 8;
  const ctrlX = mx + (orbit.cx - mx) * 0.24 + nx * perpOffset;
  const ctrlY = my + (orbit.cy - my) * 0.24 + ny * perpOffset;

  const startPt = clipRayAtSeatRim(fromSeat, ctrlX, ctrlY, 4);
  const endPt = clipRayAtSeatRim(toSeat, ctrlX, ctrlY, 8);
  const pathD = `M ${startPt.x.toFixed(1)} ${startPt.y.toFixed(1)} Q ${ctrlX.toFixed(1)} ${ctrlY.toFixed(1)} ${endPt.x.toFixed(1)} ${endPt.y.toFixed(1)}`;

  const tParam = hasReverse ? 0.43 : 0.5;
  const omt = 1 - tParam;
  const labelX = omt * omt * startPt.x + 2 * omt * tParam * ctrlX + tParam * tParam * endPt.x;
  const labelY = omt * omt * startPt.y + 2 * omt * tParam * ctrlY + tParam * tParam * endPt.y;
  return { pathD, labelX, labelY, tone };
}

export function buildRoundTableChordGeometryMap(
  edges: readonly GenericChordEdgeInput[],
  stage: RoundTableStageLayout,
): ReadonlyMap<string, EdgeCurveGeometry> {
  const pairSet = new Set(edges.map((e) => `${e.fromId}->${e.toId}`));
  const byId = new Map<string, EdgeCurveGeometry>();
  for (const edge of edges) {
    const fromSeat = stage.seatById.get(edge.fromId);
    const toSeat = stage.seatById.get(edge.toId);
    if (fromSeat === undefined || toSeat === undefined || fromSeat.id === toSeat.id) continue;
    const hasReverse = pairSet.has(`${edge.toId}->${edge.fromId}`);
    byId.set(
      edge.edgeId,
      buildSingleRoundTableChord(fromSeat, toSeat, stage.orbit, edge.tone, hasReverse),
    );
  }
  return byId;
}

export function buildOrganizationRoundTable(
  units: readonly CollaborationUnitNode[],
  edges: readonly CollaborationDirectedEdge[],
  containerWidth = 860,
): {
  readonly orderedUnits: readonly CollaborationUnitNode[];
  readonly stage: RoundTableStageLayout;
  readonly geometryByEdgeId: ReadonlyMap<string, EdgeCurveGeometry>;
} {
  const orderedUnits = orderRoundTableUnits(units);
  const specs: RoundTableSeatSpec[] = orderedUnits.map((unit) => ({
    id: unit.unitId,
    width: unit.kind === 'orchestrator' ? 196 : 184,
    height: 60,
  }));
  const stage = computeRoundTableStage(specs, containerWidth);
  const chordInputs: GenericChordEdgeInput[] = edges.map((edge) => ({
    edgeId: edge.edgeId,
    fromId: edge.fromUnitId,
    toId: edge.toUnitId,
    tone: detectEdgeTone(edge),
  }));
  return {
    orderedUnits,
    stage,
    geometryByEdgeId: buildRoundTableChordGeometryMap(chordInputs, stage),
  };
}
