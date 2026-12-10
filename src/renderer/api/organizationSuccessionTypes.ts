import type { RequestId } from '../../shared/ids';

/**
 * Organization slice 4 (system-run successor selection and owner decisions) wire shapes, served by the
 * Gateway BFF under `/orchestrations/organizations/{organizationId}/teams/{teamId}/governance`. The system
 * opens, runs and decides a selection; agents write the statements and judgments. Times are epoch ms.
 */

export type SuccessorStanding =
  | 'NOT_APPLICABLE'
  | 'NO_QUALIFIED_MEMBER'
  /** Fewer members than `SuccessorPolicy.minMembersForLeader`: no leader, the Orchestrator manages the team. */
  | 'TEAM_TOO_SMALL'
  | 'SELECTION_DUE'
  | 'SELECTION_OPEN'
  | 'WAITING_REOPEN'
  | 'OWNER_DECISION_DUE'
  | 'OWNER_DECISION_OPEN';
export type SelectionState = 'OPEN' | 'CLOSED';
export type SelectionPhase = 'STATEMENTS' | 'VERIFICATION';
export type SelectionOutcome = 'SELECTED' | 'NOT_SELECTED' | 'VOIDED';
export type SelectionNotSelectedReason = 'NO_ACCEPTED_CANDIDATE' | 'EXACT_TIE';
export type SelectionVoidReason = 'LEADERSHIP_CHANGED' | 'TEAM_RETIRED' | 'TEAM_TOO_SMALL';
export type SuccessorDisqualifiedReason =
  | 'EXCLUDED_INCUMBENT'
  | 'NOT_EVALUABLE'
  | 'BELOW_MINIMUM_WORK'
  | 'NO_HIGH_DIFFICULTY_WORK'
  | 'BELOW_MINIMUM_RATE';
export type SuccessorMemberStanding =
  | 'NOT_JOINED'
  | 'NOT_QUALIFIED'
  | 'DECLINED'
  | 'INVALID'
  | 'NO_STATEMENT'
  | 'NOT_ACCEPTED'
  | 'ACCEPTED';
export type StatementState = 'DECLINED' | 'INVALID' | 'VALID';
export type StatementInvalidReason =
  | 'MISSING_SECTION'
  | 'SECTION_OUT_OF_BOUNDS'
  | 'BAD_CITATION'
  | 'DECLINE_REASON_MISSING'
  | 'MALFORMED_REPLY';
export type SuccessorCriterion = 'GOAL' | 'PLAN' | 'RISKS' | 'HANDOVER';
export type SuccessorJudgment = 'MET' | 'UNMET' | 'UNOBSERVED';
export type GovernanceTurnSubjectKind =
  | 'SUCCESSOR_STATEMENT'
  | 'SUCCESSOR_VERDICT'
  | 'RECALL_OPINION'
  | 'RECALL_BALLOT'
  | 'ORCHESTRATOR_OPINION'
  | 'ORCHESTRATOR_BALLOT'
  | 'ORCHESTRATOR_STATEMENT'
  | 'ORCHESTRATOR_VERDICT';
export type GovernanceTurnState =
  | 'PENDING'
  | 'DISPATCHED'
  | 'COMPLETED'
  | 'MALFORMED'
  | 'FAILED'
  | 'SKIPPED'
  | 'LOST'
  | 'CANCELLED';
export type OwnerDecisionKind = 'SUCCESSOR_SELECTION_STALLED' | 'VERIFIER_UNAVAILABLE' | 'RECALL_REVIEW';
export type OwnerDecisionState = 'OPEN' | 'RESOLVED' | 'SUPERSEDED';
export type OwnerResolution = 'RETRY' | 'KEEP_ORCHESTRATOR' | 'REINSTATE_VERIFIER' | 'KEEP' | 'REPLACE';

/**
 * What a WAITING_REOPEN team waits for: the reopen timer (changed results or membership reopen sooner), or
 * the owner's choice to keep the Orchestrator leading, which waits only for changed results or membership.
 */
export type SuccessorWaiting =
  | { readonly reason: 'REOPEN_TIMER'; readonly reopenAtMs: number }
  | { readonly reason: 'ORCHESTRATOR_KEPT'; readonly reopenAtMs: null };

/**
 * The server's successor qualification: at least `minAccepted` accepted obligations, `minHighDifficultyAccepted`
 * of them rated `highDifficultyStars` or more out of `maxStars`, and a difficulty-weighted rate of at least
 * `minRatePercent`. A team has a leader only with at least `minMembersForLeader` joined members.
 */
export interface SuccessorPolicy {
  readonly minAccepted: number;
  readonly minHighDifficultyAccepted: number;
  readonly highDifficultyStars: number;
  readonly minRatePercent: number;
  readonly maxStars: number;
  readonly minMembersForLeader: number;
}

/** A team member (or the verifier) taking part in a selection. */
export interface GovernanceActor {
  readonly participationId: string;
  readonly profileId: string;
}

export interface SuccessorSelectionSummary {
  readonly selectionId: string;
  readonly round: number;
  readonly state: SelectionState;
  readonly phase: SelectionPhase;
  readonly outcome: SelectionOutcome | null;
  readonly notSelectedReason: SelectionNotSelectedReason | null;
  readonly voidReason: SelectionVoidReason | null;
  readonly selectedParticipationId: string | null;
  readonly openedAtMs: number;
  readonly statementsDeadlineMs: number;
  readonly verificationDeadlineMs: number;
  readonly closedAtMs: number | null;
}

export interface OwnerDecision {
  readonly decisionId: string;
  readonly kind: OwnerDecisionKind;
  readonly state: OwnerDecisionState;
  readonly leadershipRevisionAtOpen: number;
  readonly openingSelectionId: string | null;
  readonly openedAtMs: number;
  readonly resolution: OwnerResolution | null;
  readonly closedAtMs: number | null;
  readonly allowedResolutions: readonly OwnerResolution[];
}

/** One member of the qualification snapshot frozen when the selection opened. */
export interface SuccessorSelectionMember {
  readonly participationId: string;
  readonly profileId: string;
  readonly joinedAtMs: number;
  readonly acceptedCount: number;
  readonly highDifficultyAcceptedCount: number;
  /** Sum of the accepted obligations' difficulty stars. */
  readonly acceptedWeight: number;
  /** Sum of the assigned obligations' difficulty stars. */
  readonly assignedWeight: number;
  readonly disqualifiedReason: SuccessorDisqualifiedReason | null;
  /** Set when the selection is decided. */
  readonly standing: SuccessorMemberStanding | null;
  readonly tied: boolean;
  readonly selected: boolean;
}

export interface StatementSections {
  readonly goal: string;
  readonly plan: string;
  readonly risks: string;
  readonly handover: string;
  /** Cited mission and obligation ids of the team. */
  readonly citations: readonly string[];
}

export interface CriterionJudgment {
  readonly criterion: SuccessorCriterion;
  readonly judgment: SuccessorJudgment;
  readonly evidence: string | null;
}

export interface SuccessorStatement {
  readonly turnId: string;
  readonly candidate: GovernanceActor;
  readonly state: StatementState;
  readonly invalidReason: StatementInvalidReason | null;
  readonly declineReason: string | null;
  /** Present exactly for a VALID statement. */
  readonly sections: StatementSections | null;
  readonly recordedAtMs: number;
  /** Empty until the verifier acts, then one per criterion. */
  readonly judgments: readonly CriterionJudgment[];
}

/** One agent turn the system ran for the selection. */
export interface GovernanceTurn {
  readonly turnId: string;
  readonly subjectKind: GovernanceTurnSubjectKind;
  /** The selection for a statement turn, the statement turn for a verdict turn, the motion for a recall turn. */
  readonly subjectId: string;
  readonly actor: GovernanceActor;
  readonly attempt: number;
  readonly state: GovernanceTurnState;
  readonly engine: string | null;
  readonly model: string | null;
  readonly runId: string | null;
  readonly failureCode: string | null;
  /** Times the turn went back to waiting because it could not start. */
  readonly releaseCount: number;
  readonly lastReleaseCode: string | null;
  readonly createdAtMs: number;
  readonly finishedAtMs: number | null;
}

export interface SuccessorSelection extends SuccessorSelectionSummary {
  readonly organizationId: string;
  readonly teamId: string;
  readonly leadershipRevisionAtOpen: number;
  readonly leadershipRevisionAfter: number | null;
  /** The recalled leader, who cannot stand in this selection. */
  readonly excluded: GovernanceActor | null;
  readonly verifier: GovernanceActor;
  readonly verificationStartedAtMs: number | null;
  readonly selected: GovernanceActor | null;
  readonly members: readonly SuccessorSelectionMember[];
  readonly statements: readonly SuccessorStatement[];
  /** In plan order. */
  readonly turns: readonly GovernanceTurn[];
}

export interface OwnerDecisionResolveResponse {
  readonly decision: OwnerDecision;
  readonly replayed: boolean;
}

// --- Request bodies: every key always present. ---

export interface OwnerDecisionResolveBody {
  readonly requestId: RequestId;
  readonly resolution: OwnerResolution;
}
