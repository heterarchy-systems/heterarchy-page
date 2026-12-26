import type { DagRunLaunchAcceptance } from '../../api/types';
import type { NativeOrganizationLedger } from '../../api/nativeOrganizationTypes';
import { isRetiredTeam } from './organizationLedgerUi';

/** One team that can staff a DAG run, as offered by the composer team picker. */
export interface OrganizationTeamOption {
  readonly organizationId: string;
  readonly teamId: string;
  readonly name: string;
  readonly activeMemberCount: number;
  /** A native team is coordinated by its leader, or by the Orchestrator while it has none. */
  readonly launchable: boolean;
}

/** Team DAG launch request from an Organization team card. */
export interface TeamLaunchDagRequest {
  readonly organizationId: string;
  readonly teamId: string;
  readonly teamName: string;
  readonly prompt: string;
  readonly memberCount: number;
  readonly launchAcceptance?: DagRunLaunchAcceptance | undefined;
}

export interface OrganizationTeamActions {
  readonly addMember: (
    teamId: string,
    input: {
      readonly expectedTeamRevision: number;
      readonly profileId: string;
      readonly role: string | null;
      readonly personaSkillId?: string | null | undefined;
    },
  ) => Promise<void>;
  readonly removeMember: (
    teamId: string,
    input: { readonly expectedTeamRevision: number; readonly participationId: string },
  ) => Promise<void>;
  readonly retireTeam: (teamId: string, expectedTeamRevision: number) => Promise<void>;
  readonly deleteTeam?: ((teamId: string, expectedTeamRevision: number) => Promise<void>) | undefined;
  readonly launchTeamDag: (request: TeamLaunchDagRequest) => Promise<void>;
}

export function extractNativeTeamOptions(
  ledger: NativeOrganizationLedger | null,
): readonly OrganizationTeamOption[] {
  if (ledger === null || ledger.organization.state !== 'ACTIVE') {
    return [];
  }
  return ledger.teams
    .filter((entry) => !isRetiredTeam(entry))
    .map((entry) => ({
      organizationId: ledger.organization.organizationId,
      teamId: entry.team.teamId,
      name: entry.team.name,
      activeMemberCount: entry.members.length,
      launchable: entry.members.length > 0,
    }));
}

/** Teams a discussion handoff may target: only teams that can staff a run right now. */
export function launchableTeamOptions(
  teams: readonly OrganizationTeamOption[],
): readonly OrganizationTeamOption[] {
  return teams.filter((team) => team.launchable && team.activeMemberCount > 0);
}
