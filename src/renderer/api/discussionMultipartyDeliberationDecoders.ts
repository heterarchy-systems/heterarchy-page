import {
  decodeArray,
  decodeStringList,
  enumOf,
  expectArray,
  expectBoolean,
  expectNonEmptyString,
  expectOptionalField,
  expectRecord,
  expectString,
  field,
  listOf,
  nonNegativeInt,
  nullableOf,
  optionalNullableField,
  positiveInt,
} from '../../shared/decode';
import {
  SEAT_PROVIDERS,
  decodeIntList,
} from './discussionMultipartySpecDecoders';
import type {
  DiscussionAssistantReceipt,
  DiscussionAssistantRunStatus,
  DiscussionEpochArchive,
  DiscussionEvidenceReceipt,
  DiscussionEvidenceRelation,
  DiscussionEvidenceStatus,
  DiscussionFinalStance,
  DiscussionIssue,
  DiscussionIssueCategory,
  DiscussionIssueConsensusGrade,
  DiscussionIssueOutcome,
  DiscussionIssueStatus,
  DiscussionMechanicalEvidenceStatus,
  DiscussionMultipartySessionFields,
  DiscussionOutcomeAxes,
  DiscussionParticipantFailure,
  DiscussionParticipationCompleteness,
  DiscussionParticipationMissing,
  DiscussionPhasePlan,
  DiscussionPhasePlanAssignment,
  DiscussionQuestionStatus,
  DiscussionResolutionDraft,
  DiscussionStanceKind,
  DiscussionStepAttribution,
  DiscussionTurnAttribution,
  DiscussionUnresolvedQuestion,
} from './discussionMultipartyTypes';

const ISSUE_CATEGORIES = [
  'fact_conflict',
  'causal_model_diff',
  'assumption_scope_diff',
  'value_criteria_diff',
  'missing_evidence',
] as const satisfies readonly DiscussionIssueCategory[];
const ISSUE_STATUSES = [
  'active',
  'backlog',
  'resolved',
  'deferred',
  'unresolved',
] as const satisfies readonly DiscussionIssueStatus[];
const STANCE_KINDS = [
  'support',
  'conditional_support',
  'oppose',
  'abstain',
  'no_response',
] as const satisfies readonly DiscussionStanceKind[];
const EVIDENCE_STATUSES = [
  'source_verified',
  'attachment_cited',
  'claim_compared',
  'numeric_checked',
  'unverified',
  'not_applicable_value',
] as const satisfies readonly DiscussionEvidenceStatus[];
const CONSENSUS_GRADES = [
  'unanimous_consensus',
  'conditional_convergence',
  'remaining_disagreement',
  'moderator_synthesis',
  'insufficient_evidence',
] as const satisfies readonly DiscussionIssueConsensusGrade[];
const ASSISTANT_RUN_STATUSES = [
  'running',
  'completed',
  'skipped',
  'failed',
  'cancelled',
] as const satisfies readonly DiscussionAssistantRunStatus[];
const QUESTION_STATUSES = [
  'answered',
  'partial',
  'unanswered',
] as const satisfies readonly DiscussionQuestionStatus[];
const MECHANICAL_EVIDENCE_STATUSES = [
  'local_hash_verified',
  'reference_valid',
  'unverified_claim',
  'fetch_or_match_failed',
] as const satisfies readonly DiscussionMechanicalEvidenceStatus[];
const EVIDENCE_RELATIONS = [
  'supports',
  'contradicts',
  'insufficient',
] as const satisfies readonly DiscussionEvidenceRelation[];

function decodeIssue(value: unknown, path: string): DiscussionIssue {
  const rec = expectRecord(value, path);
  return {
    issueId: field(rec, 'issueId', path, expectString),
    title: field(rec, 'title', path, expectString),
    category: field(rec, 'category', path, enumOf(ISSUE_CATEGORIES)),
    description: field(rec, 'description', path, expectString),
    status: field(rec, 'status', path, enumOf(ISSUE_STATUSES)),
    priority: field(rec, 'priority', path, nonNegativeInt),
    sourceTurnSeqs: expectOptionalField(rec, 'sourceTurnSeqs', path, (v, p) => decodeIntList(v, p, 0)) ?? [],
    deferredReason: optionalNullableField(rec, 'deferredReason', path, expectString),
    currentDraftRevision: optionalNullableField(rec, 'currentDraftRevision', path, positiveInt),
  };
}

function decodePhasePlanAssignment(value: unknown, path: string): DiscussionPhasePlanAssignment {
  const rec = expectRecord(value, path);
  return {
    issueId: field(rec, 'issueId', path, expectString),
    sourceClaimId: optionalNullableField(rec, 'sourceClaimId', path, expectString),
    sourceTurnSeq: optionalNullableField(rec, 'sourceTurnSeq', path, nonNegativeInt),
    participantId: field(rec, 'participantId', path, expectString),
    required: field(rec, 'required', path, expectBoolean),
    question: field(rec, 'question', path, expectString),
    parallelizable: field(rec, 'parallelizable', path, expectBoolean),
    maxResponseChars: optionalNullableField(rec, 'maxResponseChars', path, nonNegativeInt),
    askedByParticipantId: optionalNullableField(rec, 'askedByParticipantId', path, expectString),
  };
}

function decodePhasePlan(value: unknown, path: string): DiscussionPhasePlan {
  const rec = expectRecord(value, path);
  return {
    planId: field(rec, 'planId', path, expectString),
    phaseId: field(rec, 'phaseId', path, expectString),
    cycleIndex: field(rec, 'cycleIndex', path, nonNegativeInt),
    baselineId: field(rec, 'baselineId', path, expectString),
    issues: field(rec, 'issues', path, listOf(decodeIssue)),
    assignments: field(rec, 'assignments', path, listOf(decodePhasePlanAssignment)),
    deferredIssues:
      expectOptionalField(rec, 'deferredIssues', path, (v, p) =>
        decodeArray(expectArray(v, p), p, decodeIssue),
      ) ?? [],
  };
}

function decodeResolutionDraft(value: unknown, path: string): DiscussionResolutionDraft {
  const rec = expectRecord(value, path);
  return {
    issueId: field(rec, 'issueId', path, expectString),
    revision: field(rec, 'revision', path, positiveInt),
    statement: field(rec, 'statement', path, expectString),
    conditions: expectOptionalField(rec, 'conditions', path, decodeStringList) ?? [],
    citedTurns: expectOptionalField(rec, 'citedTurns', path, (v, p) => decodeIntList(v, p, 0)) ?? [],
    unresolvedPoints: expectOptionalField(rec, 'unresolvedPoints', path, decodeStringList) ?? [],
    publishedTurnSeq: field(rec, 'publishedTurnSeq', path, nonNegativeInt),
    publishedAtMs: field(rec, 'publishedAtMs', path, nonNegativeInt),
  };
}

function decodeFinalStance(value: unknown, path: string): DiscussionFinalStance {
  const rec = expectRecord(value, path);
  return {
    participantId: field(rec, 'participantId', path, expectNonEmptyString),
    issueId: field(rec, 'issueId', path, expectNonEmptyString),
    draftRevision: field(rec, 'draftRevision', path, positiveInt),
    stance: field(rec, 'stance', path, enumOf(STANCE_KINDS)),
    conditionOrReason: optionalNullableField(rec, 'conditionOrReason', path, expectString),
    changedFromOpening: optionalNullableField(rec, 'changedFromOpening', path, expectString),
    turnSeq: optionalNullableField(rec, 'turnSeq', path, nonNegativeInt),
  };
}

function decodeParticipantFailure(value: unknown, path: string): DiscussionParticipantFailure {
  const rec = expectRecord(value, path);
  return {
    participantId: field(rec, 'participantId', path, expectString),
    stepId: field(rec, 'stepId', path, expectString),
    phaseId: optionalNullableField(rec, 'phaseId', path, expectString),
    required: field(rec, 'required', path, expectBoolean),
    reasonCode: field(rec, 'reasonCode', path, expectString),
    message: field(rec, 'message', path, expectString),
    retryable: field(rec, 'retryable', path, expectBoolean),
    quotaExhausted: field(rec, 'quotaExhausted', path, expectBoolean),
    failedAtMs: field(rec, 'failedAtMs', path, nonNegativeInt),
  };
}

function decodeIssueOutcome(value: unknown, path: string): DiscussionIssueOutcome {
  const rec = expectRecord(value, path);
  return {
    issueId: field(rec, 'issueId', path, expectNonEmptyString),
    draftRevision: field(rec, 'draftRevision', path, positiveInt),
    grade: field(rec, 'grade', path, enumOf(CONSENSUS_GRADES)),
    modifiedFromDraft: field(rec, 'modifiedFromDraft', path, expectBoolean),
    summary: field(rec, 'summary', path, expectString),
    stances: field(rec, 'stances', path, listOf(decodeFinalStance)),
    evidenceStatus: field(rec, 'evidenceStatus', path, enumOf(EVIDENCE_STATUSES)),
  };
}

function decodeParticipationMissing(value: unknown, path: string): DiscussionParticipationMissing {
  const rec = expectRecord(value, path);
  return {
    participantId: field(rec, 'participantId', path, expectString),
    phaseId: field(rec, 'phaseId', path, expectString),
    reason: field(rec, 'reason', path, expectString),
  };
}

function decodeParticipationCompleteness(
  value: unknown,
  path: string,
): DiscussionParticipationCompleteness {
  const rec = expectRecord(value, path);
  return {
    complete: field(rec, 'complete', path, expectBoolean),
    requiredTotal: field(rec, 'requiredTotal', path, nonNegativeInt),
    requiredCompleted: field(rec, 'requiredCompleted', path, nonNegativeInt),
    missing: field(rec, 'missing', path, listOf(decodeParticipationMissing)),
  };
}

function decodeAssistantReceipt(value: unknown, path: string): DiscussionAssistantReceipt {
  const rec = expectRecord(value, path);
  return {
    receiptId: field(rec, 'receiptId', path, expectNonEmptyString),
    participantId: field(rec, 'participantId', path, expectNonEmptyString),
    phaseId: field(rec, 'phaseId', path, expectNonEmptyString),
    stepId: field(rec, 'stepId', path, expectNonEmptyString),
    assistantIndex: field(rec, 'assistantIndex', path, positiveInt),
    assistantTotal: field(rec, 'assistantTotal', path, positiveInt),
    provider: field(rec, 'provider', path, enumOf(SEAT_PROVIDERS)),
    modelId: field(rec, 'modelId', path, expectNonEmptyString),
    status: field(rec, 'status', path, enumOf(ASSISTANT_RUN_STATUSES)),
    reasonCode: optionalNullableField(rec, 'reasonCode', path, expectString),
    inputSha256: field(rec, 'inputSha256', path, expectString),
    budgetSettled: expectOptionalField(rec, 'budgetSettled', path, expectBoolean) ?? false,
    latencyMs: optionalNullableField(rec, 'latencyMs', path, nonNegativeInt),
    updatedAtMs: field(rec, 'updatedAtMs', path, nonNegativeInt),
  };
}

function decodeUnresolvedQuestion(value: unknown, path: string): DiscussionUnresolvedQuestion {
  const rec = expectRecord(value, path);
  return {
    questionId: field(rec, 'questionId', path, expectNonEmptyString),
    issueId: field(rec, 'issueId', path, expectNonEmptyString),
    participantId: field(rec, 'participantId', path, expectNonEmptyString),
    question: field(rec, 'question', path, expectString),
    status: field(rec, 'status', path, enumOf(QUESTION_STATUSES)),
    reaskCount: field(rec, 'reaskCount', path, nonNegativeInt),
    reasonCode: optionalNullableField(rec, 'reasonCode', path, expectString),
  };
}

function decodeEvidenceReceipt(value: unknown, path: string): DiscussionEvidenceReceipt {
  const rec = expectRecord(value, path);
  return {
    sourceId: field(rec, 'sourceId', path, expectNonEmptyString),
    issueId: optionalNullableField(rec, 'issueId', path, expectString),
    claimId: optionalNullableField(rec, 'claimId', path, expectString),
    locator: field(rec, 'locator', path, expectString),
    mechanicalStatus: field(rec, 'mechanicalStatus', path, enumOf(MECHANICAL_EVIDENCE_STATUSES)),
    contentSha256: optionalNullableField(rec, 'contentSha256', path, expectString),
    modelRelation: optionalNullableField(rec, 'modelRelation', path, enumOf(EVIDENCE_RELATIONS)),
    evaluatedBy: optionalNullableField(rec, 'evaluatedBy', path, expectString),
    reasonCode: optionalNullableField(rec, 'reasonCode', path, expectString),
    verifiedAtMs: optionalNullableField(rec, 'verifiedAtMs', path, nonNegativeInt),
  };
}

function decodeOutcomeAxes(value: unknown, path: string): DiscussionOutcomeAxes {
  const rec = expectRecord(value, path);
  return {
    terminationAxis: field(rec, 'terminationAxis', path, expectString),
    issueOutcomes: field(rec, 'issueOutcomes', path, listOf(decodeIssueOutcome)),
    participationCompleteness: field(rec, 'participationCompleteness', path, decodeParticipationCompleteness),
    evidenceStatus: field(rec, 'evidenceStatus', path, enumOf(EVIDENCE_STATUSES)),
    unreviewedIssueIds: expectOptionalField(rec, 'unreviewedIssueIds', path, decodeStringList) ?? [],
    unresolvedQuestions: expectOptionalField(rec, 'unresolvedQuestions', path, listOf(decodeUnresolvedQuestion)) ?? [],
    evidenceReceipts: expectOptionalField(rec, 'evidenceReceipts', path, listOf(decodeEvidenceReceipt)) ?? [],
  };
}

function decodeTurnAttribution(value: unknown, path: string): DiscussionTurnAttribution {
  const rec = expectRecord(value, path);
  return {
    turnSeq: field(rec, 'turnSeq', path, positiveInt),
    participantId: field(rec, 'participantId', path, expectNonEmptyString),
    stepId: optionalNullableField(rec, 'stepId', path, expectString),
    phaseId: optionalNullableField(rec, 'phaseId', path, expectString),
    baselineId: optionalNullableField(rec, 'baselineId', path, expectString),
    legacyTriad: expectOptionalField(rec, 'legacyTriad', path, expectBoolean) ?? false,
    envelopeValid: expectOptionalField(rec, 'envelopeValid', path, expectBoolean) ?? false,
    proseText: optionalNullableField(rec, 'proseText', path, expectString),
    formatRepaired: expectOptionalField(rec, 'formatRepaired', path, expectBoolean) ?? false,
  };
}

function decodeStepAttribution(value: unknown, path: string): DiscussionStepAttribution {
  const rec = expectRecord(value, path);
  return {
    stepIndex: field(rec, 'stepIndex', path, nonNegativeInt),
    stepId: field(rec, 'stepId', path, expectString),
    participantId: field(rec, 'participantId', path, expectString),
    phaseId: field(rec, 'phaseId', path, expectString),
    phaseKind: field(rec, 'phaseKind', path, expectString),
    required: field(rec, 'required', path, expectBoolean),
    parallelGroup: optionalNullableField(rec, 'parallelGroup', path, expectString),
    baselineId: optionalNullableField(rec, 'baselineId', path, expectString),
    assignedIssueIds: expectOptionalField(rec, 'assignedIssueIds', path, decodeStringList) ?? [],
  };
}

function decodeEpochArchive(value: unknown, path: string): DiscussionEpochArchive {
  const rec = expectRecord(value, path);
  return {
    epochNumber: field(rec, 'epochNumber', path, positiveInt),
    archivedAtMs: field(rec, 'archivedAtMs', path, nonNegativeInt),
    issues: expectOptionalField(rec, 'issues', path, listOf(decodeIssue)) ?? [],
    phasePlans: expectOptionalField(rec, 'phasePlans', path, listOf(decodePhasePlan)) ?? [],
    resolutionDrafts: expectOptionalField(rec, 'resolutionDrafts', path, listOf(decodeResolutionDraft)) ?? [],
    finalStances: expectOptionalField(rec, 'finalStances', path, listOf(decodeFinalStance)) ?? [],
    outcomeAxes: expectOptionalField(rec, 'outcomeAxes', path, nullableOf(decodeOutcomeAxes)) ?? null,
  };
}

export function decodeDeliberationFields(
  rec: Record<string, unknown>,
  path: string,
): DiscussionMultipartySessionFields {
  const out: {
    issues?: readonly DiscussionIssue[];
    phasePlans?: readonly DiscussionPhasePlan[];
    resolutionDrafts?: readonly DiscussionResolutionDraft[];
    finalStances?: readonly DiscussionFinalStance[];
    outcomeAxes?: DiscussionOutcomeAxes | null;
    epochArchives: readonly DiscussionEpochArchive[];
  } = {
    epochArchives: expectOptionalField(rec, 'epochArchives', path, listOf(decodeEpochArchive)) ?? [],
  };
  const issues = expectOptionalField(rec, 'issues', path, listOf(decodeIssue));
  if (issues !== undefined) out.issues = issues;
  const phasePlans = expectOptionalField(rec, 'phasePlans', path, listOf(decodePhasePlan));
  if (phasePlans !== undefined) out.phasePlans = phasePlans;
  const resolutionDrafts = expectOptionalField(rec, 'resolutionDrafts', path, listOf(decodeResolutionDraft));
  if (resolutionDrafts !== undefined) out.resolutionDrafts = resolutionDrafts;
  const finalStances = expectOptionalField(rec, 'finalStances', path, listOf(decodeFinalStance));
  if (finalStances !== undefined) out.finalStances = finalStances;
  const outcomeAxes = expectOptionalField(rec, 'outcomeAxes', path, nullableOf(decodeOutcomeAxes));
  if (outcomeAxes !== undefined) out.outcomeAxes = outcomeAxes;
  return out;
}

export function decodeFailureAndAttributionFields(
  rec: Record<string, unknown>,
  path: string,
): DiscussionMultipartySessionFields {
  const out: {
    pauseReason?: string | null;
    participantFailures?: readonly DiscussionParticipantFailure[];
    assistantReceipts: readonly DiscussionAssistantReceipt[];
    turnAttributions?: readonly DiscussionTurnAttribution[];
    stepAttributions?: readonly DiscussionStepAttribution[];
  } = {
    assistantReceipts: expectOptionalField(rec, 'assistantReceipts', path, listOf(decodeAssistantReceipt)) ?? [],
  };
  const pauseReason = expectOptionalField(rec, 'pauseReason', path, nullableOf(expectString));
  if (pauseReason !== undefined) out.pauseReason = pauseReason;
  const participantFailures = expectOptionalField(rec, 'participantFailures', path, listOf(decodeParticipantFailure));
  if (participantFailures !== undefined) out.participantFailures = participantFailures;
  const turnAttributions = expectOptionalField(rec, 'turnAttributions', path, listOf(decodeTurnAttribution));
  if (turnAttributions !== undefined) out.turnAttributions = turnAttributions;
  const stepAttributions = expectOptionalField(rec, 'stepAttributions', path, listOf(decodeStepAttribution));
  if (stepAttributions !== undefined) out.stepAttributions = stepAttributions;
  return out;
}
