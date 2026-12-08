import { useEffect, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { NativeOrganizationLedger, NativeOrganizationTeam } from '../../../api/nativeOrganizationTypes';
import type { OrganizationTeamGovernance } from '../../../api/organizationGovernanceTypes';
import { AlertIcon } from '../../icons/MonolineIcons';
import type { AgentProfileView } from '../../types/uiModels';
import { isRetiredTeam } from '../organizationLedgerUi';
import { participantNamer, type ParticipantNamer } from '../missions/missionPeople';
import { useNow } from '../missions/useNow';
import { describeGovernanceError } from './governanceErrors';
import { governanceAvailability } from './governanceRules';
import type { MotionView } from './governanceView';
import { GovernanceOverview, MotionHistory } from './GovernanceOverview';
import { GovernanceStart } from './GovernanceStart';
import { MotionDetail } from './MotionDetail';
import { useTeamGovernance, type OrganizationGovernanceAccess, type TeamGovernanceController } from './useTeamGovernance';

/** While a motion is open: the countdown ticks every second and the state reloads every 10 seconds. */
const OPEN_TICK_MS = 1_000;
const IDLE_TICK_MS = 30_000;
const OPEN_POLL_MS = 10_000;

export interface TeamGovernancePanelProps {
  readonly ledger: NativeOrganizationLedger;
  readonly entry: NativeOrganizationTeam;
  readonly profiles: readonly AgentProfileView[];
  readonly access: OrganizationGovernanceAccess;
  /** The organization is archived. */
  readonly readOnly: boolean;
  /** Increments on the screen's Refresh button. */
  readonly refreshTick: number;
}

function PanelNotices({ controller, readOnly, retired }: {
  readonly controller: TeamGovernanceController;
  readonly readOnly: boolean;
  readonly retired: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const { failure, changed, loading, state } = controller;
  return (
    <>
      {failure !== null ? (
        <div role="alert" className="flex items-start gap-2 px-3.5 py-2.5 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] text-xs text-[var(--error)]">
          <AlertIcon className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{t('organizationGovernance.view.loadFailed', { reason: describeGovernanceError(t, failure.cause) })}</span>
        </div>
      ) : null}
      {changed ? (
        <p role="status" data-testid="governance-changed" className="px-3.5 py-2.5 rounded-xl bg-[var(--secondary)] text-xs text-[var(--foreground)]">
          {t('organizationGovernance.view.changed')}
        </p>
      ) : null}
      {state === null && loading ? <p className="text-xs text-[var(--muted-foreground)]">{t('organizationGovernance.view.loading')}</p> : null}
      {readOnly ? <p className="text-xs text-[var(--muted-foreground)]">{t('organizationGovernance.view.readOnlyArchived')}</p> : null}
      {!readOnly && retired ? <p className="text-xs text-[var(--muted-foreground)]">{t('organizationGovernance.view.readOnlyRetired')}</p> : null}
    </>
  );
}

/** The clock of the panel; while a motion is open it ticks every second and reloads the state on a poll slot. */
function useGovernanceClock(controller: TeamGovernanceController, refreshTick: number): number {
  const { refresh, state } = controller;
  const motionOpen = (state?.governance.openMotion ?? null) !== null;
  const nowMs = useNow(motionOpen ? OPEN_TICK_MS : IDLE_TICK_MS);
  const pollSlot = motionOpen ? Math.floor(nowMs / OPEN_POLL_MS) : null;
  useEffect(() => {
    void refresh();
  }, [refresh, refreshTick, pollSlot]);
  return nowMs;
}

function GovernanceBody(props: {
  readonly controller: TeamGovernanceController;
  readonly state: OrganizationTeamGovernance;
  readonly entry: NativeOrganizationTeam;
  readonly nameOf: ParticipantNamer;
  readonly nowMs: number;
  readonly readOnly: boolean;
  readonly retired: boolean;
}): ReactElement {
  const { controller, state, entry, nameOf, nowMs } = props;
  const { motion, actions } = controller;
  const { leadership } = state;
  const editable = !props.readOnly && !props.retired;
  const view: MotionView | null =
    motion === null ? null : { motion, leadership, nameOf, nowMs, editable, closable: !props.readOnly, actions };
  return (
    <>
      <GovernanceOverview leadership={leadership} governance={state.governance} nameOf={nameOf} nowMs={nowMs} />
      {view !== null ? (
        <MotionDetail view={view} onBack={view.motion.state === 'CLOSED' ? () => { controller.viewMotion(null); } : null} />
      ) : null}
      {view === null && editable ? (
        <GovernanceStart
          entry={entry}
          leadership={leadership}
          availability={governanceAvailability(leadership, state.governance, nowMs)}
          nameOf={nameOf}
          actions={actions}
        />
      ) : null}
      <MotionHistory motions={state.motions} shownMotionId={motion?.motionId ?? null} onView={controller.viewMotion} />
    </>
  );
}

/** Governance of one team: its leadership, the open (or chosen) motion, what can be opened, and past votes. */
export function TeamGovernancePanel(props: TeamGovernancePanelProps): ReactElement {
  const { ledger, entry, profiles, access, readOnly } = props;
  const scope = { organizationId: ledger.organization.organizationId, teamId: entry.team.teamId };
  const controller = useTeamGovernance(access, scope);
  const nowMs = useGovernanceClock(controller, props.refreshTick);
  const retired = isRetiredTeam(entry);
  const { state } = controller;
  return (
    <div className="space-y-4">
      <PanelNotices controller={controller} readOnly={readOnly} retired={retired} />
      {state !== null ? (
        <GovernanceBody
          controller={controller}
          state={state}
          entry={entry}
          nameOf={participantNamer(ledger, profiles)}
          nowMs={nowMs}
          readOnly={readOnly}
          retired={retired}
        />
      ) : null}
    </div>
  );
}
