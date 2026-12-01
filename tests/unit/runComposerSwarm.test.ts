import { describe, expect, it, vi } from 'vitest';
import { isPlainRecord, parseJsonText } from '../../src/shared/decode';
import {
  parseActivityId,
  parseAssignmentId,
  parseGoalId,
  parseLocationId,
  parseLocationRevision,
  parseNodeId,
  parseProfileId,
  parseProfileRevision,
  parseRequestId,
  parseScopeRevision,
  parseSwarmBoardSeq,
  parseSwarmChannelId,
  parseSwarmMemberId,
  parseSwarmMessageId,
  parseSwarmRunId,
  parseWorkspaceId,
  parseWorkspaceRevision,
  type SwarmMemberId,
} from '../../src/shared/ids';
import {
  isComposerModelExcluded,
  MAX_BOARD_CHUNK_BYTES,
  MAX_BOARD_TOTAL_BYTES,
  resolveComposerDagTarget,
  resolveSwarmExecutionPermissions,
  runComposerSwarm,
  splitBoardBodyIntoChunks,
} from '../../src/renderer/api/runComposerSwarm';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { executionModelExclusions } from '../../src/renderer/config/executionModelMode';
import type {
  ComposerSwarmMember,
  ComposerSwarmObserver,
} from '../../src/renderer/api/runComposerSwarm';
import type {
  ExecutionSnapshotFilterParams,
  ForgeWorkspaceScope,
  RegisteredWorkspaceScope,
  SwarmRun,
} from '../../src/renderer/api/types';

const WORKSPACE_ID = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
const RUN_ID = parseSwarmRunId('22222222-2222-4222-8222-222222222222');
const GOAL_ID = parseGoalId(RUN_ID);
const NODE_ID = parseNodeId(RUN_ID);
const PROFILE_ID = parseProfileId('55555555-5555-4555-8555-555555555555');
const ACTIVITY_ID = parseActivityId('88888888-8888-4888-8888-888888888888');
const LOCATION_ID = parseLocationId('99999999-9999-4999-8999-999999999999');
const CHANNEL_ID = parseSwarmChannelId('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
const REQUEST_ID = parseRequestId('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
const SESSION_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const PARTICIPANT_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const WRITER_LEASE_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const OPAQUE_REGISTERED_LOCATOR = 'hf1:workspace:fixture-scope:v1';

interface CapturedRequest {
  readonly url: string;
  readonly method: string;
  readonly body: string | null;
}

interface MemberFixture {
  readonly memberId: SwarmMemberId;
  readonly rosterName: string;
  readonly roleKind: string;
  readonly profileId: string;
  readonly participantId: string;
  readonly principalKind: string;
  readonly principalId: string;
}

interface DispatchFixture {
  readonly snapshotId: string;
  readonly request: Readonly<Record<string, unknown>>;
}

interface Deferred {
  readonly promise: Promise<void>;
  readonly resolve: () => void;
}

type ComposerEvent =
  | {
      readonly kind: 'snapshot';
      readonly memberId: SwarmMemberId;
      readonly snapshotId: string;
      readonly filter: Omit<ExecutionSnapshotFilterParams, 'fromOffset'>;
    }
  | {
      readonly kind: 'outcome';
      readonly memberId: SwarmMemberId;
      readonly status: 'DONE' | 'FAILED' | 'UNKNOWN';
      readonly detail: string;
    };

const scope: ForgeWorkspaceScope = {
  workspace_id: WORKSPACE_ID,
  workspace_revision: parseWorkspaceRevision(4),
  locator: {
    location_id: LOCATION_ID,
    expected_revision: parseLocationRevision(2),
    relative_root: 'repo',
  },
};

const registeredScope: RegisteredWorkspaceScope = {
  workspaceId: WORKSPACE_ID,
  locationId: LOCATION_ID,
  locationRevision: parseLocationRevision(2),
  workspaceRevision: parseWorkspaceRevision(4),
  locator: OPAQUE_REGISTERED_LOCATOR,
  active: true,
  revision: parseScopeRevision(3),
  generation: 8,
  updatedAtMs: 1700000000000,
  replayed: false,
};

function deferred(): Deferred {
  let resolvePromise: (() => void) | undefined;
  const promise = new Promise<void>((resolve) => {
    resolvePromise = resolve;
  });
  return {
    promise,
    resolve: () => resolvePromise?.(),
  };
}

function requestRecord(body: string | null): Record<string, unknown> {
  const value = parseJsonText(body ?? '', 'test.request.body');
  if (!isPlainRecord(value)) {
    throw new Error('Expected a JSON request object');
  }
  return value;
}

function requiredString(record: Readonly<Record<string, unknown>>, key: string): string {
  const value = record[key];
  if (typeof value !== 'string') {
    throw new Error(`Expected ${key} to be a string`);
  }
  return value;
}

function requiredRecord(
  record: Readonly<Record<string, unknown>>,
  key: string,
): Record<string, unknown> {
  const value = record[key];
  if (!isPlainRecord(value)) {
    throw new Error(`Expected ${key} to be an object`);
  }
  return value;
}

function jsonResponse(value: unknown): Response {
  return new Response(JSON.stringify(value), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

function runWire(): unknown {
  return {
    swarmRunId: RUN_ID,
    workspaceId: WORKSPACE_ID,
    title: 'Composer contract run',
    mode: { kind: 'STANDALONE', hybridTarget: null },
    state: 'ACTIVE',
    maxMembers: 3,
    maxSpawnDepth: 0,
    maxTotalTurns: 3,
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
    revision: 1,
    createdAtMs: 1700000000000,
    updatedAtMs: 1700000000000,
    replayed: false,
  };
}

function channelWire(): unknown {
  return {
    channelId: CHANNEL_ID,
    swarmRunId: RUN_ID,
    workspaceId: WORKSPACE_ID,
    name: 'main',
    purpose: null,
    createdByMemberId: null,
    createdAtMs: 1700000000000,
  };
}

function memberFixtureFromRequest(body: Readonly<Record<string, unknown>>): MemberFixture {
  const identity = requiredRecord(body, 'identity');
  const principal = requiredRecord(identity, 'principal');
  return {
    memberId: parseSwarmMemberId(requiredString(body, 'memberId')),
    rosterName: requiredString(body, 'rosterName'),
    roleKind: requiredString(body, 'roleKind'),
    profileId: requiredString(identity, 'profileId'),
    participantId: requiredString(identity, 'participantId'),
    principalKind: requiredString(principal, 'kind'),
    principalId: requiredString(principal, 'id'),
  };
}

function memberStateForResponse(
  roleKind: string,
): 'COORDINATOR' | 'WORKER' | 'VERIFIER' {
  switch (roleKind) {
    case 'coordinator':
      return 'COORDINATOR';
    case 'worker':
      return 'WORKER';
    case 'verifier':
      return 'VERIFIER';
    default:
      throw new Error(`Unexpected roster role ${roleKind}`);
  }
}

function memberWire(
  member: MemberFixture,
  memberState: 'WAITING' | 'WORKING',
  activeSnapshotId: string | null,
  attemptEpoch: number,
): unknown {
  return {
    memberId: member.memberId,
    swarmRunId: RUN_ID,
    workspaceId: WORKSPACE_ID,
    rosterName: member.rosterName,
    roleKind: memberStateForResponse(member.roleKind),
    parentMemberId: null,
    spawnDepth: 0,
    workspaceMode: 'INHERIT',
    worktreePath: null,
    memberState,
    identity: {
      profileId: member.profileId,
      participantId: member.participantId,
      principal: { kind: member.principalKind, id: member.principalId },
    },
    committedSeenSeq: 0,
    inflightTargetSeq: 1,
    activeSnapshotId,
    attemptEpoch,
    turnsUsed: 0,
    pingPongPeerId: null,
    pingPongStreak: 0,
    lastOutputCommitOid: null,
    lastOutputTreeBlake3Hex: null,
    createdAtMs: 1700000000000,
    updatedAtMs: 1700000000000,
  };
}

function profileWire(): unknown {
  return {
    profile: {
      profileId: PROFILE_ID,
      requestId: REQUEST_ID,
      stableName: 'composer-codex-profile',
      displayName: 'gpt-5.4 · xhigh',
      providerFamily: 'unbound',
      preferredModel: 'gpt-5.4',
      preferredReasoning: 'xhigh',
      baseCapabilities: [],
      lifecycleState: 'active',
      creationOrigin: 'user_manual',
      createdAtMs: 1700000000000,
      updatedAtMs: 1700000000000,
      lastUsedAtMs: null,
      revision: parseProfileRevision(1),
      executionPreference: {
        cliEngine: 'codex',
        preferredModel: 'gpt-5.4',
        preferredReasoning: 'xhigh',
        capabilities: [],
        rolePromptDigestHex: null,
      },
    },
    created: true,
  };
}

function writerLeaseEnvelope(observedAtMs: number): unknown {
  return {
    forge_api: 1,
    request_id: REQUEST_ID,
    ok: true,
    result: {
      found: true,
      scope,
      writer_lease_id: WRITER_LEASE_ID,
      workspace_id: WORKSPACE_ID,
      activity_id: ACTIVITY_ID,
      owner_activity_id: ACTIVITY_ID,
      agent_id: PROFILE_ID,
      session_id: SESSION_ID,
      owner_session_id: SESSION_ID,
      revision: 7,
      state: 'active',
      observed_at_ms: observedAtMs,
      status: 'active',
      blocking_reason: null,
      recovery_action: 'none',
      acquired_at_ms: observedAtMs - 1000,
      updated_at_ms: observedAtMs,
      lease_until_ms: observedAtMs + 60000,
      scopes: [{ kind: 'directory_subtree', path_base64: 'cmVwbw==' }],
      total_scope_count: 1,
      scope_offset: 0,
      next_scope_offset: null,
      scope_page_limit: 64,
    },
  };
}

function cliSettingsWire(observedAtMs: number): unknown {
  return {
    tools: [
      {
        tool: 'codex',
        display_name: 'Codex CLI',
        configured_path: null,
        effective_path: '/usr/bin/codex',
        source: 'path',
        detected_candidates: ['/usr/bin/codex'],
        executable_valid: true,
        version: '1.0.0',
        login_state: 'logged_in',
        login_detail: 'authenticated',
        json_stream_mode: 'jsonl',
        notes: [],
      },
    ],
    detected_at_ms: observedAtMs,
  };
}

function inspectionWire(
  members: readonly MemberFixture[],
  dispatchByMember: ReadonlyMap<string, DispatchFixture>,
): unknown {
  return {
    run: runWire(),
    channels: [channelWire()],
    members: members.map((member) => {
      const dispatch = dispatchByMember.get(member.memberId);
      if (dispatch === undefined) {
        throw new Error(`Missing dispatch for ${member.memberId}`);
      }
      return memberWire(member, 'WORKING', dispatch.snapshotId, 2);
    }),
    subscriptions: [],
    pendingDoorbells: [],
    verificationPanel: null,
    verdicts: [],
  };
}

function dispatchReceiptWire(member: MemberFixture, snapshotId: string): unknown {
  const committedSnapshot = {
    snapshotId,
    workspaceId: WORKSPACE_ID,
    goalId: GOAL_ID,
    dagRevision: 1,
    nodeId: NODE_ID,
    assignmentId: parseAssignmentId(member.memberId),
    attempt: 2,
    activityId: ACTIVITY_ID,
    profileId: PROFILE_ID,
    profileRevision: parseProfileRevision(1),
    resolvedEngine: 'codex',
    resolvedModel: 'gpt-5.4',
    resolvedReasoning: 'xhigh',
    rolePromptDigestHex: null,
    worktreePath: '/tmp/composer-run',
    leaseId: WRITER_LEASE_ID,
    leaseRevision: 7,
    leaseExpiresAtMs: Date.now() + 60000,
    mcpGrant: null,
    permissions: {
      allowWorkspaceWrite: true,
      allowLocalShell: false,
      allowNetwork: false,
    },
    timeouts: {
      startupTimeoutMs: 30000,
      executionTimeoutMs: 300000,
      terminationGraceMs: 5000,
    },
    committedAtMs: Date.now(),
  };
  return {
    wakeupBatch: {
      swarmRunId: RUN_ID,
      member: memberWire(member, 'WORKING', snapshotId, 2),
      snapshotId,
      committedSeenSeq: parseSwarmBoardSeq(0),
      inflightTargetSeq: parseSwarmBoardSeq(1),
      messages: [],
      totalBodyBytes: 0,
    },
    committedSnapshot,
    supervision: {
      status: 'EXITED',
      ledger: {
        snapshotId,
        workspaceId: WORKSPACE_ID,
        goalId: GOAL_ID,
        dagRevision: committedSnapshot.dagRevision,
        nodeId: NODE_ID,
        assignmentId: committedSnapshot.assignmentId,
        attempt: committedSnapshot.attempt,
        state: {
          status: 'EXITED',
          ownership: null,
          exitCode: 0,
          unknownReason: null,
          observedAtMs: Date.now(),
        },
        revision: 1,
        updatedAtMs: Date.now(),
      },
      exitCode: 0,
      termination: null,
      unknownReason: null,
    },
    disposition: {
      kind: 'COMPLETED',
      member: memberWire(member, 'WAITING', null, 2),
      exitCode: 0,
      timedOut: false,
    },
    usedParentSpawnerSlot: false,
  };
}

describe('runComposerSwarm Gateway workflow', () => {
  it('creates the selected profile and roster, posts one board request, and reports inspected attempts before terminal receipts', async () => {
    const now = Date.now();
    vi.useFakeTimers({ now });
    const controller = new AbortController();
    const calls: CapturedRequest[] = [];
    const members: MemberFixture[] = [];
    const dispatchByMember = new Map<string, DispatchFixture>();
    const dispatchGates = new Map<string, Deferred>();
    const dispatchesCaptured = deferred();
    const runReadbacks: Array<{ readonly run: SwarmRun; readonly members: readonly ComposerSwarmMember[] }> = [];
    const events: ComposerEvent[] = [];
    let dispatchCallCount = 0;

    const fakeFetch: typeof fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method ?? 'GET';
      const body = typeof init?.body === 'string' ? init.body : null;
      calls.push({ url, method, body });

      if (url.endsWith('/forges/writer-leases/get')) {
        return Promise.resolve(jsonResponse(writerLeaseEnvelope(now)));
      }
      if (url.endsWith('/diagnostics/console/cli')) {
        return Promise.resolve(jsonResponse(cliSettingsWire(now)));
      }
      if (url.endsWith('/orchestrations/profiles?limit=64')) {
        return Promise.resolve(jsonResponse([]));
      }
      if (url.endsWith('/orchestrations/profiles') && method === 'POST') {
        return Promise.resolve(jsonResponse(profileWire()));
      }
      if (url.endsWith('/swarms/forge-create')) {
        return Promise.resolve(
          jsonResponse({
            run: runWire(),
            mainChannel: channelWire(),
            principal: { kind: 'trusted_stdio', id: '' },
          }),
        );
      }
      if (url.endsWith(`/swarms/${RUN_ID}/members`) && method === 'POST') {
        const fixture = memberFixtureFromRequest(requestRecord(body));
        members.push(fixture);
        dispatchGates.set(fixture.memberId, deferred());
        return Promise.resolve(jsonResponse(memberWire(fixture, 'WAITING', null, 0)));
      }
      if (url.endsWith(`/swarms/${RUN_ID}/messages`) && method === 'POST') {
        const request = requestRecord(body);
        const messageId = parseSwarmMessageId(requiredString(request, 'messageId'));
        const channelId = parseSwarmChannelId(requiredString(request, 'channelId'));
        return Promise.resolve(
          jsonResponse({
            message: {
              messageId,
              workspaceId: WORKSPACE_ID,
              sequence: parseSwarmBoardSeq(1),
              swarmRunId: RUN_ID,
              channelId,
              channelName: 'main',
              authorMemberId: null,
              authorRosterName: 'operator',
              authorEpoch: null,
              body: requiredString(request, 'body'),
              submittedAtMs: now,
            },
            wokenMemberIds: members.map((member) => member.memberId),
            coalescedDoorbellMemberIds: [],
            replayed: false,
          }),
        );
      }
      if (url.endsWith('/forge-dispatch')) {
        const request = requestRecord(body);
        const path = new URL(url).pathname.split('/');
        const memberSegmentIndex = path.lastIndexOf('members');
        const memberId = path[memberSegmentIndex + 1];
        if (memberId === undefined) {
          throw new Error('Forge dispatch path must include a member ID');
        }
        const fixture = members.find((member) => member.memberId === memberId);
        const gate = dispatchGates.get(memberId);
        if (fixture === undefined || gate === undefined) {
          throw new Error(`Missing roster member fixture for ${memberId}`);
        }
        const dispatch: DispatchFixture = {
          snapshotId: requiredString(request, 'snapshotId'),
          request,
        };
        dispatchByMember.set(memberId, dispatch);
        dispatchCallCount += 1;
        if (dispatchCallCount === 3) {
          dispatchesCaptured.resolve();
        }
        return gate.promise.then(() => jsonResponse(dispatchReceiptWire(fixture, dispatch.snapshotId)));
      }
      if (url.endsWith(`/swarms/${RUN_ID}`) && method === 'GET') {
        return Promise.resolve(jsonResponse(inspectionWire(members, dispatchByMember)));
      }
      return Promise.resolve(new Response('not found', { status: 404 }));
    };

    const client = new GatewayClient({
      baseUrl: 'https://gateway.example.com',
      fetchImpl: fakeFetch,
      getAuth: () => ({ forgeToken: 'forge-token', orchestrationToken: 'orch-token' }),
    });
    const observer: ComposerSwarmObserver = {
      onCreateRequested: () => undefined,
      onRun: (run, runMembers) => {
        runReadbacks.push({ run, members: runMembers });
      },
      onSnapshot: (member, snapshotId, filter) => {
        events.push({ kind: 'snapshot', memberId: member.memberId, snapshotId, filter });
        dispatchGates.get(member.memberId)?.resolve();
      },
      onOutcome: (member, status, detail) => {
        events.push({ kind: 'outcome', memberId: member.memberId, status, detail: detail ?? '' });
      },
    };

    const composerPromise = runComposerSwarm({
      client,
      scope,
      registeredScope,
      authority: {
        writerLeaseId: WRITER_LEASE_ID,
        expectedLeaseRevision: '7',
        participantId: PARTICIPANT_ID,
      },
      mode: { kind: 'STANDALONE', hybridTarget: null },
      count: 3,
      provider: 'codex',
      modelId: 'gpt-5.4',
      effect: 'xhigh',
      prompt: 'Compare the evidence and return a concise finding.',
      observer,
      signal: controller.signal,
    });

    try {
      await dispatchesCaptured.promise;
      await vi.advanceTimersByTimeAsync(700);
      await composerPromise;
    } finally {
      controller.abort();
      vi.useRealTimers();
    }

    const profileCall = calls.find(
      (call) => call.url.endsWith('/orchestrations/profiles') && call.method === 'POST',
    );
    expect(profileCall).toBeDefined();
    expect(parseJsonText(profileCall?.body ?? '', 'test.profile.body')).toMatchObject({
      preferredModel: 'gpt-5.4',
      preferredReasoning: 'xhigh',
      executionPreference: {
        cliEngine: 'codex',
        preferredModel: 'gpt-5.4',
        preferredReasoning: 'xhigh',
      },
    });

    const createRunCall = calls.find((call) => call.url.endsWith('/swarms/forge-create'));
    expect(createRunCall).toBeDefined();
    expect(parseJsonText(createRunCall?.body ?? '', 'test.forgeCreate.body')).toMatchObject({
      maxMembers: 3,
      maxTotalTurns: 3,
      forgeSessionId: SESSION_ID,
      scope: {
        workspaceId: WORKSPACE_ID,
        locationId: LOCATION_ID,
        locationRevision: 2,
        workspaceRevision: 4,
        locator: OPAQUE_REGISTERED_LOCATOR,
      },
    });

    const memberCalls = calls.filter(
      (call) => call.url.endsWith(`/swarms/${RUN_ID}/members`) && call.method === 'POST',
    );
    expect(memberCalls).toHaveLength(3);
    const memberBodies = memberCalls.map((call) => requestRecord(call.body));
    expect(memberBodies.map((request) => requiredString(request, 'roleKind'))).toEqual([
      'coordinator',
      'worker',
      'verifier',
    ]);
    expect(new Set(memberBodies.map((request) => requiredString(request, 'memberId'))).size).toBe(3);
    expect(runReadbacks.map((entry) => entry.members.length)).toEqual([0, 1, 2, 3]);
    expect(runReadbacks.every((entry) => entry.run.swarmRunId === RUN_ID)).toBe(true);

    const messageCall = calls.find(
      (call) => call.url.endsWith(`/swarms/${RUN_ID}/messages`) && call.method === 'POST',
    );
    expect(messageCall).toBeDefined();
    const messageBody = requiredString(requestRecord(messageCall?.body ?? null), 'body');
    expect(messageBody).toContain('coordinator: Frame the goal');
    expect(messageBody).toContain('worker-1: Independently investigate the goal');
    expect(messageBody).toContain('verifier: Test the claims');
    expect(messageBody).toContain('Compare the evidence and return a concise finding.');

    expect(dispatchByMember.size).toBe(3);
    for (const dispatch of dispatchByMember.values()) {
      expect(dispatch.request).toMatchObject({
        writerLeaseId: WRITER_LEASE_ID,
        expectedLeaseRevision: 7,
        expectedForgeSessionId: SESSION_ID,
      });
      expect(dispatch.snapshotId).not.toBe('00000000-0000-0000-0000-000000000000');
    }

    const createRunIndex = calls.findIndex((call) => call.url.endsWith('/swarms/forge-create'));
    const lastMemberIndex = calls.reduce(
      (last, call, index) =>
        call.url.endsWith(`/swarms/${RUN_ID}/members`) && call.method === 'POST' ? index : last,
      -1,
    );
    const messageIndex = calls.findIndex(
      (call) => call.url.endsWith(`/swarms/${RUN_ID}/messages`) && call.method === 'POST',
    );
    const firstDispatchIndex = calls.findIndex((call) => call.url.endsWith('/forge-dispatch'));
    const inspectIndex = calls.findIndex(
      (call) => call.url.endsWith(`/swarms/${RUN_ID}`) && call.method === 'GET',
    );
    expect(createRunIndex).toBeGreaterThanOrEqual(0);
    expect(lastMemberIndex).toBeGreaterThan(createRunIndex);
    expect(messageIndex).toBeGreaterThan(lastMemberIndex);
    expect(firstDispatchIndex).toBeGreaterThan(messageIndex);
    expect(inspectIndex).toBeGreaterThan(firstDispatchIndex);

    const inspectedGoalId = parseGoalId(RUN_ID);
    const assignmentFor = new Map(
      memberBodies.map((request) => {
        const memberId = requiredString(request, 'memberId');
        return [memberId, parseAssignmentId(memberId)] as const;
      }),
    );
    for (const [memberId, dispatch] of dispatchByMember) {
      const inspectedIndex = events.findIndex(
        (event) =>
          event.kind === 'snapshot' &&
          event.memberId === memberId &&
          event.snapshotId === dispatch.snapshotId &&
          event.filter.goalId === inspectedGoalId,
      );
      expect(inspectedIndex).toBeGreaterThanOrEqual(0);
      const inspected = events[inspectedIndex];
      if (inspected?.kind !== 'snapshot') {
        throw new Error(`Missing inspected snapshot callback for ${memberId}`);
      }
      expect(inspected.filter.assignmentId).toBe(assignmentFor.get(memberId));
      expect(inspected.filter.attempt).toBe(2);
      const outcomeIndex = events.findIndex(
        (event) => event.kind === 'outcome' && event.memberId === memberId,
      );
      expect(outcomeIndex).toBeGreaterThan(inspectedIndex);
      const outcome = events[outcomeIndex];
      if (outcome?.kind !== 'outcome') {
        throw new Error(`Missing terminal outcome callback for ${memberId}`);
      }
      expect(outcome.status).toBe('DONE');
    }
  });

  it.each<{
    readonly label: string;
    readonly initialScope: RegisteredWorkspaceScope | null;
  }>([
    { label: 'missing', initialScope: null },
    {
      label: 'stale',
      initialScope: { ...registeredScope, workspaceRevision: parseWorkspaceRevision(3) },
    },
  ])('auto-resolves empty authority/DAG target with $label scope into a standalone Full access run', async ({ initialScope }) => {
    const now = Date.now();
    const controller = new AbortController();
    const calls: CapturedRequest[] = [];
    const members: MemberFixture[] = [];
    const outcomes: Array<{ readonly rosterName: string; readonly status: string }> = [];

    const fakeFetch: typeof fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method ?? 'GET';
      const body = typeof init?.body === 'string' ? init.body : null;
      calls.push({ url, method, body });

      if (url.endsWith('/orchestrations/workspaces/scopes') && method === 'POST') {
        return Promise.resolve(
          jsonResponse({
            workspaceId: WORKSPACE_ID,
            locationId: LOCATION_ID,
            locationRevision: 2,
            workspaceRevision: 4,
            locator: OPAQUE_REGISTERED_LOCATOR,
            active: true,
            revision: 3,
            generation: 8,
            updatedAtMs: now,
            replayed: false,
          }),
        );
      }
      if (url.endsWith('/forges/activities/list')) {
        return Promise.resolve(
          jsonResponse({
            forge_api: 1,
            request_id: REQUEST_ID,
            ok: true,
            result: {
              scope: {
                workspace_id: WORKSPACE_ID,
                workspace_revision: 4,
                locator: OPAQUE_REGISTERED_LOCATOR,
              },
              activities: [],
            },
          }),
        );
      }
      if (url.endsWith('/diagnostics/console/cli')) {
        return Promise.resolve(jsonResponse(cliSettingsWire(now)));
      }
      if (url.endsWith('/orchestrations/profiles?limit=64')) {
        return Promise.resolve(jsonResponse([]));
      }
      if (url.endsWith('/orchestrations/profiles') && method === 'POST') {
        return Promise.resolve(jsonResponse(profileWire()));
      }
      if (url.endsWith(`/orchestrations/workspaces/${WORKSPACE_ID}/swarms`) && method === 'POST') {
        return Promise.resolve(
          jsonResponse({
            run: runWire(),
            mainChannel: channelWire(),
          }),
        );
      }
      if (url.endsWith(`/swarms/${RUN_ID}/members`) && method === 'POST') {
        const fixture = memberFixtureFromRequest(requestRecord(body));
        members.push(fixture);
        return Promise.resolve(jsonResponse(memberWire(fixture, 'WAITING', null, 0)));
      }
      if (url.endsWith(`/swarms/${RUN_ID}/messages`) && method === 'POST') {
        const request = requestRecord(body);
        return Promise.resolve(
          jsonResponse({
            message: {
              messageId: parseSwarmMessageId(requiredString(request, 'messageId')),
              workspaceId: WORKSPACE_ID,
              sequence: parseSwarmBoardSeq(1),
              swarmRunId: RUN_ID,
              channelId: parseSwarmChannelId(requiredString(request, 'channelId')),
              channelName: 'main',
              authorMemberId: null,
              authorRosterName: 'operator',
              authorEpoch: null,
              body: requiredString(request, 'body'),
              submittedAtMs: now,
            },
            wokenMemberIds: members.map((member) => member.memberId),
            coalescedDoorbellMemberIds: [],
            replayed: false,
          }),
        );
      }
      if (url.endsWith('/turns/dispatch') && method === 'POST') {
        const request = requestRecord(body);
        const path = new URL(url).pathname.split('/');
        const memberSegmentIndex = path.lastIndexOf('members');
        const memberId = path[memberSegmentIndex + 1] ?? '';
        const fixture = members.find((member) => member.memberId === memberId);
        if (fixture === undefined) {
          throw new Error(`Missing member fixture for ${memberId}`);
        }
        const baseReceipt = dispatchReceiptWire(
          fixture,
          requiredString(request, 'snapshotId'),
        );
        if (!isPlainRecord(baseReceipt) || !isPlainRecord(baseReceipt.committedSnapshot)) {
          throw new Error('Expected baseReceipt to be a record with committedSnapshot');
        }
        return Promise.resolve(
          jsonResponse({
            ...baseReceipt,
            committedSnapshot: {
              ...baseReceipt.committedSnapshot,
              activityId: requiredString(request, 'activityId'),
            },
          }),
        );
      }
      return Promise.resolve(new Response('not found', { status: 404 }));
    };

    const client = new GatewayClient({
      baseUrl: 'https://gateway.example.com',
      fetchImpl: fakeFetch,
    });

    const resolvedMode = await resolveComposerDagTarget(
      client,
      scope,
      { goalId: '', nodeId: '', declaredWriteManifestBlake3Hex: '' },
      controller.signal,
    );
    expect(resolvedMode).toEqual({ kind: 'STANDALONE', hybridTarget: null });

    await runComposerSwarm({
      client,
      scope,
      registeredScope: initialScope,
      authority: { writerLeaseId: '', expectedLeaseRevision: '', participantId: '' },
      mode: resolvedMode,
      count: 2,
      provider: 'codex',
      modelId: 'gpt-5.4',
      effect: 'xhigh',
      approvalMode: 'full_access',
      prompt: 'Auto-plumbing standalone Swarm run',
      observer: {
        onCreateRequested: () => undefined,
        onRun: () => undefined,
        onSnapshot: () => undefined,
        onOutcome: (member, status) => {
          outcomes.push({ rosterName: member.rosterName, status });
        },
      },
      signal: controller.signal,
    });

    const registration = calls.find(
      (call) => call.url.endsWith('/orchestrations/workspaces/scopes') && call.method === 'POST',
    );
    if (registration === undefined) throw new Error('Expected workspace scope registration');
    expect(requestRecord(registration.body)).toMatchObject({
      expectedRevision: initialScope?.revision ?? 0,
      scope: {
        workspaceRevision: scope.workspace_revision,
        locator: initialScope?.locator ??
          `v1:${scope.locator.location_id}:${String(scope.locator.expected_revision)}:${scope.locator.relative_root}`,
      },
    });
    expect(calls.some((call) => call.url.endsWith('/forges/activities/list'))).toBe(true);
    expect(
      calls.some(
        (call) =>
          call.url.endsWith(`/orchestrations/workspaces/${WORKSPACE_ID}/swarms`) &&
          call.method === 'POST',
      ),
    ).toBe(true);

    const dispatchCalls = calls.filter((call) => call.url.endsWith('/turns/dispatch'));
    expect(dispatchCalls).toHaveLength(2);
    for (const dispatchCall of dispatchCalls) {
      const bodyRec = requestRecord(dispatchCall.body);
      expect(bodyRec.permissions).toEqual({
        allowWorkspaceWrite: true,
        allowLocalShell: true,
        allowNetwork: true,
      });
    }
    expect(outcomes).toEqual([
      { rosterName: 'coordinator', status: 'DONE' },
      { rosterName: 'verifier', status: 'DONE' },
    ]);
  });

  it('awaits the scheduled run receipt before roster setup and aborts setup when receipt persistence fails', async () => {
    const now = Date.now();
    const calls: CapturedRequest[] = [];
    const receiptRunIds: string[] = [];
    const fakeFetch: typeof fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method ?? 'GET';
      const body = typeof init?.body === 'string' ? init.body : null;
      calls.push({ url, method, body });
      if (url.endsWith('/forges/writer-leases/get')) {
        return Promise.resolve(jsonResponse(writerLeaseEnvelope(now)));
      }
      if (url.endsWith('/diagnostics/console/cli')) {
        return Promise.resolve(jsonResponse(cliSettingsWire(now)));
      }
      if (url.endsWith('/orchestrations/profiles?limit=64')) {
        return Promise.resolve(jsonResponse([]));
      }
      if (url.endsWith('/orchestrations/profiles') && method === 'POST') {
        return Promise.resolve(jsonResponse(profileWire()));
      }
      if (url.endsWith('/swarms/forge-create')) {
        return Promise.resolve(
          jsonResponse({
            run: runWire(),
            mainChannel: channelWire(),
            principal: { kind: 'trusted_stdio', id: '' },
          }),
        );
      }
      return Promise.resolve(new Response('unexpected post-receipt setup request', { status: 500 }));
    };
    const client = new GatewayClient({
      baseUrl: 'https://gateway.example.com',
      fetchImpl: fakeFetch,
      getAuth: () => ({ forgeToken: 'forge-token', orchestrationToken: 'orch-token' }),
    });
    const observer: ComposerSwarmObserver = {
      onCreateRequested: () => undefined,
      onRunCreated: async (run) => {
        receiptRunIds.push(run.swarmRunId);
        await Promise.resolve();
        throw new Error('scheduled receipt store unavailable');
      },
      onRun: () => {
        throw new Error('observer must not run after receipt persistence fails');
      },
      onSnapshot: () => undefined,
      onOutcome: () => undefined,
    };

    await expect(
      runComposerSwarm({
        client,
        scope,
        registeredScope,
        authority: {
          writerLeaseId: WRITER_LEASE_ID,
          expectedLeaseRevision: '7',
          participantId: PARTICIPANT_ID,
        },
        mode: { kind: 'STANDALONE', hybridTarget: null },
        count: 3,
        provider: 'codex',
        modelId: 'gpt-5.4',
        effect: 'xhigh',
        prompt: 'Scheduled receipt order proof.',
        observer,
        signal: new AbortController().signal,
      }),
    ).rejects.toThrow('scheduled receipt store unavailable');

    expect(receiptRunIds).toEqual([RUN_ID]);
    expect(calls.some((call) => call.url.endsWith(`/swarms/${RUN_ID}/members`))).toBe(false);
    expect(calls.some((call) => call.url.endsWith(`/swarms/${RUN_ID}/messages`))).toBe(false);
  });

  it('enforces excludedModelIds and resolves per-slot AgentProfiles across 1..12 agentSlots', async () => {
    const now = Date.now();
    const controller = new AbortController();
    const createdProfiles: Array<{
      readonly profileId: string;
      readonly cliEngine: string;
      readonly preferredModel: string;
      readonly preferredReasoning: string;
    }> = [];
    const members: MemberFixture[] = [];

    expect(isComposerModelExcluded('claude-sonnet-4-6', ['claude-sonnet'])).toBe(true);
    expect(isComposerModelExcluded('gpt-6.2-astra', ['claude-sonnet'])).toBe(false);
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

    const fakeFetch: typeof fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method ?? 'GET';
      const body = typeof init?.body === 'string' ? init.body : null;

      if (url.endsWith('/forges/activities/list')) {
        return Promise.resolve(
          jsonResponse({
            forge_api: 1,
            request_id: REQUEST_ID,
            ok: true,
            result: {
              scope: {
                workspace_id: WORKSPACE_ID,
                workspace_revision: 4,
                locator: OPAQUE_REGISTERED_LOCATOR,
              },
              activities: [],
            },
          }),
        );
      }
      if (url.endsWith('/diagnostics/console/cli')) {
        const baseCli = cliSettingsWire(now);
        const baseTools: readonly unknown[] =
          isPlainRecord(baseCli) && Array.isArray(baseCli.tools) ? baseCli.tools : [];
        return Promise.resolve(
          jsonResponse({
            tools: [
              ...baseTools,
              {
                tool: 'agy',
                display_name: 'Antigravity CLI',
                configured_path: null,
                effective_path: '/usr/bin/agy',
                source: 'path',
                detected_candidates: ['/usr/bin/agy'],
                executable_valid: true,
                version: '2.0.0',
                login_state: 'logged_in',
                login_detail: 'authenticated',
                json_stream_mode: 'stream-json',
                notes: [],
              },
            ],
            detected_at_ms: now,
          }),
        );
      }
      if (url.endsWith('/orchestrations/profiles?limit=64')) {
        return Promise.resolve(jsonResponse([]));
      }
      if (url.endsWith('/orchestrations/profiles') && method === 'POST') {
        const req = requestRecord(body);
        const pref = requiredRecord(req, 'executionPreference');
        const newProfileId = parseProfileId(
          `55555555-5555-4555-8555-55555555555${String(createdProfiles.length + 1)}`,
        );
        const entry = {
          profileId: newProfileId,
          cliEngine: requiredString(pref, 'cliEngine'),
          preferredModel: requiredString(pref, 'preferredModel'),
          preferredReasoning: requiredString(pref, 'preferredReasoning'),
        };
        createdProfiles.push(entry);
        return Promise.resolve(
          jsonResponse({
            profile: {
              profileId: newProfileId,
              requestId: REQUEST_ID,
              stableName: requiredString(req, 'stableName'),
              displayName: requiredString(req, 'displayName'),
              providerFamily: 'unbound',
              preferredModel: entry.preferredModel,
              preferredReasoning: entry.preferredReasoning,
              baseCapabilities: [],
              lifecycleState: 'active',
              creationOrigin: 'user_manual',
              createdAtMs: now,
              updatedAtMs: now,
              lastUsedAtMs: null,
              revision: parseProfileRevision(1),
              executionPreference: {
                cliEngine: entry.cliEngine,
                preferredModel: entry.preferredModel,
                preferredReasoning: entry.preferredReasoning,
                capabilities: [],
                rolePromptDigestHex: null,
              },
            },
            created: true,
          }),
        );
      }
      if (url.endsWith(`/orchestrations/workspaces/${WORKSPACE_ID}/swarms`) && method === 'POST') {
        return Promise.resolve(
          jsonResponse({
            run: runWire(),
            mainChannel: channelWire(),
          }),
        );
      }
      if (url.endsWith(`/swarms/${RUN_ID}/members`) && method === 'POST') {
        const fixture = memberFixtureFromRequest(requestRecord(body));
        members.push(fixture);
        return Promise.resolve(jsonResponse(memberWire(fixture, 'WAITING', null, 0)));
      }
      if (url.endsWith(`/swarms/${RUN_ID}/messages`) && method === 'POST') {
        const request = requestRecord(body);
        return Promise.resolve(
          jsonResponse({
            message: {
              messageId: parseSwarmMessageId(requiredString(request, 'messageId')),
              workspaceId: WORKSPACE_ID,
              sequence: parseSwarmBoardSeq(1),
              swarmRunId: RUN_ID,
              channelId: parseSwarmChannelId(requiredString(request, 'channelId')),
              channelName: 'main',
              authorMemberId: null,
              authorRosterName: 'operator',
              authorEpoch: null,
              body: requiredString(request, 'body'),
              submittedAtMs: now,
            },
            wokenMemberIds: members.map((member) => member.memberId),
            coalescedDoorbellMemberIds: [],
            replayed: false,
          }),
        );
      }
      if (url.endsWith('/turns/dispatch') && method === 'POST') {
        const request = requestRecord(body);
        const path = new URL(url).pathname.split('/');
        const memberSegmentIndex = path.lastIndexOf('members');
        const memberId = path[memberSegmentIndex + 1] ?? '';
        const fixture = members.find((member) => member.memberId === memberId);
        const profile = createdProfiles.find((p) => p.profileId === fixture?.profileId);
        if (fixture === undefined || profile === undefined) {
          throw new Error(`Missing fixture/profile for ${memberId}`);
        }
        const baseReceipt = dispatchReceiptWire(
          fixture,
          requiredString(request, 'snapshotId'),
        );
        if (!isPlainRecord(baseReceipt) || !isPlainRecord(baseReceipt.committedSnapshot)) {
          throw new Error('Expected baseReceipt to be a record with committedSnapshot');
        }
        const committedSnapshot = {
          ...baseReceipt.committedSnapshot,
          activityId: requiredString(request, 'activityId'),
          profileId: profile.profileId,
          resolvedEngine: profile.cliEngine,
          resolvedModel: profile.preferredModel,
          resolvedReasoning: profile.preferredReasoning,
        };
        return Promise.resolve(
          jsonResponse({
            ...baseReceipt,
            committedSnapshot,
          }),
        );
      }
      return Promise.resolve(new Response('not found', { status: 404 }));
    };

    const client = new GatewayClient({
      baseUrl: 'https://gateway.example.com',
      fetchImpl: fakeFetch,
    });

    await expect(
      runComposerSwarm({
        client,
        scope,
        registeredScope,
        authority: { writerLeaseId: '', expectedLeaseRevision: '', participantId: '' },
        mode: { kind: 'STANDALONE', hybridTarget: null },
        count: 2,
        provider: 'codex',
        modelId: 'claude-sonnet-4-6',
        effect: 'high',
        excludedModelIds: ['claude-sonnet-4-6'],
        prompt: 'Should reject excluded primary model without slots',
        observer: {
          onCreateRequested: () => undefined,
          onRun: () => undefined,
          onSnapshot: () => undefined,
          onOutcome: () => undefined,
        },
        signal: controller.signal,
      }),
    ).rejects.toThrow(/제외된 모델/);

    await runComposerSwarm({
      client,
      scope,
      registeredScope,
      authority: { writerLeaseId: '', expectedLeaseRevision: '', participantId: '' },
      mode: { kind: 'STANDALONE', hybridTarget: null },
      count: 3,
      provider: 'codex',
      modelId: 'gpt-6.2-astra',
      effect: 'high',
      excludedModelIds: ['claude-sonnet-4-6'],
      agentSlots: [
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
          rosterName: 'worker-excluded',
          role: 'WORKER',
          provider: 'agy',
          modelId: 'claude-sonnet-4-6',
          effect: 'high',
        },
        {
          slotIndex: 2,
          rosterName: 'verifier-argon',
          role: 'VERIFIER',
          provider: 'agy',
          modelId: 'gemini-4-argon',
          effect: 'high',
        },
      ],
      prompt: 'Execute multi-model per-slot Swarm run',
      observer: {
        onCreateRequested: () => undefined,
        onRun: () => undefined,
        onSnapshot: () => undefined,
        onOutcome: () => undefined,
      },
      signal: controller.signal,
    });

    expect(
      createdProfiles.some((profile) => profile.preferredModel === 'claude-sonnet-4-6'),
    ).toBe(false);
    expect(createdProfiles.map((p) => `${p.cliEngine}:${p.preferredModel}:${p.preferredReasoning}`)).toEqual([
      'codex:gpt-6.2-astra:high',
      'agy:gemini-4-argon:high',
    ]);
    expect(members).toHaveLength(3);
  });

  it('auto-discovers an active Forge Writer Lease via listForgeActivities when authority.writerLeaseId is empty and forwards approval_mode on console chat', async () => {
    const now = Date.now();
    const controller = new AbortController();
    const calls: CapturedRequest[] = [];
    const members: MemberFixture[] = [];

    const fakeFetch: typeof fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method ?? 'GET';
      const body = typeof init?.body === 'string' ? init.body : null;
      calls.push({ url, method, body });

      if (url.endsWith('/forges/activities/list')) {
        return Promise.resolve(
          jsonResponse({
            forge_api: 1,
            request_id: REQUEST_ID,
            ok: true,
            result: {
              scope: {
                workspace_id: WORKSPACE_ID,
                workspace_revision: 4,
                locator: OPAQUE_REGISTERED_LOCATOR,
              },
              activities: [
                {
                  activity_id: ACTIVITY_ID,
                  workspace_id: WORKSPACE_ID,
                  state: 'open',
                  liveness: 'live',
                  revision: 2,
                  created_at_ms: now - 5_000,
                  updated_at_ms: now,
                  lease_owner_id: WRITER_LEASE_ID,
                  lease_until_ms: now + 60_000,
                  lease_revision: 7,
                },
              ],
            },
          }),
        );
      }
      if (url.endsWith('/forges/writer-leases/get')) {
        return Promise.resolve(jsonResponse(writerLeaseEnvelope(now)));
      }
      if (url.endsWith('/diagnostics/console/cli')) {
        return Promise.resolve(jsonResponse(cliSettingsWire(now)));
      }
      if (url.endsWith('/orchestrations/profiles?limit=64')) {
        return Promise.resolve(jsonResponse([]));
      }
      if (url.endsWith('/orchestrations/profiles') && method === 'POST') {
        return Promise.resolve(jsonResponse(profileWire()));
      }
      if (url.endsWith('/swarms/forge-create')) {
        return Promise.resolve(
          jsonResponse({
            run: runWire(),
            mainChannel: channelWire(),
            principal: { kind: 'trusted_stdio', id: '' },
          }),
        );
      }
      if (url.endsWith(`/swarms/${RUN_ID}/members`) && method === 'POST') {
        const fixture = memberFixtureFromRequest(requestRecord(body));
        members.push(fixture);
        return Promise.resolve(jsonResponse(memberWire(fixture, 'WAITING', null, 0)));
      }
      if (url.endsWith(`/swarms/${RUN_ID}/messages`) && method === 'POST') {
        const request = requestRecord(body);
        return Promise.resolve(
          jsonResponse({
            message: {
              messageId: parseSwarmMessageId(requiredString(request, 'messageId')),
              workspaceId: WORKSPACE_ID,
              sequence: parseSwarmBoardSeq(1),
              swarmRunId: RUN_ID,
              channelId: parseSwarmChannelId(requiredString(request, 'channelId')),
              channelName: 'main',
              authorMemberId: null,
              authorRosterName: 'operator',
              authorEpoch: null,
              body: requiredString(request, 'body'),
              submittedAtMs: now,
            },
            wokenMemberIds: members.map((member) => member.memberId),
            coalescedDoorbellMemberIds: [],
            replayed: false,
          }),
        );
      }
      if (url.endsWith('/forge-dispatch')) {
        const request = requestRecord(body);
        const path = new URL(url).pathname.split('/');
        const memberSegmentIndex = path.lastIndexOf('members');
        const memberId = path[memberSegmentIndex + 1] ?? '';
        const fixture = members.find((member) => member.memberId === memberId);
        if (fixture === undefined) {
          throw new Error(`Missing member fixture for ${memberId}`);
        }
        return Promise.resolve(
          jsonResponse(dispatchReceiptWire(fixture, requiredString(request, 'snapshotId'))),
        );
      }
      if (url.endsWith('/diagnostics/console/chat') && method === 'POST') {
        return Promise.resolve(
          jsonResponse({
            thread_id: 'thread-1',
            turn_id: 'turn-1',
            reply: 'ok',
            model_id: 'gemini-4-argon',
            provider: 'agy',
            effect: 'high',
            fast_mode: false,
            execution_status: 'completed',
            error_code: null,
            reasoning_summary: null,
            events: [],
            latency_ms: 12,
            created_at_ms: now,
            messages: [],
          }),
        );
      }
      return Promise.resolve(new Response('not found', { status: 404 }));
    };

    const client = new GatewayClient({
      baseUrl: 'https://gateway.example.com',
      fetchImpl: fakeFetch,
    });

    await runComposerSwarm({
      client,
      scope,
      registeredScope,
      authority: { writerLeaseId: '', expectedLeaseRevision: '', participantId: '' },
      mode: { kind: 'STANDALONE', hybridTarget: null },
      count: 1,
      provider: 'codex',
      modelId: 'gpt-5.4',
      effect: 'xhigh',
      prompt: 'Auto-discovered active Forge lease run',
      observer: {
        onCreateRequested: () => undefined,
        onRun: () => undefined,
        onSnapshot: () => undefined,
        onOutcome: () => undefined,
      },
      signal: controller.signal,
    });

    expect(calls.some((call) => call.url.endsWith('/forges/activities/list'))).toBe(true);
    expect(calls.some((call) => call.url.endsWith('/forges/writer-leases/get'))).toBe(true);
    expect(calls.some((call) => call.url.endsWith('/swarms/forge-create'))).toBe(true);
    expect(calls.some((call) => call.url.endsWith('/forge-dispatch'))).toBe(true);

    await client.sendConsoleChat(
      {
        threadId: 'thread-1',
        workspaceId: WORKSPACE_ID,
        workspaceName: 'repo',
        message: 'Verify full access',
        modelId: 'gemini-4-argon',
        provider: 'agy',
        effect: 'high',
        fastMode: false,
        attachedSkills: [],
        approval_mode: 'full-access',
      },
      controller.signal,
    );

    const chatCall = calls.find((call) => call.url.endsWith('/diagnostics/console/chat'));
    expect(chatCall).toBeDefined();
    expect(requestRecord(chatCall?.body ?? null)).toMatchObject({
      provider: 'agy',
      model_id: 'gemini-4-argon',
      approval_mode: 'full-access',
    });
  });

  it('autonomousCoordinator passes maxMembers upper cap, spawns only @coordinator, and posts clean prompt without frontend system contract', async () => {
    const now = Date.now();
    const controller = new AbortController();
    const calls: CapturedRequest[] = [];
    const members: MemberFixture[] = [];
    let postedMessageBody = '';

    const fakeFetch: typeof fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method ?? 'GET';
      const body = typeof init?.body === 'string' ? init.body : null;
      calls.push({ url, method, body });

      if (url.endsWith('/forges/writer-leases/get')) {
        return Promise.resolve(jsonResponse(writerLeaseEnvelope(now)));
      }
      if (url.endsWith('/diagnostics/console/cli')) {
        return Promise.resolve(jsonResponse(cliSettingsWire(now)));
      }
      if (url.endsWith('/orchestrations/profiles?limit=64')) {
        return Promise.resolve(jsonResponse([]));
      }
      if (url.endsWith('/orchestrations/profiles') && method === 'POST') {
        return Promise.resolve(jsonResponse(profileWire()));
      }
      if (url.endsWith('/swarms/forge-create')) {
        return Promise.resolve(
          jsonResponse({
            run: runWire(),
            mainChannel: channelWire(),
            principal: { kind: 'trusted_stdio', id: '' },
          }),
        );
      }
      if (url.endsWith(`/swarms/${RUN_ID}/members`) && method === 'POST') {
        const fixture = memberFixtureFromRequest(requestRecord(body));
        members.push(fixture);
        return Promise.resolve(jsonResponse(memberWire(fixture, 'WAITING', null, 0)));
      }
      if (url.endsWith(`/swarms/${RUN_ID}/messages`) && method === 'POST') {
        const request = requestRecord(body);
        postedMessageBody = requiredString(request, 'body');
        return Promise.resolve(
          jsonResponse({
            message: {
              messageId: parseSwarmMessageId(requiredString(request, 'messageId')),
              workspaceId: WORKSPACE_ID,
              sequence: parseSwarmBoardSeq(1),
              swarmRunId: RUN_ID,
              channelId: parseSwarmChannelId(requiredString(request, 'channelId')),
              channelName: 'main',
              authorMemberId: null,
              authorRosterName: 'operator',
              authorEpoch: null,
              body: postedMessageBody,
              submittedAtMs: now,
            },
            wokenMemberIds: members.map((member) => member.memberId),
            coalescedDoorbellMemberIds: [],
            replayed: false,
          }),
        );
      }
      if (url.endsWith('/forge-dispatch')) {
        const request = requestRecord(body);
        const path = new URL(url).pathname.split('/');
        const memberSegmentIndex = path.lastIndexOf('members');
        const memberId = path[memberSegmentIndex + 1] ?? '';
        const fixture = members.find((member) => member.memberId === memberId);
        if (fixture === undefined) {
          throw new Error(`Missing member fixture for ${memberId}`);
        }
        return Promise.resolve(
          jsonResponse(dispatchReceiptWire(fixture, requiredString(request, 'snapshotId'))),
        );
      }
      return Promise.resolve(new Response('not found', { status: 404 }));
    };

    const client = new GatewayClient({
      baseUrl: 'https://gateway.example.com',
      fetchImpl: fakeFetch,
    });

    await runComposerSwarm({
      client,
      scope,
      registeredScope,
      authority: {
        writerLeaseId: WRITER_LEASE_ID,
        expectedLeaseRevision: '7',
        participantId: PARTICIPANT_ID,
      },
      mode: { kind: 'STANDALONE', hybridTarget: null },
      count: 12,
      autonomousCoordinator: true,
      excludedModelIds: executionModelExclusions('gpt', ['gpt-6-luna']),
      provider: 'codex',
      modelId: 'gpt-6.2-astra',
      effect: 'high',
      prompt: 'Refactor token parser cleanly',
      observer: {
        onCreateRequested: () => undefined,
        onRun: () => undefined,
        onSnapshot: () => undefined,
        onOutcome: () => undefined,
      },
      signal: controller.signal,
    });

    const createCall = calls.find((call) => call.url.endsWith('/swarms/forge-create'));
    expect(createCall).toBeDefined();
    expect(requestRecord(createCall?.body ?? null)).toMatchObject({
      maxMembers: 12,
      maxSpawnDepth: 4,
      maxTotalTurns: 96,
      excludedModels: ['gpt-6-luna', 'gemini', 'claude'],
    });
    expect(members).toHaveLength(1);
    expect(members[0]?.rosterName).toBe('coordinator');
    expect(members[0]?.roleKind).toBe('coordinator');
    expect(postedMessageBody).toBe('@coordinator\nRefactor token parser cleanly');
    expect(postedMessageBody).not.toContain('HETERARCHY SWARM HARNESS CONTRACT');
    expect(postedMessageBody).not.toContain('MAX_AGENT_BUDGET');
  });

  it('restarts staged DAG waves from Stage 2 without re-dispatching Stage 1 and injects priorWaveContext', async () => {
    const now = Date.now();
    const controller = new AbortController();
    const members: MemberFixture[] = [];
    const dispatchedHandles: string[] = [];
    const outcomes: Array<{ readonly handle: string; readonly status: string }> = [];
    let postedMessageBody = '';

    const fakeFetch: typeof fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method ?? 'GET';
      const body = typeof init?.body === 'string' ? init.body : null;
      if (url.endsWith('/forges/writer-leases/get')) {
        return Promise.resolve(jsonResponse(writerLeaseEnvelope(now)));
      }
      if (url.endsWith('/diagnostics/console/cli')) {
        return Promise.resolve(jsonResponse(cliSettingsWire(now)));
      }
      if (url.endsWith('/orchestrations/profiles?limit=64')) {
        return Promise.resolve(jsonResponse([]));
      }
      if (url.endsWith('/orchestrations/profiles') && method === 'POST') {
        return Promise.resolve(jsonResponse(profileWire()));
      }
      if (url.endsWith('/swarms/forge-create')) {
        return Promise.resolve(
          jsonResponse({
            run: runWire(),
            mainChannel: channelWire(),
            principal: { kind: 'trusted_stdio', id: '' },
          }),
        );
      }
      if (url.endsWith(`/swarms/${RUN_ID}/members`) && method === 'POST') {
        const fixture = memberFixtureFromRequest(requestRecord(body));
        members.push(fixture);
        return Promise.resolve(jsonResponse(memberWire(fixture, 'WAITING', null, 0)));
      }
      if (url.endsWith(`/swarms/${RUN_ID}/messages`) && method === 'POST') {
        const req = requestRecord(body);
        postedMessageBody = requiredString(req, 'body');
        return Promise.resolve(
          jsonResponse({
            message: {
              messageId: parseSwarmMessageId(requiredString(req, 'messageId')),
              workspaceId: WORKSPACE_ID,
              sequence: parseSwarmBoardSeq(1),
              swarmRunId: RUN_ID,
              channelId: parseSwarmChannelId(requiredString(req, 'channelId')),
              channelName: 'main',
              authorMemberId: null,
              authorRosterName: 'operator',
              authorEpoch: null,
              body: postedMessageBody,
              submittedAtMs: now,
            },
            wokenMemberIds: members.map((member) => member.memberId),
            coalescedDoorbellMemberIds: [],
            replayed: false,
          }),
        );
      }
      if (url.endsWith('/forge-dispatch')) {
        const request = requestRecord(body);
        const path = new URL(url).pathname.split('/');
        const memberSegmentIndex = path.lastIndexOf('members');
        const memberId = path[memberSegmentIndex + 1] ?? '';
        const fixture = members.find((member) => member.memberId === memberId);
        if (fixture === undefined) {
          throw new Error(`Missing member fixture for ${memberId}`);
        }
        dispatchedHandles.push(fixture.rosterName);
        return Promise.resolve(
          jsonResponse(dispatchReceiptWire(fixture, requiredString(request, 'snapshotId'))),
        );
      }
      if (url.includes('/streams/output') || url.includes('/output/stream')) {
        return Promise.resolve(
          new Response(
            'event: chunk\ndata: {"offset":0,"text":"Stage execution ok","eof":true}\n\n',
            {
              status: 200,
              headers: { 'Content-Type': 'text/event-stream' },
            },
          ),
        );
      }
      if (url.includes(`/swarms/${RUN_ID}`) && method === 'GET') {
        return Promise.resolve(
          jsonResponse({
            run: runWire(),
            mainChannel: channelWire(),
            members: members.map((fixture) => memberWire(fixture, 'WAITING', null, 1)),
            boardHeadSeq: 1,
            committedSeenWatermark: 1,
            messages: [],
            verdicts: [],
          }),
        );
      }
      return Promise.resolve(new Response('not found', { status: 404 }));
    };

    const client = new GatewayClient({
      baseUrl: 'https://gateway.example.com',
      fetchImpl: fakeFetch,
    });

    await runComposerSwarm({
      client,
      scope,
      registeredScope,
      authority: {
        writerLeaseId: WRITER_LEASE_ID,
        expectedLeaseRevision: '7',
        participantId: PARTICIPANT_ID,
      },
      mode: { kind: 'STANDALONE', hybridTarget: null },
      count: 3,
      provider: 'codex',
      modelId: 'gpt-5.4',
      effect: 'xhigh',
      prompt: 'Fix parser edge case',
      stagedDagWaves: true,
      startFromWaveIndex: 1,
      priorWaveContext: 'Stage 1 (@coordinator): verified disjoint write_files plan ready.',
      observer: {
        onCreateRequested: () => undefined,
        onRun: () => undefined,
        onSnapshot: () => undefined,
        onOutcome: (member, status) => {
          outcomes.push({ handle: member.rosterName, status });
        },
      },
      signal: controller.signal,
    });

    expect(dispatchedHandles).toEqual(['worker-1', 'verifier']);
    expect(outcomes).toContainEqual({ handle: 'coordinator', status: 'DONE' });
    expect(postedMessageBody).toContain('[PRIOR VERIFIED STAGE CONTEXT — RESUMING FROM STAGE 2]');
    expect(postedMessageBody).toContain('verified disjoint write_files plan ready.');
  });

  it('splits a >20KB Korean DAG plan (and unwraps raw JSON envelopes) into <=15,000-byte chunks and dispatches all 3 staged waves', async () => {
    const now = Date.now();
    const controller = new AbortController();
    const members: MemberFixture[] = [];
    const postedBodies: string[] = [];
    const dispatchOrder: string[] = [];
    const outcomes: Array<{ readonly handle: string; readonly status: string }> = [];
    const encoder = new TextEncoder();

    const koreanSectionLines = Array.from(
      { length: 240 },
      (_, idx) =>
        `- 단계 ${String(idx + 1)}: \`src/renderer/components/center/DiscussionHandoffPanel.tsx\` 마크다운 프리뷰와 DAG 실행 경계 무결성을 검증합니다.`,
    );
    const largeKoreanPlan = `## 1. 핵심 목표\n\n${koreanSectionLines.join('\n')}`;
    expect(encoder.encode(largeKoreanPlan).byteLength).toBeGreaterThan(24_000);

    const wrappedRawJsonPrompt = `::browser-complete{title="Synthesis Done"}\n\n${JSON.stringify({
      planTitle: '대용량 한국어 DAG 실행 계획',
      planPrompt: largeKoreanPlan,
      recommendedMode: 'dag',
    })}`;

    const fakeFetch: typeof fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method ?? 'GET';
      const body = typeof init?.body === 'string' ? init.body : null;
      if (url.endsWith('/forges/writer-leases/get')) {
        return Promise.resolve(jsonResponse(writerLeaseEnvelope(now)));
      }
      if (url.endsWith('/diagnostics/console/cli')) {
        return Promise.resolve(jsonResponse(cliSettingsWire(now)));
      }
      if (url.endsWith('/orchestrations/profiles?limit=64')) {
        return Promise.resolve(jsonResponse([]));
      }
      if (url.endsWith('/orchestrations/profiles') && method === 'POST') {
        return Promise.resolve(jsonResponse(profileWire()));
      }
      if (url.endsWith('/swarms/forge-create')) {
        return Promise.resolve(
          jsonResponse({
            run: runWire(),
            mainChannel: channelWire(),
            principal: { kind: 'trusted_stdio', id: '' },
          }),
        );
      }
      if (url.endsWith(`/swarms/${RUN_ID}/members`) && method === 'POST') {
        const fixture = memberFixtureFromRequest(requestRecord(body));
        members.push(fixture);
        return Promise.resolve(jsonResponse(memberWire(fixture, 'WAITING', null, 0)));
      }
      if (url.endsWith(`/swarms/${RUN_ID}/messages`) && method === 'POST') {
        const req = requestRecord(body);
        const msgBody = requiredString(req, 'body');
        // Enforce SQLite CHECK(length(CAST(body AS BLOB)) BETWEEN 1 AND 16384)
        if (encoder.encode(msgBody).byteLength > 16_384) {
          return Promise.resolve(
            new Response(
              JSON.stringify({ code: 'CHECK_FAILED', message: 'board body exceeds 16384 bytes' }),
              { status: 400 },
            ),
          );
        }
        postedBodies.push(msgBody);
        const wakesAll = msgBody.includes('@all');
        return Promise.resolve(
          jsonResponse({
            message: {
              messageId: parseSwarmMessageId(requiredString(req, 'messageId')),
              workspaceId: WORKSPACE_ID,
              sequence: parseSwarmBoardSeq(postedBodies.length),
              swarmRunId: RUN_ID,
              channelId: parseSwarmChannelId(requiredString(req, 'channelId')),
              channelName: 'main',
              authorMemberId: null,
              authorRosterName: 'operator',
              authorEpoch: null,
              body: msgBody,
              submittedAtMs: now,
            },
            wokenMemberIds: wakesAll ? members.map((member) => member.memberId) : [],
            coalescedDoorbellMemberIds: [],
            replayed: false,
          }),
        );
      }
      if (url.endsWith('/forge-dispatch')) {
        const request = requestRecord(body);
        const path = new URL(url).pathname.split('/');
        const memberSegmentIndex = path.lastIndexOf('members');
        const memberId = path[memberSegmentIndex + 1] ?? '';
        const fixture = members.find((member) => member.memberId === memberId);
        if (fixture === undefined) {
          throw new Error(`Missing member fixture for ${memberId}`);
        }
        dispatchOrder.push(fixture.rosterName);
        return Promise.resolve(
          jsonResponse(dispatchReceiptWire(fixture, requiredString(request, 'snapshotId'))),
        );
      }
      return Promise.resolve(new Response('not found', { status: 404 }));
    };

    const client = new GatewayClient({
      baseUrl: 'https://gateway.example.com',
      fetchImpl: fakeFetch,
    });

    await runComposerSwarm({
      client,
      scope,
      registeredScope,
      authority: {
        writerLeaseId: WRITER_LEASE_ID,
        expectedLeaseRevision: '7',
        participantId: PARTICIPANT_ID,
      },
      mode: { kind: 'STANDALONE', hybridTarget: null },
      count: 3,
      provider: 'codex',
      modelId: 'gpt-5.4',
      effect: 'xhigh',
      prompt: wrappedRawJsonPrompt,
      stagedDagWaves: true,
      observer: {
        onCreateRequested: () => undefined,
        onRun: () => undefined,
        onSnapshot: () => undefined,
        onOutcome: (member, status) => {
          outcomes.push({ handle: member.rosterName, status });
        },
      },
      signal: controller.signal,
    });

    expect(postedBodies.length).toBeGreaterThanOrEqual(2);
    for (const chunk of postedBodies) {
      expect(encoder.encode(chunk).byteLength).toBeLessThanOrEqual(MAX_BOARD_CHUNK_BYTES);
      expect(chunk).not.toContain('::browser-complete');
      expect(chunk).not.toContain('"planPrompt"');
    }
    // Preceding context chunks omit @all; final chunk carries @all wakeup header.
    for (const priorChunk of postedBodies.slice(0, -1)) {
      expect(priorChunk).toMatch(/^\[실행 계획 컨텍스트 \d+\/\d+\]\n/);
      expect(priorChunk).not.toContain('@all');
    }
    const lastChunk = postedBodies.at(-1) ?? '';
    expect(lastChunk).toContain('@all');
    expect(lastChunk).toContain(`[실행 계획 컨텍스트 ${String(postedBodies.length)}/${String(postedBodies.length)}]`);

    // All 3 DAG waves ran sequentially: coordinator -> worker-1 -> verifier.
    expect(dispatchOrder).toEqual(['coordinator', 'worker-1', 'verifier']);
    expect(outcomes).toEqual([
      { handle: 'coordinator', status: 'DONE' },
      { handle: 'worker-1', status: 'DONE' },
      { handle: 'verifier', status: 'DONE' },
    ]);
  });

  it('rejects >120KB board payloads with mode-aware DAG vs Swarm Korean error messages', async () => {
    const oversizedKoreanPrompt = '가나다라마바사아자차카타파하\n'.repeat(4_000);
    expect(new TextEncoder().encode(oversizedKoreanPrompt).byteLength).toBeGreaterThan(
      MAX_BOARD_TOTAL_BYTES,
    );

    expect(() =>
      splitBoardBodyIntoChunks({
        wakeupHeader: '@all',
        contentBody: oversizedKoreanPrompt,
        stagedDagWaves: true,
      }),
    ).toThrow(/DAG 실행 계획 본문이 허용 한도\(120KB\)를 초과했습니다/);

    let dagErrorMessage = '';
    try {
      splitBoardBodyIntoChunks({
        wakeupHeader: '@all',
        contentBody: oversizedKoreanPrompt,
        stagedDagWaves: true,
      });
    } catch (err: unknown) {
      dagErrorMessage = err instanceof Error ? err.message : '';
    }
    expect(dagErrorMessage).not.toContain('Swarm');

    const client = new GatewayClient({
      baseUrl: 'https://gateway.example.com',
      fetchImpl: () => Promise.resolve(new Response('not called', { status: 500 })),
    });
    const controller = new AbortController();

    await expect(
      runComposerSwarm({
        client,
        scope,
        registeredScope,
        authority: { writerLeaseId: '', expectedLeaseRevision: '', participantId: '' },
        mode: { kind: 'STANDALONE', hybridTarget: null },
        count: 3,
        provider: 'codex',
        modelId: 'gpt-5.4',
        effect: 'xhigh',
        prompt: oversizedKoreanPrompt,
        stagedDagWaves: true,
        observer: {
          onCreateRequested: () => undefined,
          onRun: () => undefined,
          onSnapshot: () => undefined,
          onOutcome: () => undefined,
        },
        signal: controller.signal,
      }),
    ).rejects.toThrow(/^DAG 실행 계획 본문이 허용 한도\(120KB\)를 초과했습니다/);

    await expect(
      runComposerSwarm({
        client,
        scope,
        registeredScope,
        authority: { writerLeaseId: '', expectedLeaseRevision: '', participantId: '' },
        mode: { kind: 'STANDALONE', hybridTarget: null },
        count: 3,
        provider: 'codex',
        modelId: 'gpt-5.4',
        effect: 'xhigh',
        prompt: oversizedKoreanPrompt,
        stagedDagWaves: false,
        observer: {
          onCreateRequested: () => undefined,
          onRun: () => undefined,
          onSnapshot: () => undefined,
          onOutcome: () => undefined,
        },
        signal: controller.signal,
      }),
    ).rejects.toThrow(/^Swarm 실행 지시문이 허용 한도\(120KB\)를 초과했습니다/);
  });

  it('assigns Sybil-distinct identities + quorum=2 for 4-slot 2-verifier DAG and aborts run on member bootstrap failure', async () => {
    const now = Date.now();
    const controller = new AbortController();
    const createdProfileIds: string[] = [];
    const memberRequests: Array<Record<string, unknown>> = [];
    let createRunBody: Record<string, unknown> | null = null;
    let abortCalled = false;
    let failFourthMember = true;

    const fakeFetch: typeof fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method ?? 'GET';
      const body = typeof init?.body === 'string' ? init.body : null;

      if (url.endsWith('/forges/writer-leases/get')) {
        return Promise.resolve(jsonResponse(writerLeaseEnvelope(now)));
      }
      if (url.endsWith('/diagnostics/console/cli')) {
        return Promise.resolve(jsonResponse(cliSettingsWire(now)));
      }
      if (url.endsWith('/orchestrations/profiles?limit=64')) {
        return Promise.resolve(jsonResponse([]));
      }
      if (url.endsWith('/orchestrations/profiles') && method === 'POST') {
        const idx = createdProfileIds.length + 1;
        const pid = parseProfileId(
          `55555555-5555-4555-8555-55555555550${String(idx)}`,
        );
        createdProfileIds.push(pid);
        const base = requestRecord(JSON.stringify(profileWire()));
        const prof = requiredRecord(base, 'profile');
        return Promise.resolve(jsonResponse({ ...base, profile: { ...prof, profileId: pid } }));
      }
      if (url.endsWith('/swarms/forge-create')) {
        createRunBody = requestRecord(body);
        return Promise.resolve(
          jsonResponse({
            run: runWire(),
            mainChannel: channelWire(),
            principal: { kind: 'direct_token', id: '77777777-7777-4777-8777-777777777777' },
          }),
        );
      }
      if (url.endsWith(`/swarms/${RUN_ID}/members`) && method === 'POST') {
        const req = requestRecord(body);
        memberRequests.push(req);
        if (failFourthMember && memberRequests.length === 4) {
          return Promise.resolve(
            new Response(JSON.stringify({ code: 'CONFLICT', message: 'simulated failure' }), {
              status: 409,
              headers: { 'Content-Type': 'application/json' },
            }),
          );
        }
        const fixture = memberFixtureFromRequest(req);
        return Promise.resolve(jsonResponse(memberWire(fixture, 'WAITING', null, 0)));
      }
      if (url.endsWith(`/swarms/${RUN_ID}/abort`) && method === 'POST') {
        abortCalled = true;
        return Promise.resolve(jsonResponse(runWire()));
      }
      if (url.endsWith(`/swarms/${RUN_ID}/messages`) && method === 'POST') {
        const req = requestRecord(body);
        const memberIds = memberRequests.map((m) => parseSwarmMemberId(requiredString(m, 'memberId')));
        return Promise.resolve(
          jsonResponse({
            message: {
              messageId: parseSwarmMessageId(requiredString(req, 'messageId')),
              workspaceId: WORKSPACE_ID,
              sequence: parseSwarmBoardSeq(1),
              swarmRunId: RUN_ID,
              channelId: CHANNEL_ID,
              channelName: 'main',
              authorMemberId: null,
              authorRosterName: 'operator',
              authorEpoch: null,
              body: requiredString(req, 'body'),
              submittedAtMs: now,
            },
            wokenMemberIds: memberIds,
            coalescedDoorbellMemberIds: [],
            replayed: false,
          }),
        );
      }
      if (url.endsWith('/forge-dispatch')) {
        const req = requestRecord(body);
        const path = new URL(url).pathname.split('/');
        const memberId = path[path.lastIndexOf('members') + 1] ?? '';
        const matched = memberRequests.find((m) => requiredString(m, 'memberId') === memberId);
        if (matched === undefined) {
          throw new Error(`Missing member ${memberId}`);
        }
        const fixture = memberFixtureFromRequest(matched);
        const baseReceipt = requestRecord(
          JSON.stringify(dispatchReceiptWire(fixture, requiredString(req, 'snapshotId'))),
        );
        const committedSnapshot = requiredRecord(baseReceipt, 'committedSnapshot');
        return Promise.resolve(
          jsonResponse({
            ...baseReceipt,
            committedSnapshot: { ...committedSnapshot, profileId: fixture.profileId },
          }),
        );
      }
      return Promise.resolve(new Response('not found', { status: 404 }));
    };

    const client = new GatewayClient({
      baseUrl: 'https://gateway.example.com',
      fetchImpl: fakeFetch,
    });
    const slots = [
      { slotIndex: 0, rosterName: 'coordinator', role: 'COORDINATOR' as const, provider: 'codex' as const, modelId: 'gpt-5.4', effect: 'xhigh' },
      { slotIndex: 1, rosterName: 'worker-1', role: 'WORKER' as const, provider: 'codex' as const, modelId: 'gpt-5.4', effect: 'xhigh' },
      { slotIndex: 2, rosterName: 'verifier-1', role: 'VERIFIER' as const, provider: 'codex' as const, modelId: 'gpt-5.4', effect: 'xhigh' },
      { slotIndex: 3, rosterName: 'verifier-1', role: 'VERIFIER' as const, provider: 'codex' as const, modelId: 'gpt-5.4', effect: 'xhigh' },
    ];

    await expect(
      runComposerSwarm({
        client,
        scope,
        registeredScope,
        authority: { writerLeaseId: WRITER_LEASE_ID, expectedLeaseRevision: '7', participantId: PARTICIPANT_ID },
        mode: { kind: 'STANDALONE', hybridTarget: null },
        count: 4,
        provider: 'codex',
        modelId: 'gpt-5.4',
        effect: 'xhigh',
        agentSlots: slots,
        stagedDagWaves: true,
        prompt: 'Verify 4-node DAG bootstrap cleanup and Sybil separation',
        observer: {
          onCreateRequested: () => undefined,
          onRun: () => undefined,
          onSnapshot: () => undefined,
          onOutcome: () => undefined,
        },
        signal: controller.signal,
      }),
    ).rejects.toThrow();
    expect(abortCalled).toBe(true);

    // Retry cleanly without simulated failure
    failFourthMember = false;
    abortCalled = false;
    memberRequests.length = 0;
    createdProfileIds.length = 0;

    await runComposerSwarm({
      client,
      scope,
      registeredScope,
      authority: { writerLeaseId: WRITER_LEASE_ID, expectedLeaseRevision: '7', participantId: PARTICIPANT_ID },
      mode: { kind: 'STANDALONE', hybridTarget: null },
      count: 4,
      provider: 'codex',
      modelId: 'gpt-5.4',
      effect: 'xhigh',
      agentSlots: slots,
      stagedDagWaves: true,
      prompt: 'Verify 4-node DAG bootstrap cleanup and Sybil separation',
      observer: {
        onCreateRequested: () => undefined,
        onRun: () => undefined,
        onSnapshot: () => undefined,
        onOutcome: () => undefined,
      },
      signal: controller.signal,
    });

    expect(abortCalled).toBe(false);
    expect(createRunBody).toMatchObject({ maxMembers: 4, requiredVerifierQuorum: 2 });
    expect(memberRequests.map((m) => requiredString(m, 'rosterName'))).toEqual([
      'coordinator',
      'worker-1',
      'verifier-1',
      'verifier-2',
    ]);
    const fixtures = memberRequests.map((m) => memberFixtureFromRequest(m));
    const [coord, worker, v1, v2] = fixtures;
    expect(v1?.profileId).not.toBe(coord?.profileId);
    expect(v1?.profileId).not.toBe(worker?.profileId);
    expect(v2?.profileId).not.toBe(v1?.profileId);
    expect(v1?.participantId).not.toBe(worker?.participantId);
    expect(v2?.participantId).not.toBe(v1?.participantId);
    expect(v1?.principalId).not.toBe(worker?.principalId);
    expect(v2?.principalId).not.toBe(v1?.principalId);
  });
});
