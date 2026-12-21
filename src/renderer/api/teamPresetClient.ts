import {
  decodeArray,
  expectEnum,
  expectInteger,
  expectNonEmptyString,
  expectNullable,
  expectRecord,
  expectString,
  requireField,
} from '../../shared/decode';
import type { AgentProfileView } from '../components/types/uiModels';
import type { ConsoleCatalogRequestJsonFn } from './consoleCatalogClient';
import { decodeNativeTeamMutationResponse, expectUuid } from './nativeOrganizationDecoders';
import type { NativeOrganizationTeam } from './nativeOrganizationTypes';
import type {
  ApplyTeamPresetRequest,
  ApplyTeamPresetResponse,
  TeamPresetCliEngine,
  TeamPresetItem,
  TeamPresetMemberSpec,
  TeamPresetsResponse,
  UpsertTeamPresetRequest,
} from './teamPresetTypes';

const CLI_ENGINES: readonly TeamPresetCliEngine[] = ['claude', 'agy', 'codex'];

export function deriveTeamPresetId(displayName: string, fallbackSeed?: string): string {
  const asciiSlug = displayName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  if (asciiSlug.length > 0 && /^[a-z0-9]/.test(asciiSlug)) {
    return asciiSlug;
  }
  const seed = (fallbackSeed ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 8);
  const hash = Array.from(displayName).reduce(
    (acc, ch) => ((acc * 31 + ch.charCodeAt(0)) >>> 0) % 1_000_000,
    7,
  );
  const suffix = seed.length > 0 ? seed : hash.toString(36);
  return `team-preset-${suffix}`;
}

export function inferCliEngineFromModel(
  rawEngine: string | null | undefined,
  modelId: string,
): TeamPresetCliEngine {
  const normalized = (rawEngine ?? '').trim().toLowerCase();
  if (normalized === 'claude' || normalized === 'agy' || normalized === 'codex') {
    return normalized;
  }
  const lowerModel = modelId.trim().toLowerCase();
  if (lowerModel.startsWith('gemini')) return 'agy';
  if (lowerModel.startsWith('gpt') || lowerModel.includes('codex')) return 'codex';
  return 'claude';
}

function pickConfiguredValue(
  raw: string | null | undefined,
  disallowed: string,
  fallback: string,
): string {
  const trimmed = raw?.trim() ?? '';
  return trimmed.length > 0 && trimmed !== disallowed ? trimmed : fallback;
}

function resolveMemberName(
  profile: AgentProfileView | undefined,
  memberDisplayName: string | null,
  index: number,
): string {
  if (profile !== undefined) return profile.displayName;
  const trimmed = memberDisplayName?.trim() ?? '';
  return trimmed.length > 0 ? trimmed : `Agent ${String(index + 1)}`;
}

function mapMemberToPresetSpec(
  member: NativeOrganizationTeam['members'][number],
  index: number,
  profile: AgentProfileView | undefined,
): TeamPresetMemberSpec {
  const displayName = resolveMemberName(profile, member.displayName, index);
  const roleTrimmed = member.role?.trim() ?? '';
  const roleLabel = roleTrimmed.length > 0 ? roleTrimmed : displayName;
  const modelId = pickConfiguredValue(profile?.preferredModel, 'unbound', 'claude-sonnet-5-5');
  const reasoningEffort = pickConfiguredValue(profile?.preferredReasoning, 'default', 'medium');
  return {
    displayName,
    roleLabel,
    cliEngine: inferCliEngineFromModel(profile?.cliEngine, modelId),
    modelId,
    reasoningEffort,
    personaSkillId: member.personaSkillId ?? profile?.personaSkillId ?? null,
    baseCapabilities: profile?.baseCapabilities ?? [],
  };
}

export function buildPresetDraftFromOrganizationTeam(
  entry: NativeOrganizationTeam,
  profiles: readonly AgentProfileView[],
): UpsertTeamPresetRequest {
  const profileById = new Map(profiles.map((profile) => [profile.profileId, profile]));
  const members = entry.members.map((member, index) =>
    mapMemberToPresetSpec(
      member,
      index,
      member.profileId !== null ? profileById.get(member.profileId) : undefined,
    ),
  );
  return {
    presetId: deriveTeamPresetId(entry.team.name, entry.team.teamId),
    displayName: entry.team.name,
    description: entry.team.purpose,
    members,
  };
}

function decodeTeamPresetMemberSpec(value: unknown, path: string): TeamPresetMemberSpec {
  const rec = expectRecord(value, path);
  return {
    displayName: expectNonEmptyString(
      requireField(rec, 'display_name', path),
      `${path}.display_name`,
    ),
    roleLabel: expectNonEmptyString(requireField(rec, 'role_label', path), `${path}.role_label`),
    cliEngine: expectEnum(
      requireField(rec, 'cli_engine', path),
      `${path}.cli_engine`,
      CLI_ENGINES,
    ),
    modelId: expectNonEmptyString(requireField(rec, 'model_id', path), `${path}.model_id`),
    reasoningEffort: expectNonEmptyString(
      requireField(rec, 'reasoning_effort', path),
      `${path}.reasoning_effort`,
    ),
    personaSkillId: expectNullable(
      requireField(rec, 'persona_skill_id', path),
      `${path}.persona_skill_id`,
      expectNonEmptyString,
    ),
    baseCapabilities: decodeArray(
      requireField(rec, 'base_capabilities', path),
      `${path}.base_capabilities`,
      expectString,
    ),
  };
}

export function decodeTeamPresetItem(value: unknown, path = 'console.teamPreset'): TeamPresetItem {
  const rec = expectRecord(value, path);
  return {
    presetId: expectNonEmptyString(requireField(rec, 'preset_id', path), `${path}.preset_id`),
    displayName: expectNonEmptyString(
      requireField(rec, 'display_name', path),
      `${path}.display_name`,
    ),
    description: expectString(requireField(rec, 'description', path), `${path}.description`),
    members: decodeArray(
      requireField(rec, 'members', path),
      `${path}.members`,
      decodeTeamPresetMemberSpec,
    ),
    updatedAtMs: expectInteger(requireField(rec, 'updated_at_ms', path), `${path}.updated_at_ms`, {
      min: 0,
    }),
  };
}

export function decodeTeamPresetsResponse(value: unknown): TeamPresetsResponse {
  const path = 'console.teamPresets';
  const rec = expectRecord(value, path);
  return {
    presets: decodeArray(
      requireField(rec, 'presets', path),
      `${path}.presets`,
      decodeTeamPresetItem,
    ),
  };
}

export function decodeApplyTeamPresetResponse(
  value: unknown,
  expectedOrganizationId: string,
): ApplyTeamPresetResponse {
  const path = 'console.applyTeamPreset';
  const rec = expectRecord(value, path);
  const rawMutation = requireField(rec, 'team_mutation', path);
  const mutationRec = expectRecord(rawMutation, `${path}.team_mutation`);
  const teamOuter = expectRecord(
    requireField(mutationRec, 'team', `${path}.team_mutation`),
    `${path}.team_mutation.team`,
  );
  const teamInner = expectRecord(
    requireField(teamOuter, 'team', `${path}.team_mutation.team`),
    `${path}.team_mutation.team.team`,
  );
  const actualTeamId = expectNonEmptyString(
    requireField(teamInner, 'teamId', `${path}.team_mutation.team.team`),
    `${path}.team_mutation.team.team.teamId`,
  );
  return {
    preset: decodeTeamPresetItem(requireField(rec, 'preset', path), `${path}.preset`),
    teamMutation: decodeNativeTeamMutationResponse(
      rawMutation,
      expectedOrganizationId.toLowerCase(),
      actualTeamId,
    ),
    reusedProfileIds: decodeArray(
      requireField(rec, 'reused_profile_ids', path),
      `${path}.reused_profile_ids`,
      expectUuid,
    ),
    createdProfileIds: decodeArray(
      requireField(rec, 'created_profile_ids', path),
      `${path}.created_profile_ids`,
      expectUuid,
    ),
  };
}

export async function fetchConsoleTeamPresets(
  req: ConsoleCatalogRequestJsonFn,
  signal?: AbortSignal,
): Promise<TeamPresetsResponse> {
  return decodeTeamPresetsResponse(
    await req('GET', '/diagnostics/console/team-presets', 'none', undefined, signal),
  );
}

export async function upsertConsoleTeamPreset(
  req: ConsoleCatalogRequestJsonFn,
  request: UpsertTeamPresetRequest,
  signal?: AbortSignal,
): Promise<TeamPresetsResponse> {
  return decodeTeamPresetsResponse(
    await req(
      'POST',
      '/diagnostics/console/team-presets',
      'none',
      {
        preset_id: request.presetId,
        display_name: request.displayName,
        description: request.description,
        members: request.members.map((member) => ({
          display_name: member.displayName,
          role_label: member.roleLabel,
          cli_engine: member.cliEngine,
          model_id: member.modelId,
          reasoning_effort: member.reasoningEffort,
          persona_skill_id: member.personaSkillId,
          base_capabilities: member.baseCapabilities,
        })),
      },
      signal,
    ),
  );
}

export async function deleteConsoleTeamPreset(
  req: ConsoleCatalogRequestJsonFn,
  presetId: string,
  signal?: AbortSignal,
): Promise<TeamPresetsResponse> {
  return decodeTeamPresetsResponse(
    await req(
      'DELETE',
      `/diagnostics/console/team-presets/${encodeURIComponent(presetId)}`,
      'none',
      undefined,
      signal,
    ),
  );
}

export async function applyConsoleTeamPreset(
  req: ConsoleCatalogRequestJsonFn,
  presetId: string,
  request: ApplyTeamPresetRequest,
  signal?: AbortSignal,
): Promise<ApplyTeamPresetResponse> {
  return decodeApplyTeamPresetResponse(
    await req(
      'POST',
      `/diagnostics/console/team-presets/${encodeURIComponent(presetId)}/apply`,
      'none',
      {
        organization_id: request.organizationId,
        team_name: request.teamName ?? null,
        purpose: request.purpose ?? null,
        reuse_idle_profiles: request.reuseIdleProfiles ?? true,
      },
      signal,
    ),
    request.organizationId,
  );
}
