import type { RequestId } from '../../shared/ids';
import type { NativeTeamLeadership } from './nativeOrganizationTypes';
import type {
  OwnerDecision,
  SuccessorAdvanceResult,
  SuccessorSelectionSummary,
  SuccessorPolicy,
  SuccessorStanding,
  SuccessorWaiting,
} from './organizationSuccessionTypes';

/**
 * Organization slice 3 (recall motions) wire shapes, served by the Gateway BFF at
 * `/orchestrations/organizations/{organizationId}/teams/{teamId}/governance…`. Times are epoch milliseconds.
 * A `SUCCESSOR_ELECTION` motion is a closed legacy record, read only: successors are now chosen by the
 * system-run selection of slice 4 (`organizationSuccessionTypes.ts`).
 */

export type MotionKind = 'RECALL' | 'SUCCESSOR_ELECTION';
export type MotionState = 'OPEN' | 'CLOSED';
export type RecallOutcome = 'RECALLED' | 'RETAINED' | 'INVALIDATED';
export type ElectionOutcome = 'ELECTED' | 'NOT_ELECTED' | 'NO_QUORUM';
export type MotionOutcome = RecallOutcome | ElectionOutcome | 'VOIDED';
export type MotionVoidReason = 'LEADERSHIP_CHANGED' | 'NOMINEE_LEFT' | 'TEAM_RETIRED';
export type RosterPosition = 'INCUMBENT' | 'NOMINEE' | 'MEMBER';
export type VoterEligibility = 'TENURE' | 'FINALIZED_PERFORMANCE' | 'INELIGIBLE' | 'EXCLUDED_INCUMBENT';
export type BallotChoice = 'YES' | 'NO' | 'ABSTAIN';

export interface MotionTally {
  readonly yesCount: number;
  readonly noCount: number;
  readonly abstainCount: number;
  readonly absentCount: number;
}

/** One frozen electorate row: the team as registered when the motion opened. */
export interface MotionRosterEntry {
  readonly participationId: string;
  readonly profileId: string;
  readonly joinedAtMs: number;
  /** Whether the member is still on the team now. */
  readonly joined: boolean;
  readonly position: RosterPosition;
  readonly eligibility: VoterEligibility;
  /** Set only when eligibility came from a finalized mission performance. */
  readonly performanceDispositionId: string | null;
  readonly acceptedWeight: number | null;
  readonly obligationWeight: number | null;
}

export interface MotionBallot {
  readonly voterParticipationId: string;
  readonly voterProfileId: string;
  readonly sequence: number;
  readonly choice: BallotChoice;
  readonly recordedAtMs: number;
}

export interface OrganizationMotion {
  readonly motionId: string;
  readonly organizationId: string;
  readonly teamId: string;
  readonly kind: MotionKind;
  readonly state: MotionState;
  readonly revision: number;
  readonly leadershipRevisionAtOpen: number;
  readonly leadershipRevisionAfter: number | null;
  readonly incumbentParticipationId: string | null;
  readonly incumbentProfileId: string | null;
  readonly nomineeParticipationId: string | null;
  readonly nomineeProfileId: string | null;
  readonly registeredMemberCount: number;
  readonly incumbentIncluded: boolean;
  readonly electorateCount: number;
  readonly requiredQuorum: number;
  readonly minimumYesVotes: number;
  readonly openedAtMs: number;
  readonly deadlineAtMs: number;
  readonly closedAtMs: number | null;
  readonly outcome: MotionOutcome | null;
  readonly voidReason: MotionVoidReason | null;
  readonly lockoutUntilMs: number | null;
  /** Null while open and when voided. */
  readonly tally: MotionTally | null;
  readonly roster: readonly MotionRosterEntry[];
  readonly ballots: readonly MotionBallot[];
}

export interface OrganizationMotionSummary {
  readonly motionId: string;
  readonly kind: MotionKind;
  readonly state: MotionState;
  readonly outcome: MotionOutcome | null;
  readonly voidReason: MotionVoidReason | null;
  readonly openedAtMs: number;
  readonly deadlineAtMs: number;
  readonly closedAtMs: number | null;
  readonly lockoutUntilMs: number | null;
}

export interface OrganizationTeamGovernanceState {
  readonly openMotion: OrganizationMotionSummary | null;
  readonly recallLockedUntilMs: number | null;
  readonly openSelection: SuccessorSelectionSummary | null;
  /** The OPEN owner decision: present exactly when the standing is OWNER_DECISION_OPEN. */
  readonly ownerDecision: OwnerDecision | null;
  readonly successorStanding: SuccessorStanding;
  /** Present exactly when the standing is WAITING_REOPEN. */
  readonly successorWaiting: SuccessorWaiting | null;
  readonly successorPolicy: SuccessorPolicy;
}

export interface OrganizationTeamGovernance {
  readonly teamId: string;
  readonly leadership: NativeTeamLeadership;
  readonly governance: OrganizationTeamGovernanceState;
  /** Newest first, at most 32. */
  readonly motions: readonly OrganizationMotionSummary[];
  /** Newest first, at most 32. */
  readonly selections: readonly SuccessorSelectionSummary[];
}

export interface OrganizationSuccessorAdvanceResponse {
  readonly advance: SuccessorAdvanceResult;
  /** The team's governance read after the steps ran. */
  readonly governance: OrganizationTeamGovernance;
}

export interface OrganizationGovernanceMutationResponse {
  readonly motion: OrganizationMotion;
  readonly leadership: NativeTeamLeadership;
  readonly replayed: boolean;
}

// --- Request bodies: every key always present. ---

export interface OpenRecallBody {
  readonly requestId: RequestId;
  readonly motionId: string;
  readonly expectedLeadershipRevision: number;
}

export interface RecordBallotBody {
  readonly requestId: RequestId;
  readonly voterParticipationId: string;
  readonly choice: BallotChoice;
}

export interface CloseMotionBody {
  readonly requestId: RequestId;
  readonly expectedLeadershipRevision: number;
}

/** One governance POST: the route segment after `/governance` and its exact body. */
export type GovernanceCommand =
  | { readonly route: 'recalls/open'; readonly body: OpenRecallBody }
  | { readonly route: 'ballots/record'; readonly motionId: string; readonly body: RecordBallotBody }
  | { readonly route: 'close'; readonly motionId: string; readonly body: CloseMotionBody };
