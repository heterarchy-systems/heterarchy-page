import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { ScheduledJobItem } from '../../api/types';
import { TW_BTN_SECONDARY } from '../../styles/twTokens';
import { PlusIcon, ScheduledIcon } from '../icons/MonolineIcons';
import type { ScheduleTeamTarget } from './scheduledFormHelpers';
import { formatScheduledTime } from './scheduledViewHelpers';

export interface TeamScheduleSummaryProps {
  readonly organizationId: string;
  readonly teamId: string;
  readonly schedules?: readonly ScheduledJobItem[] | undefined;
  /** Opens the Scheduled view's create form for this team; absent hides the action. */
  readonly onScheduleTeam?: ((target: ScheduleTeamTarget) => void) | undefined;
  /** Renders flush without a bordered sub-card surface when embedded inside a metadata cell. */
  readonly flat?: boolean | undefined;
}

function earliestNextRun(
  schedules: readonly ScheduledJobItem[],
): { readonly atMs: number; readonly timezone: string | null } | null {
  let earliest: { readonly atMs: number; readonly timezone: string | null } | null = null;
  for (const job of schedules) {
    if (!job.enabled || job.nextRunAtMs === null) continue;
    if (earliest === null || job.nextRunAtMs < earliest.atMs) {
      earliest = { atMs: job.nextRunAtMs, timezone: job.trigger?.timezone ?? null };
    }
  }
  return earliest;
}

/** Schedules that run as this native team, and the entry point to add one. */
export function TeamScheduleSummary(props: TeamScheduleSummaryProps): ReactElement {
  const { t } = useTranslation();
  const { organizationId, teamId, onScheduleTeam } = props;
  const teamSchedules = (props.schedules ?? []).filter(
    (job) => job.organizationId === organizationId && job.teamId === teamId,
  );
  const next = earliestNextRun(teamSchedules);
  const nextText =
    next !== null
      ? t('organization.schedules.nextRun', { time: formatScheduledTime(next.atMs, next.timezone) })
      : null;

  const surfaceCls = props.flat === true
    ? 'flex flex-wrap items-center justify-between gap-2 text-xs'
    : 'flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)]/70 text-xs';

  return (
    <div
      data-testid={`org-team-schedules-${teamId}`}
      className={surfaceCls}
    >
      <span className="flex flex-wrap items-center gap-1.5 text-[var(--muted-foreground)]">
        <ScheduledIcon className="w-3.5 h-3.5 shrink-0" />
        <span>
          {teamSchedules.length === 0
            ? t('organization.schedules.none')
            : t('organization.schedules.count', { count: teamSchedules.length })}
        </span>
        {nextText !== null ? (
          <span className="font-mono text-[11px] tabular-nums">· {nextText}</span>
        ) : null}
      </span>
      {onScheduleTeam !== undefined ? (
        <button
          type="button"
          data-testid={`org-schedule-team-${teamId}`}
          onClick={() => {
            onScheduleTeam({ organizationId, teamId });
          }}
          className={TW_BTN_SECONDARY}
        >
          <PlusIcon className="w-3.5 h-3.5" />
          <span>{t('organization.schedules.scheduleTeam')}</span>
        </button>
      ) : null}
    </div>
  );
}
