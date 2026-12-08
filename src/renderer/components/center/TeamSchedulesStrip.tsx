import { useMemo, type ReactElement } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import type { ScheduledJobItem } from '../../api/types';
import { TW_BTN_SECONDARY } from '../../styles/twTokens';
import { PlusIcon, ScheduledIcon } from '../icons/MonolineIcons';
import { formatScheduledTime } from './scheduledViewHelpers';

export interface TeamSchedulesStripProps {
  readonly teamId: string;
  readonly isRetired: boolean;
  readonly schedules?: readonly ScheduledJobItem[] | undefined;
  readonly onOpenTeamSchedule?: ((teamId: string) => void) | undefined;
}

function resolveTeamScheduleBadge(
  job: ScheduledJobItem,
  t: TFunction,
): { readonly label: string; readonly className: string } {
  if (job.approvalState === 'pending_ceo_approval') {
    return {
      label: t('organization.schedules.statusPendingCeo'),
      className: 'bg-[var(--warning)]/15 text-[var(--warning)] border-[var(--warning)]/35',
    };
  }
  if (job.approvalState === 'rejected') {
    return {
      label: t('organization.schedules.statusRejected'),
      className: 'bg-[var(--error)]/12 text-[var(--error)] border-[var(--error)]/30',
    };
  }
  if (job.enabled) {
    return {
      label: t('organization.schedules.statusActive'),
      className: 'bg-[var(--success)]/12 text-[var(--success)] border-[var(--success)]/30',
    };
  }
  return {
    label: t('organization.schedules.statusPaused'),
    className: 'bg-[var(--secondary)] text-[var(--muted-foreground)] border-[var(--card-border)]',
  };
}

function TeamScheduleItemRow({ job }: { readonly job: ScheduledJobItem }): ReactElement {
  const { t } = useTranslation();
  const badge = resolveTeamScheduleBadge(job, t);
  const tz = job.trigger?.timezone ?? null;
  const nextRunText =
    job.enabled && job.nextRunAtMs !== null
      ? t('organization.schedules.nextRunShort', {
          time: formatScheduledTime(job.nextRunAtMs, tz),
        })
      : null;

  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-3 py-1.5 text-xs">
      <div className="flex flex-wrap items-center gap-2 min-w-0">
        <span className="font-medium text-[var(--foreground)] truncate">{job.title}</span>
        <span className={`px-2 py-0.5 rounded-lg border text-[11px] font-medium ${badge.className}`}>
          {badge.label}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
        <span>{job.frequencyLabel}</span>
        {nextRunText !== null ? <span>· {nextRunText}</span> : null}
      </div>
    </li>
  );
}

export function TeamSchedulesStrip(props: TeamSchedulesStripProps): ReactElement {
  const { t } = useTranslation();
  const teamSchedules = useMemo(
    () => (props.schedules ?? []).filter((item) => item.teamId === props.teamId),
    [props.schedules, props.teamId],
  );

  return (
    <div
      data-testid={`team-schedules-strip-${props.teamId}`}
      className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)]/70 p-3.5 space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--foreground)]">
          <ScheduledIcon className="w-3.5 h-3.5 text-[var(--muted-foreground)] shrink-0" />
          <span>
            {t('organization.schedules.teamStripHeading', { n: teamSchedules.length })}
          </span>
        </div>
        {!props.isRetired && props.onOpenTeamSchedule !== undefined ? (
          <button
            type="button"
            data-testid={`team-reserve-schedule-${props.teamId}`}
            onClick={() => props.onOpenTeamSchedule?.(props.teamId)}
            className={TW_BTN_SECONDARY}
          >
            <PlusIcon className="w-3.5 h-3.5" />
            <span>{t('organization.schedules.reserveButton')}</span>
          </button>
        ) : null}
      </div>

      {teamSchedules.length === 0 ? (
        <p className="text-xs text-[var(--muted-foreground)]">
          {t('organization.schedules.teamStripEmpty')}
        </p>
      ) : (
        <ul className="space-y-1.5">
          {teamSchedules.map((job) => (
            <TeamScheduleItemRow key={job.scheduleId} job={job} />
          ))}
        </ul>
      )}
    </div>
  );
}
