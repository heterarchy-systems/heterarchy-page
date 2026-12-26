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
  type FieldDecoder,
  hasOwnField,
  listOf,
  nonNegativeInt,
  optionalNullableField,
  WireDecodeError,
} from '../../shared/decode';
import type { DiscussionRound1Mode, DiscussionSeatProvider } from './discussionAssistantTypes';
import type {
  DiscussionPackDefaults,
  DiscussionPackSeatConfig,
  DiscussionPackSeatKey,
  DiscussionPersonaDeleteResponse,
  DiscussionPersonaItem,
  DiscussionPersonaListResponse,
  DiscussionPersonaRoleScope,
  DiscussionTriadPersonaSeats,
  ModeratorSystemPromptDeleteResponse,
  ModeratorSystemPromptItem,
  ModeratorSystemPromptListResponse,
} from './discussionMultipartyTypes';

const PERSONA_ROLE_SCOPES = [
  'any',
  'a',
  'moderator',
  'b',
  'c',
  'd',
  'e',
  'triad',
  'debater',
  'pack',
] as const satisfies readonly DiscussionPersonaRoleScope[];

const PERSONA_DEFAULT_PROVIDERS = [
  'codex',
  'agy',
  'claude',
] as const satisfies readonly DiscussionSeatProvider[];

const DISCUSSION_ROUND1_MODES = [
  'parallel',
  'sequential',
] as const satisfies readonly DiscussionRound1Mode[];

const PACK_SEAT_KEYS = [
  'moderator',
  'a',
  'b',
  'c',
  'd',
  'e',
  'extra_0',
  'extra_1',
  'extra_2',
  'extra_3',
  'extra_4',
  'extra_5',
] as const satisfies readonly DiscussionPackSeatKey[];

export const decodeDiscussionRound1Mode: FieldDecoder<DiscussionRound1Mode> = enumOf(DISCUSSION_ROUND1_MODES);

export function decodeOptionalExtraSeatFields<T>(
  rec: Record<string, unknown>,
  path: string,
  decoder: (inner: unknown, innerPath: string) => T | null,
  enforceContiguity: boolean,
): {
  readonly c?: T | undefined;
  readonly d?: T | undefined;
  readonly e?: T | undefined;
} {
  const c = optionalNullableField(rec, 'c', path, decoder);
  const d = optionalNullableField(rec, 'd', path, decoder);
  const e = optionalNullableField(rec, 'e', path, decoder);
  if (enforceContiguity) {
    if (d !== null && c === null) {
      throw new WireDecodeError(`${path}.d`, 'seat d requires seat c');
    }
    if (e !== null && (c === null || d === null)) {
      throw new WireDecodeError(`${path}.e`, 'seat e requires seats c and d');
    }
  }
  return {
    ...(c !== null ? { c } : {}),
    ...(d !== null ? { d } : {}),
    ...(e !== null ? { e } : {}),
  };
}

const MAX_PACK_SEAT_CONFIGS = 9;
const MAX_PACK_SEAT_SKILLS = 16;

function decodeOptionalTrimmedString(value: unknown, path: string): string | null {
  const raw = expectString(value, path).trim();
  return raw.length > 0 ? raw : null;
}

const decodeDefaultProvider: FieldDecoder<DiscussionSeatProvider> = enumOf(PERSONA_DEFAULT_PROVIDERS);

const MAX_PACK_EXTRA_DEBATERS = 6;

function decodeTriadPersonaSeats(value: unknown, path: string): DiscussionTriadPersonaSeats {
  const rec = expectRecord(value, path);
  const extras = decodeOptionalExtraSeatFields(rec, path, decodeOptionalTrimmedString, true);
  const rawExtra = optionalNullableField(rec, 'extraDebaters', path, decodeStringList);
  const extraDebaters =
    rawExtra !== null
      ? rawExtra
          .map((entry) => entry.trim())
          .filter((entry) => entry.length > 0)
          .slice(0, MAX_PACK_EXTRA_DEBATERS)
      : [];
  return {
    a: field(rec, 'a', path, expectNonEmptyString),
    moderator: field(rec, 'moderator', path, expectNonEmptyString),
    b: field(rec, 'b', path, expectNonEmptyString),
    ...extras,
    ...(extraDebaters.length > 0 ? { extraDebaters } : {}),
  };
}

function decodeTrimmedSkillList(value: unknown, path: string): readonly string[] {
  return decodeArray(expectArray(value, path), path, expectString)
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0)
    .slice(0, MAX_PACK_SEAT_SKILLS);
}

function decodePackDefaults(value: unknown, path: string): DiscussionPackDefaults {
  const rec = expectRecord(value, path);
  const hasRound1Mode = hasOwnField(rec, 'round1Mode');
  const round1Mode = hasRound1Mode
    ? optionalNullableField(rec, 'round1Mode', path, decodeDiscussionRound1Mode)
    : undefined;
  return {
    moderatorPromptId: optionalNullableField(rec, 'moderatorPromptId', path, decodeOptionalTrimmedString),
    maxRounds: optionalNullableField(rec, 'maxRounds', path, (inner, innerPath) =>
      expectInteger(inner, innerPath, { min: 2, max: 6 }),
    ),
    enableWebSearch: optionalNullableField(rec, 'enableWebSearch', path, expectBoolean),
    ...(round1Mode !== undefined ? { round1Mode } : {}),
  };
}

function decodePackSeatConfig(value: unknown, path: string): DiscussionPackSeatConfig {
  const rec = expectRecord(value, path);
  return {
    seat: field(rec, 'seat', path, enumOf(PACK_SEAT_KEYS)),
    personaId: optionalNullableField(rec, 'personaId', path, decodeOptionalTrimmedString),
    profileId: optionalNullableField(rec, 'profileId', path, decodeOptionalTrimmedString),
    provider: optionalNullableField(rec, 'provider', path, decodeDefaultProvider),
    modelId: optionalNullableField(rec, 'modelId', path, decodeOptionalTrimmedString),
    effect: optionalNullableField(rec, 'effect', path, decodeOptionalTrimmedString),
    attachedSkills: optionalNullableField(rec, 'attachedSkills', path, decodeTrimmedSkillList) ?? [],
    assistantCount: optionalNullableField(rec, 'assistantCount', path, (inner, innerPath) =>
      expectInteger(inner, innerPath, { min: 0, max: 3 }),
    ),
    assistantProvider: optionalNullableField(rec, 'assistantProvider', path, decodeDefaultProvider),
    assistantModelId: optionalNullableField(rec, 'assistantModelId', path, decodeOptionalTrimmedString),
    assistantEffect: optionalNullableField(rec, 'assistantEffect', path, decodeOptionalTrimmedString),
    assistantSkills: optionalNullableField(rec, 'assistantSkills', path, decodeTrimmedSkillList) ?? [],
  };
}

function decodePackSeatConfigList(value: unknown, path: string): readonly DiscussionPackSeatConfig[] {
  return decodeArray(expectArray(value, path), path, decodePackSeatConfig).slice(
    0,
    MAX_PACK_SEAT_CONFIGS,
  );
}

export function decodeDiscussionPersonaItem(
  value: unknown,
  path = 'diagnostics.discussionPersona',
): DiscussionPersonaItem {
  const rec = expectRecord(value, path);
  const rawCategories = expectOptionalField(rec, 'categories', path, decodeStringList);
  const categories =
    rawCategories !== undefined && rawCategories.length > 0 ? rawCategories : ['미분류'];
  return {
    personaId: field(rec, 'personaId', path, expectNonEmptyString),
    displayName: field(rec, 'displayName', path, expectNonEmptyString),
    description: field(rec, 'description', path, expectString),
    roleScope: field(rec, 'roleScope', path, enumOf(PERSONA_ROLE_SCOPES)),
    categories,
    instructions: optionalNullableField(rec, 'instructions', path, expectString) ?? '',
    seats: optionalNullableField(rec, 'seats', path, decodeTriadPersonaSeats),
    defaultProfile: optionalNullableField(rec, 'defaultProfile', path, decodeOptionalTrimmedString),
    defaultProvider: optionalNullableField(rec, 'defaultProvider', path, decodeDefaultProvider),
    defaultModel: optionalNullableField(rec, 'defaultModel', path, decodeOptionalTrimmedString),
    defaultEffect: optionalNullableField(rec, 'defaultEffect', path, decodeOptionalTrimmedString),
    packDefaults: optionalNullableField(rec, 'packDefaults', path, decodePackDefaults),
    seatConfigs: optionalNullableField(rec, 'seatConfigs', path, decodePackSeatConfigList) ?? [],
    builtIn: field(rec, 'builtIn', path, expectBoolean),
    updatedAtMs: field(rec, 'updatedAtMs', path, nonNegativeInt),
  };
}

export function decodeDiscussionPersonaListResponse(value: unknown): DiscussionPersonaListResponse {
  const path = 'diagnostics.discussionPersonaList';
  const rec = expectRecord(value, path);
  return {
    personas: field(rec, 'personas', path, listOf(decodeDiscussionPersonaItem)),
  };
}

export function decodeDiscussionPersonaDeleteResponse(value: unknown): DiscussionPersonaDeleteResponse {
  const path = 'diagnostics.discussionPersonaDelete';
  const rec = expectRecord(value, path);
  return {
    personaId: field(rec, 'personaId', path, expectNonEmptyString),
    deleted: field(rec, 'deleted', path, expectBoolean),
  };
}

export function decodeModeratorSystemPromptItem(
  value: unknown,
  path = 'diagnostics.moderatorSystemPrompt',
): ModeratorSystemPromptItem {
  const rec = expectRecord(value, path);
  return {
    promptId: field(rec, 'promptId', path, expectNonEmptyString),
    displayName: field(rec, 'displayName', path, expectNonEmptyString),
    description: field(rec, 'description', path, expectString),
    protocolKind: field(rec, 'protocolKind', path, expectNonEmptyString),
    instructions: field(rec, 'instructions', path, expectNonEmptyString),
    builtIn: field(rec, 'builtIn', path, expectBoolean),
    sha256: field(rec, 'sha256', path, expectNonEmptyString),
    updatedAtMs: field(rec, 'updatedAtMs', path, nonNegativeInt),
  };
}

export function decodeModeratorSystemPromptListResponse(value: unknown): ModeratorSystemPromptListResponse {
  const path = 'diagnostics.moderatorSystemPromptList';
  const rec = expectRecord(value, path);
  return {
    prompts: field(rec, 'prompts', path, listOf(decodeModeratorSystemPromptItem)),
  };
}

export function decodeModeratorSystemPromptDeleteResponse(value: unknown): ModeratorSystemPromptDeleteResponse {
  const path = 'diagnostics.moderatorSystemPromptDelete';
  const rec = expectRecord(value, path);
  return {
    promptId: field(rec, 'promptId', path, expectNonEmptyString),
    deleted: field(rec, 'deleted', path, expectBoolean),
  };
}
