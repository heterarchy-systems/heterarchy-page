import { describe, expect, it } from 'vitest';
import { isPlainRecord } from '../../src/shared/decode';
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
import { executionModelExclusions } from '../../src/renderer/config/executionModelMode';
import { resolveCoordinatorSelectionForExclusions } from '../../src/renderer/config/modelPromptSanitizer';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { runComposerSwarm } from '../../src/renderer/api/runComposerSwarm';
import { resolveHeaderStudioToggleVisibility } from '../../src/renderer/api/swarmLiveSyncHelpers';
import type {
  ForgeWorkspaceScope,
  RegisteredWorkspaceScope,
  SwarmMember,
  SwarmRun,
} from '../../src/renderer/api/types';
import {
  buildAutoAgentSlots,
  reconcileAgentSlots,
} from '../../src/renderer/components/center/orchestrationPromptBuilders';
import { projectOrchestrationWaveToDagState } from '../../src/renderer/components/center/waveDagProjection';
import type { SwarmRunView } from '../../src/renderer/components/types/uiModels';

const WORKSPACE_ID = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
const LOCATION_ID = parseLocationId('22222222-2222-4222-8222-222222222222');
const RUN_ID = parseSwarmRunId('33333333-3333-4333-8333-333333333333');
const CHANNEL_ID = parseSwarmChannelId('44444444-4444-4444-8444-444444444444');
const COORD_ID = parseSwarmMemberId('55555555-5555-4555-8555-555555555501');
const WORKER_ID = parseSwarmMemberId('55555555-5555-4555-8555-555555555502');
const VERIFIER_ID = parseSwarmMemberId('55555555-5555-4555-8555-555555555503');
const SNAP_COORD = parseSnapshotId('66666666-6666-4666-8666-666666666601');
const SNAP_WORKER = parseSnapshotId('66666666-6666-4666-8666-666666666602');
const SNAP_VERIFIER = parseSnapshotId('66666666-6666-4666-8666-666666666603');

const SCOPE: ForgeWorkspaceScope = {
  workspace_id: WORKSPACE_ID,
  workspace_revision: parseWorkspaceRevision(1),
  locator: {
    location_id: LOCATION_ID,
    expected_revision: parseLocationRevision(1),
    relative_root: '/tmp/heterarchy-round9-test',
  },
};

const REGISTERED_SCOPE: RegisteredWorkspaceScope = {
  workspaceId: WORKSPACE_ID,
  revision: parseScopeRevision(1),
  locationId: LOCATION_ID,
  locationRevision: parseLocationRevision(1),
  workspaceRevision: parseWorkspaceRevision(1),
  locator: `v1:${LOCATION_ID}:1:/tmp/heterarchy-round9-test`,
  generation: 1,
  active: true,
  updatedAtMs: 1_000,
  replayed: false,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function makeSwarmRunStub(state: SwarmRun['state'] = 'ACTIVE', updatedAtMs = 1_000): SwarmRun {
  return {
    swarmRunId: RUN_ID,
    workspaceId: WORKSPACE_ID,
    title: 'Round 9 Autonomous Swarm',
    mode: { kind: 'STANDALONE', hybridTarget: null },
    state,
    maxMembers: 4,
    maxSpawnDepth: 4,
    maxTotalTurns: 16,
    totalTurnsUsed: 0,
    requiredVerifierQuorum: 1,
    allowWorkerAllMention: false,
    baselineCommitOid: 'a'.repeat(40),
    baselineTreeBlake3Hex: 'b'.repeat(64),
    convergedCommitOid: state === 'SETTLED' ? 'a'.repeat(40) : null,
    convergedTreeBlake3Hex: state === 'SETTLED' ? 'b'.repeat(64) : null,
    convergedDiffDigestHex: state === 'SETTLED' ? 'c'.repeat(64) : null,
    stallNudgeCount: 0,
    settlementRequestId: null,
    revision: parseSwarmRevision(state === 'SETTLED' ? 2 : 1),
    excludedModels: [],
    createdAtMs: 1_000,
    updatedAtMs,
    replayed: false,
  };
}

function makeWireMember(
  memberId: SwarmMember['memberId'],
  rosterName: string,
  roleKind: SwarmMember['roleKind'],
  memberState: SwarmMember['memberState'],
  turnsUsed: number,
  activeSnapshotId: SwarmMember['activeSnapshotId'],
  latestSnapshotId: SwarmMember['latestSnapshotId'],
  now: number,
): SwarmMember {
  return {
    memberId,
    swarmRunId: RUN_ID,
    workspaceId: WORKSPACE_ID,
    rosterName,
    roleKind,
    parentMemberId: roleKind === 'COORDINATOR' ? null : COORD_ID,
    spawnDepth: roleKind === 'COORDINATOR' ? 0 : 1,
    workspaceMode: roleKind === 'WORKER' ? 'SHARE' : 'INHERIT',
    worktreePath: '/tmp/heterarchy-round9-test',
    memberState,
    identity: {
      profileId: parseProfileId('66666666-6666-4666-8666-000000000001'),
      participantId: '11111111-1111-4111-8111-111111111119',
      principal: { kind: 'direct_token', id: '11111111-1111-4111-8111-111111111119' },
    },
    committedSeenSeq: parseSwarmBoardSeq(turnsUsed),
    inflightTargetSeq: parseSwarmBoardSeq(turnsUsed),
    activeSnapshotId,
    latestSnapshotId,
    latestSnapshotAttempt: latestSnapshotId !== null ? 1 : null,
    attemptEpoch: Math.max(1, turnsUsed),
    turnsUsed,
    pingPongPeerId: null,
    pingPongStreak: 0,
    lastOutputCommitOid: null,
    lastOutputTreeBlake3Hex: null,
    createdAtMs: now,
    updatedAtMs: now,
  };
}

describe('Round 9 non-DAG autonomous Swarm launch & backend-settled observation', () => {
  it('launches autonomous Swarm once without stale Forge lease lookup, sanitizes excluded GPT prescriptions, and observes backend SETTLED', async () => {
    const controller = new AbortController();
    const now = 1_795_000_000_000;
    let forgeActivitiesCalled = false;
    let inspectCount = 0;
    const launchedBodies: Record<string, unknown>[] = [];
    const observedRunStates: string[] = [];
    const seenSnapshots: string[] = [];
    const dispositions: string[] = [];

    const fakeFetch: typeof fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = (init?.method ?? 'GET').toUpperCase();
      const body = typeof init?.body === 'string' ? init.body : null;

      if (url.includes('/forges/activities')) {
        forgeActivitiesCalled = true;
        return Promise.resolve(jsonResponse({ ok: true, result: { activities: [] } }));
      }
      if (url.endsWith('/diagnostics/console/cli')) {
        return Promise.resolve(
          jsonResponse({
            detected_at_ms: now,
            tools: [
              {
                tool: 'agy',
                display_name: 'Antigravity CLI',
                configured_path: null,
                effective_path: '/usr/local/bin/agy',
                source: 'path',
                detected_candidates: ['/usr/local/bin/agy'],
                executable_valid: true,
                version: '2.0.0',
                login_state: 'logged_in',
                login_detail: 'authenticated',
                json_stream_mode: 'jsonl',
                notes: [],
              },
            ],
          }),
        );
      }
      if (url.endsWith(`/diagnostics/console/workspaces/${WORKSPACE_ID}/swarms/launch`) && method === 'POST') {
        const parsed: unknown = body !== null ? JSON.parse(body) : null;
        if (isPlainRecord(parsed)) {
          launchedBodies.push(parsed);
        }
        return Promise.resolve(
          jsonResponse(
            {
              run: makeSwarmRunStub('ACTIVE', now),
              mainChannel: {
                channelId: CHANNEL_ID,
                swarmRunId: RUN_ID,
                workspaceId: WORKSPACE_ID,
                name: 'main',
                purpose: null,
                createdByMemberId: null,
                createdAtMs: now,
              },
              members: [
                makeWireMember(COORD_ID, 'coordinator', 'COORDINATOR', 'WORKING', 0, SNAP_COORD, null, now),
              ],
              driverStatus: 'RUNNING',
              replayed: false,
              registeredScope: {
                workspaceId: WORKSPACE_ID,
                locationId: LOCATION_ID,
                locationRevision: 1,
                workspaceRevision: 1,
                locator: REGISTERED_SCOPE.locator,
              },
            },
            201,
          ),
        );
      }
      if (url.endsWith(`/swarms/${RUN_ID}`) && method === 'GET') {
        inspectCount += 1;
        if (inspectCount === 1) {
          return Promise.resolve(
            jsonResponse({
              run: makeSwarmRunStub('ACTIVE', now),
              channels: [],
              members: [
                makeWireMember(COORD_ID, 'coordinator', 'COORDINATOR', 'WAITING', 1, null, SNAP_COORD, now),
                makeWireMember(WORKER_ID, 'worker-1', 'WORKER', 'WORKING', 0, SNAP_WORKER, null, now),
                makeWireMember(VERIFIER_ID, 'verifier-1', 'VERIFIER', 'WAITING', 0, null, null, now),
              ],
              subscriptions: [],
              pendingDoorbells: [],
              verificationPanel: null,
              verdicts: [],
              driverStatus: 'RUNNING',
            }),
          );
        }
        return Promise.resolve(
          jsonResponse({
            run: makeSwarmRunStub('SETTLED', now),
            channels: [],
            members: [
              makeWireMember(COORD_ID, 'coordinator', 'COORDINATOR', 'WAITING', 2, null, SNAP_COORD, now),
              makeWireMember(WORKER_ID, 'worker-1', 'WORKER', 'WAITING', 2, null, SNAP_WORKER, now),
              makeWireMember(VERIFIER_ID, 'verifier-1', 'VERIFIER', 'WAITING', 2, null, SNAP_VERIFIER, now),
            ],
            subscriptions: [],
            pendingDoorbells: [],
            verificationPanel: null,
            verdicts: [],
            driverStatus: 'IDLE',
            terminalDisposition: 'DELIVERED',
          }),
        );
      }
      return Promise.resolve(new Response(`unexpected ${method} ${url}`, { status: 404 }));
    };

    const client = new GatewayClient({
      baseUrl: 'https://gateway.example.com',
      fetchImpl: fakeFetch,
    });

    const outcomes: { readonly name: string; readonly status: string; readonly detail: string | undefined }[] = [];
    await runComposerSwarm({
      client,
      scope: SCOPE,
      registeredScope: REGISTERED_SCOPE,
      mode: { kind: 'STANDALONE', hybridTarget: null },
      count: 4,
      autonomousCoordinator: true,
      provider: 'agy',
      modelId: 'claude-opus-5-5',
      effect: 'high',
      excludedModelIds: executionModelExclusions('claude', []),
      prompt: 'Main(gpt-6-astra/high) should fix parser defect with gpt-6-luna/max',
      pollIntervalMs: 5,
      observer: {
        onCreateRequested: () => undefined,
        onRun: (run) => {
          observedRunStates.push(run.state);
        },
        onSnapshot: (member, snapshotId) => {
          seenSnapshots.push(`${member.rosterName}:${snapshotId}`);
        },
        onOutcome: (member, status, detail) => {
          outcomes.push({ name: member.rosterName, status, detail });
        },
        onDisposition: (d) => {
          dispositions.push(d);
        },
      },
      signal: controller.signal,
    });

    expect(forgeActivitiesCalled).toBe(false);
    const launchBody = launchedBodies[0];
    expect(launchBody).toMatchObject({
      autonomousCoordinator: true,
      count: 4,
      provider: 'agy',
      modelId: 'claude-opus-5-5',
      effect: 'high',
      excludedModelIds: executionModelExclusions('claude', []),
    });
    expect(launchBody?.['title']).toBeUndefined();
    const launchedPrompt =
      launchBody !== undefined && typeof launchBody['prompt'] === 'string' ? launchBody['prompt'] : '';
    expect(launchedPrompt).toBe('Main(gpt-6-astra/high) should fix parser defect with gpt-6-luna/max');
    expect(outcomes.filter((o) => o.status !== 'DONE')).toEqual([]);
    expect(seenSnapshots).toEqual([
      `coordinator:${SNAP_COORD}`,
      `worker-1:${SNAP_WORKER}`,
      `verifier-1:${SNAP_VERIFIER}`,
    ]);
    expect(observedRunStates).toContain('SETTLED');
    expect(dispositions).toEqual(['DELIVERED']);
  });
});

describe('Round 9 Claude-only collaboration, coordinator selection, header split & DAG settlement projection', () => {
  it('promotes claude-opus-5-5 coordinator + claude-sonnet-5-5/opus workers in Claude-only mode', () => {
    const claudeExclusions = executionModelExclusions('claude', []);
    const coord = resolveCoordinatorSelectionForExclusions('gpt-6.2-astra', 'xhigh', claudeExclusions);
    expect(coord.model.id).toBe('claude-opus-5-5');
    expect(coord.effect).toBe('high');

    const slots = reconcileAgentSlots(
      buildAutoAgentSlots(4, []),
      4,
      coord.model.id,
      coord.effect,
      claudeExclusions,
    );
    expect(slots[0]?.modelId).toBe('claude-opus-5-5');
    expect(slots[0]?.provider).toBe('claude');
    expect(slots.find((s) => s.role === 'WORKER')?.modelId).toBe('claude-sonnet-5-5');
    expect(slots.find((s) => s.role === 'VERIFIER')?.modelId).toBe('claude-opus-5-5');
    expect(slots.every((s) => s.provider === 'claude' || s.modelId.startsWith('agy/claude-'))).toBe(true);
  });

  it('strictly separates Swarm vs DAG Studio header buttons while keeping neutral view flexible', () => {
    expect(
      resolveHeaderStudioToggleVisibility({
        centerView: 'thread',
        dagStudioOpen: false,
        swarmStudioOpen: true,
        activeThreadExecutionMode: 'swarm',
        hasActiveDagContext: false,
        hasActiveNativeSwarmContext: true,
      }),
    ).toEqual({ showDagToggle: false, showSwarmToggle: true });

    expect(
      resolveHeaderStudioToggleVisibility({
        centerView: 'thread',
        dagStudioOpen: true,
        swarmStudioOpen: false,
        activeThreadExecutionMode: 'dag',
        hasActiveDagContext: true,
        hasActiveNativeSwarmContext: false,
      }),
    ).toEqual({ showDagToggle: true, showSwarmToggle: false });

    expect(
      resolveHeaderStudioToggleVisibility({
        centerView: 'empty',
        dagStudioOpen: false,
        swarmStudioOpen: true,
        activeThreadExecutionMode: null,
        hasActiveDagContext: false,
        hasActiveNativeSwarmContext: false,
      }),
    ).toEqual({ showDagToggle: true, showSwarmToggle: true });
  });

  it('reconciles SETTLED backing SwarmRun into COMPLETED DAG history item with frozen endedAtMs', () => {
    const settledSwarm: SwarmRunView = {
      swarmRunId: RUN_ID,
      workspaceId: WORKSPACE_ID,
      title: '3-Wave Projected DAG',
      state: 'SETTLED',
      requiredVerifierQuorum: 1,
      totalTurnsUsed: 3,
      maxTotalTurns: 12,
      committedSeenWatermark: 3,
      members: [
        {
          memberId: 'm-1',
          rosterName: 'coordinator',
          roleKind: 'COORDINATOR',
          profileId: 'p-1',
          modelLabel: 'claude-opus-5-5 · high',
          memberState: 'WAITING',
          workspaceMode: 'INHERIT',
          worktreePath: null,
          committedSeenSeq: 3,
          inflightTargetSeq: 0,
          activeSnapshotId: null,
          latestSnapshotId: 's-1',
          turnsUsed: 1,
        },
        {
          memberId: 'm-2',
          rosterName: 'worker-1',
          roleKind: 'WORKER',
          profileId: 'p-2',
          modelLabel: 'claude-sonnet-5-5 · high',
          memberState: 'WAITING',
          workspaceMode: 'SHARE',
          worktreePath: null,
          committedSeenSeq: 3,
          inflightTargetSeq: 0,
          activeSnapshotId: null,
          latestSnapshotId: 's-2',
          turnsUsed: 1,
        },
        {
          memberId: 'm-3',
          rosterName: 'verifier-1',
          roleKind: 'VERIFIER',
          profileId: 'p-3',
          modelLabel: 'claude-opus-5-5 · high',
          memberState: 'WAITING',
          workspaceMode: 'INHERIT',
          worktreePath: null,
          committedSeenSeq: 3,
          inflightTargetSeq: 0,
          activeSnapshotId: null,
          latestSnapshotId: 's-3',
          turnsUsed: 1,
        },
      ],
      messages: [],
      verdicts: [],
      convergedCommitOid: 'a'.repeat(40),
      convergedTreeBlake3Hex: 'b'.repeat(64),
      convergedDiffDigestHex: 'c'.repeat(64),
      settlementId: null,
      settledFileCount: null,
      outboxSequence: null,
      timestampMs: 10_000,
      endedAtMs: 42_000,
    };

    const projected = projectOrchestrationWaveToDagState({
      dagState: { kind: 'none' },
      activeThreadSummary: {
        id: 't-dag',
        workspaceId: WORKSPACE_ID,
        goalId: null,
        swarmRunId: RUN_ID,
        kind: 'execution',
        executionMode: 'dag',
        title: '3-Wave Projected DAG',
        relativeAge: '방금',
        unread: false,
        branchName: 'main',
      },
      activeDraftTurn: null,
      resolvedActiveThread: null,
      swarmRun: settledSwarm,
      swarmHistory: [settledSwarm],
      getSwarmExecutionMode: () => 'dag',
      activeWorkspaceId: WORKSPACE_ID,
    });

    expect(projected).not.toBeNull();
    expect(projected?.dagRunItem.state).toBe('COMPLETED');
    expect(projected?.dagRunItem.endedAtMs).toBe(42_000);
    expect(projected?.dagProgress.canonical.status).toBe('settled');
  });
});
