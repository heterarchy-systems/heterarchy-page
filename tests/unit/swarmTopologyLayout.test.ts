import { describe, expect, it } from 'vitest';
import {
  SWARM_MIN_BADGE_CLEARANCE_PX,
  computeSwarmTopologyLayout,
  sampleEdgeRoutePoints,
  type SwarmTopologyBadge,
  type SwarmTopologyRect,
} from '../../src/renderer/components/common/swarmTopologyLayout';
import type {
  SwarmBoardMessageView,
  SwarmMemberView,
} from '../../src/renderer/components/types/uiModels';

function makeMember(
  rosterName: string,
  roleKind: SwarmMemberView['roleKind'],
  modelLabel: string,
  state: SwarmMemberView['memberState'] = 'WAITING',
  turnsUsed = 1,
): SwarmMemberView {
  return {
    memberId: `member-${rosterName}`,
    rosterName,
    roleKind,
    profileId: `profile-${rosterName}`,
    modelLabel,
    memberState: state,
    workspaceMode: roleKind === 'WORKER' || roleKind === 'HELPER' ? 'SHARE' : 'INHERIT',
    worktreePath: null,
    committedSeenSeq: 7,
    inflightTargetSeq: 0,
    activeSnapshotId: state === 'WORKING' ? `snap-${rosterName}` : null,
    latestSnapshotId: `snap-${rosterName}`,
    turnsUsed,
  };
}

function makePost(
  sequence: number,
  author: string,
  recipients: readonly string[],
  body: string,
  mentionsAll = false,
): SwarmBoardMessageView {
  return {
    messageId: `msg-${String(sequence)}`,
    sequence,
    authorRosterName: author,
    recipients,
    mentionsAll,
    body,
    submittedAtMs: 1_732_670_400_000 + sequence * 60_000,
  };
}

function pointInsideRect(
  x: number,
  y: number,
  rect: SwarmTopologyRect,
  pad = 0,
): boolean {
  return (
    x > rect.x - pad &&
    x < rect.x + rect.width + pad &&
    y > rect.y - pad &&
    y < rect.y + rect.height + pad
  );
}

function rectsOverlap(a: SwarmTopologyRect, b: SwarmTopologyRect, pad = 0): boolean {
  return !(
    a.x + a.width + pad <= b.x ||
    b.x + b.width + pad <= a.x ||
    a.y + a.height + pad <= b.y ||
    b.y + b.height + pad <= a.y
  );
}

function badgesOverlap(a: SwarmTopologyBadge, b: SwarmTopologyBadge): boolean {
  const dx = Math.abs(a.x - b.x);
  const dy = Math.abs(a.y - b.y);
  return dx < (a.width + b.width) / 2 && dy < (a.height + b.height) / 2;
}

function badgeOverlapsRect(badge: SwarmTopologyBadge, rect: SwarmTopologyRect): boolean {
  const bLeft = badge.x - badge.width / 2;
  const bRight = badge.x + badge.width / 2;
  const bTop = badge.y - badge.height / 2;
  const bBottom = badge.y + badge.height / 2;
  return (
    bRight > rect.x &&
    bLeft < rect.x + rect.width &&
    bBottom > rect.y &&
    bTop < rect.y + rect.height
  );
}

describe('swarmTopologyLayout 2D radial hub & orbital peer constellation', () => {
  it('centers @coordinator hub on #main, distributes peers on a 2D orbit, and routes peer-to-peer chords around cards without collisions', () => {
    const members: readonly SwarmMemberView[] = [
      makeMember('coordinator', 'COORDINATOR', 'claude-opus-5-5 · high', 'WAITING', 2),
      makeMember('worker-1', 'WORKER', 'claude-sonnet-5-5 · high', 'WAITING', 2),
      makeMember('worker-2', 'WORKER', 'claude-sonnet-5-5 · high', 'WAITING', 1),
      makeMember('verifier-1', 'VERIFIER', 'claude-opus-5-5 · high', 'WORKING', 2),
    ];
    const messages: readonly SwarmBoardMessageView[] = [
      makePost(1, 'coordinator', ['worker-1'], 'Implement slice 1'),
      makePost(2, 'coordinator', ['worker-2'], 'Implement slice 2'),
      makePost(3, 'worker-1', ['verifier-1'], '[done] Slice 1 ready for review'),
      makePost(4, 'verifier-1', ['worker-1'], '[fix-needed] Guard null edge case'),
      makePost(5, 'worker-1', ['verifier-1'], '[done] Fixed null guard'),
      makePost(6, 'worker-2', ['verifier-1'], '[done] Slice 2 complete'),
      makePost(7, 'verifier-1', ['coordinator'], '[done] Verification PASS'),
    ];

    const layout = computeSwarmTopologyLayout({
      members,
      allMessages: messages,
      visibleMessages: messages,
      activePost: messages[3],
      expandAll: true,
      hideInactive: false,
    });

    const hub = layout.nodes.find((n) => n.id === 'coordinator');
    const peers = layout.nodes.filter((n) => !n.isHub);
    expect(hub?.isHub).toBe(true);
    expect(hub?.cx).toBe(layout.hubCenter.x);
    expect(hub?.cy).toBe(layout.hubCenter.y);
    expect(layout.orbitRing).not.toBeNull();
    expect(peers).toHaveLength(3);

    // True 2D constellation (peers span multiple distinct X and Y positions around the center hub)
    const distinctPeerX = new Set(peers.map((p) => Math.round(p.cx / 10)));
    const distinctPeerY = new Set(peers.map((p) => Math.round(p.cy / 10)));
    expect(distinctPeerX.size).toBeGreaterThanOrEqual(2);
    expect(distinctPeerY.size).toBeGreaterThanOrEqual(2);

    // Zero pairwise node card overlaps
    for (let i = 0; i < layout.nodes.length; i += 1) {
      const a = layout.nodes[i];
      if (a === undefined) continue;
      for (let j = i + 1; j < layout.nodes.length; j += 1) {
        const b = layout.nodes[j];
        if (b === undefined) continue;
        expect(rectsOverlap(a, b, 24)).toBe(false);
      }
    }

    // Peer-to-peer chords route cleanly around hub and all intermediate peer cards
    const p2pForward = layout.edges.find((e) => e.from === 'worker-1' && e.to === 'verifier-1');
    const p2pReturn = layout.edges.find((e) => e.from === 'verifier-1' && e.to === 'worker-1');
    expect(p2pForward?.routeKind).toBe('peer_to_peer');
    expect(p2pReturn?.routeKind).toBe('peer_to_peer');

    for (const edge of layout.edges) {
      const otherCards = layout.nodes.filter((n) => n.id !== edge.from && n.id !== edge.to);
      const pts = sampleEdgeRoutePoints(edge, 28);
      for (const pt of pts.slice(1, -1)) {
        for (const card of otherCards) {
          expect(pointInsideRect(pt.x, pt.y, card, 4)).toBe(false);
        }
      }
    }
  });

  it('guarantees zero pairwise badge overlap and zero node-rect overlap across 5 orbital peers with bidirectional hub & peer mentions', () => {
    const members: readonly SwarmMemberView[] = [
      makeMember('coordinator', 'COORDINATOR', 'claude-opus-5-5 · high', 'WAITING', 2),
      makeMember('worker-1', 'WORKER', 'claude-sonnet-5-5 · high', 'WAITING', 1),
      makeMember('worker-2', 'WORKER', 'claude-sonnet-5-5 · high', 'WAITING', 1),
      makeMember('helper-1', 'HELPER', 'gemini-4-argon · high', 'WORKING', 1),
      makeMember('worker-3', 'WORKER', 'claude-sonnet-5-5 · high', 'WAITING', 1),
      makeMember('verifier-1', 'VERIFIER', 'claude-opus-5-5 · high', 'WAITING', 1),
    ];
    const messages: readonly SwarmBoardMessageView[] = [
      makePost(1, 'coordinator', ['worker-1'], 'W1 brief'),
      makePost(2, 'coordinator', ['worker-2'], 'W2 brief'),
      makePost(3, 'coordinator', ['helper-1'], 'H1 brief'),
      makePost(4, 'coordinator', ['worker-3'], 'W3 brief'),
      makePost(5, 'worker-1', ['coordinator'], 'W1 done'),
      makePost(6, 'worker-2', ['coordinator'], 'W2 done'),
      makePost(7, 'helper-1', ['worker-1'], 'H1 handoff'),
      makePost(8, 'worker-3', ['verifier-1'], 'W3 ready'),
      makePost(9, 'coordinator', ['verifier-1'], 'Verify all'),
      makePost(10, 'verifier-1', ['coordinator'], 'Verified'),
    ];

    const layout = computeSwarmTopologyLayout({
      members,
      allMessages: messages,
      visibleMessages: messages,
      activePost: messages[9],
      expandAll: true,
      hideInactive: false,
    });

    expect(layout.badges.length).toBe(10);

    for (let i = 0; i < layout.badges.length; i += 1) {
      const a = layout.badges[i];
      if (a === undefined) continue;
      for (let j = i + 1; j < layout.badges.length; j += 1) {
        const b = layout.badges[j];
        if (b === undefined) continue;
        expect(badgesOverlap(a, b)).toBe(false);
        const horizClose = Math.abs(a.x - b.x) < (a.width + b.width) / 2;
        if (horizClose) {
          expect(Math.abs(a.y - b.y)).toBeGreaterThanOrEqual(SWARM_MIN_BADGE_CLEARANCE_PX);
        }
      }
      for (const node of layout.nodes) {
        expect(badgeOverlapsRect(a, node)).toBe(false);
      }
    }

    const helperNode = layout.nodes.find((n) => n.id === 'helper-1');
    expect(helperNode?.roleKind).toBe('HELPER');
    expect(helperNode?.roleBadgeLabel).toBe('Helper');
  });
});
