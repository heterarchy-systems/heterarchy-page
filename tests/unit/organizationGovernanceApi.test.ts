import { describe, expect, it } from 'vitest';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { GatewayHttpError } from '../../src/renderer/api/gatewayErrors';
import type { NativeTeamLeadership, NativeTeamLeadershipBasis } from '../../src/renderer/api/nativeOrganizationTypes';
import {
  decodeOrganizationGovernanceMutation,
  decodeOrganizationMotionDetail,
  decodeOrganizationTeamGovernance,
} from '../../src/renderer/api/organizationGovernanceDecoders';
import type { OrganizationTeamGovernanceState } from '../../src/renderer/api/organizationGovernanceTypes';
import { isGovernanceDriftFailure } from '../../src/renderer/api/organizationGovernanceWire';
import { describeGovernanceError } from '../../src/renderer/components/center/governance/governanceErrors';
import { governanceAvailability, pendingVoters } from '../../src/renderer/components/center/governance/governanceRules';
import { i18n } from '../../src/renderer/i18n';
import { WireDecodeError } from '../../src/shared/decode';
import { parseRequestId } from '../../src/shared/ids';
import { MEMBER_A_PARTICIPATION_ID, MEMBER_B_PARTICIPATION_ID, ORG_ID, TEAM_ID } from '../fixtures/nativeOrganizationWire';
import { MEMBER_C_PARTICIPATION_ID } from '../fixtures/organizationMissionWire';
import {
  DEADLINE,
  MOTION_ID,
  MEMBER_E_PARTICIPATION_ID,
  governanceMutationWire,
  governanceWire,
  motionSummaryWire,
  openRecallWire,
  rosterWire,
  voidedElectionWire,
} from '../fixtures/organizationGovernanceWire';

const SCOPE = { organizationId: ORG_ID, teamId: TEAM_ID, motionId: MOTION_ID };
const G = `/orchestrations/organizations/${ORG_ID}/teams/${TEAM_ID}/governance`;
const t = i18n.t.bind(i18n);

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

describe('GatewayClient governance routes', () => {
  it('pins method, path and the exact body of the four POSTs and the two GETs', async () => {
    const seen: { method: string; path: string; body: unknown }[] = [];
    const client = new GatewayClient({
      baseUrl: 'https://gateway.test',
      getAuth: () => ({ orchestrationToken: 'orch-token' }),
      fetchImpl: (input, init) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const method = init?.method ?? 'GET';
        const path = new URL(url).pathname;
        seen.push({ method, path, body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined });
        if (method === 'GET') return Promise.resolve(json(path === G ? governanceWire() : { motion: openRecallWire() }));
        return Promise.resolve(json(governanceMutationWire(openRecallWire()), 201));
      },
    });
    const RID = parseRequestId('8c8c8c8c-8c8c-4c8c-8c8c-8c8c8c8c8c8c');
    await client.getOrganizationTeamGovernance(ORG_ID, TEAM_ID);
    await client.getOrganizationMotion(ORG_ID, TEAM_ID, MOTION_ID);
    await client.sendOrganizationGovernanceCommand(ORG_ID, TEAM_ID, {
      route: 'recalls/open',
      body: { requestId: RID, motionId: MOTION_ID, expectedLeadershipRevision: 2 },
    });
    await client.sendOrganizationGovernanceCommand(ORG_ID, TEAM_ID, {
      route: 'successor-elections/open',
      body: { requestId: RID, motionId: MOTION_ID, expectedLeadershipRevision: 3, nomineeParticipationId: MEMBER_B_PARTICIPATION_ID },
    });
    await client.sendOrganizationGovernanceCommand(ORG_ID, TEAM_ID, {
      route: 'ballots/record',
      motionId: MOTION_ID,
      body: { requestId: RID, voterParticipationId: MEMBER_B_PARTICIPATION_ID, choice: 'ABSTAIN' },
    });
    await client.sendOrganizationGovernanceCommand(ORG_ID, TEAM_ID, {
      route: 'close',
      motionId: MOTION_ID,
      body: { requestId: RID, expectedLeadershipRevision: 2 },
    });

    expect(seen).toEqual([
      { method: 'GET', path: G, body: undefined },
      { method: 'GET', path: `${G}/motions/${MOTION_ID}`, body: undefined },
      { method: 'POST', path: `${G}/recalls/open`, body: { requestId: RID, motionId: MOTION_ID, expectedLeadershipRevision: 2 } },
      {
        method: 'POST',
        path: `${G}/successor-elections/open`,
        body: { requestId: RID, motionId: MOTION_ID, expectedLeadershipRevision: 3, nomineeParticipationId: MEMBER_B_PARTICIPATION_ID },
      },
      {
        method: 'POST',
        path: `${G}/motions/${MOTION_ID}/ballots/record`,
        body: { requestId: RID, voterParticipationId: MEMBER_B_PARTICIPATION_ID, choice: 'ABSTAIN' },
      },
      { method: 'POST', path: `${G}/motions/${MOTION_ID}/close`, body: { requestId: RID, expectedLeadershipRevision: 2 } },
    ]);
  });
});

describe('organization governance decoders', () => {
  it('decodes a full open recall with its roster, performance figures and ballots', () => {
    const motion = decodeOrganizationMotionDetail({ motion: openRecallWire() }, SCOPE);
    expect(motion.deadlineAtMs).toBe(DEADLINE);
    expect(motion.roster.map((entry) => entry.eligibility)).toEqual([
      'EXCLUDED_INCUMBENT',
      'TENURE',
      'FINALIZED_PERFORMANCE',
      'INELIGIBLE',
      'TENURE',
    ]);
    expect(motion.roster[2]).toMatchObject({ acceptedWeight: 31, obligationWeight: 100 });
    expect(motion.ballots[0]?.choice).toBe('YES');

    for (const broken of [
      openRecallWire({ outcome: 'RECALLED' }),
      openRecallWire({ nomineeParticipationId: MEMBER_B_PARTICIPATION_ID }),
      openRecallWire({ roster: [rosterWire(MEMBER_B_PARTICIPATION_ID, MEMBER_B_PARTICIPATION_ID, { eligibility: 'FINALIZED_PERFORMANCE' })] }),
      openRecallWire({ ballots: [{ voterParticipationId: MEMBER_B_PARTICIPATION_ID, voterProfileId: MEMBER_B_PARTICIPATION_ID, sequence: 1, choice: 'MAYBE', recordedAtMs: 1 }] }),
      openRecallWire({ teamId: '99999999-9999-4999-8999-999999999999' }),
    ]) {
      expect(() => decodeOrganizationMotionDetail({ motion: broken }, SCOPE)).toThrow(WireDecodeError);
    }
  });

  it('decodes a voided election without a tally, and rejects closed shapes that break the contract', () => {
    const decoded = decodeOrganizationGovernanceMutation(governanceMutationWire(voidedElectionWire()), SCOPE);
    expect(decoded.motion).toMatchObject({ state: 'CLOSED', outcome: 'VOIDED', voidReason: 'NOMINEE_LEFT', tally: null });

    const tally = { yesCount: 1, noCount: 0, abstainCount: 0, absentCount: 1 };
    for (const broken of [
      voidedElectionWire({ tally }),
      voidedElectionWire({ outcome: 'NOT_ELECTED', voidReason: null, tally: { ...tally, absentCount: 2 } }),
      voidedElectionWire({ outcome: 'RECALLED', voidReason: null, tally }),
      voidedElectionWire({ voidReason: null }),
    ]) {
      expect(() => decodeOrganizationGovernanceMutation(governanceMutationWire(broken), SCOPE)).toThrow(WireDecodeError);
    }
    const counted = voidedElectionWire({ outcome: 'NOT_ELECTED', voidReason: null, tally });
    expect(decodeOrganizationGovernanceMutation(governanceMutationWire(counted), SCOPE).motion.tally).toEqual(tally);
  });

  it('decodes a governance read with no open motion, and rejects a closed motion reported as open', () => {
    const read = decodeOrganizationTeamGovernance(governanceWire(), TEAM_ID);
    expect(read.governance).toEqual({ openMotion: null, recallLockedUntilMs: null });

    const closedAsOpen = governanceWire({ governance: { openMotion: motionSummaryWire({ state: 'CLOSED' }), recallLockedUntilMs: null } });
    expect(() => decodeOrganizationTeamGovernance(closedAsOpen, TEAM_ID)).toThrow(WireDecodeError);
    expect(() => decodeOrganizationTeamGovernance(governanceWire({ governance: { openMotion: null } }), TEAM_ID)).toThrow(WireDecodeError);
  });
});

function leadership(state: 'ACTIVE' | 'LEADERLESS', basis: NativeTeamLeadershipBasis): NativeTeamLeadership {
  const leader = state === 'ACTIVE' ? MEMBER_A_PARTICIPATION_ID : null;
  return { state, basis, leaderParticipationId: leader, leaderProfileId: leader, revision: 3, updatedAtMs: 1 };
}

describe('governance applicability', () => {
  const idle: OrganizationTeamGovernanceState = { openMotion: null, recallLockedUntilMs: null };
  const NOW = 10_000;

  it('offers a recall for an active leader, an election after a recall or a departure, and nothing for a never-led team', () => {
    expect(governanceAvailability(leadership('ACTIVE', 'MERIT_SELECTED'), idle, NOW).kind).toBe('recall');
    expect(governanceAvailability(leadership('LEADERLESS', 'RECALLED'), idle, NOW).kind).toBe('election');
    expect(governanceAvailability(leadership('LEADERLESS', 'VACATED'), idle, NOW).kind).toBe('election');
    expect(governanceAvailability(leadership('LEADERLESS', 'CREATED'), idle, NOW).kind).toBe('neverLed');
  });

  it('blocks a recall until the lockout ends, and offers nothing new while a motion is open', () => {
    const locked = { openMotion: null, recallLockedUntilMs: NOW + 1 };
    expect(governanceAvailability(leadership('ACTIVE', 'MERIT_SELECTED'), locked, NOW)).toEqual({ kind: 'recallLocked', untilMs: NOW + 1 });
    expect(governanceAvailability(leadership('ACTIVE', 'MERIT_SELECTED'), locked, NOW + 1).kind).toBe('recall');
    const open = decodeOrganizationTeamGovernance(governanceWire({ governance: { openMotion: motionSummaryWire(), recallLockedUntilMs: null } }), TEAM_ID);
    expect(governanceAvailability(leadership('LEADERLESS', 'RECALLED'), open.governance, NOW).kind).toBe('motionOpen');
  });
});

describe('eligible voters', () => {
  it('leaves out the excluded incumbent, the ineligible, those who already voted and those who left', () => {
    const motion = decodeOrganizationMotionDetail({ motion: openRecallWire() }, SCOPE);
    expect(pendingVoters(motion).map((entry) => entry.participationId)).toEqual([MEMBER_C_PARTICIPATION_ID]);
    expect(motion.roster.some((entry) => entry.participationId === MEMBER_E_PARTICIPATION_ID && !entry.joined)).toBe(true);
  });
});

describe('governance failure mapping', () => {
  it('maps a stale leadership revision to its own message and to a reload, but not a plain deadline refusal', () => {
    const stale = new GatewayHttpError(409, 'STALE_LEADERSHIP_REVISION', 'stale');
    expect(isGovernanceDriftFailure(stale)).toBe(true);
    expect(describeGovernanceError(t, stale)).toBe(t('organizationGovernance.errors.STALE_LEADERSHIP_REVISION'));
    expect(describeGovernanceError(t, stale)).not.toBe('stale');

    const early = new GatewayHttpError(409, 'MOTION_DEADLINE_NOT_REACHED', 'early');
    expect(isGovernanceDriftFailure(early)).toBe(false);
    expect(describeGovernanceError(t, early)).toBe(t('organizationGovernance.errors.MOTION_DEADLINE_NOT_REACHED'));
  });
});
