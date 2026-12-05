import { describe, expect, it } from 'vitest';
import { WireDecodeError } from '../../src/shared/decode';
import {
  createRequestId,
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
  type SnapshotId,
} from '../../src/shared/ids';
import {
  decodeLaunchSwarmRunResponse,
  decodeSwarmDriverControlResponse,
  decodeSwarmRunInspection,
} from '../../src/renderer/api/decoders';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { runComposerSwarm } from '../../src/renderer/api/runComposerSwarm';
import {
  createSwarmRunLiveSyncController,
  mergeNativeCardAgentsOnRun,
  resolveSwarmActiveMember,
} from '../../src/renderer/api/swarmLiveSyncHelpers';
import type {
  ForgeWorkspaceScope,
  RegisteredWorkspaceScope,
  SwarmMember,
  SwarmRun,
} from '../../src/renderer/api/types';
import type { SwarmMemberView } from '../../src/renderer/components/types/uiModels';

const WORKSPACE_ID = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
const OTHER_WORKSPACE_ID = parseWorkspaceId('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
const LOCATION_ID = parseLocationId('22222222-2222-4222-8222-222222222222');
const RUN_ID = parseSwarmRunId('33333333-3333-4333-8333-333333333333');
const CHANNEL_ID = parseSwarmChannelId('44444444-4444-4444-8444-444444444444');
const COORD_ID = parseSwarmMemberId('55555555-5555-4555-8555-555555555501');
const WORKER_ID = parseSwarmMemberId('55555555-5555-4555-8555-555555555502');
const SNAP_COORD = parseSnapshotId('66666666-6666-4666-8666-666666666601');
const SNAP_WORKER = parseSnapshotId('66666666-6666-4666-8666-666666666602');

const SCOPE: ForgeWorkspaceScope = {
  workspace_id: WORKSPACE_ID,
  workspace_revision: parseWorkspaceRevision(1),
  locator: {
    location_id: LOCATION_ID,
    expected_revision: parseLocationRevision(1),
    relative_root: '/tmp/heterarchy-autonomous-swarm-test',
  },
};

const REGISTERED_SCOPE: RegisteredWorkspaceScope = {
  workspaceId: WORKSPACE_ID,
  revision: parseScopeRevision(1),
  locationId: LOCATION_ID,
  locationRevision: parseLocationRevision(1),
  workspaceRevision: parseWorkspaceRevision(1),
  locator: `v1:${LOCATION_ID}:1:/tmp/heterarchy-autonomous-swarm-test`,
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

function makeSwarmRunStub(runId = RUN_ID, state: SwarmRun['state'] = 'ACTIVE'): SwarmRun {
  return {
    swarmRunId: runId,
    workspaceId: WORKSPACE_ID,
    title: 'Autonomous Swarm Run',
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
    convergedCommitOid: null,
    convergedTreeBlake3Hex: null,
    convergedDiffDigestHex: null,
    stallNudgeCount: 0,
    settlementRequestId: null,
    revision: parseSwarmRevision(1),
    excludedModels: [],
    createdAtMs: 1_000,
    updatedAtMs: 1_000,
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
  latestSnapshotId: SwarmMember['latestSnapshotId'] = null,
): SwarmMember {
  return {
    memberId,
    swarmRunId: RUN_ID,
    workspaceId: WORKSPACE_ID,
    rosterName,
    roleKind,
    parentMemberId: null,
    spawnDepth: roleKind === 'COORDINATOR' ? 0 : 1,
    workspaceMode: roleKind === 'WORKER' ? 'SHARE' : 'INHERIT',
    worktreePath: '/tmp/heterarchy-autonomous-swarm-test',
    memberState,
    identity: {
      profileId: parseProfileId('77777777-7777-4777-8777-777777777777'),
      participantId: '88888888-8888-4888-8888-888888888888',
      principal: { kind: 'direct_token', id: '88888888-8888-4888-8888-888888888888' },
    },
    committedSeenSeq: parseSwarmBoardSeq(turnsUsed),
    inflightTargetSeq: parseSwarmBoardSeq(turnsUsed),
    activeSnapshotId,
    latestSnapshotId,
    latestSnapshotAttempt: latestSnapshotId !== null ? 1 : null,
    attemptEpoch: 1,
    turnsUsed,
    pingPongPeerId: null,
    pingPongStreak: 0,
    lastOutputCommitOid: null,
    lastOutputTreeBlake3Hex: null,
    createdAtMs: 1_000,
    updatedAtMs: 2_000,
  };
}

function makeMemberView(
  id: string,
  rosterName: string,
  state: SwarmMemberView['memberState'],
): SwarmMemberView {
  return {
    memberId: id,
    rosterName,
    roleKind: rosterName === 'coordinator' ? 'COORDINATOR' : 'WORKER',
    profileId: `profile-${id}`,
    modelLabel: 'gpt-6-luna',
    memberState: state,
    workspaceMode: rosterName === 'coordinator' ? 'INHERIT' : 'SHARE',
    worktreePath: null,
    committedSeenSeq: 1,
    inflightTargetSeq: 0,
    activeSnapshotId: null,
    latestSnapshotId: null,
    turnsUsed: 0,
  };
}

describe('Swarm driver decoders & GatewayClient control endpoints', () => {
  it('decodes launch, pause/resume control, and inspection driverStatus/terminalDisposition while rejecting mismatched correlations', () => {
    const run = makeSwarmRunStub();
    const coord = makeWireMember(COORD_ID, 'coordinator', 'COORDINATOR', 'WORKING', 0, SNAP_COORD);
    const channel = {
      channelId: CHANNEL_ID,
      swarmRunId: RUN_ID,
      workspaceId: WORKSPACE_ID,
      name: 'main',
      purpose: null,
      createdByMemberId: null,
      createdAtMs: 1_000,
    };

    const launched = decodeLaunchSwarmRunResponse(
      { run, mainChannel: channel, members: [coord], driverStatus: 'RUNNING', replayed: false },
      WORKSPACE_ID,
    );
    expect(launched.driverStatus).toBe('RUNNING');
    expect(launched.members).toHaveLength(1);

    expect(() =>
      decodeLaunchSwarmRunResponse(
        { run, mainChannel: channel, members: [coord], driverStatus: 'RUNNING', replayed: false },
        OTHER_WORKSPACE_ID,
      ),
    ).toThrow(WireDecodeError);

    const paused = decodeSwarmDriverControlResponse(
      { run, members: [coord], driverStatus: 'PAUSED', terminalDisposition: null },
      { workspaceId: WORKSPACE_ID, swarmRunId: RUN_ID, path: 'orchestration.swarm.pause' },
    );
    expect(paused.driverStatus).toBe('PAUSED');
    expect(paused.terminalDisposition).toBeNull();

    const inspWithNulls = decodeSwarmRunInspection({
      run,
      channels: [channel],
      members: [coord],
      subscriptions: [],
      pendingDoorbells: [],
      verificationPanel: null,
      verdicts: [],
      driverStatus: null,
      terminalDisposition: null,
    });
    expect(inspWithNulls.driverStatus).toBeUndefined();
    expect(inspWithNulls.terminalDisposition).toBeNull();

    const inspWithValues = decodeSwarmRunInspection({
      run,
      channels: [channel],
      members: [coord],
      subscriptions: [],
      pendingDoorbells: [],
      verificationPanel: null,
      verdicts: [],
      driverStatus: 'IDLE',
      terminalDisposition: 'NEEDS_USER_DECISION',
    });
    expect(inspWithValues.driverStatus).toBe('IDLE');
    expect(inspWithValues.terminalDisposition).toBe('NEEDS_USER_DECISION');
  });

  it('routes pauseSwarmRun and resumeSwarmRun to the canonical Gateway endpoints', async () => {
    const calls: string[] = [];
    const run = makeSwarmRunStub();
    const coord = makeWireMember(COORD_ID, 'coordinator', 'COORDINATOR', 'WAKE_QUEUED', 1, null);
    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: (input, init) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const path = new URL(url).pathname;
        calls.push(`${(init?.method ?? 'GET').toUpperCase()} ${path}`);
        if (path.endsWith('/pause')) {
          return Promise.resolve(jsonResponse({ run, members: [coord], driverStatus: 'PAUSED' }));
        }
        return Promise.resolve(jsonResponse({ run, members: [coord], driverStatus: 'RUNNING' }));
      },
    });

    const pauseRes = await client.pauseSwarmRun(WORKSPACE_ID, RUN_ID, { requestId: createRequestId() });
    expect(pauseRes.driverStatus).toBe('PAUSED');
    const resumeRes = await client.resumeSwarmRun(WORKSPACE_ID, RUN_ID, {
      requestId: createRequestId(),
      defaultWorktreePath: '/tmp/repo',
      approvalMode: 'workspace-write',
    });
    expect(resumeRes.driverStatus).toBe('RUNNING');
    expect(calls).toEqual([
      `POST /orchestrations/workspaces/${WORKSPACE_ID}/swarms/${RUN_ID}/pause`,
      `POST /orchestrations/workspaces/${WORKSPACE_ID}/swarms/${RUN_ID}/resume`,
    ]);
  });
});

describe('Thin autonomous Swarm launcher & non-destructive passive observation', () => {
  it('launches once via /swarms/launch and exits cleanly on signal detach without aborting the backend run', async () => {
    const requests: string[] = [];
    const controller = new AbortController();
    let inspectCalls = 0;

    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: (input, init) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const path = new URL(url).pathname;
        requests.push(`${(init?.method ?? 'GET').toUpperCase()} ${path}`);
        if (path === '/diagnostics/console/cli') {
          return Promise.resolve(
            jsonResponse({
              tools: [
                {
                  tool: 'codex',
                  display_name: 'Codex',
                  configured_path: null,
                  effective_path: '/usr/bin/codex',
                  source: 'path',
                  detected_candidates: ['/usr/bin/codex'],
                  executable_valid: true,
                  version: '1.0.0',
                  login_state: 'logged_in',
                  login_detail: 'ok',
                  json_stream_mode: 'jsonl',
                  notes: [],
                },
              ],
              detected_at_ms: 1_000,
            }),
          );
        }
        if (path === `/diagnostics/console/workspaces/${WORKSPACE_ID}/swarms/launch`) {
          return Promise.resolve(
            jsonResponse(
              {
                run: makeSwarmRunStub(),
                mainChannel: {
                  channelId: CHANNEL_ID,
                  swarmRunId: RUN_ID,
                  workspaceId: WORKSPACE_ID,
                  name: 'main',
                  purpose: null,
                  createdByMemberId: null,
                  createdAtMs: 1_000,
                },
                members: [makeWireMember(COORD_ID, 'coordinator', 'COORDINATOR', 'WORKING', 0, SNAP_COORD)],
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
        inspectCalls += 1;
        // Simulate GUI window close / thread detach mid-run on first poll
        controller.abort();
        return Promise.resolve(
          jsonResponse({
            run: makeSwarmRunStub(),
            channels: [],
            members: [
              makeWireMember(COORD_ID, 'coordinator', 'COORDINATOR', 'WAITING', 1, null, SNAP_COORD),
              makeWireMember(WORKER_ID, 'worker-1', 'WORKER', 'WORKING', 0, SNAP_WORKER),
            ],
            subscriptions: [],
            pendingDoorbells: [],
            verificationPanel: null,
            verdicts: [],
            driverStatus: 'RUNNING',
          }),
        );
      },
    });

    await runComposerSwarm({
      client,
      scope: SCOPE,
      registeredScope: REGISTERED_SCOPE,
      mode: { kind: 'STANDALONE', hybridTarget: null },
      count: 4,
      provider: 'codex',
      modelId: 'gpt-6.2-astra',
      effect: 'high',
      prompt: 'Audit architecture and keep running after window close',
      autonomousCoordinator: true,
      pollIntervalMs: 5,
      signal: controller.signal,
      observer: {
        onCreateRequested: () => undefined,
        onRun: () => undefined,
        onSnapshot: () => undefined,
        onOutcome: () => undefined,
      },
    });

    expect(inspectCalls).toBe(1);
    expect(requests.some((req) => req.includes('/abort'))).toBe(false);
    expect(requests.some((req) => req.includes('/pause'))).toBe(false);
    expect(requests.filter((req) => req.includes('/swarms/launch'))).toHaveLength(1);
  });
});

describe('Swarm live observer sync helpers', () => {
  it('refreshes swarmRun in swarm mode across onRun, onSnapshot, onOutcome, and finally, and auto-focuses newly working member', () => {
    const refreshedRunIds: string[] = [];
    const autoFocused: { memberId: string; snapshotId: SnapshotId }[] = [];
    const run = makeSwarmRunStub();
    const coord = { memberId: 'm-coord', rosterName: 'coordinator', role: 'coordinator', objective: 'Plan' };
    const worker = { memberId: 'm-worker', rosterName: 'worker-1', role: 'worker', objective: 'Build' };
    const snap1 = parseSnapshotId('77777777-7777-4777-8777-777777777771');
    const snap2 = parseSnapshotId('77777777-7777-4777-8777-777777777772');

    const sync = createSwarmRunLiveSyncController({
      mode: 'swarm',
      expectedDagMemberCount: 4,
      refreshRun: (runId) => {
        refreshedRunIds.push(runId);
      },
      onAutoFocusSwarmMember: (memberId, snapshotId) => {
        autoFocused.push({ memberId, snapshotId });
      },
    });

    sync.handleRun(run, [coord]);
    expect(refreshedRunIds).toHaveLength(1);

    sync.handleSnapshot(coord, snap1);
    sync.handleSnapshot(coord, snap1);
    expect(refreshedRunIds).toHaveLength(2);
    expect(autoFocused).toEqual([{ memberId: 'm-coord', snapshotId: snap1 }]);

    sync.handleOutcome(coord);
    expect(refreshedRunIds).toHaveLength(3);

    sync.handleRun(run, [coord, worker]);
    expect(refreshedRunIds).toHaveLength(4);

    sync.handleSnapshot(worker, snap2);
    expect(refreshedRunIds).toHaveLength(5);
    expect(autoFocused).toEqual([
      { memberId: 'm-coord', snapshotId: snap1 },
      { memberId: 'm-worker', snapshotId: snap2 },
    ]);

    sync.handleFinally(null);
    expect(refreshedRunIds).toHaveLength(6);

    const card1 = mergeNativeCardAgentsOnRun({
      previousCard: {
        kind: 'native_run',
        mode: 'swarm',
        runId: run.swarmRunId,
        title: run.title,
        agentCount: 1,
        topologyLabelKey: 'swarm.liveSync.swarmTopology',
        modelLabel: 'gpt-6.2-astra',
        effectLabel: 'high',
        state: 'ACTIVE',
        agents: [
          {
            agentId: 'm-coord',
            handle: 'coordinator',
            roleBadge: 'coordinator',
            stageLabel: 'Swarm',
            objective: 'Plan',
            status: 'DONE',
            snapshotId: snap1,
          },
        ],
      },
      mode: 'swarm',
      run,
      members: [coord, worker],
      modelLabel: 'gpt-6.2-astra',
      effectLabel: 'high',
    });
    expect(card1.agents[0]?.status).toBe('DONE');
    expect(card1.agents[0]?.snapshotId).toBe(snap1);
    expect(card1.agents[1]?.status).toBe('WAITING');

    const membersView = [
      makeMemberView('m-coord', 'coordinator', 'WAITING'),
      makeMemberView('m-worker', 'worker-1', 'WORKING'),
    ];
    const resolvedAfterAutoFocus = resolveSwarmActiveMember({
      members: membersView,
      focusedSelection: {
        memberId: 'm-coord',
        syncedSelectedName: 'coordinator',
        syncedRunId: run.swarmRunId,
      },
      selectedMemberName: 'worker-1',
      currentRunId: run.swarmRunId,
    });
    expect(resolvedAfterAutoFocus?.rosterName).toBe('worker-1');
  });
});
