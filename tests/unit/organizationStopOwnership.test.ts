import { describe, expect, it } from 'vitest';
import type { NativeOrganizationLedger } from '../../src/renderer/api/nativeOrganizationTypes';
import { tryParseWorkspaceId } from '../../src/renderer/api/snapshotOutputHelpers';
import {
  countOwnedOrganizationStopTargets,
  hasOwnedOpenTeamRun,
} from '../../src/renderer/components/center/organization/useOrganizationStopActions';
import type {
  OrganizationCollaborationGraph,
  TeamActiveTaskSummary,
  TeamFolderActivityProjection,
} from '../../src/renderer/components/center/organization/organizationViewContracts';
import type { WorkspaceId } from '../../src/shared/ids';

const OWNER_TEAM_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const EXTERNAL_TEAM_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ORGANIZATION_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const WORKSPACE_ID: WorkspaceId = (() => {
  const result = tryParseWorkspaceId('dddddddd-dddd-4ddd-8ddd-dddddddddddd');
  if (result === null) throw new Error('Test workspace id must be valid');
  return result;
})();

function task(dagRunId: string, ownerTeamId: string | null): TeamActiveTaskSummary {
  return {
    dagRunId,
    ownerTeamId,
    ownerOrganizationId: null,
    title: 'Task',
    runState: 'ACTIVE',
    isLive: true,
    turnsUsed: 1,
    maxTurns: 5,
    completedMemberCount: 0,
    totalParticipatingCount: 1,
  };
}

function ledger(): NativeOrganizationLedger {
  return {
    organization: {
      organizationId: ORGANIZATION_ID,
      displayName: 'Example organization',
      purpose: 'Test stop ownership',
      state: 'ACTIVE',
      revision: 1,
      orchestrator: { profileId: 'profile', participationId: 'owner', displayName: null },
      workspaceId: WORKSPACE_ID,
      createdAtMs: 1,
      updatedAtMs: 1,
    },
    capacity: { teamsUsed: 1, teamsLimit: 4, agentsUsed: 2, agentsLimit: 8, teamMembersLimit: 8 },
    teams: [{
      team: {
        teamId: OWNER_TEAM_ID,
        workspaceId: WORKSPACE_ID,
        name: 'Owner team',
        purpose: 'Owns the run',
        state: 'active',
        revision: 1,
        createdBy: {
          key: 'owner',
          displayName: 'Owner',
          participationId: 'owner',
          profileId: null,
          participantId: null,
          sessionId: null,
        },
        createdAtMs: 1,
        updatedAtMs: 1,
        formedAtMs: 1,
      },
      maxMembers: 8,
      leadership: {
        state: 'ACTIVE',
        leaderParticipationId: 'owner',
        leaderProfileId: null,
        revision: 1,
        basis: 'CREATED',
        updatedAtMs: 1,
      },
      members: [],
    }],
  };
}

describe('organization stop ownership', () => {
  it('does not expose a stop action to a team that only participates in another team’s run', () => {
    const ownedRun = task('run-owned', OWNER_TEAM_ID);
    const activity: TeamFolderActivityProjection = {
      activeMission: null,
      status: 'working',
      workingCount: 1,
      modelMix: [],
      currentTask: ownedRun,
      recentTasks: [ownedRun],
      members: [],
    };

    expect(hasOwnedOpenTeamRun(activity, EXTERNAL_TEAM_ID)).toBe(false);
    expect(hasOwnedOpenTeamRun(activity, OWNER_TEAM_ID)).toBe(true);
  });

  it('counts unique open owner runs and excludes external participation from stop targets', () => {
    const ownedRun = task('run-owned', OWNER_TEAM_ID);
    const externalRun = task('run-external', EXTERNAL_TEAM_ID);
    const activity: TeamFolderActivityProjection = {
      activeMission: null,
      status: 'working',
      workingCount: 1,
      modelMix: [],
      currentTask: ownedRun,
      recentTasks: [ownedRun, externalRun],
      members: [],
    };
    const graph: OrganizationCollaborationGraph = {
      units: [],
      edges: [],
      exchanges: [],
      availableRuns: [ownedRun, externalRun],
      selectedRunId: null,
    };

    expect(countOwnedOrganizationStopTargets({
      ledger: ledger(),
      teamsById: new Map([[OWNER_TEAM_ID, activity]]),
      graph,
    })).toEqual({ runs: 1, schedules: 0 });
  });

  it('counts an active collab session when no individual runs are listed yet', () => {
    const graph: OrganizationCollaborationGraph = {
      units: [],
      edges: [],
      exchanges: [],
      availableRuns: [],
      selectedRunId: null,
      activeCollabSession: {
        collabSessionId: 'collab-active-1',
        title: 'Active collab',
        state: 'HUMAN_REVIEW',
        selectionMode: 'EXPLICIT_TEAMS',
        ceoFullDelegation: false,
        peerRejectionCount: 0,
        maxPeerRejectionRounds: 2,
        humanReviewReason: 'Needs review',
        delegatedReceiptsCount: 0,
      },
    };
    expect(countOwnedOrganizationStopTargets({
      ledger: ledger(),
      teamsById: new Map(),
      graph,
    })).toEqual({ runs: 1, schedules: 0 });
  });
});
