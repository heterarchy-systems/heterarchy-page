import type { TFunction } from 'i18next';
import type {
  NativeOrganizationCapacity,
  NativeOrganizationLedger,
  NativeOrganizationTeam,
  OrganizationTeamMemberRecord,
} from '../../api/nativeOrganizationTypes';
import {
  TEAM_ROLE_LABEL_MAX_CHARS,
  isSingleLine,
  nativeOrganizationFailureCode,
  type NativeOrganizationFailureCode,
} from '../../api/nativeOrganizationWire';
import type { AgentProfileView } from '../types/uiModels';

export function isRetiredTeam(entry: NativeOrganizationTeam): boolean {
  return entry.team.state === 'retired';
}

export function isActiveProfile(profile: AgentProfileView): boolean {
  return profile.lifecycleState.toUpperCase() !== 'RETIRED';
}

function shortId(id: string): string {
  return id.slice(0, 8);
}

/** Display name for a profile id: the live profile name, then a wire-provided name, then a short id. */
export function resolveProfileName(
  profiles: readonly AgentProfileView[],
  profileId: string | null,
  wireName: string | null,
): string {
  const profile = profileId !== null ? profiles.find((p) => p.profileId === profileId) : undefined;
  if (profile !== undefined && profile.displayName.trim().length > 0) return profile.displayName;
  if (wireName !== null && wireName.trim().length > 0) return wireName;
  return shortId(profileId ?? '');
}

export function resolveMemberName(
  profiles: readonly AgentProfileView[],
  member: OrganizationTeamMemberRecord,
): string {
  if (member.profileId === null) {
    return member.displayName ?? shortId(member.participationId);
  }
  return resolveProfileName(profiles, member.profileId, member.displayName);
}

/**
 * Debaters a scheduled discussion of this team would seat. The ACTIVE leader moderates and so is not a
 * debater; a team without an active leader is moderated by the Orchestrator, who is never a member.
 */
export function scheduledDiscussionDebaterCount(entry: NativeOrganizationTeam): number {
  const { leadership, members } = entry;
  if (leadership.state !== 'ACTIVE') return members.length;
  return members.filter((member) => member.profileId !== leadership.leaderProfileId).length;
}

/** A scheduled discussion is blocked by the gateway until it has at least this many debaters. */
export const SCHEDULED_DISCUSSION_MIN_DEBATERS = 2;

/** Profiles that already hold a home team in this organization (members of a non-retired team). */
export function homeTeamProfileIds(ledger: NativeOrganizationLedger): ReadonlySet<string> {
  const ids = new Set<string>();
  for (const entry of ledger.teams) {
    if (isRetiredTeam(entry)) continue;
    for (const member of entry.members) {
      if (member.profileId !== null) ids.add(member.profileId);
    }
  }
  return ids;
}

/** Agents the organization already counts toward its agent limit (Orchestrator and every member). */
export function countedAgentProfileIds(ledger: NativeOrganizationLedger): ReadonlySet<string> {
  const ids = new Set<string>([ledger.organization.orchestrator.profileId]);
  for (const entry of ledger.teams) {
    for (const member of entry.members) {
      if (member.profileId !== null) ids.add(member.profileId);
    }
  }
  return ids;
}

/** Profiles that may join a team in this organization: active, not the Orchestrator, no home team. */
export function eligibleMemberProfiles(
  ledger: NativeOrganizationLedger,
  profiles: readonly AgentProfileView[],
): readonly AgentProfileView[] {
  const taken = homeTeamProfileIds(ledger);
  const orchestratorId = ledger.organization.orchestrator.profileId;
  return profiles.filter(
    (profile) =>
      isActiveProfile(profile) && profile.profileId !== orchestratorId && !taken.has(profile.profileId),
  );
}

export function remainingAgentSlots(capacity: NativeOrganizationCapacity): number {
  return Math.max(0, capacity.agentsLimit - capacity.agentsUsed);
}

export type TeamCreateBlock = 'teamCap' | 'agentCap' | 'noProfiles';

export function teamCreateBlock(
  ledger: NativeOrganizationLedger,
  profiles: readonly AgentProfileView[],
): TeamCreateBlock | null {
  if (ledger.capacity.teamsUsed >= ledger.capacity.teamsLimit) return 'teamCap';
  const counted = countedAgentProfileIds(ledger);
  const eligible = eligibleMemberProfiles(ledger, profiles);
  const freeAgents = remainingAgentSlots(ledger.capacity);
  if (eligible.length < 2) return 'noProfiles';
  const alreadyCounted = eligible.filter((p) => counted.has(p.profileId)).length;
  const reachable = alreadyCounted + Math.min(freeAgents, eligible.length - alreadyCounted);
  if (reachable < 2) return 'agentCap';
  return null;
}

const FAILURE_MESSAGE_KEYS = {
  ORGANIZATION_NOT_FOUND: 'organization.errors.organizationNotFound',
  ORGANIZATION_SCOPE_CONFLICT: 'organization.errors.scopeConflict',
  REQUEST_ID_REUSED: 'organization.errors.requestIdReused',
  PROFILE_NOT_FOUND: 'organization.errors.profileNotFound',
  ORG_TEAM_CAP_REACHED: 'organization.errors.teamCapReached',
  ORG_AGENT_CAP_REACHED: 'organization.errors.agentCapReached',
  TEAM_MEMBER_CAP_REACHED: 'organization.errors.teamMemberCapReached',
  TEAM_MIN_MEMBERS: 'organization.errors.teamMinMembers',
  HOME_TEAM_CONFLICT: 'organization.errors.homeTeamConflict',
  ORCHESTRATOR_TEAM_MEMBERSHIP_FORBIDDEN: 'organization.errors.orchestratorMembership',
  STALE_TEAM_REVISION: 'organization.errors.staleTeamRevision',
  TEAM_NOT_ACTIVE: 'organization.errors.teamNotActive',
  TEAM_BUSY: 'organization.errors.teamBusy',
  ORGANIZATION_COORDINATOR_REQUIRED: 'organization.errors.coordinatorRequired',
  ORG_STAFFED_FORGE_SESSION_UNSUPPORTED: 'organization.errors.forgeSessionUnsupported',
  ORG_STAFFING_BIND_INCOMPLETE: 'organization.errors.staffingBindIncomplete',
  PROJECT_NOT_FOUND: 'organization.errors.projectNotFound',
  PROJECT_SCOPE_UNAVAILABLE: 'organization.errors.projectScopeUnavailable',
  PROJECT_WORKSPACE_SHARED: 'organization.errors.projectWorkspaceShared',
  WORKSPACE_SCOPE_NOT_ACTIVE: 'organization.errors.workspaceScopeNotActive',
  ORGANIZATION_PROJECT_MISMATCH: 'organization.errors.projectMismatch',
} as const satisfies Record<NativeOrganizationFailureCode, string>;

/** User-facing message for an organization failure: by its code, else the raw message. */
export function describeOrganizationError(t: TFunction, error: unknown): string {
  const code = nativeOrganizationFailureCode(error);
  if (code !== null) return t(FAILURE_MESSAGE_KEYS[code]);
  if (error instanceof Error && error.message.trim().length > 0) return error.message;
  return t('organization.errors.unknown');
}

export function formatDateTime(epochMs: number): string {
  return new Date(epochMs).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

/** Free-text role label: optional, one line, at most 64 characters. */
export function roleLabelValid(role: string): boolean {
  return role.length <= TEAM_ROLE_LABEL_MAX_CHARS && isSingleLine(role);
}

export function normalizedRoleLabel(role: string): string | null {
  const trimmed = role.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** The first active team, else the first team at all. */
export function defaultTeamId(ledger: NativeOrganizationLedger): string | null {
  const active = ledger.teams.find((entry) => !isRetiredTeam(entry)) ?? ledger.teams[0];
  return active?.team.teamId ?? null;
}
