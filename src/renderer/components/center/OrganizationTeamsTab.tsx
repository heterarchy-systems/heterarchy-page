import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { NativeOrganizationLedger } from '../../api/nativeOrganizationTypes';
import type { ScheduledJobItem } from '../../api/types';
import { TW_BTN_PRIMARY, TW_CARD } from '../../styles/twTokens';
import { OrganizationHierarchyIcon, PlusIcon } from '../icons/MonolineIcons';
import type { AgentProfileView } from '../types/uiModels';
import { teamCreateBlock, type TeamCreateBlock } from './organizationLedgerUi';
import { OrganizationTeamCard, type OrganizationTeamActions } from './OrganizationTeamCard';
import type { ScheduleTeamTarget } from './scheduledFormHelpers';
import type { OrganizationProjectOption } from './TeamDagLaunchForm';

export interface OrganizationTeamsTabProps {
  readonly ledger: NativeOrganizationLedger;
  readonly profiles: readonly AgentProfileView[];
  readonly projects: readonly OrganizationProjectOption[];
  readonly defaultProjectId: string | null;
  readonly readOnly: boolean;
  readonly actions: OrganizationTeamActions;
  readonly onOpenBuilder: () => void;
  readonly onOpenCreateProject: () => void;
  readonly schedules?: readonly ScheduledJobItem[] | undefined;
  readonly onScheduleTeam?: ((target: ScheduleTeamTarget) => void) | undefined;
}

const BLOCK_MESSAGE_KEYS = {
  teamCap: 'organization.teams.blockTeamCap',
  agentCap: 'organization.teams.blockAgentCap',
  noProfiles: 'organization.teams.blockNoProfiles',
} as const satisfies Record<TeamCreateBlock, string>;

/** Teams of a native organization, read from its ledger. */
export function OrganizationTeamsTab({
  ledger,
  profiles,
  projects,
  defaultProjectId,
  readOnly,
  actions,
  onOpenBuilder,
  onOpenCreateProject,
  schedules,
  onScheduleTeam,
}: OrganizationTeamsTabProps): ReactElement {
  const { t } = useTranslation();
  const block = readOnly ? null : teamCreateBlock(ledger, profiles);
  const blockText =
    block === null
      ? null
      : t(BLOCK_MESSAGE_KEYS[block], {
          limit: block === 'teamCap' ? ledger.capacity.teamsLimit : ledger.capacity.agentsLimit,
        });

  const formTeamButton = readOnly ? null : (
    <button
      type="button"
      data-testid="org-form-team"
      disabled={block !== null}
      onClick={onOpenBuilder}
      className={TW_BTN_PRIMARY}
    >
      <PlusIcon className="w-3.5 h-3.5" />
      <span>{t('organization.teams.newTeam')}</span>
    </button>
  );

  if (ledger.teams.length === 0) {
    return (
      <div className={`${TW_CARD} p-6 text-center space-y-3`}>
        <div className="w-9 h-9 mx-auto rounded-xl bg-[var(--secondary)] flex items-center justify-center text-[var(--muted-foreground)]">
          <OrganizationHierarchyIcon className="w-4 h-4" />
        </div>
        <div className="text-sm font-medium text-[var(--foreground)]">{t('organization.teams.emptyTitle')}</div>
        <p className="mx-auto max-w-md text-xs text-[var(--muted-foreground)] leading-relaxed">
          {t('organization.teams.emptyBody')}
        </p>
        {blockText !== null ? (
          <p data-testid="org-team-create-block" className="text-xs text-[var(--foreground)]">{blockText}</p>
        ) : null}
        <div className="flex justify-center">{formTeamButton}</div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {readOnly ? null : (
        <div className="flex flex-wrap items-center justify-end gap-3">
          {blockText !== null ? (
            <p data-testid="org-team-create-block" className="text-xs text-[var(--muted-foreground)]">
              {blockText}
            </p>
          ) : null}
          {formTeamButton}
        </div>
      )}
      {ledger.teams.map((entry) => (
        <OrganizationTeamCard
          key={entry.team.teamId}
          entry={entry}
          ledger={ledger}
          profiles={profiles}
          projects={projects}
          defaultProjectId={defaultProjectId}
          readOnly={readOnly}
          actions={actions}
          onOpenCreateProject={onOpenCreateProject}
          schedules={schedules}
          onScheduleTeam={onScheduleTeam}
        />
      ))}
    </div>
  );
}
