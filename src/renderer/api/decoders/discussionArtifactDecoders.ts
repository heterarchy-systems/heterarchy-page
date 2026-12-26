import { decodeArray, decodeStringList, enumOf, expectArray, expectBoolean, expectNonEmptyString, expectOptionalField, expectRecord, expectString, field, listOf, nonNegativeInt, nullableField, nullableOf, optionalNullableField, positiveInt } from '../../../shared/decode';
import { decodeDagBlueprintHandoff } from '../dagConvergenceDecoders';
import { decodeDiscussionActiveStepMultipartyFields } from '../discussionMultipartyDecoders';
import { CONSOLE_CHAT_ACTION_KINDS, decodeConsoleChatEvent } from './consoleChatDecoders';
import { DISCUSSION_CITATION_KINDS, DISCUSSION_COMPACTION_SOURCES, DISCUSSION_HANDOFF_MODES, DISCUSSION_ROLES, DISCUSSION_STEP_STATUSES, decodeDiscussionHarnessRole } from './discussionHarnessDecoders';
import type { CommitDiscussionAdrResponse, ConsoleChatLiveEvent, DiscussionActiveStepRecord, DiscussionAdrDraftResponse, DiscussionAdrReceipt, DiscussionCitationCheckItem, DiscussionCompactionItem, DiscussionPlanHandoffResponse, DiscussionSourceSnippetLine, DiscussionSourceSnippetResponse, DiscussionStepRecord, DiscussionTurnRecord, VerifyDiscussionCitationsResponse } from '../types';

export function decodeDiscussionAdrReceipt(value: unknown, path: string): DiscussionAdrReceipt {
  const rec = expectRecord(value, path);
  return {
    noteId: field(rec, 'noteId', path, expectNonEmptyString),
    path: field(rec, 'path', path, expectNonEmptyString),
    contentHash: field(rec, 'contentHash', path, expectNonEmptyString),
    wikilink: field(rec, 'wikilink', path, expectString),
    savedAtMs: field(rec, 'savedAtMs', path, nonNegativeInt),
  };
}

export function decodeDiscussionPlanHandoffResponse(
  value: unknown,
  path = 'diagnostics.discussionPlanHandoff',
): DiscussionPlanHandoffResponse {
  const rec = expectRecord(value, path);
  const planId = optionalNullableField(rec, 'planId', path, expectNonEmptyString);
  const dagBlueprint = expectOptionalField(rec, 'dagBlueprint', path, nullableOf(decodeDagBlueprintHandoff));
  return {
    sessionId: field(rec, 'sessionId', path, expectNonEmptyString),
    ...(planId !== null ? { planId } : {}),
    moderatorModel: field(rec, 'moderatorModel', path, expectNonEmptyString),
    planTitle: field(rec, 'planTitle', path, expectNonEmptyString),
    planPrompt: field(rec, 'planPrompt', path, expectNonEmptyString),
    recommendedMode: field(rec, 'recommendedMode', path, enumOf(DISCUSSION_HANDOFF_MODES)),
    citedPaths: field(rec, 'citedPaths', path, decodeStringList),
    ...(dagBlueprint !== undefined ? { dagBlueprint } : {}),
    generatedAtMs: field(rec, 'generatedAtMs', path, nonNegativeInt),
  };
}

export function decodeDiscussionAdrDraftResponse(value: unknown): DiscussionAdrDraftResponse {
  const path = 'diagnostics.discussionAdrDraft';
  const rec = expectRecord(value, path);
  return {
    sessionId: field(rec, 'sessionId', path, expectNonEmptyString),
    moderatorModel: field(rec, 'moderatorModel', path, expectNonEmptyString),
    title: field(rec, 'title', path, expectNonEmptyString),
    suggestedPath: field(rec, 'suggestedPath', path, expectNonEmptyString),
    tags: field(rec, 'tags', path, decodeStringList),
    markdownBody: field(rec, 'markdownBody', path, expectNonEmptyString),
    approvalToken: field(rec, 'approvalToken', path, expectNonEmptyString),
    generatedAtMs: field(rec, 'generatedAtMs', path, nonNegativeInt),
  };
}

export function decodeCommitDiscussionAdrResponse(value: unknown): CommitDiscussionAdrResponse {
  const path = 'diagnostics.discussionAdrCommit';
  const rec = expectRecord(value, path);
  return {
    sessionId: field(rec, 'sessionId', path, expectNonEmptyString),
    receipt: field(rec, 'receipt', path, decodeDiscussionAdrReceipt),
  };
}

function decodeDiscussionCitationCheckItem(
  value: unknown,
  path: string,
): DiscussionCitationCheckItem {
  const rec = expectRecord(value, path);
  return {
    rawTarget: field(rec, 'rawTarget', path, expectNonEmptyString),
    kind: field(rec, 'kind', path, enumOf(DISCUSSION_CITATION_KINDS)),
    verified: field(rec, 'verified', path, expectBoolean),
    relativePath: nullableField(rec, 'relativePath', path, expectString),
    startLine: nullableField(rec, 'startLine', path, positiveInt),
    endLine: nullableField(rec, 'endLine', path, positiveInt),
    totalLines: nullableField(rec, 'totalLines', path, nonNegativeInt),
    reason: nullableField(rec, 'reason', path, expectString),
  };
}

export function decodeVerifyDiscussionCitationsResponse(value: unknown): VerifyDiscussionCitationsResponse {
  const path = 'diagnostics.discussionVerifyCitations';
  const rec = expectRecord(value, path);
  return {
    items: field(rec, 'items', path, listOf(decodeDiscussionCitationCheckItem)),
  };
}

function decodeDiscussionSourceSnippetLine(
  value: unknown,
  path: string,
): DiscussionSourceSnippetLine {
  const rec = expectRecord(value, path);
  return {
    lineNumber: field(rec, 'lineNumber', path, positiveInt),
    content: field(rec, 'content', path, expectString),
  };
}

export function decodeDiscussionSourceSnippetResponse(value: unknown): DiscussionSourceSnippetResponse {
  const path = 'diagnostics.discussionSourceSnippet';
  const rec = expectRecord(value, path);
  return {
    relativePath: field(rec, 'relativePath', path, expectNonEmptyString),
    startLine: field(rec, 'startLine', path, nonNegativeInt),
    endLine: field(rec, 'endLine', path, nonNegativeInt),
    totalLines: field(rec, 'totalLines', path, nonNegativeInt),
    lines: field(rec, 'lines', path, listOf(decodeDiscussionSourceSnippetLine)),
  };
}

export function decodeDiscussionStepRecord(value: unknown, path: string): DiscussionStepRecord {
  const rec = expectRecord(value, path);
  return {
    stepIndex: field(rec, 'stepIndex', path, nonNegativeInt),
    round: field(rec, 'round', path, positiveInt),
    role: field(rec, 'role', path, decodeDiscussionHarnessRole),
    opening: field(rec, 'opening', path, expectBoolean),
    blindParallel: expectOptionalField(rec, 'blindParallel', path, expectBoolean) ?? false,
    convergenceGate: field(rec, 'convergenceGate', path, expectBoolean),
    isSteering: field(rec, 'isSteering', path, expectBoolean),
    shortLabel: field(rec, 'shortLabel', path, expectNonEmptyString),
    title: field(rec, 'title', path, expectNonEmptyString),
    instruction: field(rec, 'instruction', path, expectNonEmptyString),
    status: field(rec, 'status', path, enumOf(DISCUSSION_STEP_STATUSES)),
  };
}

export function decodeDiscussionActiveStepRecord(
  value: unknown,
  path: string,
): DiscussionActiveStepRecord {
  const rec = expectRecord(value, path);
  return {
    stepIndex: field(rec, 'stepIndex', path, nonNegativeInt),
    role: field(rec, 'role', path, decodeDiscussionHarnessRole),
    model: field(rec, 'model', path, expectNonEmptyString),
    label: field(rec, 'label', path, expectNonEmptyString),
    title: field(rec, 'title', path, expectNonEmptyString),
    round: field(rec, 'round', path, positiveInt),
    ...decodeDiscussionActiveStepMultipartyFields(rec, path),
  };
}

export function decodeDiscussionLiveEvent(value: unknown, path: string): ConsoleChatLiveEvent {
  const rec = expectRecord(value, path);
  return {
    sequence: field(rec, 'sequence', path, positiveInt),
    eventType: field(rec, 'eventType', path, expectString),
    itemType: nullableField(rec, 'itemType', path, expectString),
    status: nullableField(rec, 'status', path, expectString),
    actionKind: field(rec, 'actionKind', path, enumOf(CONSOLE_CHAT_ACTION_KINDS)),
    actionLabel: field(rec, 'actionLabel', path, expectString),
    detail: nullableField(rec, 'detail', path, expectString),
    reasoningSummary: nullableField(rec, 'reasoningSummary', path, expectString),
    textPreview: nullableField(rec, 'textPreview', path, expectString),
  };
}

export function decodeDiscussionTurnRecord(value: unknown, path: string): DiscussionTurnRecord {
  const rec = expectRecord(value, path);
  return {
    turnSeq: field(rec, 'turnSeq', path, positiveInt),
    role: field(rec, 'role', path, enumOf(DISCUSSION_ROLES)),
    model: field(rec, 'model', path, expectNonEmptyString),
    text: field(rec, 'text', path, expectString),
    reasoningSummary: nullableField(rec, 'reasoningSummary', path, expectString),
    jobId: field(rec, 'jobId', path, expectNonEmptyString),
    roundIndex: field(rec, 'roundIndex', path, positiveInt),
    stepLabel: nullableField(rec, 'stepLabel', path, expectString),
    isSteering: field(rec, 'isSteering', path, expectBoolean),
    latencyMs: optionalNullableField(rec, 'latencyMs', path, nonNegativeInt),
    events:
      expectOptionalField(rec, 'events', path, (inner, innerPath) =>
        decodeArray(expectArray(inner, innerPath), innerPath, decodeConsoleChatEvent),
      ) ?? [],
    createdAtMs: field(rec, 'createdAtMs', path, nonNegativeInt),
  };
}

export function decodeDiscussionCompactionItem(value: unknown, path: string): DiscussionCompactionItem {
  const rec = expectRecord(value, path);
  return {
    compactionId: field(rec, 'compactionId', path, expectNonEmptyString),
    roundIndex: field(rec, 'roundIndex', path, positiveInt),
    upToTurnSeq: field(rec, 'upToTurnSeq', path, positiveInt),
    source: field(rec, 'source', path, enumOf(DISCUSSION_COMPACTION_SOURCES)),
    headline: field(rec, 'headline', path, expectString),
    summaryMarkdown: field(rec, 'summaryMarkdown', path, expectString),
    promptChars: field(rec, 'promptChars', path, nonNegativeInt),
    promptBytes: field(rec, 'promptBytes', path, nonNegativeInt),
    budgetChars: field(rec, 'budgetChars', path, positiveInt),
    budgetBytes: field(rec, 'budgetBytes', path, positiveInt),
    anchoredTurnSeqs: field(rec, 'anchoredTurnSeqs', path, listOf(positiveInt)),
    omittedTurnSeqs: field(rec, 'omittedTurnSeqs', path, listOf(positiveInt)),
    createdAtMs: field(rec, 'createdAtMs', path, nonNegativeInt),
  };
}
