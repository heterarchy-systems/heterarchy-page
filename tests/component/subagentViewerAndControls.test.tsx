import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseGoalId, parseNodeId } from '../../src/shared/ids';
import type { ComposerAgentSlotSpec } from '../../src/renderer/api/types';
import { getModelCatalogSnapshot } from '../../src/renderer/config/modelCatalog';
import { AgentStreamWithSubagentsPane } from '../../src/renderer/components/center/AgentStreamWithSubagentsPane';
import { DagStudioCanvasView } from '../../src/renderer/components/center/DagStudioCanvasView';
import {
  HandoffCoordinatorAndPoolBar,
  HandoffDagSlotsPanel,
} from '../../src/renderer/components/center/DiscussionHandoffExecutionControls';
import { buildDefaultAgentSlots } from '../../src/renderer/components/center/orchestrationPromptBuilders';
import type { DagStateView } from '../../src/renderer/components/types/uiModels';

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
    headRevision: 3,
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
    lineage: [],
  };
}

describe('AgentStreamWithSubagentsPane', () => {
  it('separates main stream from subagent streams, switches tabs, and lets the user pick between subagents', async () => {
    const user = userEvent.setup();
    const mixedStream = [
      '[THINKING:agy] 메인 에이전트 작업 계획 수립',
      '[SUBAGENT_INIT:agy] id=sub-alpha type=explore model=gemini-4-carbon :: 저장소 구조 탐색',
      "[SUBAGENT_PLAN:agy:sub-alpha] read_file: 'src/renderer/App.tsx'",
      '[SUBAGENT_RESPONSE:agy:sub-alpha] 탐색 완료: 3개 진입점 확인',
      '[SUBAGENT_RESULT:agy:sub-alpha] status=completed :: 탐색 완료',
      '[SUBAGENT_INIT:codex] id=sub-beta type=worker model=gpt-6-luna :: 스트림 파서 구현',
      '[SUBAGENT_THINKING:codex:sub-beta] 파서 상태 머신 작성 중',
      '[RESPONSE:agy] 메인 에이전트 최종 보고서',
    ].join('\n');

    const { rerender } = render(
      <AgentStreamWithSubagentsPane
        streamKey="node-worker-1"
        text={mixedStream}
        offset={mixedStream.length}
        isCompleted={false}
        isStreaming={true}
        statusLabel="LIVE"
        nodeRole="WORKER"
        allowSubagents={true}
      />,
    );

    // Main tab is active by default, sticky at top of scroll viewport, and excludes subagent lines
    expect(screen.getByTestId('stream-pane-tab-bar')).toHaveClass('sticky', 'top-0', 'z-10');
    expect(screen.getByTestId('stream-tab-main')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('stream-tab-subagents-live-badge')).toHaveTextContent('1개 활동 중');
    const mainFlow = screen.getByTestId('stream-catchup-flow');
    expect(mainFlow.textContent).toContain('메인 에이전트 최종 보고서');
    expect(mainFlow.textContent).not.toContain('탐색 완료: 3개 진입점 확인');

    // Switch to Subagents tab -> shows banner + left list + right work screen
    await user.click(screen.getByTestId('stream-tab-subagents'));
    expect(screen.getByTestId('stream-tab-subagents')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('subagent-activity-banner-count')).toHaveTextContent(
      '1개의 서브에이전트 활동 중',
    );
    expect(screen.getByTestId('subagent-activity-view')).toHaveTextContent(
      'Worker: 슬라이스 구현 허용',
    );

    // Default selection picks the currently running subagent (sub-beta)
    const betaCard = screen.getByTestId('subagent-card-sub-beta');
    const alphaCard = screen.getByTestId('subagent-card-sub-alpha');
    expect(betaCard).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('subagent-work-screen').textContent).toContain(
      '파서 상태 머신 작성 중',
    );

    // Clicking sub-alpha switches the right work screen to sub-alpha's stream
    await user.click(alphaCard);
    expect(alphaCard).toHaveAttribute('aria-pressed', 'true');
    expect(betaCard).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('subagent-work-screen').textContent).toContain(
      '탐색 완료: 3개 진입점 확인',
    );

    // Changing streamKey resets back to the main tab cleanly
    rerender(
      <AgentStreamWithSubagentsPane
        streamKey="node-verifier-1"
        text="[RESPONSE:codex] 검증자 출력"
        offset={24}
        isCompleted={true}
        isStreaming={false}
        statusLabel="COMPLETED"
        nodeRole="VERIFIER"
        allowSubagents={false}
      />,
    );
    expect(screen.getByTestId('stream-tab-main')).toHaveAttribute('aria-selected', 'true');

    // Opening subagent tab when disabled renders clear empty state with read-only boundary note
    await user.click(screen.getByTestId('stream-tab-subagents'));
    const emptyState = screen.getByTestId('subagent-empty-state');
    expect(emptyState).toHaveTextContent('서브에이전트 실행이 꺼져 있습니다');
    expect(emptyState).toHaveTextContent('Coordinator/Verifier: 읽기 전용 탐색·검증 전용');
  });
});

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
          snapshotId: null,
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
        onSelectDagRun={vi.fn()}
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

  it('keeps swarm-dag-* runs in projected wave mode even when isProjectedWaveRun prop is false', () => {
    const dagState = makeThreeStageDagState();
    render(
      <DagStudioCanvasView
        dagState={dagState}
        dagHistory={[
          {
            dagRunId: 'swarm-dag-live-1',
            goalId: GOAL_ID,
            title: '3-Wave DAG Run',
            state: 'ACTIVE',
            dagRevision: 1,
            updatedAtLabel: '방금 전',
            timestampMs: 1_795_000_000_000,
            nodes: dagState.kind === 'found' ? dagState.nodes : [],
            edges: dagState.kind === 'found' ? dagState.edges : [],
            lineage: [],
          },
        ]}
        activeDagRunId="swarm-dag-live-1"
        selectedNodeId={COORD_ID}
        stream={null}
        isProjectedWaveRun={false}
        onConvergeCandidate={vi.fn(() => Promise.resolve())}
        onForgeSettle={vi.fn(() => Promise.resolve())}
        onSelectDagRun={vi.fn()}
        onSelectNode={vi.fn()}
        onBackToConversation={vi.fn()}
      />,
    );

    expect(screen.queryByRole('button', { name: /1\. 후보 수렴/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /2\. Forge 정산/ })).toBeNull();
  });

  it('renders role-aware pre-execution subagent toggles in Handoff DAG slots and Coordinator bar', async () => {
    const user = userEvent.setup();
    const onToggleSlot = vi.fn();
    const onToggleCoord = vi.fn();
    const slots = buildDefaultAgentSlots(3, 'gpt-6.2-astra', 'high').map((slot) =>
      slot.role === 'COORDINATOR'
        ? { ...slot, allowSubagents: true }
        : slot.role === 'VERIFIER'
          ? { ...slot, allowSubagents: true }
          : slot,
    );
    const models = getModelCatalogSnapshot().models;
    const defaultModel = models[0];
    if (defaultModel === undefined) {
      throw new Error('Expected at least one benchmark model');
    }

    render(
      <div>
        <HandoffCoordinatorAndPoolBar
          executionMode="swarm"
          agentCount={4}
          coordinatorModel={defaultModel}
          coordinatorEffect={defaultModel.defaultEffect}
          allowedModels={models}
          unlockedPoolCount={models.length}
          manualExclusionCount={0}
          modelPoolExpanded={false}
          approvalMode="approve_for_me"
          equippedSkillIds={[]}
          disabled={false}
          launching={false}
          onSelectCoordinatorModel={vi.fn()}
          onSelectCoordinatorEffect={vi.fn()}
          onCycleApproval={vi.fn()}
          onToggleModelPool={vi.fn()}
          onRemoveSkill={vi.fn()}
          coordinatorAllowSubagents={false}
          onToggleCoordinatorSubagents={onToggleCoord}
        />
        <HandoffDagSlotsPanel
          slots={slots}
          allowedModels={models}
          effectiveExcludedModelIds={[]}
          allSlotsAuto={false}
          disabled={false}
          onToggleAutoAll={vi.fn()}
          onToggleSlotAuto={vi.fn()}
          onChangeSlotRole={vi.fn()}
          onChangeSlotModel={vi.fn()}
          onChangeSlotEffect={vi.fn()}
          onToggleSlotSubagents={onToggleSlot}
        />
      </div>,
    );

    const coordBarToggle = screen.getByTestId('handoff-coordinator-subagents-toggle');
    expect(coordBarToggle).toHaveTextContent('서브 OFF');
    await user.click(coordBarToggle);
    expect(onToggleCoord).toHaveBeenCalledTimes(1);

    expect(screen.getByTestId('handoff-slot-subagents-1')).toHaveTextContent('탐색 서브 ON');
    expect(screen.getByTestId('handoff-slot-subagents-2')).toHaveTextContent('서브 OFF');
    expect(screen.getByTestId('handoff-slot-subagents-3')).toHaveTextContent('검증 서브 ON');

    await user.click(screen.getByTestId('handoff-slot-subagents-2'));
    expect(onToggleSlot).toHaveBeenCalledWith(2);
  });

  it('isolates @worker-2 subagent toggle from @coordinator when starting from empty or single-slot autonomous agentSlots', async () => {
    const user = userEvent.setup();
    const WORKER_2_ID = parseNodeId('0195b000-0000-7000-8000-000000000014');
    const fourNodeAutonomousDag: DagStateView = {
      kind: 'found',
      goalId: GOAL_ID,
      dagRevision: 1,
      headRevision: 1,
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
      lineage: [],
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
          onSelectDagRun={vi.fn()}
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
