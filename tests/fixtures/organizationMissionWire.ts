/** Wire fixtures for Organization slice 2 (missions) contract tests. */
import {
  MEMBER_A_PARTICIPATION_ID,
  MEMBER_A_PROFILE_ID,
  MEMBER_B_PARTICIPATION_ID,
  MEMBER_B_PROFILE_ID,
  ORG_ID,
  TEAM_ID,
} from './nativeOrganizationWire';

export const MEMBER_C_PROFILE_ID = '8c8c8c8c-8c8c-4c8c-8c8c-0c0c0c0c0c0c';
export const MEMBER_C_PARTICIPATION_ID = '9d9d9d9d-9d9d-4d9d-8d9d-0d0d0d0d0d0d';
export const MISSION_ID = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
export const PLAN_ID = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2';
export const OBLIGATION_A_ID = 'c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3';
export const OBLIGATION_B_ID = 'd4d4d4d4-d4d4-4d4d-8d4d-d4d4d4d4d4d4';
export const SUBMISSION_ON_TIME_ID = 'e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e5e5';
export const SUBMISSION_LATE_ID = 'f6f6f6f6-f6f6-4f6f-8f6f-f6f6f6f6f6f6';
export const DISPOSITION_ID = '0b0b0b0b-0b0b-4b0b-8b0b-1b1b1b1b1b1b';

/** 2026-12-10 09:00 UTC; deadlines are fixed relative to it. */
export const T0 = Date.UTC(2026, 11, 10, 9, 0);
export const T1 = T0 + 4 * 3_600_000;
export const T2 = T1 + 2 * 3_600_000;

type Wire = Record<string, unknown>;

export function leadershipWire(overrides: Wire = {}): Wire {
  return {
    state: 'LEADERLESS',
    leaderParticipationId: null,
    leaderProfileId: null,
    revision: 1,
    basis: 'CREATED',
    updatedAtMs: 2_000,
    ...overrides,
  };
}

export function performanceWire(accepted: number, total: number, pending: number, state: string): Wire {
  return { acceptedWeight: accepted, obligationWeight: total, pendingWeight: pending, state };
}

export function submissionWire(submissionId: string, overrides: Wire = {}): Wire {
  return { submissionId, summary: 'Delivered the draft', dagRunId: null, submittedAtMs: T0 + 60_000, late: false, ...overrides };
}

export function verdictWire(overrides: Wire = {}): Wire {
  return {
    verdictId: '1c1c1c1c-1c1c-4c1c-8c1c-2c2c2c2c2c2c',
    sequence: 1,
    verdict: 'ACCEPTED',
    submissionId: SUBMISSION_ON_TIME_ID,
    verifierParticipationId: MEMBER_C_PARTICIPATION_ID,
    verifierProfileId: MEMBER_C_PROFILE_ID,
    rationale: 'Meets the criteria',
    recordedAtMs: T1 + 60_000,
    ...overrides,
  };
}

export function obligationWire(overrides: Wire = {}): Wire {
  return {
    obligationId: OBLIGATION_A_ID,
    assigneeParticipationId: MEMBER_A_PARTICIPATION_ID,
    assigneeProfileId: MEMBER_A_PROFILE_ID,
    weight: 3,
    acceptanceCriteria: 'Ship the parser',
    dueAtMs: T1,
    status: 'PENDING',
    verdictSequence: 0,
    submissions: [],
    verdicts: [],
    ...overrides,
  };
}

export function candidateWire(participationId: string, profileId: string, overrides: Wire = {}): Wire {
  return {
    participationId,
    profileId,
    joined: true,
    recordedResponse: 'ACCEPTED',
    effectiveResponse: 'ACCEPTED',
    evidence: [],
    ...overrides,
  };
}

export function ledgerRowWire(participationId: string, profileId: string, performance: Wire, candidate = false): Wire {
  return { participationId, profileId, joined: true, candidate, performance };
}

export function dispositionWire(overrides: Wire = {}): Wire {
  return {
    dispositionId: DISPOSITION_ID,
    sequence: 1,
    kind: 'PENDING_REVIEW',
    factRevision: 4,
    leadershipRevisionBefore: 1,
    leadershipRevisionAfter: null,
    meritOutcome: null,
    selectedParticipationId: null,
    holdReason: null,
    holdCandidateParticipationId: null,
    leaderlessReason: null,
    tiedCandidateParticipationIds: [],
    revalidated: false,
    reason: null,
    members: [],
    recordedAtMs: T2 + 60_000,
    ...overrides,
  };
}

export function planWire(overrides: Wire = {}): Wire {
  return {
    planId: PLAN_ID,
    state: 'STARTED',
    revision: 1,
    t0CommitAtMs: T0,
    t1SubmissionCutoffMs: T1,
    t2CheckpointMs: T2,
    startedAtMs: T0 + 1_000,
    factRevision: 4,
    candidates: [],
    obligations: [
      obligationWire(),
      obligationWire({
        obligationId: OBLIGATION_B_ID,
        assigneeParticipationId: MEMBER_B_PARTICIPATION_ID,
        assigneeProfileId: MEMBER_B_PROFILE_ID,
        weight: 2,
        acceptanceCriteria: 'Review the parser',
      }),
    ],
    ledger: [
      ledgerRowWire(MEMBER_A_PARTICIPATION_ID, MEMBER_A_PROFILE_ID, performanceWire(0, 3, 3, 'PENDING')),
      ledgerRowWire(MEMBER_B_PARTICIPATION_ID, MEMBER_B_PROFILE_ID, performanceWire(0, 2, 2, 'PENDING')),
    ],
    dispositions: [],
    ...overrides,
  };
}

export function missionWire(overrides: Wire = {}): Wire {
  return {
    missionId: MISSION_ID,
    organizationId: ORG_ID,
    teamId: TEAM_ID,
    purpose: 'Parser rewrite',
    state: 'OPEN',
    closeReason: null,
    revision: 1,
    createdAtMs: T0 - 60_000,
    closedAtMs: null,
    plan: planWire(),
    ...overrides,
  };
}

export function summaryWire(overrides: Wire = {}): Wire {
  return {
    missionId: MISSION_ID,
    purpose: 'Parser rewrite',
    state: 'OPEN',
    closeReason: null,
    createdAtMs: T0 - 60_000,
    closedAtMs: null,
    planState: 'STARTED',
    latestDispositionKind: null,
    meritOutcome: null,
    ...overrides,
  };
}

export function missionListWire(missions: unknown[], leadership: Wire = leadershipWire()): Wire {
  return { teamId: TEAM_ID, leadership, missions };
}

export function missionMutationWire(mission: Wire, leadership: Wire = leadershipWire()): Wire {
  return { mission, leadership, replayed: false };
}
