/**
 * Organization slice 6 (replacing the Orchestrator by a vote of the team leaders) wire shapes, served by the
 * Gateway BFF under `/orchestrations/organizations/{organizationId}/governance`. The team leaders give one
 * opinion each, then vote; a passed vote opens a selection of the next Orchestrator among them. Times are
 * epoch ms. Shapes the wire reuses literally come from the slice 4 and slice 5 modules.
 */
import type { RequestId } from '../../shared/ids';
import type { MotionTally } from './organizationGovernanceTypes';
import type {
  NamedActor,
  ProceedingsOf,
  RecallBallotAct,
  RecallExclusion,
  RecallOpinion,
  RecallSignalState,
} from './organizationRecallTypes';
import type {
  GovernanceActor,
  GovernanceTurn,
  OwnerDecisionState,
  SelectionPhase,
  SuccessorDisqualifiedReason,
  SuccessorPolicy,
  SuccessorStatement,
} from './organizationSuccessionTypes';

export type OrchestratorSignalKind = 'POOR_DIRECT_RESULT' | 'VERIFIER_STANDING_LOST';
export type OrchestratorSignalCloseReason =
  | 'REPLACED'
  | 'RETAINED'
  | 'KEPT'
  | 'COVERED_BY_OPEN_VOTE'
  | 'COVERED_BY_RETENTION'
  | 'COVERED_BY_REPLACEMENT'
  | 'SEAT_CHANGED'
  | 'ORGANIZATION_ARCHIVED';
export type ElectorStanding = 'COUNTED' | 'UNRESPONSIVE';
export type OrchestratorStanding = 'SEATED' | 'REPLACEMENT_PENDING';
export type RetentionSource = 'SIGNAL_VOTE' | 'OWNER_KEEP' | 'OWNER_KEEP_CURRENT';
export type LeaderCandidateBlock = 'OPEN_RECALL' | 'OPEN_RECALL_REVIEW' | 'UNRESPONSIVE';
/** Slice 4 disqualification reasons without EXCLUDED_INCUMBENT. */
export type LeaderDisqualifiedReason = Exclude<SuccessorDisqualifiedReason, 'EXCLUDED_INCUMBENT'>;
export type ReplacementState = 'PENDING' | 'SEATED' | 'KEPT';
export type SeatBasis = 'CREATED' | 'SELECTED' | 'OWNER_APPOINTED';
export type OrchestratorMotionOutcome = 'REPLACE' | 'RETAINED' | 'VOIDED';
export type OrchestratorVoidReason = 'NOT_RUN' | 'ORGANIZATION_ARCHIVED';
export type OrchestratorSelectionOutcome = 'SELECTED' | 'NOT_SELECTED' | 'VOIDED';
export type OrchestratorNotSelectedReason =
  | 'NO_STANDING_CANDIDATE'
  | 'NO_ACCEPTED_CANDIDATE'
  | 'EXACT_TIE'
  | 'CANDIDATES_DROPPED'
  | 'REFERRED_TO_OWNER';
export type MemberEligibility = 'ELIGIBLE' | 'OPEN_RECALL' | 'OPEN_RECALL_REVIEW' | 'UNRESPONSIVE';
export type MemberFixedRole = 'DECLINED_EARLIER' | 'VERIFIED_EARLIER';
export type MemberCandidacy = 'STOOD' | 'DECLINED' | 'INVALID' | 'NOT_RUN' | 'PENDING';
export type VerifierPool = 'NOT_QUALIFIED' | 'DECLINED' | 'EARLIER_ROUND';
export type MemberResult = 'ACCEPTED' | 'NOT_ACCEPTED' | 'DROPPED';
export type OrchestratorDecisionKind = 'ORCHESTRATOR_REVIEW' | 'ORCHESTRATOR_APPOINTMENT' | 'ORCHESTRATOR_SELECTION_STALLED';
export type OrchestratorDecisionCause = 'RETAINED_BEFORE' | 'TOO_FEW_LEADERS' | 'NO_DISINTERESTED_VERIFIER' | 'FAILED_ROUNDS' | 'NO_CANDIDATE';
export type OrchestratorResolution = 'KEEP' | 'REPLACE' | 'APPOINT' | 'KEEP_CURRENT' | 'RETRY';

/** A mission closed below half of its difficulty-weighted work in a team the Orchestrator managed directly. */
export interface PoorDirectResultFacts {
  readonly teamId: string;
  readonly teamName: string | null;
  readonly leadershipRevision: number;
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

/** A leader the Orchestrator approved as verifier was later recalled or replaced. */
export interface VerifierMistake {
  readonly selectionId: string;
  readonly teamId: string;
  readonly leader: NamedActor;
  readonly selectionOpenedAtMs: number;
  readonly fact: 'RECALLED' | 'REPLACED';
  readonly factId: string;
  readonly factAtMs: number;
}

export interface VerifierStandingLostFacts {
  readonly baselineMs: number;
  readonly mistakes: readonly VerifierMistake[];
}

interface OrchestratorSignalBase {
  readonly signalId: string;
  readonly groundsKey: string;
  readonly seatRevision: number;
  readonly orchestratorParticipationId: string;
  readonly detectedAtMs: number;
  readonly state: RecallSignalState;
  readonly motionId: string | null;
  readonly decisionId: string | null;
  readonly closeReason: OrchestratorSignalCloseReason | null;
  readonly retryAfterMs: number | null;
  readonly closedAtMs: number | null;
}

export type OrchestratorSignal = OrchestratorSignalBase &
  (
    | { readonly kind: 'POOR_DIRECT_RESULT'; readonly facts: PoorDirectResultFacts }
    | { readonly kind: 'VERIFIER_STANDING_LOST'; readonly facts: VerifierStandingLostFacts }
  );

/** One leader in the vote's electorate, frozen at open; `stillLeader` is read now and only displayed. */
export interface OrchestratorElector {
  readonly elector: NamedActor;
  readonly teamId: string;
  readonly teamName: string | null;
  readonly leadershipRevisionAtOpen: number;
  readonly standing: ElectorStanding;
  readonly stillLeader: boolean;
}

export interface OrchestratorRetention {
  readonly source: RetentionSource;
  readonly id: string;
  readonly atMs: number;
}

export interface OrchestratorSeat {
  readonly actor: NamedActor;
  readonly seatRevision: number;
  readonly seatedAtMs: number;
  readonly standing: OrchestratorStanding;
  readonly retention: OrchestratorRetention | null;
  readonly verifierMistakes: number;
  readonly verifierBaselineMs: number;
}

export interface OrchestratorPolicy {
  readonly leaderCount: number;
  readonly countedLeaderCount: number;
  readonly votePossible: boolean;
  readonly requiredQuorum: number | null;
  readonly minimumYes: number | null;
  readonly opinionsWindowMs: number;
  readonly ballotsWindowMs: number;
  readonly verifierMistakesBeforeReplacement: number;
  readonly failedRoundsBeforeOwner: number;
  readonly successorPolicy: SuccessorPolicy;
}

export interface OrganizationLeader {
  readonly teamId: string;
  readonly teamName: string | null;
  readonly leader: NamedActor;
  readonly leadershipRevision: number;
  readonly standing: ElectorStanding;
  readonly candidateBlock: LeaderCandidateBlock | null;
  /** Null means qualified. */
  readonly disqualifiedReason: LeaderDisqualifiedReason | null;
}

export interface OrchestratorReplacement {
  readonly replacementId: string;
  readonly seatRevision: number;
  readonly state: ReplacementState;
  readonly causeKind: 'MOTION' | 'OWNER_DECISION';
  readonly causeId: string;
  readonly failedRounds: number;
  readonly openedAtMs: number;
  readonly closedAtMs: number | null;
  readonly closedBy: { readonly kind: 'SELECTION' | 'OWNER_DECISION'; readonly id: string } | null;
}

/** A vote of the team leaders on replacing the Orchestrator; it always runs through proceedings. */
export interface OrchestratorMotion {
  readonly motionId: string;
  readonly organizationId: string;
  readonly seatRevision: number;
  readonly subject: NamedActor;
  readonly state: 'OPEN' | 'CLOSED';
  readonly openedAtMs: number;
  readonly closedAtMs: number | null;
  readonly electorateCount: number;
  readonly requiredQuorum: number;
  readonly minimumYes: number;
  readonly outcome: OrchestratorMotionOutcome | null;
  readonly voidReason: OrchestratorVoidReason | null;
  readonly tally: MotionTally | null;
  readonly invalidCount: number;
  readonly electorate: readonly OrchestratorElector[];
  readonly proceedings: ProceedingsOf<OrchestratorSignal>;
  readonly opinions: readonly RecallOpinion[];
  readonly ballotActs: readonly RecallBallotAct[];
  readonly exclusions: readonly RecallExclusion[];
  readonly turns: readonly GovernanceTurn[];
}

/** A leader in a selection of the next Orchestrator: merit facts, role in this replacement, result. */
export interface OrchestratorSelectionMember {
  readonly leader: NamedActor;
  readonly teamId: string;
  readonly teamName: string | null;
  readonly leadershipRevisionAtOpen: number;
  readonly joinedAtMs: number;
  readonly acceptedCount: number;
  readonly highDifficultyAcceptedCount: number;
  readonly acceptedWeight: number;
  readonly assignedWeight: number;
  readonly disqualifiedReason: SuccessorDisqualifiedReason | null;
  readonly eligibility: MemberEligibility;
  readonly fixedRole: MemberFixedRole | null;
  /** Null when no statement turn is due for this member. */
  readonly candidacy: MemberCandidacy | null;
  readonly verifierPool: VerifierPool | null;
  readonly mayVerify: boolean | null;
  readonly result: MemberResult | null;
  readonly rank: number | null;
  readonly tied: boolean;
  readonly selected: boolean;
}

export interface OrchestratorSelection {
  readonly selectionId: string;
  readonly organizationId: string;
  readonly replacementId: string;
  readonly seatRevision: number;
  readonly round: number;
  readonly state: 'OPEN' | 'CLOSED';
  readonly phase: SelectionPhase;
  /** Chosen after the statements, from recorded facts. */
  readonly verifier: NamedActor | null;
  readonly openedAtMs: number;
  readonly statementsDeadlineMs: number;
  readonly verificationDeadlineMs: number;
  readonly verificationStartedAtMs: number | null;
  readonly closedAtMs: number | null;
  readonly outcome: OrchestratorSelectionOutcome | null;
  readonly notSelectedReason: OrchestratorNotSelectedReason | null;
  readonly voidReason: OrchestratorVoidReason | null;
  readonly selected: NamedActor | null;
  readonly countsAsFailedRound: boolean | null;
  readonly members: readonly OrchestratorSelectionMember[];
  readonly statements: readonly SuccessorStatement[];
  readonly turns: readonly GovernanceTurn[];
}

export interface OrchestratorReviewFacts {
  readonly signal: OrchestratorSignal | null;
  readonly ownerGrounds: string | null;
  /** The earlier vote, embedded so its discussion shows without another read. */
  readonly priorMotion: OrchestratorMotion | null;
  readonly priorDecisionId: string | null;
}

export interface AppointmentCandidate {
  readonly member: OrchestratorSelectionMember;
  readonly statement: SuccessorStatement;
}

export interface OrchestratorDecision {
  readonly decisionId: string;
  readonly kind: OrchestratorDecisionKind;
  readonly cause: OrchestratorDecisionCause;
  readonly state: OwnerDecisionState;
  readonly seatRevision: number;
  readonly openedAtMs: number;
  readonly closedAtMs: number | null;
  readonly resolution: OrchestratorResolution | null;
  readonly appointed: NamedActor | null;
  /** Set exactly when resolved KEEP or KEEP_CURRENT; false for a TOO_FEW_LEADERS keep. */
  readonly countsAsRetention: boolean | null;
  readonly allowedResolutions: readonly OrchestratorResolution[];
  readonly review: OrchestratorReviewFacts | null;
  readonly appointment: { readonly selectionId: string; readonly candidates: readonly AppointmentCandidate[] } | null;
  readonly stalled: { readonly failedRounds: number; readonly lastSelectionId: string | null } | null;
}

export interface OrchestratorSeatRecord {
  readonly seatRevision: number;
  readonly actor: NamedActor;
  readonly seatedAtMs: number;
  readonly endedAtMs: number;
  readonly basis: SeatBasis;
  readonly basisRef: string | null;
}

export interface OrchestratorMotionSummary {
  readonly motionId: string;
  readonly seatRevision: number;
  readonly origin: 'SIGNAL' | 'OWNER_REQUEST';
  readonly outcome: OrchestratorMotionOutcome | null;
  readonly voidReason: OrchestratorVoidReason | null;
  readonly openedAtMs: number;
  readonly closedAtMs: number | null;
}

export interface OrchestratorSelectionSummary {
  readonly selectionId: string;
  readonly replacementId: string;
  readonly seatRevision: number;
  readonly round: number;
  readonly outcome: OrchestratorSelectionOutcome | null;
  readonly notSelectedReason: OrchestratorNotSelectedReason | null;
  readonly voidReason: OrchestratorVoidReason | null;
  readonly selectedParticipationId: string | null;
  readonly countsAsFailedRound: boolean | null;
  readonly openedAtMs: number;
  readonly closedAtMs: number | null;
}

export interface OrchestratorDecisionSummary {
  readonly decisionId: string;
  readonly kind: OrchestratorDecisionKind;
  readonly cause: OrchestratorDecisionCause;
  readonly state: OwnerDecisionState;
  readonly resolution: OrchestratorResolution | null;
  readonly countsAsRetention: boolean | null;
  readonly openedAtMs: number;
  readonly closedAtMs: number | null;
}

export interface OrchestratorHistory {
  readonly seats: readonly OrchestratorSeatRecord[];
  readonly motions: readonly OrchestratorMotionSummary[];
  readonly selections: readonly OrchestratorSelectionSummary[];
  readonly decisions: readonly OrchestratorDecisionSummary[];
}

/** `GET …/governance`: the organization-level governance in one consistent read. */
export interface OrchestratorGovernance {
  readonly organizationId: string;
  readonly orchestrator: OrchestratorSeat;
  readonly policy: OrchestratorPolicy;
  readonly leaders: readonly OrganizationLeader[];
  readonly pendingSignals: readonly OrchestratorSignal[];
  readonly replacement: OrchestratorReplacement | null;
  readonly motion: OrchestratorMotion | null;
  readonly selection: OrchestratorSelection | null;
  readonly ownerDecision: OrchestratorDecision | null;
  readonly history: OrchestratorHistory;
}

export interface OrchestratorOpened {
  readonly kind: 'MOTION' | 'SELECTION' | 'OWNER_DECISION';
  readonly id: string;
}

export type OrchestratorDecided =
  | { readonly kind: 'MOTION'; readonly id: string; readonly outcome: OrchestratorMotionOutcome }
  | { readonly kind: 'SELECTION'; readonly id: string; readonly outcome: OrchestratorSelectionOutcome };

export interface OrchestratorAdvanceResult {
  readonly requestId: string;
  readonly opened: OrchestratorOpened | null;
  readonly launchedTurnIds: readonly string[];
  readonly skippedTurnIds: readonly string[];
  readonly decided: OrchestratorDecided | null;
  readonly seated: { readonly seatRevision: number; readonly actor: GovernanceActor } | null;
}

export interface OrchestratorAdvanceResponse {
  readonly advance: OrchestratorAdvanceResult;
  readonly governance: OrchestratorGovernance;
}

export interface OrchestratorRecallOpenResponse {
  readonly opened: { readonly kind: 'MOTION' | 'OWNER_DECISION'; readonly id: string };
  readonly governance: OrchestratorGovernance;
  readonly replayed: boolean;
}

export interface OrchestratorDecisionResolveResponse {
  readonly decision: OrchestratorDecision;
  readonly replayed: boolean;
}

export interface OrchestratorRecallOpenBody {
  readonly requestId: RequestId;
  readonly expectedSeatRevision: number;
  readonly grounds: string | null;
}

export interface OrchestratorDecisionResolveBody {
  readonly requestId: RequestId;
  readonly resolution: OrchestratorResolution;
  /** Required for APPOINT, null otherwise. */
  readonly participationId: string | null;
}
