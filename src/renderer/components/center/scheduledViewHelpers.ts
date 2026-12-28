import type { TFunction } from 'i18next';
import type {
  ScheduledJobItem,
  ScheduledOccurrence,
  ScheduledOccurrenceStatus,
} from '../../api/types';
import type { NativeOrganizationsController } from './useNativeOrganizations';

/** Loaded organization data used to name a schedule's native team target. */
export type ScheduleTargetDirectory = Pick<NativeOrganizationsController, 'ledger'>;

export const OCCURRENCE_STATUS_KEYS = {
  waiting_executor: 'admin.scheduled.status.waiting',
  skipped: 'admin.scheduled.status.skipped',
  blocked: 'admin.scheduled.status.blocked',
  dispatching: 'admin.scheduled.status.dispatching',
  run_created: 'admin.scheduled.status.runCreated',
  running: 'admin.scheduled.status.running',
  completed: 'admin.scheduled.status.completed',
  failed: 'admin.scheduled.status.failed',
  parked: 'admin.scheduled.status.parked',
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
  if (status === 'waiting_executor' || status === 'parked') {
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
    const time = formatScheduledTime(job.trigger.runAtMs, job.trigger.timezone);
    return t('admin.scheduled.onceAt', { time });
  }
  return `${job.frequencyLabel} · ${job.trigger.timezone}`;
}

export function formatScheduledTime(timestamp: number, timezone: string | null): string {
  const deviceTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const scheduledTimezone = timezone ?? deviceTimezone;
  const formatInTimezone = (timeZone: string): string => {
    const dateTime = new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone,
    }).format(timestamp);
    const offset = new Intl.DateTimeFormat('en', {
      hour: '2-digit',
      timeZone,
      timeZoneName: 'longOffset',
    }).formatToParts(timestamp).find((part) => part.type === 'timeZoneName')?.value;
    return `${dateTime} ${timeZone} (${offset ?? 'UTC'})`;
  };
  const scheduledTime = formatInTimezone(scheduledTimezone);
  return scheduledTimezone === deviceTimezone
    ? scheduledTime
    : `${scheduledTime} · ${formatInTimezone(deviceTimezone)}`;
}

export function scheduledHistoryOccurrences(job: ScheduledJobItem): readonly ScheduledOccurrence[] {
  const lastOccurrence = job.lastOccurrence;
  if (
    lastOccurrence === null ||
    job.recentOccurrences.some((occurrence) => occurrence.occurrenceId === lastOccurrence.occurrenceId)
  ) {
    return job.recentOccurrences;
  }
  return [lastOccurrence, ...job.recentOccurrences];
}

const UNRESOLVED_OCCURRENCE_STATUSES = new Set<ScheduledOccurrenceStatus>([
  'waiting_executor',
  'dispatching',
  'run_created',
  'running',
  'dispatch_unknown',
]);

export function isResolvableScheduleOccurrence(status: ScheduledOccurrenceStatus): boolean {
  return status === 'dispatch_unknown' || status === 'parked';
}

export function runBlockReason(job: ScheduledJobItem, t: TFunction): string | null {
  if (job.approvalState === 'pending_ceo_approval') return t('admin.scheduled.runBlockedApprovalPending');
  if (job.approvalState === 'rejected') return t('admin.scheduled.runBlockedApprovalRejected');
  if (!job.enabled) return t('admin.scheduled.runBlockedPaused');
  if (hasUnresolvedScheduleOccurrence(job)) return t('admin.scheduled.runBlockedUnresolved');
  if (job.action === null || job.trigger === null) return t('admin.scheduled.runBlockedNeedsSetup');
  return null;
}

export function hasUnresolvedScheduleOccurrence(job: ScheduledJobItem): boolean {
  return scheduledHistoryOccurrences(job).some((occurrence) =>
    UNRESOLVED_OCCURRENCE_STATUSES.has(occurrence.status),
  );
}

export function occurrenceReasonText(
  occurrence: Pick<ScheduledOccurrence, 'status' | 'error'>,
  t: TFunction,
): string | null {
  if (occurrence.error !== null && occurrence.error.trim().length > 0) {
    return describeOccurrenceError(occurrence.error, t);
  }
  return occurrence.status === 'blocked' || occurrence.status === 'skipped'
    ? t('admin.scheduled.reasonNotRecorded')
    : null;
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

/**
 * Label of a schedule's team target: "Organization / Team" for a native team whose organization is
 * loaded, a neutral "Organization team" otherwise, and the stored name for a legacy workspace team.
 */
export function describeScheduleTeamTarget(
  job: ScheduledJobItem,
  directory: ScheduleTargetDirectory | undefined,
  t: TFunction,
): string | null {
  if (job.teamId === null) return null;
  if (job.organizationId === null) return job.teamName ?? job.teamId;
  const organizationName = loadedOrganizationName(directory, job.organizationId);
  const teamName = loadedTeamName(directory, job.organizationId, job.teamId) ?? job.teamName;
  if (organizationName === null || teamName === null) return t('admin.scheduled.organizationTeam');
  return `${organizationName} / ${teamName}`;
}

function formatOrganizerBadgeText(name: string, role: string, t: TFunction): string {
  return role.length > 0
    ? t('admin.scheduled.organizerBadgeWithRole', { name, role })
    : t('admin.scheduled.organizerBadge', { name });
}

function findLedgerOrganizerSummary(
  directory: ScheduleTargetDirectory | undefined,
  profileId: string,
): { readonly name: string; readonly role: string } | null {
  const ledger = directory?.ledger ?? null;
  if (ledger === null) return null;
  if (ledger.organization.orchestrator.profileId === profileId) {
    return {
      name: ledger.organization.orchestrator.displayName ?? 'Team-Orchestrator',
      role: 'CEO · 오케스트레이터',
    };
  }
  for (const entry of ledger.teams) {
    const member = entry.members.find((item) => item.profileId === profileId);
    if (member !== undefined) {
      return { name: member.displayName ?? profileId, role: member.role?.trim() ?? '' };
    }
  }
  return null;
}

export function describeScheduleOrganizer(
  job: ScheduledJobItem,
  directory: ScheduleTargetDirectory | undefined,
  t: TFunction,
): string | null {
  const storedName = job.organizerName?.trim() ?? '';
  if (storedName.length > 0) {
    return formatOrganizerBadgeText(storedName, job.organizerRole?.trim() ?? '', t);
  }
  const pid = job.organizerProfileId?.trim() ?? '';
  if (pid.length === 0) return null;
  const resolved = findLedgerOrganizerSummary(directory, pid);
  if (resolved !== null) {
    return formatOrganizerBadgeText(resolved.name, resolved.role, t);
  }
  return t('admin.scheduled.organizerBadge', { name: pid.slice(0, 8) });
}

function loadedOrganizationName(
  directory: ScheduleTargetDirectory | undefined,
  organizationId: string,
): string | null {
  const organization = directory?.ledger?.organization;
  return organization?.organizationId === organizationId ? organization.displayName : null;
}

function loadedTeamName(
  directory: ScheduleTargetDirectory | undefined,
  organizationId: string,
  teamId: string,
): string | null {
  const ledger = directory?.ledger ?? null;
  if (ledger === null || ledger.organization.organizationId !== organizationId) return null;
  return ledger.teams.find((entry) => entry.team.teamId === teamId)?.team.name ?? null;
}

const BLOCKED_REASON_KEYS = {
  blocked_team_retired: 'admin.scheduled.blockedReason.teamRetired',
  blocked_team_missing: 'admin.scheduled.blockedReason.teamMissing',
  blocked_team_empty: 'admin.scheduled.blockedReason.teamEmpty',
  blocked_team_roster_insufficient: 'admin.scheduled.blockedReason.rosterInsufficient',
  blocked_team_profile_unresolved: 'admin.scheduled.blockedReason.profileUnresolved',
  blocked_org_ledger: 'admin.scheduled.blockedReason.organizationUnreadable',
  blocked_organizer_not_in_org: 'admin.scheduled.blockedReason.organizerNotInOrg',
  blocked_organizer_profile_unresolved: 'admin.scheduled.blockedReason.organizerProfileUnresolved',
  blocked_organizer_cli_disabled: 'admin.scheduled.blockedReason.organizerCliDisabled',
  blocked_organizer_model_retired: 'admin.scheduled.blockedReason.organizerModelRetired',
  blocked_call_budget: 'admin.scheduled.blockedReason.callBudget',
} as const;

type BlockedReasonCode = keyof typeof BLOCKED_REASON_KEYS;

function isBlockedReasonCode(code: string): code is BlockedReasonCode {
  return Object.hasOwn(BLOCKED_REASON_KEYS, code);
}

/**
 * Occurrence error as the user should read it. A native team run the gateway blocked reports
 * `blocked_<reason>: <detail>`; known reasons say what to change, anything else is shown as sent.
 */
export function describeOccurrenceError(error: string, t: TFunction): string {
  const trimmed = error.trim();
  if (trimmed === 'Previous occurrence is still unresolved') return t('admin.scheduled.previousUnresolved');
  if (trimmed === 'Previous occurrence is parked awaiting review') return t('admin.scheduled.previousParked');
  const match = /^(blocked_[a-z_]+)(?::\s*(.*))?$/.exec(trimmed);
  if (match === null) return error;
  const code = match[1];
  if (code === undefined || !isBlockedReasonCode(code)) return error;
  const description = t(BLOCKED_REASON_KEYS[code]);
  const detail = match[2]?.trim();
  return detail ? `${description} (${detail})` : description;
}
