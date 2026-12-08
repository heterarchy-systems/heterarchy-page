import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  NativeOrganizationLedger,
  NativeTeamLeadershipBasis,
} from '../../api/nativeOrganizationTypes';
import { TW_CARD, TW_SUB_CARD } from '../../styles/twTokens';
import type { AgentProfileView } from '../types/uiModels';
import { formatDateTime, isRetiredTeam, resolveProfileName } from './organizationLedgerUi';

export interface OrganizationLeadershipTabProps {
  readonly ledger: NativeOrganizationLedger;
  readonly profiles: readonly AgentProfileView[];
}

const BASIS_KEYS = {
  CREATED: 'organization.leadership.basisCreated',
  MERIT_SELECTED: 'organization.leadership.basisMeritSelected',
  RECALLED: 'organization.leadership.basisRecalled',
  SUCCESSOR: 'organization.leadership.basisSuccessor',
  VACATED: 'organization.leadership.basisVacated',
} as const satisfies Record<NativeTeamLeadershipBasis, string>;

/** Read-only leadership view: the Orchestrator and how each team's leadership came about. */
export function OrganizationLeadershipTab({ ledger, profiles }: OrganizationLeadershipTabProps): ReactElement {
  const { t } = useTranslation();
  const { orchestrator } = ledger.organization;

  return (
    <section aria-label={t('organization.leadership.aria')} className="space-y-4">
      <div className={`${TW_CARD} p-5 space-y-1`}>
        <h3 className="text-[11px] font-medium text-[var(--muted-foreground)]">
          {t('organization.leadership.orchestratorTitle')}
        </h3>
        <div className="text-sm font-semibold text-[var(--foreground)]">
          {resolveProfileName(profiles, orchestrator.profileId, orchestrator.displayName)}
        </div>
        <p className="text-xs text-[var(--muted-foreground)]">{t('organization.leadership.orchestratorBody')}</p>
      </div>

      <div className={`${TW_CARD} p-5 space-y-3`}>
        <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('organization.leadership.teamsTitle')}</h3>
        {ledger.teams.length === 0 ? (
          <p className="text-xs text-[var(--muted-foreground)]">{t('organization.leadership.noTeams')}</p>
        ) : (
          <ul className="space-y-2">
            {ledger.teams.map((entry) => {
              const { team, leadership, members } = entry;
              const leader = members.find((m) => m.participationId === leadership.leaderParticipationId);
              const stateText =
                leadership.state === 'LEADERLESS'
                  ? t('organization.team.leaderless')
                  : t('organization.team.ledBy', {
                      name: resolveProfileName(profiles, leadership.leaderProfileId, leader?.displayName ?? null),
                    });
              return (
                <li key={team.teamId} data-testid={`org-leadership-${team.teamId}`} className={`${TW_SUB_CARD} px-3.5 py-3 space-y-1`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--foreground)]">{team.name}</span>
                    {isRetiredTeam(entry) ? (
                      <span className="text-[11px] text-[var(--muted-foreground)]">
                        {t('organization.team.stateRetired')}
                      </span>
                    ) : null}
                  </div>
                  <div className="text-xs text-[var(--foreground)]">{stateText}</div>
                  <div className="text-[11px] text-[var(--muted-foreground)]">
                    {`${t(BASIS_KEYS[leadership.basis])} ${t('organization.leadership.updated', {
                      time: formatDateTime(leadership.updatedAtMs),
                    })}`}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
