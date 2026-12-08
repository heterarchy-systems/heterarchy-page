import type { RequestId } from '../../shared/ids';
import type { NativeTeamLeadership } from './nativeOrganizationTypes';

/**
 * Organization slice 2 (merit loop) wire shapes, served by the Gateway BFF at
 * `/orchestrations/organizations/{organizationId}/teams/{teamId}/missions…`.
 * Times are epoch milliseconds; weights are exact integers.
 */

export type MissionState = 'OPEN' | 'CLOSED';
export type MissionCloseReason = 'ABANDONED_BEFORE_START' | 'TEAM_RETIRED' | 'PLAN_DECIDED' | 'PLAN_REPLANNED';
export type MissionPlanState = 'DRAFT' | 'STARTED' | 'DECIDED' | 'REPLANNED';
export type ObligationStatus = 'PENDING' | 'ACCEPTED' | 'CONFIRMED_UNFULFILLED';
export type VerdictKind = 'ACCEPTED' | 'CONFIRMED_UNFULFILLED';
export type CandidateResponse = 'ACCEPTED' | 'DECLINED' | 'UNAVAILABLE';
export type EffectiveCandidateResponse = CandidateResponse | 'NO_RESPONSE';
export type CandidateEvidenceKind = 'SUBSTANTIVE_WORK' | 'QUALIFICATION';
export type PerformanceState = 'NOT_EVALUABLE' | 'PENDING' | 'FINAL';
export type DispositionKind = 'PENDING_REVIEW' | 'HOLD' | 'DECIDED' | 'REPLAN';
export type MeritOutcome = 'SELECTED' | 'LEADERLESS' | 'HOLD';
export type HoldReason =
  | 'REVALIDATION_REQUIRED'
  | 'MISSING_SUBSTANTIVE_WORK_EVIDENCE'
  | 'MISSING_QUALIFICATION_EVIDENCE'
  | 'MISSING_PERFORMANCE_EVALUATION'
  | 'PERFORMANCE_NOT_FINAL'
  | 'TOP_CANDIDATE_UNAVAILABLE'
  | 'TOP_CANDIDATE_NO_RESPONSE';
export type LeaderlessReason = 'NO_ELIGIBLE_CANDIDATE' | 'EXACT_TIE';

export interface MissionSubmission {
  readonly submissionId: string;
  readonly summary: string;
  readonly dagRunId: string | null;
  readonly submittedAtMs: number;
  readonly late: boolean;
}

export interface MissionVerdict {
  readonly verdictId: string;
  readonly sequence: number;
  readonly verdict: VerdictKind;
  readonly submissionId: string | null;
  readonly verifierParticipationId: string;
  readonly verifierProfileId: string;
  readonly rationale: string;
  readonly recordedAtMs: number;
}

export interface MissionObligation {
  readonly obligationId: string;
  readonly assigneeParticipationId: string;
  readonly assigneeProfileId: string;
  readonly weight: number;
  readonly acceptanceCriteria: string;
  readonly dueAtMs: number;
  readonly status: ObligationStatus;
  /** 0 when no verdict has been recorded. */
  readonly verdictSequence: number;
  readonly submissions: readonly MissionSubmission[];
  readonly verdicts: readonly MissionVerdict[];
}

export interface MissionCandidateEvidence {
  readonly evidenceId: string;
  readonly kind: CandidateEvidenceKind;
  readonly summary: string;
  readonly submissionId: string | null;
  readonly dagRunId: string | null;
  readonly recordedAtMs: number;
}

export interface MissionCandidate {
  readonly participationId: string;
  readonly profileId: string;
  readonly joined: boolean;
  readonly recordedResponse: CandidateResponse | null;
  readonly effectiveResponse: EffectiveCandidateResponse;
  readonly evidence: readonly MissionCandidateEvidence[];
}

export interface MissionPerformance {
  readonly acceptedWeight: number;
  readonly obligationWeight: number;
  readonly pendingWeight: number;
  readonly state: PerformanceState;
}

export interface MissionMemberPerformance {
  readonly participationId: string;
  readonly profileId: string;
  readonly joined: boolean;
  readonly candidate: boolean;
  readonly performance: MissionPerformance;
}

export interface DispositionMember {
  readonly participationId: string;
  readonly candidate: boolean;
  readonly effectiveResponse: EffectiveCandidateResponse | null;
  readonly substantiveWorkEvidenceId: string | null;
  readonly qualificationEvidenceId: string | null;
  readonly tied: boolean;
  readonly performance: MissionPerformance;
}

export interface MissionDisposition {
  readonly dispositionId: string;
  readonly sequence: number;
  readonly kind: DispositionKind;
  readonly factRevision: number;
  readonly leadershipRevisionBefore: number;
  readonly leadershipRevisionAfter: number | null;
  readonly meritOutcome: MeritOutcome | null;
  readonly selectedParticipationId: string | null;
  readonly holdReason: HoldReason | null;
  readonly holdCandidateParticipationId: string | null;
  readonly leaderlessReason: LeaderlessReason | null;
  readonly tiedCandidateParticipationIds: readonly string[];
  readonly revalidated: boolean;
  readonly reason: string | null;
  readonly members: readonly DispositionMember[];
  readonly recordedAtMs: number;
}

export interface MissionPlan {
  readonly planId: string;
  readonly state: MissionPlanState;
  readonly revision: number;
  readonly t0CommitAtMs: number;
  readonly t1SubmissionCutoffMs: number;
  readonly t2CheckpointMs: number;
  readonly startedAtMs: number | null;
  /** 0 until the plan is started. */
  readonly factRevision: number;
  readonly candidates: readonly MissionCandidate[];
  readonly obligations: readonly MissionObligation[];
  readonly ledger: readonly MissionMemberPerformance[];
  readonly dispositions: readonly MissionDisposition[];
}

export interface OrganizationMission {
  readonly missionId: string;
  readonly organizationId: string;
  readonly teamId: string;
  readonly purpose: string;
  readonly state: MissionState;
  readonly closeReason: MissionCloseReason | null;
  readonly revision: number;
  readonly createdAtMs: number;
  readonly closedAtMs: number | null;
  readonly plan: MissionPlan | null;
}

export interface OrganizationMissionSummary {
  readonly missionId: string;
  readonly purpose: string;
  readonly state: MissionState;
  readonly closeReason: MissionCloseReason | null;
  readonly createdAtMs: number;
  readonly closedAtMs: number | null;
  readonly planState: MissionPlanState | null;
  readonly latestDispositionKind: DispositionKind | null;
  readonly meritOutcome: MeritOutcome | null;
}

export interface OrganizationMissionList {
  readonly teamId: string;
  readonly leadership: NativeTeamLeadership;
  /** Newest first, at most 32. */
  readonly missions: readonly OrganizationMissionSummary[];
}

export interface OrganizationMissionMutationResponse {
  readonly mission: OrganizationMission;
  readonly leadership: NativeTeamLeadership;
  readonly replayed: boolean;
}

// --- Request bodies: every key always present, `null` explicit. ---

export interface CreateMissionBody {
  readonly requestId: RequestId;
  readonly missionId: string;
  readonly purpose: string;
}

export interface CloseMissionBody {
  readonly requestId: RequestId;
}

export interface PlanObligationBody {
  readonly obligationId: string;
  readonly assigneeParticipationId: string;
  readonly weight: number;
  readonly acceptanceCriteria: string;
}

export interface PublishPlanBody {
  readonly requestId: RequestId;
  readonly planId: string;
  readonly expectedPlanRevision: number;
  readonly t1SubmissionCutoffMs: number;
  readonly t2CheckpointMs: number;
  readonly candidateParticipationIds: readonly string[];
  readonly obligations: readonly PlanObligationBody[];
}

export interface StartPlanBody {
  readonly requestId: RequestId;
  readonly expectedPlanRevision: number;
}

export interface RecordSubmissionBody {
  readonly requestId: RequestId;
  readonly submissionId: string;
  readonly obligationId: string;
  readonly summary: string;
  readonly dagRunId: string | null;
}

export interface RecordVerdictBody {
  readonly requestId: RequestId;
  readonly verdictId: string;
  readonly obligationId: string;
  readonly expectedVerdictSequence: number;
  readonly verdict: VerdictKind;
  readonly submissionId: string | null;
  readonly verifierParticipationId: string;
  readonly rationale: string;
}

export interface RecordCandidateResponseBody {
  readonly requestId: RequestId;
  readonly response: CandidateResponse;
}

export interface RecordCandidateEvidenceBody {
  readonly requestId: RequestId;
  readonly evidenceId: string;
  readonly kind: CandidateEvidenceKind;
  readonly summary: string;
  readonly submissionId: string | null;
  readonly dagRunId: string | null;
}

export interface EvaluateDispositionBody {
  readonly requestId: RequestId;
  readonly dispositionId: string;
  readonly expectedFactRevision: number;
  readonly expectedLeadershipRevision: number;
  /** `null` = no revalidation; `[]` = an explicitly confirmed empty set. */
  readonly revalidatedEligibleCandidateIds: readonly string[] | null;
}

export interface ReplanBody {
  readonly requestId: RequestId;
  readonly dispositionId: string;
  readonly expectedFactRevision: number;
  readonly reason: string;
}

/** One mission POST: the route segment after `/missions` and its exact body. */
export type MissionCommand =
  | { readonly route: 'create'; readonly body: CreateMissionBody }
  | { readonly route: 'close'; readonly missionId: string; readonly body: CloseMissionBody }
  | { readonly route: 'plan/publish'; readonly missionId: string; readonly body: PublishPlanBody }
  | { readonly route: 'plan/start'; readonly missionId: string; readonly body: StartPlanBody }
  | { readonly route: 'submissions/record'; readonly missionId: string; readonly body: RecordSubmissionBody }
  | { readonly route: 'verdicts/record'; readonly missionId: string; readonly body: RecordVerdictBody }
  | {
      readonly route: 'candidates/responses/record';
      readonly missionId: string;
      readonly participationId: string;
      readonly body: RecordCandidateResponseBody;
    }
  | {
      readonly route: 'candidates/evidence/record';
      readonly missionId: string;
      readonly participationId: string;
      readonly body: RecordCandidateEvidenceBody;
    }
  | { readonly route: 'dispositions/evaluate'; readonly missionId: string; readonly body: EvaluateDispositionBody }
  | { readonly route: 'dispositions/replan'; readonly missionId: string; readonly body: ReplanBody };
