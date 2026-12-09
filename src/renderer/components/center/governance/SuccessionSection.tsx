import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { OrganizationTeamGovernanceState } from '../../../api/organizationGovernanceTypes';
import type { SuccessorStanding, SuccessorWaiting } from '../../../api/organizationSuccessionTypes';
import { TW_CARD } from '../../../styles/twTokens';
import { formatDateTime } from '../organizationLedgerUi';
import { formatCountdown } from './governanceRules';
import { OwnerDecisionCard } from './OwnerDecisionCard';
import { phaseClock, waitingStatus } from './successionRules';
import { PHASE_KEYS, STANDING_KEYS } from './successionText';
import type { TeamGovernanceActions } from './useTeamGovernance';

/**
 * The standing to describe: an open selection wins. The section only shows NOT_APPLICABLE while a retired
 * team still has a selection open, so that reads as the open selection too.
 */
function shownStanding(governance: OrganizationTeamGovernanceState): Exclude<SuccessorStanding, 'NOT_APPLICABLE'> {
  const standing = governance.successorStanding;
  return governance.openSelection !== null || standing === 'NOT_APPLICABLE' ? 'SELECTION_OPEN' : standing;
}

/** When or on what a paused team's selection reopens. */
function WaitingText({ waiting, nowMs }: { readonly waiting: SuccessorWaiting; readonly nowMs: number }): ReactElement {
  const { t } = useTranslation();
  const status = waitingStatus(waiting, nowMs);
  let text: string;
  if (status.kind === 'kept') text = t('organizationGovernance.succession.waiting.kept');
  else if (status.remainingMs === null) text = t('organizationGovernance.succession.waiting.timerDue', { time: formatDateTime(status.reopenAtMs) });
  else {
    text = t('organizationGovernance.succession.waiting.timer', {
      time: formatDateTime(status.reopenAtMs),
      remaining: formatCountdown(status.remainingMs),
    });
  }
  return <p data-testid="succession-waiting" className="text-[11px] text-[var(--muted-foreground)] leading-relaxed">{text}</p>;
}

function StandingText({ governance, nowMs }: { readonly governance: OrganizationTeamGovernanceState; readonly nowMs: number }): ReactElement {
  const { t } = useTranslation();
  const open = governance.openSelection;
  const standing = shownStanding(governance);
  const clock = open === null ? null : phaseClock(open, nowMs);
  return (
    <div className="space-y-0.5">
      <p data-testid="succession-standing" className="text-xs text-[var(--foreground)] leading-relaxed">
        {t(STANDING_KEYS[standing], { min: governance.successorPolicy.minMembersForLeader })}
      </p>
      {clock !== null ? (
        <p className="text-[11px] font-mono tabular-nums text-[var(--muted-foreground)]">
          {clock.remainingMs !== null
            ? t('organizationGovernance.succession.phaseRemaining', {
                phase: t(PHASE_KEYS[clock.phase]),
                time: formatDateTime(clock.deadlineMs),
                remaining: formatCountdown(clock.remainingMs),
              })
            : t('organizationGovernance.succession.phaseOverdue', { phase: t(PHASE_KEYS[clock.phase]), time: formatDateTime(clock.deadlineMs) })}
        </p>
      ) : null}
      {governance.successorWaiting !== null ? <WaitingText waiting={governance.successorWaiting} nowMs={nowMs} /> : null}
    </div>
  );
}

/**
 * The team's way to a successor: where it stands in plain words, the qualification rule when no selection
 * shows its own, and the open successor owner decision if any. Nobody writes a statement, judgment or result
 * here; the system and the agents do.
 */
export function SuccessionSection(props: {
  readonly governance: OrganizationTeamGovernanceState;
  readonly nowMs: number;
  /** No selection detail is on screen, so the section states the qualification rule itself. */
  readonly showRule: boolean;
  /** The organization is active: decisions can be answered. */
  readonly actionable: boolean;
  readonly actions: TeamGovernanceActions;
}): ReactElement {
  const { t } = useTranslation();
  const { governance } = props;
  const decision = governance.ownerDecision?.kind === 'RECALL_REVIEW' ? null : governance.ownerDecision;
  return (
    <section aria-label={t('organizationGovernance.succession.title')} className={`${TW_CARD} p-5 space-y-3`}>
      <div className="space-y-1">
        <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('organizationGovernance.succession.title')}</h3>
        <StandingText governance={governance} nowMs={props.nowMs} />
        {props.showRule ? (
          <p data-testid="succession-rule" className="text-[11px] text-[var(--muted-foreground)] leading-relaxed">
            {t('organizationGovernance.members.rule', { ...governance.successorPolicy })}
          </p>
        ) : null}
      </div>
      {decision !== null ? <OwnerDecisionCard decision={decision} actionable={props.actionable} actions={props.actions} /> : null}
    </section>
  );
}
