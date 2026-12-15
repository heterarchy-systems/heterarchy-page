import { createRequestId, parseWorkspaceId } from '../../../../shared/ids';
import type {
  LaunchDagRunAgentSlot,
  LaunchDagRunAgentSlotRole,
  LaunchDagRunRequest,
  LaunchDagRunResponse,
} from '../../../api/dagRunDriverTypes';
import type { GatewayClient } from '../../../api/gatewayClient';
import type {
  NativeOrganizationLedger,
  NativeOrganizationTeam,
  OrganizationTeamMemberRecord,
} from '../../../api/nativeOrganizationTypes';
import {
  mapApprovalModeToWire,
  resolveDagRunExecutionPermissions,
} from '../../../api/runComposerDag';
import type { CliEngine, ComposerApprovalMode } from '../../../api/types';
import type { AgentProfileView } from '../../types/uiModels';
import { isRetiredTeam, resolveMemberName } from '../organizationLedgerUi';
import { normalizePersonaSkillId, resolveMemberPersonaSkillId } from '../personaSkillOptions';
import type { OrganizationMultiTeamLaunchRequest } from './organizationViewContracts';

export type OrganizationMultiTeamLaunchClient = Pick<GatewayClient, 'launchDagRun'>;

export interface LaunchOrganizationCollaborationDagParams {
  readonly client: OrganizationMultiTeamLaunchClient;
  readonly workspaceId: string;
  readonly workspaceHostPath?: string | null | undefined;
  readonly approvalMode?: ComposerApprovalMode | undefined;
  readonly ledger: NativeOrganizationLedger;
  readonly profiles: readonly AgentProfileView[];
  readonly request: OrganizationMultiTeamLaunchRequest;
  readonly signal?: AbortSignal | undefined;
}

interface ResolvedSlotExecutionSpec {
  readonly provider: CliEngine;
  readonly modelId: string;
  readonly effect: string;
}

interface SelectedTeamMemberEntry {
  readonly teamName: string;
  readonly teamPurpose: string;
  readonly displayName: string;
  readonly roleLabel: string;
  readonly profile: AgentProfileView | undefined;
  readonly personaSkillId: string | null;
}

const DEFAULT_PROVIDER: CliEngine = 'claude';
const DEFAULT_MODEL_ID = 'claude-sonnet-5-5';
const DEFAULT_EFFECT = 'high';
const MAX_COLLAB_ROSTER_SLOTS = 20;

const DEFAULT_MODEL_BY_ENGINE: Readonly<Record<CliEngine, string>> = {
  claude: DEFAULT_MODEL_ID,
  agy: 'gemini-4-carbon',
  codex: 'gpt-6.2-astra',
};

const VALID_EFFECTS = new Set(['low', 'medium', 'high', 'xhigh', 'extra', 'max']);

function resolveCliEngine(raw: string | null | undefined): CliEngine {
  const lower = (raw ?? '').trim().toLowerCase();
  if (lower === 'claude' || lower.includes('anthropic')) return 'claude';
  if (lower === 'agy' || lower.includes('antigravity') || lower.includes('gemini')) return 'agy';
  if (lower === 'codex' || lower.includes('openai')) return 'codex';
  return DEFAULT_PROVIDER;
}

function resolveEffect(raw: string | null | undefined): string {
  const lower = (raw ?? '').trim().toLowerCase();
  return VALID_EFFECTS.has(lower) ? lower : DEFAULT_EFFECT;
}

function resolveProfileExecutionSpec(
  profile: AgentProfileView | undefined,
): ResolvedSlotExecutionSpec {
  if (profile === undefined) {
    return { provider: DEFAULT_PROVIDER, modelId: DEFAULT_MODEL_ID, effect: DEFAULT_EFFECT };
  }
  const pref = profile.executionPreference ?? null;
  const provider = resolveCliEngine(pref?.cliEngine ?? profile.cliEngine ?? profile.providerFamily);
  const rawModel = (pref?.preferredModel ?? profile.preferredModel ?? '').trim();
  const modelId = rawModel.length > 0 ? rawModel : DEFAULT_MODEL_BY_ENGINE[provider];
  const effect = resolveEffect(pref?.preferredReasoning ?? profile.preferredReasoning);
  return { provider, modelId, effect };
}

function selectActiveTeams(
  ledger: NativeOrganizationLedger,
  requestedTeamIds: readonly string[],
): readonly NativeOrganizationTeam[] {
  const teamById = new Map<string, NativeOrganizationTeam>();
  for (const entry of ledger.teams) {
    if (!isRetiredTeam(entry)) teamById.set(entry.team.teamId, entry);
  }
  const selected: NativeOrganizationTeam[] = [];
  const seen = new Set<string>();
  for (const teamId of requestedTeamIds) {
    if (seen.has(teamId)) continue;
    const match = teamById.get(teamId);
    if (match !== undefined && match.members.length > 0) {
      seen.add(teamId);
      selected.push(match);
    }
  }
  return selected;
}

function toMemberEntry(
  team: NativeOrganizationTeam,
  member: OrganizationTeamMemberRecord,
  profileById: ReadonlyMap<string, AgentProfileView>,
  profiles: readonly AgentProfileView[],
): SelectedTeamMemberEntry {
  const profile = member.profileId !== null ? profileById.get(member.profileId) : undefined;
  const roleLabel = member.role !== null && member.role.trim().length > 0 ? member.role.trim() : 'Specialist';
  return {
    teamName: team.team.name,
    teamPurpose: team.team.purpose,
    displayName: resolveMemberName(profiles, member),
    roleLabel,
    profile,
    personaSkillId: resolveMemberPersonaSkillId(member, profiles),
  };
}

function collectTeamMemberEntries(
  teams: readonly NativeOrganizationTeam[],
  orchestratorProfileId: string,
  profiles: readonly AgentProfileView[],
): readonly SelectedTeamMemberEntry[] {
  const profileById = new Map<string, AgentProfileView>(profiles.map((p) => [p.profileId, p]));
  const seenProfileIds = new Set<string>([orchestratorProfileId]);
  const maxSpecialists = MAX_COLLAB_ROSTER_SLOTS - 1;
  const entries: SelectedTeamMemberEntry[] = [];
  for (const team of teams) {
    for (const member of team.members) {
      if (entries.length >= maxSpecialists) return entries;
      if (member.profileId !== null && seenProfileIds.has(member.profileId)) continue;
      if (member.profileId !== null) seenProfileIds.add(member.profileId);
      entries.push(toMemberEntry(team, member, profileById, profiles));
    }
  }
  return entries;
}

function pickVerifierIndex(entries: readonly SelectedTeamMemberEntry[]): number {
  return entries.length - 1;
}

function resolveSpecialistRole(isVerifier: boolean): LaunchDagRunAgentSlotRole {
  return isVerifier ? 'VERIFIER' : 'WORKER';
}

function buildCoordinatorObjective(
  title: string,
  teams: readonly NativeOrganizationTeam[],
  prompt: string,
): string {
  const teamChain = teams.map((entry) => entry.team.name).join(' -> ');
  return [
    `Coordinate multi-team organization collaboration "${title}" across teams (${teamChain}).`,
    'Dispatch scoped tasks sequentially and collaboratively using explicit @roster-name mentions.',
    'Require explicit @roster-name handoffs for deliverables and review/verification requests across teams before finalizing.',
    `Objective: ${prompt}`,
  ].join(' ');
}

function buildSpecialistSlot(
  entry: SelectedTeamMemberEntry,
  role: LaunchDagRunAgentSlotRole,
  title: string,
): LaunchDagRunAgentSlot {
  const spec = resolveProfileExecutionSpec(entry.profile);
  const objective =
    `[Team: ${entry.teamName} | Role: ${entry.roleLabel} | Member: ${entry.displayName}] ` +
    `Contribute to "${title}" within ${entry.teamName}'s charter (${entry.teamPurpose || entry.teamName}). ` +
    'Post explicit @roster-name handoffs when delivering artifacts or requesting review/verification from other teams.';
  return {
    role,
    provider: spec.provider,
    modelId: spec.modelId,
    effect: spec.effect,
    objective,
    personaSkillId: entry.personaSkillId,
    allowSubagents: false,
  };
}

function buildCollaborationPrompt(
  organizationName: string,
  teams: readonly NativeOrganizationTeam[],
  userPrompt: string,
): string {
  const teamNames = teams.map((entry) => entry.team.name).join(', ');
  return `[Organization: ${organizationName} | Participating Teams: ${teamNames}]\n\n${userPrompt}`;
}

function buildCoordinatorSlot(
  ledger: NativeOrganizationLedger,
  profiles: readonly AgentProfileView[],
  selectedTeams: readonly NativeOrganizationTeam[],
  title: string,
  prompt: string,
): { readonly spec: ResolvedSlotExecutionSpec; readonly slot: LaunchDagRunAgentSlot } {
  const orchProfile = profiles.find(
    (profile) => profile.profileId === ledger.organization.orchestrator.profileId,
  );
  const spec = resolveProfileExecutionSpec(orchProfile);
  const slot: LaunchDagRunAgentSlot = {
    role: 'COORDINATOR',
    provider: spec.provider,
    modelId: spec.modelId,
    effect: spec.effect,
    objective: buildCoordinatorObjective(title, selectedTeams, prompt),
    personaSkillId: normalizePersonaSkillId(orchProfile?.personaSkillId),
    allowSubagents: false,
  };
  return { spec, slot };
}

export function buildOrganizationCollaborationDagRequest(
  params: Omit<LaunchOrganizationCollaborationDagParams, 'client' | 'workspaceId' | 'signal'>,
): LaunchDagRunRequest {
  const { ledger, profiles, request, workspaceHostPath, approvalMode } = params;
  const trimmedPrompt = request.prompt.trim();
  if (trimmedPrompt.length === 0) throw new Error('Collaboration prompt must not be empty');

  const selectedTeams = selectActiveTeams(ledger, request.teamIds);
  if (selectedTeams.length < 2) {
    throw new Error('Multi-team collaboration requires at least 2 active teams with members');
  }
  const memberEntries = collectTeamMemberEntries(
    selectedTeams,
    ledger.organization.orchestrator.profileId,
    profiles,
  );
  if (memberEntries.length === 0) {
    throw new Error('Selected teams have no eligible members to launch');
  }

  const trimmedTitle =
    request.title.trim().length > 0
      ? request.title.trim()
      : `${ledger.organization.displayName} · ${selectedTeams.map((e) => e.team.name).join(' / ')}`;
  const coordinator = buildCoordinatorSlot(ledger, profiles, selectedTeams, trimmedTitle, trimmedPrompt);
  const verifierIndex = pickVerifierIndex(memberEntries);
  const specialistSlots = memberEntries.map((entry, index) =>
    buildSpecialistSlot(entry, resolveSpecialistRole(index === verifierIndex), trimmedTitle),
  );
  const agentSlots: readonly LaunchDagRunAgentSlot[] = [coordinator.slot, ...specialistSlots];
  const wireApproval = mapApprovalModeToWire(approvalMode);
  const worktree = workspaceHostPath?.trim() ?? '';

  return {
    requestId: createRequestId(),
    title: trimmedTitle,
    prompt: buildCollaborationPrompt(ledger.organization.displayName, selectedTeams, trimmedPrompt),
    executionStyle: 'MANUAL_ROSTER',
    staffingPolicy: 'MANUAL',
    count: agentSlots.length,
    coordinatorProvider: coordinator.spec.provider,
    coordinatorModelId: coordinator.spec.modelId,
    coordinatorEffect: coordinator.spec.effect,
    agentSlots,
    ...(wireApproval !== undefined ? { approvalMode: wireApproval } : {}),
    ...(approvalMode !== undefined ? { permissions: resolveDagRunExecutionPermissions(approvalMode) } : {}),
    defaultWorktreePath: worktree.length > 0 ? worktree : '.',
  };
}

/** Dispatches a multi-team collaboration DAG run coordinated by the Organization Orchestrator. */
export async function launchOrganizationCollaborationDag(
  params: LaunchOrganizationCollaborationDagParams,
): Promise<LaunchDagRunResponse> {
  const workspaceId = parseWorkspaceId(params.workspaceId);
  const payload = buildOrganizationCollaborationDagRequest(params);
  return params.client.launchDagRun(workspaceId, payload, params.signal);
}
