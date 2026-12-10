/**
 * Organization slice 5 (leader recall performed by the team's agents) wire shapes, served by the Gateway BFF
 * under `/orchestrations/organizations/{organizationId}/teams/{teamId}/governance`. The system opens a recall
 * from a signal (or the owner asks for one); every elector gives one opinion, then votes. Times are epoch ms.
 */

/** A participation with the name the server resolved for it (null when the profile name is unknown). */
export interface NamedActor {
  readonly participationId: string;
  readonly profileId: string;
  readonly displayName: string | null;
}

export type RecallSignalKind = 'POOR_MISSION_RESULT';
export type RecallSignalState = 'PENDING' | 'OPENED' | 'ESCALATED' | 'COVERED' | 'DISMISSED';
export type RecallSignalCloseReason =
  | 'RECALLED'
  | 'RETAINED'
  | 'KEPT'
  | 'REPLACED'
  | 'COVERED_BY_OPEN_RECALL'
  | 'COVERED_BY_RETENTION'
  | 'LEADERSHIP_CHANGED'
  | 'TEAM_RETIRED'
  | 'ORGANIZATION_ARCHIVED';
export type RecallOrigin = 'SIGNAL' | 'OWNER_REQUEST';
export type RecallPhase = 'OPINIONS' | 'BALLOTS';
export type RecallVoidCause = 'NOT_RUN';
export type RecallActKind = 'YES' | 'NO' | 'ABSTAIN' | 'INVALID';
export type RecallInvalidCode = 'MALFORMED_REPLY' | 'NO_REPLY' | 'ACTOR_SKIPPED';
export type RecallExclusionReason = 'UNRESPONSIVE';
export type RecallReviewCause = 'RETAINED_BEFORE' | 'TEAM_TOO_SMALL';

/** The facts of a POOR_MISSION_RESULT signal: the mission's accepted stars fell below half of its total. */
export interface PoorMissionResultFacts {
  readonly missionId: string;
  readonly dispositionId: string;
  readonly planId: string;
  readonly planRevision: number;
  readonly acceptedStars: number;
  readonly totalStars: number;
  readonly obligations: number;
  readonly planStartedAtMs: number;
  readonly decidedAtMs: number;
}

export interface RecallSignal {
  readonly signalId: string;
  readonly kind: RecallSignalKind;
  /** The mission whose result is the grounds. */
  readonly groundsKey: string;
  readonly leaderParticipationId: string;
  readonly leadershipRevision: number;
  readonly facts: PoorMissionResultFacts;
  readonly detectedAtMs: number;
  readonly state: RecallSignalState;
  /** The latest recall it opened. */
  readonly motionId: string | null;
  readonly decisionId: string | null;
  readonly closeReason: RecallSignalCloseReason | null;
  /** After a recall nobody could run, the signal waits until this time before it opens another. */
  readonly retryAfterMs: number | null;
  readonly closedAtMs: number | null;
}

/** Why an agent-run vote exists: a signal's facts, or the owner's request with optional grounds. */
export type GroundsOf<S> =
  | { readonly origin: 'SIGNAL'; readonly signal: S; readonly ownerGrounds: null }
  | { readonly origin: 'OWNER_REQUEST'; readonly signal: null; readonly ownerGrounds: string | null };

export type RecallGrounds = GroundsOf<RecallSignal>;

/** How an agent-run vote runs (a team recall, an Orchestrator replacement): grounds, phase, real deadlines. */
export type ProceedingsOf<S> = GroundsOf<S> & {
  readonly phase: RecallPhase;
  readonly opinionsDeadlineMs: number;
  readonly ballotsDeadlineMs: number;
  /** Set once the ballots phase began. */
  readonly ballotsStartedAtMs: number | null;
  /** NOT_RUN: too few electors could be run to reach the quorum; the recall is void and tried again. */
  readonly voidCause: RecallVoidCause | null;
};

export type RecallProceedings = ProceedingsOf<RecallSignal>;

export interface RecallOpinion {
  readonly author: NamedActor;
  readonly turnId: string;
  readonly opinion: string;
  readonly recordedAtMs: number;
}

/** One elector's ballot: a vote with its reason, or INVALID with why. */
export type RecallBallotAct = {
  readonly voter: NamedActor;
  readonly recordedAtMs: number;
} & (
  | { readonly kind: 'YES'; readonly turnId: string; readonly reason: string | null; readonly invalidCode: null }
  | { readonly kind: 'NO' | 'ABSTAIN'; readonly turnId: string; readonly reason: string; readonly invalidCode: null }
  /** `turnId` is null when the system recorded it. */
  | { readonly kind: 'INVALID'; readonly turnId: string | null; readonly reason: string | null; readonly invalidCode: RecallInvalidCode }
);

/** A member left out of the electorate: two invalid ballots in a row. */
export interface RecallExclusion {
  readonly member: NamedActor;
  readonly reason: RecallExclusionReason;
}

/** The cause and facts of an open RECALL_REVIEW owner decision. */
export interface RecallReview {
  readonly decisionId: string;
  readonly cause: RecallReviewCause;
  readonly leaderParticipationId: string;
  readonly leadershipRevision: number;
  readonly signal: RecallSignal;
  /** The earlier retention of a RETAINED_BEFORE review: the vote that kept the leader, or the owner's keep. */
  readonly priorMotionId: string | null;
  readonly priorDecisionId: string | null;
}
