import { useState, type ReactElement } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import type {
  ScheduleOccurrenceResolution,
  ScheduledJobItem,
  ScheduledOccurrence,
} from '../../api/types';
import {
  AlertIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  EditPencilIcon,
  ExternalLinkIcon,
  PlayIcon,
} from '../icons/MonolineIcons';
import {
  ActionBadgeIcon,
  OccurrenceStatusBadge,
  ScheduleOriginAndTeamBadges,
} from './ScheduledBadges';
import { ScheduledLivenessBadges } from './ScheduledLivenessBadges';
import { ScheduledOccurrenceHistory } from './ScheduledOccurrenceHistory';
import {
  actionName,
  dagPolicyKey,
  formatScheduledTime,
  formatTrigger,
  hasUnresolvedScheduleOccurrence,
  isResolvableScheduleOccurrence,
  occurrenceReasonText,
  runBlockReason,
  scheduledHistoryOccurrences,
  scheduleIndicatorDotClass,
  type ScheduleTargetDirectory,
} from './scheduledViewHelpers';

export interface ScheduledJobCardProps {
  readonly job: ScheduledJobItem;
  readonly busy: boolean;
  readonly gatewayOnline: boolean;
  /** Loaded organization data for naming a native team target. */
  readonly targetDirectory?: ScheduleTargetDirectory | undefined;
  readonly runNowBlockedReason?: string | null | undefined;
  readonly runNowRetrying?: boolean | undefined;
  /** Absent for a schedule outside every project: it can only be paused, resumed or deleted. */
  readonly onRunNow?: ((job: ScheduledJobItem) => void) | undefined;
  readonly onToggle: (job: ScheduledJobItem) => void;
  readonly onEdit?: ((job: ScheduledJobItem) => void) | undefined;
  readonly onDelete: (job: ScheduledJobItem) => void;
  readonly onOpenOccurrence?: (
    (job: ScheduledJobItem, occurrence: ScheduledOccurrence) => void
  ) | undefined;
  readonly onResolveOccurrence?: (
    (occurrenceId: string, resolution: ScheduleOccurrenceResolution) => void
  ) | undefined;
}

function nextScheduledTime(job: ScheduledJobItem, t: TFunction): string | null {
  if (!job.enabled || job.nextRunAtMs === null) return null;
  return t('admin.scheduled.nextRun', { time: formatScheduledTime(job.nextRunAtMs, job.trigger?.timezone ?? null) });
}

function ScheduledJobFooter({
  job,
  historyExpanded,
  hasDispatchUnknown,
  onToggleHistory,
  onOpenOccurrence,
}: {
  readonly job: ScheduledJobItem;
  readonly historyExpanded: boolean;
  readonly hasDispatchUnknown: boolean;
  readonly onToggleHistory: () => void;
  readonly onOpenOccurrence?: (
    (job: ScheduledJobItem, occurrence: ScheduledOccurrence) => void
  ) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const occurrence = job.lastOccurrence;
  const tz = job.trigger?.timezone ?? null;
  const reason = occurrence === null ? null : occurrenceReasonText(occurrence, t);
  const historyOccurrences = scheduledHistoryOccurrences(job);
  const nextRunText = nextScheduledTime(job, t);

  return (
    <div className="pt-2.5 border-t border-[var(--card-border)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted-foreground)]">
      <div className="flex flex-wrap items-center gap-2">
        <span>
          {t('admin.scheduled.workspaceLabel')}{' '}
          <strong className="font-medium text-[var(--foreground)]">{job.workspaceName}</strong>
        </span>
        {nextRunText !== null ? (
          <span className="font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
            · {nextRunText}
          </span>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {occurrence !== null && !historyExpanded ? (
          <>
            <OccurrenceStatusBadge occurrence={occurrence} />
            <span className="font-mono text-[11px] tabular-nums">
              {formatScheduledTime(occurrence.dueAtMs, tz)}
            </span>
            {occurrence.executionId !== null ? (
              onOpenOccurrence !== undefined ? (
                <button
                  type="button"
                  onClick={() => onOpenOccurrence(job, occurrence)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--secondary)] hover:opacity-85 text-[11px] text-[var(--link)]"
                >
                  <span>{t('admin.scheduled.openResult')}</span>
                  <span className="font-mono underline underline-offset-2">
                    {occurrence.executionId.slice(0, 12)}
                  </span>
                  <ExternalLinkIcon className="w-3 h-3 shrink-0" />
                </button>
              ) : (
                <span className="font-mono text-[11px]">{occurrence.executionId}</span>
              )
            ) : null}
            {reason !== null ? (
              <span className="text-[var(--error)]" title={occurrence.error ?? undefined}>
                · {reason}
              </span>
            ) : null}
            {occurrence.resultSummary !== null && occurrence.resultSummary.trim().length > 0 ? (
              <p className="w-full text-xs text-[var(--foreground)]/85 leading-relaxed line-clamp-2 break-words">
                {occurrence.resultSummary}
              </p>
            ) : null}
          </>
        ) : occurrence !== null ? null : job.lastRunStatus !== null ? (
          <span>{t('admin.scheduled.lastRunStatus', { status: job.lastRunStatus })}</span>
        ) : nextRunText === null ? (
          <span>{t('admin.scheduled.noRunsYet')}</span>
        ) : null}

        {historyOccurrences.length > 0 ? (
          <button
            type="button"
            data-testid={`schedule-history-toggle-${job.scheduleId}`}
            aria-expanded={historyExpanded}
            onClick={onToggleHistory}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] hover:bg-[var(--secondary)] text-[11px] font-medium text-[var(--foreground)]"
          >
            {historyExpanded ? (
              <ChevronDownIcon className="w-3 h-3 shrink-0" />
            ) : (
              <ChevronRightIcon className="w-3 h-3 shrink-0" />
            )}
            <span>{t('admin.scheduled.historyToggle', { n: historyOccurrences.length })}</span>
            {hasDispatchUnknown ? (
              <span className="inline-flex items-center gap-0.5 text-[var(--error)] font-semibold">
                <AlertIcon className="w-3 h-3 shrink-0" />
                <span>{t('admin.scheduled.historyNeedsCheck')}</span>
              </span>
            ) : null}
          </button>
        ) : null}
      </div>
    </div>
  );
}

function ScheduledJobAlerts({
  job,
  showRunBlocked,
  runBlockedReason,
}: {
  readonly job: ScheduledJobItem;
  readonly showRunBlocked: boolean;
  readonly runBlockedReason: string | null;
}): ReactElement | null {
  const { t } = useTranslation();
  const hasIndeterminate = job.lastOccurrence?.error?.includes('INDETERMINATE') === true;
  if (!hasIndeterminate && (!showRunBlocked || runBlockedReason === null)) {
    return null;
  }
  return (
    <>
      {hasIndeterminate ? (
        <p
          role="alert"
          data-testid={`schedule-indeterminate-warning-${job.scheduleId}`}
          className="text-xs font-medium text-[var(--error)] leading-relaxed"
        >
          {t('admin.scheduled.indeterminateWarning')}
        </p>
      ) : null}
      {showRunBlocked && runBlockedReason !== null ? (
        <p className="text-xs text-[var(--warning)] leading-relaxed">
          {runBlockedReason}
        </p>
      ) : null}
    </>
  );
}

function ScheduledJobHeaderButtons({
  job,
  busy,
  gatewayOnline,
  runDisabled,
  toggleDisabled,
  runNowRetrying,
  runBlockedReason,
  onRunNow,
  onToggle,
  onEdit,
  onDelete,
}: {
  readonly job: ScheduledJobItem;
  readonly busy: boolean;
  readonly gatewayOnline: boolean;
  readonly runDisabled: boolean;
  readonly toggleDisabled: boolean;
  readonly runNowRetrying: boolean;
  readonly runBlockedReason: string | null;
  readonly onRunNow?: ((job: ScheduledJobItem) => void) | undefined;
  readonly onToggle: (job: ScheduledJobItem) => void;
  readonly onEdit?: ((job: ScheduledJobItem) => void) | undefined;
  readonly onDelete: (job: ScheduledJobItem) => void;
}): ReactElement {
  const { t } = useTranslation();
  const runLabel = busy
    ? t('admin.scheduled.queuing')
    : runNowRetrying && runBlockedReason === null
      ? t('admin.scheduled.retryRunNow')
      : t('admin.scheduled.runNow');
  return (
    <div className="flex max-w-full flex-wrap items-center gap-1.5">
      {onRunNow !== undefined ? (
        <button
          type="button"
          disabled={runDisabled}
          title={t('admin.scheduled.runNowHelp')}
          onClick={() => onRunNow(job)}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[var(--foreground)] text-[var(--background)] text-xs font-medium hover:opacity-90 disabled:opacity-45"
        >
          <PlayIcon className="w-3 h-3" />
          <span>{runLabel}</span>
        </button>
      ) : null}
      <button
        type="button"
        disabled={toggleDisabled}
        onClick={() => onToggle(job)}
        className="px-2.5 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] disabled:opacity-45"
      >
        {job.enabled ? t('admin.scheduled.pauseNewRuns') : t('admin.scheduled.enable')}
      </button>
      {onEdit !== undefined ? (
        <button
          type="button"
          data-testid={`schedule-edit-${job.scheduleId}`}
          disabled={busy || !gatewayOnline}
          onClick={() => onEdit(job)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] disabled:opacity-45"
        >
          <EditPencilIcon className="w-3 h-3" />
          <span>{t('admin.scheduled.edit')}</span>
        </button>
      ) : null}
      <button
        type="button"
        disabled={busy}
        onClick={() => onDelete(job)}
        className="px-2 py-1.5 rounded-xl text-xs text-[var(--muted-foreground)] hover:text-[var(--error)] disabled:opacity-45"
      >
        {t('admin.scheduled.delete')}
      </button>
    </div>
  );
}

export function ScheduledJobCard(props: ScheduledJobCardProps): ReactElement {
  const { t } = useTranslation();
  const { job, busy } = props;
  const historyOccurrences = scheduledHistoryOccurrences(job);
  const hasDispatchUnknown = historyOccurrences.some(
    (occ) => isResolvableScheduleOccurrence(occ.status),
  );
  const hasUnresolvedOccurrence = hasUnresolvedScheduleOccurrence(job);
  const [manualToggleOpen, setManualToggleOpen] = useState<boolean | null>(null);
  const historyExpanded = manualToggleOpen ?? hasUnresolvedOccurrence;
  const runBlockedReason = props.runNowBlockedReason ?? runBlockReason(job, t);
  const runDisabled = busy || !props.gatewayOnline || runBlockedReason !== null;
  const toggleDisabled =
    busy || !props.gatewayOnline || (!job.enabled && job.approvalState !== 'approved');
  const policyKey = dagPolicyKey(job.action);

  return (
    <article
      data-testid={`scheduled-job-card-${job.scheduleId}`}
      data-schedule-focus-id={job.scheduleId}
      tabIndex={-1}
      aria-label={job.title}
      className="p-4 rounded-2xl border border-[var(--card-border)] bg-[var(--card)] space-y-3 focus:outline-none focus:ring-2 focus:ring-[var(--link)]"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 basis-64 grow space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span
              aria-hidden="true"
              className={`w-2 h-2 rounded-full shrink-0 ${scheduleIndicatorDotClass(job)}`}
            />
            <span className="text-sm font-semibold text-[var(--foreground)]">{job.title}</span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)]">
              <ActionBadgeIcon action={job.action} />
              <span>{actionName(job.action, t)}</span>
            </span>
            {policyKey !== null ? (
              <span className="px-2 py-0.5 rounded-lg bg-[var(--secondary)] text-[11px] font-medium text-[var(--muted-foreground)]">
                {t(policyKey)}
              </span>
            ) : null}
            <ScheduleOriginAndTeamBadges job={job} targetDirectory={props.targetDirectory} />
            <ScheduledLivenessBadges job={job} />
            <span className="px-2 py-0.5 rounded-lg bg-[var(--secondary)] font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
              {formatTrigger(job, t)}
            </span>
            {job.skillPackageId !== null ? (
              <span className="px-2 py-0.5 rounded-lg bg-[var(--sidebar)] border border-[var(--card-border)] font-mono text-[11px] text-[var(--link)]">
                ${job.skillPackageId}
              </span>
            ) : null}
          </div>
          <p className="text-xs text-[var(--muted-foreground)] leading-relaxed break-words">
            {job.promptText}
          </p>
        </div>

        <ScheduledJobHeaderButtons
          job={job}
          busy={busy}
          gatewayOnline={props.gatewayOnline}
          runDisabled={runDisabled}
          toggleDisabled={toggleDisabled}
          runNowRetrying={props.runNowRetrying === true}
          runBlockedReason={runBlockedReason}
          onRunNow={props.onRunNow}
          onToggle={props.onToggle}
          onEdit={props.onEdit}
          onDelete={props.onDelete}
        />
      </div>

      <ScheduledJobAlerts
        job={job}
        showRunBlocked={props.onRunNow !== undefined}
        runBlockedReason={runBlockedReason}
      />

      <ScheduledJobFooter
        job={job}
        historyExpanded={historyExpanded}
        hasDispatchUnknown={hasDispatchUnknown}
        onToggleHistory={() => setManualToggleOpen(!historyExpanded)}
        onOpenOccurrence={props.onOpenOccurrence}
      />

      {historyExpanded ? (
        <ScheduledOccurrenceHistory
          job={job}
          busy={busy}
          gatewayOnline={props.gatewayOnline}
          onOpenOccurrence={props.onOpenOccurrence}
          onResolveOccurrence={props.onResolveOccurrence}
        />
      ) : null}
    </article>
  );
}
