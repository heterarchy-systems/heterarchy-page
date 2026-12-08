import { describe, expect, it } from 'vitest';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { GatewayHttpError } from '../../src/renderer/api/gatewayErrors';
import {
  OrganizationMissionCommands,
  type OrganizationMissionCommandClient,
  type PublishPlanInput,
} from '../../src/renderer/api/organizationMissionCommands';
import {
  decodeOrganizationMissionDetail,
  decodeOrganizationMissionMutation,
} from '../../src/renderer/api/organizationMissionDecoders';
import type { MissionCommand } from '../../src/renderer/api/organizationMissionTypes';
import { WireDecodeError } from '../../src/shared/decode';
import { parseRequestId } from '../../src/shared/ids';
import {
  MEMBER_A_PARTICIPATION_ID,
  MEMBER_B_PARTICIPATION_ID,
  ORG_ID,
  TEAM_ID,
} from '../fixtures/nativeOrganizationWire';
import {
  DISPOSITION_ID,
  MISSION_ID,
  OBLIGATION_A_ID,
  PLAN_ID,
  missionListWire,
  missionMutationWire,
  missionWire,
  obligationWire,
  planWire,
  summaryWire,
} from '../fixtures/organizationMissionWire';

interface SeenRequest {
  readonly method: string;
  readonly path: string;
  readonly auth: string | null;
  readonly body: unknown;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function makeClient(respond: (request: SeenRequest) => Response): { client: GatewayClient; seen: SeenRequest[] } {
  const seen: SeenRequest[] = [];
  const client = new GatewayClient({
    baseUrl: 'https://gateway.test',
    getAuth: () => ({ orchestrationToken: 'orch-token' }),
    fetchImpl: (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const raw = init?.body;
      const request: SeenRequest = {
        method: init?.method ?? 'GET',
        path: new URL(url).pathname,
        auth: new Headers(init?.headers).get('authorization'),
        body: typeof raw === 'string' ? JSON.parse(raw) : undefined,
      };
      seen.push(request);
      return Promise.resolve(respond(request));
    },
  });
  return { client, seen };
}

const P = `/orchestrations/organizations/${ORG_ID}/teams/${TEAM_ID}/missions`;
const M = `${P}/${MISSION_ID}`;
const RID = parseRequestId('8c8c8c8c-8c8c-4c8c-8c8c-8c8c8c8c8c8c');
const NEW_ID = '7a7a7a7a-7a7a-4a7a-8a7a-7a7a7a7a7a7a';

/** Every POST with its exact expected path and body. */
const ROUTES: readonly { readonly command: MissionCommand; readonly path: string; readonly body: unknown }[] = [
  {
    command: { route: 'create', body: { requestId: RID, missionId: MISSION_ID, purpose: 'Parser rewrite' } },
    path: `${P}/create`,
    body: { requestId: RID, missionId: MISSION_ID, purpose: 'Parser rewrite' },
  },
  { command: { route: 'close', missionId: MISSION_ID, body: { requestId: RID } }, path: `${M}/close`, body: { requestId: RID } },
  {
    command: {
      route: 'plan/publish',
      missionId: MISSION_ID,
      body: {
        requestId: RID,
        planId: PLAN_ID,
        expectedPlanRevision: 0,
        t1SubmissionCutoffMs: 1_000,
        t2CheckpointMs: 2_000,
        candidateParticipationIds: [],
        obligations: [{ obligationId: OBLIGATION_A_ID, assigneeParticipationId: MEMBER_A_PARTICIPATION_ID, weight: 1_000_000, acceptanceCriteria: 'Ship' }],
      },
    },
    path: `${M}/plan/publish`,
    body: {
      requestId: RID,
      planId: PLAN_ID,
      expectedPlanRevision: 0,
      t1SubmissionCutoffMs: 1_000,
      t2CheckpointMs: 2_000,
      candidateParticipationIds: [],
      obligations: [{ obligationId: OBLIGATION_A_ID, assigneeParticipationId: MEMBER_A_PARTICIPATION_ID, weight: 1_000_000, acceptanceCriteria: 'Ship' }],
    },
  },
  {
    command: { route: 'plan/start', missionId: MISSION_ID, body: { requestId: RID, expectedPlanRevision: 2 } },
    path: `${M}/plan/start`,
    body: { requestId: RID, expectedPlanRevision: 2 },
  },
  {
    command: {
      route: 'submissions/record',
      missionId: MISSION_ID,
      body: { requestId: RID, submissionId: NEW_ID, obligationId: OBLIGATION_A_ID, summary: 'Done', dagRunId: null },
    },
    path: `${M}/submissions/record`,
    body: { requestId: RID, submissionId: NEW_ID, obligationId: OBLIGATION_A_ID, summary: 'Done', dagRunId: null },
  },
  {
    command: {
      route: 'verdicts/record',
      missionId: MISSION_ID,
      body: {
        requestId: RID,
        verdictId: NEW_ID,
        obligationId: OBLIGATION_A_ID,
        expectedVerdictSequence: 0,
        verdict: 'CONFIRMED_UNFULFILLED',
        submissionId: null,
        verifierParticipationId: MEMBER_B_PARTICIPATION_ID,
        rationale: 'Nothing delivered',
      },
    },
    path: `${M}/verdicts/record`,
    body: {
      requestId: RID,
      verdictId: NEW_ID,
      obligationId: OBLIGATION_A_ID,
      expectedVerdictSequence: 0,
      verdict: 'CONFIRMED_UNFULFILLED',
      submissionId: null,
      verifierParticipationId: MEMBER_B_PARTICIPATION_ID,
      rationale: 'Nothing delivered',
    },
  },
  {
    command: {
      route: 'candidates/responses/record',
      missionId: MISSION_ID,
      participationId: MEMBER_A_PARTICIPATION_ID,
      body: { requestId: RID, response: 'DECLINED' },
    },
    path: `${M}/candidates/${MEMBER_A_PARTICIPATION_ID}/responses/record`,
    body: { requestId: RID, response: 'DECLINED' },
  },
  {
    command: {
      route: 'candidates/evidence/record',
      missionId: MISSION_ID,
      participationId: MEMBER_A_PARTICIPATION_ID,
      body: { requestId: RID, evidenceId: NEW_ID, kind: 'QUALIFICATION', summary: 'Certified', submissionId: null, dagRunId: null },
    },
    path: `${M}/candidates/${MEMBER_A_PARTICIPATION_ID}/evidence/record`,
    body: { requestId: RID, evidenceId: NEW_ID, kind: 'QUALIFICATION', summary: 'Certified', submissionId: null, dagRunId: null },
  },
  {
    command: {
      route: 'dispositions/evaluate',
      missionId: MISSION_ID,
      body: { requestId: RID, dispositionId: DISPOSITION_ID, expectedFactRevision: 4, expectedLeadershipRevision: 1, revalidatedEligibleCandidateIds: null },
    },
    path: `${M}/dispositions/evaluate`,
    body: { requestId: RID, dispositionId: DISPOSITION_ID, expectedFactRevision: 4, expectedLeadershipRevision: 1, revalidatedEligibleCandidateIds: null },
  },
  {
    command: {
      route: 'dispositions/evaluate',
      missionId: MISSION_ID,
      body: { requestId: RID, dispositionId: DISPOSITION_ID, expectedFactRevision: 4, expectedLeadershipRevision: 1, revalidatedEligibleCandidateIds: [] },
    },
    path: `${M}/dispositions/evaluate`,
    body: { requestId: RID, dispositionId: DISPOSITION_ID, expectedFactRevision: 4, expectedLeadershipRevision: 1, revalidatedEligibleCandidateIds: [] },
  },
  {
    command: {
      route: 'dispositions/replan',
      missionId: MISSION_ID,
      body: { requestId: RID, dispositionId: DISPOSITION_ID, expectedFactRevision: 4, reason: 'Scope changed' },
    },
    path: `${M}/dispositions/replan`,
    body: { requestId: RID, dispositionId: DISPOSITION_ID, expectedFactRevision: 4, reason: 'Scope changed' },
  },
];

describe('GatewayClient organization mission routes', () => {
  it('pins method, path, orchestration auth and the exact body of the ten POSTs and the two GETs', async () => {
    const { client, seen } = makeClient(({ method, path }) => {
      if (method === 'GET') return json(path === P ? missionListWire([summaryWire()]) : { mission: missionWire() });
      return json(missionMutationWire(missionWire()), 201);
    });
    const list = await client.listOrganizationMissions(ORG_ID, TEAM_ID);
    const mission = await client.getOrganizationMission(ORG_ID, TEAM_ID, MISSION_ID);
    expect(list.missions).toHaveLength(1);
    expect(mission.plan?.obligations[0]?.weight).toBe(3);
    for (const route of ROUTES) await client.sendOrganizationMissionCommand(ORG_ID, TEAM_ID, route.command);

    expect(seen.map(({ method, path }) => `${method} ${path}`)).toEqual([
      `GET ${P}`,
      `GET ${M}`,
      ...ROUTES.map((route) => `POST ${route.path}`),
    ]);
    expect(seen.every((request) => request.auth === 'Bearer orch-token')).toBe(true);
    expect(seen.slice(2).map((request) => request.body)).toEqual(ROUTES.map((route) => route.body));
  });

  it('refuses a non-integer or out-of-range weight before sending', async () => {
    const { client, seen } = makeClient(() => json(missionMutationWire(missionWire())));
    const publish = ROUTES[2]?.command;
    if (publish?.route !== 'plan/publish') throw new Error('fixture order');
    for (const weight of [0, 1.5, 1_000_001]) {
      const obligations = publish.body.obligations.map((obligation) => ({ ...obligation, weight }));
      const command: MissionCommand = { ...publish, body: { ...publish.body, obligations } };
      await expect(client.sendOrganizationMissionCommand(ORG_ID, TEAM_ID, command)).rejects.toThrow(RangeError);
    }
    expect(seen).toHaveLength(0);
  });
});

describe('organization mission decoders', () => {
  it('rejects an unknown enum value, a missing key, and a mission of another team', () => {
    const scope = { organizationId: ORG_ID, teamId: TEAM_ID, missionId: MISSION_ID };
    const unknownStatus = missionWire({ plan: planWire({ obligations: [obligationWire({ status: 'WAIVED' })] }) });
    expect(() => decodeOrganizationMissionDetail({ mission: unknownStatus }, scope)).toThrow(WireDecodeError);

    const plan = planWire();
    delete plan.factRevision;
    expect(() => decodeOrganizationMissionDetail({ mission: missionWire({ plan }) }, scope)).toThrow(WireDecodeError);

    const otherTeam = missionWire({ teamId: '99999999-9999-4999-8999-999999999999' });
    expect(() => decodeOrganizationMissionMutation(missionMutationWire(otherTeam), scope)).toThrow(WireDecodeError);
  });

  it('rejects an accepted verdict without a cited submission', () => {
    const verdict = { verdictId: '1c1c1c1c-1c1c-4c1c-8c1c-2c2c2c2c2c2c', sequence: 1, verdict: 'ACCEPTED', submissionId: null, verifierParticipationId: MEMBER_B_PARTICIPATION_ID, verifierProfileId: MEMBER_B_PARTICIPATION_ID, rationale: 'ok', recordedAtMs: 1 };
    const mission = missionWire({ plan: planWire({ obligations: [obligationWire({ verdicts: [verdict], verdictSequence: 1 })] }) });
    expect(() => decodeOrganizationMissionDetail({ mission }, { organizationId: ORG_ID, teamId: TEAM_ID })).toThrow(WireDecodeError);
  });
});

function recordingClient(failures: Error[]): { client: OrganizationMissionCommandClient; sent: MissionCommand[] } {
  const sent: MissionCommand[] = [];
  const decoded = decodeOrganizationMissionMutation(missionMutationWire(missionWire()), { organizationId: ORG_ID, teamId: TEAM_ID });
  const client: OrganizationMissionCommandClient = {
    sendOrganizationMissionCommand: (_org, _team, command) => {
      sent.push(command);
      const failure = failures.shift();
      return failure === undefined ? Promise.resolve(decoded) : Promise.reject(failure);
    },
  };
  return { client, sent };
}

const SCOPE = { organizationId: ORG_ID, teamId: TEAM_ID };
const unconfirmed = (): GatewayHttpError => new GatewayHttpError(503, 'COMMITTED_BUT_UNCONFIRMED', 'unknown commit');
const PUBLISH: PublishPlanInput = {
  planId: null,
  expectedPlanRevision: 0,
  t1SubmissionCutoffMs: 1_000,
  t2CheckpointMs: 2_000,
  candidateParticipationIds: [],
  obligations: [
    { assigneeParticipationId: MEMBER_A_PARTICIPATION_ID, weight: 3, acceptanceCriteria: 'Ship' },
    { assigneeParticipationId: MEMBER_B_PARTICIPATION_ID, weight: 2, acceptanceCriteria: 'Review' },
  ],
};

function publishIds(command: MissionCommand | undefined): readonly string[] {
  if (command?.route !== 'plan/publish') throw new Error('expected a publish');
  return [command.body.requestId, command.body.planId, ...command.body.obligations.map((o) => o.obligationId)];
}

describe('OrganizationMissionCommands retry identity', () => {
  it('reuses requestId and every client id after COMMITTED_BUT_UNCONFIRMED, and starts fresh once confirmed', async () => {
    const { client, sent } = recordingClient([unconfirmed()]);
    const commands = new OrganizationMissionCommands(client);
    await expect(commands.publishPlan(SCOPE, MISSION_ID, PUBLISH)).rejects.toThrow(GatewayHttpError);
    await commands.publishPlan(SCOPE, MISSION_ID, PUBLISH);
    await commands.publishPlan(SCOPE, MISSION_ID, PUBLISH);

    const [first, retry, afterSuccess] = sent.map(publishIds);
    expect(retry).toEqual(first);
    expect(new Set(first).size).toBe(4);
    expect(afterSuccess?.some((id) => first?.includes(id))).toBe(false);
  });

  it('keeps an existing planId, and gives a changed input or REQUEST_ID_REUSED a fresh attempt', async () => {
    const reused = new GatewayHttpError(409, 'REQUEST_ID_REUSED', 'different payload');
    const { client, sent } = recordingClient([unconfirmed(), unconfirmed(), reused]);
    const commands = new OrganizationMissionCommands(client);
    const input = { ...PUBLISH, planId: PLAN_ID, expectedPlanRevision: 1 };
    await expect(commands.publishPlan(SCOPE, MISSION_ID, input)).rejects.toThrow(GatewayHttpError);
    const changed: PublishPlanInput = {
      ...input,
      obligations: [
        { assigneeParticipationId: MEMBER_A_PARTICIPATION_ID, weight: 4, acceptanceCriteria: 'Ship' },
        { assigneeParticipationId: MEMBER_B_PARTICIPATION_ID, weight: 2, acceptanceCriteria: 'Review' },
      ],
    };
    await expect(commands.publishPlan(SCOPE, MISSION_ID, changed)).rejects.toThrow(GatewayHttpError);
    await expect(commands.publishPlan(SCOPE, MISSION_ID, changed)).rejects.toThrow(GatewayHttpError);
    await commands.publishPlan(SCOPE, MISSION_ID, changed);

    const ids = sent.map(publishIds);
    expect(ids.every((attempt) => attempt[1] === PLAN_ID)).toBe(true);
    expect(ids[1]?.[0]).not.toBe(ids[0]?.[0]);
    expect(ids[1]?.[2]).not.toBe(ids[0]?.[2]);
    expect(ids[2]).toEqual(ids[1]);
    expect(ids[3]?.[0]).not.toBe(ids[2]?.[0]);
  });

  it('replays a submission with the same submissionId after an unconfirmed commit', async () => {
    const { client, sent } = recordingClient([unconfirmed()]);
    const commands = new OrganizationMissionCommands(client);
    const input = { obligationId: OBLIGATION_A_ID, summary: 'Done', dagRunId: null };
    await expect(commands.recordSubmission(SCOPE, MISSION_ID, input)).rejects.toThrow(GatewayHttpError);
    await commands.recordSubmission(SCOPE, MISSION_ID, input);
    const bodies = sent.map((command) => (command.route === 'submissions/record' ? command.body : null));
    expect(bodies[0]).not.toBeNull();
    expect(bodies[1]).toEqual(bodies[0]);
  });
});
