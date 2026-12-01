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
  'triad',
  'debater',
  'pack',
] as const satisfies readonly DiscussionPersonaRoleScope[];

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

function decodeTriadPersonaSeats(value: unknown, path: string): DiscussionTriadPersonaSeats {
  const rec = expectRecord(value, path);
  return {
    a: expectNonEmptyString(requireField(rec, 'a', path), `${path}.a`),
    moderator: expectNonEmptyString(requireField(rec, 'moderator', path), `${path}.moderator`),
    b: expectNonEmptyString(requireField(rec, 'b', path), `${path}.b`),
  };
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
