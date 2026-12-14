import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import App from '../../src/renderer/App';
import type {
  ConsoleDagRunConvergenceResponse,
  ConsoleProjectItem,
  DagBlueprintDraftItem,
  DagRun,
} from '../../src/renderer/api/types';
import { DagStudioCanvasView } from '../../src/renderer/components/center/DagStudioCanvasView';
import { ProjectRunsView } from '../../src/renderer/components/executions/ProjectRunsView';
import type { DagNodeView, DagRunView } from '../../src/renderer/components/types/uiModels';
import {
  parseDagRunId,
  parseDagRunRevision,
  parseGoalId,
  parseSha256Hex,
  parseWorkspaceId,
} from '../../src/shared/ids';

const WORKSPACE_ID = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
const DAG_RUN_ID = parseDagRunId('22222222-2222-4222-8222-222222222222');
const DAG_RUN_ID_2 = parseDagRunId('22222222-2222-4222-8222-222222222229');
const PROFILE_ID = '33333333-3333-4333-8333-333333333333';
const GOAL_ID = parseGoalId('44444444-4444-4444-8444-444444444444');
const SHA_1 = parseSha256Hex('a'.repeat(64));
const SHA_2 = parseSha256Hex('b'.repeat(64));

function buildSixRoleNodes(): readonly DagNodeView[] {
  return [
    {
      nodeId: 'researcher-1',
      ordinal: 1,
      title: '@researcher-1',
      objective: 'Inspect APFS Volume UUID paths read-only',
      acceptance: ['모델: gemini-4-carbon · medium'],
      lifecycle: 'completed',
      lifecycleReason: null,
      status: 'completed',
      waitingOn: [],
      revision: 1,
      evidenceCount: 1,
      snapshotId: null,
      roleKind: 'RESEARCHER',
      usageReceipt: {
        observedModelId: 'gemini-4-carbon',
        inputTokens: 1500,
        cachedInputTokens: 400,
        outputTokens: 320,
        reasoningTokens: 90,
        toolCallCount: 4,
        totalCostUsd: 0.015,
      },
    },
    {
      nodeId: 'coordinator',
      ordinal: 2,
      title: '@coordinator',
      objective: 'Assign disjoint slices & max_rounds=3',
      acceptance: ['모델: gpt-6.2-astra · high'],
      lifecycle: 'completed',
      lifecycleReason: null,
      status: 'completed',
      waitingOn: ['researcher-1'],
      revision: 1,
      evidenceCount: 1,
      snapshotId: null,
      roleKind: 'COORDINATOR',
    },
    {
      nodeId: 'worker-1',
      ordinal: 3,
      title: '@worker-1',
      objective: 'Implement v79 workspace binding table',
      acceptance: ['모델: gpt-6.2-luna · max'],
      lifecycle: 'active',
      lifecycleReason: null,
      status: 'active',
      waitingOn: ['coordinator'],
      revision: 2,
      evidenceCount: 1,
      snapshotId: null,
      roleKind: 'WORKER',
      usageReceipt: {
        observedModelId: 'gpt-6.2-luna',
        inputTokens: 4200,
        cachedInputTokens: 1200,
        outputTokens: 1850,
        reasoningTokens: 640,
        toolCallCount: 11,
        totalCostUsd: 0.082,
      },
    },
    {
      nodeId: 'reviewer-1',
      ordinal: 4,
      title: '@reviewer-1',
      objective: 'Audit SQLite tx isolation & WAL preflight',
      acceptance: ['모델: gpt-6.2-sol · xhigh'],
      lifecycle: 'completed',
      lifecycleReason: null,
      status: 'completed',
      waitingOn: ['worker-1'],
      revision: 1,
      evidenceCount: 1,
      snapshotId: null,
      roleKind: 'REVIEWER',
    },
    {
      nodeId: 'verifier-1',
      ordinal: 5,
      title: '@verifier-1',
      objective: 'Execute cargo xtask persistence/ci gates',
      acceptance: ['모델: gpt-6.2-sol · xhigh'],
      lifecycle: 'pending',
      lifecycleReason: null,
      status: 'pending',
      waitingOn: ['reviewer-1'],
      revision: 1,
      evidenceCount: 0,
      snapshotId: null,
      roleKind: 'VERIFIER',
    },
    {
      nodeId: 'synthesizer-1',
      ordinal: 6,
      title: '@synthesizer-1',
      objective: 'Prepare owner handoff ADR summary',
      acceptance: ['모델: claude-sonnet-4-6 · high'],
      lifecycle: 'pending',
      lifecycleReason: null,
      status: 'pending',
      waitingOn: ['verifier-1'],
      revision: 1,
      evidenceCount: 0,
      snapshotId: null,
      roleKind: 'SYNTHESIZER',
    },
  ];
}

function buildConvergenceFixture(): ConsoleDagRunConvergenceResponse {
  return {
    workspaceId: WORKSPACE_ID,
    dagRunId: DAG_RUN_ID,
    convergenceLoop: { maxRounds: 3, requireReviewerGate: true },
    rounds: [
      {
        roundOrdinal: 1,
        workerAttempt: 1,
        reviewerVerdict: 'REJECTED',
        verifierOutcome: 'SKIPPED_FAST_FAIL',
        circuitTrippedKind: 'NONE',
        candidateTreeBlake3Hex: 'c'.repeat(64),
        diffDigestHex: 'd'.repeat(64),
        verifierSkipped: true,
        rejectionSummary: 'Reviewer fast-fail: remove I/O inside unchecked_transaction',
      },
      {
        roundOrdinal: 2,
        workerAttempt: 2,
        reviewerVerdict: 'APPROVED',
        verifierOutcome: 'PASSED',
        circuitTrippedKind: 'NONE',
        candidateTreeBlake3Hex: 'e'.repeat(64),
        diffDigestHex: 'f'.repeat(64),
        verifierSkipped: false,
        rejectionSummary: null,
      },
      {
        roundOrdinal: 3,
        workerAttempt: 3,
        reviewerVerdict: 'REJECTED',
        verifierOutcome: 'SKIPPED_FAST_FAIL',
        circuitTrippedKind: 'MAX_ROUNDS_EXCEEDED',
        candidateTreeBlake3Hex: '0'.repeat(64),
        diffDigestHex: '1'.repeat(64),
        verifierSkipped: true,
        rejectionSummary: 'Reached 3/3 round bound on external FK contract; escalating to Decision Inbox',
      },
    ],
    promptReceipts: [
      {
        eventSeq: 4,
        fromNodeId: 'coordinator',
        toNodeId: 'worker-1',
        senderTurnSummary: 'Implement v79 workspace_root_binding migration.',
        structuredHandoffPacket: {
          writeFiles: ['crates/forge-persistence/src/workspace_store.rs'],
          acceptanceCriteria: [{ id: 'ac-v79', text: 'Zero I/O inside SQLite tx' }],
          rejectionFeedback: [],
          contextPackIds: ['codegraph://v79-binding', 'alexandria://sql-rules'],
        },
        assembledCliPrompt:
          'Implement v79 workspace_root_binding migration.\n[ENGINE POLICY] Zero FS I/O inside unchecked_transaction.',
        dispatchedPromptSha256: SHA_1,
        roundOrdinal: 1,
        attemptOrdinal: 1,
      },
      {
        eventSeq: 7,
        fromNodeId: 'reviewer-1',
        toNodeId: 'worker-1',
        senderTurnSummary: 'Reject round 1: move ensure_live_observation out of tx.',
        structuredHandoffPacket: {
          writeFiles: ['crates/forge-persistence/src/workspace_store.rs'],
          acceptanceCriteria: [{ id: 'ac-v79', text: 'Zero I/O inside SQLite tx' }],
          rejectionFeedback: ['workspace_store.rs:1411 — remove tx-scoped ioreg'],
          contextPackIds: ['codegraph://tx-boundary'],
        },
        assembledCliPrompt:
          'Reject round 1: move ensure_live_observation out of tx.\n[ENGINE LOOP v2] Keep attempt v1 receipts intact.',
        dispatchedPromptSha256: SHA_2,
        roundOrdinal: 2,
        attemptOrdinal: 2,
      },
    ],
  };
}

function buildLinkedDagRun(nodes: readonly DagNodeView[]): DagRunView {
  return {
    dagRunId: DAG_RUN_ID,
    workspaceId: WORKSPACE_ID,
    title: 'v79 Binding Convergence',
    state: 'HUMAN_REVIEW',
    requiredVerifierQuorum: 1,
    totalTurnsUsed: 18,
    maxTotalTurns: 30,
    committedSeenWatermark: 7,
    members: nodes.map((node) => ({
      memberId: node.nodeId,
      rosterName: node.title.replace(/^@/, ''),
      roleKind: node.roleKind ?? 'WORKER',
      workspaceMode: 'INHERIT',
      worktreePath: null,
      memberState: 'WAITING',
      profileId: PROFILE_ID,
      modelLabel: node.acceptance[0]?.replace('모델: ', '') ?? 'gpt-6.2-sol · high',
      committedSeenSeq: 7,
      inflightTargetSeq: 7,
      activeSnapshotId: null,
      usageReceipt: node.usageReceipt ?? null,
      turnsUsed: 1,
    })),
    events: [],
    verdicts: [],
    convergedCommitOid: null,
    convergedTreeBlake3Hex: null,
    convergedDiffDigestHex: null,
    settlementId: null,
    settledFileCount: null,
    outboxSequence: null,
  };
}

describe('Wave 2A U3 Hybrid DAG Studio, #seq Edge Inspector & Master-Detail Executions', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('supports round time-travel, Reviewer fast-fail, circuit breaker escalation jump, R4 usage pills, and 4-tab #seq inspector', async () => {
    const user = userEvent.setup();
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(globalThis.navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    const onOpenDecisionInbox = vi.fn();
    const nodes = buildSixRoleNodes();
    const convergence = buildConvergenceFixture();
    const linkedDagRun = buildLinkedDagRun(nodes);
    const edges = [
      { upstream: 'researcher-1', downstream: 'coordinator' },
      { upstream: 'coordinator', downstream: 'worker-1' },
      { upstream: 'worker-1', downstream: 'reviewer-1' },
      { upstream: 'reviewer-1', downstream: 'worker-1' },
      { upstream: 'reviewer-1', downstream: 'verifier-1' },
      { upstream: 'verifier-1', downstream: 'synthesizer-1' },
    ];

    function Harness(): ReactElement {
      const [selectedNodeId, setSelectedNodeId] = useState<string | null>('researcher-1');
      return (
        <DagStudioCanvasView
          dagState={{ kind: 'found', goalId: GOAL_ID, dagRevision: 1, headRevision: 1, nodes, edges, lineage: [] }}
          dagHistory={[
            {
              dagRunId: DAG_RUN_ID,
              goalId: GOAL_ID,
              title: 'v79 Binding Convergence',
              dagRevision: 1,
              state: 'ACTIVE',
              updatedAtLabel: 'live',
              nodes,
              edges,
              lineage: [],
            },
          ]}
          activeDagRunId={DAG_RUN_ID}
          selectedNodeId={selectedNodeId}
          linkedDagRun={linkedDagRun}
          convergenceProjection={convergence}
          stream={null}
          onSelectDagRun={() => undefined}
          onSelectNode={setSelectedNodeId}
          onOpenDecisionInbox={onOpenDecisionInbox}
          onBackToConversation={() => undefined}
        />
      );
    }

    render(<Harness />);

    // Renders 6-role cards, R4 usage pills, and bounded convergence container
    expect(screen.getByTestId('dag-bounded-convergence-loop-container')).toBeTruthy();
    expect(screen.getByTestId('dag-usage-receipt-researcher-1').textContent).toContain('gemini-4-carbon');
    expect(screen.getByTestId('dag-usage-receipt-worker-1').textContent).toContain('4.2k/1.9k');

    // Detailed usage receipt does NOT duplicate tool-call count inside <dt>
    const detailedUsage = screen.getByTestId('dag-usage-receipt-detail-researcher-1');
    expect(within(detailedUsage).getByText('도구')).toBeTruthy();
    expect(within(detailedUsage).getByText('4')).toBeTruthy();
    expect(within(detailedUsage).queryByText(/도구\s*4회/)).toBeNull();

    // Default latest Round 3 shows circuit trip & 1-click escalation jump to Decision Inbox
    expect(screen.getByTestId('dag-loop-circuit-breaker-badge')).toBeTruthy();
    await user.click(screen.getByTestId('dag-loop-jump-decision-inbox-btn'));
    expect(onOpenDecisionInbox).toHaveBeenCalledWith(DAG_RUN_ID);

    // Time-travel to Round 1 (Reviewer fast-fail) & Round 2 (Converged PASS)
    await user.click(screen.getByTestId('dag-loop-round-tab-1'));
    expect(screen.getByTestId('dag-loop-reviewer-fast-fail-badge')).toBeTruthy();
    expect(screen.getByTestId('dag-loop-rejection-reason').textContent).toContain(
      'remove I/O inside unchecked_transaction',
    );
    await user.click(screen.getByTestId('dag-loop-round-tab-2'));
    expect(screen.queryByTestId('dag-loop-reviewer-fast-fail-badge')).toBeNull();
    expect(screen.getByTestId('dag-loop-round-status-badge').textContent).toContain('수렴 통과');

    // Click #seq 7 feedback pill -> opens 4-tab Edge Prompt Inspector
    await user.click(screen.getByTestId('dag-edge-seq-pill-7'));
    const edgeInspector = screen.getByTestId('dag-edge-prompt-inspector-pane');

    // Tab 1: Structured packet
    expect(within(edgeInspector).getByTestId('node-prompt-structured-packet').textContent).toContain(
      'crates/forge-persistence/src/workspace_store.rs',
    );
    expect(within(edgeInspector).getByTestId('node-prompt-structured-packet').textContent).toContain(
      'codegraph://tx-boundary',
    );

    // Tab 2: Raw CLI + SHA-256 copy
    await user.click(within(edgeInspector).getByTestId('node-prompt-mode-raw'));
    expect(within(edgeInspector).getByTestId('node-prompt-sha256-badge').textContent).toContain(
      '검증',
    );
    expect(within(edgeInspector).getByTestId('node-prompt-raw-text').textContent).toContain(
      'Keep attempt v1 receipts intact',
    );
    await user.click(within(edgeInspector).getByTestId('node-prompt-copy-sha256-btn'));
    expect(writeTextMock).toHaveBeenCalledWith(SHA_2);

    // Tab 3: Sender vs Assembled Diff
    await user.click(within(edgeInspector).getByTestId('node-prompt-mode-assembly_diff'));
    expect(within(edgeInspector).getByTestId('node-prompt-assembly-diff-panel').textContent).toContain(
      '[ENGINE LOOP v2]',
    );

    // Tab 4: Attempt-over-Attempt Diff (v1 -> v2)
    await user.click(within(edgeInspector).getByTestId('node-prompt-mode-attempt_diff'));
    const attemptPanel = within(edgeInspector).getByTestId('node-prompt-attempt-diff-panel');
    expect(attemptPanel.textContent).toContain('v1 -> v2');
    expect(attemptPanel.textContent).toContain('[ENGINE POLICY]');

    // Also inspect 6-role matrix switcher
    await user.click(screen.getByTestId('dag-studio-view-roles'));
    expect(screen.getByTestId('dag-hybrid-roles-matrix')).toBeTruthy();
    expect(screen.getByTestId('dag-role-matrix-card-REVIEWER')).toBeTruthy();
    expect(screen.getByTestId('dag-role-matrix-card-SYNTHESIZER')).toBeTruthy();
  });

  it('gracefully degrades 4-tab prompt inspector when legacy run lacks EdgeDispatchedPromptReceipt', async () => {
    const user = userEvent.setup();
    const legacyNodes: readonly DagNodeView[] = [
      {
        nodeId: 'coordinator',
        ordinal: 1,
        title: '@coordinator',
        objective: 'Legacy wave objective',
        acceptance: [],
        lifecycle: 'completed',
        lifecycleReason: null,
        status: 'completed',
        waitingOn: [],
        revision: 1,
        evidenceCount: 1,
        snapshotId: null,
      },
    ];

    render(
      <DagStudioCanvasView
        dagState={{
          kind: 'found',
          goalId: GOAL_ID,
          dagRevision: 1,
          headRevision: 1,
          nodes: legacyNodes,
          edges: [],
          lineage: [],
        }}
        dagHistory={[]}
        activeDagRunId={null}
        selectedNodeId="coordinator"
        stream={null}
        onSelectDagRun={() => undefined}
        onSelectNode={() => undefined}
        onBackToConversation={() => undefined}
      />,
    );

    // Legacy details show fallback "usage not reported" and fallback SHA/attempt views without crashing
    expect(screen.getByTestId('dag-node-execution-details').textContent).toContain('보고하지 않았습니다');
    await user.click(screen.getByTestId('stream-tab-prompt'));
    await user.click(screen.getByTestId('node-prompt-mode-raw'));
    expect(screen.getByTestId('node-prompt-sha256-badge').textContent).toContain('레거시');
    await user.click(screen.getByTestId('node-prompt-mode-attempt_diff'));
    expect(screen.getByTestId('node-prompt-attempt-diff-empty')).toBeTruthy();
  });

  it('renders Master-Detail executions Studio directly from convergence & blueprint drafts in ProjectRunsView', async () => {
    const project: ConsoleProjectItem = {
      projectId: WORKSPACE_ID,
      workspaceId: WORKSPACE_ID,
      displayName: 'alpha',
      hostPath: '/tmp/alpha',
      createdAtMs: 1_000,
      updatedAtMs: 2_000,
    };
    const run: DagRun = {
      dagRunId: DAG_RUN_ID,
      workspaceId: WORKSPACE_ID,
      title: 'Live Hybrid Run',
      state: 'HUMAN_REVIEW',
      maxMembers: 6,
      maxSpawnDepth: 2,
      maxTotalTurns: 30,
      totalTurnsUsed: 9,
      requiredVerifierQuorum: 1,
      baselineCommitOid: 'a'.repeat(40),
      baselineTreeBlake3Hex: 'a'.repeat(64),
      convergedCommitOid: null,
      convergedTreeBlake3Hex: null,
      convergedDiffDigestHex: null,
      settlementRequestId: null,
      revision: parseDagRunRevision(1),
      createdAtMs: 1_000,
      updatedAtMs: 3_000,
      replayed: false,
    };
    const convergence = buildConvergenceFixture();

    const client = new GatewayClient({
      baseUrl: 'https://gateway.test',
      fetchImpl: (input) => {
        const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
        if (url.pathname === `/orchestrations/workspaces/${WORKSPACE_ID}/dag-runs`) {
          return Promise.resolve(new Response(JSON.stringify({ runs: [run] }), { status: 200 }));
        }
        if (url.pathname === `/orchestrations/workspaces/${WORKSPACE_ID}/dag-runs/${DAG_RUN_ID}/events`) {
          return Promise.resolve(new Response(JSON.stringify({ events: [], nextAfterSeq: null, hasMore: false }), { status: 200 }));
        }
        if (url.pathname === `/diagnostics/console/workspaces/${WORKSPACE_ID}/dag-runs/${DAG_RUN_ID}/convergence`) {
          return Promise.resolve(new Response(JSON.stringify(convergence), { status: 200 }));
        }
        return Promise.resolve(new Response('{}', { status: 404 }));
      },
    });

    const onOpenDecisionInbox = vi.fn();
    render(
      <ProjectRunsView
        client={client}
        project={project}
        online={true}
        hideRunList={true}
        selectedRunId={DAG_RUN_ID}
        onOpenDecisionInbox={onOpenDecisionInbox}
        onOpen={vi.fn()}
      />,
    );

    const directStudio = await screen.findByTestId('executions-direct-studio-canvas');
    expect(within(directStudio).getByTestId('dag-bounded-convergence-loop-container')).toBeTruthy();

    // Blueprint draft preview mode renders bounded convergence loop + launch button
    cleanup();
    const draft: DagBlueprintDraftItem = {
      id: 'sess-1:plan-1',
      sessionId: 'sess-1',
      planId: 'plan-1',
      title: 'v79 Schema Blueprint',
      promptText: 'Implement v79 slices',
      blueprint: {
        slices: [
          {
            sliceId: 'slice-research',
            title: 'Research schema',
            waveIndex: 0,
            role: 'RESEARCHER',
            objective: 'Inspect sqlite queries',
            writeFiles: [],
            nodeAcceptanceCriteria: [],
          },
          {
            sliceId: 'slice-impl',
            title: 'Build root binding',
            waveIndex: 1,
            role: 'WORKER',
            objective: 'Write workspace_root_binding',
            writeFiles: ['src/workspace_store.rs'],
            nodeAcceptanceCriteria: [],
          },
        ],
        nodeAcceptanceCriteria: {},
        recommendedRoster: [
          {
            role: 'RESEARCHER',
            rosterName: 'researcher-1',
            provider: 'agy',
            modelId: 'gemini-4-carbon',
            effect: 'medium',
            objective: null,
            allowSubagents: true,
            writeFiles: null,
          },
        ],
        taskLane: 'deep_architecture',
        convergenceLoop: { maxRounds: 4, requireReviewerGate: true },
      },
      generatedAtMs: 5_000,
      launchedRunId: null,
    };

    const onLaunchBlueprint = vi.fn();
    render(
      <ProjectRunsView
        client={client}
        project={project}
        online={true}
        hideRunList={true}
        blueprintDrafts={[draft]}
        selectedBlueprintId={draft.id}
        onLaunchBlueprint={onLaunchBlueprint}
        onOpen={vi.fn()}
      />,
    );

    const preview = await screen.findByTestId('executions-blueprint-studio-preview');
    expect(within(preview).getByTestId('dag-bounded-convergence-loop-container')).toBeTruthy();
    await userEvent.setup().click(screen.getByTestId('executions-launch-blueprint-btn'));
    expect(onLaunchBlueprint).toHaveBeenCalledWith(draft);
  });

  it('resets round/edge/role/node selections cleanly on round, run, and blueprint switches', async () => {
    const user = userEvent.setup();
    const nodes = buildSixRoleNodes();
    const convergence = buildConvergenceFixture();
    const edges = [
      { upstream: 'researcher-1', downstream: 'coordinator' },
      { upstream: 'coordinator', downstream: 'worker-1' },
      { upstream: 'worker-1', downstream: 'reviewer-1' },
      { upstream: 'reviewer-1', downstream: 'worker-1' },
      { upstream: 'reviewer-1', downstream: 'verifier-1' },
      { upstream: 'verifier-1', downstream: 'synthesizer-1' },
    ];
    const convergenceRun2: ConsoleDagRunConvergenceResponse = {
      ...convergence,
      dagRunId: DAG_RUN_ID_2,
      rounds: [
        {
          roundOrdinal: 1,
          workerAttempt: 1,
          reviewerVerdict: 'APPROVED',
          verifierOutcome: 'PASSED',
          circuitTrippedKind: 'NONE',
          candidateTreeBlake3Hex: null,
          diffDigestHex: null,
          verifierSkipped: false,
          rejectionSummary: null,
        },
      ],
      promptReceipts: [],
    };

    function SwitchableRunHarness(): ReactElement {
      const [activeId, setActiveId] = useState<string>(DAG_RUN_ID);
      return (
        <div>
          <button
            type="button"
            data-testid="test-switch-run-2"
            onClick={() => {
              setActiveId(DAG_RUN_ID_2);
            }}
          >
            switch run
          </button>
          <DagStudioCanvasView
            dagState={{
              kind: 'found',
              goalId: GOAL_ID,
              dagRevision: 1,
              headRevision: 1,
              nodes,
              edges,
              lineage: [],
            }}
            dagHistory={[
              {
                dagRunId: DAG_RUN_ID,
                goalId: GOAL_ID,
                title: 'Run 1',
                dagRevision: 1,
                state: 'ACTIVE',
                updatedAtLabel: 'live',
                nodes,
                edges,
                lineage: [],
              },
              {
                dagRunId: DAG_RUN_ID_2,
                goalId: GOAL_ID,
                title: 'Run 2',
                dagRevision: 2,
                state: 'COMPLETED',
                updatedAtLabel: 'done',
                nodes,
                edges,
                lineage: [],
              },
            ]}
            activeDagRunId={activeId}
            selectedNodeId="researcher-1"
            linkedDagRun={buildLinkedDagRun(nodes)}
            convergenceProjection={activeId === DAG_RUN_ID ? convergence : convergenceRun2}
            stream={null}
            onSelectDagRun={() => undefined}
            onSelectNode={() => undefined}
            onBackToConversation={() => undefined}
          />
        </div>
      );
    }

    render(<SwitchableRunHarness />);

    // Open Round 2, select #seq 7 inspector, filter WORKER role
    await user.click(screen.getByTestId('dag-loop-round-tab-2'));
    await user.click(screen.getByTestId('dag-edge-seq-pill-7'));
    expect(screen.getByTestId('dag-edge-prompt-inspector-pane')).toBeTruthy();

    // Switching to Round 1 clears #seq 7 (round 2) so switching back to Round 2 does not re-open it
    await user.click(screen.getByTestId('dag-loop-round-tab-1'));
    expect(screen.queryByTestId('dag-edge-prompt-inspector-pane')).toBeNull();
    await user.click(screen.getByTestId('dag-loop-round-tab-2'));
    expect(screen.queryByTestId('dag-edge-prompt-inspector-pane')).toBeNull();

    // Re-open #seq 7 and set role filter, then switch activeDagRunId -> all per-run state resets
    await user.click(screen.getByTestId('dag-edge-seq-pill-7'));
    await user.click(screen.getByTestId('dag-role-filter-WORKER'));
    expect(screen.getByTestId('dag-edge-prompt-inspector-pane')).toBeTruthy();
    await user.click(screen.getByTestId('test-switch-run-2'));
    expect(screen.queryByTestId('dag-edge-prompt-inspector-pane')).toBeNull();
    expect(screen.getByTestId('dag-role-filter-ALL').className).toContain('bg-[var(--foreground)]');

    // Switching blueprint drafts in ProjectRunsView resets selectedNodeId cleanly
    cleanup();
    const project: ConsoleProjectItem = {
      projectId: WORKSPACE_ID,
      workspaceId: WORKSPACE_ID,
      displayName: 'alpha',
      hostPath: '/tmp/alpha',
      createdAtMs: 1_000,
      updatedAtMs: 2_000,
    };
    const draftA: DagBlueprintDraftItem = {
      id: 'sess-1:plan-a',
      sessionId: 'sess-1',
      planId: 'plan-a',
      title: 'Blueprint A',
      promptText: 'Plan A',
      blueprint: {
        slices: [
          {
            sliceId: 'slice-a',
            title: 'Alpha Slice',
            waveIndex: 0,
            role: 'RESEARCHER',
            objective: 'Inspect A',
            writeFiles: [],
            nodeAcceptanceCriteria: [],
          },
        ],
        nodeAcceptanceCriteria: {},
        recommendedRoster: [],
        taskLane: 'deep_architecture',
        convergenceLoop: { maxRounds: 2, requireReviewerGate: true },
      },
      generatedAtMs: 5_000,
      launchedRunId: null,
    };
    const draftB: DagBlueprintDraftItem = {
      id: 'sess-1:plan-b',
      sessionId: 'sess-1',
      planId: 'plan-b',
      title: 'Blueprint B',
      promptText: 'Plan B',
      blueprint: {
        slices: [
          {
            sliceId: 'slice-b',
            title: 'Beta Slice',
            waveIndex: 0,
            role: 'WORKER',
            objective: 'Build B',
            writeFiles: [],
            nodeAcceptanceCriteria: [],
          },
        ],
        nodeAcceptanceCriteria: {},
        recommendedRoster: [],
        taskLane: 'quick_fix',
        convergenceLoop: { maxRounds: 3, requireReviewerGate: false },
      },
      generatedAtMs: 6_000,
      launchedRunId: null,
    };
    const noopClient = new GatewayClient({
      baseUrl: 'https://gateway.test',
      fetchImpl: (input) => {
        const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
        if (url.pathname.endsWith('/dag-runs')) {
          return Promise.resolve(new Response(JSON.stringify({ runs: [] }), { status: 200 }));
        }
        return Promise.resolve(new Response('{}', { status: 404 }));
      },
    });

    function BlueprintSwitchHarness(): ReactElement {
      const [bpId, setBpId] = useState(draftA.id);
      return (
        <div>
          <button
            type="button"
            data-testid="test-switch-blueprint-b"
            onClick={() => {
              setBpId(draftB.id);
            }}
          >
            bp-b
          </button>
          <ProjectRunsView
            client={noopClient}
            project={project}
            online={true}
            hideRunList={true}
            blueprintDrafts={[draftA, draftB]}
            selectedBlueprintId={bpId}
            onOpen={vi.fn()}
          />
        </div>
      );
    }

    render(<BlueprintSwitchHarness />);
    await user.click(await screen.findByTestId('dag-studio-node-slice-a'));
    await user.click(screen.getByTestId('test-switch-blueprint-b'));
    await screen.findByTestId('dag-studio-node-slice-b');
    expect(screen.queryByTestId('dag-selected-node-missing')).toBeNull();
  });

  it('refreshes /convergence on Refresh/cached null loop and loads on-demand #seq receipt in both ProjectRunsView and full-screen App Studio', async () => {
    const user = userEvent.setup();
    const project: ConsoleProjectItem = {
      projectId: WORKSPACE_ID,
      workspaceId: WORKSPACE_ID,
      displayName: 'alpha',
      hostPath: '/tmp/alpha',
      createdAtMs: 1_000,
      updatedAtMs: 2_000,
    };
    const nodes = buildSixRoleNodes();
    const wireRun: DagRun = {
      dagRunId: DAG_RUN_ID,
      workspaceId: WORKSPACE_ID,
      title: 'Live Hybrid Run',
      state: 'ACTIVE',
      maxMembers: 6,
      maxSpawnDepth: 2,
      maxTotalTurns: 30,
      totalTurnsUsed: 6,
      requiredVerifierQuorum: 1,
      baselineCommitOid: 'a'.repeat(40),
      baselineTreeBlake3Hex: 'a'.repeat(64),
      convergedCommitOid: null,
      convergedTreeBlake3Hex: null,
      convergedDiffDigestHex: null,
      settlementRequestId: null,
      revision: parseDagRunRevision(1),
      createdAtMs: 1_000,
      updatedAtMs: 3_000,
      replayed: false,
    };
    const cachedRun: DagRunView = {
      ...buildLinkedDagRun(nodes),
      state: 'ACTIVE',
      convergenceLoop: null,
      convergenceRounds: [],
      promptReceipts: [],
      events: [
        {
          eventId: '77777777-7777-4777-8777-777777777777',
          seq: 7,
          authorKind: 'MEMBER',
          authorName: 'reviewer-1',
          body: 'Board reject feedback before receipt fetch',
          recipients: ['worker-1'],
          mentionsAll: false,
          createdAtMs: 2_500,
        },
      ],
    };

    const fullFixture = buildConvergenceFixture();
    const receipt7 = fullFixture.promptReceipts[1];
    expect(receipt7).toBeDefined();
    if (receipt7 === undefined) return;

    let convergenceFetchCount = 0;
    let edgeReceiptFetchCount = 0;

    const client = new GatewayClient({
      baseUrl: 'https://gateway.test',
      fetchImpl: (input) => {
        const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
        if (url.pathname === `/orchestrations/workspaces/${WORKSPACE_ID}/dag-runs`) {
          return Promise.resolve(new Response(JSON.stringify({ runs: [wireRun] }), { status: 200 }));
        }
        if (url.pathname === `/orchestrations/workspaces/${WORKSPACE_ID}/dag-runs/${DAG_RUN_ID}/events`) {
          return Promise.resolve(
            new Response(JSON.stringify({ events: [], nextAfterSeq: null, hasMore: false }), { status: 200 }),
          );
        }
        if (url.pathname === `/diagnostics/console/workspaces/${WORKSPACE_ID}/dag-runs/${DAG_RUN_ID}/convergence`) {
          convergenceFetchCount += 1;
          const payload: ConsoleDagRunConvergenceResponse =
            convergenceFetchCount === 1
              ? {
                  workspaceId: WORKSPACE_ID,
                  dagRunId: DAG_RUN_ID,
                  convergenceLoop: fullFixture.convergenceLoop,
                  rounds: fullFixture.rounds.slice(0, 1),
                  promptReceipts: [],
                }
              : {
                  workspaceId: WORKSPACE_ID,
                  dagRunId: DAG_RUN_ID,
                  convergenceLoop: fullFixture.convergenceLoop,
                  rounds: fullFixture.rounds.slice(0, 2),
                  promptReceipts: [],
                };
          return Promise.resolve(new Response(JSON.stringify(payload), { status: 200 }));
        }
        if (url.pathname === `/diagnostics/console/workspaces/${WORKSPACE_ID}/dag-runs/${DAG_RUN_ID}/events/7/prompt-receipt`) {
          edgeReceiptFetchCount += 1;
          return Promise.resolve(new Response(JSON.stringify(receipt7), { status: 200 }));
        }
        return Promise.resolve(new Response('{}', { status: 404 }));
      },
    });

    // 1. ProjectRunsView fetches /convergence despite cachedRun.convergenceLoop === null & refreshes on Refresh click
    render(
      <ProjectRunsView
        client={client}
        project={project}
        online={true}
        hideRunList={true}
        selectedRunId={DAG_RUN_ID}
        dagRunHistory={[cachedRun]}
        onOpen={vi.fn()}
      />,
    );

    await screen.findByTestId('dag-loop-round-tab-1');
    expect(convergenceFetchCount).toBe(1);

    await user.click(screen.getByRole('button', { name: /새로고침|Refresh/ }));
    await screen.findByTestId('dag-loop-round-tab-2');
    expect(convergenceFetchCount).toBe(2);

    // Clicking fallback #seq 7 fetches GET .../events/7/prompt-receipt on demand
    await user.click(screen.getByTestId('dag-edge-seq-pill-7'));
    const edgePane = await screen.findByTestId('dag-edge-prompt-inspector-pane');
    await user.click(within(edgePane).getByTestId('node-prompt-mode-raw'));
    await within(edgePane).findByText(/검증|Verified/);
    expect(edgeReceiptFetchCount).toBe(1);

    // 2. Full-screen App DagStudioCanvasView loads /convergence and on-demand #seq receipt when opened
    cleanup();
    convergenceFetchCount = 0;
    edgeReceiptFetchCount = 0;

    render(
      <App
        client={client}
        initialProject={project}
        initialCenterView="empty"
        initialDagRun={cachedRun}
        skipInitialFetch={true}
      />,
    );

    await user.click(screen.getByTestId('header-toggle-dag-studio'));
    await screen.findByTestId('dag-bounded-convergence-loop-container');
    await screen.findByTestId('dag-loop-round-tab-1');
    expect(convergenceFetchCount).toBeGreaterThanOrEqual(1);

    await user.click(screen.getByTestId('dag-edge-seq-pill-7'));
    const fullStudioEdgePane = await screen.findByTestId('dag-edge-prompt-inspector-pane');
    await user.click(within(fullStudioEdgePane).getByTestId('node-prompt-mode-raw'));
    await within(fullStudioEdgePane).findByText(/검증|Verified/);
    expect(edgeReceiptFetchCount).toBe(1);
  });
});
