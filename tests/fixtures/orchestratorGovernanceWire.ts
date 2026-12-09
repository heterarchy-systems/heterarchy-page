/** Wire fixtures for organization-level governance (organization slice 6): the leaders' vote on the Orchestrator. */
import {
  MEMBER_A_PARTICIPATION_ID,
  MEMBER_A_PROFILE_ID,
  MEMBER_B_PARTICIPATION_ID,
  MEMBER_B_PROFILE_ID,
  ORCH_PARTICIPATION_ID,
  ORCH_PROFILE_ID,
  ORG_ID,
  TEAM_ID,
} from './nativeOrganizationWire';
import { successorPolicyWire } from './organizationGovernanceWire';
import { MEMBER_C_PARTICIPATION_ID, MEMBER_C_PROFILE_ID } from './organizationMissionWire';

type Wire = Record<string, unknown>;

export const TEAM_2_ID = '5c5c5c5c-5c5c-4c5c-8c5c-5c5c5c5c5c5c';
export const TEAM_3_ID = '6d6d6d6d-6d6d-4d6d-8d6d-6d6d6d6d6d6d';
export const ORG_MOTION_ID = '1e1e1e1e-1e1e-4e1e-8e1e-1e1e1e1e1e1e';
export const ORG_SELECTION_ID = '2f2f2f2f-2f2f-4f2f-8f2f-2f2f2f2f2f2f';
export const ORG_DECISION_ID = '3a3a3a3a-3a3a-4a3a-8a3a-3a3a3a3a3a3a';
export const ORG_SIGNAL_ID = '4b4b4b4b-4b4b-4b4b-8b4b-4b4b4b4b4b4b';
export const ORG_MISSION_ID = '7e7e7e7e-7e7e-4e7e-8e7e-7e7e7e7e7e7e';
export const ORG_OPINION_A_TURN = '8f8f8f8f-8f8f-4f8f-8f8f-8f8f8f8f8f8f';
export const ORG_OPINION_C_TURN = '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a9a';
export const ORG_BALLOT_A_TURN = 'abababab-abab-4bab-8bab-abababababab';
export const ORG_BALLOT_B_TURN = 'bcbcbcbc-bcbc-4cbc-8cbc-bcbcbcbcbcbc';
export const ORG_STATEMENT_A_TURN = 'cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcdcd';
export const ORG_STATEMENT_B_TURN = 'dededede-dede-4ede-8ede-dededededede';
export const ORG_REPLACEMENT_ID = 'fafafafa-fafa-4afa-8afa-fafafafafafa';
const FILLER_ID = 'efefefef-efef-4fef-8fef-efefefefefef';

export const ORG_OPENED_AT = Date.UTC(2026, 11, 10, 10, 0);
export const ORG_OPINIONS_DEADLINE = ORG_OPENED_AT + 600_000;
export const ORG_BALLOTS_DEADLINE = ORG_OPINIONS_DEADLINE + 600_000;
export const SEATED_AT = Date.UTC(2026, 11, 1, 9, 0);

export const namedWire = (participationId: string, profileId: string, displayName: string | null): Wire => ({ participationId, profileId, displayName });
export const ORCH = namedWire(ORCH_PARTICIPATION_ID, ORCH_PROFILE_ID, 'Astra');
export const LEADER_A = namedWire(MEMBER_A_PARTICIPATION_ID, MEMBER_A_PROFILE_ID, 'Sol');
export const LEADER_B = namedWire(MEMBER_B_PARTICIPATION_ID, MEMBER_B_PROFILE_ID, 'Luna');
export const LEADER_C = namedWire(MEMBER_C_PARTICIPATION_ID, MEMBER_C_PROFILE_ID, 'Vega');
export const BALLOT_A: Wire = { voter: LEADER_A, turnId: ORG_BALLOT_A_TURN, kind: 'YES', reason: 'Direct lead failed.', invalidCode: null, recordedAtMs: ORG_OPINIONS_DEADLINE + 30_000 };
const actorOf = (named: Wire): Wire => ({ participationId: named.participationId, profileId: named.profileId });

export function electorWire(elector: Wire, teamId: string, teamName: string | null, overrides: Wire = {}): Wire {
  return { elector, teamId, teamName, leadershipRevisionAtOpen: 2, standing: 'COUNTED', stillLeader: true, ...overrides };
}

/** A mission in a team the Orchestrator led directly closed with 2 of 10 stars accepted. */
export function orchestratorSignalWire(overrides: Wire = {}): Wire {
  return {
    signalId: ORG_SIGNAL_ID,
    kind: 'POOR_DIRECT_RESULT',
    groundsKey: ORG_MISSION_ID,
    seatRevision: 1,
    orchestratorParticipationId: ORCH_PARTICIPATION_ID,
    facts: {
      teamId: TEAM_3_ID,
      teamName: 'Gamma',
      leadershipRevision: 1,
      missionId: ORG_MISSION_ID,
      dispositionId: FILLER_ID,
      planId: FILLER_ID,
      planRevision: 1,
      acceptedStars: 2,
      totalStars: 10,
      obligations: 3,
      planStartedAtMs: ORG_OPENED_AT - 7_200_000,
      decidedAtMs: ORG_OPENED_AT - 60_000,
    },
    detectedAtMs: ORG_OPENED_AT - 30_000,
    state: 'OPENED',
    motionId: ORG_MOTION_ID,
    decisionId: null,
    closeReason: null,
    retryAfterMs: null,
    closedAtMs: null,
    ...overrides,
  };
}

/**
 * An open vote in its ballot phase: Sol (Alpha) and Luna (Beta) count, Vega (Gamma) is excluded as
 * unresponsive. Sol and Vega gave opinions; Sol voted yes.
 */
export function orchestratorMotionWire(overrides: Wire = {}): Wire {
  return {
    motionId: ORG_MOTION_ID,
    organizationId: ORG_ID,
    seatRevision: 1,
    subject: ORCH,
    state: 'OPEN',
    openedAtMs: ORG_OPENED_AT,
    closedAtMs: null,
    electorateCount: 2,
    requiredQuorum: 2,
    minimumYes: 2,
    outcome: null,
    voidReason: null,
    tally: null,
    invalidCount: 0,
    electorate: [
      electorWire(LEADER_A, TEAM_ID, 'Alpha'),
      electorWire(LEADER_B, TEAM_2_ID, 'Beta'),
      electorWire(LEADER_C, TEAM_3_ID, 'Gamma', { standing: 'UNRESPONSIVE' }),
    ],
    proceedings: {
      origin: 'SIGNAL',
      signal: orchestratorSignalWire(),
      ownerGrounds: null,
      phase: 'BALLOTS',
      opinionsDeadlineMs: ORG_OPINIONS_DEADLINE,
      ballotsDeadlineMs: ORG_BALLOTS_DEADLINE,
      ballotsStartedAtMs: ORG_OPINIONS_DEADLINE,
      voidCause: null,
    },
    opinions: [
      { author: LEADER_A, turnId: ORG_OPINION_A_TURN, opinion: 'Gamma lost two missions under direct lead.', recordedAtMs: ORG_OPENED_AT + 60_000 },
      { author: LEADER_C, turnId: ORG_OPINION_C_TURN, opinion: 'One bad mission is not a pattern.', recordedAtMs: ORG_OPENED_AT + 90_000 },
    ],
    ballotActs: [BALLOT_A],
    exclusions: [{ member: LEADER_C, reason: 'UNRESPONSIVE' }],
    turns: [],
    ...overrides,
  };
}

/** The same vote, closed: Sol voted yes and Luna sent no reply (INVALID); both count toward the quorum, 1 yes of 2 needed, so it is kept. */
export function closedOrchestratorMotionWire(overrides: Wire = {}): Wire {
  return orchestratorMotionWire({
    state: 'CLOSED',
    closedAtMs: ORG_BALLOTS_DEADLINE,
    outcome: 'RETAINED',
    tally: { yesCount: 1, noCount: 0, abstainCount: 0, absentCount: 1 },
    invalidCount: 1,
    ballotActs: [
      BALLOT_A,
      { voter: LEADER_B, turnId: ORG_BALLOT_B_TURN, kind: 'INVALID', reason: null, invalidCode: 'NO_REPLY', recordedAtMs: ORG_BALLOTS_DEADLINE },
    ],
    ...overrides,
  });
}

export function orgMemberWire(leader: Wire, teamId: string, overrides: Wire = {}): Wire {
  return {
    leader,
    teamId,
    teamName: 'Alpha',
    leadershipRevisionAtOpen: 2,
    joinedAtMs: SEATED_AT,
    acceptedCount: 8,
    highDifficultyAcceptedCount: 3,
    acceptedWeight: 30,
    assignedWeight: 40,
    disqualifiedReason: null,
    eligibility: 'ELIGIBLE',
    fixedRole: null,
    candidacy: null,
    verifierPool: null,
    mayVerify: null,
    result: null,
    rank: null,
    tied: false,
    selected: false,
    ...overrides,
  };
}

export function orgStatementWire(candidate: Wire, turnId: string, overrides: Wire = {}): Wire {
  return {
    turnId,
    candidate: actorOf(candidate),
    state: 'VALID',
    invalidReason: null,
    declineReason: null,
    sections: { goal: 'Keep teams shipping', plan: 'Lead Gamma directly', risks: 'Overload; delegate', handover: 'Weekly notes', citations: [] },
    recordedAtMs: ORG_OPENED_AT + 3_700_000,
    judgments: [],
    ...overrides,
  };
}

export function orgStatementTurnWire(actor: Wire, turnId: string, overrides: Wire = {}): Wire {
  return {
    turnId,
    subjectKind: 'ORCHESTRATOR_STATEMENT',
    subjectId: ORG_SELECTION_ID,
    actor: actorOf(actor),
    attempt: 1,
    state: 'COMPLETED',
    engine: 'claude',
    model: 'fable-5-2',
    runId: null,
    failureCode: null,
    releaseCount: 0,
    lastReleaseCode: null,
    createdAtMs: ORG_OPENED_AT + 3_600_000,
    finishedAtMs: ORG_OPENED_AT + 3_700_000,
    ...overrides,
  };
}

/** An open round in its statements phase: Sol and Luna were asked; Sol stood, Luna has not answered. */
export function orchestratorSelectionWire(overrides: Wire = {}): Wire {
  return {
    selectionId: ORG_SELECTION_ID,
    organizationId: ORG_ID,
    replacementId: ORG_REPLACEMENT_ID,
    seatRevision: 1,
    round: 1,
    state: 'OPEN',
    phase: 'STATEMENTS',
    verifier: null,
    openedAtMs: ORG_OPENED_AT + 3_600_000,
    statementsDeadlineMs: ORG_OPENED_AT + 4_500_000,
    verificationDeadlineMs: ORG_OPENED_AT + 5_400_000,
    verificationStartedAtMs: null,
    closedAtMs: null,
    outcome: null,
    notSelectedReason: null,
    voidReason: null,
    selected: null,
    countsAsFailedRound: null,
    members: [
      orgMemberWire(LEADER_A, TEAM_ID, { candidacy: 'STOOD' }),
      orgMemberWire(LEADER_B, TEAM_2_ID, { teamName: 'Beta', candidacy: 'PENDING' }),
    ],
    statements: [orgStatementWire(LEADER_A, ORG_STATEMENT_A_TURN)],
    turns: [orgStatementTurnWire(LEADER_A, ORG_STATEMENT_A_TURN), orgStatementTurnWire(LEADER_B, ORG_STATEMENT_B_TURN, { state: 'DISPATCHED', finishedAtMs: null })],
    ...overrides,
  };
}

export function replacementWire(overrides: Wire = {}): Wire {
  return {
    replacementId: ORG_REPLACEMENT_ID,
    seatRevision: 1,
    state: 'PENDING',
    causeKind: 'MOTION',
    causeId: ORG_MOTION_ID,
    failedRounds: 0,
    openedAtMs: ORG_BALLOTS_DEADLINE,
    closedAtMs: null,
    closedBy: null,
    ...overrides,
  };
}

const DECISION_OBJECTS = {
  ORCHESTRATOR_REVIEW: { cause: 'RETAINED_BEFORE', allowedResolutions: ['KEEP', 'REPLACE'] },
  ORCHESTRATOR_APPOINTMENT: { cause: 'NO_DISINTERESTED_VERIFIER', allowedResolutions: ['APPOINT', 'KEEP_CURRENT'] },
  ORCHESTRATOR_SELECTION_STALLED: { cause: 'FAILED_ROUNDS', allowedResolutions: ['RETRY', 'KEEP_CURRENT'] },
} as const;

/** An open decision of `kind`, carrying exactly the object of its kind. */
export function orchestratorDecisionWire(kind: keyof typeof DECISION_OBJECTS, overrides: Wire = {}): Wire {
  const accepted = (leader: Wire, teamId: string, rank: number, turnId: string): Wire => ({
    member: orgMemberWire(leader, teamId, { candidacy: 'STOOD', verifierPool: null, rank }),
    statement: orgStatementWire(leader, turnId),
  });
  return {
    decisionId: ORG_DECISION_ID,
    kind,
    ...DECISION_OBJECTS[kind],
    state: 'OPEN',
    seatRevision: 1,
    openedAtMs: ORG_OPENED_AT + 6_000_000,
    closedAtMs: null,
    resolution: null,
    appointed: null,
    countsAsRetention: null,
    review:
      kind === 'ORCHESTRATOR_REVIEW'
        ? { signal: orchestratorSignalWire({ state: 'ESCALATED', motionId: null, decisionId: ORG_DECISION_ID }), ownerGrounds: null, priorMotion: closedOrchestratorMotionWire(), priorDecisionId: null }
        : null,
    appointment:
      kind === 'ORCHESTRATOR_APPOINTMENT'
        ? {
            selectionId: ORG_SELECTION_ID,
            candidates: [accepted(LEADER_B, TEAM_2_ID, 1, ORG_STATEMENT_B_TURN), accepted(LEADER_A, TEAM_ID, 2, ORG_STATEMENT_A_TURN)],
          }
        : null,
    stalled: kind === 'ORCHESTRATOR_SELECTION_STALLED' ? { failedRounds: 3, lastSelectionId: ORG_SELECTION_ID } : null,
    ...overrides,
  };
}

export function orgLeaderWire(leader: Wire, teamId: string, teamName: string, overrides: Wire = {}): Wire {
  return { teamId, teamName, leader, leadershipRevision: 2, standing: 'COUNTED', candidateBlock: null, disqualifiedReason: null, ...overrides };
}

export function emptyHistoryWire(overrides: Wire = {}): Wire {
  return { seats: [], motions: [], selections: [], decisions: [], ...overrides };
}

/** A seated Orchestrator with three leaders (Gamma's unresponsive) and nothing open. */
export function orchestratorGovernanceWire(overrides: Wire = {}): Wire {
  return {
    organizationId: ORG_ID,
    orchestrator: {
      actor: ORCH,
      seatRevision: 1,
      seatedAtMs: SEATED_AT,
      standing: 'SEATED',
      retention: null,
      verifierMistakes: 1,
      verifierBaselineMs: SEATED_AT,
    },
    policy: {
      leaderCount: 3,
      countedLeaderCount: 2,
      votePossible: true,
      requiredQuorum: 2,
      minimumYes: 2,
      opinionsWindowMs: 600_000,
      ballotsWindowMs: 600_000,
      verifierMistakesBeforeReplacement: 2,
      failedRoundsBeforeOwner: 3,
      successorPolicy: successorPolicyWire(),
    },
    leaders: [
      orgLeaderWire(LEADER_A, TEAM_ID, 'Alpha'),
      orgLeaderWire(LEADER_B, TEAM_2_ID, 'Beta', { disqualifiedReason: 'BELOW_MINIMUM_RATE' }),
      orgLeaderWire(LEADER_C, TEAM_3_ID, 'Gamma', { standing: 'UNRESPONSIVE', candidateBlock: 'UNRESPONSIVE' }),
    ],
    pendingSignals: [],
    replacement: null,
    motion: null,
    selection: null,
    ownerDecision: null,
    history: emptyHistoryWire(),
    ...overrides,
  };
}
