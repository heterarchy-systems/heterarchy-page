/** Wire fixtures for organization governance contract tests (contract organization-slice3 v1.1 and slice4 v2). */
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
import { MEMBER_C_PARTICIPATION_ID, MEMBER_C_PROFILE_ID, leadershipWire } from './organizationMissionWire';

export const MOTION_ID = 'a7a7a7a7-a7a7-4a7a-8a7a-a7a7a7a7a7a7';
export const DISPOSITION_ID = 'b8b8b8b8-b8b8-4b8b-8b8b-b8b8b8b8b8b8';
export const MEMBER_D_PROFILE_ID = 'c9c9c9c9-c9c9-4c9c-8c9c-c9c9c9c9c9c9';
export const MEMBER_D_PARTICIPATION_ID = 'd0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0';
export const MEMBER_E_PROFILE_ID = 'e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e1e1';
export const MEMBER_E_PARTICIPATION_ID = 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2';
export const OPENED_AT = Date.UTC(2026, 11, 10, 9, 0);
export const DEADLINE = OPENED_AT + 300_000;

type Wire = Record<string, unknown>;

export function activeLeadershipWire(overrides: Wire = {}): Wire {
  return leadershipWire({
    state: 'ACTIVE',
    leaderParticipationId: MEMBER_A_PARTICIPATION_ID,
    leaderProfileId: MEMBER_A_PROFILE_ID,
    revision: 2,
    basis: 'MERIT_SELECTED',
    ...overrides,
  });
}

export function rosterWire(participationId: string, profileId: string, overrides: Wire = {}): Wire {
  return {
    participationId,
    profileId,
    joinedAtMs: OPENED_AT - 7_200_000,
    joined: true,
    position: 'MEMBER',
    eligibility: 'TENURE',
    performanceDispositionId: null,
    acceptedWeight: null,
    obligationWeight: null,
    ...overrides,
  };
}

/**
 * A five-member recall: the incumbent A is excluded; B votes by tenure, C by performance, D is ineligible
 * and E left the team after the vote opened. B has voted.
 */
export function openRecallWire(overrides: Wire = {}): Wire {
  return {
    motionId: MOTION_ID,
    organizationId: ORG_ID,
    teamId: TEAM_ID,
    kind: 'RECALL',
    state: 'OPEN',
    revision: 1,
    leadershipRevisionAtOpen: 2,
    leadershipRevisionAfter: null,
    incumbentParticipationId: MEMBER_A_PARTICIPATION_ID,
    incumbentProfileId: MEMBER_A_PROFILE_ID,
    nomineeParticipationId: null,
    nomineeProfileId: null,
    registeredMemberCount: 5,
    incumbentIncluded: false,
    electorateCount: 3,
    requiredQuorum: 2,
    minimumYesVotes: 2,
    openedAtMs: OPENED_AT,
    deadlineAtMs: DEADLINE,
    closedAtMs: null,
    outcome: null,
    voidReason: null,
    lockoutUntilMs: null,
    tally: null,
    roster: [
      rosterWire(MEMBER_A_PARTICIPATION_ID, MEMBER_A_PROFILE_ID, { position: 'INCUMBENT', eligibility: 'EXCLUDED_INCUMBENT' }),
      rosterWire(MEMBER_B_PARTICIPATION_ID, MEMBER_B_PROFILE_ID),
      rosterWire(MEMBER_C_PARTICIPATION_ID, MEMBER_C_PROFILE_ID, {
        joinedAtMs: OPENED_AT - 600_000,
        eligibility: 'FINALIZED_PERFORMANCE',
        performanceDispositionId: DISPOSITION_ID,
        acceptedWeight: 31,
        obligationWeight: 100,
      }),
      rosterWire(MEMBER_D_PARTICIPATION_ID, MEMBER_D_PROFILE_ID, { joinedAtMs: OPENED_AT - 600_000, eligibility: 'INELIGIBLE' }),
      rosterWire(MEMBER_E_PARTICIPATION_ID, MEMBER_E_PROFILE_ID, { joined: false }),
    ],
    ballots: [
      { voterParticipationId: MEMBER_B_PARTICIPATION_ID, voterProfileId: MEMBER_B_PROFILE_ID, sequence: 1, choice: 'YES', recordedAtMs: OPENED_AT + 1_000 },
    ],
    ...overrides,
  };
}

/** A successor election voided because the nominee left: closed, no tally. */
export function voidedElectionWire(overrides: Wire = {}): Wire {
  return openRecallWire({
    kind: 'SUCCESSOR_ELECTION',
    state: 'CLOSED',
    revision: 2,
    incumbentParticipationId: null,
    incumbentProfileId: null,
    nomineeParticipationId: MEMBER_B_PARTICIPATION_ID,
    nomineeProfileId: MEMBER_B_PROFILE_ID,
    registeredMemberCount: 2,
    electorateCount: 2,
    closedAtMs: OPENED_AT + 60_000,
    outcome: 'VOIDED',
    voidReason: 'NOMINEE_LEFT',
    roster: [rosterWire(MEMBER_A_PARTICIPATION_ID, MEMBER_A_PROFILE_ID), rosterWire(MEMBER_B_PARTICIPATION_ID, MEMBER_B_PROFILE_ID, { position: 'NOMINEE', joined: false })],
    ballots: [],
    ...overrides,
  });
}

export function motionSummaryWire(overrides: Wire = {}): Wire {
  return {
    motionId: MOTION_ID,
    kind: 'RECALL',
    state: 'OPEN',
    outcome: null,
    voidReason: null,
    openedAtMs: OPENED_AT,
    deadlineAtMs: DEADLINE,
    closedAtMs: null,
    lockoutUntilMs: null,
    ...overrides,
  };
}

export function successorPolicyWire(overrides: Wire = {}): Wire {
  return { minAccepted: 5, minHighDifficultyAccepted: 2, highDifficultyStars: 4, minRatePercent: 30, maxStars: 5, ...overrides };
}

export function governanceStateWire(overrides: Wire = {}): Wire {
  return {
    openMotion: null,
    recallLockedUntilMs: null,
    openSelection: null,
    ownerDecision: null,
    successorStanding: 'NOT_APPLICABLE',
    successorWaiting: null,
    successorPolicy: successorPolicyWire(),
    ...overrides,
  };
}

export function governanceWire(overrides: Wire = {}): Wire {
  return {
    teamId: TEAM_ID,
    leadership: activeLeadershipWire(),
    governance: governanceStateWire(),
    motions: [],
    selections: [],
    ...overrides,
  };
}

// --- Slice 4: system-run successor selection ---

export const SELECTION_ID = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
export const DECISION_ID = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2';
export const TURN_B_ID = 'c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3';
export const TURN_C_ID = 'd4d4d4d4-d4d4-4d4d-8d4d-d4d4d4d4d4d4';
export const TURN_D_ID = 'e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e5e5';
export const TURN_VERDICT_ID = 'f6f6f6f6-f6f6-4f6f-8f6f-f6f6f6f6f6f6';
export const RUN_ID = '0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b';
export const CITED_MISSION_ID = '0c0c0c0c-0c0c-4c0c-8c0c-0c0c0c0c0c0c';
export const SELECTION_OPENED_AT = OPENED_AT + 3_600_000;
export const STATEMENTS_DEADLINE = SELECTION_OPENED_AT + 900_000;
export const VERIFICATION_DEADLINE = STATEMENTS_DEADLINE + 900_000;

export function selectionSummaryWire(overrides: Wire = {}): Wire {
  return {
    selectionId: SELECTION_ID,
    round: 1,
    state: 'OPEN',
    phase: 'STATEMENTS',
    outcome: null,
    notSelectedReason: null,
    voidReason: null,
    selectedParticipationId: null,
    openedAtMs: SELECTION_OPENED_AT,
    statementsDeadlineMs: STATEMENTS_DEADLINE,
    verificationDeadlineMs: VERIFICATION_DEADLINE,
    closedAtMs: null,
    ...overrides,
  };
}

export function ownerDecisionWire(overrides: Wire = {}): Wire {
  return {
    decisionId: DECISION_ID,
    kind: 'SUCCESSOR_SELECTION_STALLED',
    state: 'OPEN',
    leadershipRevisionAtOpen: 3,
    openingSelectionId: SELECTION_ID,
    openedAtMs: VERIFICATION_DEADLINE,
    resolution: null,
    closedAtMs: null,
    ...overrides,
  };
}

const actor = (participationId: string, profileId: string): Wire => ({ participationId, profileId });

export function selectionMemberWire(participationId: string, profileId: string, overrides: Wire = {}): Wire {
  return {
    participationId,
    profileId,
    joinedAtMs: OPENED_AT - 7_200_000,
    acceptedCount: 6,
    highDifficultyAcceptedCount: 2,
    acceptedWeight: 20,
    assignedWeight: 30,
    disqualifiedReason: null,
    standing: null,
    tied: false,
    selected: false,
    ...overrides,
  };
}

export function turnWire(turnId: string, overrides: Wire = {}): Wire {
  return {
    turnId,
    subjectKind: 'SUCCESSOR_STATEMENT',
    subjectId: SELECTION_ID,
    actor: actor(MEMBER_B_PARTICIPATION_ID, MEMBER_B_PROFILE_ID),
    attempt: 1,
    state: 'COMPLETED',
    engine: 'claude',
    model: 'fable-5-2',
    runId: RUN_ID,
    failureCode: null,
    releaseCount: 0,
    lastReleaseCode: null,
    createdAtMs: SELECTION_OPENED_AT,
    finishedAtMs: SELECTION_OPENED_AT + 10_000,
    ...overrides,
  };
}

const judgment = (criterion: string, verdict: string, evidence: string | null): Wire => ({ criterion, judgment: verdict, evidence });

/**
 * A closed round in which B stood with a valid statement that the verifier left one criterion unobserved
 * on, C declined with a reason, D's reply was malformed, and A (the recalled leader) was excluded. Nobody
 * met every criterion. The verifier turn was released once before it ran.
 */
export function closedSelectionWire(overrides: Wire = {}): Wire {
  return {
    selectionId: SELECTION_ID,
    organizationId: ORG_ID,
    teamId: TEAM_ID,
    round: 1,
    state: 'CLOSED',
    phase: 'VERIFICATION',
    leadershipRevisionAtOpen: 3,
    leadershipRevisionAfter: null,
    excluded: actor(MEMBER_A_PARTICIPATION_ID, MEMBER_A_PROFILE_ID),
    verifier: actor(ORCH_PARTICIPATION_ID, ORCH_PROFILE_ID),
    openedAtMs: SELECTION_OPENED_AT,
    statementsDeadlineMs: STATEMENTS_DEADLINE,
    verificationDeadlineMs: VERIFICATION_DEADLINE,
    verificationStartedAtMs: SELECTION_OPENED_AT + 60_000,
    closedAtMs: SELECTION_OPENED_AT + 120_000,
    outcome: 'NOT_SELECTED',
    notSelectedReason: 'NO_ACCEPTED_CANDIDATE',
    voidReason: null,
    selected: null,
    members: [
      selectionMemberWire(MEMBER_A_PARTICIPATION_ID, MEMBER_A_PROFILE_ID, { disqualifiedReason: 'EXCLUDED_INCUMBENT', standing: 'NOT_QUALIFIED' }),
      selectionMemberWire(MEMBER_B_PARTICIPATION_ID, MEMBER_B_PROFILE_ID, { standing: 'NOT_ACCEPTED' }),
      selectionMemberWire(MEMBER_C_PARTICIPATION_ID, MEMBER_C_PROFILE_ID, { standing: 'DECLINED' }),
      selectionMemberWire(MEMBER_D_PARTICIPATION_ID, MEMBER_D_PROFILE_ID, { standing: 'INVALID' }),
    ],
    statements: [
      {
        turnId: TURN_B_ID,
        candidate: actor(MEMBER_B_PARTICIPATION_ID, MEMBER_B_PROFILE_ID),
        state: 'VALID',
        invalidReason: null,
        declineReason: null,
        sections: { goal: 'Ship the parser', plan: 'Finish the open tasks', risks: 'Schema drift; pin the contract', handover: 'Read the mission log', citations: [CITED_MISSION_ID] },
        recordedAtMs: SELECTION_OPENED_AT + 10_000,
        judgments: [
          judgment('GOAL', 'MET', 'Matches the missions on record'),
          judgment('PLAN', 'MET', 'Cites the open obligation'),
          judgment('RISKS', 'UNOBSERVED', null),
          judgment('HANDOVER', 'MET', 'Names the mission log'),
        ],
      },
      {
        turnId: TURN_C_ID,
        candidate: actor(MEMBER_C_PARTICIPATION_ID, MEMBER_C_PROFILE_ID),
        state: 'DECLINED',
        invalidReason: null,
        declineReason: 'I am on another critical task',
        sections: null,
        recordedAtMs: SELECTION_OPENED_AT + 11_000,
        judgments: [],
      },
      {
        turnId: TURN_D_ID,
        candidate: actor(MEMBER_D_PARTICIPATION_ID, MEMBER_D_PROFILE_ID),
        state: 'INVALID',
        invalidReason: 'MALFORMED_REPLY',
        declineReason: null,
        sections: null,
        recordedAtMs: SELECTION_OPENED_AT + 12_000,
        judgments: [],
      },
    ],
    turns: [
      turnWire(TURN_B_ID),
      turnWire(TURN_C_ID, { actor: actor(MEMBER_C_PARTICIPATION_ID, MEMBER_C_PROFILE_ID) }),
      turnWire(TURN_D_ID, { actor: actor(MEMBER_D_PARTICIPATION_ID, MEMBER_D_PROFILE_ID), state: 'MALFORMED', failureCode: 'REPLY_NOT_PARSED' }),
      turnWire(TURN_VERDICT_ID, {
        subjectKind: 'SUCCESSOR_VERDICT',
        subjectId: TURN_B_ID,
        actor: actor(ORCH_PARTICIPATION_ID, ORCH_PROFILE_ID),
        releaseCount: 1,
        lastReleaseCode: 'RUNNER_BUSY',
      }),
    ],
    ...overrides,
  };
}

export function governanceMutationWire(motion: Wire, leadership: Wire = activeLeadershipWire()): Wire {
  return { motion, leadership, replayed: false };
}
