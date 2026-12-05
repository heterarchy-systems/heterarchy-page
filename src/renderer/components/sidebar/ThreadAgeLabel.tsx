import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { formatRelativeAge } from '../../config/relativeAge';
import { CheckIcon } from '../icons/MonolineIcons';
import type { ThreadSummary } from '../types/uiModels';
import { useMinuteClock } from './minuteClock';

const DISCUSSION_STATUS_AGE_KEYS = {
  running: 'threads.age.running',
  needs_decision: 'threads.age.needsDecision',
  incomplete: 'threads.age.incomplete',
  partial: 'threads.age.partial',
  unavailable: 'threads.age.unavailable',
} as const;

function UpdatedAtAge({ thread, updatedAtMs }: { readonly thread: ThreadSummary; readonly updatedAtMs: number }): string {
  const { t } = useTranslation();
  const nowMs = useMinuteClock();
  if (thread.kind === 'discussion' && thread.status !== undefined && thread.status !== 'completed') {
    return t(DISCUSSION_STATUS_AGE_KEYS[thread.status]);
  }
  return formatRelativeAge(t, nowMs, updatedAtMs);
}

/**
 * Sidebar age text formatted at render time from `updatedAtMs`, so it follows the active locale
 * and keeps ageing. Summaries without raw timing fall back to their precomputed `relativeAge`.
 */
export function ThreadAgeLabel({ thread }: { readonly thread: ThreadSummary }): ReactElement {
  return (
    <span className="text-[11px] text-[var(--muted-foreground)] tabular-nums">
      {thread.updatedAtMs === undefined ? (
        thread.relativeAge
      ) : (
        <UpdatedAtAge thread={thread} updatedAtMs={thread.updatedAtMs} />
      )}
    </span>
  );
}

export function ThreadExecutionStatusBadge({
  thread,
  isExecution,
}: {
  readonly thread: ThreadSummary;
  readonly isExecution: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!isExecution && thread.swarmRunId === null) {
    return null;
  }
  if (thread.status === 'completed') {
    return (
      <span
        data-testid={`thread-completed-check-${thread.id}`}
        title={t('threads.flowCompleted')}
        className="inline-flex size-4 items-center justify-center rounded-full bg-[var(--success-soft)] text-[var(--success)]"
      >
        <CheckIcon className="w-2.5 h-2.5" />
      </span>
    );
  }
  if (thread.status === 'needs_decision' || thread.status === 'incomplete') {
    const isDecision = thread.status === 'needs_decision';
    return (
      <span
        data-testid={
          isDecision
            ? `thread-decision-badge-${thread.id}`
            : `thread-hold-badge-${thread.id}`
        }
        title={t(isDecision ? 'threads.flowNeedsDecision' : 'threads.flowHold')}
        className="inline-flex items-center rounded-full bg-[var(--warning-soft)] px-1.5 py-0.5 text-[10px] font-semibold leading-none text-[var(--warning)]"
      >
        {t(isDecision ? 'threads.age.needsDecision' : 'threads.age.incomplete')}
      </span>
    );
  }
  return null;
}
