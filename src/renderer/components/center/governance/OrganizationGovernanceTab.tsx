import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { NativeOrganizationLedger } from '../../../api/nativeOrganizationTypes';
import { TW_CARD, TW_FIELD_LABEL, TW_INPUT_COMPACT } from '../../../styles/twTokens';
import { OrganizationHierarchyIcon } from '../../icons/MonolineIcons';
import type { AgentProfileView } from '../../types/uiModels';
import { isRetiredTeam } from '../organizationLedgerUi';
import { TeamGovernancePanel } from './TeamGovernancePanel';
import type { OrganizationGovernanceAccess } from './useTeamGovernance';

export interface OrganizationGovernanceTabProps {
  readonly ledger: NativeOrganizationLedger;
  readonly profiles: readonly AgentProfileView[];
  readonly access: OrganizationGovernanceAccess;
  readonly readOnly: boolean;
  readonly refreshTick: number;
}

function defaultTeamId(ledger: NativeOrganizationLedger): string | null {
  const active = ledger.teams.find((entry) => !isRetiredTeam(entry)) ?? ledger.teams[0];
  return active?.team.teamId ?? null;
}

/** Governance (leader recall and the system-run successor selection), one team at a time, laid out like the Missions tab. */
export function OrganizationGovernanceTab(props: OrganizationGovernanceTabProps): ReactElement {
  const { t } = useTranslation();
  const { ledger } = props;
  const [chosenTeamId, setChosenTeamId] = useState<string | null>(null);
  const entry =
    ledger.teams.find((item) => item.team.teamId === chosenTeamId) ??
    ledger.teams.find((item) => item.team.teamId === defaultTeamId(ledger));

  if (entry === undefined) {
    return (
      <div className={`${TW_CARD} p-6 text-center space-y-3`}>
        <div className="w-9 h-9 mx-auto rounded-xl bg-[var(--secondary)] flex items-center justify-center text-[var(--muted-foreground)]">
          <OrganizationHierarchyIcon className="w-4 h-4" />
        </div>
        <p className="text-xs text-[var(--muted-foreground)]">{t('organizationGovernance.view.noTeams')}</p>
      </div>
    );
  }

  return (
    <section aria-label={t('organizationGovernance.view.aria')} className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="flex-1 min-w-0 max-w-xl text-xs text-[var(--muted-foreground)] leading-relaxed">{t('organizationGovernance.view.intro')}</p>
        <label className="block w-56 space-y-1">
          <span className={TW_FIELD_LABEL}>{t('organizationGovernance.view.teamLabel')}</span>
          <select
            data-testid="governance-team-selector"
            value={entry.team.teamId}
            onChange={(event) => {
              setChosenTeamId(event.target.value);
            }}
            className={TW_INPUT_COMPACT}
          >
            {ledger.teams.map((item) => (
              <option key={item.team.teamId} value={item.team.teamId}>
                {isRetiredTeam(item) ? `${item.team.name} (${t('organization.team.stateRetired')})` : item.team.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <TeamGovernancePanel
        key={entry.team.teamId}
        ledger={ledger}
        entry={entry}
        profiles={props.profiles}
        access={props.access}
        readOnly={props.readOnly}
        refreshTick={props.refreshTick}
      />
    </section>
  );
}
