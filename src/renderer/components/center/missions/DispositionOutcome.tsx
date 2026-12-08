import type { ReactElement, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { MissionDisposition } from '../../../api/organizationMissionTypes';
import { AlertIcon, CheckIcon, OrganizationHierarchyIcon, ScheduledIcon } from '../../icons/MonolineIcons';
import { formatDateTime } from '../organizationLedgerUi';
import { holdExplanation } from './missionText';
import type { StartedMissionView } from './missionView';

type OutcomeProps = { readonly disposition: MissionDisposition; readonly view: StartedMissionView };

function OutcomeFrame(props: {
  readonly icon: ReactElement;
  readonly title: string;
  readonly kind: string;
  readonly children?: ReactNode;
  readonly recordedAtMs: number;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div data-testid="disposition-outcome" data-kind={props.kind} className="flex items-start gap-3 px-4 py-3 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)]">
      <span aria-hidden="true" className="mt-0.5 text-[var(--foreground)]">{props.icon}</span>
      <div className="min-w-0 space-y-1">
        <p className="text-sm font-semibold text-[var(--foreground)]">{props.title}</p>
        {props.children}
        <p className="text-[11px] text-[var(--muted-foreground)]">{t('organizationMission.decision.recordedAt', { time: formatDateTime(props.recordedAtMs) })}</p>
      </div>
    </div>
  );
}

function PendingReviewOutcome({ disposition, view }: OutcomeProps): ReactElement {
  const { t } = useTranslation();
  const open = view.plan.obligations.filter((obligation) => obligation.status === 'PENDING');
  return (
    <OutcomeFrame icon={<ScheduledIcon className="w-4 h-4" />} title={t('organizationMission.decision.pendingTitle')} kind="pending" recordedAtMs={disposition.recordedAtMs}>
      <p className="text-xs text-[var(--foreground)]">{t('organizationMission.decision.pendingBody')}</p>
      <ul className="list-disc pl-4 space-y-0.5">
        {open.map((obligation) => (
          <li key={obligation.obligationId} className="text-xs text-[var(--foreground)]">
            {t('organizationMission.decision.pendingItem', {
              member: view.nameOf(obligation.assigneeParticipationId, obligation.assigneeProfileId),
              criteria: obligation.acceptanceCriteria,
            })}
          </li>
        ))}
      </ul>
      <p className="text-xs text-[var(--muted-foreground)]">{t('organizationMission.decision.pendingNext')}</p>
    </OutcomeFrame>
  );
}

function HoldOutcome({ disposition, view }: OutcomeProps): ReactElement {
  const { t } = useTranslation();
  const explanation =
    disposition.holdReason === null
      ? null
      : holdExplanation(t, disposition.holdReason, disposition.holdCandidateParticipationId, view.nameOf);
  return (
    <OutcomeFrame icon={<AlertIcon className="w-4 h-4" />} title={t('organizationMission.decision.holdTitle')} kind="hold" recordedAtMs={disposition.recordedAtMs}>
      {explanation !== null ? (
        <>
          <p className="text-xs text-[var(--foreground)]">{explanation.problem}</p>
          <p className="text-xs text-[var(--muted-foreground)]">{explanation.next}</p>
        </>
      ) : null}
    </OutcomeFrame>
  );
}

function DecidedOutcome({ disposition, view }: OutcomeProps): ReactElement {
  const { t } = useTranslation();
  const frame = { kind: 'decided', recordedAtMs: disposition.recordedAtMs };
  if (disposition.selectedParticipationId !== null) {
    const name = view.nameOf(disposition.selectedParticipationId);
    return (
      <OutcomeFrame {...frame} kind="selected" icon={<CheckIcon className="w-4 h-4" />} title={t('organizationMission.decision.selected', { name })}>
        <p className="text-xs text-[var(--muted-foreground)]">{t('organizationMission.decision.selectedBody', { name })}</p>
      </OutcomeFrame>
    );
  }
  if (disposition.leaderlessReason === 'EXACT_TIE') {
    const names = disposition.tiedCandidateParticipationIds.map((id) => view.nameOf(id)).join(', ');
    return (
      <OutcomeFrame {...frame} kind="tie" icon={<OrganizationHierarchyIcon className="w-4 h-4" />} title={t('organizationMission.decision.tie', { names })}>
        <p className="text-xs text-[var(--muted-foreground)]">{t('organizationMission.decision.tieBody')}</p>
      </OutcomeFrame>
    );
  }
  if (disposition.leaderlessReason === 'NO_ELIGIBLE_CANDIDATE') {
    return (
      <OutcomeFrame {...frame} kind="no-eligible" icon={<OrganizationHierarchyIcon className="w-4 h-4" />} title={t('organizationMission.decision.noEligible')}>
        <p className="text-xs text-[var(--muted-foreground)]">{t('organizationMission.decision.noEligibleBody')}</p>
      </OutcomeFrame>
    );
  }
  return (
    <OutcomeFrame {...frame} kind="performance" icon={<CheckIcon className="w-4 h-4" />} title={t('organizationMission.decision.performanceOnly')}>
      <p className="text-xs text-[var(--muted-foreground)]">{t('organizationMission.decision.performanceOnlyBody')}</p>
    </OutcomeFrame>
  );
}

/** A recorded decision exactly as the server returned it, in plain language with the next step. */
export function DispositionOutcome(props: OutcomeProps): ReactElement {
  const { t } = useTranslation();
  const { disposition } = props;
  switch (disposition.kind) {
    case 'PENDING_REVIEW':
      return <PendingReviewOutcome {...props} />;
    case 'HOLD':
      return <HoldOutcome {...props} />;
    case 'DECIDED':
      return <DecidedOutcome {...props} />;
    case 'REPLAN':
      return (
        <OutcomeFrame kind="replan" icon={<AlertIcon className="w-4 h-4" />} title={t('organizationMission.decision.replanned', { reason: disposition.reason ?? '' })} recordedAtMs={disposition.recordedAtMs} />
      );
  }
}
