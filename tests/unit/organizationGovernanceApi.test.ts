import { describe, expect, it } from 'vitest';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { GatewayHttpError } from '../../src/renderer/api/gatewayErrors';
import type { NativeTeamLeadership, NativeTeamLeadershipBasis } from '../../src/renderer/api/nativeOrganizationTypes';
import { OrganizationGovernanceCommands } from '../../src/renderer/api/organizationGovernanceCommands';
import {
  decodeOrganizationGovernanceMutation,
  decodeOrganizationMotionDetail,
  decodeOrganizationTeamGovernance,
} from '../../src/renderer/api/organizationGovernanceDecoders';
import type { OrganizationTeamGovernanceState } from '../../src/renderer/api/organizationGovernanceTypes';
import { isGovernanceDriftFailure } from '../../src/renderer/api/organizationGovernanceWire';
import { decodeOrganizationSuccessorSelection } from '../../src/renderer/api/organizationSuccessionDecoders';
import type { OwnerDecision } from '../../src/renderer/api/organizationSuccessionTypes';
import { describeGovernanceError } from '../../src/renderer/components/center/governance/governanceErrors';
import { governanceAvailability, motionToShow, pendingVoters } from '../../src/renderer/components/center/governance/governanceRules';
import { memberVerdict, waitingStatus } from '../../src/renderer/components/center/governance/successionRules';
import { resolutionOptions } from '../../src/renderer/components/center/governance/successionText';
import { i18n } from '../../src/renderer/i18n';
import { WireDecodeError } from '../../src/shared/decode';
import { parseRequestId } from '../../src/shared/ids';
import { MEMBER_A_PARTICIPATION_ID, MEMBER_B_PARTICIPATION_ID, MEMBER_B_PROFILE_ID, ORG_ID, TEAM_ID } from '../fixtures/nativeOrganizationWire';
import { MEMBER_C_PARTICIPATION_ID, MEMBER_C_PROFILE_ID } from '../fixtures/organizationMissionWire';
import {
  DEADLINE,
  DECISION_ID,
  MOTION_ID,
  MEMBER_E_PARTICIPATION_ID,
  SELECTION_ID,
  TURN_B_ID,
  TURN_C_ID,
  TURN_VERDICT_ID,
  closedSelectionWire,
  governanceMutationWire,
  governanceStateWire,
  governanceWire,
  motionSummaryWire,
  openRecallWire,
  ownerDecisionWire,
  rosterWire,
  selectionMemberWire,
  selectionSummaryWire,
  turnWire,
  voidedElectionWire,
} from '../fixtures/organizationGovernanceWire';

const SCOPE = { organizationId: ORG_ID, teamId: TEAM_ID, motionId: MOTION_ID };
const SELECTION_SCOPE = { organizationId: ORG_ID, teamId: TEAM_ID, selectionId: SELECTION_ID };
const G = `/orchestrations/organizations/${ORG_ID}/teams/${TEAM_ID}/governance`;
const t = i18n.t.bind(i18n);

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function advanceWire(requestId: string): unknown {
  return {
    advance: { requestId, openedSelectionId: SELECTION_ID, launchedTurnIds: [TURN_B_ID], skippedTurnIds: [], decidedOutcome: null },
    governance: governanceWire({ governance: governanceStateWire({ openSelection: selectionSummaryWire(), successorStanding: 'SELECTION_OPEN' }) }),
  };
}

function routeResponse(method: string, path: string, body: unknown): Response {
  if (path === G) return json(governanceWire());
  if (path === `${G}/motions/${MOTION_ID}`) return json({ motion: openRecallWire() });
  if (path === `${G}/successor-selections/${SELECTION_ID}`) return json({ selection: closedSelectionWire() });
  if (path.endsWith('/successor-selections/advance') && typeof body === 'object' && body !== null && 'requestId' in body) {
    return json(advanceWire(String(body.requestId)));
  }
  if (path.endsWith('/resolve')) return json({ decision: ownerDecisionWire({ state: 'RESOLVED', resolution: 'RETRY', closedAtMs: 1 }), replayed: false });
  return json(governanceMutationWire(openRecallWire()), method === 'POST' ? 201 : 200);
}

describe('GatewayClient governance routes', () => {
  it('pins method, path and the exact body of the motion and succession routes', async () => {
    const seen: { method: string; path: string; body: unknown }[] = [];
    const client = new GatewayClient({
      baseUrl: 'https://gateway.test',
      getAuth: () => ({ orchestrationToken: 'orch-token' }),
      fetchImpl: (input, init) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const method = init?.method ?? 'GET';
        const path = new URL(url).pathname;
        const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
        seen.push({ method, path, body });
        return Promise.resolve(routeResponse(method, path, body));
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
      route: 'ballots/record',
      motionId: MOTION_ID,
      body: { requestId: RID, voterParticipationId: MEMBER_B_PARTICIPATION_ID, choice: 'ABSTAIN' },
    });
    await client.sendOrganizationGovernanceCommand(ORG_ID, TEAM_ID, {
      route: 'close',
      motionId: MOTION_ID,
      body: { requestId: RID, expectedLeadershipRevision: 2 },
    });
    await client.getOrganizationSuccessorSelection(ORG_ID, TEAM_ID, SELECTION_ID);
    const advanced = await client.advanceOrganizationSuccession(ORG_ID, TEAM_ID, { requestId: RID });
    await client.resolveOrganizationOwnerDecision(ORG_ID, TEAM_ID, DECISION_ID, { requestId: RID, resolution: 'RETRY' });

    expect(advanced.advance).toMatchObject({ openedSelectionId: SELECTION_ID, launchedTurnIds: [TURN_B_ID], decidedOutcome: null });
    expect(advanced.governance.governance.successorStanding).toBe('SELECTION_OPEN');
    expect(seen).toEqual([
      { method: 'GET', path: G, body: undefined },
      { method: 'GET', path: `${G}/motions/${MOTION_ID}`, body: undefined },
      { method: 'POST', path: `${G}/recalls/open`, body: { requestId: RID, motionId: MOTION_ID, expectedLeadershipRevision: 2 } },
      {
        method: 'POST',
        path: `${G}/motions/${MOTION_ID}/ballots/record`,
        body: { requestId: RID, voterParticipationId: MEMBER_B_PARTICIPATION_ID, choice: 'ABSTAIN' },
      },
      { method: 'POST', path: `${G}/motions/${MOTION_ID}/close`, body: { requestId: RID, expectedLeadershipRevision: 2 } },
      { method: 'GET', path: `${G}/successor-selections/${SELECTION_ID}`, body: undefined },
      { method: 'POST', path: `${G}/successor-selections/advance`, body: { requestId: RID } },
      { method: 'POST', path: `${G}/owner-decisions/${DECISION_ID}/resolve`, body: { requestId: RID, resolution: 'RETRY' } },
    ]);
  });

  it('rejects an advance answer for another request', async () => {
    const client = new GatewayClient({
      baseUrl: 'https://gateway.test',
      getAuth: () => ({ orchestrationToken: 'orch-token' }),
      fetchImpl: () => Promise.resolve(json(advanceWire('9d9d9d9d-9d9d-4d9d-8d9d-9d9d9d9d9d9d'))),
    });
    const RID = parseRequestId('8c8c8c8c-8c8c-4c8c-8c8c-8c8c8c8c8c8c');
    await expect(client.advanceOrganizationSuccession(ORG_ID, TEAM_ID, { requestId: RID })).rejects.toThrow(WireDecodeError);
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
    expect(read.governance).toMatchObject({ openMotion: null, recallLockedUntilMs: null, successorStanding: 'NOT_APPLICABLE' });

    const closedAsOpen = governanceWire({ governance: governanceStateWire({ openMotion: motionSummaryWire({ state: 'CLOSED' }) }) });
    expect(() => decodeOrganizationTeamGovernance(closedAsOpen, TEAM_ID)).toThrow(WireDecodeError);
    expect(() => decodeOrganizationTeamGovernance(governanceWire({ governance: { openMotion: null } }), TEAM_ID)).toThrow(WireDecodeError);
  });

  it('keeps a legacy closed election in the history but never opens it in detail', () => {
    const legacy = motionSummaryWire({ kind: 'SUCCESSOR_ELECTION', state: 'CLOSED', outcome: 'ELECTED', closedAtMs: DEADLINE });
    const read = decodeOrganizationTeamGovernance(governanceWire({ motions: [legacy] }), TEAM_ID);
    expect(read.motions[0]).toMatchObject({ kind: 'SUCCESSOR_ELECTION', outcome: 'ELECTED' });
    expect(motionToShow(read, MOTION_ID)).toBeNull();
  });
});

describe('successor selection decoders', () => {
  it('decodes both kinds of open owner decision and an open selection, and rejects them when not open', () => {
    for (const kind of ['SUCCESSOR_SELECTION_STALLED', 'VERIFIER_UNAVAILABLE']) {
      const state = governanceStateWire({ ownerDecision: ownerDecisionWire({ kind }), successorStanding: 'OWNER_DECISION_OPEN' });
      expect(decodeOrganizationTeamGovernance(governanceWire({ governance: state }), TEAM_ID).governance.ownerDecision?.kind).toBe(kind);
    }
    const resolved = ownerDecisionWire({ state: 'RESOLVED', resolution: 'RETRY', closedAtMs: DEADLINE });
    const closedSelection = selectionSummaryWire({ state: 'CLOSED', outcome: 'NOT_SELECTED', notSelectedReason: 'EXACT_TIE', closedAtMs: DEADLINE });
    for (const broken of [
      governanceStateWire({ ownerDecision: resolved, successorStanding: 'OWNER_DECISION_OPEN' }),
      governanceStateWire({ openSelection: closedSelection }),
      governanceStateWire({ ownerDecision: ownerDecisionWire({ kind: 'MEMBERS_VOTE' }) }),
      governanceStateWire({ successorStanding: 'ELECTION_OPEN' }),
    ]) {
      expect(() => decodeOrganizationTeamGovernance(governanceWire({ governance: broken }), TEAM_ID)).toThrow(WireDecodeError);
    }
  });

  it('pairs the owner decision with OWNER_DECISION_OPEN and the waiting reason with WAITING_REOPEN', () => {
    const decode = (state: Record<string, unknown>) => decodeOrganizationTeamGovernance(governanceWire({ governance: governanceStateWire(state) }), TEAM_ID).governance;
    expect(decode({ successorStanding: 'OWNER_DECISION_DUE' }).ownerDecision).toBeNull();
    const kept = { reason: 'ORCHESTRATOR_KEPT', reopenAtMs: null };
    expect(decode({ successorStanding: 'WAITING_REOPEN', successorWaiting: kept }).successorWaiting).toEqual(kept);
    for (const broken of [
      { successorStanding: 'OWNER_DECISION_OPEN' },
      { successorStanding: 'OWNER_DECISION_DUE', ownerDecision: ownerDecisionWire() },
      { successorStanding: 'WAITING_REOPEN' },
      { successorStanding: 'NO_QUALIFIED_MEMBER', successorWaiting: kept },
      { successorStanding: 'WAITING_REOPEN', successorWaiting: { reason: 'REOPEN_TIMER', reopenAtMs: null } },
      { successorStanding: 'WAITING_REOPEN', successorWaiting: { reason: 'ORCHESTRATOR_KEPT', reopenAtMs: DEADLINE } },
      { successorPolicy: null },
    ]) {
      expect(() => decode(broken)).toThrow(WireDecodeError);
    }
  });

  it('decodes a declined statement with its reason, an invalid one with why, an unobserved judgment and a released turn', () => {
    const selection = decodeOrganizationSuccessorSelection({ selection: closedSelectionWire() }, SELECTION_SCOPE);
    const [valid, declined, invalid] = selection.statements;
    expect(valid?.judgments.map((item) => item.judgment)).toEqual(['MET', 'MET', 'UNOBSERVED', 'MET']);
    expect(valid?.judgments[2]?.evidence).toBeNull();
    expect(declined).toMatchObject({ state: 'DECLINED', declineReason: 'I am on another critical task', sections: null });
    expect(invalid).toMatchObject({ state: 'INVALID', invalidReason: 'MALFORMED_REPLY' });
    const verdict = selection.turns.find((turn) => turn.turnId === TURN_VERDICT_ID);
    expect(verdict).toMatchObject({ subjectKind: 'SUCCESSOR_VERDICT', subjectId: TURN_B_ID, releaseCount: 1, lastReleaseCode: 'RUNNER_BUSY' });
    expect(selection.turns.find((turn) => turn.state === 'MALFORMED')?.failureCode).toBe('REPLY_NOT_PARSED');
  });

  it('rejects statements, turns and outcomes that break the contract', () => {
    const wire = closedSelectionWire();
    const statements: readonly unknown[] = Array.isArray(wire.statements) ? wire.statements : [];
    const withStatement = (index: number, patch: Record<string, unknown>) =>
      closedSelectionWire({
        statements: statements.map((item, at) => (at === index && typeof item === 'object' && item !== null ? { ...item, ...patch } : item)),
      });
    for (const broken of [
      withStatement(1, { declineReason: null }),
      withStatement(2, { invalidReason: null }),
      withStatement(0, { sections: null }),
      withStatement(1, { judgments: [{ criterion: 'GOAL', judgment: 'MET', evidence: 'x' }] }),
      closedSelectionWire({ turns: [turnWire(TURN_C_ID, { releaseCount: 2, lastReleaseCode: null })] }),
      closedSelectionWire({ turns: [turnWire(TURN_C_ID, { failureCode: 'LATE' })] }),
      closedSelectionWire({ turns: [turnWire(TURN_C_ID, { state: 'DISPATCHED' })] }),
      closedSelectionWire({ notSelectedReason: null }),
      closedSelectionWire({ outcome: 'SELECTED', notSelectedReason: null, selected: { participationId: MEMBER_B_PARTICIPATION_ID, profileId: MEMBER_B_PROFILE_ID }, leadershipRevisionAfter: 4 }),
      closedSelectionWire({ teamId: '99999999-9999-4999-8999-999999999999' }),
    ]) {
      expect(() => decodeOrganizationSuccessorSelection({ selection: broken }, SELECTION_SCOPE)).toThrow(WireDecodeError);
    }
  });
});

describe('successor standing of a member', () => {
  const member = (patch: Record<string, unknown>) => {
    const selection = decodeOrganizationSuccessorSelection(
      { selection: closedSelectionWire({ members: [selectionMemberWire(MEMBER_C_PARTICIPATION_ID, MEMBER_C_PROFILE_ID, patch)] }) },
      SELECTION_SCOPE,
    );
    const [only] = selection.members;
    if (only === undefined) throw new Error('fixture');
    return only;
  };

  it('says why an accepted member was not chosen, and why others could not be', () => {
    expect(memberVerdict(member({ standing: 'ACCEPTED', tied: true }))).toEqual({ kind: 'tied' });
    expect(memberVerdict(member({ standing: 'ACCEPTED' }))).toEqual({ kind: 'outranked' });
    expect(memberVerdict(member({ standing: 'NOT_QUALIFIED', disqualifiedReason: 'NO_HIGH_DIFFICULTY_WORK' }))).toEqual({
      kind: 'disqualified',
      reason: 'NO_HIGH_DIFFICULTY_WORK',
    });
    expect(memberVerdict(member({ standing: 'NO_STATEMENT' }))).toEqual({ kind: 'standing', standing: 'NO_STATEMENT' });
    expect(memberVerdict(member({}))).toEqual({ kind: 'qualified' });
  });
});

describe('what a paused selection waits for', () => {
  it('counts down to the reopen time, says when it has passed, and has no time when the owner kept the Orchestrator', () => {
    const timer = { reason: 'REOPEN_TIMER', reopenAtMs: DEADLINE } as const;
    expect(waitingStatus(timer, DEADLINE - 90_000)).toEqual({ kind: 'timer', reopenAtMs: DEADLINE, remainingMs: 90_000 });
    expect(waitingStatus(timer, DEADLINE)).toEqual({ kind: 'timer', reopenAtMs: DEADLINE, remainingMs: null });
    expect(waitingStatus({ reason: 'ORCHESTRATOR_KEPT', reopenAtMs: null }, DEADLINE)).toEqual({ kind: 'kept' });
  });
});

describe('owner decision answers', () => {
  const decision = (kind: OwnerDecision['kind']): OwnerDecision => ({
    decisionId: DECISION_ID,
    kind,
    state: 'OPEN',
    leadershipRevisionAtOpen: 3,
    openingSelectionId: null,
    openedAtMs: 1,
    resolution: null,
    closedAtMs: null,
  });

  it('offers only the answers each kind allows, and refuses another before sending', async () => {
    expect(resolutionOptions('SUCCESSOR_SELECTION_STALLED').map((option) => option.resolution)).toEqual(['RETRY', 'KEEP_ORCHESTRATOR']);
    expect(resolutionOptions('VERIFIER_UNAVAILABLE').map((option) => option.resolution)).toEqual(['REINSTATE_VERIFIER', 'KEEP_ORCHESTRATOR']);
    const keep = resolutionOptions('SUCCESSOR_SELECTION_STALLED')[1]?.consequenceKey;
    expect(keep).not.toBe(resolutionOptions('VERIFIER_UNAVAILABLE')[1]?.consequenceKey);

    const sent: unknown[] = [];
    const commands = new OrganizationGovernanceCommands({
      sendOrganizationGovernanceCommand: () => Promise.reject(new Error('unused')),
      advanceOrganizationSuccession: () => Promise.reject(new Error('unused')),
      resolveOrganizationOwnerDecision: (_org, _team, _id, body) => {
        sent.push(body);
        return Promise.reject(new GatewayHttpError(409, 'OWNER_DECISION_NOT_OPEN', 'superseded'));
      },
    });
    const scope = { organizationId: ORG_ID, teamId: TEAM_ID };
    await expect(commands.resolveOwnerDecision(scope, decision('SUCCESSOR_SELECTION_STALLED'), 'REINSTATE_VERIFIER')).rejects.toThrow(RangeError);
    expect(sent).toEqual([]);
    const failure = await commands.resolveOwnerDecision(scope, decision('VERIFIER_UNAVAILABLE'), 'REINSTATE_VERIFIER').catch((error: unknown) => error);
    expect(sent).toMatchObject([{ resolution: 'REINSTATE_VERIFIER' }]);
    expect(isGovernanceDriftFailure(failure)).toBe(true);
    expect(describeGovernanceError(t, failure)).toBe(t('organizationGovernance.errors.OWNER_DECISION_NOT_OPEN'));
  });
});

function leadership(state: 'ACTIVE' | 'LEADERLESS', basis: NativeTeamLeadershipBasis): NativeTeamLeadership {
  const leader = state === 'ACTIVE' ? MEMBER_A_PARTICIPATION_ID : null;
  return { state, basis, leaderParticipationId: leader, leaderProfileId: leader, revision: 3, updatedAtMs: 1 };
}

describe('governance applicability', () => {
  const idle: OrganizationTeamGovernanceState = {
    openMotion: null,
    recallLockedUntilMs: null,
    openSelection: null,
    ownerDecision: null,
    successorStanding: 'NOT_APPLICABLE',
    successorWaiting: null,
    successorPolicy: { minAccepted: 5, minHighDifficultyAccepted: 2, highDifficultyStars: 4, minRatePercent: 30, maxStars: 5 },
  };
  const NOW = 10_000;

  it('offers a recall for an active leader, leaves a recalled or departed leader to the system, and nothing for a never-led team', () => {
    expect(governanceAvailability(leadership('ACTIVE', 'MERIT_SELECTED'), idle, NOW).kind).toBe('recall');
    expect(governanceAvailability(leadership('LEADERLESS', 'RECALLED'), idle, NOW).kind).toBe('succession');
    expect(governanceAvailability(leadership('LEADERLESS', 'VACATED'), idle, NOW).kind).toBe('succession');
    expect(governanceAvailability(leadership('LEADERLESS', 'CREATED'), idle, NOW).kind).toBe('neverLed');
  });

  it('blocks a recall until the lockout ends, and offers nothing new while a motion is open', () => {
    const locked = { ...idle, recallLockedUntilMs: NOW + 1 };
    expect(governanceAvailability(leadership('ACTIVE', 'MERIT_SELECTED'), locked, NOW)).toEqual({ kind: 'recallLocked', untilMs: NOW + 1 });
    expect(governanceAvailability(leadership('ACTIVE', 'MERIT_SELECTED'), locked, NOW + 1).kind).toBe('recall');
    const open = decodeOrganizationTeamGovernance(governanceWire({ governance: governanceStateWire({ openMotion: motionSummaryWire() }) }), TEAM_ID);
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
