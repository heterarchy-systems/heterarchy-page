import { describe, expect, it } from 'vitest';
import { parseJsonText, WireDecodeError } from '../../src/shared/decode';
import {
  parseActivityId,
  parseDagRunId,
  parseDagRunMemberId,
  parseLocationId,
  parseLocationRevision,
  parseProfileId,
  parseRequestId,
  parseSnapshotId,
  parseWorkspaceId,
  parseWorkspaceRevision,
} from '../../src/shared/ids';
import {
  decodeDagRunInspection,
  decodeForgeWriterLeaseGetEnvelope,
} from '../../src/renderer/api/decoders';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import type {
  ExecutionPreference,
  ForgeWorkspaceScope,
  ForgeWriterLeaseGetRequest,
} from '../../src/renderer/api/types';

const WORKSPACE_ID = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
const RUN_ID = parseDagRunId('22222222-2222-4222-8222-222222222222');
const MEMBER_ID = parseDagRunMemberId('33333333-3333-4333-8333-333333333333');
const SNAPSHOT_ID = parseSnapshotId('77777777-7777-4777-8777-777777777777');
const ACTIVITY_ID = parseActivityId('88888888-8888-4888-8888-888888888888');
const PROFILE_ID = parseProfileId('99999999-9999-4999-8999-999999999999');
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

const writerLeaseRequest: ForgeWriterLeaseGetRequest = {
  scope,
  writerLeaseId: WRITER_LEASE_ID,
  expectedRevision: 7,
};

interface CapturedRequest {
  readonly url: string;
  readonly method: string;
  readonly headers: Headers;
  readonly body: string | null;
}

function runWire(): unknown {
  return {
    dagRunId: RUN_ID,
    workspaceId: WORKSPACE_ID,
    title: 'Native DAG run',
    state: 'ACTIVE',
    maxMembers: 3,
    maxSpawnDepth: 0,
    maxTotalTurns: 3,
    totalTurnsUsed: 0,
    requiredVerifierQuorum: 1,
    baselineCommitOid: 'a'.repeat(40),
    baselineTreeBlake3Hex: 'b'.repeat(64),
    convergedCommitOid: null,
    convergedTreeBlake3Hex: null,
    convergedDiffDigestHex: null,
    settlementRequestId: null,
    revision: 1,
    createdAtMs: 1700000000000,
    updatedAtMs: 1700000000000,
    replayed: false,
  };
}

function memberWire(): Record<string, unknown> {
  return {
    memberId: MEMBER_ID,
    dagRunId: RUN_ID,
    workspaceId: WORKSPACE_ID,
    rosterName: 'coordinator',
    roleKind: 'COORDINATOR',
    parentMemberId: null,
    spawnDepth: 0,
    workspaceMode: 'INHERIT',
    worktreePath: null,
    memberState: 'WAITING',
    identity: {
      profileId: PROFILE_ID,
      participantId: MEMBER_ID,
      principal: { kind: 'trusted_stdio', id: '' },
    },
    committedSeenSeq: 0,
    inflightTargetSeq: 1,
    activeSnapshotId: SNAPSHOT_ID,
    attemptEpoch: 1,
    turnsUsed: 0,
    lastOutputCommitOid: null,
    lastOutputTreeBlake3Hex: null,
    createdAtMs: 1700000000000,
    updatedAtMs: 1700000000000,
  };
}

function inspectionWire(member: Record<string, unknown>): unknown {
  return {
    run: runWire(),
    members: [member],
    verificationPanel: null,
    verdicts: [],
    acceptanceCriteria: [],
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

function captureFor(calls: readonly CapturedRequest[], suffix: string): CapturedRequest {
  const request = calls.find((entry) => entry.url.endsWith(suffix));
  if (request === undefined) {
    throw new Error(`Missing captured request ending with ${suffix}`);
  }
  return request;
}

describe('DAG-run GatewayClient contracts', () => {
  it('sends typed profile and writer-lease requests with canonical auth and readbacks', async () => {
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

  it('decodes optional DagRunMember.executionPreference (object, null, omitted) and enforces getProfile identity correlation', async () => {
    const memberPref: ExecutionPreference = {
      cliEngine: 'agy',
      preferredModel: 'gemini-4-carbon',
      preferredReasoning: 'medium',
      capabilities: ['plan'],
      rolePromptDigestHex: null,
    };
    const baseMember = memberWire();

    const withPref = decodeDagRunInspection(
      inspectionWire({ ...baseMember, executionPreference: memberPref }),
    );
    expect(withPref.members[0]?.executionPreference).toEqual(memberPref);

    const withNull = decodeDagRunInspection(
      inspectionWire({ ...baseMember, executionPreference: null }),
    );
    expect(withNull.members[0]?.executionPreference).toBeNull();

    const omitted = decodeDagRunInspection(inspectionWire(baseMember));
    expect(omitted.members[0]?.executionPreference).toBeUndefined();

    expect(() =>
      decodeDagRunInspection(
        inspectionWire({ ...baseMember, executionPreference: { ...memberPref, cliEngine: 'invalid' } }),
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
