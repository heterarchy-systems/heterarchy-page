import { useEffect, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { NativeOrganizationLedger, NativeOrganizationTeam } from '../../../api/nativeOrganizationTypes';
import { AlertIcon } from '../../icons/MonolineIcons';
import type { AgentProfileView } from '../../types/uiModels';
import { isRetiredTeam } from '../organizationLedgerUi';
import { describeMissionError } from './missionErrors';
import { MissionIdle } from './MissionIdle';
import { participantNamer } from './missionPeople';
import { missionPhase } from './missionPhase';
import type { MissionView } from './missionView';
import { MissionWorkspace } from './MissionWorkspace';
import { useNow } from './useNow';
import {
  useTeamMissions,
  type OrganizationMissionAccess,
  type TeamMissionFocus,
  type TeamMissionsController,
} from './useTeamMissions';

export interface TeamMissionsPanelProps {
  readonly ledger: NativeOrganizationLedger;
  readonly entry: NativeOrganizationTeam;
  readonly profiles: readonly AgentProfileView[];
  readonly access: OrganizationMissionAccess;
  /** The organization is archived. */
  readonly readOnly: boolean;
  /** Increments on the screen's Refresh button. */
  readonly refreshTick: number;
  readonly missionFocus?: TeamMissionFocus | null | undefined;
}

function PanelNotices({ controller, readOnly, retired }: {
  readonly controller: TeamMissionsController;
  readonly readOnly: boolean;
  readonly retired: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const { failure, changed, loading, overview } = controller;
  return (
    <>
      {failure !== null ? (
        <div role="alert" className="flex items-start gap-2 px-3.5 py-2.5 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] text-xs text-[var(--error)]">
          <AlertIcon className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{t('organizationMission.view.loadFailed', { reason: describeMissionError(t, failure.cause) })}</span>
        </div>
      ) : null}
      {changed ? (
        <p role="status" data-testid="mission-changed" className="px-3.5 py-2.5 rounded-xl bg-[var(--secondary)] text-xs text-[var(--foreground)]">
          {t('organizationMission.view.changed')}
        </p>
      ) : null}
      {overview === null && loading ? <p className="text-xs text-[var(--muted-foreground)]">{t('organizationMission.view.loading')}</p> : null}
      {readOnly ? <p className="text-xs text-[var(--muted-foreground)]">{t('organizationMission.view.readOnlyArchived')}</p> : null}
      {!readOnly && retired ? <p className="text-xs text-[var(--muted-foreground)]">{t('organizationMission.view.readOnlyRetired')}</p> : null}
    </>
  );
}

/** Missions of one team: the open (or chosen) mission, else the invitation to start one and the history. */
export function TeamMissionsPanel(props: TeamMissionsPanelProps): ReactElement {
  const { ledger, entry, profiles, access, readOnly } = props;
  const scope = { organizationId: ledger.organization.organizationId, teamId: entry.team.teamId };
  const controller = useTeamMissions(access, scope, props.missionFocus);
  const { refresh } = controller;
  const { refreshTick } = props;
  useEffect(() => {
    void refresh();
  }, [refresh, refreshTick]);
  const nowMs = useNow();
  const retired = isRetiredTeam(entry);
  const editable = !readOnly && !retired;
  const { mission, overview } = controller;
  const view: MissionView | null =
    mission === null
      ? null
      : {
          ledger,
          entry,
          mission,
          leadership: overview?.leadership ?? entry.leadership,
          nameOf: participantNamer(ledger, profiles),
          nowMs,
          phase: missionPhase(mission, nowMs),
          editable,
          actions: controller.actions,
        };
  return (
    <div className="space-y-4">
      <PanelNotices controller={controller} readOnly={readOnly} retired={retired} />
      {view !== null ? (
        <MissionWorkspace view={view} teamRetired={retired && !readOnly} onBack={() => { controller.viewMission(null); }} />
      ) : null}
      {view === null && overview !== null ? (
        <MissionIdle
          missions={overview.missions}
          editable={editable}
          onCreate={controller.actions.createMission}
          onView={controller.viewMission}
        />
      ) : null}
    </div>
  );
}
