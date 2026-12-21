import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  ScheduleOccurrenceResolution,
  ScheduledJobItem,
  ScheduledOccurrence,
} from '../../api/types';
import {
  BanSlashCircleIcon,
  CheckIcon,
  ExternalLinkIcon,
} from '../icons/MonolineIcons';
import { OccurrenceStatusBadge } from './ScheduledBadges';
import {
  formatScheduledTime,
  isResolvableScheduleOccurrence,
  occurrenceReasonText,
  scheduledHistoryOccurrences,
} from './scheduledViewHelpers';

export interface ScheduledOccurrenceHistoryProps {
  readonly job: ScheduledJobItem;
  readonly busy: boolean;
  readonly gatewayOnline: boolean;
  readonly onOpenOccurrence?: (
    (job: ScheduledJobItem, occurrence: ScheduledOccurrence) => void
  ) | undefined;
  readonly onResolveOccurrence?: (
    (occurrenceId: string, resolution: ScheduleOccurrenceResolution) => void
  ) | undefined;
}

export function ScheduledOccurrenceHistory(
  props: ScheduledOccurrenceHistoryProps,
): ReactElement | null {
  const { t } = useTranslation();
  const { job } = props;
  const occurrences = scheduledHistoryOccurrences(job);
  if (occurrences.length === 0) return null;
  const tz = job.trigger?.timezone ?? null;
  const resolveDisabled = props.busy || !props.gatewayOnline;

  return (
    <div
      data-testid={`schedule-occurrence-history-${job.scheduleId}`}
      className="pt-2.5 border-t border-[var(--card-border)] space-y-2"
    >
      {occurrences.map((occurrence) => (
        <div
          key={occurrence.occurrenceId}
          data-testid={`schedule-occurrence-row-${occurrence.occurrenceId}`}
          className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)]/60 px-3 py-2.5 space-y-1.5 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <OccurrenceStatusBadge occurrence={occurrence} />
              <span className="font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
                {formatScheduledTime(occurrence.dueAtMs, tz)}
              </span>
              {occurrence.executionId !== null ? (
                props.onOpenOccurrence !== undefined ? (
                  <button
                    type="button"
                    onClick={() => props.onOpenOccurrence?.(job, occurrence)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--secondary)] hover:opacity-85 text-[11px] text-[var(--link)]"
                  >
                    <span>{t('admin.scheduled.openResult')}</span>
                    <span className="font-mono underline underline-offset-2">
                      {occurrence.executionId.slice(0, 12)}
                    </span>
                    <ExternalLinkIcon className="w-3 h-3 shrink-0" />
                  </button>
                ) : (
                  <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
                    {occurrence.executionId}
                  </span>
                )
              ) : null}
            </div>

            {isResolvableScheduleOccurrence(occurrence.status) &&
            props.onResolveOccurrence !== undefined ? (
              <div
                data-testid={`resolve-occurrence-${occurrence.occurrenceId}`}
                className="flex flex-wrap items-center gap-1.5"
              >
                <span className="text-[11px] font-medium text-[var(--muted-foreground)]">
                  {t('admin.scheduled.resolveLabel')}
                </span>
                <button
                  type="button"
                  data-testid={`resolve-mark-failed-${occurrence.occurrenceId}`}
                  disabled={resolveDisabled}
                  onClick={() =>
                    props.onResolveOccurrence?.(occurrence.occurrenceId, 'mark_failed')
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--error)]/35 bg-[var(--background)] text-[11px] font-medium text-[var(--error)] hover:bg-[var(--error)]/10 disabled:opacity-45"
                >
                  <BanSlashCircleIcon className="w-3 h-3" />
                  <span>{t('admin.scheduled.resolveMarkFailed')}</span>
                </button>
                <button
                  type="button"
                  data-testid={`resolve-mark-completed-${occurrence.occurrenceId}`}
                  disabled={resolveDisabled}
                  onClick={() =>
                    props.onResolveOccurrence?.(occurrence.occurrenceId, 'mark_completed')
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--success)]/35 bg-[var(--background)] text-[11px] font-medium text-[var(--success)] hover:bg-[var(--success)]/10 disabled:opacity-45"
                >
                  <CheckIcon className="w-3 h-3" />
                  <span>{t('admin.scheduled.resolveMarkCompleted')}</span>
                </button>
              </div>
            ) : null}
          </div>

          {occurrence.resultSummary !== null && occurrence.resultSummary.trim().length > 0 ? (
            <p className="text-xs text-[var(--foreground)]/85 leading-relaxed line-clamp-2 break-words">
              {occurrence.resultSummary}
            </p>
          ) : null}

          {occurrenceReasonText(occurrence, t) !== null ? (
            <p
              className="text-xs text-[var(--error)] leading-relaxed break-words"
              title={occurrence.error ?? undefined}
            >
              {occurrenceReasonText(occurrence, t)}
            </p>
          ) : null}
        </div>
      ))}
    </div>
  );
}
