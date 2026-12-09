import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { NativeTeamLeadership } from '../../../api/nativeOrganizationTypes';
import type { OrganizationMotionSummary, OrganizationTeamGovernanceState } from '../../../api/organizationGovernanceTypes';
import type { SuccessorSelectionSummary } from '../../../api/organizationSuccessionTypes';
import { TW_BTN_SECONDARY, TW_CARD, TW_SUB_CARD } from '../../../styles/twTokens';
import { formatDateTime } from '../organizationLedgerUi';
import type { ParticipantNamer } from '../missions/missionPeople';
import { BASIS_KEYS, KIND_KEYS, motionHistoryLine } from './governanceText';
import { selectionResult } from './successionRules';
import { SELECTION_HISTORY_KEYS } from './successionText';

/** The team's leadership now, and when a new recall may open after one that lacked quorum. */
export function GovernanceOverview(props: {
  readonly leadership: NativeTeamLeadership;
  readonly governance: OrganizationTeamGovernanceState;
  readonly nameOf: ParticipantNamer;
  readonly nowMs: number;
}): ReactElement {
  const { t } = useTranslation();
  const { leadership, governance } = props;
  const leaderId = leadership.leaderParticipationId;
  const lockedUntil = governance.recallLockedUntilMs !== null && props.nowMs < governance.recallLockedUntilMs ? governance.recallLockedUntilMs : null;
  return (
    <section aria-label={t('organizationGovernance.leadership.title')} className={`${TW_CARD} p-5 space-y-1`}>
      <h3 className="text-[11px] font-medium text-[var(--muted-foreground)]">{t('organizationGovernance.leadership.title')}</h3>
      <div data-testid="governance-leader" className="text-sm font-semibold text-[var(--foreground)]">
        {leadership.state === 'ACTIVE' && leaderId !== null
          ? t('organizationGovernance.leadership.ledBy', { name: props.nameOf(leaderId, leadership.leaderProfileId) })
          : t('organizationGovernance.leadership.leaderless')}
      </div>
      <p className="text-xs text-[var(--muted-foreground)]">
        {`${t(BASIS_KEYS[leadership.basis])} ${t('organization.leadership.updated', { time: formatDateTime(leadership.updatedAtMs) })}`}
      </p>
      {lockedUntil !== null ? (
        <p className="text-xs text-[var(--foreground)]">
          {t('organizationGovernance.leadership.recallLocked', { time: formatDateTime(lockedUntil) })}
        </p>
      ) : null}
    </section>
  );
}

/** Closed motions, newest first, each with how it ended. A legacy successor-election vote is a plain row. */
export function MotionHistory(props: {
  readonly motions: readonly OrganizationMotionSummary[];
  readonly shownMotionId: string | null;
  readonly onView: (motionId: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const closed = props.motions.filter((summary) => summary.state === 'CLOSED' && summary.motionId !== props.shownMotionId);
  return (
    <section aria-label={t('organizationGovernance.history.title')} className="space-y-2">
      <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('organizationGovernance.history.title')}</h3>
      {closed.length === 0 ? (
        <p className="text-xs text-[var(--muted-foreground)]">{t('organizationGovernance.history.empty')}</p>
      ) : (
        <ul className="space-y-2">
          {closed.map((summary) => (
            <li key={summary.motionId} className={`${TW_SUB_CARD} flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5`}>
              <div className="min-w-0 space-y-0.5">
                <div className="text-xs font-medium text-[var(--foreground)]">
                  {`${t(KIND_KEYS[summary.kind])} · ${motionHistoryLine(t, summary)}`}
                </div>
                <div className="text-[11px] text-[var(--muted-foreground)]">
                  {t('organizationGovernance.history.openedOn', { time: formatDateTime(summary.openedAtMs) })}
                  {summary.closedAtMs !== null ? ` · ${t('organizationGovernance.history.closedOn', { time: formatDateTime(summary.closedAtMs) })}` : ''}
                </div>
              </div>
              {summary.kind === 'RECALL' ? (
                <button
                  type="button"
                  aria-label={t('organizationGovernance.history.viewAria', { kind: t(KIND_KEYS[summary.kind]), time: formatDateTime(summary.openedAtMs) })}
                  onClick={() => { props.onView(summary.motionId); }}
                  className={TW_BTN_SECONDARY}
                >
                  {t('organizationGovernance.history.view')}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Finished successor selections, newest first, each with who was chosen or why nobody was. */
export function SelectionHistory(props: {
  readonly selections: readonly SuccessorSelectionSummary[];
  readonly shownSelectionId: string | null;
  readonly nameOf: ParticipantNamer;
  readonly onView: (selectionId: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const closed = props.selections.filter((summary) => summary.state === 'CLOSED' && summary.selectionId !== props.shownSelectionId);
  return (
    <section aria-label={t('organizationGovernance.selectionHistory.title')} className="space-y-2">
      <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('organizationGovernance.selectionHistory.title')}</h3>
      {closed.length === 0 ? (
        <p className="text-xs text-[var(--muted-foreground)]">{t('organizationGovernance.selectionHistory.empty')}</p>
      ) : (
        <ul className="space-y-2">
          {closed.map((summary) => {
            const result = selectionResult(summary);
            const name = summary.selectedParticipationId === null ? '' : props.nameOf(summary.selectedParticipationId);
            const outcome = result === null ? '' : t(SELECTION_HISTORY_KEYS[result], { name });
            return (
              <li key={summary.selectionId} className={`${TW_SUB_CARD} flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5`}>
                <div className="min-w-0 space-y-0.5">
                  <div className="text-xs font-medium text-[var(--foreground)]">{t('organizationGovernance.selectionHistory.line', { round: summary.round, outcome })}</div>
                  <div className="text-[11px] text-[var(--muted-foreground)]">
                    {t('organizationGovernance.history.openedOn', { time: formatDateTime(summary.openedAtMs) })}
                    {summary.closedAtMs !== null ? ` · ${t('organizationGovernance.history.closedOn', { time: formatDateTime(summary.closedAtMs) })}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  aria-label={t('organizationGovernance.selectionHistory.viewAria', { round: summary.round, time: formatDateTime(summary.openedAtMs) })}
                  onClick={() => { props.onView(summary.selectionId); }}
                  className={TW_BTN_SECONDARY}
                >
                  {t('organizationGovernance.history.view')}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
