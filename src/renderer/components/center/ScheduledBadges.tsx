import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  ScheduledJobItem,
  ScheduledOccurrence,
} from '../../api/types';
import {
  AlertIcon,
  CheckIcon,
  DiscussionIcon,
  GitBranchIcon,
  NewChatPencilIcon,
  OrganizationHierarchyIcon,
  ProfilesIcon,
  ShieldIcon,
} from '../icons/MonolineIcons';
import {
  OCCURRENCE_STATUS_KEYS,
  describeScheduleOrganizer,
  describeScheduleTeamTarget,
  occurrenceBadgeClasses,
  type ScheduleTargetDirectory,
} from './scheduledViewHelpers';

export function ActionBadgeIcon({
  action,
}: {
  readonly action: ScheduledJobItem['action'];
}): ReactElement | null {
  if (action === null) return null;
  if (action.kind === 'discussion') return <DiscussionIcon className="w-3 h-3" />;
  if (action.kind === 'dag') return <GitBranchIcon className="w-3 h-3" />;
  return <NewChatPencilIcon className="w-3 h-3" />;
}

export function OccurrenceStatusBadge({
  occurrence,
}: {
  readonly occurrence: ScheduledOccurrence;
}): ReactElement {
  const { t } = useTranslation();
  const isError =
    occurrence.status === 'failed' ||
    occurrence.status === 'blocked' ||
    occurrence.status === 'parked' ||
    occurrence.status === 'dispatch_unknown';
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 border rounded-lg text-[11px] font-medium ${occurrenceBadgeClasses(occurrence.status)}`}
    >
      {occurrence.status === 'completed' ? <CheckIcon className="w-3 h-3 shrink-0" /> : null}
      {isError ? <AlertIcon className="w-3 h-3 shrink-0" /> : null}
      <span>{t(OCCURRENCE_STATUS_KEYS[occurrence.status])}</span>
    </span>
  );
}

export function ScheduleOriginAndTeamBadges({
  job,
  targetDirectory,
  showApprovalBadge = true,
}: {
  readonly job: ScheduledJobItem;
  readonly targetDirectory?: ScheduleTargetDirectory | undefined;
  readonly showApprovalBadge?: boolean | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const teamLabel = describeScheduleTeamTarget(job, targetDirectory, t);
  const organizerLabel = describeScheduleOrganizer(job, targetDirectory, t);

  return (
    <>
      {teamLabel !== null && teamLabel.length > 0 ? (
        <span
          data-testid={`schedule-team-badge-${job.scheduleId}`}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--link)]/12 text-[var(--link)] border border-[var(--link)]/25 text-[11px] font-medium"
        >
          <OrganizationHierarchyIcon className="w-3 h-3 shrink-0" />
          <span>{teamLabel}</span>
        </span>
      ) : null}

      {organizerLabel !== null && organizerLabel.length > 0 ? (
        <span
          data-testid={`schedule-organizer-badge-${job.scheduleId}`}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--sidebar)] border border-[var(--card-border)] text-[11px] font-medium text-[var(--foreground)]"
        >
          <ProfilesIcon className="w-3 h-3 shrink-0 text-[var(--link)]" />
          <span>{organizerLabel}</span>
        </span>
      ) : null}

      {job.createdByKind === 'agent_mcp' ? (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--secondary)] text-[11px] font-medium text-[var(--foreground)]">
          <span>{t('admin.scheduled.originAgentMcp')}</span>
        </span>
      ) : null}

      {job.createdByKind === 'discussion_handoff' ? (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--secondary)] text-[11px] font-medium text-[var(--foreground)]">
          <DiscussionIcon className="w-3 h-3 shrink-0" />
          <span>{t('admin.scheduled.originDiscussionHandoff')}</span>
        </span>
      ) : null}

      {showApprovalBadge && job.approvalState === 'pending_ceo_approval' ? (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--warning)]/15 text-[var(--warning)] border border-[var(--warning)]/35 text-[11px] font-semibold">
          <ShieldIcon className="w-3 h-3 shrink-0" />
          <span>{t('admin.scheduled.approvalPendingBadge')}</span>
        </span>
      ) : null}

      {showApprovalBadge && job.approvalState === 'rejected' ? (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--error)]/12 text-[var(--error)] border border-[var(--error)]/30 text-[11px] font-medium">
          <span>{t('admin.scheduled.approvalRejectedBadge')}</span>
        </span>
      ) : null}

      {job.injectPriorSummary ? (
        <span className="px-2 py-0.5 rounded-lg bg-[var(--sidebar)] border border-[var(--card-border)] text-[11px] text-[var(--muted-foreground)]">
          {t('admin.scheduled.priorSummaryBadge')}
        </span>
      ) : null}
    </>
  );
}
