import {
  decodeArray,
  decodeStringList,
  enumOf,
  expectArray,
  expectBoolean,
  expectInteger,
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
  requireField,
} from '../../shared/decode';
import type {
  DiscussionContextPreset,
  DiscussionRound1Mode,
  DiscussionSeatProvider,
} from './discussionAssistantTypes';
import { decodeDiscussionRound1Mode } from './discussionCatalogDecoders';
import type {
  DiscussionBudgetState,
  DiscussionContextBudgetPresetSpec,
  DiscussionFrozenInstructionSnapshot,
  DiscussionHarnessContextBudgets,
  DiscussionInputBaseline,
  DiscussionModelHistoryEntry,
  DiscussionMultipartySessionFields,
  DiscussionParticipantAssistant,
  DiscussionParticipantSpec,
  DiscussionPhaseKind,
  DiscussionReferenceScope,
  DiscussionSeatRole,
  DiscussionSpec,
} from './discussionMultipartyTypes';

export const SEAT_PROVIDERS: readonly DiscussionSeatProvider[] = ['codex', 'agy', 'claude'];
const DISCUSSION_CONTEXT_PRESETS = [
  'standard',
  'deep',
] as const satisfies readonly DiscussionContextPreset[];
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

export function decodeIntList(value: unknown, path: string, min = 0): readonly number[] {
  return decodeArray(expectArray(value, path), path, (item, itemPath) =>
    expectInteger(item, itemPath, { min }),
  );
}

export function decodeOptionalDiscussionContextPreset(
  rec: Record<string, unknown>,
  path: string,
): DiscussionContextPreset {
  return (
    expectOptionalField(rec, 'contextPreset', path, enumOf(DISCUSSION_CONTEXT_PRESETS)) ?? 'standard'
  );
}

function decodeDiscussionContextBudgetPresetSpec(
  value: unknown,
  path: string,
): DiscussionContextBudgetPresetSpec {
  const rec = expectRecord(value, path);
  return {
    promptTokens: field(rec, 'promptTokens', path, positiveInt),
    promptBytes: field(rec, 'promptBytes', path, positiveInt),
    perSeatSkillTokens: field(rec, 'perSeatSkillTokens', path, positiveInt),
    sessionUniqueSkillTokens: field(rec, 'sessionUniqueSkillTokens', path, positiveInt),
  };
}

function decodeDiscussionHarnessContextBudgets(
  value: unknown,
  path: string,
): DiscussionHarnessContextBudgets {
  const rec = expectRecord(value, path);
  return {
    standard: field(rec, 'standard', path, decodeDiscussionContextBudgetPresetSpec),
    deep: field(rec, 'deep', path, decodeDiscussionContextBudgetPresetSpec),
    perSkillCapTokens: field(rec, 'perSkillCapTokens', path, positiveInt),
    maxAttachedSkills: field(rec, 'maxAttachedSkills', path, positiveInt),
  };
}

export function decodeOptionalDiscussionHarnessContextBudgets(
  rec: Record<string, unknown>,
  path: string,
): DiscussionHarnessContextBudgets | null | undefined {
  return expectOptionalField(rec, 'contextBudgets', path, nullableOf(decodeDiscussionHarnessContextBudgets));
}

function decodeFrozenSnapshot(value: unknown, path: string): DiscussionFrozenInstructionSnapshot {
  const rec = expectRecord(value, path);
  return {
    id: field(rec, 'id', path, expectNonEmptyString),
    displayName: field(rec, 'displayName', path, expectNonEmptyString),
    content: field(rec, 'content', path, expectString),
    sha256: field(rec, 'sha256', path, expectNonEmptyString),
  };
}

function decodeModelHistoryEntry(value: unknown, path: string): DiscussionModelHistoryEntry {
  const rec = expectRecord(value, path);
  return {
    provider: field(rec, 'provider', path, enumOf(SEAT_PROVIDERS)),
    modelId: field(rec, 'modelId', path, expectNonEmptyString),
    effect: field(rec, 'effect', path, expectNonEmptyString),
    changedAtMs: field(rec, 'changedAtMs', path, nonNegativeInt),
    reason: optionalNullableField(rec, 'reason', path, expectString),
  };
}

function decodeReferenceScope(value: unknown, path: string): DiscussionReferenceScope {
  const rec = expectRecord(value, path);
  return {
    workspaceId: optionalNullableField(rec, 'workspaceId', path, expectString),
    workspaceName: optionalNullableField(rec, 'workspaceName', path, expectString),
    workspacePath: optionalNullableField(rec, 'workspacePath', path, expectString),
    attachedDocuments: expectOptionalField(rec, 'attachedDocuments', path, decodeStringList) ?? [],
    alexandriaScopes: expectOptionalField(rec, 'alexandriaScopes', path, decodeStringList) ?? [],
    readOnly: expectOptionalField(rec, 'readOnly', path, expectBoolean) ?? true,
  };
}

function decodeParticipantAssistant(value: unknown, path: string): DiscussionParticipantAssistant {
  const rec = expectRecord(value, path);
  const attachedSkills = expectOptionalField(rec, 'attachedSkills', path, decodeStringList);
  return {
    id: field(rec, 'id', path, expectNonEmptyString),
    label: optionalNullableField(rec, 'label', path, expectString),
    provider: field(rec, 'provider', path, enumOf(SEAT_PROVIDERS)),
    modelId: field(rec, 'modelId', path, expectNonEmptyString),
    effect: field(rec, 'effect', path, expectNonEmptyString),
    ...(attachedSkills !== undefined ? { attachedSkills } : {}),
  };
}

function decodeParticipantSpec(value: unknown, path: string): DiscussionParticipantSpec {
  const rec = expectRecord(value, path);
  return {
    participantId: field(rec, 'participantId', path, expectNonEmptyString),
    displayName: field(rec, 'displayName', path, expectNonEmptyString),
    role: field(rec, 'role', path, enumOf(SEAT_ROLES)),
    provider: field(rec, 'provider', path, enumOf(SEAT_PROVIDERS)),
    modelId: field(rec, 'modelId', path, expectNonEmptyString),
    effect: field(rec, 'effect', path, expectNonEmptyString),
    modelHistory:
      expectOptionalField(rec, 'modelHistory', path, (inner, p) =>
        decodeArray(expectArray(inner, p), p, decodeModelHistoryEntry),
      ) ?? [],
    personaId: optionalNullableField(rec, 'personaId', path, expectString),
    personaSnapshot: optionalNullableField(rec, 'personaSnapshot', path, decodeFrozenSnapshot),
    moderatorSystemPromptId: optionalNullableField(rec, 'moderatorSystemPromptId', path, expectString),
    moderatorSystemPromptSnapshot: optionalNullableField(rec, 'moderatorSystemPromptSnapshot', path, decodeFrozenSnapshot),
    attachedSkills: expectOptionalField(rec, 'attachedSkills', path, decodeStringList) ?? [],
    referenceScope: optionalNullableField(rec, 'referenceScope', path, decodeReferenceScope),
    assistantCount: expectInteger(requireField(rec, 'assistantCount', path), `${path}.assistantCount`, {
      min: 0,
      max: 3,
    }),
    assistant: optionalNullableField(rec, 'assistant', path, decodeParticipantAssistant),
  };
}

function decodeDiscussionSpec(value: unknown, path: string): DiscussionSpec {
  const rec = expectRecord(value, path);
  return {
    specRevision: field(rec, 'specRevision', path, nonNegativeInt),
    legacyTriadUpgraded: expectOptionalField(rec, 'legacyTriadUpgraded', path, expectBoolean) ?? false,
    protocolId: field(rec, 'protocolId', path, expectString),
    contextPreset: decodeOptionalDiscussionContextPreset(rec, path),
    moderatorSystemPrompt: optionalNullableField(rec, 'moderatorSystemPrompt', path, decodeFrozenSnapshot),
    participants: field(rec, 'participants', path, listOf(decodeParticipantSpec)),
    referenceScope: optionalNullableField(rec, 'referenceScope', path, decodeReferenceScope),
    maxConcurrency: field(rec, 'maxConcurrency', path, positiveInt),
    frozenAtMs: field(rec, 'frozenAtMs', path, nonNegativeInt),
    specSha256: field(rec, 'specSha256', path, expectString),
  };
}

function decodeInputBaseline(value: unknown, path: string): DiscussionInputBaseline {
  const rec = expectRecord(value, path);
  return {
    baselineId: field(rec, 'baselineId', path, expectString),
    epochNumber: field(rec, 'epochNumber', path, positiveInt),
    phaseId: field(rec, 'phaseId', path, expectString),
    goalSha256: field(rec, 'goalSha256', path, expectString),
    appliedInterventionSeqs:
      expectOptionalField(rec, 'appliedInterventionSeqs', path, (v, p) => decodeIntList(v, p, 0)) ??
      [],
    isolatedCwd: field(rec, 'isolatedCwd', path, expectBoolean),
    workspacePath: optionalNullableField(rec, 'workspacePath', path, expectString),
    workspaceHeadDigest: optionalNullableField(rec, 'workspaceHeadDigest', path, expectString),
    autoInstructionHashes: expectOptionalField(rec, 'autoInstructionHashes', path, decodeStringList) ?? [],
    capturedAtMs: field(rec, 'capturedAtMs', path, nonNegativeInt),
  };
}

function decodeBudgetState(value: unknown, path: string): DiscussionBudgetState {
  const rec = expectRecord(value, path);
  const intMin = (key: string, min: number): number =>
    expectInteger(requireField(rec, key, path), `${path}.${key}`, { min });
  return {
    debaterCount: intMin('debaterCount', 2),
    totalCallLimit: intMin('totalCallLimit', 1),
    closingReserveCalls: intMin('closingReserveCalls', 1),
    draftReserveCalls: intMin('draftReserveCalls', 0),
    generalPoolLimit: intMin('generalPoolLimit', 0),
    generalCallsUsed: intMin('generalCallsUsed', 0),
    closingCallsUsed: intMin('closingCallsUsed', 0),
    assistantCallsUsed: intMin('assistantCallsUsed', 0),
    retryCallsUsed: intMin('retryCallsUsed', 0),
    formatRepairCallsUsed: intMin('formatRepairCallsUsed', 0),
    extraReviewCyclesUsed: intMin('extraReviewCyclesUsed', 0),
    maxExtraReviewCycles: intMin('maxExtraReviewCycles', 0),
    draftPublished: field(rec, 'draftPublished', path, expectBoolean),
    budgetExhaustedWaiting: field(rec, 'budgetExhaustedWaiting', path, expectBoolean),
    requiredExtraCallsMin: optionalNullableField(rec, 'requiredExtraCallsMin', path, nonNegativeInt),
    requiredExtraCallsMax: optionalNullableField(rec, 'requiredExtraCallsMax', path, nonNegativeInt),
    waitingPhaseId: optionalNullableField(rec, 'waitingPhaseId', path, expectString),
    topUpDeclinedPhases: expectOptionalField(rec, 'topUpDeclinedPhases', path, decodeStringList) ?? [],
  };
}

export function decodeSpecAndBudgetFields(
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
  const round1Mode = expectOptionalField(rec, 'round1Mode', path, nullableOf(decodeDiscussionRound1Mode));
  if (round1Mode !== undefined) out.round1Mode = round1Mode;
  const specRevision = expectOptionalField(rec, 'specRevision', path, nonNegativeInt);
  if (specRevision !== undefined) out.specRevision = specRevision;
  const spec = expectOptionalField(rec, 'spec', path, nullableOf(decodeDiscussionSpec));
  if (spec !== undefined) out.spec = spec;
  const currentPhase = expectOptionalField(rec, 'currentPhase', path, nullableOf(enumOf(PHASE_KINDS)));
  if (currentPhase !== undefined) out.currentPhase = currentPhase;
  const currentBaseline = expectOptionalField(rec, 'currentBaseline', path, nullableOf(decodeInputBaseline));
  if (currentBaseline !== undefined) out.currentBaseline = currentBaseline;
  const budget = expectOptionalField(rec, 'budget', path, nullableOf(decodeBudgetState));
  if (budget !== undefined) out.budget = budget;
  return out;
}
