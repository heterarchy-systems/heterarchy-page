import { describe, expect, it } from 'vitest';
import { isPlainRecord } from '../../src/shared/decode';
import {
  parseGoalId,
  parseLocationId,
  parseLocationRevision,
  parseNodeId,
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
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { GatewayHttpError } from '../../src/renderer/api/gatewayErrors';
import {
  isComposerModelExcluded,
  mapApprovalModeToWire,
  resolveComposerDagTarget,
  resolveSwarmExecutionPermissions,
  runComposerSwarm,
  type ComposerSwarmMember,
  type ComposerSwarmObserver,
} from '../../src/renderer/api/runComposerSwarm';
import type {
  ForgeWorkspaceScope,
  RegisteredWorkspaceScope,
  SwarmMember,
  SwarmRun,
} from '../../src/renderer/api/types';

const WORKSPACE_ID = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
const LOCATION_ID = parseLocationId('22222222-2222-4222-8222-222222222222');
const GOAL_ID = parseGoalId('33333333-3333-4333-8333-333333333333');
const NODE_ID = parseNodeId('44444444-4444-4444-8444-444444444444');
const RUN_ID = parseSwarmRunId('55555555-5555-4555-8555-555555555555');
const CHANNEL_ID = parseSwarmChannelId('66666666-6666-4666-8666-666666666666');
const COORD_ID = parseSwarmMemberId('77777777-7777-4777-8777-777777777701');
const WORKER_ID = parseSwarmMemberId('77777777-7777-4777-8777-777777777702');
const SNAP_1 = parseSnapshotId('88888888-8888-4888-8888-888888888801');
const LEASE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PARTICIPANT_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const SCOPE: ForgeWorkspaceScope = {
  workspace_id: WORKSPACE_ID,
  workspace_revision: parseWorkspaceRevision(1),
  locator: {
    location_id: LOCATION_ID,
    expected_revision: parseLocationRevision(1),
    relative_root: '/tmp/heterarchy-page-test',
  },
};

const REGISTERED_SCOPE: RegisteredWorkspaceScope = {
  workspaceId: WORKSPACE_ID,
  revision: parseScopeRevision(1),
  locationId: LOCATION_ID,
  locationRevision: parseLocationRevision(1),
  workspaceRevision: parseWorkspaceRevision(1),
  locator: `v1:${LOCATION_ID}:1:/tmp/heterarchy-page-test`,
  generation: 1,
  active: true,
  updatedAtMs: 1_000,
  replayed: false,
};

const RESPONSE_QUERY_SCOPE = {
  workspaceId: WORKSPACE_ID,
  locationId: LOCATION_ID,
  locationRevision: 1,
  workspaceRevision: 1,
  locator: REGISTERED_SCOPE.locator,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function makeRun(state: SwarmRun['state'] = 'ACTIVE'): SwarmRun {
  return {
    swarmRunId: RUN_ID,
    workspaceId: WORKSPACE_ID,
    title: 'Composer Swarm Run',
    mode: { kind: 'STANDALONE', hybridTarget: null },
    state,
    maxMembers: 2,
    maxSpawnDepth: 2,
    maxTotalTurns: 8,
    totalTurnsUsed: state === 'SETTLED' ? 2 : 0,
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
    updatedAtMs: 2_000,
    replayed: false,
  };
}

function makeWireMember(
  memberId: SwarmMember['memberId'],
  rosterName: string,
  roleKind: SwarmMember['roleKind'],
  memberState: SwarmMember['memberState'],
  turnsUsed: number,
  activeSnapshotId: SwarmMember['activeSnapshotId'] = null,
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
    worktreePath: '/tmp/heterarchy-page-test',
    memberState,
    identity: {
      profileId: parseProfileId('12121212-1212-4121-8121-121212121212'),
      participantId: PARTICIPANT_ID,
      principal: { kind: 'direct_token', id: PARTICIPANT_ID },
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

describe('runComposerSwarm Console BFF launcher & contract boundaries', () => {
  it('launches via single Console BFF POST with zero client preflight calls, awaits onRunCreated before onRun, and forwards authoritative terminalSummary without board polling', async () => {
    const events: string[] = [];
    const seenPaths: string[] = [];
    const launchedBodies: Record<string, unknown>[] = [];
    let inspectCalls = 0;

    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: (input, init) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const path = new URL(url).pathname;
        seenPaths.push(path);
        const body: unknown =
          typeof init?.body === 'string' && init.body.length > 0 ? JSON.parse(init.body) : null;

        if (path === `/diagnostics/console/workspaces/${WORKSPACE_ID}/swarms/launch`) {
          events.push('launchConsoleSwarmRun');
          if (isPlainRecord(body)) {
            launchedBodies.push(body);
          }
          return Promise.resolve(
            jsonResponse(
              {
                run: makeRun('ACTIVE'),
                mainChannel: {
                  channelId: CHANNEL_ID,
                  swarmRunId: RUN_ID,
                  workspaceId: WORKSPACE_ID,
                  name: 'main',
                  purpose: null,
                  createdByMemberId: null,
                  createdAtMs: 1_000,
                },
                members: [
                  makeWireMember(COORD_ID, 'coordinator', 'COORDINATOR', 'WORKING', 0, SNAP_1),
                  makeWireMember(WORKER_ID, 'worker-1', 'WORKER', 'WAITING', 0, null),
                ],
                driverStatus: 'RUNNING',
                replayed: false,
                registeredScope: RESPONSE_QUERY_SCOPE,
              },
              201,
            ),
          );
        }
        if (path === `/orchestrations/workspaces/${WORKSPACE_ID}/swarms/${RUN_ID}`) {
          inspectCalls += 1;
          return Promise.resolve(
            jsonResponse({
              run: makeRun('SETTLED'),
              channels: [],
              members: [
                makeWireMember(COORD_ID, 'coordinator', 'COORDINATOR', 'WAITING', 1, null, SNAP_1),
                makeWireMember(WORKER_ID, 'worker-1', 'WORKER', 'WAITING', 1, null, null),
              ],
              subscriptions: [],
              pendingDoorbells: [],
              verificationPanel: null,
              verdicts: [],
              driverStatus: 'IDLE',
              terminalDisposition: 'DELIVERED',
              terminalSummary: 'Authoritative backend synthesis summary.',
            }),
          );
        }
        return Promise.resolve(new Response(`unexpected ${path}`, { status: 404 }));
      },
    });

    const runReadbacks: { readonly run: SwarmRun; readonly members: readonly ComposerSwarmMember[] }[] = [];
    const dispositions: { readonly disposition: string; readonly summaryText: string }[] = [];
    const observer: ComposerSwarmObserver = {
      onCreateRequested: () => {
        events.push('onCreateRequested');
      },
      onRunCreated: async () => {
        await Promise.resolve();
        events.push('onRunCreated');
      },
      onRun: (run, members) => {
        events.push(`onRun:${run.state}`);
        runReadbacks.push({ run, members });
      },
      onSnapshot: (member, snapshotId) => {
        events.push(`onSnapshot:${member.rosterName}:${snapshotId}`);
      },
      onOutcome: (member, status) => {
        events.push(`onOutcome:${member.rosterName}:${status}`);
      },
      onDisposition: (disposition, summaryText) => {
        events.push(`onDisposition:${disposition}`);
        dispositions.push({ disposition, summaryText });
      },
    };

    await runComposerSwarm({
      client,
      scope: SCOPE,
      registeredScope: REGISTERED_SCOPE,
      mode: { kind: 'STANDALONE', hybridTarget: null },
      count: 2,
      provider: 'codex',
      modelId: 'gpt-6.2-astra',
      effect: 'high',
      approvalMode: 'approve_for_me',
      workspaceHostPath: '/tmp/heterarchy-page-test',
      prompt: 'Inspect architecture and report findings',
      pollIntervalMs: 5,
      signal: new AbortController().signal,
      observer,
    });

    expect(inspectCalls).toBe(1);
    expect(seenPaths).toEqual([
      `/diagnostics/console/workspaces/${WORKSPACE_ID}/swarms/launch`,
      `/orchestrations/workspaces/${WORKSPACE_ID}/swarms/${RUN_ID}`,
    ]);
    expect(launchedBodies).toHaveLength(1);
    expect(launchedBodies[0]).toMatchObject({
      prompt: 'Inspect architecture and report findings',
      count: 2,
      provider: 'codex',
      modelId: 'gpt-6.2-astra',
      effect: 'high',
      approvalMode: 'approve_for_me',
      workspaceHostPath: '/tmp/heterarchy-page-test',
      stagedDagWaves: false,
      autonomousCoordinator: false,
      registeredScope: {
        workspaceId: WORKSPACE_ID,
        revision: 1,
        locationId: LOCATION_ID,
        locationRevision: 1,
        workspaceRevision: 1,
        locator: REGISTERED_SCOPE.locator,
        active: true,
      },
    });
    expect(launchedBodies[0]?.['title']).toBeUndefined();
    expect(events.indexOf('onRunCreated')).toBeLessThan(events.indexOf('onRun:ACTIVE'));
    expect(events).toContain(`onSnapshot:coordinator:${SNAP_1}`);
    expect(dispositions).toEqual([
      { disposition: 'DELIVERED', summaryText: 'Authoritative backend synthesis summary.' },
    ]);
    expect(runReadbacks.at(-1)?.run.state).toBe('SETTLED');
  });

  it('rejects invalid client inputs before BFF call and maps typed Gateway preflight error codes cleanly', async () => {
    const launchErrorQueue: readonly { readonly status: number; readonly code: string; readonly message: string }[] = [
      { status: 409, code: 'SCOPE_STALE', message: 'scope mismatch' },
      { status: 409, code: 'LEASE_CONFLICT', message: 'Active foreign writer lease conflicts with write run' },
      { status: 409, code: 'CLI_PROVIDER_NOT_READY', message: "CLI provider 'codex' is not executable or logged out" },
    ];
    let callIndex = 0;

    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: () => {
        const next = launchErrorQueue[callIndex];
        callIndex += 1;
        return Promise.resolve(
          jsonResponse(
            { code: next?.code ?? 'ERR', message: next?.message ?? 'err', retryable: false },
            next?.status ?? 500,
          ),
        );
      },
    });
    const noopObserver: ComposerSwarmObserver = {
      onCreateRequested: () => undefined,
      onRun: () => undefined,
      onSnapshot: () => undefined,
      onOutcome: () => undefined,
    };

    // Invalid count and malformed explicit authority fail locally before any HTTP call.
    await expect(
      runComposerSwarm({
        client,
        scope: SCOPE,
        count: 0,
        provider: 'codex',
        modelId: 'gpt-6.2-astra',
        effect: 'high',
        prompt: 'Bad count',
        signal: new AbortController().signal,
        observer: noopObserver,
      }),
    ).rejects.toThrow();

    await expect(
      runComposerSwarm({
        client,
        scope: SCOPE,
        authority: { writerLeaseId: 'not-a-uuid', expectedLeaseRevision: '1', participantId: PARTICIPANT_ID },
        count: 2,
        provider: 'codex',
        modelId: 'gpt-6.2-astra',
        effect: 'high',
        prompt: 'Bad lease UUID',
        signal: new AbortController().signal,
        observer: noopObserver,
      }),
    ).rejects.toThrow();
    expect(callIndex).toBe(0);

    // Gateway typed errors map cleanly while preserving GatewayHttpError code.
    await expect(
      runComposerSwarm({
        client,
        scope: SCOPE,
        authority: { writerLeaseId: LEASE_ID, expectedLeaseRevision: '1', participantId: PARTICIPANT_ID },
        count: 2,
        provider: 'codex',
        modelId: 'gpt-6.2-astra',
        effect: 'high',
        prompt: 'Stale scope',
        signal: new AbortController().signal,
        observer: noopObserver,
      }),
    ).rejects.toMatchObject({ code: 'SCOPE_STALE' });

    await expect(
      runComposerSwarm({
        client,
        scope: SCOPE,
        count: 2,
        provider: 'codex',
        modelId: 'gpt-6.2-astra',
        effect: 'high',
        prompt: 'Lease conflict',
        signal: new AbortController().signal,
        observer: noopObserver,
      }),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof GatewayHttpError &&
        err.code === 'LEASE_CONFLICT' &&
        err.message.includes('foreign writer lease'),
    );

    await expect(
      runComposerSwarm({
        client,
        scope: SCOPE,
        count: 2,
        provider: 'codex',
        modelId: 'gpt-6.2-astra',
        effect: 'high',
        prompt: 'CLI not ready',
        signal: new AbortController().signal,
        observer: noopObserver,
      }),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof GatewayHttpError &&
        err.code === 'CLI_PROVIDER_NOT_READY' &&
        err.message.includes('codex'),
    );
  });

  it('forwards raw prompt, dagTarget, explicit authority, and untouched agentSlots directly to Console BFF without client catalog fallback', async () => {
    const launchedBodies: Record<string, unknown>[] = [];
    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: (input, init) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const path = new URL(url).pathname;
        const body: unknown =
          typeof init?.body === 'string' && init.body.length > 0 ? JSON.parse(init.body) : null;
        if (path === `/diagnostics/console/workspaces/${WORKSPACE_ID}/swarms/launch`) {
          if (isPlainRecord(body)) {
            launchedBodies.push(body);
          }
          return Promise.resolve(
            jsonResponse(
              {
                run: makeRun('SETTLED'),
                mainChannel: {
                  channelId: CHANNEL_ID,
                  swarmRunId: RUN_ID,
                  workspaceId: WORKSPACE_ID,
                  name: 'main',
                  purpose: null,
                  createdByMemberId: null,
                  createdAtMs: 1_000,
                },
                members: [makeWireMember(COORD_ID, 'coordinator', 'COORDINATOR', 'WAITING', 1)],
                driverStatus: 'IDLE',
                replayed: false,
                registeredScope: RESPONSE_QUERY_SCOPE,
              },
              201,
            ),
          );
        }
        return Promise.resolve(new Response(`unexpected ${path}`, { status: 404 }));
      },
    });

    const rawJsonEnvelope = JSON.stringify({
      planTitle: 'Unwrapped On Server',
      planPrompt: 'Use claude-opus-5-5 to implement module A cleanly.',
    });

    await runComposerSwarm({
      client,
      scope: SCOPE,
      registeredScope: REGISTERED_SCOPE,
      authority: {
        writerLeaseId: LEASE_ID,
        expectedLeaseRevision: '3',
        participantId: PARTICIPANT_ID,
      },
      dagTarget: {
        goalId: GOAL_ID,
        nodeId: NODE_ID,
        declaredWriteManifestBlake3Hex: 'c'.repeat(64),
      },
      count: 2,
      provider: 'codex',
      modelId: 'gpt-6.2-astra',
      effect: 'high',
      excludedModelIds: ['claude-opus-5-5'],
      agentSlots: [
        {
          slotIndex: 0,
          rosterName: 'coordinator',
          role: 'COORDINATOR',
          provider: 'codex',
          modelId: 'gpt-6.2-astra',
          effect: 'high',
          objective: 'Lead',
        },
        {
          slotIndex: 1,
          rosterName: 'worker-1',
          role: 'WORKER',
          provider: 'claude',
          modelId: 'claude-opus-5-5',
          effect: 'high',
          objective: 'Implement',
          writeFiles: ['src/moduleA.ts'],
        },
      ],
      prompt: rawJsonEnvelope,
      signal: new AbortController().signal,
      observer: {
        onCreateRequested: () => undefined,
        onRun: () => undefined,
        onSnapshot: () => undefined,
        onOutcome: () => undefined,
      },
    });

    expect(launchedBodies).toHaveLength(1);
    expect(launchedBodies[0]).toMatchObject({
      prompt: rawJsonEnvelope,
      authority: {
        writerLeaseId: LEASE_ID,
        expectedLeaseRevision: 3,
        participantId: PARTICIPANT_ID,
      },
      dagTarget: {
        goalId: GOAL_ID,
        nodeId: NODE_ID,
        declaredWriteManifestBlake3Hex: 'c'.repeat(64),
      },
      excludedModelIds: ['claude-opus-5-5'],
      agentSlots: [
        {
          role: 'COORDINATOR',
          rosterName: 'coordinator',
          provider: 'codex',
          modelId: 'gpt-6.2-astra',
          effect: 'high',
          objective: 'Lead',
          allowSubagents: false,
          writeFiles: null,
        },
        {
          role: 'WORKER',
          rosterName: 'worker-1',
          provider: 'claude',
          modelId: 'claude-opus-5-5',
          effect: 'high',
          objective: 'Implement',
          allowSubagents: false,
          writeFiles: ['src/moduleA.ts'],
        },
      ],
    });
    expect(launchedBodies[0]?.['title']).toBeUndefined();
    expect(launchedBodies[0]?.['mode']).toBeUndefined();
  });

  it('resolves DAG hybrid targets fail-closed without fabricating manifest digests or swallowing errors into STANDALONE', async () => {
    expect(isComposerModelExcluded('claude-sonnet-4-6', ['claude-sonnet'])).toBe(true);
    expect(isComposerModelExcluded('gpt-6.2-astra', ['claude-sonnet'])).toBe(false);
    expect(mapApprovalModeToWire('full_access')).toBe('full-access');
    expect(mapApprovalModeToWire('approve_for_me')).toBe('workspace-write');
    expect(mapApprovalModeToWire('ask_for_approval')).toBe('read-only');
    expect(resolveSwarmExecutionPermissions('full_access')).toEqual({
      allowWorkspaceWrite: true,
      allowLocalShell: true,
      allowNetwork: true,
    });
    expect(resolveSwarmExecutionPermissions('ask_for_approval')).toEqual({
      allowWorkspaceWrite: false,
      allowLocalShell: false,
      allowNetwork: false,
    });

    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: () =>
        Promise.resolve(
          jsonResponse({
            forge_api: 1,
            request_id: 'dag-1',
            ok: true,
            result: {
              found: true,
              goal_id: GOAL_ID,
              revision_id: 'rev-3',
              base_goal_revision: 1,
              dag_revision: 3,
              parent_revision: 2,
              created_at_ms: 1_000,
              head_revision: 3,
              head_updated_at_ms: 2_000,
              node_count: 1,
              nodes: [
                {
                  node_id: NODE_ID,
                  ordinal: 1,
                  title: 'Node 1',
                  objective: 'Build',
                  acceptance: [],
                  lifecycle: 'active',
                  lifecycle_reason: null,
                  status: 'active',
                  waiting_on: [],
                  revision: 1,
                  evidence_count: 0,
                  created_at_ms: 1_000,
                  updated_at_ms: 1_000,
                },
              ],
              edges: [],
              lineage: [],
            },
          }),
        ),
    });

    const hybridMode = await resolveComposerDagTarget(client, SCOPE, {
      goalId: GOAL_ID,
      nodeId: NODE_ID,
      declaredWriteManifestBlake3Hex: 'c'.repeat(64),
    });
    expect(hybridMode).toEqual({
      kind: 'DAG_NODE_HYBRID',
      hybridTarget: {
        goalId: GOAL_ID,
        nodeId: NODE_ID,
        dagRevision: 3,
        declaredWriteManifestBlake3Hex: 'c'.repeat(64),
      },
    });

    // Missing or all-zero manifest digest MUST reject fail-closed (never fabricate 'b'.repeat(64)).
    await expect(
      resolveComposerDagTarget(client, SCOPE, {
        goalId: GOAL_ID,
        nodeId: NODE_ID,
        declaredWriteManifestBlake3Hex: '',
      }),
    ).rejects.toThrow();
    await expect(
      resolveComposerDagTarget(client, SCOPE, {
        goalId: GOAL_ID,
        nodeId: NODE_ID,
        declaredWriteManifestBlake3Hex: '0'.repeat(64),
      }),
    ).rejects.toThrow();

    // Failing Forge read MUST NOT silently fall back to STANDALONE.
    const failingClient = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: () => Promise.resolve(jsonResponse({ code: 'UPSTREAM', message: 'boom' }, 502)),
    });
    await expect(
      resolveComposerDagTarget(failingClient, SCOPE, {
        goalId: GOAL_ID,
        nodeId: NODE_ID,
        declaredWriteManifestBlake3Hex: 'c'.repeat(64),
      }),
    ).rejects.toThrow();

    const standaloneMode = await resolveComposerDagTarget(client, SCOPE, null);
    expect(standaloneMode).toEqual({ kind: 'STANDALONE', hybridTarget: null });
  });
});
