import type { NativeTeamLeadership } from '../../../api/nativeOrganizationTypes';
import type { OrganizationMotion } from '../../../api/organizationGovernanceTypes';
import type { ParticipantNamer } from '../missions/missionPeople';
import type { TeamGovernanceActions } from './useTeamGovernance';

/** Everything a motion section needs to render and act, resolved once by the panel. */
export interface MotionView {
  readonly motion: OrganizationMotion;
  readonly leadership: NativeTeamLeadership;
  readonly nameOf: ParticipantNamer;
  readonly nowMs: number;
  /** The organization is active and the team not retired: votes can open and ballots be recorded. */
  readonly editable: boolean;
  /** The organization is active: an open vote can be closed, also on a retired team. */
  readonly closable: boolean;
  readonly actions: TeamGovernanceActions;
}
