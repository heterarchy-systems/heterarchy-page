import type {
  AggregatedTopologyEdge,
  SwarmCubicSegment,
  SwarmEdgeRouteKind,
  SwarmEdgeSegment,
  SwarmTopologyBadge,
  SwarmTopologyEdge,
  SwarmTopologyNode,
  SwarmTopologyPoint,
  SwarmTopologyRect,
} from './swarmTopologyTypes';

export const SWARM_BADGE_HEIGHT_PX = 20;
export const SWARM_MIN_BADGE_CLEARANCE_PX = 22;

const CARD_ANCHOR_OUTSET_PX = 3;
const CARD_CORNER_INSET_PX = 14;
const SPOKE_LANE_OFFSET_PX = 12;
const CHORD_LANE_OFFSET_PX = 11;
const CURVE_OBSTACLE_PAD_PX = 9;
const PEER_CHORD_BOW_CANDIDATES: readonly number[] = [54, 96, 144, 196, 252, 312, 376];

function segmentsToSvgPath(segments: readonly SwarmEdgeSegment[]): string {
  const first = segments[0];
  if (first === undefined) {
    return '';
  }
  const start = first.kind === 'cubic' ? first.p0 : first.from;
  const parts: string[] = [`M ${start.x.toFixed(1)} ${start.y.toFixed(1)}`];
  for (const seg of segments) {
    if (seg.kind === 'cubic') {
      parts.push(
        `C ${seg.p1.x.toFixed(1)} ${seg.p1.y.toFixed(1)}, ${seg.p2.x.toFixed(1)} ${seg.p2.y.toFixed(1)}, ${seg.p3.x.toFixed(1)} ${seg.p3.y.toFixed(1)}`,
      );
    } else {
      parts.push(`L ${seg.to.x.toFixed(1)} ${seg.to.y.toFixed(1)}`);
    }
  }
  return parts.join(' ');
}

function evaluateCubic(seg: SwarmCubicSegment, t: number): SwarmTopologyPoint {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  return {
    x: uuu * seg.p0.x + 3 * uu * t * seg.p1.x + 3 * u * tt * seg.p2.x + ttt * seg.p3.x,
    y: uuu * seg.p0.y + 3 * uu * t * seg.p1.y + 3 * u * tt * seg.p2.y + ttt * seg.p3.y,
  };
}

/** Samples exact points along an edge's Bezier/line segments for mathematical collision testing. */
export function sampleEdgeRoutePoints(
  edge: Pick<SwarmTopologyEdge, 'segments'>,
  stepsPerSegment = 24,
): readonly SwarmTopologyPoint[] {
  const points: SwarmTopologyPoint[] = [];
  for (const seg of edge.segments) {
    for (let i = 0; i <= stepsPerSegment; i += 1) {
      const t = i / stepsPerSegment;
      if (seg.kind === 'cubic') {
        points.push(evaluateCubic(seg, t));
      } else {
        points.push({
          x: seg.from.x + (seg.to.x - seg.from.x) * t,
          y: seg.from.y + (seg.to.y - seg.from.y) * t,
        });
      }
    }
  }
  return points;
}

function normalizeVector(dx: number, dy: number): SwarmTopologyPoint {
  const len = Math.hypot(dx, dy);
  if (len < 1e-4) {
    return { x: 1, y: 0 };
  }
  return { x: dx / len, y: dy / len };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function intersectCardBorder(
  node: SwarmTopologyNode,
  dir: SwarmTopologyPoint,
  normalOffsetPx: number,
): SwarmTopologyPoint {
  const halfW = node.width / 2 + CARD_ANCHOR_OUTSET_PX;
  const halfH = node.height / 2 + CARD_ANCHOR_OUTSET_PX;
  const absX = Math.abs(dir.x);
  const absY = Math.abs(dir.y);
  const tx = absX > 1e-4 ? halfW / absX : Number.POSITIVE_INFINITY;
  const ty = absY > 1e-4 ? halfH / absY : Number.POSITIVE_INFINITY;
  const hitVertical = tx <= ty;
  const dist = Math.min(tx, ty);
  const rawX = node.cx + dir.x * dist;
  const rawY = node.cy + dir.y * dist;
  const nx = -dir.y;
  const ny = dir.x;

  if (hitVertical) {
    const minY = node.y + CARD_CORNER_INSET_PX;
    const maxY = node.y + node.height - CARD_CORNER_INSET_PX;
    const signY = ny >= 0 ? 1 : -1;
    return {
      x: rawX,
      y: clamp(rawY + signY * normalOffsetPx, minY, maxY),
    };
  }
  const minX = node.x + CARD_CORNER_INSET_PX;
  const maxX = node.x + node.width - CARD_CORNER_INSET_PX;
  const signX = nx >= 0 ? 1 : -1;
  return {
    x: clamp(rawX + signX * normalOffsetPx, minX, maxX),
    y: rawY,
  };
}

function pointHitsRect(pt: SwarmTopologyPoint, rect: SwarmTopologyRect, pad: number): boolean {
  return (
    pt.x > rect.x - pad &&
    pt.x < rect.x + rect.width + pad &&
    pt.y > rect.y - pad &&
    pt.y < rect.y + rect.height + pad
  );
}

function segmentIntersectsObstacles(
  seg: SwarmCubicSegment,
  obstacles: readonly SwarmTopologyRect[],
  pad: number,
): boolean {
  if (obstacles.length === 0) {
    return false;
  }
  const steps = 28;
  for (let i = 1; i < steps; i += 1) {
    const pt = evaluateCubic(seg, i / steps);
    for (const rect of obstacles) {
      if (pointHitsRect(pt, rect, pad)) {
        return true;
      }
    }
  }
  return false;
}

function buildSpokeSegment(params: {
  readonly source: SwarmTopologyNode;
  readonly target: SwarmTopologyNode;
  readonly hasReverse: boolean;
  readonly obstacles: readonly SwarmTopologyRect[];
}): { readonly seg: SwarmCubicSegment; readonly anchor: SwarmTopologyPoint } {
  const { source, target, hasReverse, obstacles } = params;
  const dir = normalizeVector(target.cx - source.cx, target.cy - source.cy);
  const normal = { x: -dir.y, y: dir.x };
  const laneShift = hasReverse ? SPOKE_LANE_OFFSET_PX : 0;
  const p0 = intersectCardBorder(source, dir, laneShift);
  const p3 = intersectCardBorder(target, { x: -dir.x, y: -dir.y }, -laneShift);
  const span = Math.hypot(p3.x - p0.x, p3.y - p0.y);
  const baseBends = hasReverse ? [30, 56, 88, 128] : [14, 40, -40, 76, -76];

  let chosen: SwarmCubicSegment | null = null;
  for (const bend of baseBends) {
    const candidate: SwarmCubicSegment = {
      kind: 'cubic',
      p0,
      p1: {
        x: p0.x + dir.x * (span * 0.34) + normal.x * bend,
        y: p0.y + dir.y * (span * 0.34) + normal.y * bend,
      },
      p2: {
        x: p3.x - dir.x * (span * 0.34) + normal.x * bend,
        y: p3.y - dir.y * (span * 0.34) + normal.y * bend,
      },
      p3,
    };
    if (!segmentIntersectsObstacles(candidate, obstacles, CURVE_OBSTACLE_PAD_PX)) {
      chosen = candidate;
      break;
    }
  }
  const finalSeg: SwarmCubicSegment = chosen ?? {
    kind: 'cubic',
    p0,
    p1: {
      x: p0.x + dir.x * (span * 0.34) + normal.x * (hasReverse ? 42 : 16),
      y: p0.y + dir.y * (span * 0.34) + normal.y * (hasReverse ? 42 : 16),
    },
    p2: {
      x: p3.x - dir.x * (span * 0.34) + normal.x * (hasReverse ? 42 : 16),
      y: p3.y - dir.y * (span * 0.34) + normal.y * (hasReverse ? 42 : 16),
    },
    p3,
  };
  const badgeT = hasReverse ? 0.43 : 0.5;
  return { seg: finalSeg, anchor: evaluateCubic(finalSeg, badgeT) };
}

function buildPeerChordSegment(params: {
  readonly source: SwarmTopologyNode;
  readonly target: SwarmTopologyNode;
  readonly hubCenter: SwarmTopologyPoint;
  readonly hasReverse: boolean;
  readonly isCanonicalDirection: boolean;
  readonly obstacles: readonly SwarmTopologyRect[];
}): { readonly seg: SwarmCubicSegment; readonly anchor: SwarmTopologyPoint } {
  const { source, target, hubCenter, hasReverse, isCanonicalDirection, obstacles } = params;
  const chordDir = normalizeVector(target.cx - source.cx, target.cy - source.cy);
  const midX = (source.cx + target.cx) / 2;
  const midY = (source.cy + target.cy) / 2;
  const radialDx = midX - hubCenter.x;
  const radialDy = midY - hubCenter.y;
  const radialLen = Math.hypot(radialDx, radialDy);
  const outward =
    radialLen >= 18
      ? { x: radialDx / radialLen, y: radialDy / radialLen }
      : { x: -chordDir.y, y: chordDir.x };

  const laneExtra = hasReverse ? (isCanonicalDirection ? 0 : 42) : 0;
  const laneSign = hasReverse ? (isCanonicalDirection ? 1 : -1) : 0;
  const outBlendDir = normalizeVector(chordDir.x + outward.x * 0.65, chordDir.y + outward.y * 0.65);
  const inBlendDir = normalizeVector(-chordDir.x + outward.x * 0.65, -chordDir.y + outward.y * 0.65);
  const p0 = intersectCardBorder(source, outBlendDir, laneSign * CHORD_LANE_OFFSET_PX);
  const p3 = intersectCardBorder(target, inBlendDir, -laneSign * CHORD_LANE_OFFSET_PX);

  let chosen: SwarmCubicSegment | null = null;
  for (const baseBow of PEER_CHORD_BOW_CANDIDATES) {
    const bow = baseBow + laneExtra;
    const candidate: SwarmCubicSegment = {
      kind: 'cubic',
      p0,
      p1: {
        x: p0.x + (p3.x - p0.x) * 0.28 + outward.x * bow,
        y: p0.y + (p3.y - p0.y) * 0.28 + outward.y * bow,
      },
      p2: {
        x: p0.x + (p3.x - p0.x) * 0.72 + outward.x * bow,
        y: p0.y + (p3.y - p0.y) * 0.72 + outward.y * bow,
      },
      p3,
    };
    if (!segmentIntersectsObstacles(candidate, obstacles, CURVE_OBSTACLE_PAD_PX)) {
      chosen = candidate;
      break;
    }
  }
  const fallbackBow = 260 + laneExtra;
  const finalSeg: SwarmCubicSegment = chosen ?? {
    kind: 'cubic',
    p0,
    p1: {
      x: p0.x + (p3.x - p0.x) * 0.28 + outward.x * fallbackBow,
      y: p0.y + (p3.y - p0.y) * 0.28 + outward.y * fallbackBow,
    },
    p2: {
      x: p0.x + (p3.x - p0.x) * 0.72 + outward.x * fallbackBow,
      y: p0.y + (p3.y - p0.y) * 0.72 + outward.y * fallbackBow,
    },
    p3,
  };
  const badgeT = hasReverse ? (isCanonicalDirection ? 0.42 : 0.58) : 0.5;
  return { seg: finalSeg, anchor: evaluateCubic(finalSeg, badgeT) };
}

function estimateBadgeWidth(label: string): number {
  return Math.max(26, Math.round(label.length * 6.8 + 14));
}

function formatBadgeLabel(edge: AggregatedTopologyEdge): string {
  if (edge.activeNow && edge.activeSeq !== null) {
    return edge.count > 1
      ? `#${String(edge.activeSeq)} · ${String(edge.count)}`
      : `#${String(edge.activeSeq)}`;
  }
  return String(edge.count);
}

interface MutableBadge {
  readonly edgeKey: string;
  readonly from: string;
  readonly to: string;
  x: number;
  y: number;
  readonly width: number;
  readonly height: number;
  readonly label: string;
  readonly count: number;
  readonly latestSeq: number;
  readonly activeNow: boolean;
  readonly viaAll: boolean;
}

function pushBadgeOutOfRect(badge: MutableBadge, rect: SwarmTopologyRect, pad: number): boolean {
  const left = rect.x - pad;
  const right = rect.x + rect.width + pad;
  const top = rect.y - pad;
  const bottom = rect.y + rect.height + pad;
  const halfW = badge.width / 2;
  const halfH = badge.height / 2;
  if (
    badge.x + halfW <= left ||
    badge.x - halfW >= right ||
    badge.y + halfH <= top ||
    badge.y - halfH >= bottom
  ) {
    return false;
  }
  const pushUp = badge.y + halfH - top;
  const pushDown = bottom - (badge.y - halfH);
  const pushLeft = badge.x + halfW - left;
  const pushRight = right - (badge.x - halfW);
  const minPush = Math.min(pushUp, pushDown, pushLeft, pushRight);
  if (minPush === pushUp) {
    badge.y -= pushUp + 1;
  } else if (minPush === pushDown) {
    badge.y += pushDown + 1;
  } else if (minPush === pushLeft) {
    badge.x -= pushLeft + 1;
  } else {
    badge.x += pushRight + 1;
  }
  return true;
}

function resolveBadgePairOverlap(a: MutableBadge, b: MutableBadge): boolean {
  const minDx = (a.width + b.width) / 2 + 6;
  const minDy = Math.max(SWARM_MIN_BADGE_CLEARANCE_PX, (a.height + b.height) / 2 + 4);
  const dx = Math.abs(a.x - b.x);
  const dy = Math.abs(a.y - b.y);
  if (dx >= minDx || dy >= minDy) {
    return false;
  }
  const overlapX = minDx - dx;
  const overlapY = minDy - dy;
  if (overlapX < overlapY * 0.85) {
    const shiftX = overlapX / 2 + 1;
    const aIsLeft = a.x <= b.x;
    a.x += aIsLeft ? -shiftX : shiftX;
    b.x += aIsLeft ? shiftX : -shiftX;
    return true;
  }
  const shiftY = overlapY / 2 + 1;
  if (a.y <= b.y) {
    a.y -= shiftY;
    b.y += shiftY;
  } else {
    a.y += shiftY;
    b.y -= shiftY;
  }
  return true;
}

function resolveBadgeCollisions(
  badges: readonly MutableBadge[],
  obstacles: readonly SwarmTopologyRect[],
  canvasWidth: number,
  canvasHeight: number,
): void {
  for (let pass = 0; pass < 32; pass += 1) {
    let moved = false;
    for (let i = 0; i < badges.length; i += 1) {
      const a = badges[i];
      if (a === undefined) {
        continue;
      }
      for (let j = i + 1; j < badges.length; j += 1) {
        const b = badges[j];
        if (b !== undefined && resolveBadgePairOverlap(a, b)) {
          moved = true;
        }
      }
      for (const rect of obstacles) {
        if (pushBadgeOutOfRect(a, rect, 6)) {
          moved = true;
        }
      }
      const minX = a.width / 2 + 10;
      const maxX = Math.max(minX, canvasWidth - a.width / 2 - 10);
      const minY = a.height / 2 + 10;
      const maxY = Math.max(minY, canvasHeight - a.height / 2 - 10);
      a.x = clamp(a.x, minX, maxX);
      a.y = clamp(a.y, minY, maxY);
    }
    if (!moved) {
      break;
    }
  }
}

function classifyRouteKind(source: SwarmTopologyNode, target: SwarmTopologyNode): SwarmEdgeRouteKind {
  if (source.isHub) {
    return 'hub_to_peer';
  }
  if (target.isHub) {
    return 'peer_to_hub';
  }
  return 'peer_to_peer';
}

export function buildRoutedRadialEdges(params: {
  readonly resolvableEdges: readonly AggregatedTopologyEdge[];
  readonly nodes: readonly SwarmTopologyNode[];
  readonly nodeById: ReadonlyMap<string, SwarmTopologyNode>;
  readonly hubCenter: SwarmTopologyPoint;
  readonly totalWidth: number;
  readonly totalHeight: number;
}): {
  readonly edges: readonly SwarmTopologyEdge[];
  readonly badges: readonly SwarmTopologyBadge[];
} {
  const edgeKeys = new Set<string>(params.resolvableEdges.map((e) => e.key));
  const allNodeRects: SwarmTopologyRect[] = params.nodes.map((n) => ({
    x: n.x,
    y: n.y,
    width: n.width,
    height: n.height,
  }));

  const builtRoutes: {
    readonly raw: AggregatedTopologyEdge;
    readonly routeKind: SwarmEdgeRouteKind;
    readonly segments: readonly SwarmEdgeSegment[];
    readonly badge: MutableBadge;
  }[] = [];

  for (const raw of params.resolvableEdges) {
    const source = params.nodeById.get(raw.from);
    const target = params.nodeById.get(raw.to);
    if (source === undefined || target === undefined) {
      continue;
    }
    const hasReverse = edgeKeys.has(`${raw.to}->${raw.from}`);
    const routeKind = classifyRouteKind(source, target);
    const intermediateObstacles = params.nodes
      .filter((n) => n.id !== source.id && n.id !== target.id)
      .map((n) => ({ x: n.x, y: n.y, width: n.width, height: n.height }));

    const routed =
      routeKind === 'peer_to_peer'
        ? buildPeerChordSegment({
            source,
            target,
            hubCenter: params.hubCenter,
            hasReverse,
            isCanonicalDirection: source.id.localeCompare(target.id) <= 0,
            obstacles: intermediateObstacles,
          })
        : buildSpokeSegment({
            source,
            target,
            hasReverse,
            obstacles: intermediateObstacles,
          });

    const label = formatBadgeLabel(raw);
    builtRoutes.push({
      raw,
      routeKind,
      segments: [routed.seg],
      badge: {
        edgeKey: raw.key,
        from: raw.from,
        to: raw.to,
        x: routed.anchor.x,
        y: routed.anchor.y,
        width: estimateBadgeWidth(label),
        height: SWARM_BADGE_HEIGHT_PX,
        label,
        count: raw.count,
        latestSeq: raw.latestSeq,
        activeNow: raw.activeNow,
        viaAll: raw.viaAll,
      },
    });
  }

  resolveBadgeCollisions(
    builtRoutes.map((r) => r.badge),
    allNodeRects,
    params.totalWidth,
    params.totalHeight,
  );

  const edges: SwarmTopologyEdge[] = builtRoutes.map((route) => ({
    key: route.raw.key,
    from: route.raw.from,
    to: route.raw.to,
    routeKind: route.routeKind,
    pathD: segmentsToSvgPath(route.segments),
    segments: route.segments,
    count: route.raw.count,
    latestSeq: route.raw.latestSeq,
    activeSeq: route.raw.activeSeq,
    viaAll: route.raw.viaAll,
    activeNow: route.raw.activeNow,
    badge: { ...route.badge },
  }));

  return {
    edges,
    badges: edges.map((e) => e.badge),
  };
}
