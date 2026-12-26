import {
  expectNonEmptyString,
  expectRecord,
  expectString,
  field,
  listOf,
  nonNegativeInt,
} from '../../shared/decode';
import type { AgentProfileView } from '../components/types/uiModels';
import { requestJsonFrom, type ConsoleRequestMethod } from './consoleJsonRequest';
import { decodeConsoleProjectsResponse } from './decoders';
import {
  normalizeBaseUrl,
  resolveBrowserGatewayClientOptions,
} from './gatewayErrors';
import type { NativeOrganizationLedger, NativeOrganizationTeam } from './nativeOrganizationTypes';
import type {
  ApplyOrganizationPresetInput,
  ApplyOrganizationPresetResponse,
  OrganizationPresetItem,
  OrganizationPresetsResponse,
  OrganizationPresetTeamSpec,
  UpsertOrganizationPresetInput,
} from './organizationPresetTypes';
import { inferCliEngineFromModel, pickConfiguredValue, decodeTeamPresetMemberSpec, encodeTeamPresetMemberSpec } from './teamPresetClient';
import type { TeamPresetMemberSpec } from './teamPresetTypes';
import type { ConsoleProjectItem } from './types';

export function deriveOrganizationPresetId(displayName: string, fallbackSeed?: string): string {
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
    13,
  );
  const suffix = seed.length > 0 ? seed : hash.toString(36);
  return `org-preset-${suffix}`;
}

function mapProfileToMemberSpec(
  displayName: string,
  roleLabel: string,
  profile: AgentProfileView | undefined,
  fallbackModel: string,
  fallbackEffort: string,
  fallbackPersona: string | null,
  explicitPersona?: string | null,
): TeamPresetMemberSpec {
  const modelId = pickConfiguredValue(profile?.preferredModel, 'unbound', fallbackModel);
  const reasoningEffort = pickConfiguredValue(
    profile?.preferredReasoning,
    'default',
    fallbackEffort,
  );
  return {
    displayName,
    roleLabel,
    cliEngine: inferCliEngineFromModel(profile?.cliEngine, modelId),
    modelId,
    reasoningEffort,
    personaSkillId: explicitPersona ?? profile?.personaSkillId ?? fallbackPersona,
    baseCapabilities: profile?.baseCapabilities ?? [],
  };
}

function mapLedgerTeamToPresetTeam(
  entry: NativeOrganizationTeam,
  profileById: ReadonlyMap<string, AgentProfileView>,
): OrganizationPresetTeamSpec {
  const members = entry.members.map((member, idx) => {
    const profile = member.profileId !== null ? profileById.get(member.profileId) : undefined;
    const rawName = profile?.displayName ?? member.displayName?.trim() ?? '';
    const displayName = rawName.length > 0 ? rawName : `Agent ${String(idx + 1)}`;
    const rawRole = member.role?.trim() ?? '';
    const roleLabel = rawRole.length > 0 ? rawRole : displayName;
    return mapProfileToMemberSpec(
      displayName,
      roleLabel,
      profile,
      'claude-sonnet-5-5',
      'medium',
      null,
      member.personaSkillId ?? null,
    );
  });
  return {
    team_name: entry.team.name,
    purpose: entry.team.purpose,
    members,
  };
}

/** Builds an Organization Preset draft from an active NativeOrganizationLedger snapshot. */
export function buildOrganizationPresetDraftFromLedger(
  ledger: NativeOrganizationLedger,
  profiles: readonly AgentProfileView[],
): UpsertOrganizationPresetInput {
  const profileById = new Map(profiles.map((profile) => [profile.profileId, profile]));
  const orch = ledger.organization.orchestrator;
  const orchProfile = profileById.get(orch.profileId);
  const orchName =
    orchProfile?.displayName ?? orch.displayName?.trim() ?? 'CEO 오케스트레이터';
  const orchestrator = mapProfileToMemberSpec(
    orchName,
    'CEO · 조직 총괄',
    orchProfile,
    'claude-opus-5-5',
    'high',
    'persona-quant-ceo',
  );
  const activeTeams = ledger.teams
    .filter((entry) => entry.team.state.toLowerCase() !== 'retired')
    .map((entry) => mapLedgerTeamToPresetTeam(entry, profileById));

  return {
    preset_id: deriveOrganizationPresetId(
      ledger.organization.displayName,
      ledger.organization.organizationId,
    ),
    display_name: ledger.organization.displayName,
    description: ledger.organization.purpose,
    organization_purpose: ledger.organization.purpose,
    orchestrator,
    teams: activeTeams,
  };
}

function decodeTeamSpec(value: unknown, path: string): OrganizationPresetTeamSpec {
  const rec = expectRecord(value, path);
  return {
    team_name: field(rec, 'team_name', path, expectNonEmptyString),
    purpose: field(rec, 'purpose', path, expectString),
    members: field(rec, 'members', path, listOf(decodeTeamPresetMemberSpec)),
  };
}

export function decodeOrganizationPresetItem(
  value: unknown,
  path = 'console.organizationPreset',
): OrganizationPresetItem {
  const rec = expectRecord(value, path);
  return {
    preset_id: field(rec, 'preset_id', path, expectNonEmptyString),
    display_name: field(rec, 'display_name', path, expectNonEmptyString),
    description: field(rec, 'description', path, expectString),
    organization_purpose: field(rec, 'organization_purpose', path, expectString),
    orchestrator: field(rec, 'orchestrator', path, decodeTeamPresetMemberSpec),
    teams: field(rec, 'teams', path, listOf(decodeTeamSpec)),
    updated_at_ms: field(rec, 'updated_at_ms', path, nonNegativeInt),
  };
}

export function decodeOrganizationPresetsResponse(value: unknown): OrganizationPresetsResponse {
  const path = 'console.organizationPresets';
  const rec = expectRecord(value, path);
  return {
    presets: field(rec, 'presets', path, listOf(decodeOrganizationPresetItem)),
  };
}

export function decodeApplyOrganizationPresetResponse(
  value: unknown,
): ApplyOrganizationPresetResponse {
  const path = 'console.applyOrganizationPreset';
  const rec = expectRecord(value, path);
  return {
    preset_id: field(rec, 'preset_id', path, expectNonEmptyString),
    organization_id: field(rec, 'organization_id', path, expectNonEmptyString),
    orchestrator_profile_id: field(rec, 'orchestrator_profile_id', path, expectNonEmptyString),
    created_team_ids: field(rec, 'created_team_ids', path, listOf(expectNonEmptyString)),
    created_profile_ids: field(rec, 'created_profile_ids', path, listOf(expectNonEmptyString)),
    reused_profile_ids: field(rec, 'reused_profile_ids', path, listOf(expectNonEmptyString)),
  };
}

function requestOrganizationPresetJson(
  gatewayUrl: string,
  method: ConsoleRequestMethod,
  path: string,
  body: unknown,
  signal?: AbortSignal,
): Promise<unknown> {
  const { baseUrl } = resolveBrowserGatewayClientOptions(gatewayUrl);
  return requestJsonFrom(normalizeBaseUrl(baseUrl), method, path, body, signal);
}

export async function fetchOrganizationPresets(
  gatewayUrl: string,
  signal?: AbortSignal,
): Promise<OrganizationPresetsResponse> {
  return decodeOrganizationPresetsResponse(
    await requestOrganizationPresetJson(
      gatewayUrl,
      'GET',
      '/diagnostics/console/organization-presets',
      undefined,
      signal,
    ),
  );
}

export async function upsertOrganizationPreset(
  gatewayUrl: string,
  input: UpsertOrganizationPresetInput,
  signal?: AbortSignal,
): Promise<OrganizationPresetsResponse> {
  return decodeOrganizationPresetsResponse(
    await requestOrganizationPresetJson(
      gatewayUrl,
      'POST',
      '/diagnostics/console/organization-presets',
      {
        preset_id: input.preset_id,
        display_name: input.display_name,
        description: input.description,
        organization_purpose: input.organization_purpose,
        orchestrator: encodeTeamPresetMemberSpec(input.orchestrator),
        teams: input.teams.map((team) => ({
          team_name: team.team_name,
          purpose: team.purpose,
          members: team.members.map(encodeTeamPresetMemberSpec),
        })),
      },
      signal,
    ),
  );
}

export async function deleteOrganizationPreset(
  gatewayUrl: string,
  presetId: string,
  signal?: AbortSignal,
): Promise<OrganizationPresetsResponse> {
  return decodeOrganizationPresetsResponse(
    await requestOrganizationPresetJson(
      gatewayUrl,
      'DELETE',
      `/diagnostics/console/organization-presets/${encodeURIComponent(presetId)}`,
      undefined,
      signal,
    ),
  );
}

export async function applyOrganizationPreset(
  gatewayUrl: string,
  presetId: string,
  input: ApplyOrganizationPresetInput,
  signal?: AbortSignal,
): Promise<ApplyOrganizationPresetResponse> {
  const wireBody: Record<string, unknown> = {
    workspace_id: input.workspace_id,
    replace_existing_teams: input.replace_existing_teams ?? true,
    reuse_idle_profiles: input.reuse_idle_profiles ?? true,
  };
  if (input.create_new === true) {
    wireBody.create_new = true;
  } else if (
    input.organization_id !== undefined &&
    input.organization_id !== null &&
    input.organization_id.trim().length > 0
  ) {
    wireBody.organization_id = input.organization_id.trim();
    wireBody.create_new = false;
  }
  if (input.organization_name !== undefined && input.organization_name.trim().length > 0) {
    wireBody.organization_name = input.organization_name.trim();
  }
  return decodeApplyOrganizationPresetResponse(
    await requestOrganizationPresetJson(
      gatewayUrl,
      'POST',
      `/diagnostics/console/organization-presets/${encodeURIComponent(presetId)}/apply`,
      wireBody,
      signal,
    ),
  );
}

export async function fetchWorkspaceProjectOptions(
  gatewayUrl: string,
  signal?: AbortSignal,
): Promise<readonly ConsoleProjectItem[]> {
  const raw = await requestOrganizationPresetJson(
    gatewayUrl,
    'GET',
    '/diagnostics/console/projects',
    undefined,
    signal,
  );
  return decodeConsoleProjectsResponse(raw).projects;
}
