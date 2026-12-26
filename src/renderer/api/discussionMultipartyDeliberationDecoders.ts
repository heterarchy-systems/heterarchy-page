import {
  decodeArray,
  expectArray,
  expectBoolean,
  expectEnum,
  expectInteger,
  expectNonEmptyString,
  expectOptionalField,
  expectRecord,
  expectString,
  requireField,
} from '../../shared/decode';
import {
  SEAT_PROVIDERS,
  decodeIntList,
  decodeOptionalList,
  decodeOptionalNullable,
  decodeStringList,
  readNullable,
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
    issueId: expectString(requireField(rec, 'issueId', path), `${path}.issueId`),
    title: expectString(requireField(rec, 'title', path), `${path}.title`),
    category: expectEnum(requireField(rec, 'category', path), `${path}.category`, ISSUE_CATEGORIES),
    description: expectString(requireField(rec, 'description', path), `${path}.description`),
    status: expectEnum(requireField(rec, 'status', path), `${path}.status`, ISSUE_STATUSES),
    priority: expectInteger(requireField(rec, 'priority', path), `${path}.priority`, { min: 0 }),
    sourceTurnSeqs:
      expectOptionalField(rec, 'sourceTurnSeqs', path, (v, p) => decodeIntList(v, p, 0)) ?? [],
    deferredReason: readNullable(rec, 'deferredReason', path, expectString),
    currentDraftRevision: readNullable(rec, 'currentDraftRevision', path, (v, p) =>
      expectInteger(v, p, { min: 1 }),
    ),
  };
}

function decodePhasePlanAssignment(value: unknown, path: string): DiscussionPhasePlanAssignment {
  const rec = expectRecord(value, path);
  return {
    issueId: expectString(requireField(rec, 'issueId', path), `${path}.issueId`),
    sourceClaimId: readNullable(rec, 'sourceClaimId', path, expectString),
    sourceTurnSeq: readNullable(rec, 'sourceTurnSeq', path, (v, p) =>
      expectInteger(v, p, { min: 0 }),
    ),
    participantId: expectString(requireField(rec, 'participantId', path), `${path}.participantId`),
    required: expectBoolean(requireField(rec, 'required', path), `${path}.required`),
    question: expectString(requireField(rec, 'question', path), `${path}.question`),
    parallelizable: expectBoolean(
      requireField(rec, 'parallelizable', path),
      `${path}.parallelizable`,
    ),
    maxResponseChars: readNullable(rec, 'maxResponseChars', path, (v, p) =>
      expectInteger(v, p, { min: 0 }),
    ),
    askedByParticipantId: readNullable(rec, 'askedByParticipantId', path, expectString),
  };
}

function decodePhasePlan(value: unknown, path: string): DiscussionPhasePlan {
  const rec = expectRecord(value, path);
  return {
    planId: expectString(requireField(rec, 'planId', path), `${path}.planId`),
    phaseId: expectString(requireField(rec, 'phaseId', path), `${path}.phaseId`),
    cycleIndex: expectInteger(requireField(rec, 'cycleIndex', path), `${path}.cycleIndex`, {
      min: 0,
    }),
    baselineId: expectString(requireField(rec, 'baselineId', path), `${path}.baselineId`),
    issues: decodeArray(requireField(rec, 'issues', path), `${path}.issues`, decodeIssue),
    assignments: decodeArray(
      requireField(rec, 'assignments', path),
      `${path}.assignments`,
      decodePhasePlanAssignment,
    ),
    deferredIssues:
      expectOptionalField(rec, 'deferredIssues', path, (v, p) =>
        decodeArray(expectArray(v, p), p, decodeIssue),
      ) ?? [],
  };
}

function decodeResolutionDraft(value: unknown, path: string): DiscussionResolutionDraft {
  const rec = expectRecord(value, path);
  return {
    issueId: expectString(requireField(rec, 'issueId', path), `${path}.issueId`),
    revision: expectInteger(requireField(rec, 'revision', path), `${path}.revision`, { min: 1 }),
    statement: expectString(requireField(rec, 'statement', path), `${path}.statement`),
    conditions: expectOptionalField(rec, 'conditions', path, decodeStringList) ?? [],
    citedTurns:
      expectOptionalField(rec, 'citedTurns', path, (v, p) => decodeIntList(v, p, 0)) ?? [],
    unresolvedPoints:
      expectOptionalField(rec, 'unresolvedPoints', path, decodeStringList) ?? [],
    publishedTurnSeq: expectInteger(
      requireField(rec, 'publishedTurnSeq', path),
      `${path}.publishedTurnSeq`,
      { min: 0 },
    ),
    publishedAtMs: expectInteger(
      requireField(rec, 'publishedAtMs', path),
      `${path}.publishedAtMs`,
      { min: 0 },
    ),
  };
}

function decodeFinalStance(value: unknown, path: string): DiscussionFinalStance {
  const rec = expectRecord(value, path);
  return {
    participantId: expectNonEmptyString(
      requireField(rec, 'participantId', path),
      `${path}.participantId`,
    ),
    issueId: expectNonEmptyString(requireField(rec, 'issueId', path), `${path}.issueId`),
    draftRevision: expectInteger(
      requireField(rec, 'draftRevision', path),
      `${path}.draftRevision`,
      { min: 1 },
    ),
    stance: expectEnum(requireField(rec, 'stance', path), `${path}.stance`, STANCE_KINDS),
    conditionOrReason: readNullable(rec, 'conditionOrReason', path, expectString),
    changedFromOpening: readNullable(rec, 'changedFromOpening', path, expectString),
    turnSeq: readNullable(rec, 'turnSeq', path, (v, p) => expectInteger(v, p, { min: 0 })),
  };
}

function decodeParticipantFailure(value: unknown, path: string): DiscussionParticipantFailure {
  const rec = expectRecord(value, path);
  return {
    participantId: expectString(requireField(rec, 'participantId', path), `${path}.participantId`),
    stepId: expectString(requireField(rec, 'stepId', path), `${path}.stepId`),
    phaseId: readNullable(rec, 'phaseId', path, expectString),
    required: expectBoolean(requireField(rec, 'required', path), `${path}.required`),
    reasonCode: expectString(requireField(rec, 'reasonCode', path), `${path}.reasonCode`),
    message: expectString(requireField(rec, 'message', path), `${path}.message`),
    retryable: expectBoolean(requireField(rec, 'retryable', path), `${path}.retryable`),
    quotaExhausted: expectBoolean(
      requireField(rec, 'quotaExhausted', path),
      `${path}.quotaExhausted`,
    ),
    failedAtMs: expectInteger(requireField(rec, 'failedAtMs', path), `${path}.failedAtMs`, {
      min: 0,
    }),
  };
}

function decodeIssueOutcome(value: unknown, path: string): DiscussionIssueOutcome {
  const rec = expectRecord(value, path);
  return {
    issueId: expectNonEmptyString(requireField(rec, 'issueId', path), `${path}.issueId`),
    draftRevision: expectInteger(
      requireField(rec, 'draftRevision', path),
      `${path}.draftRevision`,
      { min: 1 },
    ),
    grade: expectEnum(requireField(rec, 'grade', path), `${path}.grade`, CONSENSUS_GRADES),
    modifiedFromDraft: expectBoolean(
      requireField(rec, 'modifiedFromDraft', path),
      `${path}.modifiedFromDraft`,
    ),
    summary: expectString(requireField(rec, 'summary', path), `${path}.summary`),
    stances: decodeArray(requireField(rec, 'stances', path), `${path}.stances`, decodeFinalStance),
    evidenceStatus: expectEnum(
      requireField(rec, 'evidenceStatus', path),
      `${path}.evidenceStatus`,
      EVIDENCE_STATUSES,
    ),
  };
}

function decodeParticipationMissing(value: unknown, path: string): DiscussionParticipationMissing {
  const rec = expectRecord(value, path);
  return {
    participantId: expectString(requireField(rec, 'participantId', path), `${path}.participantId`),
    phaseId: expectString(requireField(rec, 'phaseId', path), `${path}.phaseId`),
    reason: expectString(requireField(rec, 'reason', path), `${path}.reason`),
  };
}

function decodeParticipationCompleteness(
  value: unknown,
  path: string,
): DiscussionParticipationCompleteness {
  const rec = expectRecord(value, path);
  return {
    complete: expectBoolean(requireField(rec, 'complete', path), `${path}.complete`),
    requiredTotal: expectInteger(
      requireField(rec, 'requiredTotal', path),
      `${path}.requiredTotal`,
      { min: 0 },
    ),
    requiredCompleted: expectInteger(
      requireField(rec, 'requiredCompleted', path),
      `${path}.requiredCompleted`,
      { min: 0 },
    ),
    missing: decodeArray(
      requireField(rec, 'missing', path),
      `${path}.missing`,
      decodeParticipationMissing,
    ),
  };
}

function decodeAssistantReceipt(value: unknown, path: string): DiscussionAssistantReceipt {
  const rec = expectRecord(value, path);
  return {
    receiptId: expectNonEmptyString(requireField(rec, 'receiptId', path), `${path}.receiptId`),
    participantId: expectNonEmptyString(
      requireField(rec, 'participantId', path),
      `${path}.participantId`,
    ),
    phaseId: expectNonEmptyString(requireField(rec, 'phaseId', path), `${path}.phaseId`),
    stepId: expectNonEmptyString(requireField(rec, 'stepId', path), `${path}.stepId`),
    assistantIndex: expectInteger(
      requireField(rec, 'assistantIndex', path),
      `${path}.assistantIndex`,
      { min: 1 },
    ),
    assistantTotal: expectInteger(
      requireField(rec, 'assistantTotal', path),
      `${path}.assistantTotal`,
      { min: 1 },
    ),
    provider: expectEnum(requireField(rec, 'provider', path), `${path}.provider`, SEAT_PROVIDERS),
    modelId: expectNonEmptyString(requireField(rec, 'modelId', path), `${path}.modelId`),
    status: expectEnum(
      requireField(rec, 'status', path),
      `${path}.status`,
      ASSISTANT_RUN_STATUSES,
    ),
    reasonCode: readNullable(rec, 'reasonCode', path, expectString),
    inputSha256: expectString(requireField(rec, 'inputSha256', path), `${path}.inputSha256`),
    budgetSettled: expectOptionalField(rec, 'budgetSettled', path, expectBoolean) ?? false,
    latencyMs: readNullable(rec, 'latencyMs', path, (v, p) => expectInteger(v, p, { min: 0 })),
    updatedAtMs: expectInteger(requireField(rec, 'updatedAtMs', path), `${path}.updatedAtMs`, {
      min: 0,
    }),
  };
}

function decodeUnresolvedQuestion(value: unknown, path: string): DiscussionUnresolvedQuestion {
  const rec = expectRecord(value, path);
  return {
    questionId: expectNonEmptyString(requireField(rec, 'questionId', path), `${path}.questionId`),
    issueId: expectNonEmptyString(requireField(rec, 'issueId', path), `${path}.issueId`),
    participantId: expectNonEmptyString(
      requireField(rec, 'participantId', path),
      `${path}.participantId`,
    ),
    question: expectString(requireField(rec, 'question', path), `${path}.question`),
    status: expectEnum(requireField(rec, 'status', path), `${path}.status`, QUESTION_STATUSES),
    reaskCount: expectInteger(requireField(rec, 'reaskCount', path), `${path}.reaskCount`, {
      min: 0,
    }),
    reasonCode: readNullable(rec, 'reasonCode', path, expectString),
  };
}

function decodeEvidenceReceipt(value: unknown, path: string): DiscussionEvidenceReceipt {
  const rec = expectRecord(value, path);
  return {
    sourceId: expectNonEmptyString(requireField(rec, 'sourceId', path), `${path}.sourceId`),
    issueId: readNullable(rec, 'issueId', path, expectString),
    claimId: readNullable(rec, 'claimId', path, expectString),
    locator: expectString(requireField(rec, 'locator', path), `${path}.locator`),
    mechanicalStatus: expectEnum(
      requireField(rec, 'mechanicalStatus', path),
      `${path}.mechanicalStatus`,
      MECHANICAL_EVIDENCE_STATUSES,
    ),
    contentSha256: readNullable(rec, 'contentSha256', path, expectString),
    modelRelation: readNullable(rec, 'modelRelation', path, (v, p) =>
      expectEnum(v, p, EVIDENCE_RELATIONS),
    ),
    evaluatedBy: readNullable(rec, 'evaluatedBy', path, expectString),
    reasonCode: readNullable(rec, 'reasonCode', path, expectString),
    verifiedAtMs: readNullable(rec, 'verifiedAtMs', path, (v, p) =>
      expectInteger(v, p, { min: 0 }),
    ),
  };
}

function decodeOutcomeAxes(value: unknown, path: string): DiscussionOutcomeAxes {
  const rec = expectRecord(value, path);
  return {
    terminationAxis: expectString(
      requireField(rec, 'terminationAxis', path),
      `${path}.terminationAxis`,
    ),
    issueOutcomes: decodeArray(
      requireField(rec, 'issueOutcomes', path),
      `${path}.issueOutcomes`,
      decodeIssueOutcome,
    ),
    participationCompleteness: decodeParticipationCompleteness(
      requireField(rec, 'participationCompleteness', path),
      `${path}.participationCompleteness`,
    ),
    evidenceStatus: expectEnum(
      requireField(rec, 'evidenceStatus', path),
      `${path}.evidenceStatus`,
      EVIDENCE_STATUSES,
    ),
    unreviewedIssueIds:
      expectOptionalField(rec, 'unreviewedIssueIds', path, decodeStringList) ?? [],
    unresolvedQuestions:
      decodeOptionalList(rec, 'unresolvedQuestions', path, decodeUnresolvedQuestion) ?? [],
    evidenceReceipts:
      decodeOptionalList(rec, 'evidenceReceipts', path, decodeEvidenceReceipt) ?? [],
  };
}

function decodeTurnAttribution(value: unknown, path: string): DiscussionTurnAttribution {
  const rec = expectRecord(value, path);
  return {
    turnSeq: expectInteger(requireField(rec, 'turnSeq', path), `${path}.turnSeq`, { min: 1 }),
    participantId: expectNonEmptyString(
      requireField(rec, 'participantId', path),
      `${path}.participantId`,
    ),
    stepId: readNullable(rec, 'stepId', path, expectString),
    phaseId: readNullable(rec, 'phaseId', path, expectString),
    baselineId: readNullable(rec, 'baselineId', path, expectString),
    legacyTriad: expectOptionalField(rec, 'legacyTriad', path, expectBoolean) ?? false,
    envelopeValid: expectOptionalField(rec, 'envelopeValid', path, expectBoolean) ?? false,
    proseText: readNullable(rec, 'proseText', path, expectString),
    formatRepaired: expectOptionalField(rec, 'formatRepaired', path, expectBoolean) ?? false,
  };
}

function decodeStepAttribution(value: unknown, path: string): DiscussionStepAttribution {
  const rec = expectRecord(value, path);
  return {
    stepIndex: expectInteger(requireField(rec, 'stepIndex', path), `${path}.stepIndex`, { min: 0 }),
    stepId: expectString(requireField(rec, 'stepId', path), `${path}.stepId`),
    participantId: expectString(requireField(rec, 'participantId', path), `${path}.participantId`),
    phaseId: expectString(requireField(rec, 'phaseId', path), `${path}.phaseId`),
    phaseKind: expectString(requireField(rec, 'phaseKind', path), `${path}.phaseKind`),
    required: expectBoolean(requireField(rec, 'required', path), `${path}.required`),
    parallelGroup: readNullable(rec, 'parallelGroup', path, expectString),
    baselineId: readNullable(rec, 'baselineId', path, expectString),
    assignedIssueIds:
      expectOptionalField(rec, 'assignedIssueIds', path, decodeStringList) ?? [],
  };
}

function decodeEpochArchive(value: unknown, path: string): DiscussionEpochArchive {
  const rec = expectRecord(value, path);
  return {
    epochNumber: expectInteger(requireField(rec, 'epochNumber', path), `${path}.epochNumber`, {
      min: 1,
    }),
    archivedAtMs: expectInteger(requireField(rec, 'archivedAtMs', path), `${path}.archivedAtMs`, {
      min: 0,
    }),
    issues: decodeOptionalList(rec, 'issues', path, decodeIssue) ?? [],
    phasePlans: decodeOptionalList(rec, 'phasePlans', path, decodePhasePlan) ?? [],
    resolutionDrafts:
      decodeOptionalList(rec, 'resolutionDrafts', path, decodeResolutionDraft) ?? [],
    finalStances: decodeOptionalList(rec, 'finalStances', path, decodeFinalStance) ?? [],
    outcomeAxes: decodeOptionalNullable(rec, 'outcomeAxes', path, decodeOutcomeAxes) ?? null,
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
    epochArchives: decodeOptionalList(rec, 'epochArchives', path, decodeEpochArchive) ?? [],
  };
  const issues = decodeOptionalList(rec, 'issues', path, decodeIssue);
  if (issues !== undefined) out.issues = issues;
  const phasePlans = decodeOptionalList(rec, 'phasePlans', path, decodePhasePlan);
  if (phasePlans !== undefined) out.phasePlans = phasePlans;
  const resolutionDrafts = decodeOptionalList(rec, 'resolutionDrafts', path, decodeResolutionDraft);
  if (resolutionDrafts !== undefined) out.resolutionDrafts = resolutionDrafts;
  const finalStances = decodeOptionalList(rec, 'finalStances', path, decodeFinalStance);
  if (finalStances !== undefined) out.finalStances = finalStances;
  const outcomeAxes = decodeOptionalNullable(rec, 'outcomeAxes', path, decodeOutcomeAxes);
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
    assistantReceipts:
      decodeOptionalList(rec, 'assistantReceipts', path, decodeAssistantReceipt) ?? [],
  };
  const pauseReason = decodeOptionalNullable(rec, 'pauseReason', path, expectString);
  if (pauseReason !== undefined) out.pauseReason = pauseReason;
  const participantFailures = decodeOptionalList(
    rec,
    'participantFailures',
    path,
    decodeParticipantFailure,
  );
  if (participantFailures !== undefined) out.participantFailures = participantFailures;
  const turnAttributions = decodeOptionalList(rec, 'turnAttributions', path, decodeTurnAttribution);
  if (turnAttributions !== undefined) out.turnAttributions = turnAttributions;
  const stepAttributions = decodeOptionalList(rec, 'stepAttributions', path, decodeStepAttribution);
  if (stepAttributions !== undefined) out.stepAttributions = stepAttributions;
  return out;
}
