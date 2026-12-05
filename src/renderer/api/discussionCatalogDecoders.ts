import {
  WireDecodeError,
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

export function decodeDiscussionRound1Mode(value: unknown, path: string): DiscussionRound1Mode {
  return expectEnum(value, path, DISCUSSION_ROUND1_MODES);
}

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
  const c = readNullable(rec, 'c', path, decoder);
  const d = readNullable(rec, 'd', path, decoder);
  const e = readNullable(rec, 'e', path, decoder);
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

function decodeDefaultProvider(value: unknown, path: string): DiscussionSeatProvider {
  return expectEnum(value, path, PERSONA_DEFAULT_PROVIDERS);
}

function readNullable<T>(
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

function decodeStringList(value: unknown, path: string): readonly string[] {
  return decodeArray(expectArray(value, path), path, expectString);
}

const MAX_PACK_EXTRA_DEBATERS = 6;

function decodeTriadPersonaSeats(value: unknown, path: string): DiscussionTriadPersonaSeats {
  const rec = expectRecord(value, path);
  const extras = decodeOptionalExtraSeatFields(rec, path, decodeOptionalTrimmedString, true);
  const rawExtra = readNullable(rec, 'extraDebaters', path, decodeStringList);
  const extraDebaters =
    rawExtra !== null
      ? rawExtra
          .map((entry) => entry.trim())
          .filter((entry) => entry.length > 0)
          .slice(0, MAX_PACK_EXTRA_DEBATERS)
      : [];
  return {
    a: expectNonEmptyString(requireField(rec, 'a', path), `${path}.a`),
    moderator: expectNonEmptyString(requireField(rec, 'moderator', path), `${path}.moderator`),
    b: expectNonEmptyString(requireField(rec, 'b', path), `${path}.b`),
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
    ? readNullable(rec, 'round1Mode', path, decodeDiscussionRound1Mode)
    : undefined;
  return {
    moderatorPromptId: readNullable(rec, 'moderatorPromptId', path, decodeOptionalTrimmedString),
    maxRounds: readNullable(rec, 'maxRounds', path, (inner, innerPath) =>
      expectInteger(inner, innerPath, { min: 2, max: 6 }),
    ),
    enableWebSearch: readNullable(rec, 'enableWebSearch', path, expectBoolean),
    ...(round1Mode !== undefined ? { round1Mode } : {}),
  };
}

function decodePackSeatConfig(value: unknown, path: string): DiscussionPackSeatConfig {
  const rec = expectRecord(value, path);
  return {
    seat: expectEnum(requireField(rec, 'seat', path), `${path}.seat`, PACK_SEAT_KEYS),
    personaId: readNullable(rec, 'personaId', path, decodeOptionalTrimmedString),
    profileId: readNullable(rec, 'profileId', path, decodeOptionalTrimmedString),
    provider: readNullable(rec, 'provider', path, decodeDefaultProvider),
    modelId: readNullable(rec, 'modelId', path, decodeOptionalTrimmedString),
    effect: readNullable(rec, 'effect', path, decodeOptionalTrimmedString),
    attachedSkills: readNullable(rec, 'attachedSkills', path, decodeTrimmedSkillList) ?? [],
    assistantCount: readNullable(rec, 'assistantCount', path, (inner, innerPath) =>
      expectInteger(inner, innerPath, { min: 0, max: 3 }),
    ),
    assistantProvider: readNullable(rec, 'assistantProvider', path, decodeDefaultProvider),
    assistantModelId: readNullable(rec, 'assistantModelId', path, decodeOptionalTrimmedString),
    assistantEffect: readNullable(rec, 'assistantEffect', path, decodeOptionalTrimmedString),
    assistantSkills: readNullable(rec, 'assistantSkills', path, decodeTrimmedSkillList) ?? [],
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
    personaId: expectNonEmptyString(requireField(rec, 'personaId', path), `${path}.personaId`),
    displayName: expectNonEmptyString(
      requireField(rec, 'displayName', path),
      `${path}.displayName`,
    ),
    description: expectString(requireField(rec, 'description', path), `${path}.description`),
    roleScope: expectEnum(
      requireField(rec, 'roleScope', path),
      `${path}.roleScope`,
      PERSONA_ROLE_SCOPES,
    ),
    categories,
    instructions: readNullable(rec, 'instructions', path, expectString) ?? '',
    seats: readNullable(rec, 'seats', path, decodeTriadPersonaSeats),
    defaultProfile: readNullable(rec, 'defaultProfile', path, decodeOptionalTrimmedString),
    defaultProvider: readNullable(rec, 'defaultProvider', path, decodeDefaultProvider),
    defaultModel: readNullable(rec, 'defaultModel', path, decodeOptionalTrimmedString),
    defaultEffect: readNullable(rec, 'defaultEffect', path, decodeOptionalTrimmedString),
    packDefaults: readNullable(rec, 'packDefaults', path, decodePackDefaults),
    seatConfigs: readNullable(rec, 'seatConfigs', path, decodePackSeatConfigList) ?? [],
    builtIn: expectBoolean(requireField(rec, 'builtIn', path), `${path}.builtIn`),
    updatedAtMs: expectInteger(requireField(rec, 'updatedAtMs', path), `${path}.updatedAtMs`, {
      min: 0,
    }),
  };
}

export function decodeDiscussionPersonaListResponse(
  value: unknown,
  path = 'diagnostics.discussionPersonaList',
): DiscussionPersonaListResponse {
  const rec = expectRecord(value, path);
  return {
    personas: decodeArray(
      requireField(rec, 'personas', path),
      `${path}.personas`,
      decodeDiscussionPersonaItem,
    ),
  };
}

export function decodeDiscussionPersonaDeleteResponse(
  value: unknown,
  path = 'diagnostics.discussionPersonaDelete',
): DiscussionPersonaDeleteResponse {
  const rec = expectRecord(value, path);
  return {
    personaId: expectNonEmptyString(requireField(rec, 'personaId', path), `${path}.personaId`),
    deleted: expectBoolean(requireField(rec, 'deleted', path), `${path}.deleted`),
  };
}

export function decodeModeratorSystemPromptItem(
  value: unknown,
  path = 'diagnostics.moderatorSystemPrompt',
): ModeratorSystemPromptItem {
  const rec = expectRecord(value, path);
  return {
    promptId: expectNonEmptyString(requireField(rec, 'promptId', path), `${path}.promptId`),
    displayName: expectNonEmptyString(
      requireField(rec, 'displayName', path),
      `${path}.displayName`,
    ),
    description: expectString(requireField(rec, 'description', path), `${path}.description`),
    protocolKind: expectNonEmptyString(
      requireField(rec, 'protocolKind', path),
      `${path}.protocolKind`,
    ),
    instructions: expectNonEmptyString(
      requireField(rec, 'instructions', path),
      `${path}.instructions`,
    ),
    builtIn: expectBoolean(requireField(rec, 'builtIn', path), `${path}.builtIn`),
    sha256: expectNonEmptyString(requireField(rec, 'sha256', path), `${path}.sha256`),
    updatedAtMs: expectInteger(requireField(rec, 'updatedAtMs', path), `${path}.updatedAtMs`, {
      min: 0,
    }),
  };
}

export function decodeModeratorSystemPromptListResponse(
  value: unknown,
  path = 'diagnostics.moderatorSystemPromptList',
): ModeratorSystemPromptListResponse {
  const rec = expectRecord(value, path);
  return {
    prompts: decodeArray(
      requireField(rec, 'prompts', path),
      `${path}.prompts`,
      decodeModeratorSystemPromptItem,
    ),
  };
}

export function decodeModeratorSystemPromptDeleteResponse(
  value: unknown,
  path = 'diagnostics.moderatorSystemPromptDelete',
): ModeratorSystemPromptDeleteResponse {
  const rec = expectRecord(value, path);
  return {
    promptId: expectNonEmptyString(requireField(rec, 'promptId', path), `${path}.promptId`),
    deleted: expectBoolean(requireField(rec, 'deleted', path), `${path}.deleted`),
  };
}
