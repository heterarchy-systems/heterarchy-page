import { describe, expect, it } from 'vitest';
import {
  decodeOrchestratorGovernance,
  decodeOrchestratorMotionDetail,
  decodeOrchestratorSelectionDetail,
} from '../../src/renderer/api/orchestratorGovernanceDecoders';
import type { OrchestratorSelectionMember } from '../../src/renderer/api/orchestratorGovernanceTypes';
import { orchestratorDecisionResolveRequest } from '../../src/renderer/api/orchestratorGovernanceWire';
import { memberRole } from '../../src/renderer/components/center/governance/orchestratorRules';
import { memberRoleKeys } from '../../src/renderer/components/center/governance/orchestratorText';
import { orchestratorVoteModel } from '../../src/renderer/components/center/governance/orchestratorVoteModel';
import { i18n } from '../../src/renderer/i18n';
import { createRequestId } from '../../src/shared/ids';
import { MEMBER_A_PARTICIPATION_ID, MEMBER_B_PARTICIPATION_ID, ORG_ID, TEAM_ID } from '../fixtures/nativeOrganizationWire';
import { MEMBER_C_PARTICIPATION_ID } from '../fixtures/organizationMissionWire';
import {
  BALLOT_A,
  LEADER_A,
  LEADER_B,
  LEADER_C,
  ORCH,
  ORG_BALLOT_A_TURN,
  ORG_MOTION_ID,
  ORG_OPENED_AT,
  ORG_OPINION_A_TURN,
  ORG_REPLACEMENT_ID,
  ORG_SELECTION_ID,
  TEAM_2_ID,
  TEAM_3_ID,
  closedOrchestratorMotionWire,
  electorWire,
  emptyHistoryWire,
  orchestratorDecisionWire,
  orchestratorGovernanceWire,
  orchestratorMotionWire,
  orchestratorSelectionWire,
  orchestratorSignalWire,
  orgMemberWire,
  replacementWire,
} from '../fixtures/orchestratorGovernanceWire';

type Wire = Record<string, unknown>;

const t = i18n.getFixedT('en');
const OTHER_ID = '0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f';
const decode = (wire: Wire) => decodeOrchestratorGovernance(wire, ORG_ID);
const withMotion = (motion: Wire): Wire => orchestratorGovernanceWire({ motion });
const pending = (overrides: Wire): Wire =>
  orchestratorGovernanceWire({
    orchestrator: { ...orchestratorGovernanceWire().orchestrator as Wire, standing: 'REPLACEMENT_PENDING' },
    replacement: replacementWire(),
    ...overrides,
  });
const selectionSummary = (overrides: Wire): Wire => ({
  selectionId: OTHER_ID,
  replacementId: ORG_REPLACEMENT_ID,
  seatRevision: 1,
  round: 1,
  outcome: 'NOT_SELECTED',
  notSelectedReason: 'NO_ACCEPTED_CANDIDATE',
  voidReason: null,
  selectedParticipationId: null,
  countsAsFailedRound: true,
  openedAtMs: ORG_OPENED_AT + 3_600_000,
  closedAtMs: ORG_OPENED_AT + 5_400_000,
  ...overrides,
});
const decisionSummary = (overrides: Wire): Wire => ({
  decisionId: OTHER_ID,
  kind: 'ORCHESTRATOR_REVIEW',
  cause: 'RETAINED_BEFORE',
  state: 'RESOLVED',
  resolution: 'KEEP',
  countsAsRetention: true,
  openedAtMs: ORG_OPENED_AT,
  closedAtMs: ORG_OPENED_AT + 1,
  ...overrides,
});

describe('organization governance decoder', () => {
  it('accepts a read with each subject alone, and with a pending replacement running its selection', () => {
    expect(decode(orchestratorGovernanceWire()).motion).toBeNull();
    expect(decode(withMotion(orchestratorMotionWire())).motion?.electorate).toHaveLength(3);
    const replacing = decode(pending({ selection: orchestratorSelectionWire() }));
    expect(replacing.selection?.members[0]?.candidacy).toBe('STOOD');
    expect(decode(orchestratorGovernanceWire({ ownerDecision: orchestratorDecisionWire('ORCHESTRATOR_REVIEW') })).ownerDecision?.review?.priorMotion?.outcome).toBe('RETAINED');
  });

  // Wire section 8 as amended (Amendments 1 and 2), one case per invariant a single object decides.
  it.each<[string, Wire]>([
    ['1: two organization-level subjects open', orchestratorGovernanceWire({ motion: orchestratorMotionWire(), ownerDecision: orchestratorDecisionWire('ORCHESTRATOR_REVIEW') })],
    ['2: pending standing without a pending replacement', orchestratorGovernanceWire({ orchestrator: { ...orchestratorGovernanceWire().orchestrator as Wire, standing: 'REPLACEMENT_PENDING' } })],
    ['2: a pending replacement while the seat reads seated', orchestratorGovernanceWire({ replacement: replacementWire() })],
    ['2: a vote while a replacement is pending', pending({ motion: orchestratorMotionWire() })],
    ['2: a review while a replacement is pending', pending({ ownerDecision: orchestratorDecisionWire('ORCHESTRATOR_REVIEW') })],
    ['2: a selection without a pending replacement', orchestratorGovernanceWire({ selection: orchestratorSelectionWire() })],
    ['2: an appointment without a pending replacement', orchestratorGovernanceWire({ ownerDecision: orchestratorDecisionWire('ORCHESTRATOR_APPOINTMENT') })],
    ['3: an opinion from outside the electorate', withMotion(orchestratorMotionWire({ opinions: [{ author: ORCH, turnId: ORG_OPINION_A_TURN, opinion: 'x', recordedAtMs: ORG_OPENED_AT }] }))],
    ['3: the subject in the electorate', withMotion(orchestratorMotionWire({ electorate: [...(orchestratorMotionWire().electorate as Wire[]), electorWire(ORCH, OTHER_ID, null)] }))],
    [
      '3: two ballot acts of one elector',
      withMotion(orchestratorMotionWire({ ballotActs: [...(orchestratorMotionWire().ballotActs as Wire[]), { voter: LEADER_A, turnId: OTHER_ID, kind: 'NO', reason: 'r', invalidCode: null, recordedAtMs: ORG_OPENED_AT + 700_000 }] })),
    ],
    ['3: a ballot act from an unresponsive elector', withMotion(orchestratorMotionWire({ ballotActs: [{ voter: LEADER_C, turnId: ORG_BALLOT_A_TURN, kind: 'YES', reason: null, invalidCode: null, recordedAtMs: ORG_OPENED_AT + 700_000 }] }))],
    ['3: an unresponsive elector without an exclusion', withMotion(orchestratorMotionWire({ exclusions: [] }))],
    ['3: a counted elector excluded', withMotion(orchestratorMotionWire({ exclusions: [LEADER_B, LEADER_C].map((member) => ({ member, reason: 'UNRESPONSIVE' })) }))],
    ['3: electorateCount below the counted electors', withMotion(orchestratorMotionWire({ electorateCount: 1 }))],
    ['3: a closed vote without a tally', withMotion(closedOrchestratorMotionWire({ tally: null }))],
    ['3: a void vote with a tally', withMotion(closedOrchestratorMotionWire({ outcome: 'VOIDED', voidReason: 'NOT_RUN', proceedings: { ...(orchestratorMotionWire().proceedings as Wire), voidCause: 'NOT_RUN' } }))],
    ['3: a void reason on a vote that was not voided', withMotion(closedOrchestratorMotionWire({ voidReason: 'NOT_RUN' }))],
    ['3: NOT_RUN not matching the proceedings', withMotion(closedOrchestratorMotionWire({ outcome: 'VOIDED', voidReason: 'NOT_RUN', tally: null }))],
    [
      '4: a statement turn for a leader with a fixed role',
      pending({
        selection: orchestratorSelectionWire({
          members: [orgMemberWire(LEADER_A, TEAM_ID, { candidacy: 'STOOD', fixedRole: 'DECLINED_EARLIER' }), orgMemberWire(LEADER_B, TEAM_2_ID, { candidacy: 'PENDING' })],
        }),
      }),
    ],
    ['4: a verifier who stood', pending({ selection: orchestratorSelectionWire({ phase: 'VERIFICATION', verifier: LEADER_A }) })],
    [
      '4: a selected leader behind a better ranked accepted one',
      pending({
        selection: orchestratorSelectionWire({
          selected: LEADER_A,
          members: [
            orgMemberWire(LEADER_A, TEAM_ID, { candidacy: 'STOOD', result: 'ACCEPTED', rank: 2 }),
            orgMemberWire(LEADER_B, TEAM_2_ID, { candidacy: 'STOOD', result: 'ACCEPTED', rank: 1 }),
          ],
          statements: [],
          turns: [],
        }),
      }),
    ],
    [
      '4: dropped candidates counted as a failed round',
      pending({ replacement: replacementWire({ failedRounds: 1 }), history: emptyHistoryWire({ selections: [selectionSummary({ notSelectedReason: 'CANDIDATES_DROPPED' })] }) }),
    ],
    ['5: a retention flag on a replace', orchestratorGovernanceWire({ history: emptyHistoryWire({ decisions: [decisionSummary({ resolution: 'REPLACE' })] }) })],
    ['5: a too-few-leaders keep counted as retention', orchestratorGovernanceWire({ history: emptyHistoryWire({ decisions: [decisionSummary({ cause: 'TOO_FEW_LEADERS' })] }) })],
  ])('refuses invariant %s', (_name, wire) => {
    expect(() => decode(wire)).toThrow();
  });

  // Unknown values of closed lists all go through one helper; a few stand for the rest.
  it.each<[string, Wire]>([
    ['signal kind', orchestratorGovernanceWire({ pendingSignals: [orchestratorSignalWire({ kind: 'ORCHESTRATOR_UNRESPONSIVE' })] })],
    ['member candidacy', pending({ selection: orchestratorSelectionWire({ members: [orgMemberWire(LEADER_A, TEAM_ID, { candidacy: 'NO_STATEMENT' })] }) })],
    ['resolution', orchestratorGovernanceWire({ ownerDecision: orchestratorDecisionWire('ORCHESTRATOR_REVIEW', { allowedResolutions: ['KEEP', 'KEEP_ORCHESTRATOR'] }) })],
  ])('refuses an unknown %s', (_name, wire) => {
    expect(() => decode(wire)).toThrow();
  });

  it('decodes a seated candidate ranked 2 after the first-ranked one dropped at seating', () => {
    const selection = decodeOrchestratorSelectionDetail(
      {
        selection: orchestratorSelectionWire({
          state: 'CLOSED',
          phase: 'VERIFICATION',
          verifier: LEADER_C,
          closedAtMs: ORG_OPENED_AT + 5_400_000,
          outcome: 'SELECTED',
          selected: LEADER_A,
          countsAsFailedRound: false,
          members: [
            orgMemberWire(LEADER_B, TEAM_2_ID, { candidacy: 'STOOD', result: 'DROPPED', rank: 1 }),
            orgMemberWire(LEADER_A, TEAM_ID, { candidacy: 'STOOD', result: 'ACCEPTED', rank: 2, selected: true }),
            orgMemberWire(LEADER_C, TEAM_3_ID, { candidacy: 'DECLINED', verifierPool: 'DECLINED', mayVerify: null }),
          ],
          statements: [],
          turns: [],
        }),
      },
      { organizationId: ORG_ID, selectionId: ORG_SELECTION_ID },
    );
    expect(selection.selected?.participationId).toBe(MEMBER_A_PARTICIPATION_ID);
    expect(selection.replacementId).toBe(ORG_REPLACEMENT_ID);
  });

  it('decodes a vote and a round whose named leaders lost their rows with their deleted teams', () => {
    const motion = closedOrchestratorMotionWire({ electorate: [electorWire(LEADER_A, TEAM_ID, 'Alpha')], opinions: [], ballotActs: [] });
    expect(decodeOrchestratorMotionDetail({ motion }, { organizationId: ORG_ID, motionId: ORG_MOTION_ID }).electorateCount).toBe(2);
    const selection = orchestratorSelectionWire({
      state: 'CLOSED',
      phase: 'VERIFICATION',
      verifier: LEADER_C,
      closedAtMs: ORG_OPENED_AT + 5_400_000,
      outcome: 'SELECTED',
      selected: LEADER_A,
      countsAsFailedRound: false,
      members: [orgMemberWire(LEADER_B, TEAM_2_ID, { candidacy: 'STOOD', result: 'DROPPED', rank: 1 })],
      statements: [],
      turns: [],
    });
    expect(decodeOrchestratorSelectionDetail({ selection }, { organizationId: ORG_ID, selectionId: ORG_SELECTION_ID }).members).toHaveLength(1);
  });

  it('refuses a detail read that is not the requested vote or round, or belongs to another organization', () => {
    const motion = closedOrchestratorMotionWire();
    expect(decodeOrchestratorMotionDetail({ motion }, { organizationId: ORG_ID, motionId: ORG_MOTION_ID }).motionId).toBe(ORG_MOTION_ID);
    expect(() => decodeOrchestratorMotionDetail({ motion }, { organizationId: ORG_ID, motionId: OTHER_ID })).toThrow();
    expect(() => decodeOrchestratorSelectionDetail({ selection: orchestratorSelectionWire() }, { organizationId: OTHER_ID, selectionId: ORG_SELECTION_ID })).toThrow();
  });
});

describe('owner answer request', () => {
  it('sends APPOINT only with a listed candidate, any other answer without one, and only answers the decision offers', () => {
    const decision = decode(pending({ ownerDecision: orchestratorDecisionWire('ORCHESTRATOR_APPOINTMENT') })).ownerDecision;
    if (decision === null) throw new Error('expected a decision');
    const requestId = createRequestId();
    expect(orchestratorDecisionResolveRequest(ORG_ID, decision, { requestId, resolution: 'APPOINT', participationId: MEMBER_B_PARTICIPATION_ID }).body).toEqual({
      requestId,
      resolution: 'APPOINT',
      participationId: MEMBER_B_PARTICIPATION_ID,
    });
    expect(orchestratorDecisionResolveRequest(ORG_ID, decision, { requestId, resolution: 'KEEP_CURRENT', participationId: null }).body).toEqual({ requestId, resolution: 'KEEP_CURRENT', participationId: null });
    expect(() => orchestratorDecisionResolveRequest(ORG_ID, decision, { requestId, resolution: 'APPOINT', participationId: null })).toThrow(RangeError);
    expect(() => orchestratorDecisionResolveRequest(ORG_ID, decision, { requestId, resolution: 'APPOINT', participationId: MEMBER_C_PARTICIPATION_ID })).toThrow(RangeError);
    expect(() => orchestratorDecisionResolveRequest(ORG_ID, decision, { requestId, resolution: 'KEEP', participationId: null })).toThrow(RangeError);
  });
});

describe('Orchestrator vote record', () => {
  const nameOf = (id: string): string => `#${id.slice(0, 4)}`;

  it('lists each elector under the team it led, keeps one that left its seat, and shows exclusions and invalid acts', () => {
    const motion = decode(
      withMotion(
        closedOrchestratorMotionWire({
          electorate: [
            electorWire(LEADER_A, TEAM_ID, 'Alpha'),
            electorWire(LEADER_B, TEAM_2_ID, null, { stillLeader: false }),
            electorWire(LEADER_C, OTHER_ID, 'Gamma', { standing: 'UNRESPONSIVE' }),
          ],
        }),
      ),
    ).motion;
    if (motion === null) throw new Error('expected a vote');
    const model = orchestratorVoteModel(t, motion, nameOf);
    const [sol, luna, vega] = model.electors;
    expect(sol).toMatchObject({ name: 'Sol', affiliation: t('orchestratorGovernance.vote.affiliation', { team: 'Alpha' }), marks: [] });
    expect(sol?.opinion).toMatchObject({ kind: 'GIVEN' });
    expect(sol?.vote).toMatchObject({ kind: 'CAST', choice: 'YES', reason: 'Direct lead failed.' });
    expect(luna).toMatchObject({ affiliation: t('orchestratorGovernance.vote.affiliationUnnamed'), marks: ['NO_LONGER_LEADER'] });
    expect(luna?.opinion).toEqual({ kind: 'NONE' });
    expect(luna?.vote).toMatchObject({ kind: 'INVALID', code: 'NO_REPLY' });
    expect(vega).toMatchObject({ marks: ['UNRESPONSIVE'], vote: { kind: 'NOT_VOTING' } });
    expect(vega?.opinion).toMatchObject({ kind: 'GIVEN' });
    expect(model.outcome).toEqual({ kind: 'KEPT', detail: t('orchestratorGovernance.vote.result.RETAINED', { name: 'Astra' }) });
    expect(model.thresholds).toEqual({ electorate: 2, quorum: 2, minYes: 2 });
  });

  it('shows a vote that could not run (NOT_RUN, no tally): unstarted electors and who asks again', () => {
    const open = orchestratorMotionWire();
    const notRun = closedOrchestratorMotionWire({
      outcome: 'VOIDED',
      voidReason: 'NOT_RUN',
      tally: null,
      invalidCount: 0,
      ballotActs: [BALLOT_A],
      proceedings: { ...(open.proceedings as Wire), voidCause: 'NOT_RUN' },
    });
    const motion = decode(withMotion(notRun)).motion;
    if (motion === null) throw new Error('expected a vote');
    expect(motion.tally).toBeNull();
    const model = orchestratorVoteModel(t, motion, nameOf);
    expect(model.electors.find((item) => item.id === MEMBER_B_PARTICIPATION_ID)?.vote).toEqual({ kind: 'NOT_STARTED' });
    expect(model.outcome).toEqual({ kind: 'VOID', detail: t('orchestratorGovernance.vote.result.notRunSignal') });
    expect(model.grounds.summary).toBe(t('orchestratorGovernance.vote.grounds.POOR_DIRECT_RESULT'));
  });
});

describe('selection member role', () => {
  const member = (overrides: Partial<OrchestratorSelectionMember>): OrchestratorSelectionMember => {
    const selection = decodeOrchestratorSelectionDetail({ selection: orchestratorSelectionWire() }, { organizationId: ORG_ID, selectionId: ORG_SELECTION_ID });
    const base = selection.members[0];
    if (base === undefined) throw new Error('expected a member');
    return { ...base, candidacy: null, ...overrides };
  };
  const keysOf = (overrides: Partial<OrchestratorSelectionMember>, verifierId: string | null = null): readonly string[] =>
    memberRoleKeys(memberRole(member(overrides), verifierId));
  const A = MEMBER_A_PARTICIPATION_ID;

  it.each<[string, Partial<OrchestratorSelectionMember>, string | null, readonly string[]]>([
    ['stood', { candidacy: 'STOOD' }, null, ['orchestratorGovernance.role.stood']],
    ['declined, may verify', { candidacy: 'DECLINED', verifierPool: 'DECLINED', mayVerify: true }, null, ['orchestratorGovernance.role.declined', 'orchestratorGovernance.role.pool.mayVerify']],
    ['asked, turn never ran', { candidacy: 'NOT_RUN' }, null, ['orchestratorGovernance.role.notRun']],
    ['asked, not answered yet', { candidacy: 'PENDING' }, null, ['orchestratorGovernance.role.pending']],
    ['answer not valid', { candidacy: 'INVALID' }, null, ['orchestratorGovernance.role.invalid']],
    [
      'not qualified, in the pool without standing',
      { disqualifiedReason: 'BELOW_MINIMUM_WORK', verifierPool: 'NOT_QUALIFIED', mayVerify: false },
      null,
      ['orchestratorGovernance.role.notQualified', 'orchestratorGovernance.role.pool.noStanding'],
    ],
    ['verifying because not qualified', { disqualifiedReason: 'BELOW_MINIMUM_WORK', verifierPool: 'NOT_QUALIFIED', mayVerify: true }, A, ['orchestratorGovernance.role.verifying.NOT_QUALIFIED']],
    ['verifying because it declined', { candidacy: 'DECLINED', verifierPool: 'DECLINED', mayVerify: true }, A, ['orchestratorGovernance.role.verifying.DECLINED']],
    ['verifying after an earlier round', { fixedRole: 'VERIFIED_EARLIER', verifierPool: 'EARLIER_ROUND', mayVerify: true }, A, ['orchestratorGovernance.role.verifying.EARLIER_ROUND']],
    ['declined in an earlier round', { fixedRole: 'DECLINED_EARLIER', verifierPool: 'EARLIER_ROUND', mayVerify: true }, null, ['orchestratorGovernance.role.fixed.DECLINED_EARLIER', 'orchestratorGovernance.role.pool.mayVerify']],
    ['not eligible: open recall', { eligibility: 'OPEN_RECALL' }, null, ['orchestratorGovernance.role.notEligible.OPEN_RECALL']],
    ['not eligible: unresponsive', { eligibility: 'UNRESPONSIVE' }, null, ['orchestratorGovernance.role.notEligible.UNRESPONSIVE']],
  ])('%s', (_name, overrides, verifierId, expected) => {
    expect(keysOf(overrides, verifierId)).toEqual(expected);
  });
});
