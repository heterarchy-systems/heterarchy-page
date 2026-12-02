import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { formatRelativeAge } from '../../config/relativeAge';
import type { ThreadSummary } from '../types/uiModels';
import { useMinuteClock } from './minuteClock';

const DISCUSSION_STATUS_AGE_KEYS = {
  running: 'threads.age.running',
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
