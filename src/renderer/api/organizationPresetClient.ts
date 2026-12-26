import {
  decodeArray,
  expectEnum,
  expectInteger,
  expectNonEmptyString,
  expectNullable,
  expectRecord,
  expectString,
  parseJsonText,
  requireField,
} from '../../shared/decode';
import type { AgentProfileView } from '../components/types/uiModels';
import { decodeConsoleProjectsResponse } from './decoders';
import {
  extractGatewayError,
  GatewayOfflineError,
  isAbortError,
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
import { inferCliEngineFromModel } from './teamPresetClient';
import type { TeamPresetCliEngine, TeamPresetMemberSpec } from './teamPresetTypes';
import type { ConsoleProjectItem } from './types';

const CLI_ENGINES: readonly TeamPresetCliEngine[] = ['claude', 'agy', 'codex'];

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

function pickConfiguredValue(
  raw: string | null | undefined,
  disallowed: string,
  fallback: string,
): string {
  const trimmed = raw?.trim() ?? '';
  return trimmed.length > 0 && trimmed !== disallowed ? trimmed : fallback;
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

function decodeMemberSpec(value: unknown, path: string): TeamPresetMemberSpec {
  const rec = expectRecord(value, path);
  return {
    displayName: expectNonEmptyString(
      requireField(rec, 'display_name', path),
      `${path}.display_name`,
    ),
    roleLabel: expectNonEmptyString(requireField(rec, 'role_label', path), `${path}.role_label`),
    cliEngine: expectEnum(requireField(rec, 'cli_engine', path), `${path}.cli_engine`, CLI_ENGINES),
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

function encodeMemberSpec(member: TeamPresetMemberSpec): Record<string, unknown> {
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

function decodeTeamSpec(value: unknown, path: string): OrganizationPresetTeamSpec {
  const rec = expectRecord(value, path);
  return {
    team_name: expectNonEmptyString(requireField(rec, 'team_name', path), `${path}.team_name`),
    purpose: expectString(requireField(rec, 'purpose', path), `${path}.purpose`),
    members: decodeArray(requireField(rec, 'members', path), `${path}.members`, decodeMemberSpec),
  };
}

export function decodeOrganizationPresetItem(
  value: unknown,
  path = 'console.organizationPreset',
): OrganizationPresetItem {
  const rec = expectRecord(value, path);
  return {
    preset_id: expectNonEmptyString(requireField(rec, 'preset_id', path), `${path}.preset_id`),
    display_name: expectNonEmptyString(
      requireField(rec, 'display_name', path),
      `${path}.display_name`,
    ),
    description: expectString(requireField(rec, 'description', path), `${path}.description`),
    organization_purpose: expectString(
      requireField(rec, 'organization_purpose', path),
      `${path}.organization_purpose`,
    ),
    orchestrator: decodeMemberSpec(
      requireField(rec, 'orchestrator', path),
      `${path}.orchestrator`,
    ),
    teams: decodeArray(requireField(rec, 'teams', path), `${path}.teams`, decodeTeamSpec),
    updated_at_ms: expectInteger(requireField(rec, 'updated_at_ms', path), `${path}.updated_at_ms`, {
      min: 0,
    }),
  };
}

export function decodeOrganizationPresetsResponse(value: unknown): OrganizationPresetsResponse {
  const path = 'console.organizationPresets';
  const rec = expectRecord(value, path);
  return {
    presets: decodeArray(
      requireField(rec, 'presets', path),
      `${path}.presets`,
      decodeOrganizationPresetItem,
    ),
  };
}

export function decodeApplyOrganizationPresetResponse(
  value: unknown,
): ApplyOrganizationPresetResponse {
  const path = 'console.applyOrganizationPreset';
  const rec = expectRecord(value, path);
  return {
    preset_id: expectNonEmptyString(requireField(rec, 'preset_id', path), `${path}.preset_id`),
    organization_id: expectNonEmptyString(
      requireField(rec, 'organization_id', path),
      `${path}.organization_id`,
    ),
    orchestrator_profile_id: expectNonEmptyString(
      requireField(rec, 'orchestrator_profile_id', path),
      `${path}.orchestrator_profile_id`,
    ),
    created_team_ids: decodeArray(
      requireField(rec, 'created_team_ids', path),
      `${path}.created_team_ids`,
      expectNonEmptyString,
    ),
    created_profile_ids: decodeArray(
      requireField(rec, 'created_profile_ids', path),
      `${path}.created_profile_ids`,
      expectNonEmptyString,
    ),
    reused_profile_ids: decodeArray(
      requireField(rec, 'reused_profile_ids', path),
      `${path}.reused_profile_ids`,
      expectNonEmptyString,
    ),
  };
}

async function requestOrganizationPresetJson(
  gatewayUrl: string,
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  body: unknown,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = (input, init) => globalThis.fetch(input, init),
): Promise<unknown> {
  const { baseUrl } = resolveBrowserGatewayClientOptions(gatewayUrl);
  const url = `${(baseUrl ?? gatewayUrl).replace(/\/+$/, '')}${path}`;
  const hasBody = body !== undefined;
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (hasBody) {
    headers['Content-Type'] = 'application/json';
  }
  const init: RequestInit = {
    method,
    headers,
    ...(hasBody ? { body: JSON.stringify(body) } : {}),
    ...(signal !== undefined ? { signal } : {}),
  };
  let response: Response;
  try {
    response = await fetchImpl(url, init);
  } catch (error: unknown) {
    if (isAbortError(error, signal)) {
      throw error;
    }
    throw new GatewayOfflineError(url, error instanceof Error ? error.message : 'Network error');
  }
  const text = await response.text();
  if (!response.ok) {
    throw extractGatewayError(response.status, text);
  }
  return parseJsonText(text, `${method} ${path}`);
}

export async function fetchOrganizationPresets(
  gatewayUrl: string,
  signal?: AbortSignal,
  fetchImpl?: typeof fetch,
): Promise<OrganizationPresetsResponse> {
  return decodeOrganizationPresetsResponse(
    await requestOrganizationPresetJson(
      gatewayUrl,
      'GET',
      '/diagnostics/console/organization-presets',
      undefined,
      signal,
      fetchImpl,
    ),
  );
}

export async function upsertOrganizationPreset(
  gatewayUrl: string,
  input: UpsertOrganizationPresetInput,
  signal?: AbortSignal,
  fetchImpl?: typeof fetch,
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
        orchestrator: encodeMemberSpec(input.orchestrator),
        teams: input.teams.map((team) => ({
          team_name: team.team_name,
          purpose: team.purpose,
          members: team.members.map(encodeMemberSpec),
        })),
      },
      signal,
      fetchImpl,
    ),
  );
}

export async function deleteOrganizationPreset(
  gatewayUrl: string,
  presetId: string,
  signal?: AbortSignal,
  fetchImpl?: typeof fetch,
): Promise<OrganizationPresetsResponse> {
  return decodeOrganizationPresetsResponse(
    await requestOrganizationPresetJson(
      gatewayUrl,
      'DELETE',
      `/diagnostics/console/organization-presets/${encodeURIComponent(presetId)}`,
      undefined,
      signal,
      fetchImpl,
    ),
  );
}

export async function applyOrganizationPreset(
  gatewayUrl: string,
  presetId: string,
  input: ApplyOrganizationPresetInput,
  signal?: AbortSignal,
  fetchImpl?: typeof fetch,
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
      fetchImpl,
    ),
  );
}

export async function fetchWorkspaceProjectOptions(
  gatewayUrl: string,
  signal?: AbortSignal,
  fetchImpl?: typeof fetch,
): Promise<readonly ConsoleProjectItem[]> {
  const raw = await requestOrganizationPresetJson(
    gatewayUrl,
    'GET',
    '/diagnostics/console/projects',
    undefined,
    signal,
    fetchImpl,
  );
  return decodeConsoleProjectsResponse(raw).projects;
}
