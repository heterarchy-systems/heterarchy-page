import type { RequestId } from '../../shared/ids';
import type { NativeTeamLeadership } from './nativeOrganizationTypes';
import type {
  RecallBallotAct,
  RecallExclusion,
  RecallOpinion,
  RecallProceedings,
  RecallReview,
  RecallSignal,
} from './organizationRecallTypes';
import type {
  GovernanceTurn,
  OwnerDecision,
  SelectionOutcome,
  SuccessorSelectionSummary,
  SuccessorPolicy,
  SuccessorStanding,
  SuccessorWaiting,
} from './organizationSuccessionTypes';

/**
 * Organization slice 3 (recall motions) wire shapes, served by the Gateway BFF at
 * `/orchestrations/organizations/{organizationId}/teams/{teamId}/governance…`. Times are epoch milliseconds.
 * A `SUCCESSOR_ELECTION` motion is a closed legacy record, read only: successors are now chosen by the
 * system-run selection of slice 4 (`organizationSuccessionTypes.ts`). Since slice 5 a recall is run by the
 * team's agents (`organizationRecallTypes.ts`); a recall without proceedings is a legacy operator motion.
 */

export type MotionKind = 'RECALL' | 'SUCCESSOR_ELECTION';
export type MotionState = 'OPEN' | 'CLOSED';
export type RecallOutcome = 'RECALLED' | 'RETAINED' | 'INVALIDATED';
export type ElectionOutcome = 'ELECTED' | 'NOT_ELECTED' | 'NO_QUORUM';
export type MotionOutcome = RecallOutcome | ElectionOutcome | 'VOIDED';
/** NOT_RUN: an agent-driven recall too few electors could be run for (see `RecallProceedings.voidCause`). */
export type MotionVoidReason = 'LEADERSHIP_CHANGED' | 'NOMINEE_LEFT' | 'TEAM_RETIRED' | 'NOT_RUN';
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
  /** Null for a legacy operator motion. */
  readonly proceedings: RecallProceedings | null;
  readonly opinions: readonly RecallOpinion[];
  readonly ballotActs: readonly RecallBallotAct[];
  readonly exclusions: readonly RecallExclusion[];
  /** The agent turns the system ran for the recall, in creation order. */
  readonly turns: readonly GovernanceTurn[];
  /** Recorded INVALID ballots; part of the tally's absent count once closed. */
  readonly invalidCount: number;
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
  /** The team's OPEN owner decision of any kind; always present when the standing is OWNER_DECISION_OPEN. */
  readonly ownerDecision: OwnerDecision | null;
  /** The cause and facts of `ownerDecision`, present exactly when it is a RECALL_REVIEW. */
  readonly ownerReview: RecallReview | null;
  /** Signals waiting for a recall to open (state PENDING), oldest first. */
  readonly pendingSignals: readonly RecallSignal[];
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

/** What a governance step opened: a recall, a successor selection or an owner decision, by its id. */
export interface GovernanceAdvanceOpened {
  readonly kind: 'RECALL' | 'SUCCESSOR_SELECTION' | 'OWNER_DECISION';
  readonly id: string;
}

export type GovernanceAdvanceDecided =
  /** INVALIDATED only for a legacy operator motion closed at its deadline (wire amendment 1). */
  | { readonly kind: 'RECALL'; readonly outcome: 'RECALLED' | 'RETAINED' | 'VOIDED' | 'INVALIDATED' }
  | { readonly kind: 'SUCCESSOR_SELECTION'; readonly outcome: SelectionOutcome };

/** What one advance did, in the order it runs the steps: release, signals, recall, selection. */
export interface GovernanceAdvanceResult {
  readonly requestId: string;
  /** The team fell below the leader line and its leader was released in this call. */
  readonly leaderReleased: boolean;
  readonly opened: GovernanceAdvanceOpened | null;
  /** Launched turns run asynchronously after the response. */
  readonly launchedTurnIds: readonly string[];
  readonly skippedTurnIds: readonly string[];
  readonly decided: GovernanceAdvanceDecided | null;
}

export interface OrganizationGovernanceAdvanceResponse {
  readonly advance: GovernanceAdvanceResult;
  /** The team's governance read after the steps ran. */
  readonly governance: OrganizationTeamGovernance;
}

export interface OrganizationGovernanceMutationResponse {
  readonly motion: OrganizationMotion;
  readonly leadership: NativeTeamLeadership;
  readonly replayed: boolean;
}

// --- Request bodies: every key always present. ---

/** The owner asks the team to vote; `grounds` is the owner's optional reason (1..1000 characters trimmed). */
export interface OpenRecallBody {
  readonly requestId: RequestId;
  readonly motionId: string;
  readonly expectedLeadershipRevision: number;
  readonly grounds: string | null;
}

export interface GovernanceAdvanceBody {
  readonly requestId: RequestId;
}
