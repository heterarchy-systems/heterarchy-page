import {
  WireDecodeError,
  decodeArray,
  expectArray,
  expectBoolean,
  expectEnum,
  expectInteger,
  expectNonEmptyString,
  expectNullable,
  expectOptionalField,
  expectRecord,
  expectString,
  hasOwnField,
  requireField,
} from '../../shared/decode';
import type {
  DiscussionContextPreset,
  DiscussionRound1Mode,
  DiscussionSeatProvider,
} from './discussionAssistantTypes';
import { decodeDiscussionRound1Mode } from './discussionCatalogDecoders';
import type {
  DiscussionAssistantReceipt,
  DiscussionAssistantRunStatus,
  DiscussionBudgetState,
  DiscussionContextBudgetPresetSpec,
  DiscussionEvidenceReceipt,
  DiscussionEvidenceRelation,
  DiscussionEvidenceStatus,
  DiscussionEpochArchive,
  DiscussionFinalStance,
  DiscussionFrozenInstructionSnapshot,
  DiscussionHarnessContextBudgets,
  DiscussionInputBaseline,
  DiscussionInterventionKind,
  DiscussionInterventionLifecycle,
  DiscussionIssue,
  DiscussionIssueCategory,
  DiscussionIssueConsensusGrade,
  DiscussionIssueOutcome,
  DiscussionIssueStatus,
  DiscussionMechanicalEvidenceStatus,
  DiscussionModelHistoryEntry,
  DiscussionMultipartySessionFields,
  DiscussionOutcomeAxes,
  DiscussionParticipantAssistant,
  DiscussionParticipantFailure,
  DiscussionParticipantSpec,
  DiscussionParticipationCompleteness,
  DiscussionParticipationMissing,
  DiscussionPhaseKind,
  DiscussionPhasePlan,
  DiscussionPhasePlanAssignment,
  DiscussionQuestionStatus,
  DiscussionReferenceScope,
  DiscussionResolutionDraft,
  DiscussionSeatRole,
  DiscussionSpec,
  DiscussionStanceKind,
  DiscussionStepAttribution,
  DiscussionTurnAttribution,
  DiscussionUnresolvedQuestion,
} from './discussionMultipartyTypes';

const SEAT_PROVIDERS: readonly DiscussionSeatProvider[] = ['codex', 'agy', 'claude'];
const DISCUSSION_CONTEXT_PRESETS = [
  'standard',
  'deep',
] as const satisfies readonly DiscussionContextPreset[];

export function decodeOptionalDiscussionContextPreset(
  rec: Record<string, unknown>,
  path: string,
): DiscussionContextPreset {
  return (
    expectOptionalField(rec, 'contextPreset', path, (inner, innerPath) =>
      expectEnum(inner, innerPath, DISCUSSION_CONTEXT_PRESETS),
    ) ?? 'standard'
  );
}

function decodeDiscussionContextBudgetPresetSpec(
  value: unknown,
  path: string,
): DiscussionContextBudgetPresetSpec {
  const rec = expectRecord(value, path);
  return {
    promptTokens: expectInteger(requireField(rec, 'promptTokens', path), `${path}.promptTokens`, {
      min: 1,
    }),
    promptBytes: expectInteger(requireField(rec, 'promptBytes', path), `${path}.promptBytes`, {
      min: 1,
    }),
    perSeatSkillTokens: expectInteger(
      requireField(rec, 'perSeatSkillTokens', path),
      `${path}.perSeatSkillTokens`,
      { min: 1 },
    ),
    sessionUniqueSkillTokens: expectInteger(
      requireField(rec, 'sessionUniqueSkillTokens', path),
      `${path}.sessionUniqueSkillTokens`,
      { min: 1 },
    ),
  };
}

function decodeDiscussionHarnessContextBudgets(
  value: unknown,
  path: string,
): DiscussionHarnessContextBudgets {
  const rec = expectRecord(value, path);
  return {
    standard: decodeDiscussionContextBudgetPresetSpec(
      requireField(rec, 'standard', path),
      `${path}.standard`,
    ),
    deep: decodeDiscussionContextBudgetPresetSpec(
      requireField(rec, 'deep', path),
      `${path}.deep`,
    ),
    perSkillCapTokens: expectInteger(
      requireField(rec, 'perSkillCapTokens', path),
      `${path}.perSkillCapTokens`,
      { min: 1 },
    ),
    maxAttachedSkills: expectInteger(
      requireField(rec, 'maxAttachedSkills', path),
      `${path}.maxAttachedSkills`,
      { min: 1 },
    ),
  };
}

export function decodeOptionalDiscussionHarnessContextBudgets(
  rec: Record<string, unknown>,
  path: string,
): DiscussionHarnessContextBudgets | null | undefined {
  return expectOptionalField(rec, 'contextBudgets', path, (inner, innerPath) =>
    expectNullable(inner, innerPath, decodeDiscussionHarnessContextBudgets),
  );
}
const SEAT_ROLES = ['debater', 'moderator'] as const satisfies readonly DiscussionSeatRole[];
const PHASE_KINDS = [
  'phase_0_setup',
  'phase_1_opening',
  'phase_2_issue_structuring',
  'phase_3_cross_review',
  'phase_3_5_resolution_draft',
  'phase_4_final_stance',
  'phase_5_synthesis',
] as const satisfies readonly DiscussionPhaseKind[];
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
const INTERVENTION_KINDS = [
  'general',
  'premise_override',
] as const satisfies readonly DiscussionInterventionKind[];
const INTERVENTION_LIFECYCLES = [
  'accepted',
  'applied',
  'reviewed',
] as const satisfies readonly DiscussionInterventionLifecycle[];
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

function readNullable<T>(
  record: Record<string, unknown>,
  key: string,
  path: string,
  decoder: (inner: unknown, innerPath: string) => T,
): T | null {
  if (!hasOwnField(record, key)) {
    return null;
  }
  const value = record[key];
  if (value === undefined) {
    return null;
  }
  return expectNullable(value, `${path}.${key}`, decoder);
}

function decodeStringList(value: unknown, path: string): readonly string[] {
  return decodeArray(expectArray(value, path), path, expectString);
}

function decodeIntList(value: unknown, path: string, min = 0): readonly number[] {
  return decodeArray(expectArray(value, path), path, (item, itemPath) =>
    expectInteger(item, itemPath, { min }),
  );
}

function decodeFrozenSnapshot(value: unknown, path: string): DiscussionFrozenInstructionSnapshot {
  const rec = expectRecord(value, path);
  return {
    id: expectNonEmptyString(requireField(rec, 'id', path), `${path}.id`),
    displayName: expectNonEmptyString(requireField(rec, 'displayName', path), `${path}.displayName`),
    content: expectString(requireField(rec, 'content', path), `${path}.content`),
    sha256: expectNonEmptyString(requireField(rec, 'sha256', path), `${path}.sha256`),
  };
}

function decodeModelHistoryEntry(value: unknown, path: string): DiscussionModelHistoryEntry {
  const rec = expectRecord(value, path);
  return {
    provider: expectEnum(requireField(rec, 'provider', path), `${path}.provider`, SEAT_PROVIDERS),
    modelId: expectNonEmptyString(requireField(rec, 'modelId', path), `${path}.modelId`),
    effect: expectNonEmptyString(requireField(rec, 'effect', path), `${path}.effect`),
    changedAtMs: expectInteger(requireField(rec, 'changedAtMs', path), `${path}.changedAtMs`, {
      min: 0,
    }),
    reason: readNullable(rec, 'reason', path, expectString),
  };
}

function decodeReferenceScope(value: unknown, path: string): DiscussionReferenceScope {
  const rec = expectRecord(value, path);
  return {
    workspaceId: readNullable(rec, 'workspaceId', path, expectString),
    workspaceName: readNullable(rec, 'workspaceName', path, expectString),
    workspacePath: readNullable(rec, 'workspacePath', path, expectString),
    attachedDocuments:
      expectOptionalField(rec, 'attachedDocuments', path, decodeStringList) ?? [],
    alexandriaScopes:
      expectOptionalField(rec, 'alexandriaScopes', path, decodeStringList) ?? [],
    readOnly: expectOptionalField(rec, 'readOnly', path, expectBoolean) ?? true,
  };
}

function decodeParticipantAssistant(value: unknown, path: string): DiscussionParticipantAssistant {
  const rec = expectRecord(value, path);
  const attachedSkills = expectOptionalField(rec, 'attachedSkills', path, decodeStringList);
  return {
    id: expectNonEmptyString(requireField(rec, 'id', path), `${path}.id`),
    label: readNullable(rec, 'label', path, expectString),
    provider: expectEnum(requireField(rec, 'provider', path), `${path}.provider`, SEAT_PROVIDERS),
    modelId: expectNonEmptyString(requireField(rec, 'modelId', path), `${path}.modelId`),
    effect: expectNonEmptyString(requireField(rec, 'effect', path), `${path}.effect`),
    ...(attachedSkills !== undefined ? { attachedSkills } : {}),
  };
}

function decodeParticipantSpec(value: unknown, path: string): DiscussionParticipantSpec {
  const rec = expectRecord(value, path);
  return {
    participantId: expectNonEmptyString(
      requireField(rec, 'participantId', path),
      `${path}.participantId`,
    ),
    displayName: expectNonEmptyString(requireField(rec, 'displayName', path), `${path}.displayName`),
    role: expectEnum(requireField(rec, 'role', path), `${path}.role`, SEAT_ROLES),
    provider: expectEnum(requireField(rec, 'provider', path), `${path}.provider`, SEAT_PROVIDERS),
    modelId: expectNonEmptyString(requireField(rec, 'modelId', path), `${path}.modelId`),
    effect: expectNonEmptyString(requireField(rec, 'effect', path), `${path}.effect`),
    modelHistory:
      expectOptionalField(rec, 'modelHistory', path, (inner, p) =>
        decodeArray(expectArray(inner, p), p, decodeModelHistoryEntry),
      ) ?? [],
    personaId: readNullable(rec, 'personaId', path, expectString),
    personaSnapshot: readNullable(rec, 'personaSnapshot', path, decodeFrozenSnapshot),
    moderatorSystemPromptId: readNullable(rec, 'moderatorSystemPromptId', path, expectString),
    moderatorSystemPromptSnapshot: readNullable(
      rec,
      'moderatorSystemPromptSnapshot',
      path,
      decodeFrozenSnapshot,
    ),
    attachedSkills: expectOptionalField(rec, 'attachedSkills', path, decodeStringList) ?? [],
    referenceScope: readNullable(rec, 'referenceScope', path, decodeReferenceScope),
    assistantCount: expectInteger(requireField(rec, 'assistantCount', path), `${path}.assistantCount`, {
      min: 0,
      max: 3,
    }),
    assistant: readNullable(rec, 'assistant', path, decodeParticipantAssistant),
  };
}

function decodeDiscussionSpec(value: unknown, path: string): DiscussionSpec {
  const rec = expectRecord(value, path);
  return {
    specRevision: expectInteger(requireField(rec, 'specRevision', path), `${path}.specRevision`, {
      min: 0,
    }),
    legacyTriadUpgraded:
      expectOptionalField(rec, 'legacyTriadUpgraded', path, expectBoolean) ?? false,
    protocolId: expectString(requireField(rec, 'protocolId', path), `${path}.protocolId`),
    contextPreset: decodeOptionalDiscussionContextPreset(rec, path),
    moderatorSystemPrompt: readNullable(rec, 'moderatorSystemPrompt', path, decodeFrozenSnapshot),
    participants: decodeArray(
      requireField(rec, 'participants', path),
      `${path}.participants`,
      decodeParticipantSpec,
    ),
    referenceScope: readNullable(rec, 'referenceScope', path, decodeReferenceScope),
    maxConcurrency: expectInteger(
      requireField(rec, 'maxConcurrency', path),
      `${path}.maxConcurrency`,
      { min: 1 },
    ),
    frozenAtMs: expectInteger(requireField(rec, 'frozenAtMs', path), `${path}.frozenAtMs`, {
      min: 0,
    }),
    specSha256: expectString(requireField(rec, 'specSha256', path), `${path}.specSha256`),
  };
}

function decodeInputBaseline(value: unknown, path: string): DiscussionInputBaseline {
  const rec = expectRecord(value, path);
  return {
    baselineId: expectString(requireField(rec, 'baselineId', path), `${path}.baselineId`),
    epochNumber: expectInteger(requireField(rec, 'epochNumber', path), `${path}.epochNumber`, {
      min: 1,
    }),
    phaseId: expectString(requireField(rec, 'phaseId', path), `${path}.phaseId`),
    goalSha256: expectString(requireField(rec, 'goalSha256', path), `${path}.goalSha256`),
    appliedInterventionSeqs:
      expectOptionalField(rec, 'appliedInterventionSeqs', path, (v, p) => decodeIntList(v, p, 0)) ??
      [],
    isolatedCwd: expectBoolean(requireField(rec, 'isolatedCwd', path), `${path}.isolatedCwd`),
    workspacePath: readNullable(rec, 'workspacePath', path, expectString),
    workspaceHeadDigest: readNullable(rec, 'workspaceHeadDigest', path, expectString),
    autoInstructionHashes:
      expectOptionalField(rec, 'autoInstructionHashes', path, decodeStringList) ?? [],
    capturedAtMs: expectInteger(requireField(rec, 'capturedAtMs', path), `${path}.capturedAtMs`, {
      min: 0,
    }),
  };
}

function decodeBudgetState(value: unknown, path: string): DiscussionBudgetState {
  const rec = expectRecord(value, path);
  return {
    debaterCount: expectInteger(requireField(rec, 'debaterCount', path), `${path}.debaterCount`, {
      min: 2,
    }),
    totalCallLimit: expectInteger(
      requireField(rec, 'totalCallLimit', path),
      `${path}.totalCallLimit`,
      { min: 1 },
    ),
    closingReserveCalls: expectInteger(
      requireField(rec, 'closingReserveCalls', path),
      `${path}.closingReserveCalls`,
      { min: 1 },
    ),
    draftReserveCalls: expectInteger(
      requireField(rec, 'draftReserveCalls', path),
      `${path}.draftReserveCalls`,
      { min: 0 },
    ),
    generalPoolLimit: expectInteger(
      requireField(rec, 'generalPoolLimit', path),
      `${path}.generalPoolLimit`,
      { min: 0 },
    ),
    generalCallsUsed: expectInteger(
      requireField(rec, 'generalCallsUsed', path),
      `${path}.generalCallsUsed`,
      { min: 0 },
    ),
    closingCallsUsed: expectInteger(
      requireField(rec, 'closingCallsUsed', path),
      `${path}.closingCallsUsed`,
      { min: 0 },
    ),
    assistantCallsUsed: expectInteger(
      requireField(rec, 'assistantCallsUsed', path),
      `${path}.assistantCallsUsed`,
      { min: 0 },
    ),
    retryCallsUsed: expectInteger(
      requireField(rec, 'retryCallsUsed', path),
      `${path}.retryCallsUsed`,
      { min: 0 },
    ),
    formatRepairCallsUsed: expectInteger(
      requireField(rec, 'formatRepairCallsUsed', path),
      `${path}.formatRepairCallsUsed`,
      { min: 0 },
    ),
    extraReviewCyclesUsed: expectInteger(
      requireField(rec, 'extraReviewCyclesUsed', path),
      `${path}.extraReviewCyclesUsed`,
      { min: 0 },
    ),
    maxExtraReviewCycles: expectInteger(
      requireField(rec, 'maxExtraReviewCycles', path),
      `${path}.maxExtraReviewCycles`,
      { min: 0 },
    ),
    draftPublished: expectBoolean(
      requireField(rec, 'draftPublished', path),
      `${path}.draftPublished`,
    ),
    budgetExhaustedWaiting: expectBoolean(
      requireField(rec, 'budgetExhaustedWaiting', path),
      `${path}.budgetExhaustedWaiting`,
    ),
    requiredExtraCallsMin: readNullable(rec, 'requiredExtraCallsMin', path, (v, p) =>
      expectInteger(v, p, { min: 0 }),
    ),
    requiredExtraCallsMax: readNullable(rec, 'requiredExtraCallsMax', path, (v, p) =>
      expectInteger(v, p, { min: 0 }),
    ),
    waitingPhaseId: readNullable(rec, 'waitingPhaseId', path, expectString),
    topUpDeclinedPhases:
      expectOptionalField(rec, 'topUpDeclinedPhases', path, decodeStringList) ?? [],
  };
}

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

export function decodeDiscussionActiveStepMultipartyFields(
  rec: Record<string, unknown>,
  path: string,
): { readonly participantId?: string | null | undefined; readonly phaseId?: string | null | undefined } {
  const participantId = hasOwnField(rec, 'participantId')
    ? readNullable(rec, 'participantId', path, expectString)
    : undefined;
  const phaseId = hasOwnField(rec, 'phaseId')
    ? readNullable(rec, 'phaseId', path, expectString)
    : undefined;
  return {
    ...(participantId !== undefined ? { participantId } : {}),
    ...(phaseId !== undefined ? { phaseId } : {}),
  };
}

function decodeNonBlankString(value: unknown, path: string): string {
  const str = expectNonEmptyString(value, path);
  if (str.trim().length === 0) {
    throw new WireDecodeError(path, 'expected non-blank string');
  }
  return str;
}

export function decodeDiscussionInterventionReceiptMultipartyFields(
  rec: Record<string, unknown>,
  path: string,
): {
  readonly kind: DiscussionInterventionKind | null;
  readonly lifecycle: DiscussionInterventionLifecycle | null;
  readonly expectedBoundary: string | null;
} {
  const kind = readNullable(rec, 'kind', path, (v, p) => expectEnum(v, p, INTERVENTION_KINDS));
  const lifecycle = readNullable(rec, 'lifecycle', path, (v, p) =>
    expectEnum(v, p, INTERVENTION_LIFECYCLES),
  );
  const expectedBoundary = readNullable(rec, 'expectedBoundary', path, decodeNonBlankString);
  return { kind, lifecycle, expectedBoundary };
}

function decodeOptionalNullable<T>(
  rec: Record<string, unknown>,
  key: string,
  path: string,
  decoder: (inner: unknown, innerPath: string) => T,
): T | null | undefined {
  if (!hasOwnField(rec, key)) {
    return undefined;
  }
  return readNullable(rec, key, path, decoder);
}

function decodeOptionalList<T>(
  rec: Record<string, unknown>,
  key: string,
  path: string,
  itemDecoder: (inner: unknown, innerPath: string) => T,
): readonly T[] | undefined {
  return expectOptionalField(rec, key, path, (v, p) =>
    decodeArray(expectArray(v, p), p, itemDecoder),
  );
}

function decodeSpecAndBudgetFields(
  rec: Record<string, unknown>,
  path: string,
): DiscussionMultipartySessionFields {
  const out: {
    round1Mode?: DiscussionRound1Mode | null;
    specRevision?: number;
    spec?: DiscussionSpec | null;
    currentPhase?: DiscussionPhaseKind | null;
    currentBaseline?: DiscussionInputBaseline | null;
    budget?: DiscussionBudgetState | null;
  } = {};
  const round1Mode = decodeOptionalNullable(rec, 'round1Mode', path, decodeDiscussionRound1Mode);
  if (round1Mode !== undefined) out.round1Mode = round1Mode;
  const specRevision = expectOptionalField(rec, 'specRevision', path, (v, p) =>
    expectInteger(v, p, { min: 0 }),
  );
  if (specRevision !== undefined) out.specRevision = specRevision;
  const spec = decodeOptionalNullable(rec, 'spec', path, decodeDiscussionSpec);
  if (spec !== undefined) out.spec = spec;
  const currentPhase = decodeOptionalNullable(rec, 'currentPhase', path, (v, p) =>
    expectEnum(v, p, PHASE_KINDS),
  );
  if (currentPhase !== undefined) out.currentPhase = currentPhase;
  const currentBaseline = decodeOptionalNullable(rec, 'currentBaseline', path, decodeInputBaseline);
  if (currentBaseline !== undefined) out.currentBaseline = currentBaseline;
  const budget = decodeOptionalNullable(rec, 'budget', path, decodeBudgetState);
  if (budget !== undefined) out.budget = budget;
  return out;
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

function decodeDeliberationFields(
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

function decodeFailureAndAttributionFields(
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

export function decodeDiscussionMultipartySessionFields(
  rec: Record<string, unknown>,
  path: string,
): DiscussionMultipartySessionFields {
  return {
    ...decodeSpecAndBudgetFields(rec, path),
    ...decodeDeliberationFields(rec, path),
    ...decodeFailureAndAttributionFields(rec, path),
  };
}
