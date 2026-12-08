import type {
  NativeOrganizationLedger,
  NativeOrganizationTeam,
  NativeTeamLeadership,
} from '../../../api/nativeOrganizationTypes';
import type { MissionObligation, MissionPlan } from '../../../api/organizationMissionTypes';
import type { AgentProfileView } from '../../types/uiModels';
import { resolveMemberName, resolveProfileName } from '../organizationLedgerUi';

/** Resolves a participation (or, failing that, its profile) to a display name. */
export type ParticipantNamer = (participationId: string, profileId?: string | null) => string;

export function participantNamer(
  ledger: NativeOrganizationLedger,
  profiles: readonly AgentProfileView[],
): ParticipantNamer {
  const names = new Map<string, string>();
  const { orchestrator } = ledger.organization;
  names.set(orchestrator.participationId, resolveProfileName(profiles, orchestrator.profileId, orchestrator.displayName));
  for (const entry of ledger.teams) {
    for (const member of entry.members) names.set(member.participationId, resolveMemberName(profiles, member));
  }
  return (participationId, profileId = null) =>
    names.get(participationId) ?? resolveProfileName(profiles, profileId, null);
}

/** Members a plan can assign work to: the team's currently joined members. */
export function assignableMembers(entry: NativeOrganizationTeam): readonly { id: string; profileId: string | null }[] {
  return entry.members.map((member) => ({ id: member.participationId, profileId: member.profileId }));
}

/** Leader candidates may be chosen only on a team that has never had a leader. */
export function candidatesAllowed(leadership: NativeTeamLeadership): boolean {
  return leadership.state === 'LEADERLESS' && leadership.basis === 'CREATED';
}

export interface VerifierOption {
  readonly participationId: string;
  readonly orchestrator: boolean;
}

/**
 * Who may verify an obligation: the Orchestrator (listed first, the default) or any joined member of a team
 * in this organization, except the assignee and, when the plan has candidates, any candidate.
 */
export function verifierOptions(
  ledger: NativeOrganizationLedger,
  plan: MissionPlan,
  obligation: MissionObligation,
): readonly VerifierOption[] {
  const excluded = new Set<string>([obligation.assigneeParticipationId]);
  for (const candidate of plan.candidates) excluded.add(candidate.participationId);
  const options: VerifierOption[] = [
    { participationId: ledger.organization.orchestrator.participationId, orchestrator: true },
  ];
  const seen = new Set<string>(options.map((option) => option.participationId));
  for (const entry of ledger.teams) {
    for (const member of entry.members) {
      if (excluded.has(member.participationId) || seen.has(member.participationId)) continue;
      seen.add(member.participationId);
      options.push({ participationId: member.participationId, orchestrator: false });
    }
  }
  return options;
}

export interface MemberObligations {
  readonly participationId: string;
  readonly profileId: string;
  readonly obligations: readonly MissionObligation[];
}

/** Obligations grouped by member, in the order members first appear in the plan. */
export function groupObligationsByMember(plan: MissionPlan): readonly MemberObligations[] {
  const groups = new Map<string, { profileId: string; obligations: MissionObligation[] }>();
  for (const obligation of plan.obligations) {
    const group = groups.get(obligation.assigneeParticipationId);
    if (group === undefined) {
      groups.set(obligation.assigneeParticipationId, {
        profileId: obligation.assigneeProfileId,
        obligations: [obligation],
      });
    } else {
      group.obligations.push(obligation);
    }
  }
  return [...groups].map(([participationId, group]) => ({ participationId, ...group }));
}

/** Candidates who have not declined: the set the operator confirms when anyone declined. */
export function remainingCandidateIds(plan: MissionPlan): readonly string[] | null {
  const declined = plan.candidates.some((candidate) => candidate.effectiveResponse === 'DECLINED');
  if (!declined) return null;
  return plan.candidates
    .filter((candidate) => candidate.effectiveResponse !== 'DECLINED')
    .map((candidate) => candidate.participationId);
}

export function isTeamMember(entry: NativeOrganizationTeam, participationId: string): boolean {
  return entry.members.some((member) => member.participationId === participationId);
}
