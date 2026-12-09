import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_CARD, TW_SUB_CARD } from '../../../styles/twTokens';
import { formatDateTime } from '../organizationLedgerUi';

/** One waiting signal in words: who it is about and when it was found, then its facts. */
export interface SignalItem {
  readonly signalId: string;
  readonly line: string;
  readonly facts: readonly string[];
  readonly retryAfterMs: number | null;
}

/**
 * When the system checks a signal: after what is open now, after its retry time, or soon. A signal that
 * cannot move at all says why, in the warning tone.
 */
function SignalStatus(props: { readonly item: SignalItem; readonly held: boolean; readonly stuck: string | null; readonly nowMs: number }): ReactElement {
  const { t } = useTranslation();
  if (props.stuck !== null) return <p className="text-[11px] font-medium text-[var(--warning)] leading-relaxed">{props.stuck}</p>;
  const retry = props.item.retryAfterMs;
  let text = t('organizationGovernance.signals.soon');
  if (props.held) text = t('organizationGovernance.signals.held');
  else if (retry !== null && props.nowMs < retry) text = t('organizationGovernance.signals.retry', { time: formatDateTime(retry) });
  return <p className="text-[11px] text-[var(--muted-foreground)] leading-relaxed">{text}</p>;
}

/** Facts the system found against a leader or the Orchestrator, waiting to be checked, oldest first. */
export function PendingSignals(props: {
  readonly title: string;
  readonly hint: string;
  readonly items: readonly SignalItem[];
  /** A vote, selection or owner decision is open; the system checks the signals after it. */
  readonly held: boolean;
  /** Why the signals cannot move at all now, or null. */
  readonly stuck: string | null;
  readonly nowMs: number;
}): ReactElement | null {
  if (props.items.length === 0) return null;
  return (
    <section aria-label={props.title} className={`${TW_CARD} p-5 space-y-3`}>
      <div className="space-y-0.5">
        <h3 className="text-sm font-semibold text-[var(--foreground)]">{props.title}</h3>
        <p className="text-[11px] text-[var(--muted-foreground)] leading-relaxed">{props.hint}</p>
      </div>
      <ul className="space-y-2">
        {props.items.map((item) => (
          <li key={item.signalId} data-testid={`signal-${item.signalId}`} className={`${TW_SUB_CARD} space-y-0.5 px-3.5 py-2.5`}>
            <p className="text-xs font-medium text-[var(--foreground)]">{item.line}</p>
            {item.facts.map((line) => <p key={line} className="text-xs text-[var(--foreground)] leading-relaxed">{line}</p>)}
            <SignalStatus item={item} held={props.held} stuck={props.stuck} nowMs={props.nowMs} />
          </li>
        ))}
      </ul>
    </section>
  );
}
