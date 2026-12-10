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
import type { OwnerDecision, OwnerResolution } from '../../src/renderer/api/organizationSuccessionTypes';
import { describeGovernanceError } from '../../src/renderer/components/center/governance/governanceErrors';
import { governanceAvailability, governanceLive, governanceNextChangeMs, motionToShow } from '../../src/renderer/components/center/governance/governanceRules';
import { memberVerdict } from '../../src/renderer/components/center/governance/successionRules';
import { resolutionOptions } from '../../src/renderer/components/center/governance/successionText';
import { i18n } from '../../src/renderer/i18n';
import { WireDecodeError } from '../../src/shared/decode';
import { parseRequestId } from '../../src/shared/ids';
import { MEMBER_A_PARTICIPATION_ID, MEMBER_B_PARTICIPATION_ID, MEMBER_B_PROFILE_ID, ORG_ID, TEAM_ID } from '../fixtures/nativeOrganizationWire';
import { MEMBER_C_PARTICIPATION_ID, MEMBER_C_PROFILE_ID } from '../fixtures/organizationMissionWire';
import {
  DEADLINE,
  DECISION_ID,
  MEMBER_D_PARTICIPATION_ID,
  MOTION_ID,
  SELECTION_ID,
  TURN_B_ID,
  TURN_C_ID,
  TURN_VERDICT_ID,
  agentRecallWire,
  closedSelectionWire,
  governanceMutationWire,
  governanceStateWire,
  governanceWire,
  motionSummaryWire,
  openRecallWire,
  ownerDecisionWire,
  recallReviewWire,
  rosterWire,
  selectionMemberWire,
  selectionSummaryWire,
  signalWire,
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

function advanceWire(requestId: string, patch: Record<string, unknown> = {}): unknown {
  return {
    advance: {
      requestId,
      leaderReleased: false,
      opened: { kind: 'SUCCESSOR_SELECTION', id: SELECTION_ID },
      launchedTurnIds: [TURN_B_ID],
      skippedTurnIds: [],
      decided: null,
      ...patch,
    },
    governance: governanceWire({ governance: governanceStateWire({ openSelection: selectionSummaryWire(), successorStanding: 'SELECTION_OPEN' }) }),
  };
}

function routeResponse(method: string, path: string, body: unknown): Response {
  if (path === G) return json(governanceWire());
  if (path === `${G}/motions/${MOTION_ID}`) return json({ motion: openRecallWire() });
  if (path === `${G}/successor-selections/${SELECTION_ID}`) return json({ selection: closedSelectionWire() });
  if (path === `${G}/advance` && typeof body === 'object' && body !== null && 'requestId' in body) {
    return json(advanceWire(String(body.requestId)));
  }
  if (path.endsWith('/resolve')) return json({ decision: ownerDecisionWire({ state: 'RESOLVED', resolution: 'RETRY', closedAtMs: 1 }), replayed: false });
  return json(governanceMutationWire(openRecallWire()), method === 'POST' ? 201 : 200);
}

describe('GatewayClient governance routes', () => {
  it('pins method, path and the exact body of the recall, advance and decision routes', async () => {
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
    const grounds = 'Two missions fell short';
    await client.openOrganizationRecall(ORG_ID, TEAM_ID, { requestId: RID, motionId: MOTION_ID, expectedLeadershipRevision: 2, grounds });
    await client.getOrganizationSuccessorSelection(ORG_ID, TEAM_ID, SELECTION_ID);
    const advanced = await client.advanceOrganizationGovernance(ORG_ID, TEAM_ID, { requestId: RID });
    await client.resolveOrganizationOwnerDecision(ORG_ID, TEAM_ID, DECISION_ID, { requestId: RID, resolution: 'RETRY' });

    expect(advanced.advance).toEqual({
      requestId: RID,
      leaderReleased: false,
      opened: { kind: 'SUCCESSOR_SELECTION', id: SELECTION_ID },
      launchedTurnIds: [TURN_B_ID],
      skippedTurnIds: [],
      decided: null,
    });
    expect(advanced.governance.governance.successorStanding).toBe('SELECTION_OPEN');
    expect(seen).toEqual([
      { method: 'GET', path: G, body: undefined },
      { method: 'GET', path: `${G}/motions/${MOTION_ID}`, body: undefined },
      { method: 'POST', path: `${G}/recalls/open`, body: { requestId: RID, motionId: MOTION_ID, expectedLeadershipRevision: 2, grounds } },
      { method: 'GET', path: `${G}/successor-selections/${SELECTION_ID}`, body: undefined },
      { method: 'POST', path: `${G}/advance`, body: { requestId: RID } },
      { method: 'POST', path: `${G}/owner-decisions/${DECISION_ID}/resolve`, body: { requestId: RID, resolution: 'RETRY' } },
    ]);
  });

  it('rejects an advance answer for another request, or one whose outcome is not its subject’s', async () => {
    const RID = parseRequestId('8c8c8c8c-8c8c-4c8c-8c8c-8c8c8c8c8c8c');
    for (const answer of [
      advanceWire('9d9d9d9d-9d9d-4d9d-8d9d-9d9d9d9d9d9d'),
      advanceWire(RID, { decided: { kind: 'RECALL', outcome: 'SELECTED' } }),
      advanceWire(RID, { opened: { kind: 'MOTION', id: MOTION_ID } }),
    ]) {
      const client = new GatewayClient({
        baseUrl: 'https://gateway.test',
        getAuth: () => ({ orchestrationToken: 'orch-token' }),
        fetchImpl: () => Promise.resolve(json(answer)),
      });
      await expect(client.advanceOrganizationGovernance(ORG_ID, TEAM_ID, { requestId: RID })).rejects.toThrow(WireDecodeError);
    }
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

  it('decodes an agent-run recall with its grounds, opinions, ballot acts and exclusion, and rejects broken ones', () => {
    const motion = decodeOrganizationMotionDetail({ motion: agentRecallWire() }, SCOPE);
    expect(motion.proceedings).toMatchObject({ origin: 'SIGNAL', phase: 'BALLOTS', ownerGrounds: null, voidCause: null });
    expect(motion.proceedings?.signal?.facts).toMatchObject({ acceptedStars: 3, totalStars: 10, obligations: 4 });
    expect(motion.opinions.map((item) => item.author.displayName)).toEqual(['Bora', null]);
    expect(motion.ballotActs.map((act) => [act.kind, act.invalidCode])).toEqual([['YES', null], ['INVALID', 'NO_REPLY']]);
    expect(motion.exclusions).toMatchObject([{ member: { participationId: MEMBER_D_PARTICIPATION_ID, displayName: 'Dana' }, reason: 'UNRESPONSIVE' }]);
    expect(motion.turns.map((turn) => turn.subjectKind)).toEqual(['RECALL_OPINION', 'RECALL_BALLOT']);

    const wire = agentRecallWire();
    const acts: readonly unknown[] = Array.isArray(wire.ballotActs) ? wire.ballotActs : [];
    const proceedings = typeof wire.proceedings === 'object' && wire.proceedings !== null ? wire.proceedings : {};
    const withAct = (index: number, patch: Record<string, unknown>) =>
      agentRecallWire({ ballotActs: acts.map((item, at) => (at === index && typeof item === 'object' && item !== null ? { ...item, ...patch } : item)) });
    for (const broken of [
      withAct(0, { kind: 'MAYBE' }),
      withAct(1, { invalidCode: null }),
      withAct(0, { kind: 'NO', reason: null }),
      withAct(0, { invalidCode: 'NO_REPLY' }),
      withAct(0, { voter: { participationId: '99999999-9999-4999-8999-999999999999', profileId: MEMBER_B_PROFILE_ID, displayName: null } }),
      agentRecallWire({ invalidCount: 0 }),
      agentRecallWire({ proceedings: { ...proceedings, origin: 'OWNER_REQUEST' } }),
      agentRecallWire({ proceedings: { ...proceedings, phase: 'OPINIONS' } }),
      agentRecallWire({ proceedings: { ...proceedings, signal: signalWire({ groundsKey: MOTION_ID }) } }),
      agentRecallWire({ exclusions: [{ member: { participationId: MEMBER_D_PARTICIPATION_ID, profileId: MEMBER_D_PARTICIPATION_ID, displayName: null }, reason: 'LATE' }] }),
      agentRecallWire({ state: 'CLOSED', outcome: 'VOIDED', voidReason: 'NOT_RUN', closedAtMs: DEADLINE }),
      openRecallWire({ opinions: [{ author: { participationId: MEMBER_B_PARTICIPATION_ID, profileId: MEMBER_B_PROFILE_ID, displayName: null }, turnId: TURN_B_ID, opinion: 'x', recordedAtMs: 1 }] }),
    ]) {
      expect(() => decodeOrganizationMotionDetail({ motion: broken }, SCOPE)).toThrow(WireDecodeError);
    }
    const notRun = agentRecallWire({ state: 'CLOSED', outcome: 'VOIDED', voidReason: 'NOT_RUN', closedAtMs: DEADLINE, proceedings: { ...proceedings, voidCause: 'NOT_RUN' } });
    expect(decodeOrganizationMotionDetail({ motion: notRun }, SCOPE)).toMatchObject({ voidReason: 'NOT_RUN', proceedings: { voidCause: 'NOT_RUN' } });
  });

  it('decodes an open recall review with its signal and pending signals, and rejects a review of another decision', () => {
    const review = governanceStateWire({
      ownerDecision: ownerDecisionWire({ kind: 'RECALL_REVIEW', openingSelectionId: null }),
      ownerReview: recallReviewWire(),
      pendingSignals: [signalWire({ state: 'PENDING', motionId: null, retryAfterMs: DEADLINE })],
    });
    const read = decodeOrganizationTeamGovernance(governanceWire({ governance: review }), TEAM_ID);
    expect(read.governance.ownerReview).toMatchObject({ cause: 'RETAINED_BEFORE', priorMotionId: MOTION_ID, signal: { state: 'ESCALATED' } });
    expect(read.governance.pendingSignals[0]).toMatchObject({ state: 'PENDING', retryAfterMs: DEADLINE });

    for (const broken of [
      governanceStateWire({ ownerReview: recallReviewWire() }),
      governanceStateWire({ ownerDecision: ownerDecisionWire({ kind: 'RECALL_REVIEW' }) }),
      governanceStateWire({ ownerDecision: ownerDecisionWire(), ownerReview: recallReviewWire(), successorStanding: 'OWNER_DECISION_OPEN' }),
      governanceStateWire({ ownerDecision: ownerDecisionWire({ kind: 'RECALL_REVIEW' }), ownerReview: recallReviewWire({ cause: 'TEAM_TOO_SMALL' }) }),
      governanceStateWire({ ownerDecision: ownerDecisionWire({ kind: 'RECALL_REVIEW' }), ownerReview: recallReviewWire({ cause: 'BAD_LUCK' }) }),
      governanceStateWire({ pendingSignals: [signalWire()] }),
    ]) {
      expect(() => decodeOrganizationTeamGovernance(governanceWire({ governance: broken }), TEAM_ID)).toThrow(WireDecodeError);
    }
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
      governanceStateWire({ ownerDecision: ownerDecisionWire({ kind: 'RECALL_REVIEW', openingSelectionId: '99999999-9999-4999-8999-999999999999' }), ownerReview: recallReviewWire() }),
      governanceStateWire({ ownerDecision: ownerDecisionWire({ kind: 'SUCCESSOR_SELECTION_STALLED', openingSelectionId: null }), successorStanding: 'OWNER_DECISION_OPEN' }),
      governanceStateWire({ ownerDecision: ownerDecisionWire({ allowedResolutions: [] }), successorStanding: 'OWNER_DECISION_OPEN' }),
      governanceStateWire({ ownerDecision: ownerDecisionWire({ allowedResolutions: ['RETRY', 'RETRY'] }), successorStanding: 'OWNER_DECISION_OPEN' }),
      governanceStateWire({ ownerDecision: ownerDecisionWire({ allowedResolutions: ['RETRY', 'UNKNOWN_RESOLUTION'] }), successorStanding: 'OWNER_DECISION_OPEN' }),
      governanceStateWire({ ownerDecision: resolved, successorStanding: 'OWNER_DECISION_OPEN' }),
      governanceStateWire({ openSelection: closedSelection }),
      governanceStateWire({ ownerDecision: ownerDecisionWire({ kind: 'MEMBERS_VOTE' }) }),
      governanceStateWire({ successorStanding: 'ELECTION_OPEN' }),
    ]) {
      expect(() => decodeOrganizationTeamGovernance(governanceWire({ governance: broken }), TEAM_ID)).toThrow(WireDecodeError);
    }
  });

  it('requires an owner decision for OWNER_DECISION_OPEN, shows any open one, and pairs the waiting reason with WAITING_REOPEN', () => {
    const decode = (state: Record<string, unknown>) => decodeOrganizationTeamGovernance(governanceWire({ governance: governanceStateWire(state) }), TEAM_ID).governance;
    expect(decode({ successorStanding: 'OWNER_DECISION_DUE' }).ownerDecision).toBeNull();
    expect(decode({ successorStanding: 'OWNER_DECISION_DUE', ownerDecision: ownerDecisionWire() }).ownerDecision?.decisionId).toBe(DECISION_ID);
    const kept = { reason: 'ORCHESTRATOR_KEPT', reopenAtMs: null };
    expect(decode({ successorStanding: 'WAITING_REOPEN', successorWaiting: kept }).successorWaiting).toEqual(kept);
    for (const broken of [
      { successorStanding: 'OWNER_DECISION_OPEN' },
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
    expect(selection.turns.find((turn) => turn.state === 'MALFORMED')?.failureCode).toBe('INVALID_JSON');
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

const UNUSED_ORCHESTRATOR_COMMANDS = {
  openOrchestratorRecall: () => Promise.reject(new Error('unused')),
  advanceOrchestratorGovernance: () => Promise.reject(new Error('unused')),
  resolveOrchestratorDecision: () => Promise.reject(new Error('unused')),
} as const;

describe('recall request', () => {
  it('sends the trimmed grounds, null for blank ones, and refuses grounds over 1000 characters before sending', async () => {
    const sent: unknown[] = [];
    const commands = new OrganizationGovernanceCommands({
      openOrganizationRecall: (_org, _team, body) => {
        sent.push(body);
        return Promise.reject(new GatewayHttpError(409, 'RECALL_REVIEW_OPEN', 'review open'));
      },
      advanceOrganizationGovernance: () => Promise.reject(new Error('unused')),
      resolveOrganizationOwnerDecision: () => Promise.reject(new Error('unused')),
      ...UNUSED_ORCHESTRATOR_COMMANDS,
    });
    const scope = { organizationId: ORG_ID, teamId: TEAM_ID };
    const refused = await commands.openRecall(scope, 2, '  Missed two missions  ').catch((error: unknown) => error);
    await commands.openRecall(scope, 2, '   ').catch(() => undefined);
    await expect(commands.openRecall(scope, 2, 'x'.repeat(1001))).rejects.toThrow(RangeError);

    expect(sent).toMatchObject([
      { expectedLeadershipRevision: 2, grounds: 'Missed two missions' },
      { expectedLeadershipRevision: 2, grounds: null },
    ]);
    expect(Object.keys(sent[0] ?? {}).sort()).toEqual(['expectedLeadershipRevision', 'grounds', 'motionId', 'requestId']);
    expect(isGovernanceDriftFailure(refused)).toBe(true);
    expect(describeGovernanceError(t, refused)).toBe(t('organizationGovernance.errors.RECALL_REVIEW_OPEN'));
  });
});

const DEFAULT_ALLOWED_RESOLUTIONS: Readonly<Record<OwnerDecision['kind'], readonly OwnerResolution[]>> = {
  SUCCESSOR_SELECTION_STALLED: ['RETRY', 'KEEP_ORCHESTRATOR'],
  VERIFIER_UNAVAILABLE: ['REINSTATE_VERIFIER', 'KEEP_ORCHESTRATOR'],
  RECALL_REVIEW: ['KEEP', 'REPLACE'],
};

describe('owner decision answers', () => {
  const decision = (
    kind: OwnerDecision['kind'],
    allowedResolutions: readonly OwnerResolution[] = DEFAULT_ALLOWED_RESOLUTIONS[kind],
  ): OwnerDecision => ({
    decisionId: DECISION_ID,
    kind,
    state: 'OPEN',
    leadershipRevisionAtOpen: 3,
    openingSelectionId: kind === 'SUCCESSOR_SELECTION_STALLED' ? SELECTION_ID : null,
    openedAtMs: 1,
    resolution: null,
    closedAtMs: null,
    allowedResolutions,
  });

  it('offers strictly the server-supplied allowedResolutions without a client kind-policy table', async () => {
    expect(resolutionOptions(decision('SUCCESSOR_SELECTION_STALLED')).map((option) => option.resolution)).toEqual(['RETRY', 'KEEP_ORCHESTRATOR']);
    expect(resolutionOptions(decision('VERIFIER_UNAVAILABLE')).map((option) => option.resolution)).toEqual(['REINSTATE_VERIFIER', 'KEEP_ORCHESTRATOR']);
    expect(resolutionOptions(decision('RECALL_REVIEW')).map((option) => option.resolution)).toEqual(['KEEP', 'REPLACE']);
    expect(resolutionOptions(decision('RECALL_REVIEW', ['KEEP'])).map((option) => option.resolution)).toEqual(['KEEP']);

    const arbitraryAllowed = decodeOrganizationTeamGovernance(
      governanceWire({
        governance: governanceStateWire({
          ownerDecision: ownerDecisionWire({ kind: 'RECALL_REVIEW', allowedResolutions: ['RETRY', 'KEEP'] }),
          ownerReview: recallReviewWire(),
        }),
      }),
      TEAM_ID,
    );
    expect(arbitraryAllowed.governance.ownerDecision?.allowedResolutions).toEqual(['RETRY', 'KEEP']);

    const sent: unknown[] = [];
    const commands = new OrganizationGovernanceCommands({
      openOrganizationRecall: () => Promise.reject(new Error('unused')),
      advanceOrganizationGovernance: () => Promise.reject(new Error('unused')),
      resolveOrganizationOwnerDecision: (_org, _team, _id, body) => {
        sent.push(body);
        return Promise.reject(new GatewayHttpError(409, 'OWNER_DECISION_NOT_OPEN', 'superseded'));
      },
      ...UNUSED_ORCHESTRATOR_COMMANDS,
    });
    const scope = { organizationId: ORG_ID, teamId: TEAM_ID };
    await expect(commands.resolveOwnerDecision(scope, decision('SUCCESSOR_SELECTION_STALLED'), 'REINSTATE_VERIFIER')).rejects.toThrow(RangeError);
    await expect(commands.resolveOwnerDecision(scope, decision('RECALL_REVIEW', ['KEEP']), 'REPLACE')).rejects.toThrow(RangeError);
    expect(sent).toEqual([]);
    await commands.resolveOwnerDecision(scope, decision('RECALL_REVIEW'), 'REPLACE').catch(() => undefined);
    expect(sent).toMatchObject([{ resolution: 'REPLACE' }]);
    sent.length = 0;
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
    ownerReview: null,
    pendingSignals: [],
    successorPolicy: { minAccepted: 5, minHighDifficultyAccepted: 2, highDifficultyStars: 4, minRatePercent: 30, maxStars: 5, minMembersForLeader: 3 },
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

  it('offers no recall while the owner is asked to keep or replace the leader', () => {
    const review = decodeOrganizationTeamGovernance(
      governanceWire({ governance: governanceStateWire({ ownerDecision: ownerDecisionWire({ kind: 'RECALL_REVIEW' }), ownerReview: recallReviewWire() }) }),
      TEAM_ID,
    );
    expect(governanceAvailability(leadership('ACTIVE', 'MERIT_SELECTED'), review.governance, NOW).kind).toBe('reviewOpen');
  });

  it('polls for a pending signal only when it is due: not before its retry time, not behind an open owner decision', () => {
    const decode = (state: Record<string, unknown>) => decodeOrganizationTeamGovernance(governanceWire({ governance: governanceStateWire(state) }), TEAM_ID).governance;
    const pending = (retryAfterMs: number | null) => signalWire({ state: 'PENDING', motionId: null, retryAfterMs });
    expect(governanceLive(decode({ pendingSignals: [pending(null)] }), NOW)).toBe(true);
    expect(governanceLive(decode({ pendingSignals: [pending(NOW - 1)] }), NOW)).toBe(true);
    const later = decode({ pendingSignals: [pending(NOW + 1)] });
    expect(governanceLive(later, NOW)).toBe(false);
    expect(governanceNextChangeMs(later)).toBe(NOW + 1);
    const held = decode({ pendingSignals: [pending(null)], ownerDecision: ownerDecisionWire() });
    expect(governanceLive(held, NOW)).toBe(false);
    expect(governanceNextChangeMs(held)).toBeNull();
  });
});

describe('governance failure mapping', () => {
  it('maps a stale leadership revision to its own message and to a reload, but not a plain refusal', () => {
    const stale = new GatewayHttpError(409, 'STALE_LEADERSHIP_REVISION', 'stale');
    expect(isGovernanceDriftFailure(stale)).toBe(true);
    expect(describeGovernanceError(t, stale)).toBe(t('organizationGovernance.errors.STALE_LEADERSHIP_REVISION'));
    expect(describeGovernanceError(t, stale)).not.toBe('stale');

    const small = new GatewayHttpError(409, 'ELECTORATE_INSUFFICIENT', 'small');
    expect(isGovernanceDriftFailure(small)).toBe(false);
    expect(describeGovernanceError(t, small)).toBe(t('organizationGovernance.errors.ELECTORATE_INSUFFICIENT'));
  });
});
