import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  NativeOrganizationLedger,
  NativeOrganizationTeam,
  NativeTeamLeadershipBasis,
} from '../../api/nativeOrganizationTypes';
import type { UpdateProfileConfigRequest } from '../../api/types';
import { TW_CARD, TW_SUB_CARD } from '../../styles/twTokens';
import type { AgentProfileView } from '../types/uiModels';
import { OrchestratorModelInlineEditor } from './organization/OrchestratorModelInlineEditor';
import { OrganizationModelPill } from './organization/OrganizationModelPill';
import {
  resolveMemberModelBadge,
  resolveProfileModelBadge,
} from './organization/organizationModelBadges';
import { formatDateTime, isRetiredTeam, resolveProfileName } from './organizationLedgerUi';
import { normalizePersonaSkillId, resolveMemberPersonaSkillId } from './personaSkillOptions';

export interface OrganizationLeadershipTabProps {
  readonly ledger: NativeOrganizationLedger;
  readonly profiles: readonly AgentProfileView[];
  readonly readOnly?: boolean | undefined;
  readonly onUpdateProfile?:
    | ((profileId: string, req: UpdateProfileConfigRequest) => void | Promise<void>)
    | undefined;
}

const BASIS_KEYS = {
  CREATED: 'organization.leadership.basisCreated',
  MERIT_SELECTED: 'organization.leadership.basisMeritSelected',
  RECALLED: 'organization.leadership.basisRecalled',
  SUCCESSOR: 'organization.leadership.basisSuccessor',
  VACATED: 'organization.leadership.basisVacated',
} as const satisfies Record<NativeTeamLeadershipBasis, string>;

function resolveTeamLeaderMeta(
  entry: NativeOrganizationTeam,
  profiles: readonly AgentProfileView[],
): {
  readonly leaderName: string | null;
  readonly badge: ReturnType<typeof resolveProfileModelBadge> | null;
  readonly persona: string | null;
} {
  const { leadership, members } = entry;
  if (leadership.state === 'LEADERLESS') {
    return { leaderName: null, badge: null, persona: null };
  }
  const leader = members.find((m) => m.participationId === leadership.leaderParticipationId);
  const profile =
    leadership.leaderProfileId !== null
      ? profiles.find((p) => p.profileId === leadership.leaderProfileId)
      : undefined;
  const leaderName = resolveProfileName(
    profiles,
    leadership.leaderProfileId,
    leader?.displayName ?? null,
  );
  const badge =
    profile !== undefined
      ? resolveProfileModelBadge(profile)
      : leader !== undefined
        ? resolveMemberModelBadge(leader, profiles)
        : null;
  const persona =
    leader !== undefined
      ? resolveMemberPersonaSkillId(leader, profiles)
      : normalizePersonaSkillId(profile?.personaSkillId);
  return { leaderName, badge, persona };
}

function LeadershipTeamRow({
  entry,
  profiles,
}: {
  readonly entry: NativeOrganizationTeam;
  readonly profiles: readonly AgentProfileView[];
}): ReactElement {
  const { t } = useTranslation();
  const { team, leadership } = entry;
  const { leaderName, badge, persona } = resolveTeamLeaderMeta(entry, profiles);
  const stateText =
    leaderName !== null
      ? t('organization.team.ledBy', { name: leaderName })
      : t('organization.team.leaderless');

  return (
    <li
      data-testid={`org-leadership-${team.teamId}`}
      className={`${TW_SUB_CARD} px-3.5 py-3 space-y-1.5`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[var(--foreground)]">{team.name}</span>
        {isRetiredTeam(entry) ? (
          <span className="text-[11px] text-[var(--muted-foreground)]">
            {t('organization.team.stateRetired')}
          </span>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-[var(--foreground)]">{stateText}</span>
        {badge !== null ? <OrganizationModelPill badge={badge} /> : null}
        {persona !== null ? (
          <span className="px-2 py-0.5 rounded-full bg-[var(--link-soft)] font-mono text-[11px] font-medium text-[var(--link)]">
            {persona}
          </span>
        ) : null}
      </div>
      <div className="text-[11px] text-[var(--muted-foreground)]">
        {`${t(BASIS_KEYS[leadership.basis])} ${t('organization.leadership.updated', {
          time: formatDateTime(leadership.updatedAtMs),
        })}`}
      </div>
    </li>
  );
}

/** Read-only leadership view: the Orchestrator and how each team's leadership came about. */
export function OrganizationLeadershipTab({
  ledger,
  profiles,
  readOnly = false,
  onUpdateProfile,
}: OrganizationLeadershipTabProps): ReactElement {
  const { t } = useTranslation();
  const { orchestrator } = ledger.organization;
  const orchestratorProfile = profiles.find((p) => p.profileId === orchestrator.profileId);
  const orchestratorBadge = resolveProfileModelBadge(orchestratorProfile);
  const orchestratorPersona = normalizePersonaSkillId(orchestratorProfile?.personaSkillId);
  const orchestratorName = resolveProfileName(
    profiles,
    orchestrator.profileId,
    orchestrator.displayName,
  );

  return (
    <section aria-label={t('organization.leadership.aria')} className="space-y-4">
      <div className={`${TW_CARD} p-5 space-y-1.5`}>
        <h3 className="text-[11px] font-medium text-[var(--muted-foreground)]">
          {t('organization.leadership.orchestratorTitle')}
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-[var(--foreground)]">
            {orchestratorName}
          </span>
          <OrganizationModelPill badge={orchestratorBadge} />
          <OrchestratorModelInlineEditor
            profile={orchestratorProfile}
            orchestratorName={orchestratorName}
            readOnly={readOnly}
            testIdPrefix="org-leadership-orchestrator-model"
            onUpdateProfile={onUpdateProfile}
          />
          {orchestratorPersona !== null ? (
            <span className="px-2 py-0.5 rounded-full bg-[var(--link-soft)] font-mono text-[11px] font-medium text-[var(--link)]">
              {orchestratorPersona}
            </span>
          ) : null}
        </div>
        <p className="text-xs text-[var(--muted-foreground)]">{t('organization.leadership.orchestratorBody')}</p>
      </div>

      <div className={`${TW_CARD} p-5 space-y-3`}>
        <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('organization.leadership.teamsTitle')}</h3>
        {ledger.teams.length === 0 ? (
          <p className="text-xs text-[var(--muted-foreground)]">{t('organization.leadership.noTeams')}</p>
        ) : (
          <ul className="space-y-2">
            {ledger.teams.map((entry) => (
              <LeadershipTeamRow key={entry.team.teamId} entry={entry} profiles={profiles} />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
