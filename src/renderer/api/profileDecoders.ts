import {
  decodeArray,
  decodeStringList,
  enumOf,
  expectRecord,
  expectString,
  field,
  nonNegativeInt,
  nullableField,
  optionalNullableField,
  WireDecodeError,
} from '../../shared/decode';
import {
  parseProfileId,
  parseProfileRevision,
  parseRequestId,
  type ProfileId,
  type RequestId,
} from '../../shared/ids';
import type {
  AgentProfile,
  CliEngine,
  ExecutionPreference,
  ProfileCreationOrigin,
  ProfileLifecycleState,
  ProfileProviderFamily,
  UpdateProfileConfigRequest,
  UpdateProfileConfigResponse,
} from './profileTypes';

const CLI_ENGINES: readonly CliEngine[] = ['codex', 'agy', 'claude'];
const PROFILE_LIFECYCLES: readonly ProfileLifecycleState[] = ['active', 'disabled', 'retired'];
const PROFILE_PROVIDERS: readonly ProfileProviderFamily[] = ['unbound', 'chatgpt'];
const PROFILE_ORIGINS: readonly ProfileCreationOrigin[] = [
  'user_manual',
  'agent_request',
  'imported',
  'system_bootstrap',
];

export function decodeExecutionPreference(value: unknown, path: string): ExecutionPreference {
  const rec = expectRecord(value, path);
  return {
    cliEngine: field(rec, 'cliEngine', path, enumOf(CLI_ENGINES)),
    preferredModel: field(rec, 'preferredModel', path, expectString),
    preferredReasoning: nullableField(rec, 'preferredReasoning', path, expectString),
    capabilities: field(rec, 'capabilities', path, decodeStringList),
    rolePromptDigestHex: nullableField(rec, 'rolePromptDigestHex', path, expectString),
  };
}

export function decodeAgentProfile(value: unknown, path: string): AgentProfile {
  const rec = expectRecord(value, path);
  return {
    profileId: field(rec, 'profileId', path, parseProfileId),
    requestId: field(rec, 'requestId', path, parseRequestId),
    stableName: field(rec, 'stableName', path, expectString),
    displayName: field(rec, 'displayName', path, expectString),
    providerFamily: field(rec, 'providerFamily', path, enumOf(PROFILE_PROVIDERS)),
    preferredModel: nullableField(rec, 'preferredModel', path, expectString),
    preferredReasoning: nullableField(rec, 'preferredReasoning', path, expectString),
    baseCapabilities: field(rec, 'baseCapabilities', path, decodeStringList),
    lifecycleState: field(rec, 'lifecycleState', path, enumOf(PROFILE_LIFECYCLES)),
    creationOrigin: field(rec, 'creationOrigin', path, enumOf(PROFILE_ORIGINS)),
    createdAtMs: field(rec, 'createdAtMs', path, nonNegativeInt),
    updatedAtMs: field(rec, 'updatedAtMs', path, nonNegativeInt),
    lastUsedAtMs: nullableField(rec, 'lastUsedAtMs', path, nonNegativeInt),
    revision: field(rec, 'revision', path, parseProfileRevision),
    executionPreference: nullableField(rec, 'executionPreference', path, decodeExecutionPreference),
    personaSkillId: optionalNullableField(rec, 'personaSkillId', path, expectString),
  };
}

export function decodeAgentProfileList(value: unknown): readonly AgentProfile[] {
  return decodeArray(value, 'orchestration.profiles', decodeAgentProfile);
}

export function decodeAgentProfileById(
  value: unknown,
  expectedProfileId: ProfileId,
): AgentProfile {
  const path = 'orchestration.profile';
  const profile = decodeAgentProfile(value, path);
  if (profile.profileId !== expectedProfileId) {
    throw new WireDecodeError(
      `${path}.profileId`,
      `expected ${expectedProfileId}, got ${profile.profileId}`,
    );
  }
  return profile;
}

export function buildUpdateProfileConfigWireBody(
  requestId: RequestId,
  request: UpdateProfileConfigRequest,
): Record<string, unknown> {
  return {
    requestId,
    expectedRevision: request.expectedRevision,
    displayName: request.displayName,
    preferredModel: request.preferredModel,
    preferredReasoning: request.preferredReasoning,
    baseCapabilities: request.baseCapabilities,
    executionPreference: request.executionPreference ?? null,
    personaSkillId: request.personaSkillId ?? null,
  };
}

export function decodeUpdateProfileConfigResponse(value: unknown): UpdateProfileConfigResponse {
  const path = 'orchestration.updateProfileConfig';
  const rec = expectRecord(value, path);
  return {
    profile: field(rec, 'profile', path, decodeAgentProfile),
  };
}
