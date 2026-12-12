import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { NativeOrganizationLedger } from '../../../api/nativeOrganizationTypes';
import { TW_CARD, TW_FIELD_LABEL, TW_INPUT_COMPACT } from '../../../styles/twTokens';
import { OrganizationHierarchyIcon } from '../../icons/MonolineIcons';
import type { AgentProfileView } from '../../types/uiModels';
import { isRetiredTeam } from '../organizationLedgerUi';
import { TeamMissionsPanel } from './TeamMissionsPanel';
import type { OrganizationMissionAccess, OrganizationMissionFocus } from './useTeamMissions';

export interface OrganizationMissionsTabProps {
  readonly ledger: NativeOrganizationLedger;
  readonly profiles: readonly AgentProfileView[];
  readonly access: OrganizationMissionAccess;
  readonly readOnly: boolean;
  readonly refreshTick: number;
  readonly missionFocus?: OrganizationMissionFocus | null | undefined;
}

function defaultTeamId(ledger: NativeOrganizationLedger): string | null {
  const active = ledger.teams.find((entry) => !isRetiredTeam(entry)) ?? ledger.teams[0];
  return active?.team.teamId ?? null;
}

/**
 * Missions, one team at a time. A separate tab keeps the Teams tab a scannable list of teams while a
 * mission — a multi-step process with its own timeline — gets the full width it needs.
 */
export function OrganizationMissionsTab(props: OrganizationMissionsTabProps): ReactElement {
  const { t } = useTranslation();
  const { ledger, missionFocus } = props;
  const matchingFocus =
    missionFocus !== null &&
    missionFocus !== undefined &&
    missionFocus.organizationId.toLowerCase() === ledger.organization.organizationId.toLowerCase()
      ? missionFocus
      : null;
  const [chosenTeamId, setChosenTeamId] = useState<string | null>(matchingFocus?.teamId ?? null);
  const [seenFocusNonce, setSeenFocusNonce] = useState<number | null>(matchingFocus?.nonce ?? null);
  if (matchingFocus !== null && matchingFocus.nonce !== seenFocusNonce) {
    setSeenFocusNonce(matchingFocus.nonce);
    setChosenTeamId(matchingFocus.teamId);
  }
  const normalizedChosen = chosenTeamId?.toLowerCase() ?? null;
  const entry =
    (normalizedChosen !== null
      ? ledger.teams.find((item) => item.team.teamId.toLowerCase() === normalizedChosen)
      : undefined) ?? ledger.teams.find((item) => item.team.teamId === defaultTeamId(ledger));

  if (entry === undefined) {
    return (
      <div className={`${TW_CARD} p-6 text-center space-y-3`}>
        <div className="w-9 h-9 mx-auto rounded-xl bg-[var(--secondary)] flex items-center justify-center text-[var(--muted-foreground)]">
          <OrganizationHierarchyIcon className="w-4 h-4" />
        </div>
        <p className="text-xs text-[var(--muted-foreground)]">{t('organizationMission.view.noTeams')}</p>
      </div>
    );
  }

  return (
    <section aria-label={t('organizationMission.view.aria')} className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="flex-1 min-w-0 max-w-xl text-xs text-[var(--muted-foreground)] leading-relaxed">{t('organizationMission.view.intro')}</p>
        <label className="block w-56 space-y-1">
          <span className={TW_FIELD_LABEL}>{t('organizationMission.view.teamLabel')}</span>
          <select
            data-testid="mission-team-selector"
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
      <TeamMissionsPanel
        key={entry.team.teamId}
        ledger={ledger}
        entry={entry}
        profiles={props.profiles}
        access={props.access}
        readOnly={props.readOnly}
        refreshTick={props.refreshTick}
        missionFocus={
          matchingFocus !== null && matchingFocus.teamId.toLowerCase() === entry.team.teamId.toLowerCase()
            ? { missionId: matchingFocus.missionId, nonce: matchingFocus.nonce }
            : null
        }
      />
    </section>
  );
}
