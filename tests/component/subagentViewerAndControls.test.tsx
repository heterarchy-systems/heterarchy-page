import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseGoalId, parseNodeId } from '../../src/shared/ids';
import type { ComposerAgentSlotSpec } from '../../src/renderer/api/types';
import { DagStudioCanvasView } from '../../src/renderer/components/center/DagStudioCanvasView';
import { buildDefaultAgentSlots } from '../../src/renderer/components/center/orchestrationPromptBuilders';
import type { DagStateView } from '../../src/renderer/components/types/uiModels';
import { i18n } from '../../src/renderer/i18n';

afterEach(() => {
  cleanup();
});

const GOAL_ID = parseGoalId('0195b000-0000-7000-8000-000000000001');
const COORD_ID = parseNodeId('0195b000-0000-7000-8000-000000000011');
const WORKER_ID = parseNodeId('0195b000-0000-7000-8000-000000000012');
const VERIFIER_ID = parseNodeId('0195b000-0000-7000-8000-000000000013');

function makeThreeStageDagState(): DagStateView {
  return {
    kind: 'found',
    goalId: GOAL_ID,
    dagRevision: 2,
    nodes: [
      {
        nodeId: COORD_ID,
        ordinal: 1,
        title: '@coordinator · 설계·조율',
        objective: 'Decompose architecture slices',
        acceptance: ['모델: gpt-6.2-astra'],
        lifecycle: 'completed',
        lifecycleReason: null,
        status: 'completed',
        waitingOn: [],
        revision: 1,
        evidenceCount: 1,
        snapshotId: null,
      },
      {
        nodeId: WORKER_ID,
        ordinal: 2,
        title: '@worker-1 · 구현',
        objective: 'Implement subagent viewer',
        acceptance: ['모델: gpt-6-luna'],
        lifecycle: 'failed',
        lifecycleReason: 'Need retry with parallel subagents',
        status: 'failed',
        waitingOn: [COORD_ID],
        revision: 1,
        evidenceCount: 0,
        snapshotId: null,
      },
      {
        nodeId: VERIFIER_ID,
        ordinal: 3,
        title: '@verifier-1 · 검증',
        objective: 'Verify harness and tests',
        acceptance: ['모델: gpt-6.2-sol'],
        lifecycle: 'pending',
        lifecycleReason: null,
        status: 'pending',
        waitingOn: [WORKER_ID],
        revision: 1,
        evidenceCount: 0,
        snapshotId: null,
      },
    ],
    edges: [
      { upstream: COORD_ID, downstream: WORKER_ID },
      { upstream: WORKER_ID, downstream: VERIFIER_ID },
    ],
  };
}

describe('Per-node subagent toggle controls across DAG Studio and Handoff', () => {
  function DagStudioHarness({
    onSlotsSnapshot,
    onRetry,
  }: {
    readonly onSlotsSnapshot: (slots: readonly ComposerAgentSlotSpec[]) => void;
    readonly onRetry: (waveIndex: number, nodeId?: string) => void;
  }): ReactElement {
    const [slots, setSlots] = useState<readonly ComposerAgentSlotSpec[]>(() =>
      buildDefaultAgentSlots(3, 'gpt-6.2-astra', 'high'),
    );
    const [selectedId, setSelectedId] = useState<string>(WORKER_ID);

    return (
      <DagStudioCanvasView
        dagState={makeThreeStageDagState()}
        dagHistory={[]}
        activeDagRunId="dag-1"
        selectedNodeId={selectedId}
        stream={{
          streamKey: `stream-${selectedId}`,
          text: '[RESPONSE:codex] Worker failed log',
          offset: 34,
          isCompleted: true,
          isStreaming: false,
          statusLabel: 'FAILED',
          errorMessage: null,
        }}
        agentSlots={slots}
        onChangeAgentSlots={(next) => {
          setSlots(next);
          onSlotsSnapshot(next);
        }}
        onSelectNode={setSelectedId}
        onRetryFromStage={onRetry}
        onBackToConversation={vi.fn()}
      />
    );
  }

  it('toggles role-aware subagent policy per DAG node card and syncs with selected header before retry', async () => {
    const user = userEvent.setup();
    let latestSlots: readonly ComposerAgentSlotSpec[] = [];
    const onRetry = vi.fn();

    render(
      <DagStudioHarness
        onSlotsSnapshot={(next) => {
          latestSlots = next;
        }}
        onRetry={onRetry}
      />,
    );

    const coordToggle = screen.getByTestId(`dag-node-subagents-toggle-${COORD_ID}`);
    const workerToggle = screen.getByTestId(`dag-node-subagents-toggle-${WORKER_ID}`);
    const verifierToggle = screen.getByTestId(`dag-node-subagents-toggle-${VERIFIER_ID}`);

    expect(coordToggle).toHaveTextContent('서브 OFF');
    expect(workerToggle).toHaveTextContent('서브 OFF');
    expect(verifierToggle).toHaveTextContent('서브 OFF');

    // Coordinator -> 탐색 서브 ON (read-only tooltip)
    await user.click(coordToggle);
    expect(coordToggle).toHaveTextContent('탐색 서브 ON');
    expect(coordToggle).toHaveAttribute('aria-pressed', 'true');
    expect(coordToggle).toHaveAttribute(
      'title',
      '읽기 전용 탐색·검증 서브에이전트만 허용 (코드 작성·위임 금지)',
    );

    // Worker -> 서브 ON (scoped slice tooltip) and syncs with selected header toggle
    await user.click(workerToggle);
    expect(workerToggle).toHaveTextContent('서브 ON');
    expect(workerToggle).toHaveAttribute(
      'title',
      '담당 슬라이스 내 병렬 구현 서브에이전트 허용',
    );
    expect(screen.getByTestId('dag-selected-node-subagents-toggle')).toHaveTextContent('서브 ON');

    // Verifier -> 검증 서브 ON (read-only tooltip)
    await user.click(verifierToggle);
    expect(verifierToggle).toHaveTextContent('검증 서브 ON');
    expect(verifierToggle).toHaveAttribute(
      'title',
      '읽기 전용 탐색·검증 서브에이전트만 허용 (코드 작성·위임 금지)',
    );

    expect(latestSlots.map((slot) => slot.allowSubagents)).toEqual([true, true, true]);

    // Trigger inline retry right after toggling subagents
    await user.click(screen.getByTestId(`dag-stage-retry-${WORKER_ID}`));
    expect(onRetry).toHaveBeenCalledWith(1, WORKER_ID);
  });

  it('offers a resume for an idle dag-run-* run even when isProjectedWaveRun prop is false', () => {
    const base = makeThreeStageDagState();
    if (base.kind !== 'found') throw new Error('Expected a found DAG');
    const nodes = base.nodes.map((node) => ({ ...node, lifecycle: 'pending' as const, status: 'pending' as const }));
    render(
      <DagStudioCanvasView
        dagState={{ ...base, nodes }}
        dagHistory={[
          {
            dagRunId: 'dag-run-live-1',
            goalId: GOAL_ID,
            title: '3-Wave DAG Run',
            state: 'ACTIVE',
            updatedAtLabel: '방금 전',
            timestampMs: 1_795_000_000_000,
            nodes,
            edges: base.edges,
          },
        ]}
        activeDagRunId="dag-run-live-1"
        selectedNodeId={COORD_ID}
        stream={null}
        isProjectedWaveRun={false}
        isDispatchingWave={false}
        onSelectNode={vi.fn()}
        onBackToConversation={vi.fn()}
      />,
    );

    expect(screen.getByTestId('dag-overall-verdict-pill')).toHaveTextContent(
      i18n.t('dag.runStatus.awaitingNextStage'),
    );
  });

  it('isolates @worker-2 subagent toggle from @coordinator when starting from empty or single-slot autonomous agentSlots', async () => {
    const user = userEvent.setup();
    const WORKER_2_ID = parseNodeId('0195b000-0000-7000-8000-000000000014');
    const fourNodeAutonomousDag: DagStateView = {
      kind: 'found',
      goalId: GOAL_ID,
      dagRevision: 1,
      nodes: [
        {
          nodeId: COORD_ID,
          ordinal: 1,
          title: '@coordinator · 설계·조율',
          objective: 'Stage 1 설계 분해',
          acceptance: [],
          lifecycle: 'completed',
          lifecycleReason: null,
          status: 'completed',
          waitingOn: [],
          revision: 1,
          evidenceCount: 1,
          snapshotId: null,
        },
        {
          nodeId: WORKER_ID,
          ordinal: 2,
          title: '@worker-1 · 구현',
          objective: '슬라이스 1 구현',
          acceptance: [],
          lifecycle: 'active',
          lifecycleReason: null,
          status: 'active',
          waitingOn: [COORD_ID],
          revision: 1,
          evidenceCount: 0,
          snapshotId: null,
        },
        {
          nodeId: WORKER_2_ID,
          ordinal: 3,
          title: '@worker-2 · 구현',
          objective: '슬라이스 2 구현',
          acceptance: [],
          lifecycle: 'active',
          lifecycleReason: null,
          status: 'active',
          waitingOn: [COORD_ID],
          revision: 1,
          evidenceCount: 0,
          snapshotId: null,
        },
        {
          nodeId: VERIFIER_ID,
          ordinal: 4,
          title: '@verifier-1 · 검증',
          objective: '교차 검증',
          acceptance: [],
          lifecycle: 'pending',
          lifecycleReason: null,
          status: 'pending',
          waitingOn: [WORKER_ID, WORKER_2_ID],
          revision: 1,
          evidenceCount: 0,
          snapshotId: null,
        },
      ],
      edges: [
        { upstream: COORD_ID, downstream: WORKER_ID },
        { upstream: COORD_ID, downstream: WORKER_2_ID },
        { upstream: WORKER_ID, downstream: VERIFIER_ID },
        { upstream: WORKER_2_ID, downstream: VERIFIER_ID },
      ],
    };

    function AutonomousToggleHarness(): ReactElement {
      const [slots, setSlots] = useState<readonly ComposerAgentSlotSpec[]>([]);
      const [selectedId, setSelectedId] = useState<string>(WORKER_2_ID);
      return (
        <DagStudioCanvasView
          dagState={fourNodeAutonomousDag}
          dagHistory={[]}
          activeDagRunId="dag-auto-4"
          selectedNodeId={selectedId}
          stream={null}
          agentSlots={slots}
          onChangeAgentSlots={setSlots}
          onSelectNode={setSelectedId}
          onBackToConversation={vi.fn()}
        />
      );
    }

    render(<AutonomousToggleHarness />);

    expect(screen.getByTestId(`dag-node-subagents-toggle-${COORD_ID}`)).toHaveTextContent('서브 OFF');
    expect(screen.getByTestId(`dag-node-subagents-toggle-${WORKER_ID}`)).toHaveTextContent('서브 OFF');
    expect(screen.getByTestId(`dag-node-subagents-toggle-${WORKER_2_ID}`)).toHaveTextContent('서브 OFF');

    // Toggling @worker-2 ON when slots === [] must ONLY turn @worker-2 ON, leaving @coordinator OFF!
    await user.click(screen.getByTestId(`dag-node-subagents-toggle-${WORKER_2_ID}`));

    expect(screen.getByTestId(`dag-node-subagents-toggle-${WORKER_2_ID}`)).toHaveTextContent('서브 ON');
    expect(screen.getByTestId(`dag-node-subagents-toggle-${COORD_ID}`)).toHaveTextContent('서브 OFF');
    expect(screen.getByTestId(`dag-node-subagents-toggle-${WORKER_ID}`)).toHaveTextContent('서브 OFF');
    expect(screen.getByTestId(`dag-node-subagents-toggle-${VERIFIER_ID}`)).toHaveTextContent('서브 OFF');

    // Toggling @coordinator ON uses its true COORDINATOR role ('탐색 서브 ON'), independent of @worker-2
    await user.click(screen.getByTestId(`dag-node-subagents-toggle-${COORD_ID}`));
    expect(screen.getByTestId(`dag-node-subagents-toggle-${COORD_ID}`)).toHaveTextContent('탐색 서브 ON');
    expect(screen.getByTestId(`dag-node-subagents-toggle-${WORKER_2_ID}`)).toHaveTextContent('서브 ON');
  });
});
