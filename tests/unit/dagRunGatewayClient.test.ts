import { describe, expect, it } from 'vitest';
import { parseJsonText, WireDecodeError } from '../../src/shared/decode';
import {
  parseDagRunId,
  parseDagRunMemberId,
  parseProfileId,
  parseRequestId,
  parseSnapshotId,
  parseWorkspaceId,
} from '../../src/shared/ids';
import {
  decodeDagRunInspection,
} from '../../src/renderer/api/decoders';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import type {
  ExecutionPreference,
} from '../../src/renderer/api/types';

const WORKSPACE_ID = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
const RUN_ID = parseDagRunId('22222222-2222-4222-8222-222222222222');
const MEMBER_ID = parseDagRunMemberId('33333333-3333-4333-8333-333333333333');
const SNAPSHOT_ID = parseSnapshotId('77777777-7777-4777-8777-777777777777');
const PROFILE_ID = parseProfileId('99999999-9999-4999-8999-999999999999');
const REQUEST_ID = parseRequestId('ffffffff-ffff-4fff-8fff-ffffffffffff');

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
  it('sends a typed profile request with canonical readback', async () => {
    const calls: CapturedRequest[] = [];
    const fakeFetch: typeof fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const headers = new Headers(init?.headers);
      const body = typeof init?.body === 'string' ? init.body : null;
      calls.push({ url, method: init?.method ?? 'GET', headers, body });

      return Promise.resolve(
        url.endsWith('/orchestrations/profiles')
          ? new Response(JSON.stringify(profileWire()), { status: 200 })
          : new Response('not found', { status: 404 }),
      );
    };

    const client = new GatewayClient({
      baseUrl: 'https://gateway.example.com',
      fetchImpl: fakeFetch,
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

    const profileCall = captureFor(calls, '/orchestrations/profiles');
    expect(parseJsonText(profileCall.body ?? '', 'test.profile.body')).toMatchObject({
      executionPreference,
    });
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
