import '@testing-library/jest-dom/vitest';
import { useState, type ReactElement } from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { DagStudioCanvasView } from '../../src/renderer/components/center/DagStudioCanvasView';
import { SwarmStudioCanvasView } from '../../src/renderer/components/center/SwarmStudioCanvasView';
import { planAutonomousRecruitment } from '../../src/renderer/api/autonomousSwarmRecruit';
import {
  projectOrchestrationWaveToDagState,
  reconstructDagAgentSlotsFromSwarm,
} from '../../src/renderer/components/center/waveDagProjection';
import type {
  AgentProfileView,
  SwarmBoardMessageView,
  SwarmMemberView,
  SwarmRunView,
} from '../../src/renderer/components/types/uiModels';

afterEach(() => {
  cleanup();
});

const WORKSPACE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const RUN_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const COORD_ID = '11111111-1111-4111-8111-111111111111';
const WORKER_1_ID = '22222222-2222-4222-8222-222222222221';
const WORKER_2_ID = '22222222-2222-4222-8222-222222222222';
const VERIFIER_ID = '33333333-3333-4333-8333-333333333331';

function makeProfiles(): readonly AgentProfileView[] {
  return [
    {
      profileId: 'prof-coord',
      stableName: 'coord-astra',
      displayName: 'Astra Coordinator',
      providerFamily: 'openai',
      cliEngine: 'codex',
      preferredModel: 'gpt-6.2-astra',
      preferredReasoning: 'high',
      lifecycleState: 'ACTIVE',
      baseCapabilities: [],
      revision: 1,
    },
    {
      profileId: 'prof-worker-1',
      stableName: 'worker-luna',
      displayName: 'Luna Worker',
      providerFamily: 'openai',
      cliEngine: 'codex',
      preferredModel: 'gpt-6-luna',
      preferredReasoning: 'max',
      lifecycleState: 'ACTIVE',
      baseCapabilities: [],
      revision: 1,
    },
    {
      profileId: 'prof-worker-2',
      stableName: 'worker-neon',
      displayName: 'Neon Worker',
      providerFamily: 'google',
      cliEngine: 'agy',
      preferredModel: 'gemini-4-neon',
      preferredReasoning: 'high',
      lifecycleState: 'ACTIVE',
      baseCapabilities: [],
      revision: 1,
    },
    {
      profileId: 'prof-verifier',
      stableName: 'verifier-sol',
      displayName: 'Sol Verifier',
      providerFamily: 'openai',
      cliEngine: 'codex',
      preferredModel: 'gpt-6.2-sol',
      preferredReasoning: 'xhigh',
      lifecycleState: 'ACTIVE',
      baseCapabilities: [],
      revision: 1,
    },
  ];
}

function makeThreeWaveSwarmFixture(params: {
  readonly worker1Working: boolean;
  readonly coordinatorFailedFirstTurn?: boolean;
}): SwarmRunView {
  const worker1Brief = [
    'OWNED_FILES: crates/gateway-http/src/routes.rs, crates/gateway-http/src/error.rs',
    '- Preserve 409 conflict wire payload on duplicate host_path registration.',
    '- Run cargo test via rust-ssd launcher before reporting.',
  ].join('\n');
  const worker2Brief = [
    'OWNED_FILES: crates/gateway-registry/src/store.rs',
    '- Isolate SQLite transaction boundary without touching HTTP routes.',
  ].join('\n');
  const verifierBrief = [
    'Verify disjoint OWNED_FILES compliance and zero wire regressions across Stage 2 commits.',
  ].join('\n');

  const messages: readonly SwarmBoardMessageView[] = [
    {
      messageId: 'msg-1',
      sequence: 1,
      authorRosterName: 'operator',
      recipients: [],
      mentionsAll: false,
      body: '[실행 계획 컨텍스트 1/2]\nheterarchy-gateway 하네스 정합 리팩토링 전체 실행 계획 본문 1부',
      submittedAtMs: 1_000,
    },
    {
      messageId: 'msg-2',
      sequence: 2,
      authorRosterName: 'operator',
      recipients: ['coordinator'],
      mentionsAll: false,
      body: '@coordinator\n\n[실행 계획 컨텍스트 2/2]\n실패 계약을 먼저 고정한 뒤 경계·DI를 강화한다.\n\n[HETERARCHY DAG HARNESS CONTRACT] Autonomous 3-Wave Pipeline:\n- Stage 1 (@coordinator, read-only): decompose disjoint worker slices.',
      submittedAtMs: 1_010,
    },
    ...(params.coordinatorFailedFirstTurn === true
      ? []
      : [
          {
            messageId: 'msg-3',
            sequence: 3,
            authorRosterName: 'coordinator',
            recipients: [],
            mentionsAll: false,
            body: [
              'worker-1: OWNED_FILES: crates/gateway-http/src/routes.rs',
              'worker-2: OWNED_FILES: crates/gateway-registry/src/store.rs',
              'verifier-1: Verify disjoint OWNED_FILES compliance',
              '',
              '## Stage 1 Architecture Decomposition',
              '- Partitioned HTTP error contract vs registry store.',
            ].join('\n'),
            submittedAtMs: 2_000,
          },
          {
            messageId: 'msg-4',
            sequence: 4,
            authorRosterName: 'coordinator',
            recipients: ['worker-1'],
            mentionsAll: false,
            body: `@worker-1\n${worker1Brief}`,
            submittedAtMs: 2_010,
          },
          {
            messageId: 'msg-5',
            sequence: 5,
            authorRosterName: 'coordinator',
            recipients: ['worker-2'],
            mentionsAll: false,
            body: `@worker-2\n${worker2Brief}`,
            submittedAtMs: 2_020,
          },
          {
            messageId: 'msg-6',
            sequence: 6,
            authorRosterName: 'coordinator',
            recipients: ['verifier-1'],
            mentionsAll: false,
            body: `@verifier-1\n${verifierBrief}`,
            submittedAtMs: 2_030,
          },
        ]),
  ];

  const members: readonly SwarmMemberView[] =
    params.coordinatorFailedFirstTurn === true
      ? [
          {
            memberId: COORD_ID,
            rosterName: 'coordinator',
            roleKind: 'COORDINATOR',
            workspaceMode: 'INHERIT',
            worktreePath: null,
            memberState: 'STOPPED',
            profileId: 'prof-coord',
            cliEngine: 'codex',
            preferredModel: 'gpt-6.2-astra',
            preferredReasoning: 'high',
            modelLabel: 'gpt-6.2-astra · high',
            committedSeenSeq: 0,
            inflightTargetSeq: 0,
            activeSnapshotId: null,
            turnsUsed: 0,
          },
        ]
      : [
          {
            memberId: COORD_ID,
            rosterName: 'coordinator',
            roleKind: 'COORDINATOR',
            workspaceMode: 'INHERIT',
            worktreePath: null,
            memberState: 'WAITING',
            profileId: 'prof-coord',
            cliEngine: 'codex',
            preferredModel: 'gpt-6.2-astra',
            preferredReasoning: 'high',
            modelLabel: 'gpt-6.2-astra · high',
            committedSeenSeq: 2,
            inflightTargetSeq: 2,
            activeSnapshotId: null,
            turnsUsed: 1,
          },
          {
            memberId: WORKER_1_ID,
            rosterName: 'worker-1',
            roleKind: 'WORKER',
            workspaceMode: 'SHARE',
            worktreePath: '/tmp/wt-1',
            memberState: params.worker1Working ? 'WORKING' : 'WAITING',
            profileId: 'prof-worker-1',
            cliEngine: 'codex',
            preferredModel: 'gpt-6-luna',
            preferredReasoning: 'max',
            modelLabel: 'gpt-6-luna · max',
            committedSeenSeq: 2,
            inflightTargetSeq: params.worker1Working ? 4 : 2,
            activeSnapshotId: params.worker1Working ? 'snap-w1' : null,
            turnsUsed: params.worker1Working ? 0 : 1,
          },
          {
            memberId: WORKER_2_ID,
            rosterName: 'worker-2',
            roleKind: 'WORKER',
            workspaceMode: 'SHARE',
            worktreePath: '/tmp/wt-2',
            memberState: 'WAKE_QUEUED',
            profileId: 'prof-worker-2',
            cliEngine: 'agy',
            preferredModel: 'gemini-4-neon',
            preferredReasoning: 'high',
            modelLabel: 'gemini-4-neon · high',
            committedSeenSeq: 0,
            inflightTargetSeq: 0,
            activeSnapshotId: null,
            turnsUsed: 0,
          },
          {
            memberId: VERIFIER_ID,
            rosterName: 'verifier-1',
            roleKind: 'VERIFIER',
            workspaceMode: 'INHERIT',
            worktreePath: null,
            memberState: 'WAKE_QUEUED',
            profileId: 'prof-verifier',
            cliEngine: 'codex',
            preferredModel: 'gpt-6.2-sol',
            preferredReasoning: 'xhigh',
            modelLabel: 'gpt-6.2-sol · xhigh',
            committedSeenSeq: 0,
            inflightTargetSeq: 0,
            activeSnapshotId: null,
            turnsUsed: 0,
          },
        ];

  return {
    swarmRunId: RUN_ID,
    workspaceId: WORKSPACE_ID,
    title: '3-Wave DAG',
    state: 'ACTIVE',
    maxMembers: 4,
    requiredVerifierQuorum: 1,
    totalTurnsUsed: 1,
    maxTotalTurns: 16,
    committedSeenWatermark: 2,
    members,
    messages,
    verdicts: [],
    convergedCommitOid: null,
    convergedTreeBlake3Hex: null,
    convergedDiffDigestHex: null,
    settlementId: null,
    settledFileCount: null,
    outboxSequence: null,
  };
}

describe('Per-node dispatched prompt visibility across DAG Studio & Swarm Studio', () => {
  it('displays the exact in-flight wakeup window and full multi-line OWNED_FILES brief for a RUNNING DAG node even before first stream bytes arrive', async () => {
    const user = userEvent.setup();
    const swarm = makeThreeWaveSwarmFixture({ worker1Working: true });
    const projected = projectOrchestrationWaveToDagState({
      dagState: { kind: 'none' },
      activeThreadSummary: {
        id: 'thread-dag-1',
        workspaceId: WORKSPACE_ID,
        goalId: null,
        swarmRunId: RUN_ID,
        executionMode: 'dag',
        title: 'heterarchy-gateway 리팩토링',
        relativeAge: 'now',
        unread: false,
        branchName: 'main',
      },
      activeDraftTurn: null,
      resolvedActiveThread: null,
      swarmRun: swarm,
      swarmHistory: [swarm],
      getSwarmExecutionMode: () => 'dag',
      activeWorkspaceId: WORKSPACE_ID,
    });
    expect(projected).not.toBeNull();
    if (projected === null) return;
    const verifiedProjected = projected;

    function StudioHarness(): ReactElement {
      const [selectedId, setSelectedId] = useState<string>(WORKER_1_ID);
      return (
        <DagStudioCanvasView
          dagState={verifiedProjected.dagState}
          dagHistory={[verifiedProjected.dagRunItem]}
          activeDagRunId={verifiedProjected.dagRunItem.dagRunId}
          selectedNodeId={selectedId}
          dagProgress={verifiedProjected.dagProgress}
          linkedSwarm={verifiedProjected.matchedSwarm}
          stream={null}
          approvalMode="full_access"
          isProjectedWaveRun={true}
          onSelectDagRun={() => undefined}
          onSelectNode={setSelectedId}
          onBackToConversation={() => undefined}
        />
      );
    }

    render(<StudioHarness />);

    const execScreen = screen.getByTestId('dag-agent-execution-screen');
    // Even with stream === null, the 3-tab bar is visible and Main tab renders the waiting placeholder
    expect(within(execScreen).getByTestId('stream-empty-main-placeholder').textContent).toContain(
      '실행 프로세스 연결 및 초기 CLI 출력을 수신하는 중입니다',
    );
    expect(within(execScreen).getByTestId('stream-tab-prompt-live-dot')).toBeTruthy();

    // Open Dispatched Prompt tab on @worker-1 (WORKING on seq 3..=4, must NOT leak seq 5 @worker-2 or seq 6 @verifier-1)
    await user.click(within(execScreen).getByTestId('stream-tab-prompt'));

    expect(within(execScreen).getByTestId('node-prompt-delivery-badge')).toHaveTextContent(
      '현재 실행 중인 입력 프롬프트',
    );
    const assignedBrief = within(execScreen).getByTestId('node-prompt-assigned-brief');
    expect(assignedBrief.textContent).toContain(
      'OWNED_FILES: crates/gateway-http/src/routes.rs, crates/gateway-http/src/error.rs',
    );
    expect(assignedBrief.textContent).toContain(
      'Preserve 409 conflict wire payload on duplicate host_path registration.',
    );

    // Exact wakeup messages in claimed window (seq 3 and seq 4 only; seq 5 @worker-2 excluded)
    // Markdown headings and list items are rendered structurally instead of raw `## ` syntax
    const msg3 = within(execScreen).getByTestId('node-prompt-message-seq-3');
    expect(msg3.querySelector('h3')?.textContent).toBe('Stage 1 Architecture Decomposition');
    expect(within(execScreen).getByTestId('node-prompt-message-seq-4')).toBeTruthy();
    expect(within(execScreen).queryByTestId('node-prompt-message-seq-5')).toBeNull();
    expect(within(execScreen).queryByTestId('node-prompt-message-seq-6')).toBeNull();

    // Switch to Raw CLI envelope view -> shows exact wakeup header, sequence range, and policy
    await user.click(within(execScreen).getByTestId('node-prompt-mode-raw'));
    const rawText = within(execScreen).getByTestId('node-prompt-raw-text').textContent;
    expect(rawText).toContain('Swarm wakeup delta for @worker-1 (role=WORKER, seq 3..=4):');
    expect(rawText).toContain('[#4 #main:@coordinator] @worker-1');
    expect(rawText).not.toContain('crates/gateway-registry/src/store.rs\n- Isolate SQLite');

    // Switching to @coordinator resets back to Main tab cleanly, and opening Prompt tab shows multi-chunk operator prompt
    await user.click(within(execScreen).getByTestId(`dag-node-switch-${COORD_ID}`));
    expect(within(execScreen).getByTestId('stream-tab-main')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await user.click(within(execScreen).getByTestId('stream-tab-prompt'));
    expect(within(execScreen).getByTestId('node-prompt-delivery-badge')).toHaveTextContent(
      '전달 완료된 실행 프롬프트',
    );
    expect(within(execScreen).getByTestId('node-prompt-message-seq-1').textContent).toContain(
      '컨텍스트 1/2',
    );
    expect(within(execScreen).getByTestId('node-prompt-message-seq-1').textContent).toContain(
      '전체 실행 계획 본문 1부',
    );
    expect(within(execScreen).getByTestId('node-prompt-message-seq-2').textContent).toContain(
      '[HETERARCHY DAG HARNESS CONTRACT] Autonomous 3-Wave Pipeline:',
    );
  });

  it('preserves full multi-chunk prompt visibility when @coordinator fails on turn 1 (committedSeenSeq=0) and preserves multi-line worker briefs on slot reconstruction', async () => {
    const user = userEvent.setup();
    const failedCoordSwarm = makeThreeWaveSwarmFixture({
      worker1Working: false,
      coordinatorFailedFirstTurn: true,
    });
    const projected = projectOrchestrationWaveToDagState({
      dagState: { kind: 'none' },
      activeThreadSummary: {
        id: 'thread-dag-failed',
        workspaceId: WORKSPACE_ID,
        goalId: null,
        swarmRunId: RUN_ID,
        executionMode: 'dag',
        title: '실패한 Stage 1 점검',
        relativeAge: 'now',
        unread: false,
        branchName: 'main',
      },
      activeDraftTurn: null,
      resolvedActiveThread: null,
      swarmRun: failedCoordSwarm,
      swarmHistory: [failedCoordSwarm],
      getSwarmExecutionMode: () => 'dag',
      activeWorkspaceId: WORKSPACE_ID,
    });
    expect(projected).not.toBeNull();
    if (projected === null) return;

    render(
      <DagStudioCanvasView
        dagState={projected.dagState}
        dagHistory={[projected.dagRunItem]}
        activeDagRunId={projected.dagRunItem.dagRunId}
        selectedNodeId={COORD_ID}
        dagProgress={projected.dagProgress}
        linkedSwarm={projected.matchedSwarm}
        stream={null}
        onSelectDagRun={() => undefined}
        onSelectNode={() => undefined}
        onBackToConversation={() => undefined}
      />,
    );

    await user.click(screen.getByTestId('stream-tab-prompt'));
    // Even though SQLite preserved committedSeenSeq=0 on failure, both operator chunks are surfaced
    expect(screen.getByTestId('node-prompt-message-seq-1').textContent).toContain(
      '전체 실행 계획 본문 1부',
    );
    expect(screen.getByTestId('node-prompt-message-seq-2').textContent).toContain(
      '실패 계약을 먼저 고정한 뒤 경계·DI를 강화한다.',
    );

    // Verify reconstructDagAgentSlotsFromSwarm preserves full multi-line @worker-1 OWNED_FILES brief
    const fullSwarm = makeThreeWaveSwarmFixture({ worker1Working: false });
    const reconstructed = reconstructDagAgentSlotsFromSwarm(fullSwarm, makeProfiles());
    const worker1Slot = reconstructed.find((s) => s.rosterName === 'worker-1');
    expect(worker1Slot?.objective).toContain(
      'Preserve 409 conflict wire payload on duplicate host_path registration.',
    );
    expect(worker1Slot?.modelId).toBe('gpt-6-luna');
    expect(worker1Slot?.effect).toBe('max');
  });

  it('exposes the Dispatched Prompt tab for Swarm Studio members even while awaiting live stream output', async () => {
    const user = userEvent.setup();
    const swarm = makeThreeWaveSwarmFixture({ worker1Working: true });

    render(
      <SwarmStudioCanvasView
        swarm={swarm}
        swarmHistory={[swarm]}
        profiles={makeProfiles()}
        mutationsLocked={false}
        selectedMemberName="worker-1"
        memberStream={null}
        approvalMode="full_access"
        onSelectSwarmRun={() => undefined}
        onSelectMember={() => undefined}
        onSwitchMemberModel={() => Promise.resolve()}
        onPostBoardMessage={() => Promise.resolve()}
        onBackToConversation={() => undefined}
      />,
    );

    expect(screen.getByTestId('stream-empty-main-placeholder').textContent).toContain(
      '@worker-1 에이전트의 실시간 출력 스트림을 대기 중입니다.',
    );
    await user.click(screen.getByTestId('stream-tab-prompt'));
    expect(screen.getByTestId('node-prompt-delivery-badge')).toHaveTextContent(
      '현재 실행 중인 입력 프롬프트',
    );
    expect(screen.getByTestId('node-prompt-assigned-brief').textContent).toContain(
      'OWNED_FILES: crates/gateway-http/src/routes.rs, crates/gateway-http/src/error.rs',
    );
  });

  it('prevents duplicate worker briefs both when @coordinator omits swarm-recruit (prose table) and when workers start at committedSeenSeq=0', () => {
    const proseOnlyCoordinatorOutput = [
      '## Stage 1 분담표',
      '| 순서 | worker-1 | worker-2 | 진입 조건 |',
      '| --- | --- | --- | --- |',
      '| G1 | S1-A 스코프 락 레지스트리 | S1-B chat 스트림 취소 + S1-C Redis 정리 | 즉시 |',
      '',
      '- **worker-1 S1-A:** `app/console/application/hub/console_project_scope_app.py` 전담 구현',
      '- **worker-2 S1-B:** `app/console/application/console_chat_stream_app.py` 전담 구현',
    ].join('\n');

    const fallbackPlan = planAutonomousRecruitment({
      coordinatorResponse: proseOnlyCoordinatorOutput,
      originalPrompt: '2만 자짜리 공통 전체 계획서 본문',
      maxMembers: 4,
      coordinatorModelId: 'gpt-6.2-astra',
      coordinatorProvider: 'codex',
      coordinatorEffect: 'high',
    });
    const w1 = fallbackPlan.members.find((m) => m.rosterName === 'worker-1');
    const w2 = fallbackPlan.members.find((m) => m.rosterName === 'worker-2');
    expect(w1).toBeDefined();
    expect(w2).toBeDefined();
    expect(w1?.brief).not.toBe(w2?.brief);
    expect(w1?.brief).toContain('console_project_scope_app.py');
    expect(w1?.brief).not.toContain('console_chat_stream_app.py');
    expect(w2?.brief).toContain('console_chat_stream_app.py');
    expect(w2?.brief).not.toContain('console_project_scope_app.py');

    // Also deduplicates overlapping OWNED_FILES and identical briefs in explicit swarm-recruit JSON
    const duplicatedJsonOutput = [
      proseOnlyCoordinatorOutput,
      '```swarm-recruit',
      JSON.stringify({
        members: [
          {
            rosterName: 'worker-1',
            role: 'worker',
            model: 'gpt-6-luna',
            effect: 'max',
            allowSubagents: false,
            brief: 'OWNED_FILES: app/shared.py, app/a.py\nImplement everything.',
          },
          {
            rosterName: 'worker-2',
            role: 'worker',
            model: 'gemini-4-neon',
            effect: 'high',
            allowSubagents: false,
            brief: 'OWNED_FILES: app/shared.py, app/a.py\nImplement everything.',
          },
        ],
      }),
      '```',
    ].join('\n');

    const dedupedPlan = planAutonomousRecruitment({
      coordinatorResponse: duplicatedJsonOutput,
      originalPrompt: '공통 계획서',
      maxMembers: 4,
      coordinatorModelId: 'gpt-6.2-astra',
      coordinatorProvider: 'codex',
      coordinatorEffect: 'high',
    });
    const dw1 = dedupedPlan.members.find((m) => m.rosterName === 'worker-1');
    const dw2 = dedupedPlan.members.find((m) => m.rosterName === 'worker-2');
    expect(dw1?.brief).not.toBe(dw2?.brief);
    expect(dw2?.brief).toContain('console_chat_stream_app.py');
  });
});
