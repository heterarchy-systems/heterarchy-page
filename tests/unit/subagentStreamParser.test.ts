import { describe, expect, it, vi } from 'vitest';
import {
  parseAssignmentId,
  parseDagRevision,
  parseGoalId,
  parseLocationId,
  parseLocationRevision,
  parseNodeId,
  parseScopeRevision,
  parseSnapshotId,
  parseSwarmChannelId,
  parseSwarmMemberId,
  parseSwarmRevision,
  parseSwarmRunId,
  parseWorkspaceId,
  parseWorkspaceRevision,
} from '../../src/shared/ids';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { runComposerSwarm } from '../../src/renderer/api/runComposerSwarm';
import {
  purgeSnapshotIdsFireAndForget,
  purgeSwarmRunSnapshotsFireAndForget,
} from '../../src/renderer/api/snapshotOutputHelpers';
import { buildPriorContextAndOutputsForReusedNodes } from '../../src/renderer/components/center/dagNodeRerunPlan';
import {
  mergeDagSlotSubagentPreferences,
  resolveIsolatedSelectedSnapshotEntry,
  toggleDagNodeSubagentsInSlots,
} from '../../src/renderer/components/center/dagNodeSubagentSlots';
import {
  buildDefaultAgentSlots,
  reconcileAgentSlots,
  type ComposerAgentSlotSpec,
} from '../../src/renderer/components/center/orchestrationPromptBuilders';
import { fetchAndBuildNodeRerunContextForRetry } from '../../src/renderer/components/center/snapshotRestoreHelpers';
import { parseSubagentStream } from '../../src/renderer/components/center/subagentStreamParser';
import {
  extractCleanResponseFromStreamText,
  projectOrchestrationWaveToDagState,
} from '../../src/renderer/components/center/waveDagProjection';
import type {
  DagNodeView,
  DagStateView,
  SwarmRunView,
} from '../../src/renderer/components/types/uiModels';

describe('parseSubagentStream', () => {
  it('returns original text untouched when no SUBAGENT wire tags exist', () => {
    const plain = '[THINKING:agy] Inspecting files\n[RESPONSE:agy] All clear.';
    const parsed = parseSubagentStream(plain);
    expect(parsed.mainStreamText).toBe(plain);
    expect(parsed.subagents).toEqual([]);
    expect(parsed.activeSubagentCount).toBe(0);
  });

  it('strips [SUBAGENT_*] blocks including multiline continuations and reconstructs ordered subagent streams', () => {
    const rawStream = [
      '[INIT:agy] session=parent-1',
      '[THINKING:agy] Parent reasoning before delegation',
      '[SUBAGENT_INIT:agy] id=sub-1 type=explore model=gemini-4-carbon :: 코드베이스 경계 분석',
      '[SUBAGENT_THINKING:agy:sub-1] First reasoning paragraph',
      '',
      'Second continuation paragraph',
      "[SUBAGENT_PLAN:agy:sub-1] read_file: 'src/renderer/App.tsx'",
      '[SUBAGENT_RESPONSE:agy:sub-1] Found 2 dispatch paths:',
      '- dispatchForgeSwarmTurn',
      '- dispatchSwarmTurn',
      '[SUBAGENT_RESULT:agy:sub-1] status=completed :: 2 dispatch paths verified',
      '[SUBAGENT_INIT:codex] id=sub-2 type=worker model=gpt-6-luna :: UI 슬라이스 구현',
      "[SUBAGENT_PLAN:codex:sub-2] edit_file: 'src/renderer/components/center/AgentStreamWithSubagentsPane.tsx'",
      '[SUBAGENT_THINKING:codex:sub-2] Verifying strict TypeScript props',
      '[SUBAGENT_INIT:agy] id=sub-3 type=custom model=inherit :: 권한 차단 검증',
      '[SUBAGENT_RESULT:agy:sub-3] status=failed :: write tool denied by hook',
      '[RESPONSE:agy] Parent final synthesis after subagents.',
    ].join('\n');

    const parsed = parseSubagentStream(rawStream);

    expect(parsed.mainStreamText).toBe(
      [
        '[INIT:agy] session=parent-1',
        '[THINKING:agy] Parent reasoning before delegation',
        '[RESPONSE:agy] Parent final synthesis after subagents.',
      ].join('\n'),
    );
    expect(parsed.mainStreamText).not.toContain('SUBAGENT_');
    expect(parsed.mainStreamText).not.toContain('Second continuation paragraph');
    expect(parsed.mainStreamText).not.toContain('- dispatchForgeSwarmTurn');

    expect(parsed.activeSubagentCount).toBe(1);
    expect(parsed.subagents.map((s) => s.id)).toEqual(['sub-1', 'sub-2', 'sub-3']);

    const first = parsed.subagents[0];
    expect(first).toEqual({
      id: 'sub-1',
      engine: 'agy',
      role: '코드베이스 경계 분석',
      subagentType: 'explore',
      model: 'gemini-4-carbon',
      status: 'completed',
      stepCount: 3,
      streamText: [
        '[THINKING:agy] First reasoning paragraph',
        '',
        'Second continuation paragraph',
        "[PLAN:agy] read_file: 'src/renderer/App.tsx'",
        '[RESPONSE:agy] Found 2 dispatch paths:',
        '- dispatchForgeSwarmTurn',
        '- dispatchSwarmTurn',
        '[RESULT:agy] status=completed thinking_tokens=0 :: 2 dispatch paths verified',
      ].join('\n'),
    });

    const second = parsed.subagents[1];
    expect(second?.status).toBe('running');
    expect(second?.stepCount).toBe(2);
    expect(second?.streamText).toBe(
      [
        "[PLAN:codex] edit_file: 'src/renderer/components/center/AgentStreamWithSubagentsPane.tsx'",
        '[THINKING:codex] Verifying strict TypeScript props',
      ].join('\n'),
    );

    const third = parsed.subagents[2];
    expect(third?.status).toBe('failed');
    expect(third?.streamText).toBe(
      '[RESULT:agy] status=failed thinking_tokens=0 :: write tool denied by hook',
    );
  });

  it('handles out-of-order subagent events before INIT and result lines without summary', () => {
    const raw = [
      '[SUBAGENT_THINKING:agy:late-1] Early thought before init',
      '[SUBAGENT_INIT:agy] id=late-1 type=research model=gemini-4-hydrogen :: 뒤늦게 수신된 역할',
      '[SUBAGENT_RESULT:agy:late-1] status=OK',
    ].join('\n');

    const parsed = parseSubagentStream(raw);
    expect(parsed.mainStreamText).toBe('');
    expect(parsed.activeSubagentCount).toBe(0);
    expect(parsed.subagents).toHaveLength(1);
    expect(parsed.subagents[0]).toMatchObject({
      id: 'late-1',
      role: '뒤늦게 수신된 역할',
      subagentType: 'research',
      model: 'gemini-4-hydrogen',
      status: 'completed',
      stepCount: 1,
      streamText: [
        '[THINKING:agy] Early thought before init',
        '[RESULT:agy] status=OK thinking_tokens=0',
      ].join('\n'),
    });
  });
});

describe('subagent slot defaults, DAG retry merge, and dispatch payload contracts', () => {
  it('defaults allowSubagents to false and preserves enabled flags across reconcileAgentSlots', () => {
    const defaults = buildDefaultAgentSlots(3, 'gpt-6.2-astra', 'high');
    expect(defaults.every((slot) => slot.allowSubagents === false)).toBe(true);

    const modified = defaults.map((slot) =>
      slot.slotIndex === 2 ? { ...slot, allowSubagents: true } : slot,
    );
    const reconciled = reconcileAgentSlots(modified, 4, 'gpt-6.2-astra', 'high');
    expect(reconciled[0]?.allowSubagents).toBe(false);
    expect(reconciled[1]?.allowSubagents).toBe(true);
    expect(reconciled[2]?.allowSubagents).toBe(false);
    expect(reconciled[3]?.allowSubagents).toBe(false);
  });

  it('toggles DAG node subagents even when local slots start empty and merges onto authoritative SQLite retry slots', () => {
    const nodes: readonly DagNodeView[] = [
      {
        nodeId: 'n-coord',
        ordinal: 1,
        title: '@coordinator · 설계·조율',
        objective: 'Design architecture',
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
        nodeId: 'n-worker',
        ordinal: 2,
        title: '@worker-1 · 구현',
        objective: 'Implement feature',
        acceptance: [],
        lifecycle: 'failed',
        lifecycleReason: null,
        status: 'failed',
        waitingOn: ['n-coord'],
        revision: 1,
        evidenceCount: 0,
        snapshotId: null,
      },
    ];

    const toggledOnce = toggleDagNodeSubagentsInSlots({
      slots: [],
      nodes,
      nodeId: 'n-worker',
    });
    expect(toggledOnce).toHaveLength(1);
    expect(toggledOnce[0]?.rosterName).toBe('worker-1');
    expect(toggledOnce[0]?.allowSubagents).toBe(true);

    const authoritativeSqliteSlots: readonly ComposerAgentSlotSpec[] = [
      {
        slotIndex: 0,
        rosterName: 'coordinator',
        role: 'COORDINATOR',
        provider: 'codex',
        modelId: 'gpt-6.2-astra',
        effect: 'high',
      },
      {
        slotIndex: 1,
        rosterName: 'worker-1',
        role: 'WORKER',
        provider: 'agy',
        modelId: 'gemini-4-hydrogen',
        effect: 'xhigh',
      },
    ];

    const merged = mergeDagSlotSubagentPreferences(authoritativeSqliteSlots, toggledOnce);
    expect(merged[0]?.allowSubagents).toBe(false);
    expect(merged[0]?.modelId).toBe('gpt-6.2-astra');
    expect(merged[1]?.allowSubagents).toBe(true);
    expect(merged[1]?.modelId).toBe('gemini-4-hydrogen');
    expect(merged[1]?.effect).toBe('xhigh');
  });

  it('forwards explicit allowSubagents on agentSlots in launchSwarmRun payload', async () => {
    const wsId = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
    const locId = parseLocationId('22222222-2222-4222-8222-222222222222');
    const runId = parseSwarmRunId('33333333-3333-4333-8333-333333333333');
    const channelId = parseSwarmChannelId('44444444-4444-4444-8444-444444444444');
    const memberId = parseSwarmMemberId('55555555-5555-4555-8555-555555555555');
    const launchedPayloads: unknown[] = [];

    const slotsWithCoordEnabled = buildDefaultAgentSlots(2, 'gpt-6.2-astra', 'high').map((slot) =>
      slot.role === 'COORDINATOR' ? { ...slot, allowSubagents: true } : slot,
    );
    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: (input, init) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        if (url.endsWith('/diagnostics/console/cli')) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                tools: [
                  { tool: 'codex', display_name: 'Codex', configured_path: null, effective_path: '/usr/bin/codex', source: 'path', detected_candidates: ['/usr/bin/codex'], executable_valid: true, version: '1.0.0', login_state: 'logged_in', login_detail: 'ok', json_stream_mode: 'jsonl', notes: [] },
                  { tool: 'agy', display_name: 'Agy', configured_path: null, effective_path: '/usr/bin/agy', source: 'path', detected_candidates: ['/usr/bin/agy'], executable_valid: true, version: '1.0.0', login_state: 'logged_in', login_detail: 'ok', json_stream_mode: 'jsonl', notes: [] },
                  { tool: 'claude', display_name: 'Claude', configured_path: null, effective_path: '/usr/bin/claude', source: 'path', detected_candidates: ['/usr/bin/claude'], executable_valid: true, version: '1.0.0', login_state: 'logged_in', login_detail: 'ok', json_stream_mode: 'jsonl', notes: [] },
                ],
                detected_at_ms: 1_000,
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } },
            ),
          );
        }
        if (url.endsWith(`/diagnostics/console/workspaces/${wsId}/swarms/launch`)) {
          launchedPayloads.push(JSON.parse(typeof init?.body === 'string' ? init.body : '{}'));
          return Promise.resolve(
            new Response(
              JSON.stringify({
                run: {
                  swarmRunId: runId,
                  workspaceId: wsId,
                  title: 'Allow subagents test',
                  mode: { kind: 'STANDALONE', hybridTarget: null },
                  state: 'SETTLED',
                  maxMembers: 2,
                  maxSpawnDepth: 2,
                  maxTotalTurns: 8,
                  totalTurnsUsed: 1,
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
                  createdAtMs: 1_000,
                  updatedAtMs: 1_000,
                  replayed: false,
                },
                mainChannel: {
                  channelId,
                  swarmRunId: runId,
                  workspaceId: wsId,
                  name: 'main',
                  purpose: null,
                  createdByMemberId: null,
                  createdAtMs: 1_000,
                },
                members: [
                  {
                    memberId,
                    swarmRunId: runId,
                    workspaceId: wsId,
                    rosterName: 'coordinator',
                    roleKind: 'COORDINATOR',
                    parentMemberId: null,
                    spawnDepth: 0,
                    workspaceMode: 'INHERIT',
                    worktreePath: '/tmp/repo',
                    memberState: 'WAITING',
                    identity: {
                      profileId: '66666666-6666-4666-8666-666666666666',
                      participantId: '77777777-7777-4777-8777-777777777777',
                      principal: { kind: 'direct_token', id: '77777777-7777-4777-8777-777777777777' },
                    },
                    committedSeenSeq: 1,
                    inflightTargetSeq: 1,
                    activeSnapshotId: null,
                    attemptEpoch: 1,
                    turnsUsed: 1,
                    pingPongPeerId: null,
                    pingPongStreak: 0,
                    lastOutputCommitOid: null,
                    lastOutputTreeBlake3Hex: null,
                    createdAtMs: 1_000,
                    updatedAtMs: 1_000,
                  },
                ],
                driverStatus: 'IDLE',
                replayed: false,
                registeredScope: {
                  workspaceId: wsId,
                  locationId: locId,
                  locationRevision: 1,
                  workspaceRevision: 1,
                  locator: 'v1:repo',
                },
              }),
              { status: 201, headers: { 'Content-Type': 'application/json' } },
            ),
          );
        }
        return Promise.resolve(new Response(JSON.stringify({ messages: [], nextAfterSequence: null, hasMore: false }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      },
    });

    await runComposerSwarm({
      client,
      scope: {
        workspace_id: wsId,
        workspace_revision: parseWorkspaceRevision(1),
        locator: { location_id: locId, expected_revision: parseLocationRevision(1), relative_root: 'repo' },
      },
      registeredScope: {
        workspaceId: wsId,
        workspaceRevision: parseWorkspaceRevision(1),
        locationId: locId,
        locationRevision: parseLocationRevision(1),
        locator: 'v1:repo',
        generation: 1,
        active: true,
        revision: parseScopeRevision(1),
        updatedAtMs: 1_000,
        replayed: false,
      },
      mode: { kind: 'STANDALONE', hybridTarget: null },
      count: 2,
      provider: 'codex',
      modelId: 'gpt-6.2-astra',
      effect: 'high',
      prompt: 'Inspect subagents',
      agentSlots: slotsWithCoordEnabled,
      autonomousCoordinator: true,
      workspaceHostPath: '/tmp/repo',
      signal: new AbortController().signal,
      observer: {
        onCreateRequested: () => undefined,
        onRun: () => undefined,
        onSnapshot: () => undefined,
        onOutcome: () => undefined,
      },
    });

    expect(launchedPayloads).toHaveLength(1);
    expect(launchedPayloads[0]).toMatchObject({
      autonomousCoordinator: true,
      agentSlots: [
        expect.objectContaining({ role: 'COORDINATOR', allowSubagents: true }),
        expect.objectContaining({ allowSubagents: false }),
      ],
    });
  });

  it('projects live 3-Wave DAG even when Forge dagState is found and thread has goalId, reconciling WORKING member to running', () => {
    const wsId = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
    const goalId = parseGoalId('22222222-2222-4222-8222-222222222222');
    const runId = parseSwarmRunId('33333333-3333-4333-8333-333333333333');
    const coordId = parseNodeId('44444444-4444-4444-8444-444444444444');
    const workerId = parseNodeId('55555555-5555-4555-8555-555555555555');
    const coordSnap = parseSnapshotId('66666666-6666-4666-8666-666666666666');

    const existingForgeDagState: DagStateView = {
      kind: 'found',
      goalId,
      dagRevision: 1,
      headRevision: 1,
      nodes: [
        {
          nodeId: parseNodeId('77777777-7777-4777-8777-777777777777'),
          ordinal: 1,
          title: 'Old Forge Node',
          objective: 'Stale historical forge node',
          acceptance: [],
          lifecycle: 'pending',
          lifecycleReason: null,
          status: 'pending',
          waitingOn: [],
          revision: 1,
          evidenceCount: 0,
          snapshotId: null,
        },
      ],
      edges: [],
      lineage: [],
    };

    const liveSwarm: SwarmRunView = {
      swarmRunId: runId,
      workspaceId: wsId,
      title: 'Live 3-Wave DAG',
      state: 'ACTIVE',
      maxTotalTurns: 8,
      totalTurnsUsed: 1,
      requiredVerifierQuorum: 1,
      committedSeenWatermark: 1,
      convergedCommitOid: null,
      convergedTreeBlake3Hex: null,
      convergedDiffDigestHex: null,
      settlementId: null,
      settledFileCount: null,
      outboxSequence: null,
      timestampMs: 1_795_000_000_000,
      members: [
        {
          memberId: coordId,
          rosterName: 'coordinator',
          roleKind: 'COORDINATOR',
          workspaceMode: 'INHERIT',
          worktreePath: null,
          memberState: 'WORKING',
          profileId: 'prof-1',
          modelLabel: 'gemini-4-carbon · high',
          committedSeenSeq: 0,
          inflightTargetSeq: 1,
          activeSnapshotId: coordSnap,
          latestSnapshotId: coordSnap,
          turnsUsed: 1,
        },
        {
          memberId: workerId,
          rosterName: 'worker-1',
          roleKind: 'WORKER',
          workspaceMode: 'INHERIT',
          worktreePath: null,
          memberState: 'WAITING',
          profileId: 'prof-2',
          modelLabel: 'gpt-6-luna · max',
          committedSeenSeq: 0,
          inflightTargetSeq: 0,
          activeSnapshotId: null,
          latestSnapshotId: null,
          turnsUsed: 0,
        },
      ],
      messages: [],
      verdicts: [],
    };

    const projected = projectOrchestrationWaveToDagState({
      dagState: existingForgeDagState,
      activeThreadSummary: {
        id: 'thread-handoff-dag-1',
        workspaceId: wsId,
        title: 'Live 3-Wave DAG',
        relativeAge: 'now',
        unread: false,
        branchName: 'main',
        status: 'running',
        goalId,
        swarmRunId: runId,
        executionMode: 'dag',
      },
      activeDraftTurn: {
        title: 'Live 3-Wave DAG',
        executionMode: 'dag',
        goalId,
        swarmRunId: runId,
        messages: [
          {
            id: 'msg-dag-card',
            role: 'assistant',
            content: '',
            createdAtMs: 1_795_000_000_000,
            orchestrationCard: {
              mode: 'dag',
              runId,
              goalId,
              title: 'Live 3-Wave DAG',
              agentCount: 2,
              topologyLabelKey: 'swarm.liveSync.dagTopology',
              modelLabel: 'gemini-4-carbon',
              effectLabel: 'High',
              state: 'ACTIVE',
              agents: [
                {
                  agentId: coordId,
                  handle: 'coordinator',
                  roleBadge: 'COORDINATOR',
                  stageLabel: 'STAGE 1',
                  objective: 'Plan slices',
                  status: 'WAITING',
                },
                {
                  agentId: workerId,
                  handle: 'worker-1',
                  roleBadge: 'WORKER',
                  stageLabel: 'STAGE 2',
                  objective: 'Build slices',
                  status: 'WAITING',
                },
              ],
            },
          },
        ],
      },
      resolvedActiveThread: null,
      swarmRun: liveSwarm,
      swarmHistory: [liveSwarm],
      getSwarmExecutionMode: () => 'dag',
      activeWorkspaceId: wsId,
    });

    expect(projected).not.toBeNull();
    expect(projected?.dagProgress.nodes[0]?.status).toBe('running');
    expect(projected?.dagState.nodes[0]?.status).toBe('active');
    expect(projected?.dagState.nodes[0]?.lifecycle).toBe('active');
    expect(projected?.dagProgress.nodes[1]?.status).toBe('pending');
  });

  it('isolates selectedSnapshotId fallback so a failed node never inherits another node snapshot stream', () => {
    const coordSnap = parseSnapshotId('11111111-1111-4111-8111-111111111111');
    const workerSnap = parseSnapshotId('22222222-2222-4222-8222-222222222222');
    const nodes: readonly DagNodeView[] = [
      {
        nodeId: 'node-coord',
        ordinal: 1,
        title: '@coordinator · 설계·조율',
        objective: 'Plan',
        acceptance: [],
        lifecycle: 'completed',
        lifecycleReason: null,
        status: 'completed',
        waitingOn: [],
        revision: 1,
        evidenceCount: 1,
        snapshotId: coordSnap,
      },
      {
        nodeId: 'node-worker-1',
        ordinal: 2,
        title: '@worker-1 · 구현',
        objective: 'Build',
        acceptance: [],
        lifecycle: 'failed',
        lifecycleReason: 'codex failed before snapshot',
        status: 'failed',
        waitingOn: ['node-coord'],
        revision: 1,
        evidenceCount: 0,
        snapshotId: null,
      },
    ];

    const streamEntries = new Map([
      [coordSnap, { nodeId: 'node-coord', text: '[RESPONSE:agy] Coordinator stream' }],
      [workerSnap, { nodeId: 'node-worker-1', text: '[STDERR:codex] Worker failure' }],
    ]);

    // Clicking failed worker while selectedSnapshotId still points to coordinator's snapshot -> MUST NOT leak
    const leaked = resolveIsolatedSelectedSnapshotEntry({
      selectedNodeId: 'node-worker-1',
      studioSelectedNodeId: 'node-worker-1',
      selectedSnapshotId: coordSnap,
      currentStudioNodes: nodes,
      streamEntries,
    });
    expect(leaked).toBeUndefined();

    // Even when coordinator node has snapshotId=null, entry.nodeId mismatch still blocks leak
    const nodesWithoutSnap = nodes.map((n) => ({ ...n, snapshotId: null }));
    const leakedByEntryOwner = resolveIsolatedSelectedSnapshotEntry({
      selectedNodeId: 'node-worker-1',
      studioSelectedNodeId: 'node-worker-1',
      selectedSnapshotId: coordSnap,
      currentStudioNodes: nodesWithoutSnap,
      streamEntries,
    });
    expect(leakedByEntryOwner).toBeUndefined();

    // When selectedSnapshotId belongs to the selected worker itself, it resolves cleanly
    const ownEntry = resolveIsolatedSelectedSnapshotEntry({
      selectedNodeId: 'node-worker-1',
      studioSelectedNodeId: 'node-worker-1',
      selectedSnapshotId: workerSnap,
      currentStudioNodes: nodes,
      streamEntries,
    });
    expect(ownEntry?.text).toBe('[STDERR:codex] Worker failure');
  });

  it('extracts uncut verbatim [RESPONSE] text in buildPriorContextAndOutputsForReusedNodes without 1200-char truncation or thinking/subagent noise', () => {
    const longSpecBody = `OWNED_FILES: src/a.ts, src/b.ts\n${'D1_CONTRACT_LINE: preserve every character verbatim.\n'.repeat(120)}FINAL_SENTINEL_MARKER_999`;
    expect(longSpecBody.length).toBeGreaterThan(5_000);

    const rawStream = [
      '[INIT:agy] session=s-1',
      '[THINKING:agy] Internal reasoning noise that must be stripped',
      "[PLAN:agy] read_file: 'src/a.ts'",
      '[SUBAGENT_INIT:agy] id=sub-9 type=explore model=gemini-4-carbon :: 탐색',
      '[SUBAGENT_RESPONSE:agy:sub-9] Subagent internal response that must not leak',
      '[SUBAGENT_RESULT:agy:sub-9] status=completed :: done',
      `[RESPONSE:agy] ${longSpecBody}`,
      '[RESULT:agy] status=OK thinking_tokens=120',
    ].join('\n');

    const cleaned = extractCleanResponseFromStreamText(rawStream);
    expect(cleaned).toBe(longSpecBody);
    expect(cleaned).not.toContain('Internal reasoning noise');
    expect(cleaned).not.toContain('Subagent internal response');

    const nodes: readonly DagNodeView[] = [
      {
        nodeId: 'n-1',
        ordinal: 1,
        title: '@coordinator · 설계·조율',
        objective: 'Design',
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
        nodeId: 'n-2',
        ordinal: 2,
        title: '@worker-1 · 구현',
        objective: 'Build',
        acceptance: [],
        lifecycle: 'failed',
        lifecycleReason: null,
        status: 'failed',
        waitingOn: ['n-1'],
        revision: 1,
        evidenceCount: 0,
        snapshotId: null,
      },
    ];

    const { priorWaveContext: context } = buildPriorContextAndOutputsForReusedNodes({
      nodes,
      edges: [{ upstream: 'n-1', downstream: 'n-2' }],
      reusedNodeIds: new Set(['n-1']),
      streamTextByNodeId: new Map([['n-1', rawStream]]),
    });
    expect(context).toContain('OWNED_FILES: src/a.ts, src/b.ts');
    expect(context).toContain('FINAL_SENTINEL_MARKER_999');
    expect(context).not.toContain('Internal reasoning noise');
    expect(context).not.toContain('Subagent internal response');
  });

  it('fetches persisted upstream snapshot output from offset 0 during post-restart stage retry', async () => {
    const wsId = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
    const runId = parseSwarmRunId('22222222-2222-4222-8222-222222222222');
    const goalId = parseGoalId('22222222-2222-4222-8222-222222222222');
    const coordId = parseNodeId('33333333-3333-4333-8333-333333333333');
    const workerId = parseNodeId('44444444-4444-4444-8444-444444444444');
    const snapId = parseSnapshotId('55555555-5555-4555-8555-555555555555');
    const assignId = parseAssignmentId('66666666-6666-4666-8666-666666666666');

    const authoritativeSwarm: SwarmRunView = {
      swarmRunId: runId,
      workspaceId: wsId,
      title: 'Post-Restart Retry DAG',
      state: 'ACTIVE',
      maxTotalTurns: 12,
      totalTurnsUsed: 1,
      requiredVerifierQuorum: 1,
      committedSeenWatermark: 1,
      convergedCommitOid: null,
      convergedTreeBlake3Hex: null,
      convergedDiffDigestHex: null,
      settlementId: null,
      settledFileCount: null,
      outboxSequence: null,
      members: [
        {
          memberId: coordId,
          rosterName: 'coordinator',
          roleKind: 'COORDINATOR',
          workspaceMode: 'INHERIT',
          worktreePath: null,
          memberState: 'WAITING',
          profileId: 'p-1',
          modelLabel: 'gemini-4-carbon',
          committedSeenSeq: 1,
          inflightTargetSeq: 1,
          activeSnapshotId: null,
          latestSnapshotId: snapId,
          snapshotFilter: {
            goalId,
            dagRevision: parseDagRevision(1),
            nodeId: coordId,
            assignmentId: assignId,
            attempt: 1,
          },
          turnsUsed: 1,
        },
        {
          memberId: workerId,
          rosterName: 'worker-1',
          roleKind: 'WORKER',
          workspaceMode: 'INHERIT',
          worktreePath: null,
          memberState: 'STOPPED',
          profileId: 'p-2',
          modelLabel: 'gpt-6-luna',
          committedSeenSeq: 0,
          inflightTargetSeq: 1,
          activeSnapshotId: null,
          latestSnapshotId: null,
          turnsUsed: 0,
        },
      ],
      messages: [],
      verdicts: [],
    };

    const persistedSpec = 'VERBATIM_DISK_SPEC: implement D1..D4 exactly.';
    const seeded: string[] = [];
    const { priorWaveContext: context } = await fetchAndBuildNodeRerunContextForRetry({
      client: {
        async *streamSnapshotOutput(_ws, _snap, filter) {
          expect(filter.fromOffset).toBe(0);
          await Promise.resolve();
          yield {
            type: 'snapshot_prefix',
            payload: {
              text: `[THINKING:agy] hidden\n[RESPONSE:agy] ${persistedSpec}\n[RESULT:agy] status=OK`,
            },
          };
          yield {
            type: 'completed',
            payload: { exitCode: 0 },
          };
        },
      },
      workspaceId: wsId,
      authoritativeSwarm,
      effectiveDagState: { kind: 'none' },
      projectedWaveDag: null,
      streamSnapshot: { entries: new Map(), nodeBindings: new Map(), version: 0 },
      waveIndex: 1,
      seedCompletedBuffer: (seed) => {
        seeded.push(seed.text);
      },
    });

    expect(context).toContain(persistedSpec);
    expect(context).not.toContain('[THINKING:agy]');
    expect(seeded).toHaveLength(1);
  });

  it('uses clear single-worker vs multi-worker objectives without misleading slice #2 on 3-slot DAGs', () => {
    const threeSlots = buildDefaultAgentSlots(3, 'gpt-6.2-astra', 'high');
    const singleWorker = threeSlots.find((slot) => slot.role === 'WORKER');
    expect(singleWorker?.objective).toBe(
      "Implement the complete planned changes from @coordinator's specification within declared write_files scope and verify only modified crates/files with targeted tests (never blind make test or cargo test --workspace).",
    );
    expect(singleWorker?.objective).not.toContain('slice #2');

    const fourSlots = buildDefaultAgentSlots(4, 'gpt-6.2-astra', 'high');
    const workers = fourSlots.filter((slot) => slot.role === 'WORKER');
    expect(workers).toHaveLength(2);
    expect(workers[0]?.objective).toBe(
      "Execute @worker-1's assigned slice (#1 of 2) from @coordinator's specification within declared write_files scope and verify only modified crates/files with targeted tests (never blind make test or cargo test --workspace).",
    );
    expect(workers[1]?.objective).toBe(
      "Execute @worker-2's assigned slice (#2 of 2) from @coordinator's specification within declared write_files scope and verify only modified crates/files with targeted tests (never blind make test or cargo test --workspace).",
    );
  });

  it('calls POST /orchestrations/workspaces/{workspaceId}/execution-snapshots/purge with exact strict variants', async () => {
    const wsId = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
    const runId = parseSwarmRunId('22222222-2222-4222-8222-222222222222');
    const snapA = parseSnapshotId('33333333-3333-4333-8333-333333333333');
    const calls: { readonly url: string; readonly method: string; readonly body: string }[] = [];

    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: (input, init) => {
        calls.push({
          url: typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url,
          method: init?.method ?? 'GET',
          body: typeof init?.body === 'string' ? init.body : '',
        });
        return Promise.resolve(
          new Response(JSON.stringify({ purgedCount: 2 }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      },
    });

    const resp = await client.purgeExecutionSnapshots(wsId, { swarmRunId: runId });
    expect(resp).toEqual({ purgedCount: 2 });
    expect(calls[0]).toEqual({
      url: `http://127.0.0.1:7979/orchestrations/workspaces/${wsId}/execution-snapshots/purge`,
      method: 'POST',
      body: JSON.stringify({ swarmRunId: runId }),
    });

    const spyPurge = vi.fn(() => Promise.resolve({ purgedCount: 1 }));
    purgeSwarmRunSnapshotsFireAndForget({
      client: { purgeExecutionSnapshots: spyPurge },
      workspaceId: wsId,
      swarmRunId: runId,
    });
    expect(spyPurge).toHaveBeenCalledWith(wsId, { swarmRunId: runId });

    purgeSnapshotIdsFireAndForget({
      client: { purgeExecutionSnapshots: spyPurge },
      workspaceId: wsId,
      rawSnapshotIds: [snapA, snapA, 'not-a-uuid', null],
    });
    expect(spyPurge).toHaveBeenCalledWith(wsId, { snapshotIds: [snapA] });
  });
});
