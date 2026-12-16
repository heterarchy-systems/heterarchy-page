import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { NativeOrganizationTeam } from '../../api/nativeOrganizationTypes';
import { TEAM_SIZE_MIN } from '../../api/nativeOrganizationWire';
import { UserMinusIcon } from '../icons/MonolineIcons';
import type { AgentProfileView } from '../types/uiModels';
import { OrganizationModelPill } from './organization/OrganizationModelPill';
import { resolveMemberModelBadge } from './organization/organizationModelBadges';
import { resolveMemberName } from './organizationLedgerUi';
import { resolveMemberPersonaSkillId } from './personaSkillOptions';

export interface OrganizationTeamMemberListProps {
  readonly entry: NativeOrganizationTeam;
  readonly profiles: readonly AgentProfileView[];
  readonly editable: boolean;
  readonly busy: boolean;
  readonly onRemove: (participationId: string) => void;
}

/** Active members of one team, with role labels and the leader badge. */
export function OrganizationTeamMemberList({
  entry,
  profiles,
  editable,
  busy,
  onRemove,
}: OrganizationTeamMemberListProps): ReactElement {
  const { t } = useTranslation();
  const { team, members, leadership, maxMembers } = entry;
  const minMembersLocked = members.length <= TEAM_SIZE_MIN;
  const removeHint = minMembersLocked
    ? t('organization.team.removeMinMembersHint', { min: TEAM_SIZE_MIN })
    : undefined;
  return (
    <section className="space-y-1.5">
      <h4 className="text-[11px] font-medium text-[var(--muted-foreground)]">
        {t('organization.team.members', { count: members.length, max: maxMembers })}
      </h4>
      {members.length === 0 ? (
        <p className="text-xs text-[var(--muted-foreground)]">{t('organization.team.noMembers')}</p>
      ) : (
        <ul className="space-y-1.5">
          {members.map((member) => {
            const name = resolveMemberName(profiles, member);
            const personaSkillId = resolveMemberPersonaSkillId(member, profiles);
            const modelBadge = resolveMemberModelBadge(member, profiles);
            return (
              <li key={member.participationId} className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 rounded-2xl bg-[var(--secondary)]/35 px-3.5 py-2.5">
                <span className="text-xs font-semibold text-[var(--foreground)]">{name}</span>
                <OrganizationModelPill badge={modelBadge} />
                {member.role !== null && member.role.trim().length > 0 ? (
                  <span className="px-2 py-0.5 rounded-lg bg-[var(--background)]/80 text-xs text-[var(--muted-foreground)]">
                    {member.role}
                  </span>
                ) : null}
                {personaSkillId !== null ? (
                  <span
                    data-testid={`org-team-member-persona-${member.participationId}`}
                    className="px-2 py-0.5 rounded-full bg-[var(--link-soft)] font-mono text-xs font-medium text-[var(--link)]"
                  >
                    {personaSkillId}
                  </span>
                ) : null}
                {member.participationId === leadership.leaderParticipationId ? (
                  <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-[var(--secondary)] text-[var(--foreground)]">
                    {t('organization.team.leaderBadge')}
                  </span>
                ) : null}
                {editable ? (
                  <button
                    type="button"
                    data-testid={`org-request-remove-member-${member.participationId}`}
                    disabled={busy || minMembersLocked}
                    title={removeHint}
                    aria-label={t('organization.team.removeAria', { member: name, team: team.name })}
                    onClick={() => {
                      onRemove(member.participationId);
                    }}
                    className="ml-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs text-[var(--muted-foreground)] hover:bg-[var(--error-soft)] hover:text-[var(--error)] disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-[var(--muted-foreground)] transition-colors duration-150 cursor-pointer"
                  >
                    <UserMinusIcon className="w-3.5 h-3.5" />
                    <span>{t('organization.team.remove')}</span>
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
