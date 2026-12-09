import { describe, expect, it } from 'vitest';
import { decodeOrganizationMotionDetail, decodeOrganizationTeamGovernance } from '../../src/renderer/api/organizationGovernanceDecoders';
import { recallFollowUps } from '../../src/renderer/components/center/governance/governanceRules';
import { recallVoteModel } from '../../src/renderer/components/center/governance/recallVoteModel';
import { phaseSteps, voteCounts, type VoteElector } from '../../src/renderer/components/center/governance/voteRecordModel';
import { i18n } from '../../src/renderer/i18n';
import { MEMBER_A_PARTICIPATION_ID, MEMBER_B_PARTICIPATION_ID, ORG_ID, TEAM_ID } from '../fixtures/nativeOrganizationWire';
import { MEMBER_C_PARTICIPATION_ID } from '../fixtures/organizationMissionWire';
import {
  BALLOTS_DEADLINE,
  MEMBER_D_PARTICIPATION_ID,
  MEMBER_E_PARTICIPATION_ID,
  MOTION_ID,
  SELECTION_ID,
  agentRecallWire,
  governanceWire,
  motionSummaryWire,
  openRecallWire,
  selectionSummaryWire,
} from '../fixtures/organizationGovernanceWire';

const SCOPE = { organizationId: ORG_ID, teamId: TEAM_ID, motionId: MOTION_ID };
const t = i18n.t.bind(i18n);
const nameOf = (participationId: string): string => `ledger:${participationId.slice(0, 4)}`;

function model(wire: Record<string, unknown>) {
  return recallVoteModel(t, decodeOrganizationMotionDetail({ motion: wire }, SCOPE), nameOf);
}

function row(electors: readonly VoteElector[], id: string): VoteElector {
  const found = electors.find((elector) => elector.id === id);
  if (found === undefined) throw new Error(`no row for ${id}`);
  return found;
}

const proceedings = (patch: Record<string, unknown>): Record<string, unknown> => {
  const base = agentRecallWire().proceedings;
  return { ...(typeof base === 'object' && base !== null ? base : {}), ...patch };
};

describe('recall vote record', () => {
  it('lists every elector once: the opinion and the vote side by side, invalid with why, the excluded and the subject marked', () => {
    const { electors, timeline } = model(agentRecallWire());
    expect(electors.map((elector) => elector.id)).toEqual([
      MEMBER_B_PARTICIPATION_ID,
      MEMBER_C_PARTICIPATION_ID,
      MEMBER_E_PARTICIPATION_ID,
      MEMBER_D_PARTICIPATION_ID,
      MEMBER_A_PARTICIPATION_ID,
    ]);
    expect(row(electors, MEMBER_B_PARTICIPATION_ID)).toMatchObject({ name: 'Bora', opinion: { kind: 'GIVEN' }, vote: { kind: 'CAST', choice: 'YES' } });
    expect(row(electors, MEMBER_C_PARTICIPATION_ID)).toMatchObject({ opinion: { kind: 'GIVEN' }, vote: { kind: 'INVALID', code: 'NO_REPLY' } });
    expect(row(electors, MEMBER_C_PARTICIPATION_ID).name).toBe(nameOf(MEMBER_C_PARTICIPATION_ID));
    expect(row(electors, MEMBER_E_PARTICIPATION_ID)).toMatchObject({ opinion: { kind: 'NONE' }, vote: { kind: 'WAITING' } });
    expect(row(electors, MEMBER_D_PARTICIPATION_ID)).toMatchObject({ name: 'Dana', marks: ['UNRESPONSIVE'], opinion: { kind: 'NONE' }, vote: { kind: 'NOT_VOTING' } });
    expect(row(electors, MEMBER_A_PARTICIPATION_ID)).toMatchObject({ marks: ['SUBJECT'], opinion: { kind: 'NOT_ASKED' }, vote: { kind: 'NOT_VOTING' } });
    expect(voteCounts(electors)).toEqual({ yes: 1, no: 0, abstain: 0, invalid: 1, participation: 2 });
    expect(phaseSteps(timeline).map((step) => step.state)).toEqual(['done', 'done', 'current', 'upcoming']);
    expect(phaseSteps(timeline)[2]?.deadlineMs).toBe(BALLOTS_DEADLINE);
  });

  it('shows an opinion given while the ballot is still to come, and electors still to give one during the opinions', () => {
    const opinions = model(agentRecallWire({ ballotActs: [], invalidCount: 0, proceedings: proceedings({ phase: 'OPINIONS', ballotsStartedAtMs: null }) }));
    expect(row(opinions.electors, MEMBER_C_PARTICIPATION_ID)).toMatchObject({ opinion: { kind: 'GIVEN' }, vote: { kind: 'WAITING' } });
    expect(row(opinions.electors, MEMBER_E_PARTICIPATION_ID).opinion).toEqual({ kind: 'WAITING' });
    expect(phaseSteps(opinions.timeline).map((step) => step.state)).toEqual(['done', 'current', 'upcoming', 'upcoming']);
  });

  it('reads a vote voided because it could not run as void with that cause, and those never run as without a vote', () => {
    const notRun = model(
      agentRecallWire({
        state: 'CLOSED',
        outcome: 'VOIDED',
        voidReason: 'NOT_RUN',
        closedAtMs: BALLOTS_DEADLINE,
        proceedings: proceedings({ voidCause: 'NOT_RUN' }),
      }),
    );
    expect(notRun.outcome).toEqual({ kind: 'VOID', detail: t('organizationGovernance.result.voidNotRunSignal') });
    const ownerNotRun = model(
      agentRecallWire({
        state: 'CLOSED',
        outcome: 'VOIDED',
        voidReason: 'NOT_RUN',
        closedAtMs: BALLOTS_DEADLINE,
        proceedings: proceedings({ voidCause: 'NOT_RUN', origin: 'OWNER_REQUEST', signal: null, ownerGrounds: null }),
      }),
    );
    expect(ownerNotRun.outcome).toEqual({ kind: 'VOID', detail: t('organizationGovernance.result.voidNotRunOwner') });
    expect(row(notRun.electors, MEMBER_E_PARTICIPATION_ID).vote).toEqual({ kind: 'NOT_STARTED' });
    expect(phaseSteps(notRun.timeline).map((step) => step.state)).toEqual(['done', 'done', 'done', 'done']);
  });

  it('keeps a legacy operator vote readable: no opinion step, ballots from the opening, recorded choices', () => {
    const legacy = model(openRecallWire());
    expect(legacy.grounds.summary).toBe(t('organizationGovernance.recall.groundsLegacy'));
    expect(phaseSteps(legacy.timeline).map((step) => [step.key, step.state])).toEqual([
      ['GROUNDS', 'done'],
      ['OPINIONS', 'skipped'],
      ['BALLOTS', 'current'],
      ['RESULT', 'upcoming'],
    ]);
    expect(row(legacy.electors, MEMBER_B_PARTICIPATION_ID)).toMatchObject({ opinion: { kind: 'NOT_ASKED' }, vote: { kind: 'CAST', choice: 'YES', reason: null } });
    expect(row(legacy.electors, MEMBER_C_PARTICIPATION_ID).vote).toEqual({ kind: 'WAITING' });
    expect(row(legacy.electors, MEMBER_D_PARTICIPATION_ID)).toMatchObject({ marks: ['INELIGIBLE'], vote: { kind: 'NOT_VOTING' } });
    expect(row(legacy.electors, MEMBER_E_PARTICIPATION_ID).marks).toEqual(['LEFT']);
  });

  it('gives the grounds as facts in words: the stars, obligations, decided time and mission, or the owner’s text', () => {
    const signal = model(agentRecallWire());
    expect(signal.grounds.facts[0]).toBe(t('organizationGovernance.signal.stars', { accepted: 3, total: 10, obligations: 4 }));
    const owner = model(agentRecallWire({ proceedings: proceedings({ origin: 'OWNER_REQUEST', signal: null, ownerGrounds: 'Scope keeps slipping' }) }));
    expect(owner.grounds).toEqual({ summary: t('organizationGovernance.recall.groundsOwner'), facts: ['Scope keeps slipping'] });
  });
});

describe('what followed a recall', () => {
  it('links the following selection only when it is the one first round between the recall and the next motion', () => {
    const recalled = decodeOrganizationMotionDetail(
      { motion: agentRecallWire({ state: 'CLOSED', outcome: 'RECALLED', closedAtMs: BALLOTS_DEADLINE, tally: { yesCount: 2, noCount: 0, abstainCount: 0, absentCount: 1 } }) },
      SCOPE,
    );
    const after = (round: number, openedAtMs: number) =>
      selectionSummaryWire({ selectionId: `b7b7b7b7-b7b7-4b7b-8b7b-b7b7b7b7b7b${String(round)}`, round, state: 'CLOSED', outcome: 'NOT_SELECTED', notSelectedReason: 'EXACT_TIE', openedAtMs, closedAtMs: openedAtMs + 1 });
    const followUps = (selections: readonly unknown[], motions: readonly unknown[] = []) =>
      recallFollowUps(recalled, decodeOrganizationTeamGovernance(governanceWire({ selections, motions }), TEAM_ID));

    expect(followUps([selectionSummaryWire({ openedAtMs: BALLOTS_DEADLINE + 5 })])).toEqual([{ kind: 'selection', selectionId: SELECTION_ID, round: 1 }]);
    expect(followUps([after(2, BALLOTS_DEADLINE + 5)])).toEqual([]);
    expect(followUps([after(1, BALLOTS_DEADLINE + 5), selectionSummaryWire({ openedAtMs: BALLOTS_DEADLINE + 9 })])).toEqual([]);
    const nextRecall = motionSummaryWire({ motionId: '5c5c5c5c-5c5c-4c5c-8c5c-5c5c5c5c5c5c', state: 'CLOSED', outcome: 'RETAINED', openedAtMs: BALLOTS_DEADLINE + 2, closedAtMs: BALLOTS_DEADLINE + 3 });
    expect(followUps([selectionSummaryWire({ openedAtMs: BALLOTS_DEADLINE + 5 })], [nextRecall])).toEqual([]);
  });
});
