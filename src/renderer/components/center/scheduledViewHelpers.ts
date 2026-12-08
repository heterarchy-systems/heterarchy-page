import type { TFunction } from 'i18next';
import type {
  ScheduledJobItem,
  ScheduledOccurrenceStatus,
} from '../../api/types';

export const OCCURRENCE_STATUS_KEYS = {
  queued: 'admin.scheduled.status.waiting',
  waiting_executor: 'admin.scheduled.status.waiting',
  skipped: 'admin.scheduled.status.skipped',
  blocked: 'admin.scheduled.status.blocked',
  dispatching: 'admin.scheduled.status.dispatching',
  run_created: 'admin.scheduled.status.runCreated',
  running: 'admin.scheduled.status.running',
  completed: 'admin.scheduled.status.completed',
  failed: 'admin.scheduled.status.failed',
  dispatch_unknown: 'admin.scheduled.status.dispatchUnknown',
} as const satisfies Readonly<Record<ScheduledOccurrenceStatus, string>>;

export function actionName(action: ScheduledJobItem['action'], t: TFunction): string {
  if (action === null) return t('admin.scheduled.kindNeedsSetup');
  if (action.kind === 'discussion') return t('admin.scheduled.kindDiscussion');
  if (action.kind === 'dag') return 'DAG (3-Wave)';
  return t('admin.scheduled.kindChat');
}

export function occurrenceBadgeClasses(status: ScheduledOccurrenceStatus): string {
  if (status === 'completed') {
    return 'bg-[var(--success)]/12 text-[var(--success)] border-[var(--success)]/30';
  }
  if (status === 'running' || status === 'run_created' || status === 'dispatching') {
    return 'bg-[var(--link)]/12 text-[var(--link)] border-[var(--link)]/30';
  }
  if (status === 'waiting_executor' || status === 'queued') {
    return 'bg-[var(--warning)]/12 text-[var(--warning)] border-[var(--warning)]/30';
  }
  if (status === 'failed' || status === 'blocked' || status === 'dispatch_unknown') {
    return 'bg-[var(--error)]/12 text-[var(--error)] border-[var(--error)]/30';
  }
  return 'bg-[var(--secondary)] text-[var(--muted-foreground)] border-[var(--card-border)]';
}

export function formatTrigger(job: ScheduledJobItem, t: TFunction): string {
  if (job.trigger === null) return t('admin.scheduled.legacyNeedsSetup');
  if (job.trigger.kind === 'once') {
    const time = new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: job.trigger.timezone,
    }).format(job.trigger.runAtMs);
    return t('admin.scheduled.onceAt', { time, timezone: job.trigger.timezone });
  }
  return `${job.frequencyLabel} · ${job.trigger.timezone}`;
}

export function formatScheduledTime(timestamp: number, timezone: string | null): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
    ...(timezone !== null ? { timeZone: timezone } : {}),
  }).format(timestamp);
}

export function dagPolicyKey(
  action: ScheduledJobItem['action'],
): 'admin.scheduled.policyWriteLease' | 'admin.scheduled.policyReadOnly' | null {
  if (action === null || action.kind !== 'dag') return null;
  const writeMode =
    action.request.approval_mode === 'approve_for_me' ||
    action.request.approval_mode === 'full_access';
  return writeMode ? 'admin.scheduled.policyWriteLease' : 'admin.scheduled.policyReadOnly';
}

export function scheduleIndicatorDotClass(job: ScheduledJobItem): string {
  if (job.approvalState === 'pending_ceo_approval') return 'bg-[var(--warning)]';
  if (job.approvalState === 'rejected') return 'bg-[var(--error)]';
  return job.enabled ? 'bg-[var(--success)]' : 'bg-[var(--border)]';
}
