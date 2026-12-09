import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { RecallSignal } from '../../../api/organizationRecallTypes';
import { TW_CARD, TW_SUB_CARD } from '../../../styles/twTokens';
import { formatDateTime } from '../organizationLedgerUi';
import type { ParticipantNamer } from '../missions/missionPeople';
import { signalFactLines } from './recallVoteModel';

/** When the system checks a signal: after what is open now, after its retry time, or soon. Never why it waits. */
function SignalStatus({ signal, held, nowMs }: { readonly signal: RecallSignal; readonly held: boolean; readonly nowMs: number }): ReactElement {
  const { t } = useTranslation();
  const retry = signal.retryAfterMs;
  let text = t('organizationGovernance.signals.soon');
  if (held) text = t('organizationGovernance.signals.held');
  else if (retry !== null && nowMs < retry) text = t('organizationGovernance.signals.retry', { time: formatDateTime(retry) });
  return <p className="text-[11px] text-[var(--muted-foreground)] leading-relaxed">{text}</p>;
}

/** Facts the system found against the team's leader, waiting to be checked, oldest first. */
export function PendingSignals(props: {
  readonly signals: readonly RecallSignal[];
  /** A vote, selection or owner decision is open; the system checks the signals after it. */
  readonly held: boolean;
  readonly nameOf: ParticipantNamer;
  readonly nowMs: number;
}): ReactElement | null {
  const { t } = useTranslation();
  if (props.signals.length === 0) return null;
  return (
    <section aria-label={t('organizationGovernance.signals.title')} className={`${TW_CARD} p-5 space-y-3`}>
      <div className="space-y-0.5">
        <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('organizationGovernance.signals.title')}</h3>
        <p className="text-[11px] text-[var(--muted-foreground)] leading-relaxed">{t('organizationGovernance.signals.hint')}</p>
      </div>
      <ul className="space-y-2">
        {props.signals.map((signal) => (
          <li key={signal.signalId} data-testid={`signal-${signal.signalId}`} className={`${TW_SUB_CARD} space-y-0.5 px-3.5 py-2.5`}>
            <p className="text-xs font-medium text-[var(--foreground)]">
              {t('organizationGovernance.signals.line', { name: props.nameOf(signal.leaderParticipationId), time: formatDateTime(signal.detectedAtMs) })}
            </p>
            {signalFactLines(t, signal).map((line) => <p key={line} className="text-xs text-[var(--foreground)] leading-relaxed">{line}</p>)}
            <SignalStatus signal={signal} held={props.held} nowMs={props.nowMs} />
          </li>
        ))}
      </ul>
    </section>
  );
}
