import { useEffect, useRef, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { NativeOrganizationLedger, NativeOrganizationTeam } from '../../../api/nativeOrganizationTypes';
import type { OrganizationTeamGovernance } from '../../../api/organizationGovernanceTypes';
import { TW_CARD } from '../../../styles/twTokens';
import { AlertIcon } from '../../icons/MonolineIcons';
import type { AgentProfileView } from '../../types/uiModels';
import { isRetiredTeam } from '../organizationLedgerUi';
import { participantNamer, type ParticipantNamer } from '../missions/missionPeople';
import { useNow } from '../missions/useNow';
import { describeGovernanceError } from './governanceErrors';
import { governanceAvailability, governanceLive, governanceNextChangeMs } from './governanceRules';
import { GovernanceAdvance } from './GovernanceAdvance';
import { GovernanceOverview, MotionHistory, SelectionHistory } from './GovernanceOverview';
import { GovernanceStart } from './GovernanceStart';
import { PendingSignals } from './PendingSignals';
import { RecallRecord } from './RecallRecord';
import { RecallReviewCard } from './RecallReviewCard';
import { SelectionDetail } from './SelectionDetail';
import { SuccessionSection } from './SuccessionSection';
import { successionVisible } from './successionRules';
import { useTeamGovernance, type OrganizationGovernanceAccess, type TeamGovernanceController } from './useTeamGovernance';

/**
 * While a recall or a successor selection is running (or due to open): the countdown ticks every second
 * and the state reloads every 10 seconds, so opinions and ballots appear as they are recorded. While a
 * leader leads and nothing runs, the state reloads on the idle tick, so a vote or decision the system
 * opens by itself appears without Refresh.
 */
const OPEN_TICK_MS = 1_000;
const IDLE_TICK_MS = 30_000;
const OPEN_POLL_MS = 10_000;

interface PollSlot {
  readonly cadence: 'live' | 'idle';
  readonly slot: number;
}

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

const DETAIL_FAILED_KEYS = {
  motion: 'organizationGovernance.view.motionLoadFailed',
  selection: 'organizationGovernance.view.selectionLoadFailed',
} as const;

function ErrorNotice({ text }: { readonly text: string }): ReactElement {
  return (
    <div role="alert" className="flex items-start gap-2 px-3.5 py-2.5 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] text-xs text-[var(--error)]">
      <AlertIcon className="w-3.5 h-3.5 shrink-0 mt-0.5" />
      <span>{text}</span>
    </div>
  );
}

function PanelNotices({ controller, readOnly, retired }: {
  readonly controller: TeamGovernanceController;
  readonly readOnly: boolean;
  readonly retired: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const { failure, detailFailures, changed, loading, state } = controller;
  return (
    <>
      {failure !== null ? (
        <ErrorNotice text={t('organizationGovernance.view.loadFailed', { reason: describeGovernanceError(t, failure.cause) })} />
      ) : null}
      {detailFailures.map((item) => (
        <ErrorNotice key={item.kind} text={t(DETAIL_FAILED_KEYS[item.kind], { reason: describeGovernanceError(t, item.cause) })} />
      ))}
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

function pollSlotOf(state: OrganizationTeamGovernance | null, nowMs: number): PollSlot | null {
  if (state === null) return null;
  if (governanceLive(state.governance, nowMs)) return { cadence: 'live', slot: Math.floor(nowMs / OPEN_POLL_MS) };
  return state.leadership.state === 'ACTIVE' ? { cadence: 'idle', slot: Math.floor(nowMs / IDLE_TICK_MS) } : null;
}

/**
 * The clock of the panel. It loads on entering and on Refresh; it polls on each new slot of the current
 * cadence (never right after a load or a change of cadence). A timer the server waits on (a reopen, a
 * signal's retry) ticks every second and polls once its time passes.
 */
function useGovernanceClock(controller: TeamGovernanceController, refreshTick: number): number {
  const { refresh, poll, state } = controller;
  const changeMs = state === null ? null : governanceNextChangeMs(state.governance);
  // A signal without a retry time is live at any time; one with a retry time is covered by `changeMs`.
  const fast = state !== null && (changeMs !== null || governanceLive(state.governance, Number.NEGATIVE_INFINITY));
  const nowMs = useNow(fast ? OPEN_TICK_MS : IDLE_TICK_MS);
  const current = pollSlotOf(state, nowMs);
  const cadence = current?.cadence ?? null;
  const slot = current?.slot ?? null;
  const passed = changeMs !== null && nowMs >= changeMs;
  const lastSlot = useRef<PollSlot | null>(null);
  useEffect(() => {
    void refresh();
  }, [refresh, refreshTick]);
  useEffect(() => {
    const previous = lastSlot.current;
    lastSlot.current = cadence === null || slot === null ? null : { cadence, slot };
    if (previous !== null && previous.cadence === cadence && previous.slot !== slot) poll();
  }, [poll, cadence, slot]);
  useEffect(() => {
    if (passed) poll();
  }, [poll, passed]);
  return nowMs;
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
  return (
    <>
      <ReviewPart {...props} />
      <GovernanceOverview leadership={state.leadership} governance={state.governance} nameOf={nameOf} nowMs={props.nowMs} />
      {!props.readOnly ? (
        <div className={`${TW_CARD} px-5 py-4`}>
          <GovernanceAdvance actions={controller.actions} />
        </div>
      ) : null}
      <PendingSignals
        signals={state.governance.pendingSignals}
        held={state.governance.openMotion !== null || state.governance.openSelection !== null || state.governance.ownerDecision !== null}
        nameOf={nameOf}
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
          nameOf={participantNamer(ledger, profiles)}
          nowMs={nowMs}
          readOnly={readOnly}
          retired={retired}
        />
      ) : null}
    </div>
  );
}
