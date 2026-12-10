import type { TFunction } from 'i18next';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { OrchestratorGovernance, OrchestratorMotion } from '../../../api/orchestratorGovernanceTypes';
import { TW_BTN_SECONDARY, TW_CARD } from '../../../styles/twTokens';
import type { ParticipantNamer } from '../missions/missionPeople';
import { GovernanceAdvance } from './GovernanceAdvance';
import { describeOrchestratorLoadFailure } from './governanceErrors';
import { GovernanceNotices } from './GovernanceNotices';
import { GroundsRequestCard, type GroundsRequestText } from './GovernanceStart';
import { ownerDecisionElementId } from './governanceView';
import { OrchestratorDecisionCard } from './OrchestratorDecisionCard';
import { OrchestratorHistory } from './OrchestratorHistory';
import {
  historyNewestFirst,
  orchestratorCadence,
  orchestratorFollowUps,
  orchestratorNamer,
  pendingSignalsOldestFirst,
  recallRequest,
  signalsHeld,
  signalsStuck,
} from './orchestratorRules';
import { OrchestratorLeaders, OrchestratorSeatCard } from './OrchestratorSeat';
import { OrchestratorSelectionDetail } from './OrchestratorSelectionDetail';
import { orchestratorAdvanceSummary, orchestratorSignalFacts, orchestratorSignalLine } from './orchestratorText';
import { orchestratorVoteModel } from './orchestratorVoteModel';
import { PendingSignals } from './PendingSignals';
import { useGovernanceClock } from './useGovernanceClock';
import { useGovernanceFocusTarget } from './useGovernanceFocusTarget';
import { useOrchestratorGovernance, type OrchestratorGovernanceController } from './useOrchestratorGovernance';
import type { OrganizationGovernanceAccess } from './useTeamGovernance';
import { VoteRecord } from './VoteRecord';
import type { VoteFollowUp } from './voteRecordModel';

export interface OrchestratorGovernancePanelProps {
  readonly organizationId: string;
  readonly access: OrganizationGovernanceAccess;
  /** Names the ledger knows; a name carried by the governance record wins. */
  readonly nameOf: ParticipantNamer;
  /** The organization is archived. */
  readonly readOnly: boolean;
  /** Increments on the screen's Refresh button. */
  readonly refreshTick: number;
  readonly focusDecisionId?: string | null | undefined;
  readonly focusNonce?: number | undefined;
  readonly onFocusConsumed?: (() => void) | undefined;
}

interface BodyProps {
  readonly controller: OrchestratorGovernanceController;
  readonly governance: OrchestratorGovernance;
  readonly nameOf: ParticipantNamer;
  readonly name: string;
  readonly nowMs: number;
  readonly readOnly: boolean;
}

function OrchestratorVote({ motion, ...props }: BodyProps & { readonly motion: OrchestratorMotion }): ReactElement {
  const { t } = useTranslation();
  const { controller } = props;
  const followUps = orchestratorFollowUps(motion, props.governance).map((item): VoteFollowUp => {
    if (item.kind === 'selection') {
      return {
        key: item.selectionId,
        label: t('organizationGovernance.recall.followSelection', { round: item.round }),
        onOpen: () => { controller.viewSelection(item.selectionId); },
      };
    }
    return {
      key: item.decisionId,
      label: t('organizationGovernance.recall.followDecision'),
      onOpen: () => { document.getElementById(ownerDecisionElementId(item.decisionId))?.focus(); },
    };
  });
  return (
    <div className="space-y-4">
      <VoteRecord {...orchestratorVoteModel(t, motion, props.nameOf)} followUps={followUps} nowMs={props.nowMs} />
      {motion.state === 'CLOSED' ? (
        <button type="button" onClick={() => { controller.viewMotion(null); }} className={TW_BTN_SECONDARY}>{t('organizationGovernance.view.back')}</button>
      ) : null}
    </div>
  );
}

/** The request texts: a vote when two or more leaders can vote, else the question comes to the owner. */
function requestText(t: TFunction, kind: 'vote' | 'ownerDecision', name: string): GroundsRequestText {
  if (kind === 'vote') {
    return {
      title: t('orchestratorGovernance.start.title'),
      body: t('orchestratorGovernance.start.body', { name }),
      action: t('orchestratorGovernance.start.action'),
      lockedAction: null,
      confirmTitle: t('orchestratorGovernance.start.confirmTitle', { name }),
      confirmBody: t('orchestratorGovernance.start.confirmBody', { name }),
    };
  }
  return {
    title: t('orchestratorGovernance.start.toOwner.title'),
    body: t('orchestratorGovernance.start.toOwner.body', { name }),
    action: t('orchestratorGovernance.start.toOwner.action'),
    lockedAction: null,
    confirmTitle: t('orchestratorGovernance.start.toOwner.confirmTitle', { name }),
    confirmBody: t('orchestratorGovernance.start.toOwner.confirmBody', { name }),
  };
}

/** The owner's request, or why it cannot be made now; nothing while something is open or pending (shown above). */
function RequestPart({ controller, governance, name }: BodyProps): ReactElement | null {
  const { t } = useTranslation();
  const kind = recallRequest(governance);
  switch (kind) {
    case 'open':
    case 'pending':
      return null;
    case 'noLeader':
      return <p className={`${TW_CARD} px-5 py-4 text-xs font-medium text-[var(--warning)] leading-relaxed`}>{t('orchestratorGovernance.start.noLeader')}</p>;
    case 'vote':
    case 'ownerDecision':
      return (
        <GroundsRequestCard
          key={kind}
          text={requestText(t, kind, name)}
          onSubmit={(grounds) => controller.actions.openRecall(governance.orchestrator.seatRevision, grounds)}
        />
      );
  }
}

/** The vote and the selection on screen: the open ones, or closed ones chosen from the history. */
function RunningPart(props: BodyProps): ReactElement {
  const { controller, governance } = props;
  const { motion, selection } = controller;
  return (
    <>
      {motion !== null ? <OrchestratorVote {...props} motion={motion} /> : null}
      {selection !== null ? (
        <OrchestratorSelectionDetail
          selection={selection}
          policy={governance.policy}
          failedRounds={selection.state === 'OPEN' ? (governance.replacement?.failedRounds ?? null) : null}
          nameOf={props.nameOf}
          onBack={selection.state === 'CLOSED' ? () => { controller.viewSelection(null); } : null}
        />
      ) : null}
    </>
  );
}

/** What waits for the owner first, then the Orchestrator, its grounds, what runs, the leaders, the request, the history. */
function PanelBody(props: BodyProps): ReactElement {
  const { t } = useTranslation();
  const { controller, governance, nameOf, nowMs } = props;
  const decision = governance.ownerDecision;
  return (
    <>
      {decision !== null ? (
        <OrchestratorDecisionCard
          key={decision.decisionId}
          decision={decision}
          name={props.name}
          nameOf={nameOf}
          nowMs={nowMs}
          actionable={!props.readOnly}
          onAnswer={(resolution, participationId) => controller.actions.resolve(decision, resolution, participationId)}
          onViewSelection={controller.viewSelection}
        />
      ) : null}
      <OrchestratorSeatCard governance={governance} nameOf={nameOf} />
      <PendingSignals
        title={t('orchestratorGovernance.signals.title')}
        hint={t('orchestratorGovernance.signals.hint')}
        items={pendingSignalsOldestFirst(governance).map((signal) => ({
          signalId: signal.signalId,
          line: orchestratorSignalLine(t, signal),
          facts: orchestratorSignalFacts(t, signal, nameOf),
          retryAfterMs: signal.retryAfterMs,
        }))}
        held={signalsHeld(governance)}
        stuck={signalsStuck(governance) ? t('orchestratorGovernance.signals.stuckNoLeader') : null}
        nowMs={nowMs}
      />
      <RunningPart {...props} />
      <OrchestratorLeaders governance={governance} nameOf={nameOf} />
      {!props.readOnly ? (
        <>
          <RequestPart {...props} />
          <div className={`${TW_CARD} px-5 py-4`}>
            <GovernanceAdvance
              hint={t('orchestratorGovernance.advance.hint')}
              run={async () => orchestratorAdvanceSummary(t, await controller.actions.advance(), nameOf)}
            />
          </div>
        </>
      ) : null}
      <OrchestratorHistory
        history={historyNewestFirst(governance.history)}
        nameOf={nameOf}
        shownMotionId={controller.motion?.motionId ?? null}
        shownSelectionId={controller.selection?.selectionId ?? null}
        onViewMotion={controller.viewMotion}
        onViewSelection={controller.viewSelection}
      />
    </>
  );
}

/**
 * Organization-level governance: the owner's open decision about the Orchestrator, the Orchestrator itself,
 * the grounds waiting against it, the leaders' vote and the selection of its successor, and their history. It
 * takes the organization id and reads everything else itself, so it does not depend on where it is shown.
 */
export function OrchestratorGovernancePanel(props: OrchestratorGovernancePanelProps): ReactElement {
  const { t } = useTranslation();
  const controller = useOrchestratorGovernance(props.access, props.organizationId);
  const governance = controller.state;
  const nowMs = useGovernanceClock(controller, orchestratorCadence(governance), props.refreshTick);
  useGovernanceFocusTarget({
    focusDecisionId: props.focusDecisionId,
    focusNonce: props.focusNonce,
    ready: governance !== null && !controller.loading,
    onConsumed: props.onFocusConsumed,
  });
  const nameOf = orchestratorNamer(props.nameOf, [governance, controller.motion, controller.selection]);
  const seat = governance?.orchestrator.actor ?? null;
  return (
    <section aria-label={t('orchestratorGovernance.section.title')} data-testid="orchestrator-governance" className="space-y-4">
      <div className="space-y-1">
        <h2 className="text-base font-semibold text-[var(--foreground)]">{t('orchestratorGovernance.section.title')}</h2>
        <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">{t('orchestratorGovernance.section.intro')}</p>
      </div>
      <GovernanceNotices
        reads={controller}
        describeLoadFailure={describeOrchestratorLoadFailure}
        changedText={t('orchestratorGovernance.section.changed')}
        note={props.readOnly ? t('orchestratorGovernance.section.readOnly') : null}
      />
      {governance !== null && seat !== null ? (
        <PanelBody
          controller={controller}
          governance={governance}
          nameOf={nameOf}
          name={seat.displayName ?? nameOf(seat.participationId, seat.profileId)}
          nowMs={nowMs}
          readOnly={props.readOnly}
        />
      ) : null}
    </section>
  );
}
