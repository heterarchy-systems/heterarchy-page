import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  parseLocationId,
  parseLocationRevision,
  parseProfileId,
  parseScopeRevision,
  parseSnapshotId,
  parseSwarmBoardSeq,
  parseSwarmChannelId,
  parseSwarmMemberId,
  parseSwarmRevision,
  parseSwarmRunId,
  parseWorkspaceId,
  parseWorkspaceRevision,
} from '../../src/shared/ids';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { runComposerSwarm } from '../../src/renderer/api/runComposerSwarm';
import type { ConsoleLaunchSwarmRequest, SwarmMember, SwarmRun } from '../../src/renderer/api/types';
import {
  buildPriorContextAndOutputsForReusedNodes,
  computeDagNodeRerunPlan,
  settleRerunPlanAgainstOutputs,
} from '../../src/renderer/components/center/dagNodeRerunPlan';
import { DagNodeExecutionWorkspace } from '../../src/renderer/components/center/DagNodeExecutionWorkspace';
import {
  DagStudioStageGraph,
  type DagNodeVerdictView,
  type EffectiveDagNodeStatus,
} from '../../src/renderer/components/center/DagStudioStageGraph';
import type { DagEdgeView, DagNodeView } from '../../src/renderer/components/types/uiModels';
import type { WaveProjectedMemberMeta } from '../../src/renderer/components/center/waveDagProjection';

afterEach(() => {
  cleanup();
});

function makeDiamondNodes(overrides?: {
  readonly w1Status?: DagNodeView['status'];
  readonly w1Lifecycle?: DagNodeView['lifecycle'];
  readonly w2Status?: DagNodeView['status'];
  readonly w2Lifecycle?: DagNodeView['lifecycle'];
}): {
  readonly nodes: readonly DagNodeView[];
  readonly edges: readonly DagEdgeView[];
  readonly memberByNodeId: ReadonlyMap<string, WaveProjectedMemberMeta>;
} {
  const nodes: readonly DagNodeView[] = [
    {
      nodeId: 'node-coord',
      ordinal: 1,
      title: '@coordinator · 설계·조율',
      objective: 'Split work',
      acceptance: [],
      lifecycle: 'completed',
      lifecycleReason: null,
      status: 'completed',
      waitingOn: [],
      revision: 1,
      evidenceCount: 1,
      snapshotId: 'snap-coord',
    },
    {
      nodeId: 'node-w1',
      ordinal: 2,
      title: '@worker-1 · 구현 A',
      objective: 'Build module A',
      acceptance: [],
      lifecycle: overrides?.w1Lifecycle ?? 'completed',
      lifecycleReason: null,
      status: overrides?.w1Status ?? 'completed',
      waitingOn: ['node-coord'],
      revision: 1,
      evidenceCount: 1,
      snapshotId: 'snap-w1',
    },
    {
      nodeId: 'node-w2',
      ordinal: 3,
      title: '@worker-2 · 구현 B',
      objective: 'Build module B',
      acceptance: [],
      lifecycle: overrides?.w2Lifecycle ?? 'completed',
      lifecycleReason: null,
      status: overrides?.w2Status ?? 'completed',
      waitingOn: ['node-coord'],
      revision: 1,
      evidenceCount: 1,
      snapshotId: 'snap-w2',
    },
    {
      nodeId: 'node-verifier',
      ordinal: 4,
      title: '@verifier · 검증',
      objective: 'Verify A and B',
      acceptance: [],
      lifecycle: 'completed',
      lifecycleReason: null,
      status: 'completed',
      waitingOn: ['node-w1', 'node-w2'],
      revision: 1,
      evidenceCount: 1,
      snapshotId: 'snap-verifier',
    },
  ];
  const edges: readonly DagEdgeView[] = [
    { upstream: 'node-coord', downstream: 'node-w1' },
    { upstream: 'node-coord', downstream: 'node-w2' },
    { upstream: 'node-w1', downstream: 'node-verifier' },
    { upstream: 'node-w2', downstream: 'node-verifier' },
  ];
  const memberByNodeId = new Map<string, WaveProjectedMemberMeta>([
    [
      'node-coord',
      {
        memberId: 'node-coord',
        handle: '@coordinator',
        roleKind: 'COORDINATOR',
        waveIndex: 0,
        snapshotId: 'snap-coord',
        snapshotFilter: undefined,
        output: 'Coordinator architecture plan',
        detail: undefined,
      },
    ],
    [
      'node-w1',
      {
        memberId: 'node-w1',
        handle: '@worker-1',
        roleKind: 'WORKER',
        waveIndex: 1,
        snapshotId: 'snap-w1',
        snapshotFilter: undefined,
        output: 'Worker 1 verified deliverable',
        detail: undefined,
      },
    ],
    [
      'node-w2',
      {
        memberId: 'node-w2',
        handle: '@worker-2',
        roleKind: 'WORKER',
        waveIndex: 1,
        snapshotId: 'snap-w2',
        snapshotFilter: undefined,
        output: 'Worker 2 initial deliverable',
        detail: undefined,
      },
    ],
    [
      'node-verifier',
      {
        memberId: 'node-verifier',
        handle: '@verifier',
        roleKind: 'VERIFIER',
        waveIndex: 2,
        snapshotId: 'snap-verifier',
        snapshotFilter: undefined,
        output: 'Verifier report',
        detail: undefined,
      },
    ],
  ]);
  return { nodes, edges, memberByNodeId };
}

function makeVerdict(status: EffectiveDagNodeStatus): DagNodeVerdictView {
  return {
    status,
    label: status === 'verified' ? '검증 완료' : status === 'running' ? '실행 중' : '실패',
    shortLabel: status,
    badgeClass: 'bg-[var(--success-soft)] text-[var(--success)]',
    dotClass: 'bg-[var(--success)]',
    accentVar: 'var(--success)',
  };
}

describe('Round 34 Part 2 — DAG rerun from any selected node', () => {
  it('computes exact downstream closure: Stage 2 @worker-2 reruns @worker-2 + @verifier while reusing @coordinator and verified sibling @worker-1', () => {
    const { nodes, edges, memberByNodeId } = makeDiamondNodes();

    const fromCoord = computeDagNodeRerunPlan({
      nodes,
      edges,
      targetWaveIndex: 0,
      targetNodeId: 'node-coord',
      memberByNodeId,
    });
    expect(fromCoord.effectiveStartWaveIndex).toBe(0);
    expect([...fromCoord.nodesToRerun].sort()).toEqual([
      'node-coord',
      'node-verifier',
      'node-w1',
      'node-w2',
    ]);
    expect(fromCoord.reusedNodeIds.size).toBe(0);

    const fromWorker2 = computeDagNodeRerunPlan({
      nodes,
      edges,
      targetWaveIndex: 1,
      targetNodeId: 'node-w2',
      memberByNodeId,
    });
    expect(fromWorker2.effectiveStartWaveIndex).toBe(1);
    expect([...fromWorker2.nodesToRerun].sort()).toEqual(['node-verifier', 'node-w2']);
    expect([...fromWorker2.reusedNodeIds].sort()).toEqual(['node-coord', 'node-w1']);
    expect([...fromWorker2.reusedRosterNames].sort()).toEqual(['coordinator', 'worker-1']);

    const ctx = buildPriorContextAndOutputsForReusedNodes({
      nodes,
      edges,
      reusedNodeIds: fromWorker2.reusedNodeIds,
      memberByNodeId,
    });
    expect(ctx.priorWaveContext).toContain('Coordinator architecture plan');
    expect(ctx.priorWaveContext).toContain('Worker 1 verified deliverable');
    expect(ctx.priorWaveContext).not.toContain('Worker 2 initial deliverable');
    expect(ctx.reusedOutputsByRosterName.get('coordinator')).toContain('Coordinator architecture plan');
    expect(ctx.reusedOutputsByRosterName.get('worker-1')).toContain('Worker 1 verified deliverable');

    const fromVerifier = computeDagNodeRerunPlan({
      nodes,
      edges,
      targetWaveIndex: 2,
      targetNodeId: 'node-verifier',
      memberByNodeId,
    });
    expect(fromVerifier.effectiveStartWaveIndex).toBe(2);
    expect([...fromVerifier.nodesToRerun]).toEqual(['node-verifier']);
    expect([...fromVerifier.reusedRosterNames].sort()).toEqual([
      'coordinator',
      'worker-1',
      'worker-2',
    ]);
  });

  it('never falsely marks an unverified/failed sibling node as reused when rerunning another Stage 2 node', () => {
    const { nodes, edges, memberByNodeId } = makeDiamondNodes({
      w1Status: 'failed',
      w1Lifecycle: 'failed',
    });

    const plan = computeDagNodeRerunPlan({
      nodes,
      edges,
      targetWaveIndex: 1,
      targetNodeId: 'node-w2',
      memberByNodeId,
    });
    expect([...plan.reusedNodeIds]).toEqual(['node-coord']);
    expect([...plan.reusedRosterNames]).toEqual(['coordinator']);
    expect([...plan.nodesToRerun].sort()).toEqual(['node-verifier', 'node-w1', 'node-w2']);

    // A verified sibling with no persisted output is never reused with fabricated text.
    const verified = makeDiamondNodes();
    const outputlessMembers = new Map(verified.memberByNodeId);
    const w1Meta = outputlessMembers.get('node-w1');
    if (w1Meta === undefined) {
      throw new Error('missing worker-1 fixture');
    }
    outputlessMembers.set('node-w1', { ...w1Meta, output: undefined, detail: undefined });
    const planInput = {
      nodes: verified.nodes,
      edges: verified.edges,
      targetWaveIndex: 1,
      targetNodeId: 'node-w2',
      memberByNodeId: outputlessMembers,
    };
    const settled = settleRerunPlanAgainstOutputs({
      planInput,
      plan: computeDagNodeRerunPlan(planInput),
    });
    expect([...settled.plan.reusedNodeIds]).toEqual(['node-coord']);
    expect(settled.reusedOutputsByRosterName.has('worker-1')).toBe(false);
    expect(settled.priorWaveContext).not.toContain('Objective completed');
  });

  it('forwards startFromWaveIndex, priorWaveContext, and reusedRosterNames to launchSwarmRun and emits reused snapshots before settlement', async () => {
    const workspaceId = parseWorkspaceId('0195b000-0000-7000-8000-000000000100');
    const locationId = parseLocationId('0195b000-0000-7000-8000-000000000101');
    const swarmRunId = parseSwarmRunId('0195b000-0000-7000-8000-000000000200');
    const channelId = parseSwarmChannelId('0195b000-0000-7000-8000-000000000209');
    const coordId = parseSwarmMemberId('0195b000-0000-7000-8000-000000000201');
    const w1Id = parseSwarmMemberId('0195b000-0000-7000-8000-000000000202');
    const w2Id = parseSwarmMemberId('0195b000-0000-7000-8000-000000000203');
    const verId = parseSwarmMemberId('0195b000-0000-7000-8000-000000000204');
    const snapW2 = parseSnapshotId('0195b000-0000-7000-8000-000000000303');
    const snapVer = parseSnapshotId('0195b000-0000-7000-8000-000000000304');

    const run: SwarmRun = {
      swarmRunId,
      workspaceId,
      title: 'DAG Node Rerun Test',
      mode: { kind: 'STANDALONE', hybridTarget: null },
      state: 'ACTIVE',
      maxMembers: 4,
      maxSpawnDepth: 2,
      maxTotalTurns: 12,
      totalTurnsUsed: 0,
      requiredVerifierQuorum: 1,
      allowWorkerAllMention: false,
      baselineCommitOid: 'a'.repeat(40),
      baselineTreeBlake3Hex: 'b'.repeat(64),
      convergedCommitOid: null,
      convergedTreeBlake3Hex: null,
      convergedDiffDigestHex: null,
      stallNudgeCount: 0,
      settlementRequestId: null,
      revision: parseSwarmRevision(1),
      createdAtMs: 1_700_000_000_000,
      updatedAtMs: 1_700_000_000_000,
      replayed: false,
    };
    const settledRun: SwarmRun = { ...run, state: 'SETTLED', revision: parseSwarmRevision(2) };
    const makeWireMember = (
      memberId: SwarmMember['memberId'],
      rosterName: string,
      roleKind: SwarmMember['roleKind'],
      turnsUsed: number,
      latestSnapshotId: SwarmMember['latestSnapshotId'] = null,
    ): SwarmMember => ({
      memberId,
      swarmRunId,
      workspaceId,
      rosterName,
      roleKind,
      parentMemberId: null,
      spawnDepth: roleKind === 'COORDINATOR' ? 0 : 1,
      workspaceMode: 'INHERIT',
      worktreePath: '/tmp/repo',
      memberState: 'WAITING',
      identity: {
        profileId: parseProfileId('0195b000-0000-7000-8000-000000000501'),
        participantId: '0195b000-0000-7000-8000-000000000502',
        principal: { kind: 'direct_token', id: '0195b000-0000-7000-8000-000000000502' },
      },
      committedSeenSeq: parseSwarmBoardSeq(turnsUsed),
      inflightTargetSeq: parseSwarmBoardSeq(turnsUsed),
      activeSnapshotId: null,
      latestSnapshotId,
      latestSnapshotAttempt: latestSnapshotId !== null ? 1 : null,
      attemptEpoch: 1,
      turnsUsed,
      pingPongPeerId: null,
      pingPongStreak: 0,
      lastOutputCommitOid: null,
      lastOutputTreeBlake3Hex: null,
      createdAtMs: 1_700_000_000_000,
      updatedAtMs: 1_700_000_000_000,
    });

    const initialMembers = [
      makeWireMember(coordId, 'coordinator', 'COORDINATOR', 0),
      makeWireMember(w1Id, 'worker-1', 'WORKER', 0),
      makeWireMember(w2Id, 'worker-2', 'WORKER', 0),
      makeWireMember(verId, 'verifier', 'VERIFIER', 0),
    ];
    const settledMembers = [
      makeWireMember(coordId, 'coordinator', 'COORDINATOR', 0),
      makeWireMember(w1Id, 'worker-1', 'WORKER', 0),
      makeWireMember(w2Id, 'worker-2', 'WORKER', 1, snapW2),
      makeWireMember(verId, 'verifier', 'VERIFIER', 1, snapVer),
    ];

    const client = new GatewayClient({ baseUrl: 'http://127.0.0.1:7979' });
    vi.spyOn(client, 'getCliSettings').mockResolvedValue({
      tools: [
        {
          tool: 'codex',
          displayName: 'Codex',
          configuredPath: null,
          effectivePath: '/usr/bin/codex',
          source: 'path',
          detectedCandidates: ['/usr/bin/codex'],
          executableValid: true,
          version: '1.0.0',
          loginState: 'logged_in',
          loginDetail: 'ok',
          jsonStreamMode: 'jsonl',
          notes: [],
        },
      ],
      detectedAtMs: 1_700_000_000_000,
    });
    vi.spyOn(client, 'listForgeActivities').mockResolvedValue({
      scope: {
        locator: 'v1:repo',
        workspace_id: workspaceId,
        workspace_revision: parseWorkspaceRevision(1),
      },
      activities: [],
    });
    let capturedLaunch: ConsoleLaunchSwarmRequest | undefined;
    vi.spyOn(client, 'launchConsoleSwarmRun').mockImplementation((_ws, req) => {
      capturedLaunch = req;
      return Promise.resolve({
        run,
        mainChannel: {
          channelId,
          swarmRunId,
          workspaceId,
          name: 'main',
          purpose: null,
          createdByMemberId: null,
          createdAtMs: 1_700_000_000_000,
        },
        members: initialMembers,
        driverStatus: 'RUNNING',
        replayed: false,
        registeredScope: {
          workspaceId,
          locationId,
          locationRevision: parseLocationRevision(1),
          workspaceRevision: parseWorkspaceRevision(1),
          locator: 'v1:repo',
        },
      });
    });
    vi.spyOn(client, 'inspectSwarmRun').mockResolvedValue({
      run: settledRun,
      channels: [],
      members: settledMembers,
      subscriptions: [],
      pendingDoorbells: [],
      verificationPanel: null,
      verdicts: [],
      driverStatus: 'IDLE',
      terminalDisposition: 'DELIVERED',
    });

    const reused: string[] = [];
    const snapshots: string[] = [];
    const settledRuns: SwarmRun[] = [];
    await runComposerSwarm({
      client,
      scope: {
        workspace_id: workspaceId,
        workspace_revision: parseWorkspaceRevision(1),
        locator: { location_id: locationId, expected_revision: parseLocationRevision(1), relative_root: 'repo' },
      },
      registeredScope: {
        workspaceId,
        workspaceRevision: parseWorkspaceRevision(1),
        locationId,
        locationRevision: parseLocationRevision(1),
        locator: 'v1:repo',
        generation: 1,
        active: true,
        revision: parseScopeRevision(1),
        updatedAtMs: 1_700_000_000_000,
        replayed: false,
      },
      mode: { kind: 'STANDALONE', hybridTarget: null },
      count: 4,
      provider: 'codex',
      modelId: 'gpt-6.2-astra',
      effect: 'high',
      prompt: 'Rerun Stage 2 worker-2',
      stagedDagWaves: true,
      startFromWaveIndex: 1,
      priorWaveContext: 'Verified coordinator and worker-1 outputs',
      reusedRosterNames: new Set(['coordinator', 'worker-1']),
      reusedOutputsByRosterName: new Map([
        ['coordinator', 'Stage 1 plan verified'],
        ['worker-1', 'Worker 1 patch verified'],
      ]),
      workspaceHostPath: '/tmp/repo',
      pollIntervalMs: 5,
      signal: new AbortController().signal,
      observer: {
        onCreateRequested: () => undefined,
        onRun: (r) => {
          settledRuns.push(r);
        },
        onSnapshot: (m) => {
          snapshots.push(m.rosterName);
        },
        onReusedSnapshot: (m) => {
          reused.push(m.rosterName);
        },
        onOutcome: () => undefined,
      },
    });

    expect(capturedLaunch?.stagedDagWaves).toBe(true);
    expect(capturedLaunch?.startFromWaveIndex).toBe(1);
    expect(capturedLaunch?.priorWaveContext).toBe('Verified coordinator and worker-1 outputs');
    expect(capturedLaunch?.reusedRosterNames).toEqual(['coordinator', 'worker-1']);
    expect(reused).toEqual(['coordinator', 'worker-1']);
    expect(snapshots).toEqual(['worker-2', 'verifier']);
    expect(settledRuns.at(-1)?.state).toBe('SETTLED');
  });

  it('shows 이 노드부터 재실행 on a verified selected node in both DagNodeExecutionWorkspace and DagStudioStageGraph when run is settled, and hides it while live active', async () => {
    const user = userEvent.setup();
    const { nodes, edges } = makeDiamondNodes();
    const [coordNode, w1Node, w2Node, verifierNode] = nodes;
    if (
      coordNode === undefined ||
      w1Node === undefined ||
      w2Node === undefined ||
      verifierNode === undefined
    ) {
      throw new Error('Expected 4 diamond nodes');
    }
    const layers: readonly (readonly DagNodeView[])[] = [[coordNode], [w1Node, w2Node], [verifierNode]];
    const stageIndexByNodeId = new Map<string, number>([
      ['node-coord', 0],
      ['node-w1', 1],
      ['node-w2', 1],
      ['node-verifier', 2],
    ]);
    const nodeTitleById = new Map<string, string>(nodes.map((n) => [n.nodeId, n.title]));
    const onRetry = vi.fn();

    const { rerender } = render(
      <>
        <DagStudioStageGraph
          layers={layers}
          edges={edges}
          selectedNodeId="node-w2"
          zoomPercent={100}
          isPaused={false}
          isRunAborted={false}
          isLiveActive={false}
          mutationsLocked={false}
          isDispatchingWave={false}
          resolveVerdict={() => makeVerdict('verified')}
          extractModelSubtitle={() => 'gpt-6-luna'}
          onSelectNode={vi.fn()}
          onRetryFromStage={onRetry}
        />
        <DagNodeExecutionWorkspace
          nodes={nodes}
          selectedNode={w2Node}
          stageIndexByNodeId={stageIndexByNodeId}
          stageCount={3}
          nodeTitleById={nodeTitleById}
          stream={null}
          isPaused={false}
          isRunAborted={false}
          isLiveActive={false}
          isDispatchingWave={false}
          mutationsLocked={false}
          nodeStatusOf={() => 'verified'}
          humanNodeVerdict={makeVerdict}
          extractNodeModelSubtitle={() => 'gpt-6-luna'}
          resolveStreamHeaderBadge={() => ({ className: '', label: 'DONE' })}
          emptyStreamPlaceholderText={() => 'empty'}
          resolveDagStreamStatusLabel={() => 'DONE'}
          onSelectNode={vi.fn()}
          onRetryFromStage={onRetry}
        />
      </>,
    );

    const workspaceBtn = screen.getByTestId('dag-rerun-from-node-button');
    expect(workspaceBtn).toHaveTextContent(/이 노드부터 재실행|Rerun from this node/);
    await user.click(workspaceBtn);
    expect(onRetry).toHaveBeenCalledWith(1, 'node-w2');

    const graphBtn = screen.getByTestId('dag-stage-retry-node-w2');
    expect(graphBtn).toHaveTextContent(/이 노드부터 재실행|Rerun from this node/);
    await user.click(graphBtn);
    expect(onRetry).toHaveBeenCalledTimes(2);
    expect(onRetry).toHaveBeenLastCalledWith(1, 'node-w2');

    expect(screen.queryByTestId('dag-stage-retry-node-w1')).toBeNull();

    rerender(
      <>
        <DagStudioStageGraph
          layers={layers}
          edges={edges}
          selectedNodeId="node-w2"
          zoomPercent={100}
          isPaused={false}
          isRunAborted={false}
          isLiveActive={true}
          mutationsLocked={false}
          isDispatchingWave={false}
          resolveVerdict={() => makeVerdict('verified')}
          extractModelSubtitle={() => 'gpt-6-luna'}
          onSelectNode={vi.fn()}
          onRetryFromStage={onRetry}
        />
        <DagNodeExecutionWorkspace
          nodes={nodes}
          selectedNode={w2Node}
          stageIndexByNodeId={stageIndexByNodeId}
          stageCount={3}
          nodeTitleById={nodeTitleById}
          stream={null}
          isPaused={false}
          isRunAborted={false}
          isLiveActive={true}
          isDispatchingWave={false}
          mutationsLocked={false}
          nodeStatusOf={() => 'verified'}
          humanNodeVerdict={makeVerdict}
          extractNodeModelSubtitle={() => 'gpt-6-luna'}
          resolveStreamHeaderBadge={() => ({ className: '', label: 'RUNNING' })}
          emptyStreamPlaceholderText={() => 'empty'}
          resolveDagStreamStatusLabel={() => 'RUNNING'}
          onSelectNode={vi.fn()}
          onRetryFromStage={onRetry}
        />
      </>,
    );

    expect(screen.queryByTestId('dag-rerun-from-node-button')).toBeNull();
    expect(screen.queryByTestId('dag-stage-retry-node-w2')).toBeNull();
  });
});
