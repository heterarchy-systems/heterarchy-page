import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { OrganizationGovernanceFocus } from '../../../app/ownerDecisionInboxState';
import type { NativeOrganizationLedger } from '../../../api/nativeOrganizationTypes';
import { TW_CARD, TW_FIELD_LABEL, TW_INPUT_COMPACT } from '../../../styles/twTokens';
import { OrganizationHierarchyIcon } from '../../icons/MonolineIcons';
import type { AgentProfileView } from '../../types/uiModels';
import { participantNamer } from '../missions/missionPeople';
import { isRetiredTeam } from '../organizationLedgerUi';
import { OrchestratorGovernancePanel } from './OrchestratorGovernancePanel';
import { TeamGovernancePanel } from './TeamGovernancePanel';
import type { OrganizationGovernanceAccess } from './useTeamGovernance';

export interface OrganizationGovernanceTabProps {
  readonly ledger: NativeOrganizationLedger;
  readonly profiles: readonly AgentProfileView[];
  readonly access: OrganizationGovernanceAccess;
  readonly readOnly: boolean;
  readonly refreshTick: number;
  readonly governanceFocus?: OrganizationGovernanceFocus | null | undefined;
  readonly onGovernanceFocusConsumed?: (() => void) | undefined;
}

function defaultTeamId(ledger: NativeOrganizationLedger): string | null {
  const active = ledger.teams.find((entry) => !isRetiredTeam(entry)) ?? ledger.teams[0];
  return active?.team.teamId ?? null;
}

/**
 * Governance of the organization: first the Orchestrator (what waits for the owner about it, its vote and
 * successor), then each team's leader recall and successor selection, one team at a time.
 */
export function OrganizationGovernanceTab(props: OrganizationGovernanceTabProps): ReactElement {
  const { ledger } = props;
  return (
    <div className="space-y-8">
      <OrchestratorGovernancePanel
        key={ledger.organization.organizationId}
        organizationId={ledger.organization.organizationId}
        access={props.access}
        nameOf={participantNamer(ledger, props.profiles)}
        readOnly={props.readOnly}
        refreshTick={props.refreshTick}
        focusDecisionId={props.governanceFocus?.teamId === null ? props.governanceFocus.decisionId : null}
        focusNonce={props.governanceFocus?.nonce}
        onFocusConsumed={props.onGovernanceFocusConsumed}
      />
      <TeamGovernanceSection {...props} />
    </div>
  );
}

/** Leader recall and the system-run successor selection, one team at a time, laid out like the Missions tab. */
function TeamGovernanceSection(props: OrganizationGovernanceTabProps): ReactElement {
  const { t } = useTranslation();
  const { ledger } = props;
  const [chosenTeamId, setChosenTeamId] = useState<string | null>(props.governanceFocus?.teamId ?? null);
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
      <h2 className="text-base font-semibold text-[var(--foreground)]">{t('organizationGovernance.view.teamsTitle')}</h2>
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
        focusDecisionId={props.governanceFocus?.teamId === entry.team.teamId ? props.governanceFocus.decisionId : null}
        focusNonce={props.governanceFocus?.nonce}
        onFocusConsumed={props.onGovernanceFocusConsumed}
      />
    </section>
  );
}
