import {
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

export function readNullable<T>(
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

export function decodeOptionalNullable<T>(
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

export function decodeOptionalList<T>(
  rec: Record<string, unknown>,
  key: string,
  path: string,
  itemDecoder: (inner: unknown, innerPath: string) => T,
): readonly T[] | undefined {
  return expectOptionalField(rec, key, path, (v, p) =>
    decodeArray(expectArray(v, p), p, itemDecoder),
  );
}

export function decodeStringList(value: unknown, path: string): readonly string[] {
  return decodeArray(expectArray(value, path), path, expectString);
}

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
