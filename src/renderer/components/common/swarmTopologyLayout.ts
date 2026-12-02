import type {
  SwarmBoardMessageView,
  SwarmMemberView,
} from '../types/uiModels';
import {
  SWARM_BADGE_HEIGHT_PX,
  SWARM_MIN_BADGE_CLEARANCE_PX,
  buildRoutedRadialEdges,
  sampleEdgeRoutePoints,
} from './swarmTopologyRouting';
import { resolveSwarmMemberDisplayState } from './swarmStateLabels';
import type {
  AggregatedTopologyEdge,
  ComputeSwarmTopologyParams,
  SwarmNodeRoleGroup,
  SwarmOrbitRing,
  SwarmTopologyLayout,
  SwarmTopologyNode,
  SwarmTopologyRect,
} from './swarmTopologyTypes';

export { SWARM_BADGE_HEIGHT_PX, SWARM_MIN_BADGE_CLEARANCE_PX, sampleEdgeRoutePoints };
export type {
  AggregatedTopologyEdge,
  ComputeSwarmTopologyParams,
  SwarmCubicSegment,
  SwarmEdgeRouteKind,
  SwarmEdgeSegment,
  SwarmLineSegment,
  SwarmNodeRoleGroup,
  SwarmOrbitRing,
  SwarmTopologyBadge,
  SwarmTopologyEdge,
  SwarmTopologyLayout,
  SwarmTopologyNode,
  SwarmTopologyPoint,
  SwarmTopologyRect,
} from './swarmTopologyTypes';

export const SWARM_HUB_WIDTH_PX = 256;
export const SWARM_HUB_HEIGHT_PX = 92;
export const SWARM_PEER_WIDTH_PX = 232;
export const SWARM_PEER_HEIGHT_PX = 84;
export const SWARM_MIN_PEER_GAP_X_PX = 34;
export const SWARM_MIN_PEER_GAP_Y_PX = 28;
export const SWARM_MIN_HUB_CLEARANCE_PX = 56;
export const SWARM_CANVAS_PAD_PX = 88;

export function formatSwarmMessageTime(ms: number): string {
  const date = new Date(ms);
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export function inferSwarmRoleKind(
  name: string,
  member: SwarmMemberView | undefined,
): SwarmNodeRoleGroup {
  if (member !== undefined) {
    return member.roleKind;
  }
  const lower = name.toLowerCase();
  if (lower.includes('coord')) {
    return 'COORDINATOR';
  }
  if (
    lower.includes('verif') ||
    lower.includes('review') ||
    lower.includes('audit') ||
    lower.includes('sol')
  ) {
    return 'VERIFIER';
  }
  if (lower.includes('helper')) {
    return 'HELPER';
  }
  if (lower.includes('monitor')) {
    return 'MONITOR';
  }
  return 'WORKER';
}

function roleBadgeText(roleKind: SwarmMemberView['roleKind']): string {
  switch (roleKind) {
    case 'COORDINATOR':
      return 'Coordinator';
    case 'VERIFIER':
      return 'Verifier';
    case 'HELPER':
      return 'Helper';
    case 'MONITOR':
      return 'Monitor';
    case 'WORKER':
      return 'Worker';
  }
}

function peerSortWeight(roleKind: SwarmMemberView['roleKind']): number {
  switch (roleKind) {
    case 'WORKER':
      return 0;
    case 'HELPER':
      return 1;
    case 'VERIFIER':
      return 2;
    case 'MONITOR':
      return 3;
    case 'COORDINATOR':
      return 4;
  }
}

function collectVisibleEdgeAggregates(params: {
  readonly members: readonly SwarmMemberView[];
  readonly visibleMessages: readonly SwarmBoardMessageView[];
  readonly activePost: SwarmBoardMessageView | undefined;
  readonly expandAll: boolean;
}): {
  readonly edges: readonly AggregatedTopologyEdge[];
  readonly activeParticipants: ReadonlySet<string>;
} {
  const activeParticipants = new Set<string>();
  const edgeMap = new Map<string, AggregatedTopologyEdge>();

  for (const post of params.visibleMessages) {
    if (post.mentionsAll && !params.expandAll) {
      continue;
    }
    if (post.authorRosterName.length > 0 && post.authorRosterName !== 'System') {
      activeParticipants.add(post.authorRosterName);
    }
    const targets =
      post.recipients.length > 0
        ? post.recipients
        : post.mentionsAll
          ? params.members
              .filter((m) => m.rosterName !== post.authorRosterName)
              .map((m) => m.rosterName)
          : [];
    const isCurrentPost =
      params.activePost !== undefined && post.sequence === params.activePost.sequence;
    for (const target of targets) {
      if (target.length === 0 || target === post.authorRosterName) {
        continue;
      }
      activeParticipants.add(target);
      const key = `${post.authorRosterName}->${target}`;
      const existing = edgeMap.get(key);
      if (existing !== undefined) {
        existing.count += 1;
        existing.latestSeq = Math.max(existing.latestSeq, post.sequence);
        if (post.mentionsAll) {
          existing.viaAll = true;
        }
        if (isCurrentPost) {
          existing.activeNow = true;
          existing.activeSeq = post.sequence;
        }
      } else {
        edgeMap.set(key, {
          key,
          from: post.authorRosterName,
          to: target,
          count: 1,
          latestSeq: post.sequence,
          activeSeq: isCurrentPost ? post.sequence : null,
          viaAll: post.mentionsAll,
          activeNow: isCurrentPost,
        });
      }
    }
  }

  return { edges: [...edgeMap.values()], activeParticipants };
}

function collectVisibleRosterNames(params: {
  readonly members: readonly SwarmMemberView[];
  readonly allMessages: readonly SwarmBoardMessageView[];
  readonly activeParticipants: ReadonlySet<string>;
  readonly hideInactive: boolean;
  readonly memberByName: ReadonlyMap<string, SwarmMemberView>;
}): {
  readonly hubName: string | null;
  readonly peerNames: readonly string[];
} {
  const nameSet = new Set<string>(params.members.map((m) => m.rosterName));
  for (const post of params.allMessages) {
    if (post.authorRosterName.length > 0 && post.authorRosterName !== 'System') {
      nameSet.add(post.authorRosterName);
    }
    for (const recipient of post.recipients) {
      if (recipient.length > 0) {
        nameSet.add(recipient);
      }
    }
  }

  const visibleNames: string[] = [];
  for (const name of nameSet) {
    if (
      params.hideInactive &&
      params.activeParticipants.size > 0 &&
      !params.activeParticipants.has(name)
    ) {
      continue;
    }
    visibleNames.push(name);
  }

  const hubName =
    visibleNames.find(
      (name) => inferSwarmRoleKind(name, params.memberByName.get(name)) === 'COORDINATOR',
    ) ?? null;

  const peerNames = visibleNames
    .filter((name) => name !== hubName)
    .sort((a, b) => {
      const roleDiff =
        peerSortWeight(inferSwarmRoleKind(a, params.memberByName.get(a))) -
        peerSortWeight(inferSwarmRoleKind(b, params.memberByName.get(b)));
      return roleDiff !== 0 ? roleDiff : a.localeCompare(b);
    });

  return { hubName, peerNames };
}

function resolveOrbitStartAngle(peerCount: number): number {
  if (peerCount === 1) {
    return 0;
  }
  if (peerCount === 2) {
    return -Math.PI / 5;
  }
  if (peerCount === 4) {
    return -Math.PI * 0.75;
  }
  return -Math.PI / 2;
}

function rectsViolateClearance(
  a: SwarmTopologyRect,
  b: SwarmTopologyRect,
  minGapX: number,
  minGapY: number,
): boolean {
  const separatedX = a.x + a.width + minGapX <= b.x || b.x + b.width + minGapX <= a.x;
  const separatedY = a.y + a.height + minGapY <= b.y || b.y + b.height + minGapY <= a.y;
  return !separatedX && !separatedY;
}

function computeSafeOrbitRadii(
  peerAngles: readonly number[],
  hasHub: boolean,
): { readonly rx: number; readonly ry: number } {
  const peerCount = peerAngles.length;
  if (peerCount === 0) {
    return { rx: 0, ry: 0 };
  }
  let rx = Math.max(310, Math.round(270 + peerCount * 22));
  let ry = Math.max(185, Math.round(160 + peerCount * 18));
  const hubRect: SwarmTopologyRect = {
    x: -SWARM_HUB_WIDTH_PX / 2,
    y: -SWARM_HUB_HEIGHT_PX / 2,
    width: SWARM_HUB_WIDTH_PX,
    height: SWARM_HUB_HEIGHT_PX,
  };

  for (let step = 0; step < 48; step += 1) {
    const peerRects: SwarmTopologyRect[] = peerAngles.map((angle) => ({
      x: Math.cos(angle) * rx - SWARM_PEER_WIDTH_PX / 2,
      y: Math.sin(angle) * ry - SWARM_PEER_HEIGHT_PX / 2,
      width: SWARM_PEER_WIDTH_PX,
      height: SWARM_PEER_HEIGHT_PX,
    }));

    let collision = false;
    for (let i = 0; i < peerRects.length; i += 1) {
      const a = peerRects[i];
      if (a === undefined) continue;
      if (
        hasHub &&
        rectsViolateClearance(
          a,
          hubRect,
          SWARM_MIN_HUB_CLEARANCE_PX,
          SWARM_MIN_HUB_CLEARANCE_PX,
        )
      ) {
        collision = true;
        break;
      }
      for (let j = i + 1; j < peerRects.length; j += 1) {
        const b = peerRects[j];
        if (
          b !== undefined &&
          rectsViolateClearance(a, b, SWARM_MIN_PEER_GAP_X_PX, SWARM_MIN_PEER_GAP_Y_PX)
        ) {
          collision = true;
          break;
        }
      }
      if (collision) break;
    }

    if (!collision) {
      break;
    }
    rx += 26;
    ry += 20;
  }

  return { rx, ry };
}

function resolveTopologyNodeStateLabel(
  member: SwarmMemberView | null,
  isRunCompleted: boolean,
): SwarmTopologyNode['stateLabel'] {
  if (member === null) {
    return 'STANDBY';
  }
  return resolveSwarmMemberDisplayState(member.memberState, isRunCompleted);
}

function buildRadialNode(params: {
  readonly id: string;
  readonly isHub: boolean;
  readonly orbitAngleRad: number | null;
  readonly cx: number;
  readonly cy: number;
  readonly member: SwarmMemberView | null;
  readonly activeParticipants: ReadonlySet<string>;
  readonly activePost: SwarmBoardMessageView | undefined;
  readonly isRunCompleted: boolean;
}): SwarmTopologyNode {
  const {
    id,
    isHub,
    orbitAngleRad,
    cx,
    cy,
    member,
    activeParticipants,
    activePost,
    isRunCompleted,
  } = params;
  const width = isHub ? SWARM_HUB_WIDTH_PX : SWARM_PEER_WIDTH_PX;
  const height = isHub ? SWARM_HUB_HEIGHT_PX : SWARM_PEER_HEIGHT_PX;
  const roleKind = inferSwarmRoleKind(id, member ?? undefined);
  const rawState = member?.memberState;
  const isWorking = !isRunCompleted && (rawState === 'WORKING' || rawState === 'WAKE_QUEUED');
  const isFocus =
    activePost !== undefined &&
    (activePost.authorRosterName === id || activePost.recipients.includes(id));

  return {
    id,
    isHub,
    orbitAngleRad,
    x: Math.round(cx - width / 2),
    y: Math.round(cy - height / 2),
    cx: Math.round(cx),
    cy: Math.round(cy),
    width,
    height,
    roleKind,
    roleBadgeLabel: roleBadgeText(roleKind),
    stateLabel: resolveTopologyNodeStateLabel(member, isRunCompleted),
    isWorking,
    isActiveParticipant: activeParticipants.has(id),
    isFocus,
    modelLabel: member?.modelLabel ?? roleBadgeText(roleKind),
    turnsUsed: member?.turnsUsed ?? 0,
    workspaceMode: member?.workspaceMode ?? null,
    member,
  };
}

/**
 * Computes a true Non-DAG 2D Radial Hub & Orbital Peer Constellation layout:
 * - Centers `@coordinator` (`#main` Shared Board hub) at `(cx, cy)`
 * - Distributes recruited peers around a balanced 2D orbital ellipse with guaranteed card clearance
 * - Routes bidirectional spokes & outward-arched peer-to-peer chords without slicing any card
 */
export function computeSwarmTopologyLayout(
  params: ComputeSwarmTopologyParams,
): SwarmTopologyLayout {
  const memberByName = new Map<string, SwarmMemberView>(
    params.members.map((m) => [m.rosterName, m]),
  );
  const { edges: rawEdges, activeParticipants } = collectVisibleEdgeAggregates({
    members: params.members,
    visibleMessages: params.visibleMessages,
    activePost: params.activePost,
    expandAll: params.expandAll,
  });
  const { hubName, peerNames } = collectVisibleRosterNames({
    members: params.members,
    allMessages: params.allMessages,
    activeParticipants,
    hideInactive: params.hideInactive,
    memberByName,
  });

  const peerCount = peerNames.length;
  const startAngle = resolveOrbitStartAngle(peerCount);
  const peerAngles = peerNames.map((_, idx) => startAngle + (Math.PI * 2 * idx) / peerCount);
  const { rx, ry } = computeSafeOrbitRadii(peerAngles, hubName !== null);

  const halfSpanX =
    peerCount > 0 ? rx + SWARM_PEER_WIDTH_PX / 2 : SWARM_HUB_WIDTH_PX / 2;
  const halfSpanY =
    peerCount > 0 ? ry + SWARM_PEER_HEIGHT_PX / 2 : SWARM_HUB_HEIGHT_PX / 2;
  const extraChordMargin = peerCount >= 2 ? 72 : 0;
  const hubCx = Math.round(SWARM_CANVAS_PAD_PX + extraChordMargin + halfSpanX);
  const hubCy = Math.round(SWARM_CANVAS_PAD_PX + extraChordMargin + halfSpanY);
  const totalWidth = Math.max(420, hubCx * 2);
  const totalHeight = Math.max(260, hubCy * 2);

  const isRunCompleted = params.isRunCompleted === true;
  const nodes: SwarmTopologyNode[] = [];
  if (hubName !== null) {
    nodes.push(
      buildRadialNode({
        id: hubName,
        isHub: true,
        orbitAngleRad: null,
        cx: hubCx,
        cy: hubCy,
        member: memberByName.get(hubName) ?? null,
        activeParticipants,
        activePost: params.activePost,
        isRunCompleted,
      }),
    );
  }

  peerNames.forEach((name, idx) => {
    const angle = peerAngles[idx] ?? 0;
    nodes.push(
      buildRadialNode({
        id: name,
        isHub: false,
        orbitAngleRad: angle,
        cx: hubCx + Math.cos(angle) * rx,
        cy: hubCy + Math.sin(angle) * ry,
        member: memberByName.get(name) ?? null,
        activeParticipants,
        activePost: params.activePost,
        isRunCompleted,
      }),
    );
  });

  const nodeById = new Map<string, SwarmTopologyNode>(nodes.map((n) => [n.id, n]));
  const resolvableEdges = rawEdges.filter((e) => nodeById.has(e.from) && nodeById.has(e.to));
  const routed = buildRoutedRadialEdges({
    resolvableEdges,
    nodes,
    nodeById,
    hubCenter: { x: hubCx, y: hubCy },
    totalWidth,
    totalHeight,
  });

  const orbitRing: SwarmOrbitRing | null =
    peerCount > 0 ? { cx: hubCx, cy: hubCy, rx, ry } : null;

  return {
    totalWidth,
    totalHeight,
    hubCenter: { x: hubCx, y: hubCy },
    orbitRing,
    nodes,
    edges: routed.edges,
    badges: routed.badges,
    activeParticipants,
  };
}
