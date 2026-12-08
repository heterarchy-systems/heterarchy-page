import type {
  NativeOrganizationLedger,
  NativeOrganizationTeam,
  NativeTeamLeadership,
} from '../../../api/nativeOrganizationTypes';
import type { MissionPlan, OrganizationMission } from '../../../api/organizationMissionTypes';
import type { ParticipantNamer } from './missionPeople';
import type { MissionPhase } from './missionPhase';
import type { TeamMissionActions } from './useTeamMissions';

/** Everything a mission section needs to render and act, resolved once by the panel. */
export interface MissionView {
  readonly ledger: NativeOrganizationLedger;
  readonly entry: NativeOrganizationTeam;
  readonly mission: OrganizationMission;
  readonly leadership: NativeTeamLeadership;
  readonly nameOf: ParticipantNamer;
  readonly nowMs: number;
  readonly phase: MissionPhase;
  /** False when the organization is archived or the team retired. */
  readonly editable: boolean;
  readonly actions: TeamMissionActions;
}

/** A mission view whose plan has started (work, review, decision, or closed after a start). */
export interface StartedMissionView extends MissionView {
  readonly plan: MissionPlan;
}
