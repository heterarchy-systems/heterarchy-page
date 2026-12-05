import type {
  DiscussionContextPreset,
  DiscussionRound1Mode,
  DiscussionSeatProvider,
} from './discussionAssistantTypes';

export interface DiscussionContextBudgetPresetSpec {
  readonly promptTokens: number;
  readonly promptBytes: number;
  readonly perSeatSkillTokens: number;
  readonly sessionUniqueSkillTokens: number;
}

export interface DiscussionHarnessContextBudgets {
  readonly standard: DiscussionContextBudgetPresetSpec;
  readonly deep: DiscussionContextBudgetPresetSpec;
  readonly perSkillCapTokens: number;
  readonly maxAttachedSkills: number;
}

export type DiscussionPersonaRoleScope =
  | 'any'
  | 'a'
  | 'moderator'
  | 'b'
  | 'c'
  | 'd'
  | 'e'
  | 'triad'
  | 'debater'
  | 'pack';

export type DiscussionCompactionSource = 'auto' | 'moderator';

export interface DiscussionCompactionItem {
  readonly compactionId: string;
  readonly roundIndex: number;
  readonly upToTurnSeq: number;
  readonly source: DiscussionCompactionSource;
  readonly headline: string;
  readonly summaryMarkdown: string;
  readonly promptChars: number;
  readonly promptBytes: number;
  readonly budgetChars: number;
  readonly budgetBytes: number;
  readonly anchoredTurnSeqs: readonly number[];
  readonly omittedTurnSeqs: readonly number[];
  readonly createdAtMs: number;
}

export interface CreateDiscussionCompactionRequest {
  readonly focusNote?: string | null | undefined;
}

export interface DiscussionTriadPersonaSeats {
  readonly a: string;
  readonly moderator: string;
  readonly b: string;
  readonly c?: string | null | undefined;
  readonly d?: string | null | undefined;
  readonly e?: string | null | undefined;
  readonly extraDebaters?: readonly string[] | undefined;
}

export type DiscussionPackSeatKey =
  | 'moderator'
  | 'a'
  | 'b'
  | 'c'
  | 'd'
  | 'e'
  | 'extra_0'
  | 'extra_1'
  | 'extra_2'
  | 'extra_3'
  | 'extra_4'
  | 'extra_5';

export interface DiscussionPackDefaults {
  readonly moderatorPromptId?: string | null | undefined;
  readonly maxRounds?: number | null | undefined;
  readonly enableWebSearch?: boolean | null | undefined;
  readonly round1Mode?: DiscussionRound1Mode | null | undefined;
}

export interface DiscussionPackSeatConfig {
  readonly seat: DiscussionPackSeatKey;
  readonly personaId?: string | null | undefined;
  readonly profileId?: string | null | undefined;
  readonly provider?: DiscussionSeatProvider | null | undefined;
  readonly modelId?: string | null | undefined;
  readonly effect?: string | null | undefined;
  readonly attachedSkills?: readonly string[] | undefined;
  readonly assistantCount?: number | null | undefined;
  readonly assistantProvider?: DiscussionSeatProvider | null | undefined;
  readonly assistantModelId?: string | null | undefined;
  readonly assistantEffect?: string | null | undefined;
  readonly assistantSkills?: readonly string[] | undefined;
}

export interface DiscussionPersonaItem {
  readonly personaId: string;
  readonly displayName: string;
  readonly description: string;
  readonly roleScope: DiscussionPersonaRoleScope;
  readonly categories?: readonly string[] | undefined;
  readonly instructions: string;
  readonly seats: DiscussionTriadPersonaSeats | null;
  readonly defaultProfile?: string | null | undefined;
  readonly defaultProvider?: DiscussionSeatProvider | null | undefined;
  readonly defaultModel?: string | null | undefined;
  readonly defaultEffect?: string | null | undefined;
  readonly packDefaults?: DiscussionPackDefaults | null | undefined;
  readonly seatConfigs?: readonly DiscussionPackSeatConfig[] | undefined;
  readonly builtIn: boolean;
  readonly updatedAtMs: number;
}

export interface DiscussionPersonaListResponse {
  readonly personas: readonly DiscussionPersonaItem[];
}

export interface UpsertDiscussionPersonaRequest {
  readonly fileName?: string | null | undefined;
  readonly tomlContent: string;
  readonly overwrite?: boolean | undefined;
}

export interface DiscussionPersonaDeleteResponse {
  readonly personaId: string;
  readonly deleted: boolean;
}

export type DiscussionSeatRole = 'debater' | 'moderator';

export type DiscussionPhaseKind =
  | 'phase_0_setup'
  | 'phase_1_opening'
  | 'phase_2_issue_structuring'
  | 'phase_3_cross_review'
  | 'phase_3_5_resolution_draft'
  | 'phase_4_final_stance'
  | 'phase_5_synthesis';

export type DiscussionIssueCategory =
  | 'fact_conflict'
  | 'causal_model_diff'
  | 'assumption_scope_diff'
  | 'value_criteria_diff'
  | 'missing_evidence';

export type DiscussionIssueStatus = 'active' | 'backlog' | 'resolved' | 'deferred' | 'unresolved';

export type DiscussionStanceKind =
  | 'support'
  | 'conditional_support'
  | 'oppose'
  | 'abstain'
  | 'no_response';

export type DiscussionEvidenceStatus =
  | 'source_verified'
  | 'attachment_cited'
  | 'claim_compared'
  | 'numeric_checked'
  | 'unverified'
  | 'not_applicable_value';

export type DiscussionIssueConsensusGrade =
  | 'unanimous_consensus'
  | 'conditional_convergence'
  | 'remaining_disagreement'
  | 'moderator_synthesis'
  | 'insufficient_evidence';

export type DiscussionInterventionKind = 'general' | 'premise_override';

export type DiscussionPremiseOverrideMode =
  | 'after_current_phase'
  | 'restart_phase_immediately';

export type DiscussionInterventionLifecycle = 'accepted' | 'applied' | 'reviewed';

export type DiscussionPauseResolutionAction =
  | 'retry'
  | 'swap_model_and_resume'
  | 'defer_obligation_and_continue'
  | 'finish_partial';

export interface DiscussionFrozenInstructionSnapshot {
  readonly id: string;
  readonly displayName: string;
  readonly content: string;
  readonly sha256: string;
}

export interface DiscussionModelHistoryEntry {
  readonly provider: DiscussionSeatProvider;
  readonly modelId: string;
  readonly effect: string;
  readonly changedAtMs: number;
  readonly reason: string | null;
}

export interface DiscussionReferenceScope {
  readonly workspaceId: string | null;
  readonly workspaceName: string | null;
  readonly workspacePath: string | null;
  readonly attachedDocuments: readonly string[];
  readonly alexandriaScopes: readonly string[];
  readonly readOnly: boolean;
}

export interface DiscussionReferenceScopeInput {
  readonly workspaceId?: string | null | undefined;
  readonly workspaceName?: string | null | undefined;
  readonly workspacePath?: string | null | undefined;
  readonly attachedDocuments?: readonly string[] | null | undefined;
  readonly alexandriaScopes?: readonly string[] | null | undefined;
  readonly readOnly?: boolean | undefined;
}

export interface DiscussionParticipantAssistant {
  readonly id: string;
  readonly label: string | null;
  readonly provider: DiscussionSeatProvider;
  readonly modelId: string;
  readonly effect: string;
  readonly attachedSkills?: readonly string[] | undefined;
}

export interface DiscussionParticipantSpec {
  readonly participantId: string;
  readonly displayName: string;
  readonly role: DiscussionSeatRole;
  readonly provider: DiscussionSeatProvider;
  readonly modelId: string;
  readonly effect: string;
  readonly modelHistory: readonly DiscussionModelHistoryEntry[];
  readonly personaId: string | null;
  readonly personaSnapshot: DiscussionFrozenInstructionSnapshot | null;
  readonly moderatorSystemPromptId: string | null;
  readonly moderatorSystemPromptSnapshot: DiscussionFrozenInstructionSnapshot | null;
  readonly attachedSkills: readonly string[];
  readonly referenceScope: DiscussionReferenceScope | null;
  readonly assistantCount: number;
  readonly assistant: DiscussionParticipantAssistant | null;
}

export interface DiscussionParticipantSpecInput {
  readonly participantId: string;
  readonly displayName: string;
  readonly role: DiscussionSeatRole;
  readonly provider: DiscussionSeatProvider;
  readonly modelId: string;
  readonly effect: string;
  readonly personaId?: string | null | undefined;
  readonly moderatorSystemPromptId?: string | null | undefined;
  readonly attachedSkills?: readonly string[] | null | undefined;
  readonly referenceScope?: DiscussionReferenceScopeInput | null | undefined;
  readonly assistantCount?: number | undefined;
  readonly assistant?: DiscussionParticipantAssistant | null | undefined;
}

export interface DiscussionSpec {
  readonly specRevision: number;
  readonly legacyTriadUpgraded: boolean;
  readonly protocolId: string;
  readonly contextPreset?: DiscussionContextPreset | undefined;
  readonly moderatorSystemPrompt: DiscussionFrozenInstructionSnapshot | null;
  readonly participants: readonly DiscussionParticipantSpec[];
  readonly referenceScope: DiscussionReferenceScope | null;
  readonly maxConcurrency: number;
  readonly frozenAtMs: number;
  readonly specSha256: string;
}

export interface DiscussionInputBaseline {
  readonly baselineId: string;
  readonly epochNumber: number;
  readonly phaseId: string;
  readonly goalSha256: string;
  readonly appliedInterventionSeqs: readonly number[];
  readonly isolatedCwd: boolean;
  readonly workspacePath: string | null;
  readonly workspaceHeadDigest: string | null;
  readonly autoInstructionHashes: readonly string[];
  readonly capturedAtMs: number;
}

export interface DiscussionBudgetState {
  readonly debaterCount: number;
  readonly totalCallLimit: number;
  readonly closingReserveCalls: number;
  readonly draftReserveCalls: number;
  readonly generalPoolLimit: number;
  readonly generalCallsUsed: number;
  readonly closingCallsUsed: number;
  readonly assistantCallsUsed: number;
  readonly retryCallsUsed: number;
  readonly formatRepairCallsUsed: number;
  readonly extraReviewCyclesUsed: number;
  readonly maxExtraReviewCycles: number;
  readonly draftPublished: boolean;
  readonly budgetExhaustedWaiting: boolean;
  readonly requiredExtraCallsMin: number | null;
  readonly requiredExtraCallsMax: number | null;
  /** Optional round (rebuttal / extra re-ask) the budget top-up wait is for; absent on old data. */
  readonly waitingPhaseId?: string | null | undefined;
  /** Optional rounds the user already declined to fund; absent on old data. */
  readonly topUpDeclinedPhases?: readonly string[] | undefined;
}

export interface DiscussionIssue {
  readonly issueId: string;
  readonly title: string;
  readonly category: DiscussionIssueCategory;
  readonly description: string;
  readonly status: DiscussionIssueStatus;
  readonly priority: number;
  readonly sourceTurnSeqs: readonly number[];
  readonly deferredReason: string | null;
  readonly currentDraftRevision: number | null;
}

export interface DiscussionPhasePlanAssignment {
  readonly issueId: string;
  readonly sourceClaimId: string | null;
  readonly sourceTurnSeq: number | null;
  readonly participantId: string;
  readonly required: boolean;
  readonly question: string;
  readonly parallelizable: boolean;
  readonly maxResponseChars: number | null;
  /** Participant id of who asked; absent/null means the moderator (old sessions). */
  readonly askedByParticipantId?: string | null | undefined;
}

export interface DiscussionPhasePlan {
  readonly planId: string;
  readonly phaseId: string;
  readonly cycleIndex: number;
  readonly baselineId: string;
  readonly issues: readonly DiscussionIssue[];
  readonly assignments: readonly DiscussionPhasePlanAssignment[];
  readonly deferredIssues: readonly DiscussionIssue[];
}

export interface DiscussionResolutionDraft {
  readonly issueId: string;
  readonly revision: number;
  readonly statement: string;
  readonly conditions: readonly string[];
  readonly citedTurns: readonly number[];
  readonly unresolvedPoints: readonly string[];
  readonly publishedTurnSeq: number;
  readonly publishedAtMs: number;
}

export interface DiscussionFinalStance {
  readonly participantId: string;
  readonly issueId: string;
  readonly draftRevision: number;
  readonly stance: DiscussionStanceKind;
  readonly conditionOrReason: string | null;
  readonly changedFromOpening: string | null;
  readonly turnSeq: number | null;
}

export interface DiscussionParticipantFailure {
  readonly participantId: string;
  readonly stepId: string;
  readonly phaseId: string | null;
  readonly required: boolean;
  readonly reasonCode: string;
  readonly message: string;
  readonly retryable: boolean;
  readonly quotaExhausted: boolean;
  readonly failedAtMs: number;
}

export interface DiscussionIssueOutcome {
  readonly issueId: string;
  readonly draftRevision: number;
  readonly grade: DiscussionIssueConsensusGrade;
  readonly modifiedFromDraft: boolean;
  readonly summary: string;
  readonly stances: readonly DiscussionFinalStance[];
  readonly evidenceStatus: DiscussionEvidenceStatus;
}

export interface DiscussionParticipationMissing {
  readonly participantId: string;
  readonly phaseId: string;
  readonly reason: string;
}

export interface DiscussionParticipationCompleteness {
  readonly complete: boolean;
  readonly requiredTotal: number;
  readonly requiredCompleted: number;
  readonly missing: readonly DiscussionParticipationMissing[];
}

export type DiscussionAssistantRunStatus =
  | 'running'
  | 'completed'
  | 'skipped'
  | 'failed'
  | 'cancelled';

export interface DiscussionAssistantReceipt {
  readonly receiptId: string;
  readonly participantId: string;
  readonly phaseId: string;
  readonly stepId: string;
  readonly assistantIndex: number;
  readonly assistantTotal: number;
  readonly provider: DiscussionSeatProvider;
  readonly modelId: string;
  readonly status: DiscussionAssistantRunStatus;
  readonly reasonCode: string | null;
  readonly inputSha256: string;
  readonly budgetSettled: boolean;
  readonly latencyMs: number | null;
  readonly updatedAtMs: number;
}

export type DiscussionQuestionStatus = 'answered' | 'partial' | 'unanswered';

export interface DiscussionUnresolvedQuestion {
  readonly questionId: string;
  readonly issueId: string;
  readonly participantId: string;
  readonly question: string;
  readonly status: DiscussionQuestionStatus;
  readonly reaskCount: number;
  readonly reasonCode: string | null;
}

export type DiscussionMechanicalEvidenceStatus =
  | 'local_hash_verified'
  | 'reference_valid'
  | 'unverified_claim'
  | 'fetch_or_match_failed';

export type DiscussionEvidenceRelation = 'supports' | 'contradicts' | 'insufficient';

export interface DiscussionEvidenceReceipt {
  readonly sourceId: string;
  readonly issueId: string | null;
  readonly claimId: string | null;
  readonly locator: string;
  readonly mechanicalStatus: DiscussionMechanicalEvidenceStatus;
  readonly contentSha256: string | null;
  readonly modelRelation: DiscussionEvidenceRelation | null;
  readonly evaluatedBy: string | null;
  readonly reasonCode: string | null;
  readonly verifiedAtMs: number | null;
}

export interface DiscussionOutcomeAxes {
  readonly terminationAxis: string;
  readonly issueOutcomes: readonly DiscussionIssueOutcome[];
  readonly participationCompleteness: DiscussionParticipationCompleteness;
  readonly evidenceStatus: DiscussionEvidenceStatus;
  readonly unreviewedIssueIds: readonly string[];
  readonly unresolvedQuestions?: readonly DiscussionUnresolvedQuestion[] | undefined;
  readonly evidenceReceipts?: readonly DiscussionEvidenceReceipt[] | undefined;
}

export interface DiscussionTurnAttribution {
  readonly turnSeq: number;
  readonly participantId: string;
  readonly stepId: string | null;
  readonly phaseId: string | null;
  readonly baselineId: string | null;
  readonly legacyTriad: boolean;
  readonly envelopeValid: boolean;
  readonly proseText: string | null;
  readonly formatRepaired: boolean;
}

export interface DiscussionStepAttribution {
  readonly stepIndex: number;
  readonly stepId: string;
  readonly participantId: string;
  readonly phaseId: string;
  readonly phaseKind: string;
  readonly required: boolean;
  readonly parallelGroup: string | null;
  readonly baselineId: string | null;
  readonly assignedIssueIds: readonly string[];
}

/** Finished continuation epoch; the session-level deliberation fields only carry the working epoch. */
export interface DiscussionEpochArchive {
  readonly epochNumber: number;
  readonly archivedAtMs: number;
  readonly issues: readonly DiscussionIssue[];
  readonly phasePlans: readonly DiscussionPhasePlan[];
  readonly resolutionDrafts: readonly DiscussionResolutionDraft[];
  readonly finalStances: readonly DiscussionFinalStance[];
  readonly outcomeAxes: DiscussionOutcomeAxes | null;
}

export interface ParticipantModelSwapInput {
  readonly participantId: string;
  readonly provider: DiscussionSeatProvider;
  readonly modelId: string;
  readonly effect: string;
  readonly reason?: string | null | undefined;
}

export interface ModeratorSystemPromptItem {
  readonly promptId: string;
  readonly displayName: string;
  readonly description: string;
  readonly protocolKind: string;
  readonly instructions: string;
  readonly builtIn: boolean;
  readonly sha256: string;
  readonly updatedAtMs: number;
}

export interface ModeratorSystemPromptListResponse {
  readonly prompts: readonly ModeratorSystemPromptItem[];
}

export interface UpsertModeratorSystemPromptRequest {
  readonly promptId?: string | null | undefined;
  readonly displayName: string;
  readonly description?: string | undefined;
  readonly protocolKind?: string | null | undefined;
  readonly instructions: string;
}

export interface ModeratorSystemPromptDeleteResponse {
  readonly promptId: string;
  readonly deleted: boolean;
}

export interface SubmitDiscussionInterventionOptions {
  readonly requestId?: string | undefined;
  readonly kind?: DiscussionInterventionKind | undefined;
  readonly premiseOverrideMode?: DiscussionPremiseOverrideMode | undefined;
  readonly imagePaths?: readonly string[] | undefined;
}

export interface DiscussionMultipartySessionFields {
  readonly round1Mode?: DiscussionRound1Mode | null | undefined;
  readonly specRevision?: number | undefined;
  readonly spec?: DiscussionSpec | null | undefined;
  readonly currentPhase?: DiscussionPhaseKind | null | undefined;
  readonly currentBaseline?: DiscussionInputBaseline | null | undefined;
  readonly budget?: DiscussionBudgetState | null | undefined;
  readonly issues?: readonly DiscussionIssue[] | undefined;
  readonly phasePlans?: readonly DiscussionPhasePlan[] | undefined;
  readonly resolutionDrafts?: readonly DiscussionResolutionDraft[] | undefined;
  readonly finalStances?: readonly DiscussionFinalStance[] | undefined;
  readonly outcomeAxes?: DiscussionOutcomeAxes | null | undefined;
  readonly pauseReason?: string | null | undefined;
  readonly participantFailures?: readonly DiscussionParticipantFailure[] | undefined;
  readonly assistantReceipts?: readonly DiscussionAssistantReceipt[] | undefined;
  readonly turnAttributions?: readonly DiscussionTurnAttribution[] | undefined;
  readonly stepAttributions?: readonly DiscussionStepAttribution[] | undefined;
  /** Finished epochs, oldest first; the working epoch number is `epochArchives.length + 1`. */
  readonly epochArchives?: readonly DiscussionEpochArchive[] | undefined;
}
