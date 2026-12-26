/** Decoders for convergence projections, edge prompt receipts, DAG blueprints and usage receipts. */

import {
  decodeStringList,
  enumOf,
  expectArray,
  expectBoolean,
  expectInteger,
  expectNonEmptyString,
  expectNumber,
  expectOptionalField,
  expectRecord,
  expectString,
  field,
  hasOwnField,
  isForbiddenPrototypeKey,
  listOf,
  optionalNullableField,
  positiveInt,
  requireField,
  WireDecodeError,
} from '../../shared/decode';
import { parseDagRunId, parseSha256Hex, parseWorkspaceId } from '../../shared/ids';
import type {
  CliEngine,
  ComposerSlotRole,
} from './types';
import type {
  CliExecutionUsageReceipt,
  ConsoleDagRunConvergenceResponse,
  ConvergenceLoopSpec,
  ConvergenceRoundRecord,
  DagBlueprintHandoff,
  DagBlueprintRecommendedSlot,
  DagBlueprintSlice,
  DagRunCircuitTrippedKind,
  DagRunReviewerVerdict,
  DagRunTaskLane,
  DagRunVerifierOutcome,
  EdgeDispatchedPromptReceipt,
  StructuredHandoffAcceptanceItem,
  StructuredHandoffPacket,
} from './dagConvergenceTypes';

const REVIEWER_VERDICTS: readonly DagRunReviewerVerdict[] = [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'SKIPPED',
];

const VERIFIER_OUTCOMES: readonly DagRunVerifierOutcome[] = [
  'PENDING',
  'SKIPPED_FAST_FAIL',
  'PASSED',
  'FAILED',
  'UNOBSERVED',
];

const CIRCUIT_TRIPPED_KINDS: readonly DagRunCircuitTrippedKind[] = [
  'NONE',
  'MAX_ROUNDS_EXCEEDED',
  'OSCILLATION_DETECTED',
  'SPIN_DETECTED',
  'BUDGET_EXHAUSTED',
];

export const TASK_LANES: readonly DagRunTaskLane[] = [
  'deep_architecture',
  'visual_ui',
  'quick_fix',
  'security_audit',
  'research_synthesis',
];

const BLUEPRINT_SLOT_ROLES: readonly ComposerSlotRole[] = [
  'COORDINATOR',
  'RESEARCHER',
  'WORKER',
  'REVIEWER',
  'VERIFIER',
  'SYNTHESIZER',
  'LEADER_CANDIDATE',
];

const BLUEPRINT_SLICE_ROLES: readonly DagBlueprintSlice['role'][] = [
  'COORDINATOR',
  'RESEARCHER',
  'WORKER',
  'REVIEWER',
  'VERIFIER',
  'SYNTHESIZER',
  'HELPER',
  'LEADER_CANDIDATE',
];

const BLUEPRINT_PROVIDERS: readonly (CliEngine | 'auto')[] = [
  'codex',
  'agy',
  'claude',
  'auto',
];

function readAliasedField(
  rec: Record<string, unknown>,
  primaryKey: string,
  aliasKey: string,
): { readonly present: boolean; readonly value: unknown; readonly key: string } {
  if (hasOwnField(rec, primaryKey)) {
    return { present: true, value: rec[primaryKey], key: primaryKey };
  }
  if (hasOwnField(rec, aliasKey)) {
    return { present: true, value: rec[aliasKey], key: aliasKey };
  }
  return { present: false, value: undefined, key: primaryKey };
}

function decodeNullableNonNegativeInt(
  rec: Record<string, unknown>,
  primaryKey: string,
  aliasKey: string,
  path: string,
): number | null {
  const found = readAliasedField(rec, primaryKey, aliasKey);
  if (!found.present || found.value === null || found.value === undefined) {
    return null;
  }
  return expectInteger(found.value, `${path}.${found.key}`, { min: 0 });
}

function decodeNullableNonNegativeNumber(
  rec: Record<string, unknown>,
  primaryKey: string,
  aliasKey: string,
  path: string,
): number | null {
  const found = readAliasedField(rec, primaryKey, aliasKey);
  if (!found.present || found.value === null || found.value === undefined) {
    return null;
  }
  const n = expectNumber(found.value, `${path}.${found.key}`);
  if (n < 0) {
    throw new WireDecodeError(`${path}.${found.key}`, 'expected non-negative finite number');
  }
  return n;
}

function decodeNullableTrimmedString(
  rec: Record<string, unknown>,
  primaryKey: string,
  aliasKey: string,
  path: string,
): string | null {
  const found = readAliasedField(rec, primaryKey, aliasKey);
  if (!found.present || found.value === null || found.value === undefined) {
    return null;
  }
  const trimmed = expectString(found.value, `${path}.${found.key}`).trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Decodes an optional CLI execution usage receipt supporting both camelCase Gateway
 * projections and snake_case Runner structs. Returns `null` when explicitly null/empty
 * or `undefined` when omitted.
 */
export function decodeOptionalUsageReceipt(
  rec: Record<string, unknown>,
  path: string,
): CliExecutionUsageReceipt | null | undefined {
  const field = readAliasedField(rec, 'usageReceipt', 'usage_receipt');
  if (!field.present || field.value === undefined) {
    return undefined;
  }
  if (field.value === null) {
    return null;
  }
  const innerPath = `${path}.${field.key}`;
  const inner = expectRecord(field.value, innerPath);
  const toolField = readAliasedField(inner, 'toolCallCount', 'tool_call_count');
  const toolCallCount =
    !toolField.present || toolField.value === undefined || toolField.value === null
      ? 0
      : expectInteger(toolField.value, `${innerPath}.${toolField.key}`, { min: 0 });
  const parsed: CliExecutionUsageReceipt = {
    observedModelId: decodeNullableTrimmedString(
      inner,
      'observedModelId',
      'observed_model_id',
      innerPath,
    ),
    inputTokens: decodeNullableNonNegativeInt(inner, 'inputTokens', 'input_tokens', innerPath),
    cachedInputTokens: decodeNullableNonNegativeInt(
      inner,
      'cachedInputTokens',
      'cached_input_tokens',
      innerPath,
    ),
    outputTokens: decodeNullableNonNegativeInt(inner, 'outputTokens', 'output_tokens', innerPath),
    reasoningTokens: decodeNullableNonNegativeInt(
      inner,
      'reasoningTokens',
      'reasoning_tokens',
      innerPath,
    ),
    toolCallCount,
    totalCostUsd: decodeNullableNonNegativeNumber(
      inner,
      'totalCostUsd',
      'total_cost_usd',
      innerPath,
    ),
  };
  const empty =
    parsed.observedModelId === null &&
    parsed.inputTokens === null &&
    parsed.cachedInputTokens === null &&
    parsed.outputTokens === null &&
    parsed.reasoningTokens === null &&
    parsed.toolCallCount === 0 &&
    parsed.totalCostUsd === null;
  return empty ? null : parsed;
}

export function decodeConvergenceLoopSpec(
  value: unknown,
  path = 'dagRun.convergenceLoop',
): ConvergenceLoopSpec {
  const rec = expectRecord(value, path);
  const requireReviewerGate = expectOptionalField(rec, 'requireReviewerGate', path, expectBoolean) ?? true;
  return {
    maxRounds: expectInteger(requireField(rec, 'maxRounds', path), `${path}.maxRounds`, {
      min: 1,
      max: 12,
    }),
    requireReviewerGate,
  };
}

export function decodeConvergenceRoundRecord(
  value: unknown,
  path: string,
): ConvergenceRoundRecord {
  const rec = expectRecord(value, path);
  const reviewerVerdict = optionalNullableField(rec, 'reviewerVerdict', path, enumOf(REVIEWER_VERDICTS));
  const verifierOutcome = optionalNullableField(rec, 'verifierOutcome', path, enumOf(VERIFIER_OUTCOMES));
  const verifierSkipped = expectOptionalField(rec, 'verifierSkipped', path, expectBoolean) ?? false;
  if (
    reviewerVerdict === 'REJECTED' &&
    (verifierOutcome === 'PASSED' || verifierOutcome === 'FAILED')
  ) {
    throw new WireDecodeError(
      path,
      'Reviewer REJECTED round triggers fast-fail and cannot report Verifier PASSED/FAILED',
    );
  }
  return {
    roundOrdinal: expectInteger(requireField(rec, 'roundOrdinal', path), `${path}.roundOrdinal`, {
      min: 1,
      max: 64,
    }),
    workerAttempt: expectInteger(
      requireField(rec, 'workerAttempt', path),
      `${path}.workerAttempt`,
      { min: 1, max: 64 },
    ),
    reviewerVerdict,
    verifierOutcome,
    circuitTrippedKind: optionalNullableField(rec, 'circuitTrippedKind', path, enumOf(CIRCUIT_TRIPPED_KINDS)),
    candidateTreeBlake3Hex: optionalNullableField(rec, 'candidateTreeBlake3Hex', path, expectString),
    diffDigestHex: optionalNullableField(rec, 'diffDigestHex', path, expectString),
    verifierSkipped,
    rejectionSummary: optionalNullableField(rec, 'rejectionSummary', path, expectString),
  };
}

function decodeStructuredAcceptanceItem(
  value: unknown,
  path: string,
  index: number,
): StructuredHandoffAcceptanceItem {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      throw new WireDecodeError(path, 'expected non-empty acceptance criterion string');
    }
    return { id: `criterion-${String(index + 1)}`, text: trimmed };
  }
  const rec = expectRecord(value, path);
  return {
    id: field(rec, 'id', path, expectNonEmptyString),
    text: field(rec, 'text', path, expectNonEmptyString),
  };
}

function decodeStructuredHandoffPacket(
  value: unknown,
  path: string,
): StructuredHandoffPacket {
  const rec = expectRecord(value, path);
  const rawCriteria = expectOptionalField(rec, 'acceptanceCriteria', path, expectArray) ?? [];
  return {
    writeFiles: expectOptionalField(rec, 'writeFiles', path, decodeStringList) ?? [],
    acceptanceCriteria: rawCriteria.map((item, idx) =>
      decodeStructuredAcceptanceItem(item, `${path}.acceptanceCriteria[${String(idx)}]`, idx),
    ),
    rejectionFeedback: expectOptionalField(rec, 'rejectionFeedback', path, decodeStringList) ?? [],
    contextPackIds:
      expectOptionalField(rec, 'contextPackIds', path, decodeStringList) ??
      [],
  };
}

export function decodeEdgeDispatchedPromptReceipt(
  value: unknown,
  path = 'dagRun.edgePromptReceipt',
): EdgeDispatchedPromptReceipt {
  const rec = expectRecord(value, path);
  const fromNodeId = field(rec, 'fromNodeId', path, expectNonEmptyString).trim();
  const toNodeId = field(rec, 'toNodeId', path, expectNonEmptyString).trim();
  if (fromNodeId.length === 0 || toNodeId.length === 0) {
    throw new WireDecodeError(path, 'fromNodeId and toNodeId must be non-blank');
  }
  return {
    eventSeq: field(rec, 'eventSeq', path, positiveInt),
    fromNodeId,
    toNodeId,
    senderTurnSummary: field(rec, 'senderTurnSummary', path, expectString),
    structuredHandoffPacket: field(rec, 'structuredHandoffPacket', path, decodeStructuredHandoffPacket),
    assembledCliPrompt: field(rec, 'assembledCliPrompt', path, expectNonEmptyString),
    dispatchedPromptSha256: field(rec, 'dispatchedPromptSha256', path, parseSha256Hex),
    roundOrdinal: expectInteger(requireField(rec, 'roundOrdinal', path), `${path}.roundOrdinal`, {
      min: 1,
      max: 64,
    }),
    attemptOrdinal: expectInteger(
      requireField(rec, 'attemptOrdinal', path),
      `${path}.attemptOrdinal`,
      { min: 1, max: 64 },
    ),
  };
}

export function decodeConsoleDagRunConvergenceResponse(value: unknown): ConsoleDagRunConvergenceResponse {
  const path = 'dagRun.convergence';
  const rec = expectRecord(value, path);
  const convergenceLoop = optionalNullableField(rec, 'convergenceLoop', path, decodeConvergenceLoopSpec);
  const rounds = expectOptionalField(rec, 'rounds', path, listOf(decodeConvergenceRoundRecord)) ?? [];
  const promptReceipts = expectOptionalField(rec, 'promptReceipts', path, listOf(decodeEdgeDispatchedPromptReceipt)) ?? [];

  let prevRound = 0;
  for (const round of rounds) {
    if (round.roundOrdinal <= prevRound) {
      throw new WireDecodeError(
        `${path}.rounds`,
        `roundOrdinal must strictly increase (${String(round.roundOrdinal)} after ${String(prevRound)})`,
      );
    }
    prevRound = round.roundOrdinal;
  }

  return {
    workspaceId: field(rec, 'workspaceId', path, parseWorkspaceId),
    dagRunId: field(rec, 'dagRunId', path, parseDagRunId),
    convergenceLoop,
    rounds,
    promptReceipts,
  };
}

function decodeBlueprintSlice(value: unknown, path: string): DagBlueprintSlice {
  const rec = expectRecord(value, path);
  const rawCriteria = expectOptionalField(rec, 'nodeAcceptanceCriteria', path, expectArray) ?? [];
  return {
    sliceId: field(rec, 'sliceId', path, expectNonEmptyString),
    title: field(rec, 'title', path, expectNonEmptyString),
    waveIndex: expectOptionalField(rec, 'waveIndex', path, (v, p) =>
      expectInteger(v, p, { min: 0, max: 32 }),
    ) ?? 0,
    role: field(rec, 'role', path, enumOf(BLUEPRINT_SLICE_ROLES)),
    objective: field(rec, 'objective', path, expectNonEmptyString),
    writeFiles: expectOptionalField(rec, 'writeFiles', path, decodeStringList) ?? [],
    nodeAcceptanceCriteria: rawCriteria.map((item, idx) =>
      decodeStructuredAcceptanceItem(item, `${path}.nodeAcceptanceCriteria[${String(idx)}]`, idx),
    ),
  };
}

function decodeBlueprintRecommendedSlot(
  value: unknown,
  path: string,
): DagBlueprintRecommendedSlot {
  const rec = expectRecord(value, path);
  return {
    role: field(rec, 'role', path, enumOf(BLUEPRINT_SLOT_ROLES)),
    rosterName: optionalNullableField(rec, 'rosterName', path, expectString),
    provider: field(rec, 'provider', path, enumOf(BLUEPRINT_PROVIDERS)),
    modelId: field(rec, 'modelId', path, expectNonEmptyString),
    effect: field(rec, 'effect', path, expectNonEmptyString),
    objective: optionalNullableField(rec, 'objective', path, expectString),
    allowSubagents: expectOptionalField(rec, 'allowSubagents', path, expectBoolean) ?? false,
    writeFiles: optionalNullableField(rec, 'writeFiles', path, decodeStringList),
  };
}

function decodeBlueprintCriteriaMap(
  value: unknown,
  path: string,
): Readonly<Record<string, readonly StructuredHandoffAcceptanceItem[]>> {
  const rec = expectRecord(value, path);
  const out: Record<string, readonly StructuredHandoffAcceptanceItem[]> = {};
  for (const [key, rawList] of Object.entries(rec)) {
    if (isForbiddenPrototypeKey(key)) {
      throw new WireDecodeError(path, `forbidden key "${key}"`);
    }
    const items = expectArray(rawList, `${path}.${key}`);
    out[key] = items.map((item, idx) =>
      decodeStructuredAcceptanceItem(item, `${path}.${key}[${String(idx)}]`, idx),
    );
  }
  return out;
}

export function decodeDagBlueprintHandoff(
  value: unknown,
  path = 'diagnostics.dagBlueprint',
): DagBlueprintHandoff {
  const rec = expectRecord(value, path);
  const criteriaMap = expectOptionalField(rec, 'nodeAcceptanceCriteria', path, decodeBlueprintCriteriaMap) ?? {};
  const taskLane = optionalNullableField(rec, 'taskLane', path, enumOf(TASK_LANES));
  const convergenceLoop =
    expectOptionalField(rec, 'convergenceLoop', path, decodeConvergenceLoopSpec) ?? {
      maxRounds: 3,
      requireReviewerGate: true,
    };
  return {
    slices: field(rec, 'slices', path, listOf(decodeBlueprintSlice)),
    nodeAcceptanceCriteria: criteriaMap,
    recommendedRoster: field(rec, 'recommendedRoster', path, listOf(decodeBlueprintRecommendedSlot)),
    taskLane,
    convergenceLoop,
  };
}
