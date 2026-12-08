import { useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  ScheduleApprovalDecision,
  ScheduledJobItem,
} from '../../api/types';
import { TW_BTN_SECONDARY, TW_CARD } from '../../styles/twTokens';
import {
  BanSlashCircleIcon,
  CheckIcon,
  ExternalLinkIcon,
  OrganizationHierarchyIcon,
  ShieldIcon,
} from '../icons/MonolineIcons';

export interface CeoScheduleApprovalAlertBarProps {
  readonly schedules?: readonly ScheduledJobItem[] | undefined;
  readonly onDecideScheduleApproval?: (
    (scheduleId: string, decision: ScheduleApprovalDecision) => Promise<void>
  ) | undefined;
  readonly onOpenScheduledView?: (() => void) | undefined;
}

function CeoPendingScheduleRow({
  job,
  busy,
  hasDecideHandler,
  onDecide,
}: {
  readonly job: ScheduledJobItem;
  readonly busy: boolean;
  readonly hasDecideHandler: boolean;
  readonly onDecide: (scheduleId: string, decision: ScheduleApprovalDecision) => void;
}): ReactElement {
  const { t } = useTranslation();
  const teamLabel = job.teamName ?? job.teamId;
  const reason =
    job.escalationReason !== null && job.escalationReason.trim().length > 0
      ? job.escalationReason
      : t('organization.schedules.defaultEscalation');

  return (
    <div
      data-testid={`ceo-alert-schedule-${job.scheduleId}`}
      className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)]/65 px-3.5 py-2.5"
    >
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold text-[var(--foreground)] truncate">
            {job.title}
          </span>
          {teamLabel !== null && teamLabel.length > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--link)]/12 px-2 py-0.5 text-[11px] font-medium text-[var(--link)]">
              <OrganizationHierarchyIcon className="w-3 h-3 shrink-0" />
              <span>{teamLabel}</span>
            </span>
          ) : null}
          {job.createdByKind === 'agent_mcp' ? (
            <span className="rounded-lg bg-[var(--secondary)] px-2 py-0.5 text-[11px] font-medium text-[var(--foreground)]">
              {t('organization.schedules.originAgentMcp')}
            </span>
          ) : null}
          {job.createdByKind === 'discussion_handoff' ? (
            <span className="rounded-lg bg-[var(--secondary)] px-2 py-0.5 text-[11px] font-medium text-[var(--foreground)]">
              {t('organization.schedules.originDiscussionHandoff')}
            </span>
          ) : null}
          <span className="rounded-lg bg-[var(--secondary)] px-2 py-0.5 font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
            {job.frequencyLabel}
          </span>
        </div>
        <p className="text-[11px] text-[var(--warning)] font-medium line-clamp-1">{reason}</p>
      </div>

      {hasDecideHandler ? (
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-testid={`ceo-approve-schedule-${job.scheduleId}`}
            disabled={busy}
            onClick={() => onDecide(job.scheduleId, 'approve')}
            className="inline-flex items-center gap-1 rounded-xl bg-[var(--foreground)] px-2.5 py-1 text-xs font-semibold text-[var(--background)] hover:opacity-90 disabled:opacity-45"
          >
            <CheckIcon className="w-3 h-3" />
            <span>{t('organization.schedules.approve')}</span>
          </button>
          <button
            type="button"
            data-testid={`ceo-reject-schedule-${job.scheduleId}`}
            disabled={busy}
            onClick={() => onDecide(job.scheduleId, 'reject')}
            className="inline-flex items-center gap-1 rounded-xl border border-[var(--error)]/35 bg-[var(--background)] px-2.5 py-1 text-xs font-medium text-[var(--error)] hover:bg-[var(--error)]/10 disabled:opacity-45"
          >
            <BanSlashCircleIcon className="w-3 h-3" />
            <span>{t('organization.schedules.reject')}</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function CeoScheduleApprovalAlertBar(
  props: CeoScheduleApprovalAlertBarProps,
): ReactElement | null {
  const { t } = useTranslation();
  const [busyScheduleId, setBusyScheduleId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pendingSchedules = useMemo(
    () =>
      (props.schedules ?? []).filter(
        (item) => item.approvalState === 'pending_ceo_approval',
      ),
    [props.schedules],
  );

  if (pendingSchedules.length === 0) return null;

  const handleDecide = async (
    scheduleId: string,
    decision: ScheduleApprovalDecision,
  ): Promise<void> => {
    if (props.onDecideScheduleApproval === undefined) return;
    setBusyScheduleId(scheduleId);
    setError(null);
    try {
      await props.onDecideScheduleApproval(scheduleId, decision);
    } catch (decideError: unknown) {
      setError(
        decideError instanceof Error
          ? decideError.message
          : t('organization.schedules.actionFailed'),
      );
    } finally {
      setBusyScheduleId(null);
    }
  };

  return (
    <section
      aria-label={t('organization.schedules.ceoAlertHeading', { n: pendingSchedules.length })}
      data-testid="ceo-schedule-approval-alert"
      className={`${TW_CARD} border-[var(--warning)]/35 p-4 space-y-3`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--foreground)]">
            <ShieldIcon className="w-4 h-4 text-[var(--warning)] shrink-0" />
            <span>
              {t('organization.schedules.ceoAlertHeading', { n: pendingSchedules.length })}
            </span>
          </h3>
          <p className="text-xs text-[var(--muted-foreground)]">
            {t('organization.schedules.ceoAlertDesc')}
          </p>
        </div>
        {props.onOpenScheduledView !== undefined ? (
          <button
            type="button"
            data-testid="ceo-open-scheduled-view-btn"
            onClick={props.onOpenScheduledView}
            className={TW_BTN_SECONDARY}
          >
            <span>{t('organization.schedules.openScheduledView')}</span>
            <ExternalLinkIcon className="w-3.5 h-3.5" />
          </button>
        ) : null}
      </div>

      <div className="space-y-2">
        {pendingSchedules.map((job) => (
          <CeoPendingScheduleRow
            key={job.scheduleId}
            job={job}
            busy={busyScheduleId === job.scheduleId}
            hasDecideHandler={props.onDecideScheduleApproval !== undefined}
            onDecide={(scheduleId, decision) => void handleDecide(scheduleId, decision)}
          />
        ))}
      </div>

      {error !== null ? (
        <p role="alert" className="text-xs text-[var(--error)]">
          {error}
        </p>
      ) : null}
    </section>
  );
}
