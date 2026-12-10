/** Wire fixtures for native Organization contract tests (contract organization-slice1 v1.1). */

export const ORG_ID = '0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a';
export const TEAM_ID = '1b1b1b1b-1b1b-4b1b-8b1b-1b1b1b1b1b1b';
export const ORCH_PROFILE_ID = '2c2c2c2c-2c2c-4c2c-8c2c-2c2c2c2c2c2c';
export const ORCH_PARTICIPATION_ID = '3d3d3d3d-3d3d-4d3d-8d3d-3d3d3d3d3d3d';
export const MEMBER_A_PROFILE_ID = '4e4e4e4e-4e4e-4e4e-8e4e-4e4e4e4e4e4e';
export const MEMBER_B_PROFILE_ID = '5f5f5f5f-5f5f-4f5f-8f5f-5f5f5f5f5f5f';
export const MEMBER_A_PARTICIPATION_ID = '6a6a6a6a-6a6a-4a6a-8a6a-6a6a6a6a6a6a';
export const MEMBER_B_PARTICIPATION_ID = '7b7b7b7b-7b7b-4b7b-8b7b-7b7b7b7b7b7b';
export const PROJECT_ID = '8d8d8d8d-8d8d-4d8d-8d8d-8d8d8d8d8d8d';
/** The project's orchestration workspace (`adopted ?? project_id`); here it differs from the project id. */
export const PROJECT_WORKSPACE_ID = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e9e';

type Wire = Record<string, unknown>;

export function organizationWire(overrides: Wire = {}): Wire {
  return {
    organizationId: ORG_ID,
    displayName: 'Platform',
    purpose: 'Run the platform',
    state: 'ACTIVE',
    revision: 1,
    workspaceId: PROJECT_WORKSPACE_ID,
    orchestrator: { profileId: ORCH_PROFILE_ID, participationId: ORCH_PARTICIPATION_ID, displayName: 'Astra' },
    createdAtMs: 1_000,
    updatedAtMs: 1_000,
    ...overrides,
  };
}

/** G1 body: the project's organization (or none) and its activity counts. */
export function projectOrganizationWire(organization: Wire | null = organizationWire()): Wire {
  return {
    projectId: PROJECT_ID,
    workspaceId: PROJECT_WORKSPACE_ID,
    organization,
    activity:
      organization === null ? null : { runningRuns: 0, openMissions: 0, openGovernance: 0, dispatchedTurns: 0 },
  };
}

export function capacityWire(overrides: Wire = {}): Wire {
  return { teamsUsed: 1, teamsLimit: 4, agentsUsed: 3, agentsLimit: 24, teamMembersLimit: 8, ...overrides };
}

export function memberWire(profileId: string, participationId: string, displayName: string, role: string | null): Wire {
  return {
    workspaceId: ORG_ID,
    teamId: TEAM_ID,
    participationId,
    profileId,
    displayName,
    role,
    state: 'joined',
    revision: 1,
    joinedAtMs: 2_000,
    leftAtMs: null,
  };
}

export function organizationTeamWire(overrides: { team?: Wire; entry?: Wire } = {}): Wire {
  return {
    team: {
      teamId: TEAM_ID,
      workspaceId: ORG_ID,
      name: 'Review team',
      purpose: 'Review contracts',
      state: 'active',
      revision: 3,
      createdBy: {
        key: 'operator',
        displayName: 'Operator',
        participationId: null,
        profileId: null,
        participantId: null,
        sessionId: null,
      },
      createdAtMs: 2_000,
      updatedAtMs: 2_000,
      formedAtMs: 2_000,
      ...overrides.team,
    },
    maxMembers: 4,
    leadership: {
      state: 'LEADERLESS',
      leaderParticipationId: null,
      leaderProfileId: null,
      revision: 1,
      basis: 'CREATED',
      updatedAtMs: 2_000,
    },
    members: [
      memberWire(MEMBER_A_PROFILE_ID, MEMBER_A_PARTICIPATION_ID, 'Sol', 'Reviewer'),
      memberWire(MEMBER_B_PROFILE_ID, MEMBER_B_PARTICIPATION_ID, 'Luna', null),
    ],
    ...overrides.entry,
  };
}

export function ledgerWire(overrides: { organization?: Wire; capacity?: Wire; teams?: unknown[] } = {}): Wire {
  return {
    organization: organizationWire(overrides.organization),
    capacity: capacityWire(overrides.capacity),
    teams: overrides.teams ?? [organizationTeamWire()],
  };
}

export function teamMutationWire(team: Wire = organizationTeamWire()): Wire {
  return { team, capacity: capacityWire(), replayed: false };
}
