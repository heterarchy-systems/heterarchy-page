import {
  decodeArray,
  expectEnum,
  expectInteger,
  expectNullable,
  expectOptionalField,
  expectRecord,
  expectString,
  requireField,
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
    cliEngine: expectEnum(requireField(rec, 'cliEngine', path), `${path}.cliEngine`, CLI_ENGINES),
    preferredModel: expectString(
      requireField(rec, 'preferredModel', path),
      `${path}.preferredModel`,
    ),
    preferredReasoning: expectNullable(
      requireField(rec, 'preferredReasoning', path),
      `${path}.preferredReasoning`,
      expectString,
    ),
    capabilities: decodeArray(
      requireField(rec, 'capabilities', path),
      `${path}.capabilities`,
      expectString,
    ),
    rolePromptDigestHex: expectNullable(
      requireField(rec, 'rolePromptDigestHex', path),
      `${path}.rolePromptDigestHex`,
      expectString,
    ),
  };
}

export function decodeAgentProfile(value: unknown, path: string): AgentProfile {
  const rec = expectRecord(value, path);
  return {
    profileId: parseProfileId(requireField(rec, 'profileId', path), `${path}.profileId`),
    requestId: parseRequestId(requireField(rec, 'requestId', path), `${path}.requestId`),
    stableName: expectString(requireField(rec, 'stableName', path), `${path}.stableName`),
    displayName: expectString(requireField(rec, 'displayName', path), `${path}.displayName`),
    providerFamily: expectEnum(
      requireField(rec, 'providerFamily', path),
      `${path}.providerFamily`,
      PROFILE_PROVIDERS,
    ),
    preferredModel: expectNullable(
      requireField(rec, 'preferredModel', path),
      `${path}.preferredModel`,
      expectString,
    ),
    preferredReasoning: expectNullable(
      requireField(rec, 'preferredReasoning', path),
      `${path}.preferredReasoning`,
      expectString,
    ),
    baseCapabilities: decodeArray(
      requireField(rec, 'baseCapabilities', path),
      `${path}.baseCapabilities`,
      expectString,
    ),
    lifecycleState: expectEnum(
      requireField(rec, 'lifecycleState', path),
      `${path}.lifecycleState`,
      PROFILE_LIFECYCLES,
    ),
    creationOrigin: expectEnum(
      requireField(rec, 'creationOrigin', path),
      `${path}.creationOrigin`,
      PROFILE_ORIGINS,
    ),
    createdAtMs: expectInteger(requireField(rec, 'createdAtMs', path), `${path}.createdAtMs`, {
      min: 0,
    }),
    updatedAtMs: expectInteger(requireField(rec, 'updatedAtMs', path), `${path}.updatedAtMs`, {
      min: 0,
    }),
    lastUsedAtMs: expectNullable(
      requireField(rec, 'lastUsedAtMs', path),
      `${path}.lastUsedAtMs`,
      (v, p) => expectInteger(v, p, { min: 0 }),
    ),
    revision: parseProfileRevision(requireField(rec, 'revision', path), `${path}.revision`),
    executionPreference: expectNullable(
      requireField(rec, 'executionPreference', path),
      `${path}.executionPreference`,
      decodeExecutionPreference,
    ),
    personaSkillId:
      expectOptionalField(rec, 'personaSkillId', path, (v, p) => expectNullable(v, p, expectString)) ??
      null,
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
    profile: decodeAgentProfile(requireField(rec, 'profile', path), `${path}.profile`),
  };
}
