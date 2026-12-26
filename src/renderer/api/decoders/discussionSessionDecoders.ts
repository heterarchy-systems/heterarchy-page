import { decodeArray, decodeStringList, enumOf, expectArray, expectBoolean, expectInteger, expectNonEmptyString, expectOptionalField, expectRecord, expectString, field, listOf, nonNegativeInt, nullableField, nullableOf, optionalNullableField, positiveInt, requireField } from '../../../shared/decode';
import { decodeDagBlueprintHandoff } from '../dagConvergenceDecoders';
import { decodeDiscussionInterventionReceiptMultipartyFields, decodeDiscussionMultipartySessionFields, decodeOptionalDiscussionContextPreset } from '../discussionMultipartyDecoders';
import { decodeDiscussionActiveStepRecord, decodeDiscussionAdrReceipt, decodeDiscussionCompactionItem, decodeDiscussionLiveEvent, decodeDiscussionStepRecord, decodeDiscussionTurnRecord } from './discussionArtifactDecoders';
import { DISCUSSION_HANDOFF_MODES, DISCUSSION_SESSION_STATUSES, decodeDiscussionAppliedPersonas, decodeDiscussionHarnessRole, decodeDiscussionModelsSpec } from './discussionHarnessDecoders';
import { DAG_RUN_ROLE_KINDS } from './enumVocab';
import type { DiscussionConsensusOutcome, DiscussionDeleteResponse, DiscussionEpochCompletion, DiscussionEpochTerminationReason, DiscussionInterventionDisposition, DiscussionInterventionReceipt, DiscussionListResponse, DiscussionOpener, DiscussionOrigin, DiscussionPendingExtension, DiscussionPlanHistoryItem, DiscussionPlanLaunchRecord, DiscussionSessionResponse, DiscussionSessionSummary } from '../types';

const DISCUSSION_EPOCH_TERMINATION_REASONS = [
  'converged',
  'max_rounds_reached',
  'user_stopped',
  'failed',
] as const satisfies readonly DiscussionEpochTerminationReason[];

const DISCUSSION_CONSENSUS_OUTCOMES = [
  'explicit_consensus',
  'remaining_disagreement',
  'insufficient_evidence',
] as const satisfies readonly DiscussionConsensusOutcome[];

const DISCUSSION_INTERVENTION_DISPOSITIONS = [
  'current_epoch',
  'next_epoch',
] as const satisfies readonly DiscussionInterventionDisposition[];

const DISCUSSION_OPENER_KINDS = ['member', 'operator'] as const satisfies readonly DiscussionOpener['kind'][];

function decodeDiscussionEpochCompletion(
  value: unknown,
  path: string,
): DiscussionEpochCompletion {
  const rec = expectRecord(value, path);
  return {
    epochNumber: field(rec, 'epochNumber', path, positiveInt),
    conclusionTurnSeq: field(rec, 'conclusionTurnSeq', path, nonNegativeInt),
    endedAtMs: field(rec, 'endedAtMs', path, nonNegativeInt),
    terminationReason: field(rec, 'terminationReason', path, enumOf(DISCUSSION_EPOCH_TERMINATION_REASONS)),
    consensusOutcome: field(rec, 'consensusOutcome', path, enumOf(DISCUSSION_CONSENSUS_OUTCOMES)),
    hasConcreteDisagreement: field(rec, 'hasConcreteDisagreement', path, expectBoolean),
    summaryHeadline: field(rec, 'summaryHeadline', path, expectString),
  };
}

function decodeDiscussionPendingExtension(
  value: unknown,
  path: string,
): DiscussionPendingExtension {
  const rec = expectRecord(value, path);
  return {
    epochNumber: field(rec, 'epochNumber', path, positiveInt),
    suggestedExtraRounds: field(rec, 'suggestedExtraRounds', path, positiveInt),
    reason: field(rec, 'reason', path, expectString),
    triggerKind: field(rec, 'triggerKind', path, expectString),
    requestedAtMs: field(rec, 'requestedAtMs', path, nonNegativeInt),
  };
}

function decodeDiscussionInterventionReceipt(
  value: unknown,
  path: string,
): DiscussionInterventionReceipt {
  const rec = expectRecord(value, path);
  return {
    requestId: field(rec, 'requestId', path, expectNonEmptyString),
    assignedEpoch: field(rec, 'assignedEpoch', path, positiveInt),
    disposition: field(rec, 'disposition', path, enumOf(DISCUSSION_INTERVENTION_DISPOSITIONS)),
    committedAtMs: field(rec, 'committedAtMs', path, nonNegativeInt),
    summaryHeadline: field(rec, 'summaryHeadline', path, expectString),
    ...decodeDiscussionInterventionReceiptMultipartyFields(rec, path),
  };
}

function decodeDiscussionPlanLaunchRecord(
  value: unknown,
  path: string,
): DiscussionPlanLaunchRecord {
  const rec = expectRecord(value, path);
  return {
    runId: field(rec, 'runId', path, expectNonEmptyString),
    executionMode: field(rec, 'executionMode', path, expectNonEmptyString),
    title: field(rec, 'title', path, expectString),
    launchedAtMs: field(rec, 'launchedAtMs', path, nonNegativeInt),
  };
}

function decodeDiscussionPlanHistoryItem(
  value: unknown,
  path: string,
): DiscussionPlanHistoryItem {
  const rec = expectRecord(value, path);
  const dagBlueprint = expectOptionalField(rec, 'dagBlueprint', path, nullableOf(decodeDagBlueprintHandoff));
  return {
    planId: field(rec, 'planId', path, expectNonEmptyString),
    planTitle: field(rec, 'planTitle', path, expectString),
    planPrompt: field(rec, 'planPrompt', path, expectString),
    recommendedMode: field(rec, 'recommendedMode', path, enumOf(DISCUSSION_HANDOFF_MODES)),
    moderatorModel: field(rec, 'moderatorModel', path, expectString),
    citedPaths: expectOptionalField(rec, 'citedPaths', path, decodeStringList) ?? [],
    ...(dagBlueprint !== undefined ? { dagBlueprint } : {}),
    generatedAtMs: field(rec, 'generatedAtMs', path, nonNegativeInt),
    launches:
      expectOptionalField(rec, 'launches', path, (inner, innerPath) =>
        decodeArray(expectArray(inner, innerPath), innerPath, decodeDiscussionPlanLaunchRecord),
      ) ?? [],
  };
}

function decodeDiscussionOpener(value: unknown, path: string): DiscussionOpener {
  const rec = expectRecord(value, path);
  const kind = field(rec, 'kind', path, enumOf(DISCUSSION_OPENER_KINDS));
  if (kind === 'operator') return { kind };
  return {
    kind,
    rosterName: field(rec, 'rosterName', path, expectNonEmptyString),
    roleKind: field(rec, 'roleKind', path, enumOf(DAG_RUN_ROLE_KINDS)),
  };
}

function decodeDiscussionOrigin(value: unknown, path: string): DiscussionOrigin {
  const rec = expectRecord(value, path);
  return {
    purpose: field(rec, 'purpose', path, expectNonEmptyString),
    openedBy: field(rec, 'openedBy', path, decodeDiscussionOpener),
  };
}

export function decodeDiscussionSessionResponse(
  value: unknown,
  path = 'diagnostics.discussionSession',
): DiscussionSessionResponse {
  const rec = expectRecord(value, path);
  const activeStep = nullableField(rec, 'activeStep', path, decodeDiscussionActiveStepRecord);
  const activeSteps =
    expectOptionalField(rec, 'activeSteps', path, (inner, innerPath) =>
      decodeArray(expectArray(inner, innerPath), innerPath, decodeDiscussionActiveStepRecord),
    ) ?? (activeStep !== null ? [activeStep] : []);
  const personas =
    expectOptionalField(rec, 'personas', path, decodeDiscussionAppliedPersonas) ?? {
      a: null,
      moderator: null,
      b: null,
    };
  const compactions =
    optionalNullableField(rec, 'compactions', path, (inner, innerPath) =>
      decodeArray(expectArray(inner, innerPath), innerPath, decodeDiscussionCompactionItem),
    ) ?? [];
  const epochCompletions =
    optionalNullableField(rec, 'epochCompletions', path, (inner, innerPath) =>
      decodeArray(expectArray(inner, innerPath), innerPath, decodeDiscussionEpochCompletion),
    ) ?? [];
  const latestCompletion = optionalNullableField(rec, 'latestCompletion', path, decodeDiscussionEpochCompletion);
  const pendingExtension = optionalNullableField(rec, 'pendingExtension', path, decodeDiscussionPendingExtension);
  const lastInterventionReceipt = optionalNullableField(rec, 'lastInterventionReceipt', path, decodeDiscussionInterventionReceipt);
  const planHistory =
    optionalNullableField(rec, 'planHistory', path, (inner, innerPath) =>
      decodeArray(expectArray(inner, innerPath), innerPath, decodeDiscussionPlanHistoryItem),
    ) ?? [];
  return {
    sessionId: field(rec, 'sessionId', path, expectNonEmptyString),
    requestId: field(rec, 'requestId', path, expectNonEmptyString),
    title: field(rec, 'title', path, expectNonEmptyString),
    goal: field(rec, 'goal', path, expectNonEmptyString),
    presetId: field(rec, 'presetId', path, expectNonEmptyString),
    harnessVersion: field(rec, 'harnessVersion', path, expectNonEmptyString),
    status: field(rec, 'status', path, enumOf(DISCUSSION_SESSION_STATUSES)),
    workspaceId: nullableField(rec, 'workspaceId', path, expectString),
    workspaceName: nullableField(rec, 'workspaceName', path, expectString),
    workspacePath: nullableField(rec, 'workspacePath', path, expectString),
    models: field(rec, 'models', path, decodeDiscussionModelsSpec),
    personas,
    attachedSkills: expectOptionalField(rec, 'attachedSkills', path, decodeStringList) ?? [],
    ...(() => {
      const decodedImagePaths = expectOptionalField(rec, 'imagePaths', path, decodeStringList);
      return decodedImagePaths !== undefined ? { imagePaths: decodedImagePaths } : {};
    })(),
    enableWebSearch: field(rec, 'enableWebSearch', path, expectBoolean),
    enableUiMockups: expectOptionalField(rec, 'enableUiMockups', path, expectBoolean) ?? false,
    contextPreset: decodeOptionalDiscussionContextPreset(rec, path),
    roundCounter: field(rec, 'roundCounter', path, positiveInt),
    maxRounds: expectInteger(requireField(rec, 'maxRounds', path), `${path}.maxRounds`, {
      min: 2,
    }),
    steps: field(rec, 'steps', path, listOf(decodeDiscussionStepRecord)),
    activeStep,
    activeSteps,
    turns: field(rec, 'turns', path, listOf(decodeDiscussionTurnRecord)),
    liveEvents:
      expectOptionalField(rec, 'liveEvents', path, (inner, innerPath) =>
        decodeArray(expectArray(inner, innerPath), innerPath, decodeDiscussionLiveEvent),
      ) ?? [],
    unavailableMessage: nullableField(rec, 'unavailableMessage', path, expectString),
    stoppedByUser: field(rec, 'stoppedByUser', path, expectBoolean),
    pendingInterventionsCount: field(rec, 'pendingInterventionsCount', path, nonNegativeInt),
    favorite: field(rec, 'favorite', path, expectBoolean),
    revision: field(rec, 'revision', path, positiveInt),
    parentSessionId: optionalNullableField(rec, 'parentSessionId', path, expectNonEmptyString),
    forkedFromTurnSeq: optionalNullableField(rec, 'forkedFromTurnSeq', path, positiveInt),
    branchLabel: optionalNullableField(rec, 'branchLabel', path, expectString),
    origin: optionalNullableField(rec, 'origin', path, decodeDiscussionOrigin),
    quotaExhaustedRole: optionalNullableField(rec, 'quotaExhaustedRole', path, decodeDiscussionHarnessRole),
    adrReceipt: optionalNullableField(rec, 'adrReceipt', path, decodeDiscussionAdrReceipt),
    compactions,
    epochCompletions,
    latestCompletion,
    pendingExtension,
    lastInterventionReceipt,
    planHistory,
    ...decodeDiscussionMultipartySessionFields(rec, path),
    startedAtMs: field(rec, 'startedAtMs', path, nonNegativeInt),
    stepStartedAtMs: optionalNullableField(rec, 'stepStartedAtMs', path, nonNegativeInt),
    createdAtMs: field(rec, 'createdAtMs', path, nonNegativeInt),
    updatedAtMs: field(rec, 'updatedAtMs', path, nonNegativeInt),
  };
}

function decodeDiscussionSessionSummary(value: unknown, path: string): DiscussionSessionSummary {
  const rec = expectRecord(value, path);
  const latestCompletion = optionalNullableField(rec, 'latestCompletion', path, decodeDiscussionEpochCompletion);
  const pendingExtension = optionalNullableField(rec, 'pendingExtension', path, decodeDiscussionPendingExtension);
  const planCount = expectOptionalField(rec, 'planCount', path, nonNegativeInt);
  return {
    sessionId: field(rec, 'sessionId', path, expectNonEmptyString),
    title: field(rec, 'title', path, expectNonEmptyString),
    goal: field(rec, 'goal', path, expectNonEmptyString),
    presetId: field(rec, 'presetId', path, expectNonEmptyString),
    status: field(rec, 'status', path, enumOf(DISCUSSION_SESSION_STATUSES)),
    workspaceId: nullableField(rec, 'workspaceId', path, expectString),
    workspaceName: nullableField(rec, 'workspaceName', path, expectString),
    workspacePath: nullableField(rec, 'workspacePath', path, expectString),
    models: field(rec, 'models', path, decodeDiscussionModelsSpec),
    attachedSkills: expectOptionalField(rec, 'attachedSkills', path, decodeStringList) ?? [],
    contextPreset: decodeOptionalDiscussionContextPreset(rec, path),
    roundCounter: field(rec, 'roundCounter', path, positiveInt),
    maxRounds: expectInteger(requireField(rec, 'maxRounds', path), `${path}.maxRounds`, {
      min: 2,
    }),
    turnCount: field(rec, 'turnCount', path, nonNegativeInt),
    unavailableMessage: nullableField(rec, 'unavailableMessage', path, expectString),
    stoppedByUser: field(rec, 'stoppedByUser', path, expectBoolean),
    favorite: field(rec, 'favorite', path, expectBoolean),
    revision: field(rec, 'revision', path, positiveInt),
    parentSessionId: optionalNullableField(rec, 'parentSessionId', path, expectNonEmptyString),
    forkedFromTurnSeq: optionalNullableField(rec, 'forkedFromTurnSeq', path, positiveInt),
    branchLabel: optionalNullableField(rec, 'branchLabel', path, expectString),
    origin: optionalNullableField(rec, 'origin', path, decodeDiscussionOrigin),
    latestCompletion,
    pendingExtension,
    ...(planCount !== undefined ? { planCount } : {}),
    startedAtMs: field(rec, 'startedAtMs', path, nonNegativeInt),
    stepStartedAtMs: optionalNullableField(rec, 'stepStartedAtMs', path, nonNegativeInt),
    createdAtMs: field(rec, 'createdAtMs', path, nonNegativeInt),
    updatedAtMs: field(rec, 'updatedAtMs', path, nonNegativeInt),
  };
}

export function decodeDiscussionListResponse(
  value: unknown,
  path = 'diagnostics.discussionList',
): DiscussionListResponse {
  const rec = expectRecord(value, path);
  return {
    sessions: field(rec, 'sessions', path, listOf(decodeDiscussionSessionSummary)),
  };
}

export function decodeDiscussionDeleteResponse(value: unknown): DiscussionDeleteResponse {
  const path = 'diagnostics.discussionDelete';
  const rec = expectRecord(value, path);
  return {
    sessionId: field(rec, 'sessionId', path, expectNonEmptyString),
    deleted: field(rec, 'deleted', path, expectBoolean),
  };
}
