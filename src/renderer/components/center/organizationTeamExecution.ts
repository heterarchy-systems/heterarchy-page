import type { DagRunLaunchAcceptance } from '../../api/types';
import type { NativeOrganizationLedger } from '../../api/nativeOrganizationTypes';
import type {
  DiscussionEffectsMap,
  DiscussionModelsMap,
} from './discussionRoundtableSeats';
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
  readonly workspaceId: string;
  readonly prompt: string;
  readonly memberCount: number;
  readonly launchAcceptance?: DagRunLaunchAcceptance | undefined;
}

export interface TeamDiscussionPreset {
  readonly teamId: string;
  readonly teamName: string;
  readonly models: DiscussionModelsMap;
  readonly effects: DiscussionEffectsMap;
  readonly goalPlaceholder?: string | undefined;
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
