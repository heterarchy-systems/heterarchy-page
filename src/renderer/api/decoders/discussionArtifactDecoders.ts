// Domain decoders (discussionArtifactDecoders) — split from src/renderer/api/decoders.ts.

import { decodeArray, expectArray, expectBoolean, expectEnum, expectInteger, expectNonEmptyString, expectNullable, expectOptionalField, expectRecord, expectString, requireField } from '../../../shared/decode';
import { decodeDagBlueprintHandoff } from '../dagConvergenceDecoders';
import { decodeDiscussionActiveStepMultipartyFields } from '../discussionMultipartyDecoders';
import { CONSOLE_CHAT_ACTION_KINDS, decodeConsoleChatEvent, optionalNullableField, requireNullableField } from './consoleChatDecoders';
import { DISCUSSION_CITATION_KINDS, DISCUSSION_COMPACTION_SOURCES, DISCUSSION_HANDOFF_MODES, DISCUSSION_ROLES, DISCUSSION_STEP_STATUSES, decodeDiscussionHarnessRole } from './discussionHarnessDecoders';
import type { CommitDiscussionAdrResponse, ConsoleChatLiveEvent, DiscussionActiveStepRecord, DiscussionAdrDraftResponse, DiscussionAdrReceipt, DiscussionCitationCheckItem, DiscussionCompactionItem, DiscussionPlanHandoffResponse, DiscussionSourceSnippetLine, DiscussionSourceSnippetResponse, DiscussionStepRecord, DiscussionTurnRecord, VerifyDiscussionCitationsResponse } from '../types';

export function decodeDiscussionAdrReceipt(value: unknown, path: string): DiscussionAdrReceipt {
  const rec = expectRecord(value, path);
  return {
    noteId: expectNonEmptyString(requireField(rec, 'noteId', path), `${path}.noteId`),
    path: expectNonEmptyString(requireField(rec, 'path', path), `${path}.path`),
    contentHash: expectNonEmptyString(
      requireField(rec, 'contentHash', path),
      `${path}.contentHash`,
    ),
    wikilink: expectString(requireField(rec, 'wikilink', path), `${path}.wikilink`),
    savedAtMs: expectInteger(requireField(rec, 'savedAtMs', path), `${path}.savedAtMs`, { min: 0 }),
  };
}

export function decodeDiscussionPlanHandoffResponse(
  value: unknown,
  path = 'diagnostics.discussionPlanHandoff',
): DiscussionPlanHandoffResponse {
  const rec = expectRecord(value, path);
  const planId = optionalNullableField(rec, 'planId', path, expectNonEmptyString);
  const dagBlueprint = expectOptionalField(rec, 'dagBlueprint', path, (v, p) =>
    expectNullable(v, p, decodeDagBlueprintHandoff),
  );
  return {
    sessionId: expectNonEmptyString(requireField(rec, 'sessionId', path), `${path}.sessionId`),
    ...(planId !== null ? { planId } : {}),
    moderatorModel: expectNonEmptyString(
      requireField(rec, 'moderatorModel', path),
      `${path}.moderatorModel`,
    ),
    planTitle: expectNonEmptyString(requireField(rec, 'planTitle', path), `${path}.planTitle`),
    planPrompt: expectNonEmptyString(requireField(rec, 'planPrompt', path), `${path}.planPrompt`),
    recommendedMode: expectEnum(
      requireField(rec, 'recommendedMode', path),
      `${path}.recommendedMode`,
      DISCUSSION_HANDOFF_MODES,
    ),
    citedPaths: decodeArray(requireField(rec, 'citedPaths', path), `${path}.citedPaths`, expectString),
    ...(dagBlueprint !== undefined ? { dagBlueprint } : {}),
    generatedAtMs: expectInteger(
      requireField(rec, 'generatedAtMs', path),
      `${path}.generatedAtMs`,
      { min: 0 },
    ),
  };
}

export function decodeDiscussionAdrDraftResponse(
  value: unknown,
  path = 'diagnostics.discussionAdrDraft',
): DiscussionAdrDraftResponse {
  const rec = expectRecord(value, path);
  return {
    sessionId: expectNonEmptyString(requireField(rec, 'sessionId', path), `${path}.sessionId`),
    moderatorModel: expectNonEmptyString(
      requireField(rec, 'moderatorModel', path),
      `${path}.moderatorModel`,
    ),
    title: expectNonEmptyString(requireField(rec, 'title', path), `${path}.title`),
    suggestedPath: expectNonEmptyString(
      requireField(rec, 'suggestedPath', path),
      `${path}.suggestedPath`,
    ),
    tags: decodeArray(requireField(rec, 'tags', path), `${path}.tags`, expectString),
    markdownBody: expectNonEmptyString(
      requireField(rec, 'markdownBody', path),
      `${path}.markdownBody`,
    ),
    approvalToken: expectNonEmptyString(
      requireField(rec, 'approvalToken', path),
      `${path}.approvalToken`,
    ),
    generatedAtMs: expectInteger(
      requireField(rec, 'generatedAtMs', path),
      `${path}.generatedAtMs`,
      { min: 0 },
    ),
  };
}

export function decodeCommitDiscussionAdrResponse(
  value: unknown,
  path = 'diagnostics.discussionAdrCommit',
): CommitDiscussionAdrResponse {
  const rec = expectRecord(value, path);
  return {
    sessionId: expectNonEmptyString(requireField(rec, 'sessionId', path), `${path}.sessionId`),
    receipt: decodeDiscussionAdrReceipt(requireField(rec, 'receipt', path), `${path}.receipt`),
  };
}

function decodeDiscussionCitationCheckItem(
  value: unknown,
  path: string,
): DiscussionCitationCheckItem {
  const rec = expectRecord(value, path);
  return {
    rawTarget: expectNonEmptyString(requireField(rec, 'rawTarget', path), `${path}.rawTarget`),
    kind: expectEnum(requireField(rec, 'kind', path), `${path}.kind`, DISCUSSION_CITATION_KINDS),
    verified: expectBoolean(requireField(rec, 'verified', path), `${path}.verified`),
    relativePath: requireNullableField(rec, 'relativePath', path, expectString),
    startLine: requireNullableField(rec, 'startLine', path, (inner, innerPath) =>
      expectInteger(inner, innerPath, { min: 1 }),
    ),
    endLine: requireNullableField(rec, 'endLine', path, (inner, innerPath) =>
      expectInteger(inner, innerPath, { min: 1 }),
    ),
    totalLines: requireNullableField(rec, 'totalLines', path, (inner, innerPath) =>
      expectInteger(inner, innerPath, { min: 0 }),
    ),
    reason: requireNullableField(rec, 'reason', path, expectString),
  };
}

export function decodeVerifyDiscussionCitationsResponse(
  value: unknown,
  path = 'diagnostics.discussionVerifyCitations',
): VerifyDiscussionCitationsResponse {
  const rec = expectRecord(value, path);
  return {
    items: decodeArray(
      requireField(rec, 'items', path),
      `${path}.items`,
      decodeDiscussionCitationCheckItem,
    ),
  };
}

function decodeDiscussionSourceSnippetLine(
  value: unknown,
  path: string,
): DiscussionSourceSnippetLine {
  const rec = expectRecord(value, path);
  return {
    lineNumber: expectInteger(requireField(rec, 'lineNumber', path), `${path}.lineNumber`, {
      min: 1,
    }),
    content: expectString(requireField(rec, 'content', path), `${path}.content`),
  };
}

export function decodeDiscussionSourceSnippetResponse(
  value: unknown,
  path = 'diagnostics.discussionSourceSnippet',
): DiscussionSourceSnippetResponse {
  const rec = expectRecord(value, path);
  return {
    relativePath: expectNonEmptyString(
      requireField(rec, 'relativePath', path),
      `${path}.relativePath`,
    ),
    startLine: expectInteger(requireField(rec, 'startLine', path), `${path}.startLine`, { min: 0 }),
    endLine: expectInteger(requireField(rec, 'endLine', path), `${path}.endLine`, { min: 0 }),
    totalLines: expectInteger(requireField(rec, 'totalLines', path), `${path}.totalLines`, {
      min: 0,
    }),
    lines: decodeArray(
      requireField(rec, 'lines', path),
      `${path}.lines`,
      decodeDiscussionSourceSnippetLine,
    ),
  };
}

export function decodeDiscussionStepRecord(value: unknown, path: string): DiscussionStepRecord {
  const rec = expectRecord(value, path);
  return {
    stepIndex: expectInteger(requireField(rec, 'stepIndex', path), `${path}.stepIndex`, { min: 0 }),
    round: expectInteger(requireField(rec, 'round', path), `${path}.round`, { min: 1 }),
    role: decodeDiscussionHarnessRole(requireField(rec, 'role', path), `${path}.role`),
    opening: expectBoolean(requireField(rec, 'opening', path), `${path}.opening`),
    blindParallel: expectOptionalField(rec, 'blindParallel', path, expectBoolean) ?? false,
    convergenceGate: expectBoolean(
      requireField(rec, 'convergenceGate', path),
      `${path}.convergenceGate`,
    ),
    isSteering: expectBoolean(requireField(rec, 'isSteering', path), `${path}.isSteering`),
    shortLabel: expectNonEmptyString(requireField(rec, 'shortLabel', path), `${path}.shortLabel`),
    title: expectNonEmptyString(requireField(rec, 'title', path), `${path}.title`),
    instruction: expectNonEmptyString(
      requireField(rec, 'instruction', path),
      `${path}.instruction`,
    ),
    status: expectEnum(requireField(rec, 'status', path), `${path}.status`, DISCUSSION_STEP_STATUSES),
  };
}

export function decodeDiscussionActiveStepRecord(
  value: unknown,
  path: string,
): DiscussionActiveStepRecord {
  const rec = expectRecord(value, path);
  return {
    stepIndex: expectInteger(requireField(rec, 'stepIndex', path), `${path}.stepIndex`, { min: 0 }),
    role: decodeDiscussionHarnessRole(requireField(rec, 'role', path), `${path}.role`),
    model: expectNonEmptyString(requireField(rec, 'model', path), `${path}.model`),
    label: expectNonEmptyString(requireField(rec, 'label', path), `${path}.label`),
    title: expectNonEmptyString(requireField(rec, 'title', path), `${path}.title`),
    round: expectInteger(requireField(rec, 'round', path), `${path}.round`, { min: 1 }),
    ...decodeDiscussionActiveStepMultipartyFields(rec, path),
  };
}

export function decodeDiscussionLiveEvent(value: unknown, path: string): ConsoleChatLiveEvent {
  const rec = expectRecord(value, path);
  return {
    sequence: expectInteger(requireField(rec, 'sequence', path), `${path}.sequence`, { min: 1 }),
    eventType: expectString(requireField(rec, 'eventType', path), `${path}.eventType`),
    itemType: requireNullableField(rec, 'itemType', path, expectString),
    status: requireNullableField(rec, 'status', path, expectString),
    actionKind: expectEnum(
      requireField(rec, 'actionKind', path),
      `${path}.actionKind`,
      CONSOLE_CHAT_ACTION_KINDS,
    ),
    actionLabel: expectString(requireField(rec, 'actionLabel', path), `${path}.actionLabel`),
    detail: requireNullableField(rec, 'detail', path, expectString),
    reasoningSummary: requireNullableField(rec, 'reasoningSummary', path, expectString),
    textPreview: requireNullableField(rec, 'textPreview', path, expectString),
  };
}

export function decodeDiscussionTurnRecord(value: unknown, path: string): DiscussionTurnRecord {
  const rec = expectRecord(value, path);
  return {
    turnSeq: expectInteger(requireField(rec, 'turnSeq', path), `${path}.turnSeq`, { min: 1 }),
    role: expectEnum(requireField(rec, 'role', path), `${path}.role`, DISCUSSION_ROLES),
    model: expectNonEmptyString(requireField(rec, 'model', path), `${path}.model`),
    text: expectString(requireField(rec, 'text', path), `${path}.text`),
    reasoningSummary: requireNullableField(rec, 'reasoningSummary', path, expectString),
    jobId: expectNonEmptyString(requireField(rec, 'jobId', path), `${path}.jobId`),
    roundIndex: expectInteger(requireField(rec, 'roundIndex', path), `${path}.roundIndex`, {
      min: 1,
    }),
    stepLabel: requireNullableField(rec, 'stepLabel', path, expectString),
    isSteering: expectBoolean(requireField(rec, 'isSteering', path), `${path}.isSteering`),
    latencyMs: optionalNullableField(rec, 'latencyMs', path, (inner, innerPath) =>
      expectInteger(inner, innerPath, { min: 0 }),
    ),
    events:
      expectOptionalField(rec, 'events', path, (inner, innerPath) =>
        decodeArray(expectArray(inner, innerPath), innerPath, decodeConsoleChatEvent),
      ) ?? [],
    createdAtMs: expectInteger(requireField(rec, 'createdAtMs', path), `${path}.createdAtMs`, {
      min: 0,
    }),
  };
}

export function decodeDiscussionCompactionItem(value: unknown, path: string): DiscussionCompactionItem {
  const rec = expectRecord(value, path);
  return {
    compactionId: expectNonEmptyString(
      requireField(rec, 'compactionId', path),
      `${path}.compactionId`,
    ),
    roundIndex: expectInteger(requireField(rec, 'roundIndex', path), `${path}.roundIndex`, {
      min: 1,
    }),
    upToTurnSeq: expectInteger(requireField(rec, 'upToTurnSeq', path), `${path}.upToTurnSeq`, {
      min: 1,
    }),
    source: expectEnum(
      requireField(rec, 'source', path),
      `${path}.source`,
      DISCUSSION_COMPACTION_SOURCES,
    ),
    headline: expectString(requireField(rec, 'headline', path), `${path}.headline`),
    summaryMarkdown: expectString(
      requireField(rec, 'summaryMarkdown', path),
      `${path}.summaryMarkdown`,
    ),
    promptChars: expectInteger(requireField(rec, 'promptChars', path), `${path}.promptChars`, {
      min: 0,
    }),
    promptBytes: expectInteger(requireField(rec, 'promptBytes', path), `${path}.promptBytes`, {
      min: 0,
    }),
    budgetChars: expectInteger(requireField(rec, 'budgetChars', path), `${path}.budgetChars`, {
      min: 1,
    }),
    budgetBytes: expectInteger(requireField(rec, 'budgetBytes', path), `${path}.budgetBytes`, {
      min: 1,
    }),
    anchoredTurnSeqs: decodeArray(
      requireField(rec, 'anchoredTurnSeqs', path),
      `${path}.anchoredTurnSeqs`,
      (inner, innerPath) => expectInteger(inner, innerPath, { min: 1 }),
    ),
    omittedTurnSeqs: decodeArray(
      requireField(rec, 'omittedTurnSeqs', path),
      `${path}.omittedTurnSeqs`,
      (inner, innerPath) => expectInteger(inner, innerPath, { min: 1 }),
    ),
    createdAtMs: expectInteger(requireField(rec, 'createdAtMs', path), `${path}.createdAtMs`, {
      min: 0,
    }),
  };
}
