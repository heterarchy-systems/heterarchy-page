import type { ReactElement, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { OrchestratorHistory as History } from '../../../api/orchestratorGovernanceTypes';
import { TW_BTN_SECONDARY, TW_CARD, TW_SUB_CARD } from '../../../styles/twTokens';
import { formatDateTime } from '../organizationLedgerUi';
import type { ParticipantNamer } from '../missions/missionPeople';
import { decisionSummaryOutcome, motionSummaryOutcome, selectionSummaryOutcome } from './orchestratorText';

const MUTED = 'text-[var(--muted-foreground)]';

function Group({ title, empty, children }: { readonly title: string; readonly empty: boolean; readonly children: ReactNode }): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="space-y-1.5">
      <h4 className="text-xs font-semibold text-[var(--foreground)]">{title}</h4>
      {empty ? <p className={`text-xs ${MUTED}`}>{t('orchestratorGovernance.history.empty')}</p> : <ul className="space-y-1.5">{children}</ul>}
    </div>
  );
}

function Row(props: {
  readonly testId: string;
  readonly line: string;
  readonly details: readonly string[];
  /** A step that did not happen as asked (a round that did not run) reads in the warning tone. */
  readonly warn?: boolean;
  readonly shown?: boolean;
  readonly onView?: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <li data-testid={props.testId} className={`${TW_SUB_CARD} flex flex-wrap items-center justify-between gap-2 px-3.5 py-2`}>
      <div className="min-w-0 space-y-0.5">
        <p className="text-xs text-[var(--foreground)]">{props.line}</p>
        {props.details.map((detail) => (
          <p key={detail} className={`text-[11px] ${props.warn === true ? 'font-medium text-[var(--warning)]' : MUTED}`}>{detail}</p>
        ))}
      </div>
      {props.onView !== undefined ? (
        props.shown === true ? (
          <span className={`text-[11px] ${MUTED}`}>{t('orchestratorGovernance.history.shown')}</span>
        ) : (
          <button type="button" onClick={props.onView} className={TW_BTN_SECONDARY}>{t('orchestratorGovernance.history.view')}</button>
        )
      ) : null}
    </li>
  );
}

/** Earlier Orchestrators, votes, selection rounds and the owner's decisions, newest first; votes and rounds open in full. */
export function OrchestratorHistory(props: {
  readonly history: History;
  readonly nameOf: ParticipantNamer;
  readonly shownMotionId: string | null;
  readonly shownSelectionId: string | null;
  readonly onViewMotion: (motionId: string) => void;
  readonly onViewSelection: (selectionId: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const { history, nameOf } = props;
  return (
    <section aria-label={t('orchestratorGovernance.history.title')} className={`${TW_CARD} p-5 space-y-4`}>
      <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('orchestratorGovernance.history.title')}</h3>
      <Group title={t('orchestratorGovernance.history.votes.title')} empty={history.motions.length === 0}>
        {history.motions.map((item) => (
          <Row
            key={item.motionId}
            testId={`org-motion-${item.motionId}`}
            line={t(`orchestratorGovernance.history.votes.origin.${item.origin}`, { time: formatDateTime(item.openedAtMs) })}
            details={[motionSummaryOutcome(t, item)]}
            warn={item.voidReason === 'NOT_RUN'}
            shown={props.shownMotionId === item.motionId}
            onView={() => { props.onViewMotion(item.motionId); }}
          />
        ))}
      </Group>
      <Group title={t('orchestratorGovernance.history.selections.title')} empty={history.selections.length === 0}>
        {history.selections.map((item) => (
          <Row
            key={item.selectionId}
            testId={`org-selection-${item.selectionId}`}
            line={t('orchestratorGovernance.history.selections.line', { round: item.round, time: formatDateTime(item.openedAtMs) })}
            details={[
              selectionSummaryOutcome(t, item),
              ...(item.countsAsFailedRound === true ? [t('orchestratorGovernance.selection.failed')] : []),
            ]}
            warn={item.voidReason === 'NOT_RUN'}
            shown={props.shownSelectionId === item.selectionId}
            onView={() => { props.onViewSelection(item.selectionId); }}
          />
        ))}
      </Group>
      <Group title={t('orchestratorGovernance.history.decisions.title')} empty={history.decisions.length === 0}>
        {history.decisions.map((item) => (
          <Row
            key={item.decisionId}
            testId={`org-decision-${item.decisionId}`}
            line={t('orchestratorGovernance.history.decisions.line', {
              kind: t(`orchestratorGovernance.history.decisions.kind.${item.kind}`),
              time: formatDateTime(item.openedAtMs),
            })}
            details={decisionSummaryOutcome(t, item)}
          />
        ))}
      </Group>
      <Group title={t('orchestratorGovernance.history.seats.title')} empty={history.seats.length === 0}>
        {history.seats.map((item) => (
          <Row
            key={item.seatRevision}
            testId={`org-seat-${String(item.seatRevision)}`}
            line={t('orchestratorGovernance.history.seats.line', {
              name: item.actor.displayName ?? nameOf(item.actor.participationId, item.actor.profileId),
              from: formatDateTime(item.seatedAtMs),
              to: formatDateTime(item.endedAtMs),
            })}
            details={[t(`orchestratorGovernance.history.seats.basis.${item.basis}`)]}
          />
        ))}
      </Group>
    </section>
  );
}
