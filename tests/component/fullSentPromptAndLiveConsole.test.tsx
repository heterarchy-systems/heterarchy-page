import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildOrganizationCollabLaunchWireBody } from '../../src/renderer/api/organizationCollabWire';
import { createDagRunMemberFixture } from '../helpers/dagRunFixtures';
import { resolveOperationalCollabPermissions } from '../../src/renderer/components/center/organization/launchOrganizationCollaborationDag';
import { extractRunCommunication } from '../../src/renderer/components/center/organization/organizationExchangeExtractor';
import { OrganizationExchangeDrawer } from '../../src/renderer/components/center/organization/OrganizationExchangeDrawer';
import { TeamMemberInspectorTabs } from '../../src/renderer/components/center/organization/TeamMemberInspectorTabs';
import { buildAvailableGraphRunsWithCollab } from '../../src/renderer/components/center/organization/organizationCollabPacketProjection';
import { DagWorkbenchNodeInspector } from '../../src/renderer/components/executions/DagWorkbenchNodeInspector';
import { defaultExecutionStreamBufferStore } from '../../src/renderer/stores/streamBufferStore';
import {
  parseAssignmentId,
  parseDagRevision,
  parseDagRunId,
  parseDagRunMemberId,
  parseDagRunRevision,
  parseGoalId,
  parseNodeId,
  parseProfileId,
  parseRequestId,
  parseSha256Hex,
  parseSnapshotId,
  parseWorkspaceId,
} from '../../src/shared/ids';
import type {
  CollaborationExchangeRecord,
  TeamMemberLiveActivity,
} from '../../src/renderer/components/center/organization/organizationViewContracts';
import type { WorkbenchNodeModel } from '../../src/renderer/components/executions/workbenchTypes';
import type { DagRun, DagRunInspection } from '../../src/renderer/api/types';

const WS_ID = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
const GOAL_ID = parseGoalId('22222222-2222-4222-8222-222222222222');
const NODE_ID = parseNodeId('33333333-3333-4333-8333-333333333333');
const ASSIGNMENT_ID = parseAssignmentId('44444444-4444-4444-8444-444444444444');
const SNAP_ID = parseSnapshotId('55555555-5555-4555-8555-555555555555');
const RUN_ID_A = parseDagRunId('66666666-6666-4666-8666-666666666666');
const RUN_ID_B = parseDagRunId('77777777-7777-4777-8777-777777777777');
const SHA_256 = parseSha256Hex('a'.repeat(64));
const LONG_SENTINEL = 'END_OF_FULL_UNTRUNCATED_PROMPT_SENTINEL_998877';
const FULL_PROMPT_OVER_450 = `${'상세 지시사항 및 수용 기준 컨텍스트 블록. '.repeat(24)}${LONG_SENTINEL}`;

function makeRun(dagRunId: ReturnType<typeof parseDagRunId>, title: string): DagRun {
  return {
    dagRunId,
    workspaceId: WS_ID,
    title,
    state: 'SETTLED',
    maxMembers: 4,
    maxSpawnDepth: 2,
    maxTotalTurns: 12,
    totalTurnsUsed: 1,
    requiredVerifierQuorum: 1,
    baselineCommitOid: '0'.repeat(40),
    baselineTreeBlake3Hex: '1'.repeat(64),
    convergedCommitOid: null,
    convergedTreeBlake3Hex: null,
    convergedDiffDigestHex: null,
    settlementRequestId: null,
    revision: parseDagRunRevision(1),
    createdAtMs: 1_000,
    updatedAtMs: 2_000,
    replayed: false,
    teamId: 'team-1',
    organizationId: 'org-1',
  };
}

afterEach(() => {
  cleanup();
  defaultExecutionStreamBufferStore.abortAll();
  vi.restoreAllMocks();
});

describe('Requirement 2a/2b: full sent prompts, Orca live console, [Collab] leak fix, and RC-4 permissions', () => {
  it('preserves untruncated fullPromptText (>450 chars) in extractor, TeamMemberInspectorTabs, OrganizationExchangeDrawer, and DagWorkbenchNodeInspector', async () => {
    const user = userEvent.setup();
    expect(FULL_PROMPT_OVER_450.length).toBeGreaterThan(450);

    // 1. Extractor preserves full untruncated prompt text
    const runA = makeRun(RUN_ID_A, 'Research Run');
    const coordMemberId = parseDagRunMemberId('88888888-8888-4888-8888-888888888888');
    const workerMemberId = parseDagRunMemberId('99999999-9999-4999-8999-999999999999');
    const coordProfileId = parseProfileId('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    const workerProfileId = parseProfileId('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
    const inspection: DagRunInspection = {
      run: runA,
      members: [
        createDagRunMemberFixture({
          memberId: coordMemberId,
          dagRunId: RUN_ID_A,
          workspaceId: WS_ID,
          rosterName: 'coordinator',
          roleKind: 'COORDINATOR',
          memberState: 'STOPPED',
          turnsUsed: 1,
          identity: {
            profileId: coordProfileId,
            participantId: coordMemberId,
            principal: { kind: 'trusted_stdio', id: '' },
          },
        }),
        createDagRunMemberFixture({
          memberId: workerMemberId,
          dagRunId: RUN_ID_A,
          workspaceId: WS_ID,
          rosterName: 'worker-1',
          roleKind: 'WORKER',
          parentMemberId: coordMemberId,
          spawnDepth: 1,
          memberState: 'STOPPED',
          turnsUsed: 1,
          identity: {
            profileId: workerProfileId,
            participantId: workerMemberId,
            principal: { kind: 'trusted_stdio', id: '' },
          },
        }),
      ],
      verdicts: [],
      driverStatus: 'IDLE',
      terminalDisposition: 'DELIVERED',
      terminalSummary: 'done',
      verificationPanel: null,
      acceptanceCriteria: [],
    };
    const comm = extractRunCommunication(
      {
        run: runA,
        inspection,
        events: [],
        promptReceipts: [
          {
            eventSeq: 7,
            fromNodeId: 'coordinator',
            toNodeId: 'worker-1',
            senderTurnSummary: '짧은 요약',
            structuredHandoffPacket: {
              writeFiles: ['src/app.ts'],
              acceptanceCriteria: [],
              rejectionFeedback: [],
              contextPackIds: [],
            },
            assembledCliPrompt: FULL_PROMPT_OVER_450,
            dispatchedPromptSha256: SHA_256,
            roundOrdinal: 1,
            attemptOrdinal: 1,
          },
        ],
      },
      {
        organizationId: 'org-1',
        orchestratorProfileId: coordProfileId,
        orchestratorDisplayName: 'CEO Orchestrator',
        teamById: new Map(),
        teamByProfileId: new Map(),
      },
      [],
    );
    const outgoing = comm.outgoingByMemberId.get(coordMemberId) ?? [];
    expect(outgoing).toHaveLength(1);
    expect(outgoing[0]?.fullPromptText).toBe(FULL_PROMPT_OVER_450);
    expect(outgoing[0]?.verifiedReceipt).toBe(true);

    // Seed completed console stream buffer so TeamMemberInspectorTabs and DagWorkbenchNodeInspector show live/completed console + MCP proof
    const streamText = [
      `[MCP_MOUNT:codex] ${JSON.stringify([
        {
          server_id: 'sky-backcraft',
          transport: 'streamable_http',
          access_class: 'write_capable',
          read_only_tools: false,
          bridged: true,
          warm_running: true,
          initialized: true,
          tools_count: 8,
          last_error: null,
        },
      ])}`,
      '[RESPONSE:codex] 스냅샷 실행 로그 완료',
    ].join('\n');
    defaultExecutionStreamBufferStore.seedCompletedBuffer({
      snapshotId: SNAP_ID,
      workspaceId: WS_ID,
      nodeId: NODE_ID,
      text: streamText,
      status: 'EXITED',
      exitCode: 0,
    });

    // 2. TeamMemberInspectorTabs: activity console tab + inline full prompt viewer in exchanges tab
    const onJump = vi.fn();
    const member: TeamMemberLiveActivity = {
      participationId: 'part-1',
      profileId: 'prof-coord',
      displayName: 'Lead Coordinator',
      rosterHandle: 'coordinator',
      role: 'COORDINATOR',
      personaSkillId: null,
      isLeader: true,
      modelBadge: {
        engine: 'codex',
        engineLabel: 'Codex',
        modelId: 'gpt-6.2-astra',
        reasoning: 'high',
        compactLabel: 'GPT-6.2 Astra · high',
        shortModelLabel: 'GPT-6.2 Astra',
      },
      status: 'completed',
      workspaceId: WS_ID,
      activeSnapshotId: null,
      latestSnapshotId: SNAP_ID,
      snapshotFilter: {
        goalId: GOAL_ID,
        dagRevision: parseDagRevision(1),
        nodeId: NODE_ID,
        assignmentId: ASSIGNMENT_ID,
        attempt: 1,
      },
      turnsUsed: 2,
      liveStreamText: null,
      deliverableMarkdown: '최종 보고서',
      verdictOutcome: null,
      verdictRationale: null,
      receivedPrompts: [],
      outgoingExchanges: outgoing,
      updatedAtMs: 2_000,
    };

    render(
      <TeamMemberInspectorTabs
        teamName="Research Team"
        member={member}
        currentTask={null}
        editable={false}
        busy={false}
        onRemoveMember={() => undefined}
        onJumpToRecipient={onJump}
      />,
    );

    await user.click(screen.getByTestId('org-member-tab-activity'));
    await waitFor(() => {
      expect(screen.getByTestId('mcp-proof-server-sky-backcraft').getAttribute('data-mcp-status')).toBe('connected');
      expect(document.body.textContent).toContain('스냅샷 실행 로그 완료');
    });

    await user.click(screen.getByTestId('org-member-tab-exchanges'));
    const outgoingId = outgoing[0]?.id ?? '';
    const promptToggle = screen.getByTestId(`org-outgoing-prompt-toggle-${outgoingId}`);
    expect(promptToggle.getAttribute('aria-expanded')).toBe('false');
    await user.click(promptToggle);
    expect(promptToggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByTestId(`org-outgoing-prompt-body-${outgoingId}`).textContent).toContain(LONG_SENTINEL);

    // 3. OrganizationExchangeDrawer: explicit toggle reveals fullPromptText when bodyMarkdown is empty
    cleanup();
    const exchange: CollaborationExchangeRecord = {
      id: 'ex-1',
      dagRunId: RUN_ID_A,
      runTitle: 'Research Run',
      seq: 9,
      kind: 'delivery',
      fromUnitId: 'team-a',
      fromUnitName: 'Team A',
      fromMemberName: 'Coordinator A',
      toUnitId: 'team-b',
      toUnitName: 'Team B',
      toMemberName: 'Worker B',
      toTeamId: 'team-b',
      toProfileId: 'prof-b',
      summary: '짧은 카드 요약',
      promptPreview: '짧은 미리보기',
      fullPromptText: FULL_PROMPT_OVER_450,
      verifiedReceipt: true,
      sha256: SHA_256,
      bodyMarkdown: null,
      inFlight: false,
      timestampMs: 1_000,
    };
    render(
      <OrganizationExchangeDrawer
        exchanges={[exchange]}
        selectedEdgeId={null}
        selectedTeamId={null}
        onClearFilter={() => undefined}
        onSelectTeamFolder={() => undefined}
      />,
    );
    await user.click(screen.getByTestId('org-collab-inspect-ex-1'));
    expect(document.body.textContent).toContain(LONG_SENTINEL);

    // 4. DagWorkbenchNodeInspector: activity console tab + handoff inline full prompt viewer
    cleanup();
    const node: WorkbenchNodeModel = {
      nodeId: NODE_ID,
      memberId: 'mem-1',
      handle: 'coordinator',
      roleBucket: 'COORDINATOR',
      rawRoleKind: 'COORDINATOR',
      stageKind: 'prep',
      subtitle: 'Coordinator',
      engine: 'codex',
      model: 'gpt-6.2-astra',
      reasoning: 'high',
      modelLabel: 'gpt-6.2-astra',
      workspaceMode: 'shared',
      statusTone: 'success',
      statusKey: 'dag.workbench.statusDispatched',
      completed: true,
      turnsUsed: 1,
      durationMs: 1200,
      workspaceId: WS_ID,
      snapshotId: SNAP_ID,
      snapshotFilter: member.snapshotFilter,
      deliverableKind: 'markdown',
      deliverableMd: '완료',
      verdictBanner: null,
      silentChecks: [],
      usageReceipt: null,
      writeFiles: [],
      acceptance: [],
      receivedPrompts: [],
      outgoingHandoffs: [
        {
          id: 'ho-1',
          seq: 7,
          roundOrdinal: 1,
          toNodeId: 'worker-node-2',
          toHandle: 'worker-1',
          kind: 'handoff',
          sha256: SHA_256,
          summary: '짧은 인계 요약',
          fullPromptText: FULL_PROMPT_OVER_450,
          verifiedReceipt: true,
        },
      ],
    };

    const { rerender } = render(
      <DagWorkbenchNodeInspector
        node={node}
        allNodes={[node]}
        activeTab="activity"
        selectedEdgeSeq={null}
        markdownRawMode={false}
        promptMode="brief"
        onChangeTab={() => undefined}
        onToggleMarkdownRaw={() => undefined}
        onChangePromptMode={() => undefined}
        onSelectNode={() => undefined}
        onJumpToEdgePrompt={() => undefined}
      />,
    );
    expect(screen.getByTestId('workbench-tab-activity')).toBeTruthy();
    expect(screen.getByTestId('mcp-proof-server-sky-backcraft').getAttribute('data-mcp-status')).toBe('connected');

    rerender(
      <DagWorkbenchNodeInspector
        node={node}
        allNodes={[node]}
        activeTab="handoff"
        selectedEdgeSeq={null}
        markdownRawMode={false}
        promptMode="brief"
        onChangeTab={() => undefined}
        onToggleMarkdownRaw={() => undefined}
        onChangePromptMode={() => undefined}
        onSelectNode={() => undefined}
        onJumpToEdgePrompt={() => undefined}
      />,
    );
    await user.click(screen.getByTestId('workbench-handoff-prompt-toggle-ho-1'));
    expect(screen.getByTestId('workbench-handoff-prompt-body-ho-1').textContent).toContain(LONG_SENTINEL);
  });

  it('prevents [Collab] child runs from other collab sessions from leaking into standaloneTasks and enforces RC-4 permissions + candidate MCP guard', () => {
    const leakedRun = makeRun(RUN_ID_B, '[Collab] Other Session Child Run');
    const available = buildAvailableGraphRunsWithCollab({
      collabSessions: [],
      effectiveCollab: null,
      allCollabChildRunIds: new Set([RUN_ID_B]),
      availableBundles: [{ run: leakedRun, inspection: null, events: [], promptReceipts: [] }],
      maxRuns: 10,
      buildBundleSummary: (b) => ({
        dagRunId: b.run.dagRunId,
        title: b.run.title,
        runState: b.run.state,
        isLive: false,
        turnsUsed: b.run.totalTurnsUsed,
        maxTurns: b.run.maxTotalTurns,
        workingMemberCount: 0,
        completedMemberCount: 0,
        totalParticipatingCount: 0,
        updatedAtMs: b.run.updatedAtMs,
      }),
    });
    expect(available).toEqual([]);

    // RC-4 operational permissions: non-candidate approve_for_me/ceoFullDelegation allow operational shell/MCP
    expect(resolveOperationalCollabPermissions('approve_for_me', false)).toEqual({
      allowWorkspaceWrite: false,
      allowLocalShell: true,
      allowNetwork: false,
    });
    expect(resolveOperationalCollabPermissions('ask_for_approval', true)).toEqual({
      allowWorkspaceWrite: false,
      allowLocalShell: true,
      allowNetwork: true,
    });
    expect(resolveOperationalCollabPermissions('ask_for_approval', false)).toEqual({
      allowWorkspaceWrite: false,
      allowLocalShell: false,
      allowNetwork: false,
    });

    // P1 bug fix in organizationCollabWire: candidateIntents must reject non-empty mcpServers
    expect(() =>
      buildOrganizationCollabLaunchWireBody({
        requestId: parseRequestId('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
        workspaceId: WS_ID,
        title: 'Candidate launch',
        prompt: 'Plan changes',
        teamIds: ['team-1'],
        ceoFullDelegation: false,
        permissions: { allowWorkspaceWrite: false, allowLocalShell: false, allowNetwork: false },
        mcpServers: [{ serverId: 'sky-backcraft' }],
        candidateIntents: [
          {
            teamId: 'team-1',
            memberProfileId: 'prof-1',
            activityId: 'act-1',
            goalId: GOAL_ID,
            expectedGoalRevision: 1,
            dagRevision: 1,
            nodeId: NODE_ID,
            expectedNodeRevision: 1,
            writerLeaseId: 'lease-1',
            expectedWriterLeaseRevision: 1,
            expectedAgentRevision: 1,
            scopedSource: { repositories: [] },
            allowedPaths: ['src/'],
          },
        ],
      }),
    ).toThrow(/mcpServers/i);
  });
});
