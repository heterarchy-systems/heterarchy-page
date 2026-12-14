/**
 * Fail-closed runtime `unknown` decoders for G4 bounded convergence projections,
 * `#seq` edge dispatched prompt receipts, G1 DAG blueprints, and R4 usage receipts.
 */

import {
  decodeArray,
  expectArray,
  expectBoolean,
  expectEnum,
  expectInteger,
  expectNonEmptyString,
  expectNullable,
  expectNumber,
  expectOptionalField,
  expectRecord,
  expectString,
  hasOwnField,
  isForbiddenPrototypeKey,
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
  const requireReviewerGate =
    expectOptionalField(rec, 'requireReviewerGate', path, expectBoolean) ?? true;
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
  const reviewerVerdict =
    expectOptionalField(rec, 'reviewerVerdict', path, (v, p) =>
      expectNullable(v, p, (sv, sp) => expectEnum(sv, sp, REVIEWER_VERDICTS)),
    ) ?? null;
  const verifierOutcome =
    expectOptionalField(rec, 'verifierOutcome', path, (v, p) =>
      expectNullable(v, p, (sv, sp) => expectEnum(sv, sp, VERIFIER_OUTCOMES)),
    ) ?? null;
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
    circuitTrippedKind:
      expectOptionalField(rec, 'circuitTrippedKind', path, (v, p) =>
        expectNullable(v, p, (sv, sp) => expectEnum(sv, sp, CIRCUIT_TRIPPED_KINDS)),
      ) ?? null,
    candidateTreeBlake3Hex:
      expectOptionalField(rec, 'candidateTreeBlake3Hex', path, (v, p) =>
        expectNullable(v, p, expectString),
      ) ?? null,
    diffDigestHex:
      expectOptionalField(rec, 'diffDigestHex', path, (v, p) =>
        expectNullable(v, p, expectString),
      ) ?? null,
    verifierSkipped,
    rejectionSummary:
      expectOptionalField(rec, 'rejectionSummary', path, (v, p) =>
        expectNullable(v, p, expectString),
      ) ?? null,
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
    id: expectNonEmptyString(requireField(rec, 'id', path), `${path}.id`),
    text: expectNonEmptyString(requireField(rec, 'text', path), `${path}.text`),
  };
}

function decodeStructuredHandoffPacket(
  value: unknown,
  path: string,
): StructuredHandoffPacket {
  const rec = expectRecord(value, path);
  const rawCriteria = expectOptionalField(rec, 'acceptanceCriteria', path, expectArray) ?? [];
  return {
    writeFiles:
      expectOptionalField(rec, 'writeFiles', path, (v, p) => decodeArray(v, p, expectString)) ?? [],
    acceptanceCriteria: rawCriteria.map((item, idx) =>
      decodeStructuredAcceptanceItem(item, `${path}.acceptanceCriteria[${String(idx)}]`, idx),
    ),
    rejectionFeedback:
      expectOptionalField(rec, 'rejectionFeedback', path, (v, p) =>
        decodeArray(v, p, expectString),
      ) ?? [],
    contextPackIds:
      expectOptionalField(rec, 'contextPackIds', path, (v, p) => decodeArray(v, p, expectString)) ??
      [],
  };
}

export function decodeEdgeDispatchedPromptReceipt(
  value: unknown,
  path = 'dagRun.edgePromptReceipt',
): EdgeDispatchedPromptReceipt {
  const rec = expectRecord(value, path);
  const fromNodeId = expectNonEmptyString(requireField(rec, 'fromNodeId', path), `${path}.fromNodeId`).trim();
  const toNodeId = expectNonEmptyString(requireField(rec, 'toNodeId', path), `${path}.toNodeId`).trim();
  if (fromNodeId.length === 0 || toNodeId.length === 0) {
    throw new WireDecodeError(path, 'fromNodeId and toNodeId must be non-blank');
  }
  return {
    eventSeq: expectInteger(requireField(rec, 'eventSeq', path), `${path}.eventSeq`, { min: 1 }),
    fromNodeId,
    toNodeId,
    senderTurnSummary: expectString(
      requireField(rec, 'senderTurnSummary', path),
      `${path}.senderTurnSummary`,
    ),
    structuredHandoffPacket: decodeStructuredHandoffPacket(
      requireField(rec, 'structuredHandoffPacket', path),
      `${path}.structuredHandoffPacket`,
    ),
    assembledCliPrompt: expectNonEmptyString(
      requireField(rec, 'assembledCliPrompt', path),
      `${path}.assembledCliPrompt`,
    ),
    dispatchedPromptSha256: parseSha256Hex(
      requireField(rec, 'dispatchedPromptSha256', path),
      `${path}.dispatchedPromptSha256`,
    ),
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

export function decodeConsoleDagRunConvergenceResponse(
  value: unknown,
  path = 'dagRun.convergence',
): ConsoleDagRunConvergenceResponse {
  const rec = expectRecord(value, path);
  const convergenceLoop =
    expectOptionalField(rec, 'convergenceLoop', path, (v, p) =>
      expectNullable(v, p, decodeConvergenceLoopSpec),
    ) ?? null;
  const rounds =
    expectOptionalField(rec, 'rounds', path, (v, p) =>
      decodeArray(v, p, decodeConvergenceRoundRecord),
    ) ?? [];
  const promptReceipts =
    expectOptionalField(rec, 'promptReceipts', path, (v, p) =>
      decodeArray(v, p, decodeEdgeDispatchedPromptReceipt),
    ) ?? [];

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
    workspaceId: parseWorkspaceId(requireField(rec, 'workspaceId', path), `${path}.workspaceId`),
    dagRunId: parseDagRunId(requireField(rec, 'dagRunId', path), `${path}.dagRunId`),
    convergenceLoop,
    rounds,
    promptReceipts,
  };
}

function decodeBlueprintSlice(value: unknown, path: string): DagBlueprintSlice {
  const rec = expectRecord(value, path);
  const rawCriteria = expectOptionalField(rec, 'nodeAcceptanceCriteria', path, expectArray) ?? [];
  return {
    sliceId: expectNonEmptyString(requireField(rec, 'sliceId', path), `${path}.sliceId`),
    title: expectNonEmptyString(requireField(rec, 'title', path), `${path}.title`),
    waveIndex: expectOptionalField(rec, 'waveIndex', path, (v, p) =>
      expectInteger(v, p, { min: 0, max: 32 }),
    ) ?? 0,
    role: expectEnum(requireField(rec, 'role', path), `${path}.role`, BLUEPRINT_SLICE_ROLES),
    objective: expectNonEmptyString(requireField(rec, 'objective', path), `${path}.objective`),
    writeFiles:
      expectOptionalField(rec, 'writeFiles', path, (v, p) => decodeArray(v, p, expectString)) ?? [],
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
    role: expectEnum(requireField(rec, 'role', path), `${path}.role`, BLUEPRINT_SLOT_ROLES),
    rosterName:
      expectOptionalField(rec, 'rosterName', path, (v, p) => expectNullable(v, p, expectString)) ??
      null,
    provider: expectEnum(
      requireField(rec, 'provider', path),
      `${path}.provider`,
      BLUEPRINT_PROVIDERS,
    ),
    modelId: expectNonEmptyString(requireField(rec, 'modelId', path), `${path}.modelId`),
    effect: expectNonEmptyString(requireField(rec, 'effect', path), `${path}.effect`),
    objective:
      expectOptionalField(rec, 'objective', path, (v, p) => expectNullable(v, p, expectString)) ??
      null,
    allowSubagents: expectOptionalField(rec, 'allowSubagents', path, expectBoolean) ?? false,
    writeFiles:
      expectOptionalField(rec, 'writeFiles', path, (v, p) =>
        expectNullable(v, p, (arr, ap) => decodeArray(arr, ap, expectString)),
      ) ?? null,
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
  const criteriaMap =
    expectOptionalField(rec, 'nodeAcceptanceCriteria', path, decodeBlueprintCriteriaMap) ?? {};
  const taskLane =
    expectOptionalField(rec, 'taskLane', path, (v, p) =>
      expectNullable(v, p, (sv, sp) => expectEnum(sv, sp, TASK_LANES)),
    ) ?? null;
  const convergenceLoop =
    expectOptionalField(rec, 'convergenceLoop', path, decodeConvergenceLoopSpec) ?? {
      maxRounds: 3,
      requireReviewerGate: true,
    };
  return {
    slices: decodeArray(requireField(rec, 'slices', path), `${path}.slices`, decodeBlueprintSlice),
    nodeAcceptanceCriteria: criteriaMap,
    recommendedRoster: decodeArray(
      requireField(rec, 'recommendedRoster', path),
      `${path}.recommendedRoster`,
      decodeBlueprintRecommendedSlot,
    ),
    taskLane,
    convergenceLoop,
  };
}
