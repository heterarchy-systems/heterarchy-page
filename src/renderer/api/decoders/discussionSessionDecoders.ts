// Domain decoders (discussionSessionDecoders) — split from src/renderer/api/decoders.ts.

import { decodeArray, expectArray, expectBoolean, expectEnum, expectInteger, expectNonEmptyString, expectNullable, expectOptionalField, expectRecord, expectString, requireField } from '../../../shared/decode';
import { decodeDagBlueprintHandoff } from '../dagConvergenceDecoders';
import { decodeDiscussionInterventionReceiptMultipartyFields, decodeDiscussionMultipartySessionFields, decodeOptionalDiscussionContextPreset } from '../discussionMultipartyDecoders';
import { decodeStringList, optionalNullableField, requireNullableField } from './consoleChatDecoders';
import { decodeDiscussionActiveStepRecord, decodeDiscussionAdrReceipt, decodeDiscussionCompactionItem, decodeDiscussionLiveEvent, decodeDiscussionStepRecord, decodeDiscussionTurnRecord } from './discussionArtifactDecoders';
import { DISCUSSION_HANDOFF_MODES, DISCUSSION_SESSION_STATUSES, decodeDiscussionAppliedPersonas, decodeDiscussionHarnessRole, decodeDiscussionModelsSpec } from './discussionHarnessDecoders';
import type { DiscussionConsensusOutcome, DiscussionDeleteResponse, DiscussionEpochCompletion, DiscussionEpochTerminationReason, DiscussionInterventionDisposition, DiscussionInterventionReceipt, DiscussionListResponse, DiscussionPendingExtension, DiscussionPlanHistoryItem, DiscussionPlanLaunchRecord, DiscussionSessionResponse, DiscussionSessionSummary } from '../types';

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

function decodeDiscussionEpochCompletion(
  value: unknown,
  path: string,
): DiscussionEpochCompletion {
  const rec = expectRecord(value, path);
  return {
    epochNumber: expectInteger(requireField(rec, 'epochNumber', path), `${path}.epochNumber`, {
      min: 1,
    }),
    conclusionTurnSeq: expectInteger(
      requireField(rec, 'conclusionTurnSeq', path),
      `${path}.conclusionTurnSeq`,
      { min: 0 },
    ),
    endedAtMs: expectInteger(requireField(rec, 'endedAtMs', path), `${path}.endedAtMs`, { min: 0 }),
    terminationReason: expectEnum(
      requireField(rec, 'terminationReason', path),
      `${path}.terminationReason`,
      DISCUSSION_EPOCH_TERMINATION_REASONS,
    ),
    consensusOutcome: expectEnum(
      requireField(rec, 'consensusOutcome', path),
      `${path}.consensusOutcome`,
      DISCUSSION_CONSENSUS_OUTCOMES,
    ),
    hasConcreteDisagreement: expectBoolean(
      requireField(rec, 'hasConcreteDisagreement', path),
      `${path}.hasConcreteDisagreement`,
    ),
    summaryHeadline: expectString(
      requireField(rec, 'summaryHeadline', path),
      `${path}.summaryHeadline`,
    ),
  };
}

function decodeDiscussionPendingExtension(
  value: unknown,
  path: string,
): DiscussionPendingExtension {
  const rec = expectRecord(value, path);
  return {
    epochNumber: expectInteger(requireField(rec, 'epochNumber', path), `${path}.epochNumber`, {
      min: 1,
    }),
    suggestedExtraRounds: expectInteger(
      requireField(rec, 'suggestedExtraRounds', path),
      `${path}.suggestedExtraRounds`,
      { min: 1 },
    ),
    reason: expectString(requireField(rec, 'reason', path), `${path}.reason`),
    triggerKind: expectString(requireField(rec, 'triggerKind', path), `${path}.triggerKind`),
    requestedAtMs: expectInteger(
      requireField(rec, 'requestedAtMs', path),
      `${path}.requestedAtMs`,
      { min: 0 },
    ),
  };
}

function decodeDiscussionInterventionReceipt(
  value: unknown,
  path: string,
): DiscussionInterventionReceipt {
  const rec = expectRecord(value, path);
  return {
    requestId: expectNonEmptyString(requireField(rec, 'requestId', path), `${path}.requestId`),
    assignedEpoch: expectInteger(
      requireField(rec, 'assignedEpoch', path),
      `${path}.assignedEpoch`,
      { min: 1 },
    ),
    disposition: expectEnum(
      requireField(rec, 'disposition', path),
      `${path}.disposition`,
      DISCUSSION_INTERVENTION_DISPOSITIONS,
    ),
    committedAtMs: expectInteger(
      requireField(rec, 'committedAtMs', path),
      `${path}.committedAtMs`,
      { min: 0 },
    ),
    summaryHeadline: expectString(
      requireField(rec, 'summaryHeadline', path),
      `${path}.summaryHeadline`,
    ),
    ...decodeDiscussionInterventionReceiptMultipartyFields(rec, path),
  };
}

function decodeDiscussionPlanLaunchRecord(
  value: unknown,
  path: string,
): DiscussionPlanLaunchRecord {
  const rec = expectRecord(value, path);
  return {
    runId: expectNonEmptyString(requireField(rec, 'runId', path), `${path}.runId`),
    executionMode: expectNonEmptyString(
      requireField(rec, 'executionMode', path),
      `${path}.executionMode`,
    ),
    title: expectString(requireField(rec, 'title', path), `${path}.title`),
    launchedAtMs: expectInteger(
      requireField(rec, 'launchedAtMs', path),
      `${path}.launchedAtMs`,
      { min: 0 },
    ),
  };
}

function decodeDiscussionPlanHistoryItem(
  value: unknown,
  path: string,
): DiscussionPlanHistoryItem {
  const rec = expectRecord(value, path);
  const dagBlueprint = expectOptionalField(rec, 'dagBlueprint', path, (v, p) =>
    expectNullable(v, p, decodeDagBlueprintHandoff),
  );
  return {
    planId: expectNonEmptyString(requireField(rec, 'planId', path), `${path}.planId`),
    planTitle: expectString(requireField(rec, 'planTitle', path), `${path}.planTitle`),
    planPrompt: expectString(requireField(rec, 'planPrompt', path), `${path}.planPrompt`),
    recommendedMode: expectEnum(
      requireField(rec, 'recommendedMode', path),
      `${path}.recommendedMode`,
      DISCUSSION_HANDOFF_MODES,
    ),
    moderatorModel: expectString(
      requireField(rec, 'moderatorModel', path),
      `${path}.moderatorModel`,
    ),
    citedPaths:
      expectOptionalField(rec, 'citedPaths', path, decodeStringList) ?? [],
    ...(dagBlueprint !== undefined ? { dagBlueprint } : {}),
    generatedAtMs: expectInteger(
      requireField(rec, 'generatedAtMs', path),
      `${path}.generatedAtMs`,
      { min: 0 },
    ),
    launches:
      expectOptionalField(rec, 'launches', path, (inner, innerPath) =>
        decodeArray(expectArray(inner, innerPath), innerPath, decodeDiscussionPlanLaunchRecord),
      ) ?? [],
  };
}

export function decodeDiscussionSessionResponse(
  value: unknown,
  path = 'diagnostics.discussionSession',
): DiscussionSessionResponse {
  const rec = expectRecord(value, path);
  const activeStep = requireNullableField(rec, 'activeStep', path, decodeDiscussionActiveStepRecord);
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
  const latestCompletion = optionalNullableField(
    rec,
    'latestCompletion',
    path,
    decodeDiscussionEpochCompletion,
  );
  const pendingExtension = optionalNullableField(
    rec,
    'pendingExtension',
    path,
    decodeDiscussionPendingExtension,
  );
  const lastInterventionReceipt = optionalNullableField(
    rec,
    'lastInterventionReceipt',
    path,
    decodeDiscussionInterventionReceipt,
  );
  const planHistory =
    optionalNullableField(rec, 'planHistory', path, (inner, innerPath) =>
      decodeArray(expectArray(inner, innerPath), innerPath, decodeDiscussionPlanHistoryItem),
    ) ?? [];
  return {
    sessionId: expectNonEmptyString(requireField(rec, 'sessionId', path), `${path}.sessionId`),
    requestId: expectNonEmptyString(requireField(rec, 'requestId', path), `${path}.requestId`),
    title: expectNonEmptyString(requireField(rec, 'title', path), `${path}.title`),
    goal: expectNonEmptyString(requireField(rec, 'goal', path), `${path}.goal`),
    presetId: expectNonEmptyString(requireField(rec, 'presetId', path), `${path}.presetId`),
    harnessVersion: expectNonEmptyString(
      requireField(rec, 'harnessVersion', path),
      `${path}.harnessVersion`,
    ),
    status: expectEnum(
      requireField(rec, 'status', path),
      `${path}.status`,
      DISCUSSION_SESSION_STATUSES,
    ),
    workspaceId: requireNullableField(rec, 'workspaceId', path, expectString),
    workspaceName: requireNullableField(rec, 'workspaceName', path, expectString),
    workspacePath: requireNullableField(rec, 'workspacePath', path, expectString),
    models: decodeDiscussionModelsSpec(requireField(rec, 'models', path), `${path}.models`),
    personas,
    attachedSkills:
      expectOptionalField(rec, 'attachedSkills', path, decodeStringList) ?? [],
    ...(() => {
      const decodedImagePaths = expectOptionalField(rec, 'imagePaths', path, decodeStringList);
      return decodedImagePaths !== undefined ? { imagePaths: decodedImagePaths } : {};
    })(),
    enableWebSearch: expectBoolean(
      requireField(rec, 'enableWebSearch', path),
      `${path}.enableWebSearch`,
    ),
    enableUiMockups:
      expectOptionalField(rec, 'enableUiMockups', path, expectBoolean) ?? false,
    contextPreset: decodeOptionalDiscussionContextPreset(rec, path),
    roundCounter: expectInteger(requireField(rec, 'roundCounter', path), `${path}.roundCounter`, {
      min: 1,
    }),
    maxRounds: expectInteger(requireField(rec, 'maxRounds', path), `${path}.maxRounds`, {
      min: 2,
    }),
    steps: decodeArray(requireField(rec, 'steps', path), `${path}.steps`, decodeDiscussionStepRecord),
    activeStep,
    activeSteps,
    turns: decodeArray(requireField(rec, 'turns', path), `${path}.turns`, decodeDiscussionTurnRecord),
    liveEvents:
      expectOptionalField(rec, 'liveEvents', path, (inner, innerPath) =>
        decodeArray(expectArray(inner, innerPath), innerPath, decodeDiscussionLiveEvent),
      ) ?? [],
    unavailableMessage: requireNullableField(rec, 'unavailableMessage', path, expectString),
    stoppedByUser: expectBoolean(
      requireField(rec, 'stoppedByUser', path),
      `${path}.stoppedByUser`,
    ),
    pendingInterventionsCount: expectInteger(
      requireField(rec, 'pendingInterventionsCount', path),
      `${path}.pendingInterventionsCount`,
      { min: 0 },
    ),
    favorite: expectBoolean(requireField(rec, 'favorite', path), `${path}.favorite`),
    revision: expectInteger(requireField(rec, 'revision', path), `${path}.revision`, { min: 1 }),
    parentSessionId: optionalNullableField(rec, 'parentSessionId', path, expectNonEmptyString),
    forkedFromTurnSeq: optionalNullableField(rec, 'forkedFromTurnSeq', path, (inner, innerPath) =>
      expectInteger(inner, innerPath, { min: 1 }),
    ),
    branchLabel: optionalNullableField(rec, 'branchLabel', path, expectString),
    quotaExhaustedRole: optionalNullableField(
      rec,
      'quotaExhaustedRole',
      path,
      decodeDiscussionHarnessRole,
    ),
    adrReceipt: optionalNullableField(rec, 'adrReceipt', path, decodeDiscussionAdrReceipt),
    compactions,
    epochCompletions,
    latestCompletion,
    pendingExtension,
    lastInterventionReceipt,
    planHistory,
    ...decodeDiscussionMultipartySessionFields(rec, path),
    startedAtMs: expectInteger(requireField(rec, 'startedAtMs', path), `${path}.startedAtMs`, {
      min: 0,
    }),
    stepStartedAtMs: optionalNullableField(rec, 'stepStartedAtMs', path, (inner, innerPath) =>
      expectInteger(inner, innerPath, { min: 0 }),
    ),
    createdAtMs: expectInteger(requireField(rec, 'createdAtMs', path), `${path}.createdAtMs`, {
      min: 0,
    }),
    updatedAtMs: expectInteger(requireField(rec, 'updatedAtMs', path), `${path}.updatedAtMs`, {
      min: 0,
    }),
  };
}

function decodeDiscussionSessionSummary(value: unknown, path: string): DiscussionSessionSummary {
  const rec = expectRecord(value, path);
  const latestCompletion = optionalNullableField(
    rec,
    'latestCompletion',
    path,
    decodeDiscussionEpochCompletion,
  );
  const pendingExtension = optionalNullableField(
    rec,
    'pendingExtension',
    path,
    decodeDiscussionPendingExtension,
  );
  const planCount = expectOptionalField(rec, 'planCount', path, (inner, innerPath) =>
    expectInteger(inner, innerPath, { min: 0 }),
  );
  return {
    sessionId: expectNonEmptyString(requireField(rec, 'sessionId', path), `${path}.sessionId`),
    title: expectNonEmptyString(requireField(rec, 'title', path), `${path}.title`),
    goal: expectNonEmptyString(requireField(rec, 'goal', path), `${path}.goal`),
    presetId: expectNonEmptyString(requireField(rec, 'presetId', path), `${path}.presetId`),
    status: expectEnum(
      requireField(rec, 'status', path),
      `${path}.status`,
      DISCUSSION_SESSION_STATUSES,
    ),
    workspaceId: requireNullableField(rec, 'workspaceId', path, expectString),
    workspaceName: requireNullableField(rec, 'workspaceName', path, expectString),
    workspacePath: requireNullableField(rec, 'workspacePath', path, expectString),
    models: decodeDiscussionModelsSpec(requireField(rec, 'models', path), `${path}.models`),
    attachedSkills:
      expectOptionalField(rec, 'attachedSkills', path, decodeStringList) ?? [],
    contextPreset: decodeOptionalDiscussionContextPreset(rec, path),
    roundCounter: expectInteger(requireField(rec, 'roundCounter', path), `${path}.roundCounter`, {
      min: 1,
    }),
    maxRounds: expectInteger(requireField(rec, 'maxRounds', path), `${path}.maxRounds`, {
      min: 2,
    }),
    turnCount: expectInteger(requireField(rec, 'turnCount', path), `${path}.turnCount`, { min: 0 }),
    unavailableMessage: requireNullableField(rec, 'unavailableMessage', path, expectString),
    stoppedByUser: expectBoolean(
      requireField(rec, 'stoppedByUser', path),
      `${path}.stoppedByUser`,
    ),
    favorite: expectBoolean(requireField(rec, 'favorite', path), `${path}.favorite`),
    revision: expectInteger(requireField(rec, 'revision', path), `${path}.revision`, { min: 1 }),
    parentSessionId: optionalNullableField(rec, 'parentSessionId', path, expectNonEmptyString),
    forkedFromTurnSeq: optionalNullableField(rec, 'forkedFromTurnSeq', path, (inner, innerPath) =>
      expectInteger(inner, innerPath, { min: 1 }),
    ),
    branchLabel: optionalNullableField(rec, 'branchLabel', path, expectString),
    latestCompletion,
    pendingExtension,
    ...(planCount !== undefined ? { planCount } : {}),
    startedAtMs: expectInteger(requireField(rec, 'startedAtMs', path), `${path}.startedAtMs`, {
      min: 0,
    }),
    stepStartedAtMs: optionalNullableField(rec, 'stepStartedAtMs', path, (inner, innerPath) =>
      expectInteger(inner, innerPath, { min: 0 }),
    ),
    createdAtMs: expectInteger(requireField(rec, 'createdAtMs', path), `${path}.createdAtMs`, {
      min: 0,
    }),
    updatedAtMs: expectInteger(requireField(rec, 'updatedAtMs', path), `${path}.updatedAtMs`, {
      min: 0,
    }),
  };
}

export function decodeDiscussionListResponse(
  value: unknown,
  path = 'diagnostics.discussionList',
): DiscussionListResponse {
  const rec = expectRecord(value, path);
  return {
    sessions: decodeArray(
      requireField(rec, 'sessions', path),
      `${path}.sessions`,
      decodeDiscussionSessionSummary,
    ),
  };
}

export function decodeDiscussionDeleteResponse(
  value: unknown,
  path = 'diagnostics.discussionDelete',
): DiscussionDeleteResponse {
  const rec = expectRecord(value, path);
  return {
    sessionId: expectNonEmptyString(requireField(rec, 'sessionId', path), `${path}.sessionId`),
    deleted: expectBoolean(requireField(rec, 'deleted', path), `${path}.deleted`),
  };
}
