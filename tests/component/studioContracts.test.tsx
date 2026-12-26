import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  parseActivityId,
  parseGoalId,
  parseNodeId,
  parseWorkspaceId,
} from '../../src/shared/ids';
import type { ForgeDagProgressResponse } from '../../src/renderer/api/types';
import { DagStudioCanvasView } from '../../src/renderer/components/center/DagStudioCanvasView';
import type { DagStateView } from '../../src/renderer/components/types/uiModels';

afterEach(() => {
  cleanup();
});

const WS_ID = parseWorkspaceId('0195a000-0000-7000-8000-000000000001');
const ACT_ID = parseActivityId('0195a000-0000-7000-8000-000000000002');
const GOAL_ID = parseGoalId('0195a000-0000-7000-8000-000000000003');
const NODE_A_ID = parseNodeId('0195a000-0000-7000-8000-00000000000a');
const NODE_B_ID = parseNodeId('0195a000-0000-7000-8000-00000000000b');

function twoNodeDagState(aRev: number, aLifecycle: 'active' | 'completed', bRev: number, bLifecycle: 'pending' | 'active' | 'completed'): DagStateView {
  return {
    kind: 'found',
    goalId: GOAL_ID,
    dagRevision: 4,
    nodes: [
      {
        nodeId: NODE_A_ID,
        ordinal: 1,
        title: 'Node A',
        objective: 'Write alpha.txt',
        acceptance: ['Gate passes'],
        lifecycle: aLifecycle,
        lifecycleReason: null,
        status: aLifecycle === 'completed' ? 'completed' : 'ready',
        waitingOn: [],
        revision: aRev,
        evidenceCount: 1,
        snapshotId: null,
      },
      {
        nodeId: NODE_B_ID,
        ordinal: 2,
        title: 'Node B',
        objective: 'Consume alpha.txt and write beta.txt',
        acceptance: ['Gate passes'],
        lifecycle: bLifecycle,
        lifecycleReason: null,
        status: bLifecycle === 'completed' ? 'completed' : bLifecycle === 'pending' ? 'pending' : 'ready',
        waitingOn: aLifecycle === 'completed' ? [] : [NODE_A_ID],
        revision: bRev,
        evidenceCount: 0,
        snapshotId: null,
      },
    ],
    edges: [{ upstream: NODE_A_ID, downstream: NODE_B_ID }],
  };
}

function makeDagProgress(params: {
  readonly aStatus: ForgeDagProgressResponse['nodes'][number]['status'];
  readonly aRev?: number;
  readonly bStatus: ForgeDagProgressResponse['nodes'][number]['status'];
  readonly bRev?: number;
  readonly canonical: ForgeDagProgressResponse['canonical']['status'];
  readonly sourceState?: ForgeDagProgressResponse['sourceState'];
}): ForgeDagProgressResponse {
  const nodes = [
    {
      nodeId: NODE_A_ID,
      title: 'Node A',
      nodeRevision: params.aRev ?? 2,
      status: params.aStatus,
    },
    {
      nodeId: NODE_B_ID,
      title: 'Node B',
      nodeRevision: params.bRev ?? 1,
      status: params.bStatus,
    },
  ] as const;
  const countOf = (st: ForgeDagProgressResponse['nodes'][number]['status']): number =>
    nodes.filter((n) => n.status === st).length;
  return {
    workspaceId: WS_ID,
    activityId: ACT_ID,
    goalId: GOAL_ID,
    goalRevision: 3,
    dagRevision: 4,
    revisionId: '0195a000-0000-7000-8000-000000000004',
    sourceState: params.sourceState ?? 'current',
    nodes,
    counts: {
      pending: countOf('pending'),
      running: countOf('running'),
      stopped: countOf('stopped'),
      verified: countOf('verified'),
      failed: countOf('failed'),
      unknown: countOf('unknown'),
    },
    canonical: { status: params.canonical },
  };
}

describe('DAG Studio authoritative Stopped -> Verified -> DAG Settled contract', () => {
  it('never renders raw Forge completed nodes as DONE or VERIFIED when authoritative dagProgress is absent', () => {
    render(
      <DagStudioCanvasView
        dagState={twoNodeDagState(3, 'completed', 3, 'completed')}
        dagHistory={[]}
        activeDagRunId={null}
        selectedNodeId={NODE_A_ID}
        dagProgress={null}
        stream={null}
        onSelectNode={vi.fn()}
        onBackToConversation={vi.fn()}
      />,
    );

    const nodeA = screen.getByTestId(`dag-studio-node-${NODE_A_ID}`);
    expect(nodeA.getAttribute('data-node-status')).toBe('unknown');
    expect(screen.getByTestId('dag-selected-node-verdict').textContent).toContain('검증 미확인');
    expect(screen.getByTestId('dag-selected-node-verdict').textContent).not.toContain('DONE');
    expect(screen.getByTestId('dag-selected-node-verdict').textContent).not.toContain('검증 완료');
    expect(screen.getByTestId('dag-canonical-settlement-badge').textContent).toContain('상태 미확인');
  });

  it('distinguishes Stopped (unverified) from Verified on nodes and keeps Settled strictly at DAG level', () => {
    // Stage 1: Node A Stopped (unverified), Node B Pending -> DAG canonical Pending
    const stoppedProgress = makeDagProgress({
      aStatus: 'stopped',
      aRev: 2,
      bStatus: 'pending',
      bRev: 1,
      canonical: 'pending',
    });
    const { rerender, unmount } = render(
      <DagStudioCanvasView
        dagState={twoNodeDagState(2, 'active', 1, 'pending')}
        dagHistory={[]}
        activeDagRunId={null}
        selectedNodeId={NODE_A_ID}
        dagProgress={stoppedProgress}
        stream={null}
        onSelectNode={vi.fn()}
        onBackToConversation={vi.fn()}
      />,
    );

    expect(screen.getByTestId(`dag-studio-node-${NODE_A_ID}`).getAttribute('data-node-status')).toBe('stopped');
    expect(screen.getByTestId(`dag-studio-node-${NODE_B_ID}`).getAttribute('data-node-status')).toBe('pending');
    expect(screen.getByTestId('dag-selected-node-verdict').textContent).toContain('프로세스 종료 · 미검증');
    expect(screen.getByTestId('dag-canonical-settlement-badge').textContent).toContain('원본 미반영');

    // Stage 2: Both A and B Verified, BEFORE dag.settle -> nodes Verified, DAG canonical STILL Pending
    const verifiedBeforeSettle = makeDagProgress({
      aStatus: 'verified',
      aRev: 3,
      bStatus: 'verified',
      bRev: 3,
      canonical: 'pending',
    });
    rerender(
      <DagStudioCanvasView
        dagState={twoNodeDagState(3, 'completed', 3, 'completed')}
        dagHistory={[]}
        activeDagRunId={null}
        selectedNodeId={NODE_A_ID}
        dagProgress={verifiedBeforeSettle}
        stream={null}
        onSelectNode={vi.fn()}
        onBackToConversation={vi.fn()}
      />,
    );

    expect(screen.getByTestId(`dag-studio-node-${NODE_A_ID}`).getAttribute('data-node-status')).toBe('verified');
    expect(screen.getByTestId(`dag-studio-node-${NODE_B_ID}`).getAttribute('data-node-status')).toBe('verified');
    expect(screen.getByTestId('dag-selected-node-verdict').textContent).toContain('검증 완료');
    expect(screen.getByTestId('dag-selected-node-verdict').textContent).not.toContain('원본 반영 완료');
    expect(screen.getByTestId('dag-canonical-settlement-badge').textContent).toContain('원본 미반영');
    expect(screen.getByTestId('dag-canonical-settlement-badge').textContent).not.toContain('원본 반영 완료');

    // Stage 3: After dag.settle applied -> nodes remain Verified (never Settled), DAG badge becomes SETTLED
    const settledProgress = makeDagProgress({
      aStatus: 'verified',
      aRev: 3,
      bStatus: 'verified',
      bRev: 3,
      canonical: 'settled',
    });
    rerender(
      <DagStudioCanvasView
        dagState={twoNodeDagState(3, 'completed', 3, 'completed')}
        dagHistory={[]}
        activeDagRunId={null}
        selectedNodeId={NODE_B_ID}
        dagProgress={settledProgress}
        stream={null}
        onSelectNode={vi.fn()}
        onBackToConversation={vi.fn()}
      />,
    );

    expect(screen.getByTestId(`dag-studio-node-${NODE_A_ID}`).getAttribute('data-node-status')).toBe('verified');
    expect(screen.getByTestId(`dag-studio-node-${NODE_B_ID}`).getAttribute('data-node-status')).toBe('verified');
    expect(screen.getByTestId('dag-selected-node-verdict').textContent).toContain('검증 완료');
    expect(screen.getByTestId('dag-selected-node-verdict').textContent).not.toContain('원본 반영 완료');
    expect(screen.getByTestId('dag-canonical-settlement-badge').textContent).toContain('원본 반영 완료');

    // Remount / refresh preserves identical server-backed state
    unmount();
    render(
      <DagStudioCanvasView
        dagState={twoNodeDagState(3, 'completed', 3, 'completed')}
        dagHistory={[]}
        activeDagRunId={null}
        selectedNodeId={NODE_B_ID}
        dagProgress={settledProgress}
        stream={null}
        onSelectNode={vi.fn()}
        onBackToConversation={vi.fn()}
      />,
    );
    expect(screen.getByTestId('dag-selected-node-verdict').textContent).toContain('검증 완료');
    expect(screen.getByTestId('dag-canonical-settlement-badge').textContent).toContain('원본 반영 완료');
  });

  it('fails closed to UNKNOWN when node revision in dagProgress does not match dagState', () => {
    const driftedProgress = makeDagProgress({
      aStatus: 'verified',
      aRev: 2,
      bStatus: 'pending',
      bRev: 1,
      canonical: 'pending',
    });
    render(
      <DagStudioCanvasView
        dagState={twoNodeDagState(3, 'completed', 1, 'pending')}
        dagHistory={[]}
        activeDagRunId={null}
        selectedNodeId={NODE_A_ID}
        dagProgress={driftedProgress}
        stream={null}
        onSelectNode={vi.fn()}
        onBackToConversation={vi.fn()}
      />,
    );

    expect(screen.getByTestId(`dag-studio-node-${NODE_A_ID}`).getAttribute('data-node-status')).toBe('unknown');
    expect(screen.getByTestId('dag-selected-node-verdict').textContent).toContain('검증 미확인');
  });
});
