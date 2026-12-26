import { decodeStringList, enumOf, expectBoolean, expectInteger, expectNonEmptyString, expectOptionalField, expectRecord, expectString, field, listOf, nonNegativeInt, nullableField, optionalNullableField, positiveInt, requireField, type FieldDecoder } from '../../../shared/decode';
import { decodeOptionalExtraSeatFields } from '../discussionCatalogDecoders';
import { decodeOptionalDiscussionHarnessContextBudgets } from '../discussionMultipartyDecoders';
import type { DiscussionAdaptiveStepTemplate, DiscussionAppliedPersona, DiscussionAppliedPersonas, DiscussionCitationKind, DiscussionCompactionSource, DiscussionConvergenceGateHarness, DiscussionFollowupStepTemplate, DiscussionHandoffRecommendedMode, DiscussionHarnessPresetSummary, DiscussionHarnessRole, DiscussionHarnessTemplate, DiscussionInitialStepTemplate, DiscussionInjectedSteeringStep, DiscussionModelsSpec, DiscussionRole, DiscussionSeatProvider, DiscussionSeatSpec, DiscussionSessionStatus, DiscussionStepStatus, DiscussionSystemHarness } from '../types';

const DISCUSSION_HARNESS_ROLES: readonly DiscussionHarnessRole[] = ['a', 'moderator', 'b', 'c', 'd', 'e'];

export const DISCUSSION_ROLES: readonly DiscussionRole[] = ['a', 'moderator', 'b', 'c', 'd', 'e', 'human'];

export const DISCUSSION_SESSION_STATUSES: readonly DiscussionSessionStatus[] = [
  'running',
  'completed',
  'partial',
  'unavailable',
];

export const DISCUSSION_STEP_STATUSES: readonly DiscussionStepStatus[] = [
  'pending',
  'running',
  'completed',
  'stopped',
  'failed',
];

const DISCUSSION_SEAT_PROVIDERS: readonly DiscussionSeatProvider[] = ['codex', 'agy', 'claude'];

export const DISCUSSION_HANDOFF_MODES: readonly DiscussionHandoffRecommendedMode[] = ['dag'];

export const DISCUSSION_CITATION_KINDS: readonly DiscussionCitationKind[] = ['file', 'url'];

export const DISCUSSION_COMPACTION_SOURCES: readonly DiscussionCompactionSource[] = ['auto', 'moderator'];

export const decodeDiscussionHarnessRole: FieldDecoder<DiscussionHarnessRole> = enumOf(DISCUSSION_HARNESS_ROLES);

function decodeDiscussionHarnessPresetSummary(
  value: unknown,
  path: string,
): DiscussionHarnessPresetSummary {
  const rec = expectRecord(value, path);
  return {
    id: field(rec, 'id', path, expectNonEmptyString),
    displayName: field(rec, 'displayName', path, expectNonEmptyString),
    description: field(rec, 'description', path, expectNonEmptyString),
    defaultMaxRounds: expectInteger(
      requireField(rec, 'defaultMaxRounds', path),
      `${path}.defaultMaxRounds`,
      { min: 2 },
    ),
  };
}

function decodeDiscussionSystemHarness(value: unknown, path: string): DiscussionSystemHarness {
  const rec = expectRecord(value, path);
  const debaterConstitution = expectOptionalField(rec, 'debaterConstitution', path, expectString);
  const moderatorConstitution = expectOptionalField(rec, 'moderatorConstitution', path, expectString);
  const assistantConstitution = expectOptionalField(rec, 'assistantConstitution', path, expectString);
  return {
    participantPreamble: field(rec, 'participantPreamble', path, expectNonEmptyString),
    untrustedTurnsGuard: field(rec, 'untrustedTurnsGuard', path, expectNonEmptyString),
    citationHarness: field(rec, 'citationHarness', path, expectNonEmptyString),
    injectedSteeringPrefix: field(rec, 'injectedSteeringPrefix', path, expectNonEmptyString),
    ...(debaterConstitution !== undefined ? { debaterConstitution } : {}),
    ...(moderatorConstitution !== undefined ? { moderatorConstitution } : {}),
    ...(assistantConstitution !== undefined ? { assistantConstitution } : {}),
  };
}

function decodeDiscussionConvergenceGateHarness(
  value: unknown,
  path: string,
): DiscussionConvergenceGateHarness {
  const rec = expectRecord(value, path);
  return {
    concludedTag: field(rec, 'concludedTag', path, expectNonEmptyString),
    continueTag: field(rec, 'continueTag', path, expectNonEmptyString),
    gateInstructionTemplate: field(rec, 'gateInstructionTemplate', path, expectNonEmptyString),
    finalSynthesisInstruction: field(rec, 'finalSynthesisInstruction', path, expectNonEmptyString),
  };
}

function decodeDiscussionInjectedSteeringStep(
  value: unknown,
  path: string,
): DiscussionInjectedSteeringStep {
  const rec = expectRecord(value, path);
  return {
    role: field(rec, 'role', path, decodeDiscussionHarnessRole),
    shortLabel: field(rec, 'shortLabel', path, expectNonEmptyString),
    title: field(rec, 'title', path, expectNonEmptyString),
    instruction: field(rec, 'instruction', path, expectNonEmptyString),
  };
}

function decodeDiscussionInitialStepTemplate(
  value: unknown,
  path: string,
): DiscussionInitialStepTemplate {
  const rec = expectRecord(value, path);
  return {
    stepIndex: field(rec, 'stepIndex', path, nonNegativeInt),
    round: field(rec, 'round', path, positiveInt),
    role: field(rec, 'role', path, decodeDiscussionHarnessRole),
    opening: field(rec, 'opening', path, expectBoolean),
    blindParallel: expectOptionalField(rec, 'blindParallel', path, expectBoolean) ?? false,
    convergenceGate: field(rec, 'convergenceGate', path, expectBoolean),
    shortLabel: field(rec, 'shortLabel', path, expectNonEmptyString),
    title: field(rec, 'title', path, expectNonEmptyString),
    instruction: field(rec, 'instruction', path, expectNonEmptyString),
  };
}

function decodeDiscussionAdaptiveStepTemplate(
  value: unknown,
  path: string,
): DiscussionAdaptiveStepTemplate {
  const rec = expectRecord(value, path);
  return {
    role: field(rec, 'role', path, decodeDiscussionHarnessRole),
    convergenceGate: field(rec, 'convergenceGate', path, expectBoolean),
    shortLabel: field(rec, 'shortLabel', path, expectNonEmptyString),
    title: field(rec, 'title', path, expectNonEmptyString),
    finalShortLabel: nullableField(rec, 'finalShortLabel', path, expectString),
    finalTitle: nullableField(rec, 'finalTitle', path, expectString),
    instruction: field(rec, 'instruction', path, expectNonEmptyString),
  };
}

function decodeDiscussionFollowupStepTemplate(
  value: unknown,
  path: string,
): DiscussionFollowupStepTemplate {
  const rec = expectRecord(value, path);
  return {
    role: field(rec, 'role', path, decodeDiscussionHarnessRole),
    convergenceGate: field(rec, 'convergenceGate', path, expectBoolean),
    shortLabel: field(rec, 'shortLabel', path, expectNonEmptyString),
    title: field(rec, 'title', path, expectNonEmptyString),
    instruction: field(rec, 'instruction', path, expectNonEmptyString),
  };
}

export function decodeDiscussionHarnessTemplate(value: unknown): DiscussionHarnessTemplate {
  const path = 'diagnostics.discussionHarness';
  const rec = expectRecord(value, path);
  const contextBudgets = decodeOptionalDiscussionHarnessContextBudgets(rec, path);
  return {
    schemaVersion: field(rec, 'schemaVersion', path, positiveInt),
    harnessId: field(rec, 'harnessId', path, expectNonEmptyString),
    version: field(rec, 'version', path, expectNonEmptyString),
    activePresetId: field(rec, 'activePresetId', path, expectNonEmptyString),
    presets: field(rec, 'presets', path, listOf(decodeDiscussionHarnessPresetSummary)),
    defaultMaxRounds: expectInteger(
      requireField(rec, 'defaultMaxRounds', path),
      `${path}.defaultMaxRounds`,
      { min: 2 },
    ),
    system: field(rec, 'system', path, decodeDiscussionSystemHarness),
    convergenceGate: field(rec, 'convergenceGate', path, decodeDiscussionConvergenceGateHarness),
    initialSteps: field(rec, 'initialSteps', path, listOf(decodeDiscussionInitialStepTemplate)),
    adaptiveRoundSteps: field(rec, 'adaptiveRoundSteps', path, listOf(decodeDiscussionAdaptiveStepTemplate)),
    humanFollowupSteps: field(rec, 'humanFollowupSteps', path, listOf(decodeDiscussionFollowupStepTemplate)),
    injectedSteeringStep: field(rec, 'injectedSteeringStep', path, decodeDiscussionInjectedSteeringStep),
    ...(contextBudgets !== undefined ? { contextBudgets } : {}),
  };
}

function decodeDiscussionSeatAssistantSpec(
  value: unknown,
  path: string,
): DiscussionSeatSpec['assistant'] & object {
  const rec = expectRecord(value, path);
  const attachedSkills = expectOptionalField(rec, 'attachedSkills', path, decodeStringList);
  return {
    id: field(rec, 'id', path, expectNonEmptyString),
    label: optionalNullableField(rec, 'label', path, expectString),
    provider: field(rec, 'provider', path, enumOf(DISCUSSION_SEAT_PROVIDERS)),
    modelId: field(rec, 'modelId', path, expectNonEmptyString),
    effect: field(rec, 'effect', path, expectNonEmptyString),
    ...(attachedSkills !== undefined ? { attachedSkills } : {}),
  };
}

function decodeDiscussionSeatSpec(value: unknown, path: string): DiscussionSeatSpec {
  const rec = expectRecord(value, path);
  const attachedSkills = expectOptionalField(rec, 'attachedSkills', path, decodeStringList);
  const assistantCount = expectOptionalField(rec, 'assistantCount', path, (inner, innerPath) =>
    expectInteger(inner, innerPath, { min: 0, max: 3 }),
  );
  const hasAssistantField = Object.prototype.hasOwnProperty.call(rec, 'assistant');
  const assistant = hasAssistantField
    ? nullableField(rec, 'assistant', path, decodeDiscussionSeatAssistantSpec)
    : undefined;
  return {
    id: field(rec, 'id', path, expectNonEmptyString),
    label: optionalNullableField(rec, 'label', path, expectString),
    provider: field(rec, 'provider', path, enumOf(DISCUSSION_SEAT_PROVIDERS)),
    modelId: field(rec, 'modelId', path, expectNonEmptyString),
    effect: field(rec, 'effect', path, expectNonEmptyString),
    ...(attachedSkills !== undefined ? { attachedSkills } : {}),
    ...(assistantCount !== undefined ? { assistantCount } : {}),
    ...(assistant !== undefined ? { assistant } : {}),
  };
}

export function decodeDiscussionModelsSpec(value: unknown, path: string): DiscussionModelsSpec {
  const rec = expectRecord(value, path);
  return {
    a: field(rec, 'a', path, decodeDiscussionSeatSpec),
    moderator: field(rec, 'moderator', path, decodeDiscussionSeatSpec),
    b: field(rec, 'b', path, decodeDiscussionSeatSpec),
    ...decodeOptionalExtraSeatFields(rec, path, decodeDiscussionSeatSpec, true),
  };
}

function decodeDiscussionAppliedPersona(
  value: unknown,
  path: string,
): DiscussionAppliedPersona {
  const rec = expectRecord(value, path);
  return {
    personaId: field(rec, 'personaId', path, expectNonEmptyString),
    displayName: field(rec, 'displayName', path, expectNonEmptyString),
    instructions: optionalNullableField(rec, 'instructions', path, expectString) ?? '',
  };
}

export function decodeDiscussionAppliedPersonas(value: unknown, path: string): DiscussionAppliedPersonas {
  const rec = expectRecord(value, path);
  return {
    a: nullableField(rec, 'a', path, decodeDiscussionAppliedPersona),
    moderator: nullableField(rec, 'moderator', path, decodeDiscussionAppliedPersona),
    b: nullableField(rec, 'b', path, decodeDiscussionAppliedPersona),
    ...decodeOptionalExtraSeatFields(rec, path, decodeDiscussionAppliedPersona, false),
  };
}
