// Domain decoders (discussionHarnessDecoders) — split from src/renderer/api/decoders.ts.

import { decodeArray, expectBoolean, expectEnum, expectInteger, expectNonEmptyString, expectOptionalField, expectRecord, expectString, requireField } from '../../../shared/decode';
import { decodeOptionalExtraSeatFields } from '../discussionCatalogDecoders';
import { decodeOptionalDiscussionHarnessContextBudgets } from '../discussionMultipartyDecoders';
import { decodeStringList, optionalNullableField, requireNullableField } from './consoleChatDecoders';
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

export function decodeDiscussionHarnessRole(value: unknown, path: string): DiscussionHarnessRole {
  return expectEnum(value, path, DISCUSSION_HARNESS_ROLES);
}

function decodeDiscussionHarnessPresetSummary(
  value: unknown,
  path: string,
): DiscussionHarnessPresetSummary {
  const rec = expectRecord(value, path);
  return {
    id: expectNonEmptyString(requireField(rec, 'id', path), `${path}.id`),
    displayName: expectNonEmptyString(
      requireField(rec, 'displayName', path),
      `${path}.displayName`,
    ),
    description: expectNonEmptyString(
      requireField(rec, 'description', path),
      `${path}.description`,
    ),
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
  const moderatorConstitution = expectOptionalField(
    rec,
    'moderatorConstitution',
    path,
    expectString,
  );
  const assistantConstitution = expectOptionalField(
    rec,
    'assistantConstitution',
    path,
    expectString,
  );
  return {
    participantPreamble: expectNonEmptyString(
      requireField(rec, 'participantPreamble', path),
      `${path}.participantPreamble`,
    ),
    untrustedTurnsGuard: expectNonEmptyString(
      requireField(rec, 'untrustedTurnsGuard', path),
      `${path}.untrustedTurnsGuard`,
    ),
    citationHarness: expectNonEmptyString(
      requireField(rec, 'citationHarness', path),
      `${path}.citationHarness`,
    ),
    injectedSteeringPrefix: expectNonEmptyString(
      requireField(rec, 'injectedSteeringPrefix', path),
      `${path}.injectedSteeringPrefix`,
    ),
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
    concludedTag: expectNonEmptyString(
      requireField(rec, 'concludedTag', path),
      `${path}.concludedTag`,
    ),
    continueTag: expectNonEmptyString(
      requireField(rec, 'continueTag', path),
      `${path}.continueTag`,
    ),
    gateInstructionTemplate: expectNonEmptyString(
      requireField(rec, 'gateInstructionTemplate', path),
      `${path}.gateInstructionTemplate`,
    ),
    finalSynthesisInstruction: expectNonEmptyString(
      requireField(rec, 'finalSynthesisInstruction', path),
      `${path}.finalSynthesisInstruction`,
    ),
  };
}

function decodeDiscussionInjectedSteeringStep(
  value: unknown,
  path: string,
): DiscussionInjectedSteeringStep {
  const rec = expectRecord(value, path);
  return {
    role: decodeDiscussionHarnessRole(requireField(rec, 'role', path), `${path}.role`),
    shortLabel: expectNonEmptyString(
      requireField(rec, 'shortLabel', path),
      `${path}.shortLabel`,
    ),
    title: expectNonEmptyString(requireField(rec, 'title', path), `${path}.title`),
    instruction: expectNonEmptyString(
      requireField(rec, 'instruction', path),
      `${path}.instruction`,
    ),
  };
}

function decodeDiscussionInitialStepTemplate(
  value: unknown,
  path: string,
): DiscussionInitialStepTemplate {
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
    shortLabel: expectNonEmptyString(requireField(rec, 'shortLabel', path), `${path}.shortLabel`),
    title: expectNonEmptyString(requireField(rec, 'title', path), `${path}.title`),
    instruction: expectNonEmptyString(
      requireField(rec, 'instruction', path),
      `${path}.instruction`,
    ),
  };
}

function decodeDiscussionAdaptiveStepTemplate(
  value: unknown,
  path: string,
): DiscussionAdaptiveStepTemplate {
  const rec = expectRecord(value, path);
  return {
    role: decodeDiscussionHarnessRole(requireField(rec, 'role', path), `${path}.role`),
    convergenceGate: expectBoolean(
      requireField(rec, 'convergenceGate', path),
      `${path}.convergenceGate`,
    ),
    shortLabel: expectNonEmptyString(requireField(rec, 'shortLabel', path), `${path}.shortLabel`),
    title: expectNonEmptyString(requireField(rec, 'title', path), `${path}.title`),
    finalShortLabel: requireNullableField(rec, 'finalShortLabel', path, expectString),
    finalTitle: requireNullableField(rec, 'finalTitle', path, expectString),
    instruction: expectNonEmptyString(
      requireField(rec, 'instruction', path),
      `${path}.instruction`,
    ),
  };
}

function decodeDiscussionFollowupStepTemplate(
  value: unknown,
  path: string,
): DiscussionFollowupStepTemplate {
  const rec = expectRecord(value, path);
  return {
    role: decodeDiscussionHarnessRole(requireField(rec, 'role', path), `${path}.role`),
    convergenceGate: expectBoolean(
      requireField(rec, 'convergenceGate', path),
      `${path}.convergenceGate`,
    ),
    shortLabel: expectNonEmptyString(requireField(rec, 'shortLabel', path), `${path}.shortLabel`),
    title: expectNonEmptyString(requireField(rec, 'title', path), `${path}.title`),
    instruction: expectNonEmptyString(
      requireField(rec, 'instruction', path),
      `${path}.instruction`,
    ),
  };
}

export function decodeDiscussionHarnessTemplate(
  value: unknown,
  path = 'diagnostics.discussionHarness',
): DiscussionHarnessTemplate {
  const rec = expectRecord(value, path);
  const contextBudgets = decodeOptionalDiscussionHarnessContextBudgets(rec, path);
  return {
    schemaVersion: expectInteger(
      requireField(rec, 'schemaVersion', path),
      `${path}.schemaVersion`,
      { min: 1 },
    ),
    harnessId: expectNonEmptyString(requireField(rec, 'harnessId', path), `${path}.harnessId`),
    version: expectNonEmptyString(requireField(rec, 'version', path), `${path}.version`),
    activePresetId: expectNonEmptyString(
      requireField(rec, 'activePresetId', path),
      `${path}.activePresetId`,
    ),
    presets: decodeArray(
      requireField(rec, 'presets', path),
      `${path}.presets`,
      decodeDiscussionHarnessPresetSummary,
    ),
    defaultMaxRounds: expectInteger(
      requireField(rec, 'defaultMaxRounds', path),
      `${path}.defaultMaxRounds`,
      { min: 2 },
    ),
    system: decodeDiscussionSystemHarness(
      requireField(rec, 'system', path),
      `${path}.system`,
    ),
    convergenceGate: decodeDiscussionConvergenceGateHarness(
      requireField(rec, 'convergenceGate', path),
      `${path}.convergenceGate`,
    ),
    initialSteps: decodeArray(
      requireField(rec, 'initialSteps', path),
      `${path}.initialSteps`,
      decodeDiscussionInitialStepTemplate,
    ),
    adaptiveRoundSteps: decodeArray(
      requireField(rec, 'adaptiveRoundSteps', path),
      `${path}.adaptiveRoundSteps`,
      decodeDiscussionAdaptiveStepTemplate,
    ),
    humanFollowupSteps: decodeArray(
      requireField(rec, 'humanFollowupSteps', path),
      `${path}.humanFollowupSteps`,
      decodeDiscussionFollowupStepTemplate,
    ),
    injectedSteeringStep: decodeDiscussionInjectedSteeringStep(
      requireField(rec, 'injectedSteeringStep', path),
      `${path}.injectedSteeringStep`,
    ),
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
    id: expectNonEmptyString(requireField(rec, 'id', path), `${path}.id`),
    label: optionalNullableField(rec, 'label', path, expectString),
    provider: expectEnum(
      requireField(rec, 'provider', path),
      `${path}.provider`,
      DISCUSSION_SEAT_PROVIDERS,
    ),
    modelId: expectNonEmptyString(requireField(rec, 'modelId', path), `${path}.modelId`),
    effect: expectNonEmptyString(requireField(rec, 'effect', path), `${path}.effect`),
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
    ? requireNullableField(rec, 'assistant', path, decodeDiscussionSeatAssistantSpec)
    : undefined;
  return {
    id: expectNonEmptyString(requireField(rec, 'id', path), `${path}.id`),
    label: optionalNullableField(rec, 'label', path, expectString),
    provider: expectEnum(
      requireField(rec, 'provider', path),
      `${path}.provider`,
      DISCUSSION_SEAT_PROVIDERS,
    ),
    modelId: expectNonEmptyString(requireField(rec, 'modelId', path), `${path}.modelId`),
    effect: expectNonEmptyString(requireField(rec, 'effect', path), `${path}.effect`),
    ...(attachedSkills !== undefined ? { attachedSkills } : {}),
    ...(assistantCount !== undefined ? { assistantCount } : {}),
    ...(assistant !== undefined ? { assistant } : {}),
  };
}

export function decodeDiscussionModelsSpec(value: unknown, path: string): DiscussionModelsSpec {
  const rec = expectRecord(value, path);
  return {
    a: decodeDiscussionSeatSpec(requireField(rec, 'a', path), `${path}.a`),
    moderator: decodeDiscussionSeatSpec(requireField(rec, 'moderator', path), `${path}.moderator`),
    b: decodeDiscussionSeatSpec(requireField(rec, 'b', path), `${path}.b`),
    ...decodeOptionalExtraSeatFields(rec, path, decodeDiscussionSeatSpec, true),
  };
}

function decodeDiscussionAppliedPersona(
  value: unknown,
  path: string,
): DiscussionAppliedPersona {
  const rec = expectRecord(value, path);
  return {
    personaId: expectNonEmptyString(requireField(rec, 'personaId', path), `${path}.personaId`),
    displayName: expectNonEmptyString(
      requireField(rec, 'displayName', path),
      `${path}.displayName`,
    ),
    instructions: optionalNullableField(rec, 'instructions', path, expectString) ?? '',
  };
}

export function decodeDiscussionAppliedPersonas(value: unknown, path: string): DiscussionAppliedPersonas {
  const rec = expectRecord(value, path);
  return {
    a: requireNullableField(rec, 'a', path, decodeDiscussionAppliedPersona),
    moderator: requireNullableField(rec, 'moderator', path, decodeDiscussionAppliedPersona),
    b: requireNullableField(rec, 'b', path, decodeDiscussionAppliedPersona),
    ...decodeOptionalExtraSeatFields(rec, path, decodeDiscussionAppliedPersona, false),
  };
}
