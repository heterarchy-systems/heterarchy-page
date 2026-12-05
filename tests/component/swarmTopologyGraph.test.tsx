import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SwarmTopologyGraph } from '../../src/renderer/components/common/SwarmTopologyGraph';
import type {
  SwarmBoardMessageView,
  SwarmMemberView,
  SwarmRunView,
} from '../../src/renderer/components/types/uiModels';

function makeMember(
  rosterName: string,
  roleKind: SwarmMemberView['roleKind'],
  modelLabel: string,
  state: SwarmMemberView['memberState'],
  turnsUsed: number,
): SwarmMemberView {
  return {
    memberId: `mem-${rosterName}`,
    rosterName,
    roleKind,
    profileId: `prof-${rosterName}`,
    modelLabel,
    memberState: state,
    workspaceMode: roleKind === 'WORKER' ? 'SHARE' : 'INHERIT',
    worktreePath: null,
    committedSeenSeq: 32,
    inflightTargetSeq: 0,
    activeSnapshotId: state === 'WORKING' ? `snap-${rosterName}` : null,
    latestSnapshotId: `snap-${rosterName}`,
    turnsUsed,
  };
}

function makeSwarmFixture(): SwarmRunView {
  const members: readonly SwarmMemberView[] = [
    makeMember('coordinator', 'COORDINATOR', 'claude-opus-5-5 · high', 'WAITING', 2),
    makeMember('worker-1', 'WORKER', 'claude-sonnet-5-5 · high', 'WAITING', 1),
    makeMember('verifier-1', 'VERIFIER', 'claude-opus-5-5 · high', 'WORKING', 1),
  ];
  const messages: readonly SwarmBoardMessageView[] = [
    {
      messageId: 'm-1',
      sequence: 30,
      authorRosterName: 'coordinator',
      recipients: ['worker-1'],
      mentionsAll: false,
      body: 'Worker-1 please implement parser refactor.',
      submittedAtMs: 1_732_670_400_000,
    },
    {
      messageId: 'm-2',
      sequence: 31,
      authorRosterName: 'worker-1',
      recipients: ['verifier-1'],
      mentionsAll: false,
      body: 'Completed parser refactor with unit tests.',
      submittedAtMs: 1_732_670_460_000,
    },
    {
      messageId: 'm-3',
      sequence: 32,
      authorRosterName: 'verifier-1',
      recipients: ['coordinator'],
      mentionsAll: false,
      body: 'Verified parser diff and gates: PASS.',
      submittedAtMs: 1_732_670_520_000,
    },
  ];
  return {
    swarmRunId: 'run-topo-1',
    workspaceId: 'ws-1',
    title: 'Autonomous Swarm Topology Test',
    state: 'ACTIVE',
    requiredVerifierQuorum: 1,
    totalTurnsUsed: 4,
    maxTotalTurns: 16,
    committedSeenWatermark: 32,
    members,
    messages,
    verdicts: [],
    convergedCommitOid: null,
    convergedTreeBlake3Hex: null,
    convergedDiffDigestHex: null,
    settlementId: null,
    settledFileCount: null,
    outboxSequence: null,
    timestampMs: 1_732_670_400_000,
  };
}

describe('SwarmTopologyGraph Studio radial constellation interactions', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders radial hub & orbital peer constellation, updates active message preview on scrub, and jumps to member stream on click', async () => {
    const user = userEvent.setup();
    const onSelectMember = vi.fn();
    const onOpenMemberStream = vi.fn();
    const swarm = makeSwarmFixture();

    render(
      <SwarmTopologyGraph
        swarm={swarm}
        mode="studio"
        selectedMemberId="mem-coordinator"
        onSelectMember={onSelectMember}
        onOpenMemberStream={onOpenMemberStream}
      />,
    );

    // Accessible graph, orbital guide, hub badge, maximally expanded default Studio height, and controls preserved
    expect(screen.getByRole('img', { name: 'Swarm 멘션 그래프' })).toBeTruthy();
    const viewport = screen.getByTestId('swarm-topology-viewport');
    expect(viewport.style.height).toBe('720px');
    const heightToggle = screen.getByTestId('swarm-graph-height-toggle');
    expect(heightToggle.textContent).toBe('기본 높이');
    await user.click(heightToggle);
    expect(viewport.style.height).toBe('360px');
    expect(heightToggle.textContent).toBe('상하 확장');
    await user.click(heightToggle);
    expect(viewport.style.height).toBe('720px');
    expect(screen.getByTestId('swarm-orbit-guide')).toBeTruthy();
    expect(screen.getByTestId('swarm-hub-shared-board-badge').textContent).toContain('#main 공유 보드');
    expect(screen.getByTestId('swarm-topology-node-coordinator').getAttribute('data-node-hub')).toBe('true');
    expect(screen.getByTestId('swarm-topology-node-worker-1').getAttribute('data-node-hub')).toBe('false');
    expect(
      screen.getByTestId('swarm-topology-edge-worker-1-verifier-1').getAttribute('data-route-kind'),
    ).toBe('peer_to_peer');

    const scrubber = screen.getByLabelText('재생 위치 조절');
    expect(screen.getByLabelText('처음으로 이동')).toBeTruthy();
    expect(screen.getByLabelText('비활성 숨기기')).toBeTruthy();
    expect(screen.getByLabelText('@all 펼치기')).toBeTruthy();

    // Rich card telemetry renders model labels, turns, and running outline on WORKING node
    expect(screen.getAllByText('claude-opus-5-5 · high').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('claude-sonnet-5-5 · high')).toBeTruthy();
    expect(screen.getByTestId('swarm-node-running-outline-verifier-1')).toBeTruthy();

    // Latest message (#32) is shown in the inspector strip initially
    const inspector = screen.getByTestId('swarm-topology-inspector');
    expect(inspector.textContent).toContain('#32');
    expect(inspector.textContent).toContain('Verified parser diff and gates: PASS.');

    // Scrubbing to step 1 updates the inspector to #30
    fireEvent.change(scrubber, { target: { value: '1' } });
    expect(inspector.textContent).toContain('#30');
    expect(inspector.textContent).toContain('Worker-1 please implement parser refactor.');

    // Clicking @verifier-1 card selects it and "실시간 스트림 보기" jumps to its stream
    await user.click(screen.getByTestId('swarm-topology-node-verifier-1'));
    expect(onSelectMember).toHaveBeenCalledWith(
      expect.objectContaining({ memberId: 'mem-verifier-1', rosterName: 'verifier-1' }),
    );
    await user.click(screen.getByTestId('swarm-topology-open-stream-btn'));
    expect(onOpenMemberStream).toHaveBeenCalledWith(
      expect.objectContaining({ memberId: 'mem-verifier-1', rosterName: 'verifier-1' }),
    );

    // Zoom controls update zoom percent cleanly
    await user.click(screen.getByLabelText('Swarm 그래프 확대'));
    expect(screen.getByTestId('swarm-topology-stage').getAttribute('data-zoom-percent')).toBe('115');
    await user.click(screen.getByLabelText('Swarm 그래프 배율 초기화'));
    expect(screen.getByTestId('swarm-topology-stage').getAttribute('data-zoom-percent')).toBe('100');
  });
});
