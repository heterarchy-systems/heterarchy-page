import {
  IdentityParseError,
  createRequestId,
  parseWorkspaceId,
  type WorkspaceId,
} from '../../shared/ids';
import type { GatewayClient } from './gatewayClient';
import type {
  OperatorLeadershipMutationResponse,
  OrganizationLedgerSnapshot,
  OrganizationReviewHistoryPage,
  OrganizationTeamLedgerView,
  OrganizationTeamMemberRecord,
  OrganizationTeamMemberView,
  OrganizationTeamRecord,
  OrganizationWorkspaceScope,
  RetireOrganizationTeamResponse,
  WorkCreditSubjectScore,
} from './organizationLedgerTypes';
import type { RegisteredWorkspaceScope } from './types';

export const ORGANIZATION_TEAMS_PAGE_LIMIT = 64;
export const ORGANIZATION_MEMBERS_PAGE_LIMIT = 64;
export const ORGANIZATION_LEADERSHIP_HISTORY_LIMIT = 32;

const EMPTY_REVIEW_HISTORY: OrganizationReviewHistoryPage = {
  entries: [],
  nextCursor: null,
};

export interface OrganizationProfileDecoration {
  readonly profileId: string;
  readonly displayName: string;
  readonly preferredModel: string | null;
}

export interface LoadOrganizationLedgerParams {
  readonly client: GatewayClient;
  readonly workspaceId: string | null;
  readonly profiles?: readonly OrganizationProfileDecoration[] | undefined;
  readonly signal?: AbortSignal | undefined;
  readonly nowMs?: (() => number) | undefined;
}

export function tryParseCanonicalWorkspaceId(workspaceId: string | null): WorkspaceId | null {
  if (workspaceId === null || workspaceId.trim().length === 0) {
    return null;
  }
  try {
    return parseWorkspaceId(workspaceId.trim(), 'WorkspaceId');
  } catch (error: unknown) {
    if (error instanceof IdentityParseError) {
      return null;
    }
    throw error;
  }
}

export function createEmptyOrganizationLedger(
  workspaceId: string | null,
  workspaceCanonical: boolean,
  loadedAtMs = Date.now(),
): OrganizationLedgerSnapshot {
  return {
    workspaceId,
    workspaceCanonical,
    teams: [],
    teamsTruncated: false,
    workspaceLeadership: null,
    workspaceReviewHistory: EMPTY_REVIEW_HISTORY,
    workspaceWorkCredits: null,
    loadedAtMs,
  };
}

export function toOrganizationWorkspaceScope(
  scope: RegisteredWorkspaceScope,
): OrganizationWorkspaceScope {
  return {
    workspaceId: scope.workspaceId,
    locationId: scope.locationId,
    locationRevision: scope.locationRevision,
    workspaceRevision: scope.workspaceRevision,
    locator: scope.locator,
  };
}

export async function resolveActiveOrganizationWorkspaceScope(
  client: GatewayClient,
  workspaceId: WorkspaceId,
  cachedScope?: RegisteredWorkspaceScope | null,
  signal?: AbortSignal,
): Promise<OrganizationWorkspaceScope | null> {
  if (cachedScope !== null && cachedScope !== undefined && cachedScope.active) {
    if (cachedScope.workspaceId === workspaceId) {
      return toOrganizationWorkspaceScope(cachedScope);
    }
  }
  const scopes = await client.listWorkspaceScopes(signal);
  const activeMatches = scopes.filter(
    (entry) => entry.active && entry.workspaceId === workspaceId,
  );
  if (activeMatches.length !== 1) {
    return null;
  }
  const matched = activeMatches[0];
  return matched !== undefined ? toOrganizationWorkspaceScope(matched) : null;
}

function buildProfileMap(
  profiles: readonly OrganizationProfileDecoration[] | undefined,
): ReadonlyMap<string, OrganizationProfileDecoration> {
  const map = new Map<string, OrganizationProfileDecoration>();
  if (profiles === undefined) {
    return map;
  }
  for (const profile of profiles) {
    map.set(profile.profileId, profile);
  }
  return map;
}

function shortIdentityLabel(prefix: string, id: string): string {
  return `${prefix} ${id.slice(0, 8)}`;
}

export function resolveWorkCreditSubjectLabel(
  subject: WorkCreditSubjectScore,
  profilesById: ReadonlyMap<string, OrganizationProfileDecoration>,
): string {
  if (subject.profileId !== null) {
    const profile = profilesById.get(subject.profileId);
    if (profile !== undefined && profile.displayName.trim().length > 0) {
      return profile.displayName;
    }
  }
  return shortIdentityLabel(subject.kind, subject.subjectId);
}

function decorateTeamMember(
  member: OrganizationTeamMemberRecord,
  profilesById: ReadonlyMap<string, OrganizationProfileDecoration>,
): OrganizationTeamMemberView {
  const matchedProfile =
    member.profileId !== null ? profilesById.get(member.profileId) : undefined;
  const displayName =
    matchedProfile !== undefined && matchedProfile.displayName.trim().length > 0
      ? matchedProfile.displayName
      : member.profileId !== null
        ? shortIdentityLabel('Profile', member.profileId)
        : shortIdentityLabel('Member', member.participationId);
  return {
    ...member,
    displayName,
    preferredModel: matchedProfile?.preferredModel ?? null,
  };
}

function isMemberActive(member: OrganizationTeamMemberRecord): boolean {
  return member.leftAtMs === null && member.state.toLowerCase() === 'active';
}

async function loadTeamLedgerEntry(
  client: GatewayClient,
  workspaceId: WorkspaceId,
  team: OrganizationTeamRecord,
  profilesById: ReadonlyMap<string, OrganizationProfileDecoration>,
  signal?: AbortSignal,
): Promise<OrganizationTeamLedgerView> {
  const [membersPage, leadershipView, workCredits] = await Promise.all([
    client.listOrganizationTeamMembers(
      workspaceId,
      team.teamId,
      ORGANIZATION_MEMBERS_PAGE_LIMIT,
      signal,
    ),
    client.getOrganizationLeadership(
      workspaceId,
      { teamId: team.teamId, limit: ORGANIZATION_LEADERSHIP_HISTORY_LIMIT },
      signal,
    ),
    client.getTeamWorkCreditScores(workspaceId, team.teamId, undefined, signal),
  ]);
  const decoratedMembers = membersPage.items.map((member) =>
    decorateTeamMember(member, profilesById),
  );
  return {
    team,
    members: decoratedMembers,
    activeMembers: decoratedMembers.filter(isMemberActive),
    membersTruncated: membersPage.truncated,
    leadership: leadershipView.leadership,
    reviewHistory: leadershipView.reviewHistory,
    workCredits,
  };
}

/**
 * Loads the authoritative Organization ledger (teams, members, leadership, review history,
 * and WorkCredit snapshots) for a workspace. Returns an explicit empty non-canonical ledger
 * without hitting UUID-only endpoints when `workspaceId` is unselected or a local draft.
 */
export async function loadOrganizationLedger({
  client,
  workspaceId,
  profiles,
  signal,
  nowMs = Date.now,
}: LoadOrganizationLedgerParams): Promise<OrganizationLedgerSnapshot> {
  const canonicalWorkspaceId = tryParseCanonicalWorkspaceId(workspaceId);
  if (canonicalWorkspaceId === null) {
    return createEmptyOrganizationLedger(workspaceId, false, nowMs());
  }

  const [teamsPage, workspaceLeadershipView, workspaceWorkCredits] = await Promise.all([
    client.listOrganizationTeams(canonicalWorkspaceId, ORGANIZATION_TEAMS_PAGE_LIMIT, signal),
    client.getOrganizationLeadership(
      canonicalWorkspaceId,
      { limit: ORGANIZATION_LEADERSHIP_HISTORY_LIMIT },
      signal,
    ),
    client.getWorkspaceWorkCreditScores(canonicalWorkspaceId, undefined, signal),
  ]);

  if (signal?.aborted === true) {
    return createEmptyOrganizationLedger(canonicalWorkspaceId, true, nowMs());
  }

  const profilesById = buildProfileMap(profiles);
  const teamEntries = await Promise.all(
    teamsPage.items.map((team) =>
      loadTeamLedgerEntry(client, canonicalWorkspaceId, team, profilesById, signal),
    ),
  );

  return {
    workspaceId: canonicalWorkspaceId,
    workspaceCanonical: true,
    teams: teamEntries,
    teamsTruncated: teamsPage.truncated,
    workspaceLeadership: workspaceLeadershipView.leadership,
    workspaceReviewHistory: workspaceLeadershipView.reviewHistory,
    workspaceWorkCredits,
    loadedAtMs: nowMs(),
  };
}

export async function retireOrganizationTeamWithScope(params: {
  readonly client: GatewayClient;
  readonly workspaceId: string | null;
  readonly cachedScope?: RegisteredWorkspaceScope | null | undefined;
  readonly teamId: string;
  readonly expectedTeamRevision: number;
  readonly signal?: AbortSignal | undefined;
}): Promise<RetireOrganizationTeamResponse> {
  const canonicalWorkspaceId = tryParseCanonicalWorkspaceId(params.workspaceId);
  if (canonicalWorkspaceId === null) {
    throw new Error('Select a registered workspace before retiring a team.');
  }
  const scope = await resolveActiveOrganizationWorkspaceScope(
    params.client,
    canonicalWorkspaceId,
    params.cachedScope,
    params.signal,
  );
  if (scope === null) {
    throw new Error('Active Forge workspace scope is required to retire a team.');
  }
  return params.client.retireOrganizationTeam(
    canonicalWorkspaceId,
    params.teamId,
    {
      scope,
      requestId: createRequestId(),
      teamId: params.teamId,
      expectedTeamRevision: params.expectedTeamRevision,
    },
    params.signal,
  );
}

export async function runOperatorLeadershipRecovery(params: {
  readonly client: GatewayClient;
  readonly workspaceId: string | null;
  readonly cachedScope?: RegisteredWorkspaceScope | null | undefined;
  readonly teamId: string | null;
  readonly expectedLeadershipRevision: number;
  readonly action: 'failover' | 'vacate';
  readonly signal?: AbortSignal | undefined;
}): Promise<OperatorLeadershipMutationResponse> {
  const canonicalWorkspaceId = tryParseCanonicalWorkspaceId(params.workspaceId);
  if (canonicalWorkspaceId === null) {
    throw new Error('Select a registered workspace before updating leadership.');
  }
  const scope =
    params.cachedScope !== undefined &&
    params.cachedScope !== null &&
    params.cachedScope.active &&
    params.cachedScope.workspaceId === canonicalWorkspaceId
      ? toOrganizationWorkspaceScope(params.cachedScope)
      : null;
  const body = {
    ...(scope !== null ? { scope } : {}),
    ...(params.teamId !== null ? { teamId: params.teamId } : {}),
    expectedLeadershipRevision: params.expectedLeadershipRevision,
  };
  return params.action === 'failover'
    ? params.client.failoverOrganizationLeadership(canonicalWorkspaceId, body, params.signal)
    : params.client.vacateOrganizationLeadership(canonicalWorkspaceId, body, params.signal);
}
