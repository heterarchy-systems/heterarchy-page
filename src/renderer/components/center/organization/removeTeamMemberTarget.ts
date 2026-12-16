import type { NativeOrganizationTeam } from '../../../api/nativeOrganizationTypes';
import type { AgentProfileView } from '../../types/uiModels';
import { resolveMemberName } from '../organizationLedgerUi';
import { resolveMemberPersonaSkillId } from '../personaSkillOptions';
import { resolveMemberModelBadge } from './organizationModelBadges';
import type { ResolvedAgentModelBadge } from './organizationViewContracts';

export interface RemoveTeamMemberTarget {
  readonly participationId: string;
  readonly profileId: string | null;
  readonly displayName: string;
  readonly role: string | null;
  readonly personaSkillId: string | null;
  readonly isLeader: boolean;
  readonly modelBadge: ResolvedAgentModelBadge;
}

export function buildRemoveTargetFromTeamEntry(
  entry: NativeOrganizationTeam,
  profiles: readonly AgentProfileView[],
  participationId: string,
): RemoveTeamMemberTarget | null {
  const member = entry.members.find((m) => m.participationId === participationId);
  if (member === undefined) return null;
  return {
    participationId: member.participationId,
    profileId: member.profileId,
    displayName: resolveMemberName(profiles, member),
    role: member.role,
    personaSkillId: resolveMemberPersonaSkillId(member, profiles),
    isLeader:
      entry.leadership.state === 'ACTIVE' &&
      entry.leadership.leaderParticipationId === member.participationId,
    modelBadge: resolveMemberModelBadge(member, profiles),
  };
}
