import {
  decodeStringList,
  enumOf,
  expectNonEmptyString,
  expectRecord,
  expectString,
  field,
  listOf,
  nonNegativeInt,
  nullableField,
  requireField,
} from '../../shared/decode';
import type { AgentProfileView } from '../components/types/uiModels';
import type { GatewayRequestJsonFn } from './clients/clientContext';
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

export function pickConfiguredValue(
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

export function encodeTeamPresetMemberSpec(member: TeamPresetMemberSpec): Record<string, unknown> {
  return {
    display_name: member.displayName,
    role_label: member.roleLabel,
    cli_engine: member.cliEngine,
    model_id: member.modelId,
    reasoning_effort: member.reasoningEffort,
    persona_skill_id: member.personaSkillId,
    base_capabilities: member.baseCapabilities,
  };
}

export function decodeTeamPresetMemberSpec(value: unknown, path: string): TeamPresetMemberSpec {
  const rec = expectRecord(value, path);
  return {
    displayName: field(rec, 'display_name', path, expectNonEmptyString),
    roleLabel: field(rec, 'role_label', path, expectNonEmptyString),
    cliEngine: field(rec, 'cli_engine', path, enumOf(CLI_ENGINES)),
    modelId: field(rec, 'model_id', path, expectNonEmptyString),
    reasoningEffort: field(rec, 'reasoning_effort', path, expectNonEmptyString),
    personaSkillId: nullableField(rec, 'persona_skill_id', path, expectNonEmptyString),
    baseCapabilities: field(rec, 'base_capabilities', path, decodeStringList),
  };
}

export function decodeTeamPresetItem(value: unknown, path = 'console.teamPreset'): TeamPresetItem {
  const rec = expectRecord(value, path);
  return {
    presetId: field(rec, 'preset_id', path, expectNonEmptyString),
    displayName: field(rec, 'display_name', path, expectNonEmptyString),
    description: field(rec, 'description', path, expectString),
    members: field(rec, 'members', path, listOf(decodeTeamPresetMemberSpec)),
    updatedAtMs: field(rec, 'updated_at_ms', path, nonNegativeInt),
  };
}

export function decodeTeamPresetsResponse(value: unknown): TeamPresetsResponse {
  const path = 'console.teamPresets';
  const rec = expectRecord(value, path);
  return {
    presets: field(rec, 'presets', path, listOf(decodeTeamPresetItem)),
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
  const teamOuter = field(mutationRec, 'team', `${path}.team_mutation`, expectRecord);
  const teamInner = field(teamOuter, 'team', `${path}.team_mutation.team`, expectRecord);
  const actualTeamId = field(teamInner, 'teamId', `${path}.team_mutation.team.team`, expectNonEmptyString);
  return {
    preset: field(rec, 'preset', path, decodeTeamPresetItem),
    teamMutation: decodeNativeTeamMutationResponse(
      rawMutation,
      expectedOrganizationId.toLowerCase(),
      actualTeamId,
    ),
    reusedProfileIds: field(rec, 'reused_profile_ids', path, listOf(expectUuid)),
    createdProfileIds: field(rec, 'created_profile_ids', path, listOf(expectUuid)),
  };
}

export async function fetchConsoleTeamPresets(
  req: GatewayRequestJsonFn,
  signal?: AbortSignal,
): Promise<TeamPresetsResponse> {
  return decodeTeamPresetsResponse(
    await req('GET', '/diagnostics/console/team-presets', undefined, signal),
  );
}

export async function upsertConsoleTeamPreset(
  req: GatewayRequestJsonFn,
  request: UpsertTeamPresetRequest,
  signal?: AbortSignal,
): Promise<TeamPresetsResponse> {
  return decodeTeamPresetsResponse(
    await req(
      'POST',
      '/diagnostics/console/team-presets',
      {
        preset_id: request.presetId,
        display_name: request.displayName,
        description: request.description,
        members: request.members.map(encodeTeamPresetMemberSpec),
      },
      signal,
    ),
  );
}

export async function deleteConsoleTeamPreset(
  req: GatewayRequestJsonFn,
  presetId: string,
  signal?: AbortSignal,
): Promise<TeamPresetsResponse> {
  return decodeTeamPresetsResponse(
    await req(
      'DELETE',
      `/diagnostics/console/team-presets/${encodeURIComponent(presetId)}`,
      undefined,
      signal,
    ),
  );
}

export async function applyConsoleTeamPreset(
  req: GatewayRequestJsonFn,
  presetId: string,
  request: ApplyTeamPresetRequest,
  signal?: AbortSignal,
): Promise<ApplyTeamPresetResponse> {
  return decodeApplyTeamPresetResponse(
    await req(
      'POST',
      `/diagnostics/console/team-presets/${encodeURIComponent(presetId)}/apply`,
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

/** Lower-cased text a search is matched against for one preset seat. */
export function presetMemberSearchText(member: TeamPresetMemberSpec): string {
  return `${member.displayName} ${member.roleLabel} ${member.modelId} ${member.reasoningEffort} ${member.personaSkillId ?? ''}`.toLowerCase();
}
