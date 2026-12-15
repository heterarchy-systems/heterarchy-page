import { describe, expect, it } from 'vitest';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { GatewayHttpError } from '../../src/renderer/api/gatewayErrors';
import { NativeOrganizationCommands } from '../../src/renderer/api/nativeOrganizationCommands';
import {
  decodeCreateNativeOrganizationResponse,
  decodeNativeOrganizationLedger,
  decodeNativeTeamMutationResponse,
  decodeProjectOrganization,
} from '../../src/renderer/api/nativeOrganizationDecoders';
import { nativeOrganizationFailureCode } from '../../src/renderer/api/nativeOrganizationWire';
import { WireDecodeError, expectRecord } from '../../src/shared/decode';
import { parseRequestId } from '../../src/shared/ids';
import {
  MEMBER_A_PARTICIPATION_ID,
  MEMBER_A_PROFILE_ID,
  MEMBER_B_PROFILE_ID,
  ORCH_PROFILE_ID,
  ORG_ID,
  PROJECT_ID,
  TEAM_ID,
  ledgerWire,
  memberWire,
  organizationTeamWire,
  organizationWire,
  projectOrganizationWire,
  teamMutationWire,
} from '../fixtures/nativeOrganizationWire';

interface SeenRequest {
  readonly method: string;
  readonly path: string;
  readonly auth: string | null;
  readonly forgeAuth: string | null;
  readonly body: unknown;
}

type Responder = (request: SeenRequest) => Response;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function makeClient(respond: Responder): { client: GatewayClient; seen: SeenRequest[] } {
  const seen: SeenRequest[] = [];
  const client = new GatewayClient({
    baseUrl: 'https://gateway.test',
    getAuth: () => ({ orchestrationToken: 'orch-token', forgeToken: 'forge-token' }),
    fetchImpl: (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const raw = init?.body;
      const request: SeenRequest = {
        method: init?.method ?? 'GET',
        path: new URL(url).pathname,
        auth: new Headers(init?.headers).get('authorization'),
        forgeAuth: new Headers(init?.headers).get('x-forge-authorization'),
        body: typeof raw === 'string' ? JSON.parse(raw) : undefined,
      };
      seen.push(request);
      return Promise.resolve(respond(request));
    },
  });
  return { client, seen };
}

describe('native organization decoders', () => {
  it('rejects an unknown leadership state, a missing key, and a non-v1.1 team state', () => {
    const unknownLeadership = ledgerWire({
      teams: [
        organizationTeamWire({
          entry: {
            leadership: {
              state: 'ELECTING',
              leaderParticipationId: null,
              leaderProfileId: null,
              revision: 1,
              basis: 'CREATED',
              updatedAtMs: 1,
            },
          },
        }),
      ],
    });
    expect(() => decodeNativeOrganizationLedger(unknownLeadership, ORG_ID)).toThrow(WireDecodeError);

    const missingCapacity = withoutKey(ledgerWire(), 'capacity');
    expect(() => decodeNativeOrganizationLedger(missingCapacity, ORG_ID)).toThrow(WireDecodeError);

    const memberWithoutRole = withoutKey(memberWire(MEMBER_A_PROFILE_ID, MEMBER_A_PARTICIPATION_ID, 'Sol', null), 'role');
    const missingRole = ledgerWire({
      teams: [organizationTeamWire({ entry: { members: [memberWithoutRole] } })],
    });
    expect(() => decodeNativeOrganizationLedger(missingRole, ORG_ID)).toThrow(WireDecodeError);

    const uppercaseTeamState = ledgerWire({ teams: [organizationTeamWire({ team: { state: 'ACTIVE' } })] });
    expect(() => decodeNativeOrganizationLedger(uppercaseTeamState, ORG_ID)).toThrow(WireDecodeError);
  });

  it('rejects leader ids that disagree with the leadership state and cross-organization teams', () => {
    const activeWithoutLeader = organizationTeamWire({
      entry: {
        leadership: {
          state: 'ACTIVE',
          leaderParticipationId: null,
          leaderProfileId: null,
          revision: 2,
          basis: 'MERIT_SELECTED',
          updatedAtMs: 1,
        },
      },
    });
    expect(() => decodeNativeTeamMutationResponse(teamMutationWire(activeWithoutLeader), ORG_ID, TEAM_ID)).toThrow(
      WireDecodeError,
    );

    const foreign = organizationTeamWire({ team: { workspaceId: '99999999-9999-4999-8999-999999999999' } });
    expect(() => decodeNativeOrganizationLedger(ledgerWire({ teams: [foreign] }), ORG_ID)).toThrow(WireDecodeError);
    expect(() => decodeNativeOrganizationLedger(ledgerWire(), TEAM_ID)).toThrow(WireDecodeError);
  });

  it('rejects a project read whose activity disagrees with its organization, and a fresh create that is not revision 1', () => {
    expect(decodeProjectOrganization(projectOrganizationWire(null), PROJECT_ID).organization).toBeNull();
    const activityWithoutOrganization = { ...projectOrganizationWire(null), activity: projectOrganizationWire().activity };
    expect(() => decodeProjectOrganization(activityWithoutOrganization, PROJECT_ID)).toThrow(WireDecodeError);

    const request = {
      requestId: parseRequestId('8c8c8c8c-8c8c-4c8c-8c8c-8c8c8c8c8c8c'),
      organizationId: ORG_ID,
      displayName: 'Platform',
      purpose: '',
      orchestratorProfileId: ORCH_PROFILE_ID,
    };
    const notFresh = { organization: organizationWire({ revision: 2 }), replayed: false };
    expect(() => decodeCreateNativeOrganizationResponse(notFresh, request)).toThrow(WireDecodeError);
    expect(decodeCreateNativeOrganizationResponse({ ...notFresh, replayed: true }, request).replayed).toBe(true);
  });
});

function withoutKey(record: Record<string, unknown>, key: string): Record<string, unknown> {
  return Object.fromEntries(Object.entries(record).filter(([k]) => k !== key));
}

function bodyField(request: SeenRequest | undefined, key: string): unknown {
  return expectRecord(request?.body, 'body')[key];
}

describe('GatewayClient native organization routes', () => {
  it('pins method, path, orchestration auth and the exact body of all seven routes, accepting 201', async () => {
    const { client, seen } = makeClient(({ path }) => {
      if (path.endsWith('/organization')) return json(projectOrganizationWire());
      if (path.endsWith('/organization/create')) return json({ organization: organizationWire(), replayed: false }, 201);
      if (path.endsWith('/ledger')) return json(ledgerWire());
      return json(teamMutationWire(), path.endsWith('/teams') ? 201 : 200);
    });
    const signal = new AbortController().signal;
    const requestId = parseRequestId('8c8c8c8c-8c8c-4c8c-8c8c-8c8c8c8c8c8c');

    await client.getProjectOrganization(PROJECT_ID, signal);
    await client.createProjectOrganization(
      PROJECT_ID,
      { requestId, organizationId: ORG_ID, displayName: 'Platform', purpose: '', orchestratorProfileId: ORCH_PROFILE_ID },
      signal,
    );
    await client.getNativeOrganizationLedger(ORG_ID, signal);
    await client.createNativeTeam(
      ORG_ID,
      {
        requestId,
        teamId: TEAM_ID,
        name: 'Review team',
        purpose: 'Review contracts',
        maxMembers: 4,
        members: [
          { profileId: MEMBER_A_PROFILE_ID, role: 'Reviewer' },
          { profileId: MEMBER_B_PROFILE_ID, role: null },
        ],
      },
      signal,
    );
    await client.mutateNativeTeam(ORG_ID, TEAM_ID, 'members/add', { requestId, expectedTeamRevision: 3, profileId: MEMBER_B_PROFILE_ID, role: null }, signal);
    await client.mutateNativeTeam(ORG_ID, TEAM_ID, 'members/remove', { requestId, expectedTeamRevision: 3, participationId: MEMBER_A_PARTICIPATION_ID }, signal);
    await client.mutateNativeTeam(ORG_ID, TEAM_ID, 'retire', { requestId, expectedTeamRevision: 3 }, signal);

    const teamBase = `/orchestrations/organizations/${ORG_ID}/teams/${TEAM_ID}`;
    expect(seen.map((r) => `${r.method} ${r.path}`)).toEqual([
      `GET /orchestrations/projects/${PROJECT_ID}/organization`,
      `POST /orchestrations/projects/${PROJECT_ID}/organization/create`,
      `GET /orchestrations/organizations/${ORG_ID}/ledger`,
      `POST /orchestrations/organizations/${ORG_ID}/teams`,
      `POST ${teamBase}/members/add`,
      `POST ${teamBase}/members/remove`,
      `POST ${teamBase}/retire`,
    ]);
    expect(seen.every((r) => r.auth === 'Bearer orch-token')).toBe(true);
    expect(seen.filter((r) => r.forgeAuth !== null).map((r) => [r.path, r.forgeAuth])).toEqual([
      [`/orchestrations/projects/${PROJECT_ID}/organization/create`, 'Bearer forge-token'],
    ]);
    expect(seen[1]?.body).toEqual({
      requestId,
      organizationId: ORG_ID,
      displayName: 'Platform',
      purpose: '',
      orchestratorProfileId: ORCH_PROFILE_ID,
    });
    expect(seen[3]?.body).toEqual({
      requestId,
      teamId: TEAM_ID,
      name: 'Review team',
      purpose: 'Review contracts',
      maxMembers: 4,
      members: [
        { profileId: MEMBER_A_PROFILE_ID, role: 'Reviewer', personaSkillId: null },
        { profileId: MEMBER_B_PROFILE_ID, role: null, personaSkillId: null },
      ],
    });
    expect(seen[4]?.body).toEqual({
      requestId,
      expectedTeamRevision: 3,
      profileId: MEMBER_B_PROFILE_ID,
      role: null,
      personaSkillId: null,
    });
    expect(seen[5]?.body).toEqual({ requestId, expectedTeamRevision: 3, participationId: MEMBER_A_PARTICIPATION_ID });
    expect(seen[6]?.body).toEqual({ requestId, expectedTeamRevision: 3 });
  });

  it('surfaces the passed-through failure code and status of a rejected mutation', async () => {
    const { client } = makeClient(() =>
      json({ code: 'ORG_TEAM_CAP_REACHED', message: 'team cap reached', retryable: false }, 409),
    );
    const failure: unknown = await client
      .mutateNativeTeam(ORG_ID, TEAM_ID, 'retire', { requestId: parseRequestId('8c8c8c8c-8c8c-4c8c-8c8c-8c8c8c8c8c8c'), expectedTeamRevision: 3 })
      .catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(GatewayHttpError);
    expect(nativeOrganizationFailureCode(failure)).toBe('ORG_TEAM_CAP_REACHED');
  });
});

describe('NativeOrganizationCommands retry identity', () => {
  it('reuses requestId and the client-chosen organizationId when the same submission is retried', async () => {
    let calls = 0;
    const { client, seen } = makeClient(({ body }) => {
      calls += 1;
      if (calls === 1) return json({ code: 'UPSTREAM_TIMEOUT', message: 'timeout', retryable: true }, 504);
      const organizationId = expectRecord(body, 'body').organizationId;
      return json({ organization: organizationWire({ organizationId }), replayed: calls === 2 });
    });
    const commands = new NativeOrganizationCommands(client);
    const input = { displayName: 'Platform', purpose: '', orchestratorProfileId: ORCH_PROFILE_ID };

    await expect(commands.createOrganization(PROJECT_ID, input)).rejects.toBeInstanceOf(GatewayHttpError);
    await commands.createOrganization(PROJECT_ID, input);
    await commands.createOrganization(PROJECT_ID, input);

    expect(seen[1]?.body).toEqual(seen[0]?.body);
    expect(bodyField(seen[2], 'requestId')).not.toBe(bodyField(seen[0], 'requestId'));
    expect(bodyField(seen[2], 'organizationId')).not.toBe(bodyField(seen[0], 'organizationId'));
  });

  it('starts a new attempt when the retried submission differs', async () => {
    let calls = 0;
    const { client, seen } = makeClient(() => {
      calls += 1;
      return calls === 1
        ? json({ code: 'STALE_TEAM_REVISION', message: 'stale', retryable: false }, 409)
        : json(teamMutationWire());
    });
    const commands = new NativeOrganizationCommands(client);

    await expect(commands.retireTeam(ORG_ID, TEAM_ID, { expectedTeamRevision: 3 })).rejects.toBeInstanceOf(GatewayHttpError);
    await commands.retireTeam(ORG_ID, TEAM_ID, { expectedTeamRevision: 4 });

    expect(bodyField(seen[1], 'expectedTeamRevision')).toBe(4);
    expect(bodyField(seen[1], 'requestId')).not.toBe(bodyField(seen[0], 'requestId'));
  });
});
