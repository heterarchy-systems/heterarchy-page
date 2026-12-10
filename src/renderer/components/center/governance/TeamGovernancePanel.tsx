import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { NativeOrganizationLedger, NativeOrganizationTeam } from '../../../api/nativeOrganizationTypes';
import type { OrganizationTeamGovernance } from '../../../api/organizationGovernanceTypes';
import { TW_CARD } from '../../../styles/twTokens';
import type { AgentProfileView } from '../../types/uiModels';
import { formatDateTime, isRetiredTeam } from '../organizationLedgerUi';
import { participantNamer, type ParticipantNamer } from '../missions/missionPeople';
import { governanceAvailability, governanceLive, governanceNextChangeMs } from './governanceRules';
import { advanceSummary } from './governanceText';
import { GovernanceAdvance } from './GovernanceAdvance';
import { describeGovernanceLoadFailure } from './governanceErrors';
import { GovernanceNotices } from './GovernanceNotices';
import { GovernanceOverview, MotionHistory, SelectionHistory } from './GovernanceOverview';
import { GovernanceStart } from './GovernanceStart';
import { PendingSignals } from './PendingSignals';
import { RecallRecord } from './RecallRecord';
import { signalFactLines } from './recallVoteModel';
import { RecallReviewCard } from './RecallReviewCard';
import { SelectionDetail } from './SelectionDetail';
import { SuccessionSection } from './SuccessionSection';
import { successionVisible } from './successionRules';
import { useGovernanceClock, type GovernanceCadence } from './useGovernanceClock';
import { useGovernanceFocusTarget } from './useGovernanceFocusTarget';
import { useTeamGovernance, type OrganizationGovernanceAccess, type TeamGovernanceController } from './useTeamGovernance';

export interface TeamGovernancePanelProps {
  readonly ledger: NativeOrganizationLedger;
  readonly entry: NativeOrganizationTeam;
  readonly profiles: readonly AgentProfileView[];
  readonly access: OrganizationGovernanceAccess;
  /** The organization is archived. */
  readonly readOnly: boolean;
  /** Increments on the screen's Refresh button. */
  readonly refreshTick: number;
  readonly focusDecisionId?: string | null | undefined;
  readonly focusNonce?: number | undefined;
  readonly onFocusConsumed?: (() => void) | undefined;
}

function PanelNotices({ controller, readOnly, retired }: {
  readonly controller: TeamGovernanceController;
  readonly readOnly: boolean;
  readonly retired: boolean;
}): ReactElement {
  const { t } = useTranslation();
  let note: string | null = null;
  if (readOnly) note = t('organizationGovernance.view.readOnlyArchived');
  else if (retired) note = t('organizationGovernance.view.readOnlyRetired');
  return <GovernanceNotices reads={controller} describeLoadFailure={describeGovernanceLoadFailure} changedText={t('organizationGovernance.view.changed')} note={note} />;
}

/** A team polls while a vote or selection runs or is due, and idles while a leader leads. */
function teamCadence(state: OrganizationTeamGovernance | null): GovernanceCadence | null {
  if (state === null) return null;
  return {
    live: (nowMs) => governanceLive(state.governance, nowMs),
    idle: state.leadership.state === 'ACTIVE',
    nextChangeMs: governanceNextChangeMs(state.governance),
  };
}

interface BodyProps {
  readonly controller: TeamGovernanceController;
  readonly state: OrganizationTeamGovernance;
  readonly nameOf: ParticipantNamer;
  readonly nowMs: number;
  readonly readOnly: boolean;
  readonly retired: boolean;
}

/** The recall on screen, or what can be opened for the team. */
function RecallPart(props: BodyProps): ReactElement | null {
  const { controller, state, nameOf, nowMs } = props;
  const { motion, actions } = controller;
  const { leadership } = state;
  const editable = !props.readOnly && !props.retired;
  if (motion !== null) {
    return (
      <RecallRecord
        motion={motion}
        state={state}
        nameOf={nameOf}
        nowMs={nowMs}
        onViewSelection={controller.viewSelection}
        onBack={motion.state === 'CLOSED' ? () => { controller.viewMotion(null); } : null}
      />
    );
  }
  if (!editable) return null;
  return (
    <GovernanceStart
      leadership={leadership}
      availability={governanceAvailability(leadership, state.governance, nowMs)}
      nameOf={nameOf}
      actions={actions}
    />
  );
}

/** Where the team stands on its successor, and the selection on screen. */
function SuccessionPart(props: BodyProps): ReactElement {
  const { controller, state, nameOf } = props;
  const { selection } = controller;
  return (
    <>
      {successionVisible(state.governance) ? (
        <SuccessionSection
          governance={state.governance}
          nowMs={props.nowMs}
          showRule={selection === null}
          actionable={!props.readOnly}
          actions={controller.actions}
        />
      ) : null}
      {selection !== null ? (
        <SelectionDetail
          view={{ selection, nameOf, policy: state.governance.successorPolicy }}
          onBack={selection.state === 'CLOSED' ? () => { controller.viewSelection(null); } : null}
        />
      ) : null}
    </>
  );
}

/** What waits for the owner comes first: an open recall review. */
function ReviewPart(props: BodyProps): ReactElement | null {
  const { controller, state } = props;
  const { ownerDecision, ownerReview } = state.governance;
  if (ownerDecision === null || ownerReview === null) return null;
  return (
    <RecallReviewCard
      decision={ownerDecision}
      review={ownerReview}
      nameOf={props.nameOf}
      actionable={!props.readOnly}
      actions={controller.actions}
      onViewMotion={controller.viewMotion}
    />
  );
}

function GovernanceBody(props: BodyProps): ReactElement {
  const { controller, state, nameOf } = props;
  const { t } = useTranslation();
  const { governance } = state;
  return (
    <>
      <ReviewPart {...props} />
      <GovernanceOverview leadership={state.leadership} governance={state.governance} nameOf={nameOf} nowMs={props.nowMs} />
      {!props.readOnly ? (
        <div className={`${TW_CARD} px-5 py-4`}>
          <GovernanceAdvance
            hint={t('organizationGovernance.advance.hint')}
            run={async () => advanceSummary(t, await controller.actions.advance())}
          />
        </div>
      ) : null}
      <PendingSignals
        title={t('organizationGovernance.signals.title')}
        hint={t('organizationGovernance.signals.hint')}
        items={governance.pendingSignals.map((signal) => ({
          signalId: signal.signalId,
          line: t('organizationGovernance.signals.line', { name: nameOf(signal.leaderParticipationId), time: formatDateTime(signal.detectedAtMs) }),
          facts: signalFactLines(t, signal),
          retryAfterMs: signal.retryAfterMs,
        }))}
        held={governance.openMotion !== null || governance.openSelection !== null || governance.ownerDecision !== null}
        stuck={null}
        nowMs={props.nowMs}
      />
      <RecallPart {...props} />
      <SuccessionPart {...props} />
      <MotionHistory motions={state.motions} shownMotionId={controller.motion?.motionId ?? null} onView={controller.viewMotion} />
      <SelectionHistory
        selections={state.selections}
        shownSelectionId={controller.selection?.selectionId ?? null}
        nameOf={nameOf}
        onView={controller.viewSelection}
      />
    </>
  );
}

/** Governance of one team: its leadership, the open (or chosen) motion, what can be opened, and past votes. */
export function TeamGovernancePanel(props: TeamGovernancePanelProps): ReactElement {
  const { ledger, entry, profiles, access, readOnly } = props;
  const scope = { organizationId: ledger.organization.organizationId, teamId: entry.team.teamId };
  const controller = useTeamGovernance(access, scope);
  const nowMs = useGovernanceClock(controller, teamCadence(controller.state), props.refreshTick);
  const retired = isRetiredTeam(entry);
  const { state } = controller;
  useGovernanceFocusTarget({
    focusDecisionId: props.focusDecisionId,
    focusNonce: props.focusNonce,
    ready: state !== null && !controller.loading,
    onConsumed: props.onFocusConsumed,
  });
  return (
    <div className="space-y-4">
      <PanelNotices controller={controller} readOnly={readOnly} retired={retired} />
      {state !== null ? (
        <GovernanceBody
          controller={controller}
          state={state}
          nameOf={participantNamer(ledger, profiles)}
          nowMs={nowMs}
          readOnly={readOnly}
          retired={retired}
        />
      ) : null}
    </div>
  );
}
