import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { emptyAsyncGenerator } from '../helpers/gatewayMock';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import type {
  ConsoleDagRunConvergenceResponse,
  ConsoleProjectItem,
  DagRun,
  DagRunEvent,
  DagRunInspection,
  DagRunMember,
} from '../../src/renderer/api/types';
import { ProjectRunsView } from '../../src/renderer/components/executions/ProjectRunsView';
import { i18n } from '../../src/renderer/i18n';
import {
  parseDagRunEventId,
  parseDagRunEventSeq,
  parseDagRunId,
  parseDagRunMemberId,
  parseDagRunPanelId,
  parseDagRunRevision,
  parseDagRunVerdictId,
  parseProfileId,
  parseRequestId,
  parseSha256Hex,
  parseSnapshotId,
  parseWorkspaceId,
} from '../../src/shared/ids';

const WORKSPACE_ID = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
const FOREIGN_WORKSPACE_ID = parseWorkspaceId('99999999-9999-4999-8999-999999999999');
const RUN_ID = parseDagRunId('eeae67eb-88f5-4804-93d9-edc5367cfff0');
const COORD_ID = parseDagRunMemberId('20000000-0000-4000-8000-000000000001');
const WORKER1_ID = parseDagRunMemberId('20000000-0000-4000-8000-000000000002');
const WORKER2_ID = parseDagRunMemberId('20000000-0000-4000-8000-000000000003');
const VERIFIER1_ID = parseDagRunMemberId('20000000-0000-4000-8000-000000000004');
const PROFILE_ID = parseProfileId('30000000-0000-4000-8000-000000000001');
const PANEL_ID = parseDagRunPanelId('40000000-0000-4000-8000-000000000001');
const VERDICT_ID = parseDagRunVerdictId('50000000-0000-4000-8000-000000000001');
const REQUEST_ID = parseRequestId('60000000-0000-4000-8000-000000000001');
const BASELINE_OID = '5b1ccd738ffe0000000000000000000000000000';
const BLAKE3_HEX = '8518ba5014604da7a7012aad229c0eed33b60719899032e5fe4ab3f22a0dd233';
const SHA_EDGE_4 = parseSha256Hex('0f00cfe65612815e'.repeat(4));
const SHA_EDGE_5 = parseSha256Hex('9a41d8c03f12b77e'.repeat(4));

const PROJECT: ConsoleProjectItem = {
  projectId: WORKSPACE_ID,
  workspaceId: WORKSPACE_ID,
  displayName: 'sky-backcraft',
  hostPath: '/tmp/sky-backcraft',
  createdAtMs: 1_000,
  updatedAtMs: 2_000,
};

function buildSettledRun(): DagRun {
  return {
    dagRunId: RUN_ID,
    workspaceId: WORKSPACE_ID,
    title: 'Sky Backcraft 아키텍처 읽기 전용 감사',
    state: 'SETTLED',
    maxMembers: 4,
    maxSpawnDepth: 1,
    maxTotalTurns: 64,
    totalTurnsUsed: 4,
    requiredVerifierQuorum: 1,
    baselineCommitOid: BASELINE_OID,
    baselineTreeBlake3Hex: BLAKE3_HEX,
    convergedCommitOid: BASELINE_OID,
    convergedTreeBlake3Hex: BLAKE3_HEX,
    convergedDiffDigestHex: '218b645c64398f6f'.repeat(4),
    settlementRequestId: REQUEST_ID,
    revision: parseDagRunRevision(4),
    createdAtMs: 1_795_000_000_000,
    updatedAtMs: 1_795_000_501_000,
    replayed: false,
  };
}

function makeMember(
  memberId: DagRunMember['memberId'],
  rosterName: string,
  roleKind: DagRunMember['roleKind'],
  model: string,
  reasoning: string,
  workspaceMode: DagRunMember['workspaceMode'],
  snapshotSuffix: string,
): DagRunMember {
  return {
    memberId,
    dagRunId: RUN_ID,
    workspaceId: WORKSPACE_ID,
    rosterName,
    roleKind,
    parentMemberId: memberId === COORD_ID ? null : COORD_ID,
    spawnDepth: memberId === COORD_ID ? 0 : 1,
    workspaceMode,
    worktreePath: null,
    memberState: 'WAITING',
    identity: {
      profileId: PROFILE_ID,
      participantId: `part-${rosterName}`,
      principal: { kind: 'trusted_stdio', id: 'op' },
    },
    executionPreference: {
      cliEngine: 'agy',
      preferredModel: model,
      preferredReasoning: reasoning,
      capabilities: [],
      rolePromptDigestHex: null,
    },
    committedSeenSeq: parseDagRunEventSeq(4),
    inflightTargetSeq: parseDagRunEventSeq(4),
    activeSnapshotId: null,
    latestSnapshotId: parseSnapshotId(`01a274ca-3fc0-4c41-a295-${snapshotSuffix}`),
    attemptEpoch: 1,
    turnsUsed: 1,
    lastOutputCommitOid: BASELINE_OID,
    lastOutputTreeBlake3Hex: BLAKE3_HEX,
    createdAtMs: 1_795_000_000_000,
    updatedAtMs: 1_795_000_052_800,
  };
}

const WORKER1_MD = [
  '## 1. 워크스페이스 크레이트 아키텍처',
  '- **11개 크레이트 계층 분리**: `backcraft-contracts`가 하단 공유 계약을 소유합니다.',
  '',
  '### 핵심 안전 불변식',
  '- `LIVE SEND` 기본값 OFF 및 **인과성(Point-in-Time)** 보장.',
].join('\n');

const VERIFIER1_MD = [
  '## 독립 검증 요약',
  '- `Cargo.toml` 및 `ARCHITECTURE.md` **대조 확인 완료**, 파일 변경 **0건**.',
  '',
  'Verdict: PASS',
].join('\n');

function buildSettledInspection(): DagRunInspection {
  return {
    run: buildSettledRun(),
    members: [
      makeMember(COORD_ID, 'coordinator', 'COORDINATOR', 'gemini-4-neon', 'extra', 'INHERIT', '000000000001'),
      makeMember(WORKER1_ID, 'worker-1', 'WORKER', 'gemini-4-hydrogen', 'high', 'SHARE', '000000000002'),
      makeMember(WORKER2_ID, 'worker-2', 'WORKER', 'gemini-4-carbon', 'high', 'SHARE', '000000000003'),
      makeMember(VERIFIER1_ID, 'verifier-1', 'VERIFIER', 'gemini-4-hydrogen', 'extra', 'INHERIT', '000000000004'),
    ],
    verificationPanel: {
      panelId: PANEL_ID,
      dagRunId: RUN_ID,
      workspaceId: WORKSPACE_ID,
      requiredQuorum: 1,
      autoCreated: true,
      seats: [{ memberId: VERIFIER1_ID, seatKind: 'VERIFIER', assignedAtMs: 1_795_000_000_100 }],
      createdAtMs: 1_795_000_000_100,
      replayed: false,
    },
    verdicts: [
      {
        verdictId: VERDICT_ID,
        requestId: REQUEST_ID,
        panelId: PANEL_ID,
        dagRunId: RUN_ID,
        verifierMemberId: VERIFIER1_ID,
        outcome: 'ACCEPTED',
        reviewedDiffDigestHex: '218b645c64398f6f'.repeat(4),
        rationale: VERIFIER1_MD,
        recordedAtMs: 1_795_000_490_000,
        replayed: false,
      },
    ],
    acceptanceCriteria: [],
  };
}

function buildSettledEvents(): readonly DagRunEvent[] {
  return [
    {
      eventId: parseDagRunEventId('70000000-0000-4000-8000-000000000001'),
      workspaceId: WORKSPACE_ID,
      dagRunId: RUN_ID,
      seq: parseDagRunEventSeq(1),
      authorKind: 'SYSTEM',
      authorMemberId: null,
      authorName: 'System',
      authorEpoch: null,
      body: '@coordinator 읽기 전용 감사 미션 시작',
      createdAtMs: 1_795_000_000_000,
    },
    {
      eventId: parseDagRunEventId('70000000-0000-4000-8000-000000000002'),
      workspaceId: WORKSPACE_ID,
      dagRunId: RUN_ID,
      seq: parseDagRunEventSeq(2),
      authorKind: 'MEMBER',
      authorMemberId: WORKER1_ID,
      authorName: 'worker-1',
      authorEpoch: 1,
      body: `@verifier-1\n\n${WORKER1_MD}`,
      createdAtMs: 1_795_000_120_000,
    },
  ];
}

function buildSinglePassConvergence(): ConsoleDagRunConvergenceResponse {
  return {
    workspaceId: WORKSPACE_ID,
    dagRunId: RUN_ID,
    convergenceLoop: null,
    rounds: [],
    promptReceipts: [
      {
        eventSeq: 1,
        fromNodeId: 'System',
        toNodeId: 'coordinator',
        senderTurnSummary: '초기 읽기 전용 감사 미션 전달',
        structuredHandoffPacket: {
          writeFiles: [],
          acceptanceCriteria: [],
          rejectionFeedback: [],
          contextPackIds: [],
        },
        assembledCliPrompt: 'DAG-run event delta for @coordinator: 읽기 전용 감사 미션',
        dispatchedPromptSha256: SHA_EDGE_4,
        roundOrdinal: 1,
        attemptOrdinal: 1,
      },
      {
        eventSeq: 2,
        fromNodeId: 'worker-1',
        toNodeId: 'verifier-1',
        senderTurnSummary: '@worker-1 감사 보고서 전문 전달',
        structuredHandoffPacket: {
          writeFiles: [],
          acceptanceCriteria: [{ id: 'ac-readonly', text: 'Zero file diffs' }],
          rejectionFeedback: [],
          contextPackIds: ['alexandria://backcraft-arch'],
        },
        assembledCliPrompt: `DAG-run event delta for @verifier-1:\n${WORKER1_MD}`,
        dispatchedPromptSha256: SHA_EDGE_4,
        roundOrdinal: 1,
        attemptOrdinal: 1,
      },
    ],
  };
}

describe('Unified Single-Screen DAG Workbench (ProjectRunsView)', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('auto-hydrates 4-member SETTLED run with rendered Markdown, silent-turn receipts, 3 tabs, #seq jump, layout & receipt toggles', async () => {
    const user = userEvent.setup();
    const run = buildSettledRun();
    const inspection = buildSettledInspection();
    const events = buildSettledEvents();
    const convergence = buildSinglePassConvergence();

    const client = new GatewayClient({
      baseUrl: 'https://gateway.test',
      fetchImpl: (input) => {
        const path = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url).pathname;
        if (path === `/orchestrations/workspaces/${WORKSPACE_ID}/dag-runs`) {
          return Promise.resolve(new Response(JSON.stringify({ runs: [run] }), { status: 200 }));
        }
        if (path === `/orchestrations/workspaces/${WORKSPACE_ID}/dag-runs/${RUN_ID}`) {
          return Promise.resolve(new Response(JSON.stringify(inspection), { status: 200 }));
        }
        if (path === `/orchestrations/workspaces/${WORKSPACE_ID}/dag-runs/${RUN_ID}/events`) {
          return Promise.resolve(new Response(JSON.stringify({ events, nextAfterSeq: null, hasMore: false }), { status: 200 }));
        }
        if (path === `/diagnostics/console/workspaces/${WORKSPACE_ID}/dag-runs/${RUN_ID}/convergence`) {
          return Promise.resolve(new Response(JSON.stringify(convergence), { status: 200 }));
        }
        return Promise.resolve(new Response('{}', { status: 404 }));
      },
    });

    render(
      <ProjectRunsView
        client={client}
        project={PROJECT}
        online={true}
        hideRunList={true}
        selectedRunId={RUN_ID}
      />,
    );

    // 1. Single unified header: 4/4 completed, zero-diff badge, NO 'DAG 열기', NO duplicate outer heading
    const completedBadge = await screen.findByTestId('workbench-nodes-completed');
    expect(completedBadge.textContent).toContain('4/4');
    expect(screen.getByRole('heading', { name: run.title })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /DAG 열기|Open DAG/ })).toBeNull();
    expect(screen.queryByTestId('workbench-receipt-drawer')).toBeNull();

    // 2. Participating stages only: 3 columns (prep, execute, verify), ZERO synthesize, ZERO System node, ZERO loop chrome
    expect(screen.getByTestId('workbench-stage-prep')).toBeTruthy();
    expect(screen.getByTestId('workbench-stage-execute')).toBeTruthy();
    expect(screen.getByTestId('workbench-stage-verify')).toBeTruthy();
    expect(screen.queryByTestId('workbench-stage-synthesize')).toBeNull();
    expect(screen.queryByTestId('dag-studio-node-System')).toBeNull();
    expect(screen.queryByTestId('dag-bounded-convergence-loop-container')).toBeNull();

    // 3. Default selected deliverable renders real Markdown elements (h3/h4, strong, code — NOT raw '### ')
    const workerMdPane = screen.getByTestId('workbench-deliverable-markdown');
    expect(workerMdPane.querySelector('h3')).not.toBeNull();
    expect(workerMdPane.querySelector('strong')?.textContent).toContain('11개 크레이트 계층 분리');
    expect(workerMdPane.querySelector('code')?.textContent).toContain('backcraft-contracts');
    expect(workerMdPane.textContent).not.toContain('### ');

    // Toggle raw Markdown view on & back off
    await user.click(screen.getByTestId('workbench-markdown-raw-toggle'));
    expect(screen.getByTestId('workbench-deliverable-raw-pre').textContent).toContain('### 핵심 안전 불변식');
    await user.click(screen.getByTestId('workbench-markdown-raw-toggle'));

    // 4. Silent-turn node (@worker-2) shows grounded execution receipt (NEVER empty stream fallback)
    await user.click(screen.getByTestId(`dag-studio-node-${WORKER2_ID}`));
    const silentReceipt = screen.getByTestId('workbench-silent-turn-receipt');
    expect(silentReceipt.textContent).toContain('01a274ca-3fc0');
    expect(silentReceipt.textContent).not.toContain('스트림 출력이 없습니다');

    // 5. Clicking edge pill #2 jumps straight to @verifier-1's Received Prompt tab & verified SHA-256
    await user.click(screen.getByTestId('dag-edge-seq-pill-2'));
    const promptPane = screen.getByTestId('dag-edge-prompt-inspector-pane');
    expect(within(promptPane).getByTestId('node-prompt-sha256-badge').textContent).toMatch(/검증|Verified/);
    await user.click(within(promptPane).getByTestId('node-prompt-mode-raw'));
    expect(within(promptPane).getByTestId('node-prompt-raw-text').textContent).toContain(
      'DAG-run event delta for @verifier-1',
    );

    // 6. Verifier deliverable tab shows ACCEPTED Verdict banner + rendered Markdown; Handoff tab shows SETTLED gate
    await user.click(screen.getByTestId('workbench-tab-deliverable'));
    expect(screen.getByTestId('workbench-verdict-banner').textContent).toContain('ACCEPTED');
    expect(screen.getByTestId('workbench-deliverable-markdown').querySelector('h3')).not.toBeNull();
    await user.click(screen.getByTestId('workbench-tab-handoff'));
    expect(screen.getByTestId('workbench-handoff-list').textContent).toContain('SETTLED');

    // 7. Layout toggle (stack <-> split) & Settlement receipt drawer toggle
    const canvas = screen.getByTestId('executions-direct-studio-canvas');
    expect(canvas.getAttribute('data-layout')).toBe('stack');
    await user.click(screen.getByTestId('workbench-layout-split'));
    expect(canvas.getAttribute('data-layout')).toBe('split');

    await user.click(screen.getByTestId('workbench-receipt-toggle'));
    const receiptDrawer = screen.getByTestId('workbench-receipt-drawer');
    expect(receiptDrawer.textContent).toContain(RUN_ID);
    expect(receiptDrawer.textContent).toContain('8518ba5014604da7a701');
  });

  it('rejects mismatched workspaceId inspection fail-closed without hydrating foreign members', async () => {
    const run = buildSettledRun();
    const foreignInspection: DagRunInspection = {
      ...buildSettledInspection(),
      run: { ...run, workspaceId: FOREIGN_WORKSPACE_ID },
    };

    const mockClient = {
      listDagRuns: vi.fn().mockResolvedValue([run]),
      listDagRunEvents: vi.fn().mockResolvedValue({ events: [], nextAfterSeq: null, hasMore: false }),
      inspectDagRun: vi.fn().mockResolvedValue(foreignInspection),
      streamSnapshotOutput: vi.fn(() => emptyAsyncGenerator()),
    };

    render(
      <ProjectRunsView
        client={mockClient}
        project={PROJECT}
        online={true}
        hideRunList={true}
        selectedRunId={RUN_ID}
      />,
    );

    const alert = await screen.findByTestId('executions-inspection-error');
    expect(alert.getAttribute('role')).toBe('alert');
    expect(alert.textContent).toBe(i18n.t('executions.error'));
    expect(screen.queryByTestId(`dag-studio-node-${WORKER1_ID}`)).toBeNull();
  });

  it('omits System pseudo-node in convergence fallback and renders adaptive feedback loop chrome when multi-round rejection occurs', async () => {
    const user = userEvent.setup();
    const run: DagRun = { ...buildSettledRun(), state: 'HUMAN_REVIEW' };
    const loopConvergence: ConsoleDagRunConvergenceResponse = {
      workspaceId: WORKSPACE_ID,
      dagRunId: RUN_ID,
      convergenceLoop: { maxRounds: 3, requireReviewerGate: true },
      rounds: [
        {
          roundOrdinal: 1,
          workerAttempt: 1,
          reviewerVerdict: 'REJECTED',
          verifierOutcome: 'SKIPPED_FAST_FAIL',
          circuitTrippedKind: 'NONE',
          candidateTreeBlake3Hex: null,
          diffDigestHex: null,
          verifierSkipped: true,
          rejectionSummary: 'Missing interface boundary note',
        },
        {
          roundOrdinal: 2,
          workerAttempt: 2,
          reviewerVerdict: 'APPROVED',
          verifierOutcome: 'PASSED',
          circuitTrippedKind: 'NONE',
          candidateTreeBlake3Hex: null,
          diffDigestHex: null,
          verifierSkipped: false,
          rejectionSummary: null,
        },
      ],
      promptReceipts: [
        {
          eventSeq: 1,
          fromNodeId: 'System',
          toNodeId: 'coordinator',
          senderTurnSummary: 'Initial mission brief',
          structuredHandoffPacket: { writeFiles: [], acceptanceCriteria: [], rejectionFeedback: [], contextPackIds: [] },
          assembledCliPrompt: 'Initial mission CLI prompt',
          dispatchedPromptSha256: SHA_EDGE_4,
          roundOrdinal: 1,
          attemptOrdinal: 1,
        },
        {
          eventSeq: 2,
          fromNodeId: 'coordinator',
          toNodeId: 'worker-1',
          senderTurnSummary: 'Implement v1 audit',
          structuredHandoffPacket: { writeFiles: ['ARCHITECTURE.md'], acceptanceCriteria: [], rejectionFeedback: [], contextPackIds: [] },
          assembledCliPrompt: 'Attempt 1 prompt\nRead ARCHITECTURE.md',
          dispatchedPromptSha256: SHA_EDGE_4,
          roundOrdinal: 1,
          attemptOrdinal: 1,
        },
        {
          eventSeq: 5,
          fromNodeId: 'verifier-1',
          toNodeId: 'worker-1',
          senderTurnSummary: 'Round 1 rejection feedback',
          structuredHandoffPacket: {
            writeFiles: ['ARCHITECTURE.md'],
            acceptanceCriteria: [],
            rejectionFeedback: ['Add direct-write exceptions at ARCHITECTURE.md:159-171'],
            contextPackIds: [],
          },
          assembledCliPrompt: 'Attempt 2 prompt\nRead ARCHITECTURE.md\nAdd direct-write exceptions',
          dispatchedPromptSha256: SHA_EDGE_5,
          roundOrdinal: 2,
          attemptOrdinal: 2,
        },
      ],
    };

    const onOpenDecisionInbox = vi.fn();
    const mockClient = {
      listDagRuns: vi.fn().mockResolvedValue([run]),
      listDagRunEvents: vi.fn().mockResolvedValue({ events: [], nextAfterSeq: null, hasMore: false }),
      getDagRunConvergence: vi.fn().mockResolvedValue(loopConvergence),
      streamSnapshotOutput: vi.fn(() => emptyAsyncGenerator()),
    };

    render(
      <ProjectRunsView
        client={mockClient}
        project={PROJECT}
        online={true}
        hideRunList={true}
        selectedRunId={RUN_ID}
        onOpenDecisionInbox={onOpenDecisionInbox}
      />,
    );

    // Loop banner + round tabs + System pseudo-node filtered out
    expect(await screen.findByTestId('dag-bounded-convergence-loop-container')).toBeTruthy();
    expect(screen.getByTestId('dag-loop-round-tab-1')).toBeTruthy();
    expect(screen.getByTestId('dag-loop-round-tab-2')).toBeTruthy();
    expect(screen.queryByTestId('dag-studio-node-System')).toBeNull();
    expect(screen.getByTestId('dag-studio-node-coordinator')).toBeTruthy();

    // Clicking feedback pill #5 opens Prompt tab in Diff mode showing rejection delta
    await user.click(screen.getByTestId('dag-edge-seq-pill-5'));
    expect(screen.getByTestId('node-prompt-attempt-diff-panel').textContent).toContain(
      'Add direct-write exceptions',
    );

    // Decision inbox escalation CTA works
    await user.click(screen.getByTestId('dag-loop-jump-decision-inbox-btn'));
    expect(onOpenDecisionInbox).toHaveBeenCalledWith(RUN_ID);
  });
});
