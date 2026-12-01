import { describe, expect, it } from 'vitest';
import { parseJsonText, WireDecodeError } from '../../src/shared/decode';
import {
  parseActivityId,
  parseAssignmentId,
  parseDagRevision,
  parseGoalId,
  parseLocationId,
  parseLocationRevision,
  parseNodeId,
  parseProfileId,
  parseRequestId,
  parseSnapshotId,
  parseSwarmMemberId,
  parseSwarmRunId,
  parseWorkspaceId,
  parseWorkspaceRevision,
} from '../../src/shared/ids';
import {
  decodeAddSwarmMemberResponse,
  decodeForgeCreateSwarmRunResponse,
  decodeForgeWriterLeaseGetEnvelope,
  decodeSwarmDispatchReceipt,
} from '../../src/renderer/api/decoders';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import type {
  AddSwarmMemberRequest,
  DispatchSwarmTurnRequest,
  ForgeCreateSwarmRunRequest,
  ForgeDispatchSwarmTurnRequest,
  ForgeWorkspaceScope,
  ForgeWriterLeaseGetRequest,
  ExecutionPreference,
} from '../../src/renderer/api/types';

const WORKSPACE_ID = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
const OTHER_WORKSPACE_ID = parseWorkspaceId('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
const RUN_ID = parseSwarmRunId('22222222-2222-4222-8222-222222222222');
const MEMBER_ID = parseSwarmMemberId('33333333-3333-4333-8333-333333333333');
const OTHER_MEMBER_ID = parseSwarmMemberId('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
const GOAL_ID = parseGoalId('44444444-4444-4444-8444-444444444444');
const NODE_ID = parseNodeId('55555555-5555-4555-8555-555555555555');
const ASSIGNMENT_ID = parseAssignmentId('66666666-6666-4666-8666-666666666666');
const OTHER_ASSIGNMENT_ID = parseAssignmentId('abababab-abab-4bab-8bab-abababababab');
const SNAPSHOT_ID = parseSnapshotId('77777777-7777-4777-8777-777777777777');
const OTHER_SNAPSHOT_ID = parseSnapshotId('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
const ACTIVITY_ID = parseActivityId('88888888-8888-4888-8888-888888888888');
const OTHER_ACTIVITY_ID = parseActivityId('dddddddd-dddd-4ddd-8ddd-dddddddddddd');
const PROFILE_ID = parseProfileId('99999999-9999-4999-8999-999999999999');
const CHANNEL_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const REQUEST_ID = parseRequestId('ffffffff-ffff-4fff-8fff-ffffffffffff');
const SESSION_ID = '12121212-1212-4121-8121-121212121212';
const WRITER_LEASE_ID = '13131313-1313-4131-8131-131313131313';
const LOCATION_ID = parseLocationId('14141414-1414-4141-8141-141414141414');
const scope: ForgeWorkspaceScope = {
  workspace_id: WORKSPACE_ID,
  workspace_revision: parseWorkspaceRevision(2),
  locator: {
    location_id: LOCATION_ID,
    expected_revision: parseLocationRevision(3),
    relative_root: 'repo',
  },
};
const executionPreference: ExecutionPreference = {
  cliEngine: 'codex',
  preferredModel: 'gpt-5.4',
  preferredReasoning: 'high',
  capabilities: [],
  rolePromptDigestHex: null,
};

interface CapturedRequest {
  readonly url: string;
  readonly method: string;
  readonly headers: Headers;
  readonly body: string | null;
}

function runWire(): unknown {
  return {
    swarmRunId: RUN_ID,
    workspaceId: WORKSPACE_ID,
    title: 'Native run',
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

function forgeCreateResponseWire(): unknown {
  return {
    run: runWire(),
    mainChannel: channelWire(),
    principal: { kind: 'trusted_stdio', id: '' },
  };
}

function memberWire(
  memberState: 'WAITING' | 'WORKING' = 'WAITING',
  activeSnapshotId: string | null = SNAPSHOT_ID,
): unknown {
  return {
    memberId: MEMBER_ID,
    swarmRunId: RUN_ID,
    workspaceId: WORKSPACE_ID,
    rosterName: 'coordinator',
    roleKind: 'COORDINATOR',
    parentMemberId: null,
    spawnDepth: 0,
    workspaceMode: 'INHERIT',
    worktreePath: null,
    memberState,
    identity: {
      profileId: PROFILE_ID,
      participantId: MEMBER_ID,
      principal: { kind: 'trusted_stdio', id: '' },
    },
    committedSeenSeq: 0,
    inflightTargetSeq: 1,
    activeSnapshotId,
    attemptEpoch: 1,
    turnsUsed: 0,
    pingPongPeerId: null,
    pingPongStreak: 0,
    lastOutputCommitOid: null,
    lastOutputTreeBlake3Hex: null,
    createdAtMs: 1700000000000,
    updatedAtMs: 1700000000000,
  };
}

function receiptWire(ledgerOverrides: Readonly<Record<string, unknown>> = {}): unknown {
  return {
    wakeupBatch: {
      swarmRunId: RUN_ID,
      member: memberWire('WORKING'),
      snapshotId: SNAPSHOT_ID,
      committedSeenSeq: 0,
      inflightTargetSeq: 1,
      messages: [],
      totalBodyBytes: 0,
    },
    committedSnapshot: {
      snapshotId: SNAPSHOT_ID,
      workspaceId: WORKSPACE_ID,
      goalId: GOAL_ID,
      dagRevision: 4,
      nodeId: NODE_ID,
      assignmentId: ASSIGNMENT_ID,
      attempt: 2,
      activityId: ACTIVITY_ID,
      profileId: PROFILE_ID,
      profileRevision: 5,
      resolvedEngine: 'codex',
      resolvedModel: 'gpt-5.4',
      resolvedReasoning: 'high',
      rolePromptDigestHex: null,
      worktreePath: '/tmp/native-run',
      leaseId: WRITER_LEASE_ID,
      leaseRevision: 7,
      leaseExpiresAtMs: 1700000600000,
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
      committedAtMs: 1700000000000,
    },
    supervision: {
      status: 'EXITED',
      ledger: {
        snapshotId: SNAPSHOT_ID,
        workspaceId: WORKSPACE_ID,
        goalId: GOAL_ID,
        dagRevision: 4,
        nodeId: NODE_ID,
        assignmentId: ASSIGNMENT_ID,
        attempt: 2,
        state: {
          status: 'EXITED',
          ownership: null,
          exitCode: 0,
          unknownReason: null,
          observedAtMs: 1700000001000,
        },
        revision: 1,
        updatedAtMs: 1700000001000,
        ...ledgerOverrides,
      },
      exitCode: 0,
      termination: null,
      unknownReason: null,
    },
    disposition: {
      kind: 'COMPLETED',
      member: memberWire('WAITING', null),
      exitCode: 0,
      timedOut: false,
    },
    usedParentSpawnerSlot: false,
  };
}

function writerLeaseEnvelope(overrides: Readonly<Record<string, unknown>> = {}): unknown {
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
      observed_at_ms: 1700000000000,
      status: 'active',
      blocking_reason: null,
      recovery_action: 'none',
      acquired_at_ms: 1699999000000,
      updated_at_ms: 1700000000000,
      lease_until_ms: 1700000600000,
      scopes: [{ kind: 'directory_subtree', path_base64: 'cmVwbw==' }],
      total_scope_count: 1,
      scope_offset: 0,
      next_scope_offset: null,
      scope_page_limit: 64,
      ...overrides,
    },
  };
}

function profileWire(): unknown {
  return {
    profile: {
      profileId: PROFILE_ID,
      requestId: REQUEST_ID,
      stableName: 'composer-codex-test',
      displayName: 'GPT 5.4 · high',
      providerFamily: 'unbound',
      preferredModel: 'gpt-5.4',
      preferredReasoning: 'high',
      baseCapabilities: [],
      lifecycleState: 'active',
      creationOrigin: 'user_manual',
      createdAtMs: 1700000000000,
      updatedAtMs: 1700000000000,
      lastUsedAtMs: null,
      revision: 1,
      executionPreference,
    },
    created: true,
  };
}

function createSwarmRequest(workspaceId: typeof WORKSPACE_ID = WORKSPACE_ID): ForgeCreateSwarmRunRequest {
  return {
    requestId: REQUEST_ID,
    title: 'Native run',
    mode: { kind: 'STANDALONE', hybridTarget: null },
    maxMembers: 3,
    maxSpawnDepth: 0,
    maxTotalTurns: 3,
    requiredVerifierQuorum: 1,
    allowWorkerAllMention: false,
    scope: {
      workspaceId,
      locationId: LOCATION_ID,
      locationRevision: parseLocationRevision(3),
      workspaceRevision: parseWorkspaceRevision(2),
      locator: 'repo',
    },
    forgeSessionId: SESSION_ID,
    baselineMemberId: MEMBER_ID,
  };
}

const addMemberRequest: AddSwarmMemberRequest = {
  memberId: MEMBER_ID,
  rosterName: 'coordinator',
  roleKind: 'coordinator',
  parentMemberId: null,
  workspaceMode: 'inherit',
  worktreePath: null,
  identity: {
    profileId: PROFILE_ID,
    participantId: MEMBER_ID,
    principal: { kind: 'trusted_stdio', id: '' },
  },
  initialChannels: ['main'],
};

const dispatchRequest: DispatchSwarmTurnRequest = {
  snapshotRequestId: REQUEST_ID,
  snapshotId: SNAPSHOT_ID,
  activityId: ACTIVITY_ID,
  defaultWorktreePath: '/tmp/native-run',
  leaseId: WRITER_LEASE_ID,
  leaseRevision: 7,
  leaseExpiresAtMs: 1700000600000,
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
  dispatchedAtMs: null,
  cleanExitOutputCommitOid: null,
  cleanExitOutputTreeBlake3Hex: null,
  forgeSessionId: SESSION_ID,
};

const forgeDispatchRequest: ForgeDispatchSwarmTurnRequest = {
  scope,
  writerLeaseId: WRITER_LEASE_ID,
  expectedLeaseRevision: 7,
  expectedForgeSessionId: SESSION_ID,
  snapshotRequestId: REQUEST_ID,
  snapshotId: SNAPSHOT_ID,
};

const writerLeaseRequest: ForgeWriterLeaseGetRequest = {
  scope,
  writerLeaseId: WRITER_LEASE_ID,
  expectedRevision: 7,
};

function captureFor(calls: readonly CapturedRequest[], suffix: string): CapturedRequest {
  const request = calls.find((entry) => entry.url.endsWith(suffix));
  if (request === undefined) {
    throw new Error(`Missing captured request ending with ${suffix}`);
  }
  return request;
}

describe('Native Swarm GatewayClient contracts', () => {
  it('sends typed profile, lease, create, add, and dispatch requests with their canonical auth and readbacks', async () => {
    const calls: CapturedRequest[] = [];
    const fakeFetch: typeof fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const headers = new Headers(init?.headers);
      const body = typeof init?.body === 'string' ? init.body : null;
      calls.push({ url, method: init?.method ?? 'GET', headers, body });

      let responseBody: unknown;
      if (url.endsWith('/orchestrations/profiles')) {
        responseBody = profileWire();
      } else if (url.endsWith('/forges/writer-leases/get')) {
        responseBody = writerLeaseEnvelope();
      } else if (url.endsWith('/swarms/forge-create')) {
        responseBody = forgeCreateResponseWire();
      } else if (url.endsWith(`/swarms/${RUN_ID}/members`)) {
        responseBody = memberWire();
      } else if (url.endsWith(`/swarms/${RUN_ID}/members/${MEMBER_ID}/turns/dispatch`)) {
        responseBody = receiptWire();
      } else if (url.endsWith(`/swarms/${RUN_ID}/members/${MEMBER_ID}/forge-dispatch`)) {
        responseBody = receiptWire();
      } else {
        return Promise.resolve(new Response('not found', { status: 404 }));
      }
      return Promise.resolve(new Response(JSON.stringify(responseBody), { status: 200 }));
    };

    const client = new GatewayClient({
      baseUrl: 'https://gateway.example.com',
      fetchImpl: fakeFetch,
      getAuth: () => ({ forgeToken: 'forge-token', orchestrationToken: 'orch-token' }),
    });

    const profile = await client.createProfile(
      {
        stableName: 'composer-codex-test',
        displayName: 'GPT 5.4 · high',
        preferredModel: 'gpt-5.4',
        preferredReasoning: 'high',
        baseCapabilities: [],
        executionPreference,
      },
      new AbortController().signal,
    );
    expect(profile.profile.executionPreference).toEqual(executionPreference);

    const lease = await client.readForgeWriterLease(writerLeaseRequest);
    expect(lease.found).toBe(true);
    if (!lease.found) {
      throw new Error('expected a writer lease readback');
    }
    expect(lease.owner_session_id).toBe(SESSION_ID);
    expect(lease.activity_id).toBe(ACTIVITY_ID);
    expect(lease.lease_until_ms).toBe(1700000600000);
    expect(lease.status).toBe('active');

    const created = await client.forgeCreateSwarmRun(WORKSPACE_ID, createSwarmRequest());
    expect(created.run.swarmRunId).toBe(RUN_ID);
    expect(created.mainChannel.channelId).toBe(CHANNEL_ID);
    expect(created.principal).toEqual({ kind: 'trusted_stdio', id: '' });

    const member = await client.addSwarmMember(WORKSPACE_ID, RUN_ID, addMemberRequest);
    expect(member.memberId).toBe(MEMBER_ID);

    const dispatched = await client.dispatchSwarmTurn(
      WORKSPACE_ID,
      RUN_ID,
      MEMBER_ID,
      dispatchRequest,
    );
    expect(dispatched.committedSnapshot.goalId).toBe(GOAL_ID);
    expect(dispatched.committedSnapshot.dagRevision).toBe(parseDagRevision(4));
    expect(dispatched.committedSnapshot.nodeId).toBe(NODE_ID);
    expect(dispatched.committedSnapshot.assignmentId).toBe(ASSIGNMENT_ID);
    expect(dispatched.committedSnapshot.attempt).toBe(2);
    expect(dispatched.committedSnapshot.resolvedModel).toBe('gpt-5.4');
    expect(dispatched.supervision.ledger.state.exitCode).toBe(0);
    expect(dispatched.disposition.kind).toBe('COMPLETED');

    const forgeDispatched = await client.dispatchForgeSwarmTurn(
      WORKSPACE_ID,
      RUN_ID,
      MEMBER_ID,
      forgeDispatchRequest,
    );
    expect(forgeDispatched.committedSnapshot.snapshotId).toBe(SNAPSHOT_ID);

    const profileCall = captureFor(calls, '/orchestrations/profiles');
    expect(parseJsonText(profileCall.body ?? '', 'test.profile.body')).toMatchObject({
      executionPreference,
    });
    const leaseCall = captureFor(calls, '/forges/writer-leases/get');
    expect(leaseCall.method).toBe('POST');
    expect(leaseCall.headers.get('authorization')).toBe('Bearer forge-token');
    expect(parseJsonText(leaseCall.body ?? '', 'test.lease.body')).toMatchObject({
      forge_api: 1,
      op: 'writer_lease.get',
      payload: {
        scope,
        writer_lease_id: WRITER_LEASE_ID,
        expected_revision: 7,
      },
    });

    const createCall = captureFor(calls, '/swarms/forge-create');
    expect(createCall.url).toBe(
      `https://gateway.example.com/orchestrations/workspaces/${WORKSPACE_ID}/swarms/forge-create`,
    );
    expect(createCall.headers.get('authorization')).toBe('Bearer orch-token');
    expect(parseJsonText(createCall.body ?? '', 'test.swarm.create.body')).toMatchObject({
      requestId: REQUEST_ID,
      baselineMemberId: MEMBER_ID,
      forgeSessionId: SESSION_ID,
      scope: {
        workspaceId: WORKSPACE_ID,
        locationId: LOCATION_ID,
      },
    });

    const addCall = captureFor(calls, `/swarms/${RUN_ID}/members`);
    expect(addCall.url).toBe(
      `https://gateway.example.com/orchestrations/workspaces/${WORKSPACE_ID}/swarms/${RUN_ID}/members`,
    );
    expect(parseJsonText(addCall.body ?? '', 'test.swarm.add.body')).toEqual(addMemberRequest);

    const dispatchCall = captureFor(calls, `/swarms/${RUN_ID}/members/${MEMBER_ID}/turns/dispatch`);
    expect(parseJsonText(dispatchCall.body ?? '', 'test.swarm.dispatch.body')).toEqual(dispatchRequest);
    const forgeDispatchCall = captureFor(
      calls,
      `/mixed/workspaces/${WORKSPACE_ID}/swarms/${RUN_ID}/members/${MEMBER_ID}/forge-dispatch`,
    );
    expect(forgeDispatchCall.headers.get('x-forge-authorization')).toBe('Bearer forge-token');
    expect(forgeDispatchCall.headers.get('x-orchestration-authorization')).toBe('Bearer orch-token');
    expect(parseJsonText(forgeDispatchCall.body ?? '', 'test.swarm.forgeDispatch.body')).toEqual(
      forgeDispatchRequest,
    );
  });

  it('rejects dispatch responses that escape workspace, run, member, snapshot, or activity correlations', () => {
    const expected = {
      workspaceId: WORKSPACE_ID,
      swarmRunId: RUN_ID,
      memberId: MEMBER_ID,
      snapshotId: SNAPSHOT_ID,
      activityId: ACTIVITY_ID,
    };
    expect(() =>
      decodeSwarmDispatchReceipt(receiptWire(), { ...expected, workspaceId: OTHER_WORKSPACE_ID }),
    ).toThrow(WireDecodeError);
    expect(() =>
      decodeSwarmDispatchReceipt(receiptWire(), {
        ...expected,
        swarmRunId: parseSwarmRunId('abababab-abab-4bab-8bab-abababababab'),
      }),
    ).toThrow(WireDecodeError);
    expect(() =>
      decodeSwarmDispatchReceipt(receiptWire(), { ...expected, memberId: OTHER_MEMBER_ID }),
    ).toThrow(WireDecodeError);
    expect(() =>
      decodeSwarmDispatchReceipt(receiptWire(), { ...expected, snapshotId: OTHER_SNAPSHOT_ID }),
    ).toThrow(WireDecodeError);
    expect(() =>
      decodeSwarmDispatchReceipt(receiptWire(), { ...expected, activityId: OTHER_ACTIVITY_ID }),
    ).toThrow(WireDecodeError);
    expect(() =>
      decodeSwarmDispatchReceipt(receiptWire({ assignmentId: OTHER_ASSIGNMENT_ID }), expected),
    ).toThrow(WireDecodeError);
  });

  it('rejects create and add-member readbacks that do not match the requested resource', () => {
    expect(() =>
      decodeForgeCreateSwarmRunResponse(forgeCreateResponseWire(), OTHER_WORKSPACE_ID),
    ).toThrow(WireDecodeError);
    expect(() =>
      decodeAddSwarmMemberResponse(memberWire(), {
        workspaceId: WORKSPACE_ID,
        swarmRunId: RUN_ID,
        memberId: OTHER_MEMBER_ID,
      }),
    ).toThrow(WireDecodeError);
  });

  it('rejects a writer lease readback whose revision or session owner changed', () => {
    expect(
      decodeForgeWriterLeaseGetEnvelope(
        { forge_api: 1, request_id: REQUEST_ID, ok: true, result: { found: false } },
        writerLeaseRequest,
      ),
    ).toEqual({ found: false });
    expect(() =>
      decodeForgeWriterLeaseGetEnvelope(writerLeaseEnvelope({ revision: 8 }), writerLeaseRequest),
    ).toThrow(WireDecodeError);
    expect(() =>
      decodeForgeWriterLeaseGetEnvelope(
        writerLeaseEnvelope({ owner_session_id: '15151515-1515-4151-8151-151515151515' }),
        writerLeaseRequest,
      ),
    ).toThrow(WireDecodeError);
  });

  it('rejects a Forge-create body scoped to a different workspace before sending it', async () => {
    let requestCount = 0;
    const client = new GatewayClient({
      fetchImpl: () => {
        requestCount += 1;
        return Promise.resolve(new Response('{}', { status: 200 }));
      },
    });
    await expect(
      client.forgeCreateSwarmRun(WORKSPACE_ID, createSwarmRequest(OTHER_WORKSPACE_ID)),
    ).rejects.toThrow(WireDecodeError);
    expect(requestCount).toBe(0);
  });

  it('decodes optional SwarmMember.executionPreference (object, null, omitted) and enforces getProfile identity correlation', async () => {
    const memberPref: ExecutionPreference = {
      cliEngine: 'agy',
      preferredModel: 'gemini-4-carbon',
      preferredReasoning: 'medium',
      capabilities: ['plan'],
      rolePromptDigestHex: null,
    };
    const expected = { workspaceId: WORKSPACE_ID, swarmRunId: RUN_ID, memberId: MEMBER_ID };
    const baseMember = memberWire();
    if (typeof baseMember !== 'object' || baseMember === null || Array.isArray(baseMember)) {
      throw new Error('expected member object');
    }

    const withPref = decodeAddSwarmMemberResponse(
      { ...baseMember, executionPreference: memberPref },
      expected,
    );
    expect(withPref.executionPreference).toEqual(memberPref);

    const withNull = decodeAddSwarmMemberResponse(
      { ...baseMember, executionPreference: null },
      expected,
    );
    expect(withNull.executionPreference).toBeNull();

    const omitted = decodeAddSwarmMemberResponse(baseMember, expected);
    expect(omitted.executionPreference).toBeUndefined();

    expect(() =>
      decodeAddSwarmMemberResponse(
        { ...baseMember, executionPreference: { ...memberPref, cliEngine: 'invalid' } },
        expected,
      ),
    ).toThrow(WireDecodeError);

    const requestedUrls: string[] = [];
    const OTHER_PROFILE_ID = parseProfileId('ffffffff-ffff-4fff-8fff-ffffffffffff');
    const client = new GatewayClient({
      baseUrl: 'https://gateway.example.com',
      fetchImpl: (input) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        requestedUrls.push(url);
        const body = {
          profileId: PROFILE_ID,
          requestId: REQUEST_ID,
          stableName: 'composer-agy-carbon-medium',
          displayName: 'gemini-4-carbon · medium',
          providerFamily: 'unbound',
          preferredModel: 'gemini-4-carbon',
          preferredReasoning: 'medium',
          baseCapabilities: [],
          lifecycleState: 'active',
          creationOrigin: 'user_manual',
          createdAtMs: 1700000000000,
          updatedAtMs: 1700000000000,
          lastUsedAtMs: null,
          revision: 1,
          executionPreference: memberPref,
        };
        return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
      },
    });

    const fetched = await client.getProfile(PROFILE_ID);
    expect(fetched.profileId).toBe(PROFILE_ID);
    expect(fetched.executionPreference).toEqual(memberPref);
    expect(requestedUrls[0]).toBe(`https://gateway.example.com/orchestrations/profiles/${PROFILE_ID}`);

    await expect(client.getProfile(OTHER_PROFILE_ID)).rejects.toThrow(WireDecodeError);
  });
});
