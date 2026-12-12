import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  ScheduleApprovalDecision,
  ScheduledJobItem,
} from '../../api/types';
import {
  BanSlashCircleIcon,
  CheckIcon,
  EditPencilIcon,
  ShieldIcon,
} from '../icons/MonolineIcons';
import {
  ActionBadgeIcon,
  ScheduleOriginAndTeamBadges,
} from './ScheduledBadges';
import { actionName, formatTrigger, type ScheduleTargetDirectory } from './scheduledViewHelpers';

export interface ScheduledCeoApprovalQueueProps {
  readonly pendingSchedules: readonly ScheduledJobItem[];
  readonly busyScheduleId: string | null;
  readonly gatewayOnline: boolean;
  readonly onDecideApproval: (scheduleId: string, decision: ScheduleApprovalDecision) => void;
  readonly onEditSchedule: (job: ScheduledJobItem) => void;
  readonly targetDirectory?: ScheduleTargetDirectory | undefined;
}

export function ScheduledCeoApprovalQueue(
  props: ScheduledCeoApprovalQueueProps,
): ReactElement | null {
  const { t } = useTranslation();
  if (props.pendingSchedules.length === 0) return null;

  return (
    <section
      aria-label={t('admin.scheduled.ceoQueueHeading', { n: props.pendingSchedules.length })}
      data-testid="scheduled-ceo-approval-queue"
      className="rounded-2xl border border-[var(--warning)]/35 bg-[var(--card)] p-5 space-y-3.5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--foreground)]">
            <ShieldIcon className="w-4 h-4 text-[var(--warning)] shrink-0" />
            <span>{t('admin.scheduled.ceoQueueHeading', { n: props.pendingSchedules.length })}</span>
          </h3>
          <p className="text-xs text-[var(--muted-foreground)]">
            {t('admin.scheduled.ceoQueueDesc')}
          </p>
        </div>
      </div>

      <div className="space-y-2.5">
        {props.pendingSchedules.map((job) => {
          const busy = props.busyScheduleId === job.scheduleId;
          const controlsDisabled = busy || !props.gatewayOnline;
          const reason =
            job.escalationReason !== null && job.escalationReason.trim().length > 0
              ? job.escalationReason
              : t('admin.scheduled.ceoDefaultReason');

          return (
            <article
              key={job.scheduleId}
              data-testid={`ceo-pending-schedule-${job.scheduleId}`}
              data-schedule-focus-id={job.scheduleId}
              tabIndex={-1}
              aria-label={job.title}
              className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)]/65 p-3.5 space-y-2 focus:outline-none focus:ring-2 focus:ring-[var(--link)]"
            >
              <div className="flex flex-wrap items-start justify-between gap-2.5">
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-semibold text-[var(--foreground)]">{job.title}</span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--secondary)] text-[11px] font-medium text-[var(--foreground)]">
                      <ActionBadgeIcon action={job.action} />
                      <span>{actionName(job.action, t)}</span>
                    </span>
                    <ScheduleOriginAndTeamBadges
                      job={job}
                      targetDirectory={props.targetDirectory}
                      showApprovalBadge={false}
                    />
                    <span className="px-2 py-0.5 rounded-lg bg-[var(--secondary)] font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
                      {formatTrigger(job, t)}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--warning)] font-medium leading-relaxed">
                    {reason}
                  </p>
                  <p className="text-xs text-[var(--muted-foreground)] line-clamp-2 break-words">
                    {job.promptText}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    data-testid={`schedule-approve-${job.scheduleId}`}
                    disabled={controlsDisabled}
                    onClick={() => props.onDecideApproval(job.scheduleId, 'approve')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[var(--foreground)] text-[var(--background)] text-xs font-semibold hover:opacity-90 disabled:opacity-45"
                  >
                    <CheckIcon className="w-3.5 h-3.5" />
                    <span>{t('admin.scheduled.ceoApprove')}</span>
                  </button>
                  <button
                    type="button"
                    data-testid={`schedule-reject-${job.scheduleId}`}
                    disabled={controlsDisabled}
                    onClick={() => props.onDecideApproval(job.scheduleId, 'reject')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[var(--error)]/35 bg-[var(--background)] text-xs font-medium text-[var(--error)] hover:bg-[var(--error)]/10 disabled:opacity-45"
                  >
                    <BanSlashCircleIcon className="w-3.5 h-3.5" />
                    <span>{t('admin.scheduled.ceoReject')}</span>
                  </button>
                  <button
                    type="button"
                    disabled={controlsDisabled}
                    onClick={() => props.onEditSchedule(job)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] disabled:opacity-45"
                  >
                    <EditPencilIcon className="w-3 h-3" />
                    <span>{t('admin.scheduled.edit')}</span>
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
